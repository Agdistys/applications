import {test,expect} from '@playwright/test';
import {fixture,open,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,id)=>p.locator('#guidance'+id);
const replay=p=>ui(p,'Replay');
const messages=p=>p.evaluate(()=>gpsTest.jobs.map(u=>u.text));
const signal=(p,event,i=-1)=>p.evaluate(([name,index])=>gpsTest.jobs.at(index)['on'+name](),[event,i]);
const shot=async(p,t,name)=>t.attach('reecoute-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function drive(p,{sound=true,prepare,settings,...options}={}){
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{...options,freeze:false});
 await p.evaluate(()=>{
  gpsTest.jobs=[];
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{gpsTest.jobs.push(u);speak(u)};
 });
 if(prepare)await prepare(p);
 await open(p,{settings:!!settings});
 if(settings){await settings(p);await ui(p,'MoreButton').click()}
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 await ui(p,'Start').click();
 if(options.ign)await p.clock.fastForward(1);
 await expect.poll(()=>watches(p)).toBe(1);
 if(sound)await ui(p,'Voice').check();
 return {...h,initial:h.calls.length};
}
async function rest(p,ms=0,where=start,options={}){
 if(ms)await p.clock.fastForward(ms);
 await fix(p,where,{speed:0,...options});
}
async function ready(p,options={}){
 const h=await drive(p,options);
 await rest(p);await signal(p,'start');await signal(p,'end');
 await rest(p,2500);
 return h;
}
async function intact(p,h){
 expect(await p.evaluate(()=>gpsTest.spoken.every(s=>s.local))).toBe(true);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);
 expect(await watches(p)).toBe(1);
}
test('à l’arrêt, le bandeau relit la manœuvre en cours à la demande',async({page:p},t)=>{
 const h=await ready(p,{leaflet:true});
 await expect(replay(p)).toHaveCount(1,{timeout:1000});
 await expect(replay(p)).toBeEnabled();await target44(replay(p));
 await expect(replay(p)).toHaveAccessibleName('Réécouter la consigne à l’arrêt');
 await reachable(replay(p));await shot(p,t,'arret');
 const [first]=await messages(p);expect(first).toContain('390 mètres');
 await replay(p).press('Enter');expect(await messages(p)).toEqual([first,first]);
 await signal(p,'start');await signal(p,'end');await rest(p,3000);
 expect(await messages(p)).toHaveLength(2);await intact(p,h);
});

