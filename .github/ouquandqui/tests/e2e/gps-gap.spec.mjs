import {test,expect} from '@playwright/test';
import {fixture,fix,start,watches,end,road,reply} from '../helpers/navigation.mjs';
import {trace,point,crossing} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const gap=p=>p.locator('#guidanceGap'),age=p=>p.locator('#guidanceGapAge');
const retry=p=>p.locator('#guidanceRetryGps'),stats=p=>p.locator('#guidanceTripStats');
const status=p=>p.locator('#guidanceStatus'),heading=p=>p.locator('#guidanceInstruction');
const run=p=>p.locator('#guidanceStart'),wait=p=>p.locator('#guidanceGpsWait');
const tick=(p,n)=>p.clock.fastForward(n);
const error=(p,code,i=0)=>p.evaluate(([n,c])=>gpsTest.callbacks[n].fail({code:c}),[i,code]);
const cleared=p=>p.evaluate(()=>gpsTest.cleared);
const spoken=p=>p.evaluate(()=>gpsTest.spoken.length);
const shot=(p,info,label)=>p.screenshot().then(body=>info.attach('coupure-'+label,{body,contentType:'image/png'}));
const station=[5.002,45.002],far=[5.004,45];
async function drive(p,{stop=false,...options}={}){
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{...options,freeze:false});
 if(stop)await p.evaluate(({via,station})=>navTest.station(via,station),{via:road([start,station,end]),station});
 await p.locator('#guidanceOpen').click();
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 await run(p).click();if(options.ign)await tick(p,1);
 await expect.poll(()=>watches(p)).toBe(1);
 await p.evaluate(()=>{
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{speak(u);u.onstart?.();u.onend?.()};
 });
 await p.locator('#guidanceVoice').check();await fix(p,start);
 await expect(stats(p)).toBeVisible();await expect(gap(p)).toBeHidden();
 h.initial=h.calls.length;h.audio=await spoken(p);return h;
}
async function intact(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);
}
async function quiet(p,h){
 await expect(stats(p)).toBeHidden();await expect(p.locator('#guidanceArrival')).toBeEmpty();
 await expect(p.locator('#guidanceDistance')).toBeEmpty();
 await expect(p.locator('#guidanceDialog .guidance-location')).toHaveCount(0);
 await expect(p.locator('#guidanceThen')).toBeHidden();
 expect(await spoken(p)).toBe(h.audio);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le dernier relevé vieillit sans relire le virage puis le GPS revient seul',async({page:p},info)=>{
 const h=await drive(p,{ign,leaflet:true});
 await tick(p,15000);await expect(stats(p)).toBeVisible();
 await tick(p,1000);await expect(gap(p)).toBeVisible();await quiet(p,h);
 await expect(age(p)).toContainText('16 s');await expect(retry(p)).toBeHidden();
 await expect(status(p)).toContainText('trop ancienne');await shot(p,info,'silence');
 await p.evaluate(()=>{
  gpsTest.changed=0;
  const observer=new MutationObserver(records=>{gpsTest.changed+=records.length});
  for(const id of ['guidanceInstruction','guidanceArrow','guidanceStatus','guidanceArrival'])
   observer.observe(document.getElementById(id),{childList:true,subtree:true,characterData:true});
 });
 for(const n of [2000,11000,1000,35000])await tick(p,n);
 expect(await p.evaluate(()=>gpsTest.changed)).toBe(0);
 await expect(age(p)).toContainText('1 min 05 s');await expect(retry(p)).toBeVisible();
 expect(await cleared(p)).toEqual([]);await quiet(p,h);await shot(p,info,'longue');
 await fix(p,[5.0001,45]);await expect(stats(p)).toBeVisible();await expect(gap(p)).toBeHidden();
 await expect(heading(p)).toContainText('Tourner à gauche');
 expect(await watches(p)).toBe(1);await intact(p,h);
});
test('relevé imprécis puis indisponible • pas de nouveau décompte ni de redessin à chaque erreur',async({page:p},info)=>{
 const h=await drive(p);await tick(p,2000);await fix(p,start,{accuracy:51});
 await expect(age(p)).toContainText('2 s');await expect(status(p)).toContainText('trop imprécise');
 await quiet(p,h);await error(p,2);await expect(status(p)).toContainText('indisponible');
 await p.evaluate(()=>{gpsTest.mutations=0;new MutationObserver(()=>gpsTest.mutations++).observe(document.querySelector('#guidanceInstruction'),{childList:true})});
 for(let i=0;i<4;i++){await tick(p,10000);await error(p,2)}
 expect(await p.evaluate(()=>gpsTest.mutations)).toBe(0);
 await expect(age(p)).toContainText('42 s');await expect(wait(p)).toBeHidden();
 await error(p,3);await expect(status(p)).toContainText('non reçue à temps');
 await shot(p,info,'delai');await quiet(p,h);
 await fix(p,start);await expect(stats(p)).toBeVisible();await expect(gap(p)).toBeHidden();await intact(p,h);
});
test('à l’arrêt • une seule nouvelle écoute, rejet des retours tardifs et reprise proche',async({page:p})=>{
 const h=await drive(p);await tick(p,31000);
 await expect(retry(p)).toBeVisible();await retry(p).focus();await retry(p).press('Enter');
 await expect(p.locator('#guidancePause')).toBeFocused();
 await expect(gap(p)).toBeHidden();await expect(wait(p)).toBeVisible();
 await retry(p).evaluate(b=>b.click());await error(p,1);await fix(p,start,{watch:0});
 await fix(p,start,{timestamp:await p.evaluate(()=>Date.now()-400)});
 await expect(wait(p)).toBeVisible();await quiet(p,h);
 expect(await watches(p)).toBe(2);expect(await cleared(p)).toEqual([0]);
 await tick(p,1200);await fix(p,start);await expect(stats(p)).toBeVisible();
 await expect(wait(p)).toBeHidden();await p.locator('#guidanceClose').click();
 expect(await cleared(p)).toEqual([0,1]);await intact(p,h);
});
test('relance muette • la nouvelle attente reste bornée et un refus reste prioritaire',async({page:p})=>{
 const h=await drive(p);await tick(p,33000);await retry(p).click();await tick(p,30000);
 await expect(status(p)).toContainText('Aucune réponse GPS');await expect(run(p)).toBeVisible();
 expect(await cleared(p)).toEqual([0,1]);await run(p).click();await fix(p,start);
 await tick(p,31000);await error(p,1,2);
 await expect(gap(p)).toBeHidden();await expect(status(p)).toContainText('refusé');
 expect(await cleared(p)).toEqual([0,1,2]);await intact(p,h);
});
test('sortie éloignée • double confirmation du mouvement, même après relance',async({page:p},info)=>{
 const h=await drive(p);await tick(p,61000);await retry(p).click();await tick(p,1000);await fix(p,far);
 await expect(gap(p)).toBeHidden();await expect(wait(p)).toBeHidden();
 await expect(heading(p)).toHaveText('Position à confirmer');await quiet(p,h);await shot(p,info,'retour');
 await tick(p,2000);await fix(p,far);await expect(stats(p)).toBeVisible();await intact(p,h);
});
test('routes proches • le retour du signal laisse la branche à confirmer',async({page:p})=>{
 const h=await drive(p,{routeReply:url=>({...reply(url),routes:[trace(crossing)]})});
 await tick(p,32000);await expect(gap(p)).toBeVisible();await fix(p,point(65,0));
 await expect(gap(p)).toBeHidden();await expect(status(p)).toContainText('Routes proches');await quiet(p,h);
 await error(p,2);await expect(heading(p)).toHaveText('Recherche GPS…');await expect(gap(p)).toBeVisible();
 await tick(p,2000);await fix(p,point(85,0));await quiet(p,h);await expect(gap(p)).toBeHidden();
 await tick(p,2000);await fix(p,point(95,0));await expect(stats(p)).toBeVisible();await intact(p,h);
});
test('station • la relance conserve l’étape et exige une arrivée confirmée',async({page:p},info)=>{
 const h=await drive(p,{stop:true});await tick(p,33000);await retry(p).click();await tick(p,1000);await fix(p,station);
 await expect(heading(p)).toHaveText('Position à confirmer');await quiet(p,h);
 await expect(p.locator('#guidanceTargetName')).toHaveText('Station publique');
 await tick(p,2000);await fix(p,station,{speed:0});await expect(heading(p)).toHaveText('Accès à la station');
 await tick(p,2000);await fix(p,station,{speed:0});await tick(p,64000);
 await expect(p.locator('#guidanceContinue')).toBeVisible();await expect(gap(p)).toBeHidden();
 expect(await cleared(p)).toEqual([0,1]);await shot(p,info,'station');await intact(p,h);
});
test('hors connexion • récupérer le GPS sans recalcul ni changement de trajet',async({page:p})=>{
 const h=await drive(p);await p.context().setOffline(true);await tick(p,45000);await retry(p).click();
 await tick(p,500);await fix(p,start);await expect(stats(p)).toBeVisible();await expect(gap(p)).toBeHidden();
 await p.context().setOffline(false);expect(await watches(p)).toBe(2);await intact(p,h);
});
test('pause et changement de visibilité • le signal ne relance rien',async({page:p})=>{
 const h=await drive(p);await tick(p,45000);await p.locator('#guidancePause').click();
 await retry(p).evaluate(b=>b.click());await fix(p,start);await expect(gap(p)).toBeHidden();
 expect(await watches(p)).toBe(1);await run(p).click();await fix(p,start);await error(p,2,1);
 await p.evaluate(()=>{for(const value of [true,false]){
  Object.defineProperty(document,'hidden',{configurable:true,value});
  document.dispatchEvent(new Event('visibilitychange'));
 }});
 await tick(p,61000);await expect(run(p)).toBeVisible();await expect(gap(p)).toBeHidden();
 expect(await watches(p)).toBe(2);expect(await cleared(p)).toEqual([0,1]);await intact(p,h);
});
test('relevé périmé ou dupliqué • la coupure ne se termine pas',async({page:p})=>{
 const h=await drive(p);const stamp=await p.evaluate(()=>Date.now());
 await tick(p,3000);await error(p,2);await fix(p,start,{timestamp:stamp});await quiet(p,h);
 await tick(p,30000);await fix(p,start,{timestamp:stamp+1000});await quiet(p,h);
 await expect(age(p)).toContainText('33 s');await expect(retry(p)).toBeVisible();await intact(p,h);
});
test('lecture à 200 %, paysage, clavier et cibles tactiles',async({page:p},info)=>{
 const h=await drive(p);await tick(p,39000);await p.setViewportSize({width:844,height:390});
 await checkOverflow(p);await shot(p,info,'paysage');await p.setViewportSize({width:360,height:800});
 await enlargeText(p);await readingOverflow(p);await reachable(retry(p));await target44(retry(p));
 await shot(p,info,'lecture');await p.clock.resume();await checkAccessibility(p,info,'coupure');
 await intact(p,h);
});

test('position en retrait • distinguer le signal retrouvé de la progression incertaine',async({page:p})=>{
 const h=await drive(p);await tick(p,2000);await fix(p,point(90,0),{accuracy:15});
 await tick(p,33000);await expect(gap(p)).toBeVisible();
 await fix(p,point(70,0),{accuracy:15});await expect(gap(p)).toBeHidden();
 await expect(status(p)).toContainText('en retrait');await expect(stats(p)).toBeHidden();
 await fix(p,point(91,0),{timestamp:await p.evaluate(()=>Date.now()-400)});
 await expect(stats(p)).toBeHidden();await tick(p,2000);await fix(p,point(91,0));
 await expect(stats(p)).toBeVisible();await intact(p,h);
});
test('retour du signal pendant le choix • le bouton périmé ne coupe pas le suivi',async({page:p})=>{
 const h=await drive(p);await tick(p,31000);await retry(p).focus();
 await fix(p,start);await expect(gap(p)).toBeHidden();
 await expect(p.locator('#guidancePause')).toBeFocused();
 await retry(p).evaluate(b=>b.click());await expect(stats(p)).toBeVisible();
 expect(await cleared(p)).toEqual([]);expect(await watches(p)).toBe(1);await intact(p,h);
});
