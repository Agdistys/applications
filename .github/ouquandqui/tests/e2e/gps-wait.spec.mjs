import {test,expect} from '@playwright/test';
import {fixture,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const timer=p=>p.locator('#guidanceGpsWait'),note=p=>p.locator('#guidanceStatus');
const heading=p=>p.locator('#guidanceInstruction'),resume=p=>p.locator('#guidanceStart');
const tick=(p,n)=>p.clock.fastForward(n);
const cleared=p=>p.evaluate(()=>gpsTest.cleared);
const error=(p,code,watch=0)=>p.evaluate(({code,watch})=>gpsTest.callbacks[watch].fail({code}),{code,watch});
const shot=(p,i,name)=>p.screenshot().then(body=>i.attach('attente-'+name,{body,contentType:'image/png'}));
async function prepare(p,options={}){
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{...options,freeze:false});
 await p.locator('#guidanceOpen').click();
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 return h;
}
async function drive(p,options){
 const h=await prepare(p,options);
 await p.evaluate(()=>{
  const watch=navigator.geolocation.watchPosition;
  navigator.geolocation.watchPosition=(...args)=>{
   gpsTest.watchStarted=performance.now();
   return watch(...args);
  };
 });
 await resume(p).click();
 // The IGN adapter yields even after its cooldown has elapsed.
 if(options?.ign)await tick(p,1);
 await expect.poll(()=>watches(p)).toBe(1);
 h.initial=h.calls.length;return h;
}
async function intact(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);
}
async function stopped(p,ids){
 expect(await cleared(p)).toEqual(ids);await expect(heading(p)).toHaveText('Guidage en pause');
 await expect(resume(p)).toBeVisible();await expect(timer(p)).toBeHidden();
 await expect(p.locator('#guidanceTripStats')).toBeHidden();await expect(p.locator('#guidancePause')).toBeHidden();
 await expect(p.locator('#guidanceDistance')).toBeEmpty();
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • aucun retour, arrêt à trente secondes et reprise sur place',async({page:p},info)=>{
 const h=await drive(p,{ign});
 // The first task of the clock may finish the synthetic IGN response
 // before or after its 1 ms advance. Anchor to registration in both cases.
 const elapsed=await p.evaluate(()=>performance.now()-gpsTest.watchStarted);
 expect(elapsed).toBeLessThanOrEqual(1);
 await tick(p,29999-elapsed);expect(await cleared(p)).toEqual([]);
 await tick(p,1);await stopped(p,[0]);
 await expect(note(p)).toContainText('Aucune réponse GPS');
 await expect.poll(()=>p.evaluate(()=>gpsTest.released)).toBe(1);
 await shot(p,info,'pause');await checkOverflow(p);
 await fix(p,start,{watch:0});await error(p,1);await tick(p,5000);
 await stopped(p,[0]);expect(await watches(p)).toBe(1);
 await resume(p).click();expect(await watches(p)).toBe(2);await expect(timer(p)).toBeVisible();
 await error(p,1);await fix(p,start,{watch:0});await expect(timer(p)).toBeVisible();
 await fix(p,start,{watch:1});await expect(timer(p)).toBeHidden();await expect(heading(p)).toContainText('Tourner à gauche');
 await intact(p,h);
});
test('afficher le temps restant sans répéter les annonces • essai tardif puis suivi normal',async({page:p},info)=>{
 const h=await drive(p);await expect(timer(p)).toContainText('30 s avant pause');
 await tick(p,9000);await expect(timer(p)).toContainText('21 s avant pause');
 await expect(note(p)).toHaveAttribute('data-quiet','true');await shot(p,info,'recherche');await checkOverflow(p);
 await p.locator('#guidanceVoice').check();await error(p,3);
 await expect(note(p)).toHaveAttribute('data-quiet','false');await expect(note(p)).toContainText('non reçue à temps');await tick(p,20999);
 await fix(p,start);await expect(timer(p)).toBeHidden();await expect(heading(p)).toContainText('Tourner à gauche');
 await tick(p,1);expect(await cleared(p)).toEqual([]);
 await error(p,2);await tick(p,31000);await expect(resume(p)).toBeHidden();
 await expect(p.locator('#guidanceTripStats')).toBeHidden();
 await fix(p,start);await expect(heading(p)).toContainText('Tourner à gauche');
 expect(await watches(p)).toBe(1);await intact(p,h);
});
test('les positions trop imprécises ne prolongent pas le délai',async({page:p},info)=>{
 const h=await drive(p);await p.locator('#guidanceVoice').check();
 for(let i=0;i<3;i++){await tick(p,9800);await fix(p,start,{accuracy:81})}
 await expect(note(p)).toContainText('imprécise');await tick(p,600);await stopped(p,[0]);
 await expect(note(p)).toContainText('trop imprécise');await shot(p,info,'precision');
 expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);await intact(p,h);
});
test('reprise, ancienne position et nouveau délai • ne pas effacer le trajet',async({page:p})=>{
 const h=await drive(p);await fix(p,start);await p.locator('#guidancePause').click();
 const at=await p.evaluate(()=>Date.now());await tick(p,17000);await resume(p).click();
 await fix(p,start,{watch:1,timestamp:at});await tick(p,30000);
 await stopped(p,[0,1]);await expect(note(p)).toContainText('Aucune position GPS récente');
 await p.evaluate(()=>{const b=document.querySelector('#guidanceStart');b.click();b.click()});
 expect(await watches(p)).toBe(3);await fix(p,start,{watch:1});await expect(timer(p)).toBeVisible();
 await fix(p,start,{watch:2});await expect(timer(p)).toBeHidden();await expect(heading(p)).toContainText('Tourner à gauche');
 await intact(p,h);
});
test('refus immédiat et nouvelle autorisation, sans double suivi',async({page:p},info)=>{
 const h=await drive(p);await error(p,1);await stopped(p,[0]);await expect(note(p)).toContainText('refusé');
 await shot(p,info,'refus');await tick(p,31000);await expect(note(p)).toContainText('refusé');
 await resume(p).click();await error(p,2,1);await expect(note(p)).toContainText('indisponible');
 await tick(p,30000);await stopped(p,[0,1]);await expect(note(p)).toContainText('indisponible');
 await intact(p,h);
});
test('une interruption du service et son délai interne restent distincts',async({page:p})=>{
 const h=await drive(p);await tick(p,10000);await error(p,3);await tick(p,20000);
 await stopped(p,[0]);await expect(note(p)).toContainText('pas répondu à temps');
 await resume(p).click();await error(p,2,1);await tick(p,15000);await fix(p,start,{watch:1});
 await expect(timer(p)).toBeHidden();await expect(heading(p)).toContainText('Tourner à gauche');
 await intact(p,h);
});
test('service manquant, exception et refus synchrone • libérer même le suivi zéro',async({page:p})=>{
 const h=await prepare(p);
 await p.evaluate(()=>{gpsTest.provider=navigator.geolocation;Object.defineProperty(navigator,'geolocation',{configurable:true,value:null})});
 await resume(p).click();h.initial=h.calls.length;await stopped(p,[]);await expect(note(p)).toContainText('indisponible');
 await p.evaluate(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,get(){throw new DOMException('refus','SecurityError')}}));
 await resume(p).click();await expect(note(p)).toContainText('refusé');await stopped(p,[]);
 await p.evaluate(()=>{
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:gpsTest.provider});
  gpsTest.provider.watchPosition=(ok,fail)=>{fail({code:1});return 0};
 });
 await resume(p).click();await stopped(p,[0]);await tick(p,31000);await expect(note(p)).toContainText('refusé');
 await intact(p,h);
});
test('pause juste avant la limite, ancien minuteur et fermeture',async({page:p})=>{
 const h=await drive(p);await tick(p,29000);await p.locator('#guidancePause').click();
 await stopped(p,[0]);await resume(p).click();await tick(p,2000);
 await expect(timer(p)).toContainText('28 s');await expect(resume(p)).toBeHidden();
 await p.locator('#guidanceClose').click();await tick(p,31000);await error(p,2,1);
 await expect(p.locator('#guidanceDialog')).toBeHidden();expect(await cleared(p)).toEqual([0,1]);await intact(p,h);
});
test('arrière-plan puis retour • le nouveau départ est volontaire',async({page:p})=>{
 const h=await drive(p);await tick(p,15000);
 await p.evaluate(()=>{
  for(const value of [true,false]){
   Object.defineProperty(document,'hidden',{configurable:true,value});
   document.dispatchEvent(new Event('visibilitychange'));
  }
 });
 await tick(p,32000);await stopped(p,[0]);await expect(note(p)).toContainText('GPS arrêté');
 expect(await watches(p)).toBe(1);await resume(p).click();await fix(p,start,{watch:1});
 await expect(heading(p)).toContainText('Tourner à gauche');await intact(p,h);
});
test('un écart reçu près de la limite garde son propre contrôle',async({page:p})=>{
 const h=await drive(p);await tick(p,29000);await fix(p,[5.02,45.02]);await expect(timer(p)).toBeHidden();
 await tick(p,1500);await expect(note(p)).toContainText('éloignée');expect(await cleared(p)).toEqual([]);
 await fix(p,start);await expect(heading(p)).toContainText('Tourner à gauche');await intact(p,h);
});
test('réponse tardive sur une boucle occupée • ne pas annoncer un virage dépassé',async({page:p})=>{
 const h=await drive(p);await p.locator('#guidanceVoice').check();
 await p.evaluate(()=>{
  const now=performance.now()+31000;
  Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
  gpsTest.callbacks[0].ok({coords:{longitude:5,latitude:45,accuracy:4},timestamp:Date.now()});
  delete performance.now;
 });
 await stopped(p,[0]);expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);await intact(p,h);
});
test('lecture à 200 %, paysage, clavier et retour de focus',async({page:p},info)=>{
 const h=await drive(p);await p.setViewportSize({width:844,height:390});await tick(p,10000);
 await shot(p,info,'paysage');await checkOverflow(p);
 await p.setViewportSize({width:360,height:800});await enlargeText(p);await readingOverflow(p);
 await shot(p,info,'lecture');await reachable(p.locator('#guidancePause'));await tick(p,20000);
 await expect(resume(p)).toBeFocused();await reachable(resume(p));await target44(resume(p));
 await readingOverflow(p);await shot(p,info,'reprise');await p.clock.resume();await checkAccessibility(p,info,'attente-terminee');
 await intact(p,h);
});
