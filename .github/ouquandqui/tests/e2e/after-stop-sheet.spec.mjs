import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches,offroute} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {meetings,pickup,dropoff,during} from '../helpers/guided-meetings.mjs';
import {prepare,enter,sample,unchanged} from '../helpers/recessed-station.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,s)=>p.locator('#guidance'+s);
const read=p=>p.locator('#afterStopItinerary'),dialog=p=>p.locator('#itineraryDialog');
const rows=p=>p.locator('#itineraryRows li');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('halte-'+n,{body,contentType:'image/png'}));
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
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • prise en charge, station, dépose et départs explicites',async({page:p},t)=>{
  const h=await meetings(p,{ign,station:'during'});await halt(p);
  const before=await health(p);
  await controls(p);await target44(read(p));
  await read(p).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  if(!ign)await shot(p,t,'acces');
  await openSheet(p);await expect(rows(p)).toHaveCount(9);
  await expect(rows(p).first()).toContainText('Étape 2/4 · 0 m');
  await expect(rows(p).first()).toContainText('Repartir du point de prise en charge');
  await expect(rows(p).nth(2)).toContainText('Station');
  await expect(rows(p).nth(3)).toContainText('Étape 3/4 · 0 m');
  await expect(rows(p).nth(5)).toContainText('Dépose');
  await expect(rows(p).nth(6)).toContainText('Étape 4/4 · 0 m');
  await expect(rows(p).last()).toContainText('Arrivée prévue');
  await expect(dialog(p)).not.toContainText('Place A publique');
  if(ign)await shot(p,t,'ensemble');
  await readingOverflow(p);await checkAccessibility(p,t,'feuille-halte');
  await ui(p,'Continue').evaluate(e=>e.click());await expect(dialog(p)).toBeVisible();
  expect(await health(p)).toEqual(before);await leave(p);
  await expect(ui(p,'Continue')).toHaveAccessibleName('Repartir vers la station');
  await ui(p,'Continue').click();await fix(p,pickup,{speed:0,seconds:15});
  await expect(read(p)).toBeHidden();await fix(p,point(220,165),{seconds:21});
  await halt(p,during,27);await openSheet(p);
  await expect(rows(p)).toHaveCount(6);await expect(rows(p).first()).toContainText('Étape 3/4 · 0 m');
  await expect(dialog(p)).not.toContainText('Étape 2/4');
  await p.locator('#itineraryClose').click();await closed(p);
  await expect(ui(p,'Continue')).toHaveAccessibleName('Repartir vers le point de dépose');
  expect(await watches(p)).toBe(2);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 });
 test(provider+' • rendez-vous en retrait, départ à l’accès et compteur à zéro',async({page:p},t)=>{
  const h=await meetings(p,{ign,offset:true});await fix(p,point(120,40),{seconds:4,speed:5});
  await halt(p);await openSheet(p);
  await expect(rows(p).first()).toContainText('Départ routier à environ 50 m du point de prise en charge');
  await expect(rows(p).first()).toContainText('Étape 2/3 · 0 m');
  await expect(rows(p).nth(1)).toContainText('150 m');
  if(!ign)await shot(p,t,'acces-route');
  await leave(p);await expect(ui(p,'PlaceOpen')).toBeVisible();expect(h.errors).toEqual([]);
 });
 test(provider+' • lecture à la pompe hors connexion, note de carburant conservée',async({page:p},t)=>{
  const h=await prepare(p,{ign,leaflet:ign});await enter(p);await expect(read(p)).toBeHidden();
  await sample(p,20,90,0);await sample(p,22,89,0);
  await ui(p,'PumpOpen').click();await ui(p,'RangeMode').selectOption('liters');
  await ui(p,'RangeAmount').fill('5');await ui(p,'RangeCons').fill('5');await ui(p,'RangeReserve').fill('30');
  await ui(p,'RangeSave').click();await p.context().setOffline(true);
  const before=await health(p),note=await ui(p,'RangeAlert').textContent();
  await openSheet(p);await expect(rows(p)).toHaveCount(3);
  await expect(rows(p).first()).toContainText('Départ routier à environ 90 m de la station');
  if(ign)await shot(p,t,'pompe');
  await leave(p);expect(await health(p)).toEqual(before);await unchanged(p,h);
  expect(await ui(p,'RangeAlert').textContent()).toEqual(note);
  await ui(p,'Continue').click();await expect(read(p)).toBeHidden();
  await expect(ui(p,'RangeAlert')).toContainText('en attente');expect(await watches(p)).toBe(2);
 });
 test(provider+' • perte de signal et passage en mouvement sans feuille',async({page:p})=>{
  const h=await meetings(p,{ign});await fix(p,point(120,40),{seconds:4,speed:5});
  for(const seconds of [11,14,16])await fix(p,pickup,{speed:9,seconds});
  await p.evaluate(()=>gpsTest.callbacks[0].fail({code:2}));await ui(p,'MoreButton').click();
  await p.locator('#guidanceInfo > summary').click();await expect(read(p)).toBeHidden();
  await expect(ui(p,'Continue')).toBeHidden();expect(h.errors).toEqual([]);
 });
 test(provider+' • nouvelle étape, seule la destination reste à parcourir',async({page:p})=>{
  const h=await meetings(p,{ign});await halt(p);await openSheet(p);await leave(p);
  await ui(p,'Continue').click();await fix(p,pickup,{seconds:15,speed:0});
  await fix(p,point(270,230),{seconds:23,speed:5});await halt(p,dropoff,32);
  await openSheet(p);await expect(rows(p)).toHaveCount(3);
  await expect(rows(p).first()).toContainText('Repartir du point de dépose');
  await expect(dialog(p)).not.toContainText('Prise en charge');await leave(p);
  await expect(ui(p,'Continue')).toHaveAccessibleName('Repartir vers la destination');expect(h.errors).toEqual([]);
 });
 test(provider+' • en arrière-plan, fermeture sans repartir ni nouveau suivi',async({page:p})=>{
  const h=await meetings(p,{ign});await halt(p);await openSheet(p);const before=await health(p);
  await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
  await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
  await expect(ui(p,'Continue')).toBeVisible();expect(await health(p)).toEqual(before);
  await openSheet(p);await leave(p);expect(h.errors).toEqual([]);
 });
}
test('station • dernier GPS tardif, aucune nouvelle requête ni voix',async({page:p})=>{
 const h=await via(p);await reachStation(p);
 const before=await health(p),n=h.calls.length;await openSheet(p);const text=await dialog(p).textContent();
 await fix(p,end,{seconds:32,watch:0});expect(await dialog(p).textContent()).toBe(text);
 await leave(p);expect(await health(p)).toEqual(before);expect(h.calls).toHaveLength(n);expect(h.errors).toEqual([]);
});
test('multi • reprendre puis arrivée finale sans feuille de départ',async({page:p})=>{
 const h=await via(p,{multi:true});await reachStation(p);await openSheet(p);
 await expect(rows(p).first()).toContainText('Étape 2/2 · 0 m');await leave(p);
 await ui(p,'Continue').click();await fix(p,station,{seconds:18,speed:0});
 for(let i=1;i<=5;i++)await fix(p,[station[0]+(end[0]-station[0])*i/5,station[1]],{seconds:18+i*6});
 for(let i=1;i<9;i++)await fix(p,[end[0],station[1]+(end[1]-station[1])*i/9],{seconds:48+i*6});
 await fix(p,end,{seconds:102,speed:0});await fix(p,end,{seconds:105,speed:0});
 await expect(ui(p,'Instruction')).toHaveText('Arrivée');await expect(ui(p,'Continue')).toBeHidden();
 await expect(read(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('modifier le trajet en lecture invalide aussi les indications après la halte',async({page:p})=>{
 const h=await via(p,{hooks:'navTest.change=()=>{trip.base.duration+=2};'});await reachStation(p);await openSheet(p);
 await p.evaluate(()=>{navTest.change();document.querySelector('#itineraryNext').dispatchEvent(new Event('click'))});
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
 await expect(ui(p,'Return')).toBeVisible();await expect(read(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('station • la fermeture du guidage efface la feuille',async({page:p})=>{
 const h=await via(p);await reachStation(p);await openSheet(p);await leave(p);
 await ui(p,'Stop').click();await expect(ui(p,'Dialog')).toBeHidden();
 await ui(p,'Open').click();await expect(read(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);expect(h.errors).toEqual([]);
});
test('station • la portion payante reste sur le tronçon concerné et le panneau sur la sortie',async({page:p})=>{
 const path=road([start,station,end]),s=path.legs[1].steps[1];
 s.maneuver.type='off ramp';Object.assign(s,{ref:'D1090',exits:'12a',destinations:'Grenoble'});
 const h=await via(p,{path,hooks:'navTest.paid=()=>{const s=guidance.model.steps[4];guidance.tollSections={paid:{from:s.at,to:s.end,coordinates:guidance.model.points.slice(-2)},ranges:[]}}'});
 await p.evaluate(()=>navTest.paid());await reachStation(p);await openSheet(p);
 await expect(dialog(p).locator('.guidance-paid-badge')).toHaveCount(1);await expect(rows(p).nth(1)).toContainText('Portion payante');
 await expect(rows(p).nth(1)).toContainText('12a');await expect(rows(p).nth(1)).toContainText('Grenoble');
 await expect(dialog(p)).not.toContainText('€');await leave(p);expect(h.errors).toEqual([]);
});
function longTrip(){
 const path=road([start,station,end]);
 const tail=trace(Array.from({length:28},(_,i)=>[100+Math.floor((i+1)/2)*15,50+Math.floor(i/2)*15]));
 tail.legs[0].start=station.join(',');
 path.legs[1]=tail.legs[0];path.geometry.coordinates.splice(3,2,...tail.geometry.coordinates.slice(1));
 path.distance=path.legs[0].distance+tail.distance;path.duration=path.distance/10;return path;
}
test('long parcours • parcourir la suite puis revenir au début de la nouvelle étape',async({page:p},t)=>{
 const h=await via(p,{path:longTrip()});await reachStation(p);await openSheet(p);
 await expect(p.locator('#itineraryCounter')).toHaveText('Page 1 / 3');
 await p.locator('#itineraryNext').click();await p.locator('#itineraryNext').click();
 await expect(rows(p).last()).toContainText('Arrivée prévue');await shot(p,t,'page');
 await leave(p);await openSheet(p);await expect(rows(p).first()).toContainText('Étape 2/2 · 0 m');
 await leave(p);expect(h.errors).toEqual([]);
});
test('lecture à 200 %, paysage, clavier et nom de voie traité comme texte',async({page:p},t)=>{
 const path=longTrip();path.legs[1].steps[1].name='Rue <publique> '+'É'.repeat(140);
 const h=await via(p,{path});await reachStation(p);await enlargeText(p);
 await controls(p);await reachable(read(p));await openSheet(p);
 await expect(dialog(p).locator('publique')).toHaveCount(0);await expect(rows(p).nth(1)).toContainText('Rue <publique>');
 await readingOverflow(p);await shot(p,t,'lecture');
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);await reachable(p.locator('#itineraryNext'));
 await p.locator('#itineraryNext').press('Enter');await shot(p,t,'paysage');await reachable(p.locator('#itineraryClose'));
 await leave(p);await checkOverflow(p);expect(h.errors).toEqual([]);
});
test('recalcul avant la halte • feuille du parcours recalculé',async({page:p})=>{
 const h=await via(p);
 h.control.reply=r=>{
  const data=reply(r.request().url());data.routes[0].legs.at(-1).steps[1].name='Voie du nouveau tracé';
  return r.fulfill({json:data});
 };
 await offroute(p);await expect.poll(()=>h.calls.length).toBe(3);
 await expect(ui(p,'Summary')).toContainText('recalculé');
 await fix(p,point(100,80),{seconds:320,speed:4});await fix(p,station,{speed:0,seconds:329});await halt(p,station,332);
 await openSheet(p);await expect(dialog(p)).toContainText('Voie du nouveau tracé');
 await expect(dialog(p)).not.toContainText('Rue publique B');await leave(p);expect(h.errors).toEqual([]);
});
