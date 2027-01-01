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
async function setup(p,{ign=false,change=true,wait=null,hooks=''}={}){
 const h=await fixture(p,{ign,leaflet:true,hooks});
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

async function comparisonReady(p,change=true,hooks=''){
 const h=await setup(p,{change,hooks});
 await rest(p);
 await compare(p).click();
 h.control.reply=null;
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;
   ok({timestamp:Date.now(),coords:{longitude,latitude,speed:0,accuracy:4}});
  };
 },away);
 return h;
}
async function pausedAndIntact(p,h){
 expect(await watches(p)).toBe(1);
 expect(h.calls).toHaveLength(h.initial+1);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
 await expect(p.locator('#guidanceStart')).toBeVisible();
 await expect(p.locator('#guidanceTargetName')).toHaveText('Aire des Tilleuls');
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
test('accès en pause • situer le demi-tour, revenir par la feuille et garder la station',async({page:p},info)=>{
 const h=await comparisonReady(p);
 await capture(p,info,'choix-pause');
 const locate=p.locator('#approachMap');
 await expect(locate).toContainText('demi-tour');
 await locate.click();
 await expect(p.locator('#sheetMapTitle')).toHaveText('Demi-tour');
 await expect(p.locator('#sheetMapCue')).toContainText('Chemin des Prés');
 await p.locator('#sheetMapFull').click();
 await capture(p,info,'choix-trace');
 await p.locator('#sheetMapClose').click();
 const mark=p.locator('#itineraryRows .choice-highlight');
 await expect(mark).toContainText('Demi-tour');
 await expect(mark.locator('.sheet-locate')).toBeFocused();
 await expect(mark).not.toContainText('Repère avant la pause');
 await p.locator('#itineraryClose').click();
 await expect(locate).toBeFocused();
 await p.locator('#approachKeep').click();
 await expect(dialog(p)).toBeHidden();
 await expect(compare(p)).toBeFocused();
 await p.locator('#guidanceMoreButton').click();
 await p.locator('#pausedItinerary').click();
 await expect(mark).toContainText('Repère avant la pause');
 await p.keyboard.press('Escape');
 await pausedAndIntact(p,h);
});
test('accès en pause • une voie seule situe l’arrivée routière, retour par Échap',async({page:p})=>{
 const h=await comparisonReady(p,'road');
 await p.locator('#approachSheet').click();
 const mark=p.locator('#itineraryRows .choice-highlight');
 await expect(mark).toContainText('Accès routier à la station');
 await expect(mark).toContainText('Aire des Tilleuls');
 await mark.locator('.sheet-locate').click();
 await expect(p.locator('#sheetMapNote')).toContainText('Accès aux pompes à vérifier');
 await p.keyboard.press('Escape');
 await expect(mark.locator('button')).toBeFocused();
 await p.keyboard.press('Escape');
 await expect(p.locator('#approachSheet')).toBeFocused();
 await p.locator('#approachMap').click();
 await expect(p.locator('#sheetMapTitle')).toHaveText('Accès routier à la station');
 await p.keyboard.press('Escape');await p.keyboard.press('Escape');
 await pausedAndIntact(p,h);
});
test('accès en pause • remplacer ou passer puis annuler sans position ni calcul',async({page:p})=>{
 const h=await comparisonReady(p);
 await p.locator('#approachReplace').click();
 await expect(p.locator('#guidanceFuelTitle')).toHaveText('Remplacer la station');
 await expect(p.locator('#fuelCurrentStop')).toContainText('Aire des Tilleuls');
 await p.locator('#guidanceFuelClose').click();
 await expect(p.locator('#approachReplace')).toBeFocused();
 await p.locator('#approachSkip').click();
 await expect(p.locator('#skipName')).toHaveText('Aire des Tilleuls');
 await p.locator('#skipCancel').click();
 await expect(p.locator('#approachSkip')).toBeFocused();
 await expect(dialog(p)).toContainText('Chemin des Prés');
 await pausedAndIntact(p,h);
});
test('accès en pause • un calcul sans station exige une confirmation distincte',async({page:p})=>{
 const h=await comparisonReady(p);
 await p.locator('#approachSkip').click();
 await p.locator('#skipCalculate').click();
 await expect(p.locator('#skipConfirm')).toBeVisible();
 expect(await watches(p)).toBe(1);
 await p.locator('#skipConfirm').click();
 await expect.poll(()=>watches(p)).toBe(2);
 await expect(dialog(p)).toBeHidden();
 await expect(p.locator('#skipDialog')).toBeHidden();
 await expect(p.locator('#approachRows')).toBeEmpty();
 await expect(p.locator('#guidanceSummary')).toContainText('Station retirée');
 expect(h.errors).toEqual([]);
});
test('accès en pause • le remplacement garde la station jusqu’à la confirmation',async({page:p})=>{
 const h=await comparisonReady(p);
 const results=[{id:'B',adresse:'Station B',cp:'38000',ville:'Test',geom:[45.006,5.010],e10_prix:1.75,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'}];
 await p.route('https://data.economie.gouv.fr/**',r=>r.fulfill({json:{total_count:1,results}}));
 await p.locator('#approachReplace').click();
 await p.locator('#guidanceFuelSearch').click();
 await p.locator('[data-guidance-station=B]').click();
 await expect(p.locator('#guidanceFuelApply')).toContainText('Remplacer');
 await expect(p.locator('#guidanceTargetName')).toHaveText('Aire des Tilleuls');
 expect(await watches(p)).toBe(1);
 await p.locator('#guidanceFuelApply').click();
 await expect.poll(()=>watches(p)).toBe(2);
 await expect(dialog(p)).toBeHidden();
 await expect(p.locator('#approachRows')).toBeEmpty();
 await expect(p.locator('#guidanceTargetName')).toContainText('Station B');
 expect(h.errors).toEqual([]);
});
test('accès en pause • la suppression d’une étape invalide le schéma et les actions',async({page:p})=>{
 const h=await comparisonReady(p,true,'navTest.remove=()=>{selectedStop=null};');
 await p.locator('#approachMap').click();
 await expect(p.locator('#sheetMap')).toBeVisible();
 await p.evaluate(()=>{navTest.remove();document.querySelector('#sheetMapFull').click()});
 for(const id of ['sheetMap','itineraryDialog','approachDialog','approachOpen'])
  await expect(p.locator('#'+id)).toBeHidden();
 await expect(p.locator('#guidanceReturn')).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);expect(await watches(p)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('accès en pause • une autre étape précède la station, pas de retrait au mauvais endroit',async({page:p})=>{
 const h=await fixture(p,{leaflet:true,hooks:`navTest.meet=(r,points)=>{
  navTest.multi(r,points);
  const items=multiActive.plan.nodes;
  items[1].kind='pickup';items[2].id='station:public';items[3].kind='dropoff';
 }`});
 const points=[start,[5.001,45.001],station,[5.004,45.004],end];
 await p.evaluate(({r,points})=>navTest.meet(r,points),{r:road(points),points});
 await begin(p);await fix(p,start);
 const initial=h.calls.length;
 h.control.reply=r=>{
  const json=reply(r.request().url()),turn=json.routes[0].legs[1].steps[1];
  turn.name='Chemin des Prés';turn.maneuver.modifier='uturn';
  return r.fulfill({json});
 };
 for(const seconds of [1,4,7])await fix(p,away,{seconds});
 await expect(hint(p)).toBeVisible();
 await rest(p);await compare(p).click();
 await expect(p.locator('#approachEdit')).toBeHidden();
 await p.locator('#approachMap').click();
 await expect(p.locator('#sheetMapDistance')).toContainText('Étape 2/4');
 await expect(p.locator('#sheetMapCue')).toContainText('Chemin des Prés');
 expect(h.calls).toHaveLength(initial+1);expect(await watches(p)).toBe(1);
 expect(h.errors).toEqual([]);
});
