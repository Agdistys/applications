import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches,offroute} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {meetings,pickup,during} from '../helpers/guided-meetings.mjs';
import {prepare,enter,sample,unchanged} from '../helpers/recessed-station.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,s)=>p.locator('#guidance'+s);
const read=p=>p.locator('#afterStopItinerary'),dialog=p=>p.locator('#itineraryDialog');
const rows=p=>p.locator('#itineraryRows li');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('repos-'+n,{body,contentType:'image/png'}));
const health=p=>p.evaluate(()=>({watches:gpsTest.watches.length,cleared:gpsTest.cleared.length,
 spoken:gpsTest.spoken.length,wakes:gpsTest.wakes.length,storage:JSON.stringify({...localStorage}),route:navTest.route()}));
async function halt(p,where=pickup,time=10){
 await fix(p,where,{speed:0,seconds:time});await fix(p,where,{speed:0,seconds:time+3});
 await expect(ui(p,'Continue')).toBeVisible();
}
async function controls(p){
 if(await ui(p,'More').isHidden())await ui(p,'MoreButton').click();
 if(!await ui(p,'Info').evaluate(el=>el.open))await p.locator('#guidanceInfo > summary').click();
 await expect(ui(p,'StepsTitle')).toHaveText('Après l’arrêt');
 await expect(read(p)).toBeVisible();await expect(p.locator('#pausedItinerary')).toBeHidden();
 await expect(read(p)).toHaveAccessibleName('Feuille de route');
}
async function openSheet(p){
 await controls(p);await read(p).press('Enter');
 await expect(dialog(p)).toHaveAccessibleName('Après l’arrêt');
 await expect(p.locator('#itineraryContent')).toBeFocused();
 await expect(p.locator('#itineraryCaption')).toContainText('depuis le début de chaque étape');
 await expect(dialog(p).locator('.choice-highlight')).toHaveCount(0);
 await expect(dialog(p)).not.toContainText(/Position actuelle|Repère avant la pause|Étape 1\/|restant/);
}
async function closed(p){
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
 await expect(p.locator('#itineraryCaption')).toBeEmpty();await expect(read(p)).toBeFocused();
 await expect(ui(p,'Continue')).toBeVisible();
}
async function leave(p){
 await p.keyboard.press('Escape');await closed(p);
}
const station=point(100,50);
async function via(p,{hooks='',path=road([start,station,end]),multi=false}={}){
 const h=await fixture(p,{hooks,routeReply:url=>{
  const data=reply(url);
  if(data.routes[0].legs.length===2)data.routes=[path];
  return data;
 }});
 await p.evaluate(({path,points,multi})=>multi?navTest.multi(path,points):navTest.station(path,points[1]),{path,points:[start,station,end],multi});
 await begin(p);await fix(p,start);
 return h;
}
async function reachStation(p){
 await fix(p,point(100,20),{seconds:8});await halt(p,station,13);
}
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
 await expect(pauseButton(p)).toBeVisible();
}
async function openPause(p){
 await pauseButton(p).press('Enter');
 await expect(dialog(p)).toHaveAccessibleName('Feuille en pause');await expect(p.locator('#itineraryContent')).toBeFocused();
}
async function closedPause(p){
 await expect(dialog(p)).toBeHidden();await expect(p.locator('#itineraryRows')).toBeEmpty();
 await expect(p.locator('#itineraryCaption')).toBeEmpty();await expect(pauseButton(p)).toBeFocused();
}
const map=p=>p.locator('#sheetMap'),picture=p=>p.locator('#sheetMapPicture');
const buttons=p=>p.locator('#itineraryRows .sheet-locate');
const details=p=>p.locator('#sheetMapNear'),whole=p=>p.locator('#sheetMapFull'),back=p=>p.locator('#sheetMapClose');
const scroll=p=>p.locator('#itineraryContent').evaluate(e=>e.scrollTop);
const instruction=p=>p.locator('#sheetMapCue'),extra=p=>p.locator('#sheetMapNote');

