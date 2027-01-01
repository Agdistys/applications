import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';

async function capture(p,info,name){
 const path=info.outputPath(name+'.png');
 await p.screenshot({path,animations:'disabled'});
 await info.attach(name,{path,contentType:'image/png'});
}
const station=[5.002,45.002],away=[5.014,45.006];
const hint=p=>p.locator('#approachHint'),compare=p=>p.locator('#approachOpen');
const dialog=p=>p.locator('#approachDialog');
async function setup(p,{ign=false,change=true,wait=null}={}){
 const h=await fixture(p,{ign,leaflet:true});
 await p.evaluate(({via,station})=>navTest.station(via,station,'Aire des Tilleuls'),
  {via:road([start,station,end],ign?'ign':'osrm'),station});
 await begin(p);
 await p.locator('#guidanceVoice').uncheck();
 await fix(p,start);
 h.initial=h.calls.length;
 h.control.reply=async r=>{
  const json=reply(r.request().url()),route=ign?json:json.routes[0];
  const turn=route.legs[0].steps[1];
  if(change){
   turn.name='Chemin des Prés';
   if(ign)turn.attributes.name=turn.name;
   if(change!=='road')(turn.maneuver||turn.instruction).modifier='uturn';
  }
  if(wait)await wait;
  await r.fulfill({json}).catch(()=>{});
 };
 for(const seconds of [1,4,7])await fix(p,away,{seconds});
 await expect.poll(()=>h.calls.length).toBe(h.initial+1);
 if(!wait)await expect(p.locator('#guidanceSummary')).toContainText('guidage recalculé');
 return h;
}
async function rest(p,seconds=8){
 await fix(p,away,{speed:0,seconds});
 await fix(p,away,{speed:0,seconds:seconds+3});
 await p.locator('#guidancePause').click();
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le guidage continue et la comparaison attend la pause à l’arrêt',async({page:p},info)=>{
 const h=await setup(p,{ign});
 await expect(hint(p)).toBeVisible();
 await expect(compare(p)).toBeHidden();
 await expect(dialog(p)).toBeHidden();
 await expect(p.locator('#guidanceInstruction')).not.toContainText('modifié');
 expect(await watches(p)).toBe(1);
 if(!ign)await capture(p,info,'approche-active');
 await rest(p);
 await expect(compare(p)).toBeVisible();
 await compare(p).click();
 await expect(dialog(p)).toBeVisible();
 for(const t of ['Aire des Tilleuls','Rue publique B','Chemin des Prés','Après recalcul','Demi-tour'])
  await expect(dialog(p)).toContainText(t);
 await expect(p.locator('#approachCaution')).toBeHidden();
 expect(h.calls).toHaveLength(h.initial+1);
 expect(await p.evaluate(()=>gpsTest.cleared)).toHaveLength(1);
 if(!ign){
  await capture(p,info,'approche-pause');
  await checkOverflow(p);
  await checkAccessibility(p,info,'approche-pause');
 }
 await p.locator('#approachClose').click();
 await expect(compare(p)).toBeFocused();
 await p.locator('#guidanceStart').click();
 await fix(p,away,{seconds:13});
 await expect(hint(p)).toBeHidden();
 await expect(compare(p)).toBeHidden();
 expect(await watches(p)).toBe(2);
 expect(h.calls).toHaveLength(h.initial+1);
 expect(h.errors).toEqual([]);
});
test('un départ différent ne suffit pas à modifier l’accès',async({page:p})=>{
 const h=await setup(p,{change:false});
 await expect(hint(p)).toBeHidden();
 await rest(p);
 await expect(compare(p)).toBeHidden();
 expect(h.errors).toEqual([]);
});
test('la pause en mouvement ne permet pas de lire les détails, puis arrêt et fermeture',async({page:p})=>{
 const h=await setup(p);
 await fix(p,away,{seconds:9,speed:14});
 await p.locator('#guidancePause').click();
 await expect(compare(p)).toBeHidden();
 await compare(p).evaluate(b=>b.click());
 await expect(dialog(p)).toBeHidden();
 await p.locator('#guidanceStart').click();
 await rest(p,12);
 await compare(p).click();
 await p.keyboard.press('Escape');
 await expect(dialog(p)).toBeHidden();
 await p.locator('#guidanceClose').click();
 await expect(p.locator('#approachRows')).toBeEmpty();
 await expect(p.locator('#approachName')).toBeEmpty();
 expect(h.errors).toEqual([]);
});
test('une réponse tardive après interruption ne crée aucune comparaison',async({page:p})=>{
 let release;
 const wait=new Promise(resolve=>release=resolve);
 const h=await setup(p,{wait});
 await p.locator('#guidancePause').click();
 release();
 await expect(p.locator('#guidanceStart')).toBeVisible();
 await expect(hint(p)).toBeHidden();
 await expect(compare(p)).toBeHidden();
 await expect(p.locator('#guidanceSummary')).not.toContainText('guidage recalculé');
 expect(h.errors).toEqual([]);
});

test('une nouvelle voie suffit, même sans autre manœuvre',async({page:p})=>{
 const h=await setup(p,{change:'road'});
 await expect(hint(p)).toBeVisible();
 await rest(p);
 await compare(p).click();
 await expect(dialog(p)).toContainText('Rue publique B');
 await expect(dialog(p)).toContainText('Chemin des Prés');
 await expect(dialog(p)).not.toContainText('Demi-tour');
 expect(h.errors).toEqual([]);
});
