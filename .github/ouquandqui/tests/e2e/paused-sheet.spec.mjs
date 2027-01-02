import {test,expect} from '@playwright/test';
import {fixture,begin,fix,offroute,reply,watches,road,start,end} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,s)=>p.locator('#guidance'+s);
const read=p=>p.locator('#pausedItinerary'),dialog=p=>p.locator('#itineraryDialog');
const rows=p=>p.locator('#itineraryRows li'),mark=p=>p.locator('#itineraryRows .choice-highlight');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('pause-'+n,{body,contentType:'image/png'}));
const health=p=>p.evaluate(()=>({watches:gpsTest.watches.length,cleared:gpsTest.cleared.length,
 spoken:gpsTest.spoken.length,wakes:gpsTest.wakes.length,storage:JSON.stringify({...localStorage}),route:navTest.route()}));
async function startRoute(p,{ign=false,sound=false,r,leaflet=ign,hooks='',prepare=true}={}){
 r??=trace([[0,0],[100,0],[100,50],[250,50]],ign?'ign':'osrm');
 const h=await fixture(p,{ign,leaflet,hooks,routeReply:url=>ign?{...reply(url),...r,portions:r.legs}:{...reply(url),routes:[r]}});
 if(prepare){
  await begin(p);
  if(sound)await ui(p,'Voice').check();
  await fix(p,start);
 }
 return h;
}
async function pause(p){
 await ui(p,'Pause').click();await expect(ui(p,'Start')).toHaveText(/Reprendre/);
 if(await ui(p,'More').isHidden())await ui(p,'MoreButton').click();
 await expect(read(p)).toBeVisible();
}
async function openSheet(p){
 await read(p).press('Enter');
 await expect(dialog(p)).toHaveAccessibleName('Feuille en pause');await expect(p.locator('#itineraryContent')).toBeFocused();
}
async function closed(p){
 await expect(dialog(p)).toBeHidden();await expect(p.locator('#itineraryRows')).toBeEmpty();
 await expect(p.locator('#itineraryCaption')).toBeEmpty();await expect(read(p)).toBeFocused();
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • feuille en pause, repère daté par la pause, lecture sans GPS ni voix',async({page:p},t)=>{
 const r=trace([[0,0],[100,0],[100,50],[250,50]],ign?'ign':'osrm');
 const [a,b,c,d]=r.legs[0].steps;
 a.distance+=7;b.distance+=7;c.distance-=7;d.distance-=7;
 (ign?b.attributes:b).name='Rue des Lilas';
 (ign?c.attributes:c).name='Rue du Port';
 if(!ign)Object.assign(b,{ref:'D1090',destinations:'Gap, Lyon, Valence'});
 const h=await startRoute(p,{r,ign,sound:true}),count=h.calls.length;
 await expect(read(p)).toBeHidden();
 await fix(p,point(40,0),{seconds:4});
 await pause(p);await target44(read(p));
 const before=await health(p);
 expect(before.cleared).toBe(1);
 await openSheet(p);await expect(rows(p)).toHaveCount(5);
 await expect(p.locator('#itineraryCaption')).toContainText('depuis le début du tracé');
 await expect(mark(p)).toContainText('107 m · Repère avant la pause');
 await expect(mark(p)).toContainText('Rue des Lilas');
 await expect(rows(p).nth(2)).toContainText('164 m');
 await expect(dialog(p)).not.toContainText(/Prochaine indication|Dans 60 m|restant|Position actuelle/);
 await checkOverflow(p);
 if(!ign){
  await expect(mark(p)).toContainText('D 1090 · Vers Gap, Lyon, Valence');
  await shot(p,t,'route');await checkAccessibility(p,t,'feuille-en-pause');
 }
 await ui(p,'Start').evaluate(e=>e.click());await expect(dialog(p)).toBeVisible();
 await p.keyboard.press('Escape');await closed(p);
 expect(await health(p)).toEqual(before);expect(h.calls).toHaveLength(count);
 await ui(p,'Start').click();await expect(read(p)).toBeHidden();
 expect(await watches(p)).toBe(2);await expect(ui(p,'Steps')).toBeHidden();
 await fix(p,point(100,20),{seconds:12});await pause(p);await openSheet(p);
 await expect(mark(p)).toContainText('Rue du Port');expect(h.errors).toEqual([]);
});
test('recalcul • abandonner la première feuille au profit du tracé chargé',async({page:p},t)=>{
 const h=await startRoute(p);
 h.control.reply=r=>r.fulfill({json:reply(r.request().url())});
 await offroute(p);await expect(ui(p,'Summary')).toContainText('recalculé');
 await pause(p);const count=h.calls.length;await openSheet(p);
 await expect(dialog(p)).toContainText('Rue publique B');await expect(dialog(p)).not.toContainText(/Repère 1|Position actuelle|T1/);
 await shot(p,t,'recalcul');await p.locator('#itineraryClose').click();await closed(p);
 expect(h.calls).toHaveLength(count);expect(h.errors).toEqual([]);
});
test('recalcul interrompu • aucune feuille issue d’un tracé incertain',async({page:p})=>{
 const h=await startRoute(p);let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())})};
 try{
  await offroute(p);await expect.poll(()=>h.calls.length).toBe(3);
  await ui(p,'Pause').click();await ui(p,'MoreButton').click();
  await expect(read(p)).toBeHidden();
 }finally{release()}
 await expect(ui(p,'Start')).toHaveText(/Reprendre/);await expect(read(p)).toBeHidden();
 expect(h.errors).toEqual([]);
});
test('variante T2 • feuille du choix confirmé',async({page:p})=>{
 const h=await fixture(p,{routeReply:url=>{const d=reply(url);d.routes.push(trace());return d}});
 await p.locator('[data-route-choice="1"]').first().click();await p.locator('#routeChoiceConfirm').click();
 await begin(p);await fix(p,start);await pause(p);await openSheet(p);
 await expect(dialog(p)).toContainText('Repère 2');await expect(dialog(p)).not.toContainText('Rue publique B');
 expect(h.calls).toHaveLength(2);expect(h.errors).toEqual([]);
});
for(const kind of ['station','multi'])test(kind+' • distances par étape et reprise sans la première halte',async({page:p},t)=>{
 const h=await fixture(p),station=point(100,50),points=[start,station,end],route=road(points);
 await p.evaluate(({kind,route,points})=>kind==='multi'?navTest.multi(route,points):navTest.station(route,points[1]),{kind,route,points});
 await begin(p);await fix(p,start);await pause(p);await openSheet(p);
 await expect(rows(p)).toHaveCount(6);
 await expect(rows(p).nth(2)).toContainText('Étape 1/2 · 150 m');await expect(rows(p).nth(2)).toContainText('Station');
 await expect(rows(p).nth(3)).toContainText('Étape 2/2 · 0 m');await expect(rows(p).nth(3)).toContainText('Repartir de la station');
 await expect(p.locator('#itineraryCaption')).toContainText('début de chaque étape');
 if(kind==='station')await shot(p,t,'station');
 await p.keyboard.press('Escape');await closed(p);await ui(p,'Start').click();
 await fix(p,point(100,20),{seconds:10});await fix(p,station,{speed:0,seconds:13});await fix(p,station,{speed:0,seconds:16});
 await expect(ui(p,'Continue')).toBeVisible();await expect(read(p)).toBeHidden();
 await ui(p,'Continue').click();await fix(p,station,{seconds:18});
 await pause(p);await openSheet(p);await expect(rows(p)).toHaveCount(3);
 await expect(dialog(p)).not.toContainText('Étape 1/2');await expect(rows(p).first()).toContainText('Étape 2/2 · 0 m');
 expect(h.errors).toEqual([]);
});
test('portion payante • badge lié au tronçon, distinct du kilométrage',async({page:p})=>{
 const h=await startRoute(p,{hooks:'navTest.paid=()=>{const s=guidance.model.steps[2];guidance.tollSections={paid:{from:s.at,to:s.end,coordinates:guidance.model.points.slice(2,4)},ranges:[]}}'});
 await p.evaluate(()=>navTest.paid());await pause(p);await openSheet(p);
 await expect(dialog(p).locator('.guidance-paid-badge')).toHaveCount(1);
 await expect(rows(p).nth(2)).toContainText('Portion payante');await expect(dialog(p)).not.toContainText('€');
 expect(h.errors).toEqual([]);
});
for(const mode of ['attente','imprécision','coupure','dépassement','âge'])test(mode+' • feuille statique sans repère incertain',async({page:p})=>{
 const h=await startRoute(p,{prepare:false});await begin(p);
 if(mode!=='attente')await fix(p,start);
 if(mode==='imprécision')await fix(p,point(40,0),{accuracy:95,seconds:4});
 if(mode==='coupure')await p.evaluate(()=>gpsTest.callbacks[0].fail({code:2}));
 if(mode==='dépassement')await fix(p,point(100,4),{seconds:10});
 if(mode==='âge')await p.clock.setFixedTime(new Date('2026-09-17T10:00:20Z'));
 await pause(p);await openSheet(p);await expect(mark(p)).toHaveCount(0);
 await expect(rows(p)).toHaveCount(5);await expect(ui(p,'Steps')).toBeHidden();
 await expect(dialog(p)).not.toContainText(/Position actuelle|Dans |restant/);
 expect(h.errors).toEqual([]);
});
test('arrière-plan • pas de feuille en pause imposée, aucune reprise automatique',async({page:p})=>{
 const h=await startRoute(p);
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await ui(p,'MoreButton').click();await expect(read(p)).toBeHidden();
 await expect(ui(p,'Start')).toHaveText(/Reprendre/);expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('masquage en lecture • fermer et vider, ne rien relancer',async({page:p})=>{
 const h=await startRoute(p);await pause(p);await openSheet(p);const before=await health(p);
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
 await expect(ui(p,'Start')).toHaveText(/Reprendre/);
 expect(await health(p)).toEqual(before);expect(h.errors).toEqual([]);
});
test('ancien GPS • ne pas changer le repère pendant la lecture',async({page:p})=>{
 const h=await startRoute(p);await pause(p);await openSheet(p);const text=await dialog(p).textContent();
 await fix(p,end,{seconds:30,watch:0});expect(await dialog(p).textContent()).toEqual(text);
 await p.keyboard.press('Escape');await closed(p);expect(h.errors).toEqual([]);
});
function longRoute(){
 return trace(Array.from({length:28},(_,i)=>[Math.floor((i+1)/2)*25,Math.floor(i/2)*25]));
}
test('trajet long • ouvrir directement la page du repère et relire le début',async({page:p},t)=>{
 const r=longRoute(),h=await startRoute(p,{r,prepare:false});await begin(p);
 await fix(p,r.geometry.coordinates[15]);await pause(p);await openSheet(p);
 await expect(p.locator('#itineraryCounter')).toHaveText('Page 2 / 3');
 await expect(mark(p)).toBeInViewport();await shot(p,t,'page');await p.locator('#itineraryPrev').click();
 await expect(rows(p).first()).toContainText('Départ');await expect(mark(p)).toHaveCount(0);
 await p.locator('#itineraryNext').click();await expect(mark(p)).toBeInViewport();
 await p.locator('#itineraryNext').click();await expect(rows(p).last()).toContainText('Arrivée prévue');
 await p.keyboard.press('Escape');await closed(p);expect(h.errors).toEqual([]);
});
test('modification en lecture • fermer la page périmée avant de la remplacer',async({page:p})=>{
 const h=await startRoute(p,{r:longRoute(),hooks:'navTest.change=()=>{trip.base.duration+=2};'});
 await pause(p);await openSheet(p);
 await p.evaluate(()=>{navTest.change();document.querySelector('#itineraryNext').click()});
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
 await expect(ui(p,'Return')).toBeVisible();await expect(read(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('fermeture du guidage • aucun repère dans l’aperçu suivant',async({page:p})=>{
 const h=await startRoute(p);await pause(p);await openSheet(p);await p.keyboard.press('Escape');
 await ui(p,'Stop').click();await expect(ui(p,'Dialog')).toBeHidden();
 await ui(p,'Open').click();await expect(read(p)).toBeHidden();await p.locator('#previewItinerary').click();
 await expect(mark(p)).toHaveCount(0);await expect(dialog(p)).toHaveAccessibleName('Feuille de route');expect(h.errors).toEqual([]);
});
test('200 % et paysage • lecture, pagination et retour au clavier',async({page:p},t)=>{
 const r=longRoute();r.legs[0].steps[1].name='Rue <publique> '+'É'.repeat(140);
 const h=await startRoute(p,{r});await pause(p);await enlargeText(p);await reachable(read(p));await openSheet(p);
 await expect(dialog(p).locator('publique')).toHaveCount(0);await expect(mark(p)).toContainText('Rue <publique>');
 await readingOverflow(p);await shot(p,t,'lecture');
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);
 await reachable(p.locator('#itineraryNext'));await p.locator('#itineraryNext').press('Enter');
 await shot(p,t,'paysage');await reachable(p.locator('#itineraryClose'));
 await p.keyboard.press('Escape');await closed(p);await readingOverflow(p);expect(h.errors).toEqual([]);
});