async function locate(p,i,title){
 const b=buttons(p).nth(i);
 await reachable(b);await target44(b);
 const pos=await scroll(p);
 await b.press('Enter');await expect(map(p)).toHaveAccessibleName(title);
 await expect(extra(p)).toContainText('GPS en pause.');
 await expect(map(p)).not.toContainText(/Position actuelle|restant|Vous êtes ici/);
 await expect(p.locator('#sheetMapBody')).toBeFocused();
 await expect(picture(p)).toHaveAccessibleName(/Détail.*nord en haut/i);
 await expect(picture(p).locator('[data-mark]')).toHaveCount(1);
 await expect(picture(p).locator('[data-line]')).toHaveCount(1);
 await expect(picture(p)).toContainText('Nord');await expect(picture(p)).toContainText('≈');
 await expect(details(p)).toHaveAttribute('aria-pressed','true');await target44(back(p));
 return pos;
}
async function exit(p,i,pos){
 await p.keyboard.press('Escape');await expect(map(p)).toBeHidden();
 await expect(buttons(p).nth(i)).toBeFocused();
 if(pos!==undefined)expect(await scroll(p)).toBe(pos);
 await expect(picture(p)).toBeEmpty();await expect(instruction(p)).toBeEmpty();
 await expect(picture(p)).not.toHaveAttribute('aria-label',/.+/);
}
const pauseButton=p=>p.locator('#pausedItinerary');
const bookmark='Repère avant la pause',paused='Feuille en pause',stopped='Après l’arrêt';
const distance=p=>p.locator('#sheetMapDistance');
const shape=p=>picture(p).locator('[data-line]').getAttribute('points');
async function interrupted(p){
 await p.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
 });
}
async function empty(p){
 await expect(dialog(p)).toBeHidden();await expect(map(p)).toBeHidden();
 await expect(picture(p)).toBeEmpty();await expect(rows(p)).toHaveCount(0);
 await expect(instruction(p)).toBeEmpty();await expect(extra(p)).toBeEmpty();
}
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • repère avant la pause, ancien GPS ignoré, reprise volontaire',async({page:p},t)=>{
  const r=trace([[0,0],[100,0],[100,50],[250,50]],ign?'ign':'osrm');
  const [,b,c]=r.legs[0].steps;
  (ign?b.attributes:b).name='Rue des Lilas';(ign?c.attributes:c).name='Rue du Port';
  if(!ign)Object.assign(b,{ref:'D1090',destinations:'Gap, Lyon, Valence'});
  const h=await startRoute(p,{r,ign,sound:true}),count=h.calls.length;
  await fix(p,point(40,0),{seconds:4});await pause(p);
  const before=await health(p);
  await openPause(p);await expect(buttons(p)).toHaveCount(5);
  await expect(buttons(p).nth(1)).toHaveAccessibleName(/Rue des Lilas.*Repère avant la pause/);
  const pos=await locate(p,1,bookmark),detail=await shape(p);
  await expect(distance(p)).toContainText('100 m');await expect(instruction(p)).toContainText('Rue des Lilas');
  await fix(p,end,{seconds:7,watch:0});expect(await shape(p)).toBe(detail);
  await ui(p,'Start').evaluate(e=>e.click());await expect(map(p)).toBeVisible();
  if(!ign){
   await expect(p.locator('#sheetMapPanel')).toContainText('D 1090 · Vers Gap, Lyon, Valence');
   await shot(p,t,'virage');await checkAccessibility(p,t,'repere-en-pause');
  }
  await whole(p).click();await expect(picture(p)).toHaveAccessibleName(/Trajet entier/);
  expect(await shape(p)).not.toBe(detail);await checkOverflow(p);
  await exit(p,1,pos);await p.keyboard.press('Escape');await closedPause(p);
  expect(await health(p)).toEqual(before);expect(h.calls).toHaveLength(count);
  await ui(p,'Start').click();await empty(p);expect(await watches(p)).toBe(2);
  await fix(p,point(100,20),{seconds:12});await pause(p);await openPause(p);
  await locate(p,2,bookmark);await expect(instruction(p)).toContainText('Rue du Port');
  expect(h.errors).toEqual([]);
 });
 test(provider+' • prise en charge puis station, étapes et repères renouvelés',async({page:p},t)=>{
  const h=await meetings(p,{ign,station:'during'});await halt(p);
  const before=await health(p);
  await openSheet(p);await expect(buttons(p)).toHaveCount(9);
  await locate(p,2,stopped);await expect(instruction(p)).toContainText('Station');
  await expect(distance(p)).toContainText('Étape 2/4');
  const incoming=await shape(p);
  await whole(p).click();await expect(picture(p)).toHaveAccessibleName(/Étape entière/);
  if(ign)await shot(p,t,'etape');
  await exit(p,2);await locate(p,3,stopped);expect(await shape(p)).not.toBe(incoming);
  await expect(distance(p)).toContainText('Étape 3/4 · 0 m');
  await ui(p,'Continue').evaluate(e=>e.click());await expect(map(p)).toBeVisible();
  await exit(p,3);await leave(p);expect(await health(p)).toEqual(before);
  await ui(p,'Continue').click();await fix(p,pickup,{speed:0,seconds:15});
  await fix(p,point(220,165),{seconds:21});await halt(p,during,27);
  await openSheet(p);await expect(buttons(p)).toHaveCount(6);
  await locate(p,2,stopped);await expect(instruction(p)).toContainText('Dépose');
  await expect(distance(p)).toContainText('Étape 3/4');
  await exit(p,2);await leave(p);expect(await watches(p)).toBe(2);
  expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);
 });
 test(provider+' • à la pompe hors connexion, viser le départ routier et conserver le plein',async({page:p},t)=>{
  const h=await prepare(p,{ign,leaflet:ign});await enter(p);
  await sample(p,20,90,0);await sample(p,22,89,0);
  await ui(p,'PumpOpen').click();await ui(p,'RangeMode').selectOption('liters');
  await ui(p,'RangeAmount').fill('5');await ui(p,'RangeCons').fill('5');await ui(p,'RangeReserve').fill('30');
  await ui(p,'RangeSave').click();await p.context().setOffline(true);
  const before=await health(p),note=await ui(p,'RangeAlert').textContent();
  await openSheet(p);await locate(p,0,stopped);
  await expect(instruction(p)).toContainText('90 m de la station');
  await expect(extra(p)).toContainText('90 m à vol d’oiseau');await expect(extra(p)).toContainText('Accès aux pompes');
  await expect(distance(p)).toContainText('Étape 2/2 · 0 m');
  if(!ign)await shot(p,t,'pompe');
  await exit(p,0);await leave(p);expect(await health(p)).toEqual(before);await unchanged(p,h);
  expect(await ui(p,'RangeAlert').textContent()).toEqual(note);
  await ui(p,'Continue').click();await empty(p);expect(await watches(p)).toBe(2);
 });
 test(provider+' • rendez-vous en retrait du tracé',async({page:p})=>{
  const h=await meetings(p,{ign,offset:true});await fix(p,point(120,40),{seconds:4,speed:5});
  await halt(p);await openSheet(p);await locate(p,0,stopped);
  await expect(instruction(p)).toContainText('50 m du point de prise en charge');
  await expect(extra(p)).toContainText('50 m à vol d’oiseau');await expect(extra(p)).not.toContainText('pompes');
  await exit(p,0);await leave(p);await expect(ui(p,'PlaceOpen')).toBeVisible();expect(h.errors).toEqual([]);
 });
}
test('nouveau trajet chargé après recalcul',async({page:p})=>{
 const h=await startRoute(p);h.control.reply=r=>r.fulfill({json:reply(r.request().url())});
 await offroute(p);await expect(ui(p,'Summary')).toContainText('recalculé');
 await pause(p);const count=h.calls.length;await openPause(p);
 await locate(p,1,/pause/);await expect(instruction(p)).toContainText('Rue publique B');
 await expect(map(p)).not.toContainText(/Repère 1|Position actuelle|T1/);
 await exit(p,1);expect(h.calls).toHaveLength(count);expect(h.errors).toEqual([]);
});
test('recalcul avant la halte, nouvelle voie',async({page:p})=>{
 const h=await via(p);
 h.control.reply=r=>{
  const data=reply(r.request().url());data.routes[0].legs.at(-1).steps[1].name='Voie du nouveau tracé';
  return r.fulfill({json:data});
 };
 await offroute(p);await expect(ui(p,'Summary')).toContainText('recalculé');
 await fix(p,point(100,80),{seconds:320,speed:4});await fix(p,station,{speed:0,seconds:329});await halt(p,station,332);
 await openSheet(p);await locate(p,1,stopped);await expect(instruction(p)).toContainText('Voie du nouveau tracé');
 await expect(map(p)).not.toContainText('Rue publique B');await exit(p,1);await leave(p);expect(h.errors).toEqual([]);
});
test('pause après redémarrage de la deuxième étape',async({page:p})=>{
 const h=await via(p);await reachStation(p);
 await ui(p,'Continue').click();await fix(p,station,{seconds:18});await pause(p);await openPause(p);
 await expect(buttons(p)).toHaveCount(3);await locate(p,0,paused);
 await expect(distance(p)).toContainText('Étape 2/2 · 0 m');
 await expect(instruction(p)).toContainText('Repartir de la station');expect(h.errors).toEqual([]);
});
test('portion payante limitée à la bonne manœuvre',async({page:p})=>{
 const h=await startRoute(p,{hooks:'navTest.paid=()=>{const s=guidance.model.steps[2];guidance.tollSections={paid:{from:s.at,to:s.end,coordinates:guidance.model.points.slice(2,4)},ranges:[]}}'});
 await p.evaluate(()=>navTest.paid());await pause(p);await openPause(p);await locate(p,2,paused);
 await expect(map(p)).toContainText('Portion payante');await expect(map(p)).not.toContainText('€');
 await exit(p,2);await locate(p,0,paused);await expect(map(p)).not.toContainText('Portion payante');expect(h.errors).toEqual([]);
});
test('boucle, deux passages et deux orientations distinctes',async({page:p})=>{
 const r=trace([[0,0],[100,0],[100,100],[0,100],[0,0],[0,-80]]);
 const h=await startRoute(p,{r});await pause(p);await openPause(p);
 await locate(p,0,paused);const first=await shape(p);await exit(p,0);
 await locate(p,4,/pause/);expect(await shape(p)).not.toBe(first);expect(h.errors).toEqual([]);
});
test('précision insuffisante, aucun repère historique',async({page:p})=>{
 const h=await startRoute(p);await fix(p,point(40,0),{accuracy:95,seconds:4});
 await pause(p);await openPause(p);await expect(dialog(p)).not.toContainText(bookmark);
 await locate(p,1,paused);await expect(map(p)).not.toContainText(bookmark);expect(h.errors).toEqual([]);
});
test('géométrie dégradée après une première lecture, seul le texte reste disponible',async({page:p})=>{
 const h=await startRoute(p,{hooks:'navTest.forget=()=>guidance.model.traceOffsets=null'});
 await pause(p);await openPause(p);await locate(p,0,paused);await exit(p,0);
 await p.keyboard.press('Escape');await p.evaluate(()=>navTest.forget());await openPause(p);
 await expect(buttons(p)).toHaveCount(0);await expect(rows(p)).toHaveCount(5);
 await expect(picture(p)).toBeEmpty();expect(h.errors).toEqual([]);
});
for(const stop of [false,true])test('interruption sans reprise • '+(stop?'halte':'pause'),async({page:p})=>{
 const h=stop?await via(p):await startRoute(p);
 if(stop){await reachStation(p);await openSheet(p)}else{await pause(p);await openPause(p)}
 await locate(p,0,stop?stopped:paused);
 const before=await health(p);await interrupted(p);await empty(p);
 expect(await health(p)).toEqual(before);expect(h.errors).toEqual([]);
});
for(const change of ['trip.base.duration+=2','guidance.epoch++'])test('invalidation immédiate • '+change,async({page:p})=>{
 const h=await startRoute(p,{hooks:'navTest.change=()=>{'+change+'}'});
 await pause(p);await openPause(p);await locate(p,0,paused);
 await p.evaluate(()=>{navTest.change();document.querySelector('#sheetMapFull').click()});
 await empty(p);expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('200 %, portrait et paysage, retour à la bonne page',async({page:p},t)=>{
 const r=trace(Array.from({length:28},(_,i)=>[Math.floor((i+1)/2)*25,Math.floor(i/2)*25]));
 r.legs[0].steps[16].name='Rue <publique> '+'É'.repeat(140);
 const h=await startRoute(p,{r,prepare:false});await begin(p);
 await fix(p,r.geometry.coordinates[15]);await pause(p);await openPause(p);await enlargeText(p);
 await expect(p.locator('#itineraryCounter')).toHaveText('Page 2 / 3');
 const i=await rows(p).evaluateAll(rs=>rs.findIndex(e=>e.classList.contains('choice-highlight')));
 await locate(p,i,bookmark);await expect(map(p).locator('publique')).toHaveCount(0);
 await readingOverflow(p);await p.setViewportSize({width:800,height:360});await readingOverflow(p);
 await reachable(whole(p));await whole(p).press('Enter');await shot(p,t,'paysage');
 await reachable(back(p));await exit(p,i);
 await expect(p.locator('#itineraryCounter')).toHaveText('Page 2 / 3');
 await p.locator('#itineraryPrev').click();await locate(p,0,paused);
 await expect(instruction(p)).toContainText('Départ');expect(h.errors).toEqual([]);
});