const clickAnyway=p=>replay(p).evaluate(b=>b.click());
const silence=p=>p.evaluate(()=>gpsTest.cancelled);
test('IGN • la distance suit la nouvelle position et le prochain rappel reste prioritaire',async({page:p})=>{
 const h=await ready(p,{ign:true});
 await rest(p,5000,point(80,0),{speed:8});await expect(replay(p)).toBeHidden();
 await rest(p,1000,point(80,0));await rest(p,2000,point(80,0));await replay(p).click();
 const [,manual]=await messages(p);expect(manual).toContain('310 mètres');
 await signal(p,'start');const n=await silence(p);
 await rest(p,4600,point(290,0),{speed:10});
 expect((await messages(p)).at(-1)).toContain('100 mètres');
 expect(await silence(p)).toBeGreaterThan(n);
 await signal(p,'error',1);await signal(p,'end',1);await expect(ui(p,'Voice')).toBeChecked();
 await expect(ui(p,'AudioAlert')).toBeHidden();await intact(p,h);
});
test('à plus d’un kilomètre, lecture volontaire sans modifier le premier seuil automatique',async({page:p})=>{
 const h=await drive(p,{routeReply:url=>({...reply(url),routes:[trace([[0,0],[1230,0],[1230,500]])]})});
 await rest(p);await rest(p,3000);expect(await messages(p)).toEqual([]);
 await replay(p).click();expect((await messages(p))[0]).toContain('1 kilomètre et 200 mètres');
 await signal(p,'start');await signal(p,'end');
 await rest(p,4000);expect(await messages(p)).toHaveLength(1);
 for(const x of [180,360,540,740])await rest(p,7000,point(x,0),{speed:12});
 expect((await messages(p))[1]).toContain('490 mètres');await intact(p,h);
});
test('activer le son après l’arrêt ne produit pas deux fois le même rappel',async({page:p})=>{
 const h=await drive(p,{sound:false});
 await rest(p);await rest(p,2200);await expect(replay(p)).toBeHidden();
 await clickAnyway(p);expect(await messages(p)).toEqual([]);
 await ui(p,'Voice').check();await replay(p).click();await signal(p,'start');await signal(p,'end');
 await rest(p,3000);expect(await messages(p)).toHaveLength(1);await intact(p,h);
});
test('double appui, fin et délai entre lectures • aucune file d’attente',async({page:p})=>{
 const h=await ready(p);await replay(p).click();
 await expect(replay(p)).toBeDisabled();await clickAnyway(p);await signal(p,'start');
 await rest(p,3000);await clickAnyway(p);await signal(p,'end');await rest(p,1999);await clickAnyway(p);
 expect(await messages(p)).toHaveLength(2);await rest(p,1);await expect(replay(p)).toBeEnabled();
 expect(await messages(p)).toHaveLength(2);await replay(p).press('Space');
 expect(await messages(p)).toHaveLength(3);await intact(p,h);
});
test('autre parole, pause du moteur ou synthèse en attente • aucune interruption',async({page:p})=>{
 const h=await ready(p);const n=await silence(p);
 for(const key of ['pending','speaking','paused']){
  await p.evaluate(k=>speechSynthesis[k]=true,key);await clickAnyway(p);await expect(replay(p)).toBeDisabled();
  await p.evaluate(k=>speechSynthesis[k]=false,key);await rest(p,100);
 }
 expect(await silence(p)).toBe(n);expect(await messages(p)).toHaveLength(1);await intact(p,h);
});
test('arrêt incertain • vitesse, déplacement et précision excluent une lecture',async({page:p})=>{
 const h=await drive(p);await rest(p);await signal(p,'end');await rest(p,1999);
 await expect(replay(p)).toBeHidden();await rest(p,1,start,{speed:1});await rest(p,2200);
 await expect(replay(p)).toBeHidden();await rest(p,2200,point(6,0));
 await expect(replay(p)).toBeHidden();await rest(p,2200,point(6,0),{accuracy:21});
 await expect(replay(p)).toBeHidden();await rest(p,2500);await expect(replay(p)).toBeHidden();
 await rest(p,2100);await expect(replay(p)).toBeEnabled();
 await rest(p,200,start,{speed:3});await expect(replay(p)).toBeHidden();await clickAnyway(p);
 expect(await messages(p)).toHaveLength(1);await intact(p,h);
});
test('vitesse absente • stabilité prolongée nécessaire',async({page:p})=>{
 const h=await drive(p);
 for(const ms of [0,2500,2499]){
  await rest(p,ms,start,{speed:null});if(!ms)await signal(p,'end');
  await expect(replay(p)).toBeHidden();
 }
 await rest(p,1,start,{speed:null});await expect(replay(p)).toBeEnabled();await intact(p,h);
});
test('un appui tardif et une position vieillie avant le démarrage ne lisent rien de plus',async({page:p})=>{
 const h=await ready(p);await p.clock.fastForward(2001);await clickAnyway(p);
 await expect(replay(p)).toBeHidden();expect(await messages(p)).toHaveLength(1);
 await rest(p,50);await p.clock.fastForward(1500);await replay(p).click();const n=await silence(p);
 await p.clock.fastForward(600);await signal(p,'start');
 expect(await silence(p)).toBeGreaterThan(n);await expect(ui(p,'AudioAlert')).toBeHidden();
 await rest(p,1500);expect(await messages(p)).toHaveLength(2);await intact(p,h);
});
test('départ pendant l’attente du moteur • la voix en attente est annulée',async({page:p})=>{
 const h=await ready(p);await replay(p).click();const n=await silence(p);
 await rest(p,200,start,{speed:2});expect(await silence(p)).toBeGreaterThan(n);
 await signal(p,'start');await signal(p,'error');await expect(ui(p,'Voice')).toBeChecked();
 await expect(replay(p)).toBeHidden();await intact(p,h);
});
test('son coupé ou voix locale perdue • ni essai ni voix distante',async({page:p})=>{
 const h=await ready(p);await replay(p).click();await signal(p,'start');const n=await silence(p);
 await ui(p,'Voice').uncheck();await expect(replay(p)).toBeHidden();expect(await silence(p)).toBeGreaterThan(n);
 await signal(p,'end');await rest(p,2500);await ui(p,'Voice').check();
 await p.evaluate(()=>{speechSynthesis.getVoices=()=>[{localService:false,lang:'fr-FR',name:'Distante'}];gpsTest.voicesChanged()});
 await clickAnyway(p);await expect(replay(p)).toBeHidden();await expect(ui(p,'Voice')).not.toBeChecked();
 expect(await messages(p)).toHaveLength(2);await intact(p,h);
});
test('arrière-plan, pause puis reprise • deux nouvelles positions requises',async({page:p})=>{
 const h=await ready(p);await replay(p).click();const n=await silence(p);
 for(const hidden of [true,false])await p.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await signal(p,'start');await signal(p,'end');expect(await silence(p)).toBeGreaterThan(n);
 await expect(replay(p)).toBeHidden();await clickAnyway(p);expect(await messages(p)).toHaveLength(2);
 await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(2);await rest(p,3000);
 await expect(replay(p)).toBeHidden();await signal(p,'end');await rest(p,2300);
 await expect(replay(p)).toBeEnabled();await ui(p,'Pause').click();await expect(replay(p)).toBeHidden();
 expect(h.errors).toEqual([]);
});
test('après le virage • la destination remplace la consigne précédente',async({page:p})=>{
 const h=await ready(p);await replay(p).click();await signal(p,'start');
 await rest(p,7800,point(393,70));await rest(p,3000,point(393,70));
 await expect(ui(p,'Instruction')).toContainText('Destination');await signal(p,'end');
 await rest(p,2500,point(393,70));await expect(replay(p)).toBeEnabled();await replay(p).click();
 expect((await messages(p)).at(-1)).toMatch(/^Destination dans /);
 await signal(p,'end');await rest(p,7800,end);await rest(p,3200,end);
 await expect(replay(p)).toBeHidden();await intact(p,h);
});
test('étape carburant • lecture limitée à la station, sans adresse',async({page:p},t)=>{
 const stop=point(220,180);
 const h=await drive(p,{prepare:p=>p.evaluate(({path,stop})=>navTest.station(path,stop,'Adresse privée'),{path:road([start,stop,end]),stop})});
 await rest(p,1000,point(220,60));await signal(p,'end');await rest(p,3000,point(220,60));
 await expect(ui(p,'Instruction')).toContainText('station');await replay(p).click();
 expect((await messages(p)).at(-1)).toBe('Station-service dans 120 mètres.');
 await signal(p,'end');await shot(p,t,'station');await rest(p,4000,stop);await rest(p,3500,stop);
 await expect(replay(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('recalcul • le signal tardif de l’ancien virage ne peut pas le relancer',async({page:p})=>{
 const h=await ready(p);let resume;
 const wait=new Promise(resolve=>resume=resolve);
 h.control.reply=async r=>{await wait;return r.fulfill({json:reply(r.request().url())})};
 await replay(p).click();const n=await silence(p);
 const outside=[5.02,45.02];
 for(const ms of [1000,3000,3000])await rest(p,ms,outside,{speed:10});
 await expect(ui(p,'Instruction')).toContainText('Recalcul en cours');
 await expect(replay(p)).toBeHidden();await clickAnyway(p);
 expect(await silence(p)).toBeGreaterThan(n);resume();await expect(ui(p,'Summary')).toContainText('recalculé');
 await signal(p,'error',1);await signal(p,'end',1);await expect(ui(p,'Voice')).toBeChecked();
 await rest(p,3000,outside);await rest(p,3000,outside);await replay(p).click();
 expect((await messages(p)).at(-1)).not.toContain('390 mètres');expect(h.errors).toEqual([]);
});
test('alerte carburant en cours • pas de répétition par-dessus',async({page:p})=>{
 const h=await ready(p);
 await p.evaluate(([longitude,latitude])=>{
  navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
 },start);
 await ui(p,'MoreButton').click();await expect(replay(p)).toBeHidden();await ui(p,'RangeOpen').click();
 await ui(p,'RangeMode').selectOption('km');await ui(p,'RangeAmount').fill('30.5');await ui(p,'RangeReserve').fill('30');
 await ui(p,'RangeSave').click();await expect(ui(p,'RangeDialog')).toBeHidden();
 if(await ui(p,'More').isVisible())await ui(p,'MoreButton').click();
 await rest(p,500);await signal(p,'end');await rest(p,6100);const n=await silence(p);
 expect((await messages(p)).at(-1)).toContain('Carburant.');await expect(replay(p)).toBeDisabled();
 await clickAnyway(p);expect(await silence(p)).toBe(n);await signal(p,'end');await rest(p,2200);
 await replay(p).click();expect((await messages(p)).at(-1)).toContain('tournez à gauche');expect(h.errors).toEqual([]);
});
test('rotation, texte doublé et retour du focus au bandeau quand l’arrêt prend fin',async({page:p},t)=>{
 const h=await ready(p);await checkOverflow(p);
 const {width,height}=p.viewportSize();await p.setViewportSize({width:height,height:width});
 await reachable(replay(p));await target44(replay(p));await readingOverflow(p);await shot(p,t,'rotation');
 await enlargeText(p);await reachable(replay(p));await target44(replay(p));await readingOverflow(p);await shot(p,t,'double');
 await rest(p,1000,start,{speed:4});await expect(ui(p,'Instruction')).toBeFocused();
 await expect(replay(p)).toBeHidden();await intact(p,h);
});
test('accessibilité du bandeau en présence du bouton de réécoute',async({page:p},t)=>{
 const h=await fixture(p);await open(p,{settings:false});await ui(p,'Start').click();
 await expect.poll(()=>watches(p)).toBe(1);
 await fix(p,start,{speed:0});await fix(p,start,{seconds:3,speed:0});await ui(p,'Voice').check();
 await expect(replay(p)).toBeVisible();await checkAccessibility(p,t,'reecoute');
 expect(h.errors).toEqual([]);
});
test('un seuil déjà entendu volontairement ne provoque pas de doublon après le délai',async({page:p})=>{
 const h=await drive(p);
 await rest(p,500,point(233,0));await signal(p,'end');
 await rest(p,1350,point(288,0));await rest(p,2100,point(288,0));
 await replay(p).click();await signal(p,'start');await signal(p,'end');
 await rest(p,3000,point(288,0));
 expect(await messages(p)).toHaveLength(2);expect((await messages(p))[1]).toContain('110 mètres');
 await rest(p,3100,point(380,0),{speed:1});
 expect(await messages(p)).toHaveLength(3);await intact(p,h);
});
test('la voix et le débit choisis sont conservés sans lire la phrase d’essai',async({page:p})=>{
 const h=await ready(p,{
  prepare:p=>p.evaluate(()=>{
   speechSynthesis.getVoices=()=>[{name:'Locale',localService:true,lang:'fr-FR'},
    {name:'Autre',localService:true,lang:'fr-CA',voiceURI:'fr2'}];
   gpsTest.voicesChanged();
  }),
  settings:async p=>{
   await ui(p,'VoiceSelect').selectOption('fr2');await ui(p,'VoiceRate').selectOption('0.9');
   await ui(p,'VoiceSample').selectOption('dropoff');
  }
 });
 await replay(p).click();
 const job=await p.evaluate(()=>gpsTest.jobs.map(u=>[u.voice.name,u.lang,u.rate,u.text]));
 expect(job[1]).toEqual(['Autre','fr-CA',.9,'Dans 390 mètres, tournez à gauche, rue publique B.']);
 expect(job[0]).toEqual(job[1]);await intact(p,h);
});
