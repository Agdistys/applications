import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,offroute,reply,watches,start} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const panel=p=>p.locator('#guidanceSource');
const field=(p,k)=>p.locator('#guidanceSource'+k);
const heading=p=>panel(p).locator('summary');
const more=p=>p.locator('#guidanceMoreButton');
const clock=(p,s)=>p.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+s*1000));
const photo=(p,t,n)=>p.screenshot().then(body=>t.attach('source-'+n,{body,contentType:'image/png'}));
const center=locator=>locator.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
async function show(p){
 await more(p).click();await heading(p).click();await center(panel(p));
 await expect(field(p,'Stamp')).toBeVisible();
}
async function receipt(p,change,time){
 await expect(field(p,'Change')).toHaveText(change);
 await expect(field(p,'Stamp')).toContainText(time);
 await expect(field(p,'Prepared')).toContainText('12:00:00');
}
async function intact(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}

for(const ign of [false,true]){
 const name=ign?'IGN':'OSRM';
 test('tracé en cours • '+name+' • préparation et consignes datées séparément, sans nouvel appel',async({page:p},t)=>{
  const h=await fixture(p,{ign,leaflet:ign});await clock(p,60);await begin(p);await fix(p,start);
  const n=h.calls.length;
  await expect(panel(p)).toBeHidden();await expect(panel(p)).toHaveJSProperty('open',false);
  await show(p);
  await expect(field(p,'Engine')).toHaveText(ign?'IGN · BD TOPO':'OSRM');
  await expect(field(p,'Mode')).toHaveText('Voiture · Plus rapide');
  await expect(field(p,'Avoid')).toHaveText(ign?'Autoroutes':'Aucun évitement');
  await expect(field(p,'Label')).toHaveText('Consignes reçues');
  await expect(field(p,'State')).toHaveText('Guidage en cours');
  await receipt(p,'Trajet de départ','12:01:00');
  await expect(p.locator('#guidanceDialog .dialog-heading')).toHaveCSS('position','relative');
  await photo(p,t,ign?'ign':'osrm');await checkOverflow(p,t,name);await checkAccessibility(p,t,'source-'+name);
  await heading(p).click();await expect(field(p,'Stamp')).toBeHidden();
  expect(await watches(p)).toBe(1);expect(h.calls).toHaveLength(n);await intact(p,h);
 });
 test('nouveau tracé • '+name+' • actualisation à adoption, préparation initiale préservée',async({page:p},t)=>{
  const h=await fixture(p,{ign});await begin(p);await fix(p,start);await show(p);
  const n=h.calls.length;await offroute(p);
  await expect(p.locator('#guidanceSummary')).toContainText('recalculé');
  await receipt(p,'Recalcul depuis la position','12:00:07');
  await expect(field(p,'Engine')).toContainText(name);
  await expect(field(p,'Avoid')).toHaveText(ign?'Autoroutes':'Aucun évitement');
  await center(panel(p));if(ign)await photo(p,t,'recalcul');
  expect(h.calls).toHaveLength(n+1);expect(await watches(p)).toBe(1);await intact(p,h);
 });
}
test('aucune information attribuée à un tracé avant le départ ou après fermeture',async({page:p})=>{
 const h=await fixture(p);await open(p,{settings:false});await more(p).click();
 await expect(panel(p)).toHaveJSProperty('hidden',true);await expect(field(p,'Engine')).toBeEmpty();
 await p.locator('#guidanceStart').click();await expect(field(p,'Engine')).toHaveText('OSRM');
 await show(p);await p.locator('#guidanceClose').click();
 await expect(panel(p)).toHaveJSProperty('open',false);
 expect(await panel(p).locator('[data-source-field]').allTextContents()).toEqual(Array(8).fill(''));
 await open(p,{settings:false});await expect(panel(p)).toHaveJSProperty('hidden',true);
 expect(await watches(p)).toBe(1);await intact(p,h);
});
test('le critère plus court reste lisible dans le guidage',async({page:p})=>{
 await fixture(p,{prepare:false});
 await p.locator('#routeOptimization').selectOption('shortest');await p.locator('#goBtn').click();
 await expect(p.locator('#status')).toContainText('Trajet prêt');
 await begin(p);await fix(p,start);await show(p);
 await expect(field(p,'Engine')).toContainText('IGN');await expect(field(p,'Mode')).toHaveText('Voiture · Plus court');
});
test('pause et reprise sur le tracé chargé sans rajeunir ses dates',async({page:p})=>{
 const h=await fixture(p);await begin(p);await fix(p,start);const n=h.calls.length;
 await clock(p,2);await p.locator('#guidancePause').click();
 await expect(field(p,'State')).toHaveText('Guidage en pause');
 await clock(p,8);await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(2);
 await fix(p,start,{seconds:10});await expect(field(p,'State')).toHaveText('Guidage en cours');
 await receipt(p,'Trajet de départ','12:00:00');expect(h.calls).toHaveLength(n);await intact(p,h);
});
test('signal incertain et perte du réseau ne modifient pas la date des consignes',async({page:p})=>{
 const h=await fixture(p);await begin(p);await fix(p,start);await show(p);
 await fix(p,start,{seconds:2,accuracy:100});await expect(field(p,'State')).toHaveText('Position à confirmer');
 await p.context().setOffline(true);await expect(field(p,'State')).toContainText('Sans réseau');
 await receipt(p,'Trajet de départ','12:00:00');await p.context().setOffline(false);await intact(p,h);
});
test('recalcul interrompu • une réponse tardive ne remplace jamais le tracé conservé',async({page:p})=>{
 const h=await fixture(p);await begin(p);await fix(p,start);const n=h.calls.length;
 let release,done;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=r=>done=(async()=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})})();
 await offroute(p);await expect.poll(()=>h.calls.length).toBe(n+1);
 await expect(field(p,'State')).toContainText('Recalcul en cours · tracé précédent');
 await receipt(p,'Trajet de départ','12:00:00');
 await p.context().setOffline(true);await expect(p.locator('#guidanceInstruction')).toHaveText('Hors trajet');
 release();await done;await receipt(p,'Trajet de départ','12:00:00');
 await expect(field(p,'State')).toContainText('tracé précédent');await p.context().setOffline(false);await intact(p,h);
});
test('échec du recalcul puis nouvelle demande explicite',async({page:p})=>{
 const h=await fixture(p);await begin(p);await fix(p,start);
 h.control.reply=r=>r.fulfill({json:{code:'NoRoute',routes:[]}});
 await offroute(p);await expect(field(p,'State')).toContainText('Échec du recalcul');
 await receipt(p,'Trajet de départ','12:00:00');
 h.control.reply=null;await clock(p,10);await p.locator('#guidanceRecalculate').click();
 await receipt(p,'Recalcul depuis la position','12:00:10');await intact(p,h);
});
test('le changement de date est exprimé à l’heure de Paris',async({page:p})=>{
 const h=await fixture(p);await clock(p,43210);await begin(p);await fix(p,start);
 await receipt(p,'Trajet de départ','00:00:10');await expect(field(p,'Prepared')).toContainText('17/09/2026');
 await expect(field(p,'Stamp')).toContainText('18/09/2026');await intact(p,h);
});
test('un recul de l’horloge ne produit aucune datation future',async({page:p})=>{
 await fixture(p);await begin(p);await fix(p,start);
 await clock(p,-5);await p.locator('#guidancePause').click();
 await expect(field(p,'Stamp')).toHaveText('Heure inconnue');
 await expect(field(p,'Prepared')).toHaveText('Heure inconnue');
});
test('tracé et options au clavier, écran étroit, texte agrandi et paysage',async({page:p},t)=>{
 const h=await fixture(p,{ign:true});await begin(p);await fix(p,start);
 await more(p).click();await center(heading(p));await reachable(heading(p));await target44(heading(p));await p.keyboard.press('Enter');
 await expect(field(p,'State')).toBeVisible();await enlargeText(p);await readingOverflow(p);
 await center(field(p,'Avoid'));await reachable(field(p,'Avoid'),{focus:false});await photo(p,t,'lecture');
 await p.setViewportSize({width:740,height:360});await readingOverflow(p);
 await center(heading(p));await reachable(heading(p));await p.keyboard.press('Space');await expect(field(p,'State')).toBeHidden();
 await intact(p,h);
});
