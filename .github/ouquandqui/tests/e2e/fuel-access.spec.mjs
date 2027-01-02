import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const select=(page,id='B')=>page.locator('[data-guidance-station='+id+']').click();
const apply=page=>page.locator('#guidanceFuelApply').click();
const svg=page=>page.locator('#fuelRouteDrawing');
const zoom=page=>page.locator('#fuelRouteZoom');
const path=page=>svg(page).locator('path').nth(1).getAttribute('d');
const view=page=>page.locator('#fuelRouteView');
const status=page=>page.locator('#fuelReviewStatus');
const stamp=(page,t)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
function station(id,lon,lat,price){
 return {id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[lat,lon],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
async function setup(page,{leaflet=false,multi=false,edit=()=>{},hooks=""}={}){
 const h=await fixture(page,{leaflet,ign:multi,hooks,routeReply:url=>{
  const data=reply(url),route=multi?data:data.routes[0];
  if(route.legs.length>1)edit(route,data);
  return data;
 }});
 const rows=[station('B',5.002,44.999,1.65),station('C',5.003,45,1.51)];
 h.fuelCalls=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.fuelCalls++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 const nodes=[start,[5.001,45],[5.004,45.003],end];
 await page.evaluate(({multi,nodes,route})=>{
  if(multi)navTest.multi(route,nodes);
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=nodes[0];gpsTest.gets++;
   ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{multi,nodes,route:road(nodes,'ign')});
 await begin(page);await fix(page,start);
 if(multi)await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSearch').click();
 await expect(page.locator('[data-guidance-station=B]')).toBeEnabled();
 h.reads=async()=>[h.fuelCalls,h.calls.length,await page.evaluate(()=>gpsTest.gets)];
 h.count=await h.reads();
 await select(page);
 return h;
}
async function paused(page,h){
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}

const panel=p=>p.locator('#fuelAccess'),open=p=>panel(p).locator('summary');
const content=p=>p.locator('#fuelAccessContent'),side=(p,i)=>content(p).locator('.fuel-access-grid>div').nth(i);
const choice=p=>p.locator('#guidanceFuelApply');
const back=p=>p.locator('#guidanceFuelBack').click();
const close=p=>p.locator('#guidanceFuelClose').click();
const state=p=>p.evaluate(()=>[gpsTest.spoken.length,gpsTest.wakes.length,gpsTest.gets,gpsTest.cleared.length]);
async function expand(p){
 await expect(panel(p)).toBeVisible();await expect(panel(p)).not.toHaveAttribute('open','');
 await reachable(open(p));await target44(open(p));await open(p).press('Enter');
 await expect(content(p)).toBeVisible();
}
async function empty(p){
 await expect(panel(p)).toBeHidden();await expect(content(p)).toBeEmpty();
 await expect(panel(p)).not.toHaveAttribute('open','');
}
async function shot(p,t,n){
 await panel(p).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await t.attach('entree-'+n,{body:await p.screenshot(),contentType:'image/png'});
}
function nameRoads(route){
 const [a,b]=route.legs;
 for(const [leg,incoming] of [[a,true],[b,false]]){
  const [start,turn]=leg.steps;
  (start.attributes||start).name=incoming?'Route du Lac':'Route du Pont';
  (turn.attributes||turn).name=incoming?'Rue du Moulin':'Rue du Port';
 }
 Object.assign(a.steps[1],{ref:'D1090',destinations:'Centre'});
}
for(const multi of [false,true]){
 const provider=multi?'IGN avec remplacement':'OSRM avec ajout';
 test(provider+' • deux portions distinctes, ni GPS ni requête à la lecture',async({page:p},t)=>{
  const h=await setup(p,{leaflet:!multi,multi,edit:nameRoads});
  const initial=await state(p),line=await path(p);
  await expand(p);await expect(content(p)).toContainText('Aire B');
  await expect(side(p,0)).toContainText('Rue du Moulin');
  await expect(side(p,1)).toContainText('Route du Pont');await expect(side(p,1)).toContainText('Rue du Port');
  await expect(side(p,1)).not.toContainText('Rue du Moulin');
  await expect(content(p)).not.toContainText(/Point public|Position actuelle|restant/);
  if(!multi){
   await expect(side(p,0)).toContainText('111 m avant l’accès');
   await expect(side(p,1)).toContainText('236 m après le départ');
   await expect(side(p,0)).toContainText('D 1090 · Vers Centre');
   await checkAccessibility(p,t,'acces-station');
  }else await expect(content(p)).not.toContainText('D 1090');
  await shot(p,t,multi?'remplacement':'ajout');await checkOverflow(p);
  await zoom(p).click();await expect(content(p)).toBeVisible();expect(await path(p)).not.toBe(line);
  await open(p).press('Space');await expect(content(p)).toBeHidden();await expect(open(p)).toBeFocused();
  expect(await state(p)).toEqual(initial);expect(await h.reads()).toEqual(h.count);await paused(p,h);
 });
 test(provider+' • retour, autre station, fermeture, aucun extrait résiduel',async({page:p})=>{
  const h=await setup(p,{multi});await expand(p);await back(p);await empty(p);
  await expect(p.locator('[data-guidance-station=B]')).toBeFocused();
  await select(p,'C');await expand(p);await expect(content(p)).toContainText('Aire C');
  await expect(content(p)).not.toContainText('Aire B');await close(p);await empty(p);
  expect(await h.reads()).toEqual(h.count);await paused(p,h);
 });
 test(provider+' • la validité expire pendant la lecture',async({page:p})=>{
  const h=await setup(p,{multi});await expand(p);await stamp(p,301);
  await empty(p);await expect(choice(p)).toBeHidden();await expect(view(p)).toBeHidden();
  expect(await h.reads()).toEqual(h.count);await paused(p,h);
 });
 test(provider+' • tri sans changement de tracé',async({page:p})=>{
  const h=await setup(p,{multi});await expand(p);const cues=await content(p).textContent();
  await p.locator('#fuelOrderKey').selectOption('price');
  await expect(content(p)).toBeVisible();expect(await content(p).textContent()).toEqual(cues);
  expect(await h.reads()).toEqual(h.count);await paused(p,h);
 });
}
test('aucune indication intermédiaire visible, ne pas inventer un virage à l’arrivée',async({page:p})=>{
 const h=await setup(p);await back(p);await select(p,'C');await expand(p);
 await expect(side(p,0)).toContainText('Aucune autre indication');await expect(side(p,0).locator('li')).toHaveCount(0);
 await expect(side(p,1).locator('li')).toHaveCount(1);await paused(p,h);
});
test('pompe en retrait, aucune distance routière inventée',async({page:p},t)=>{
 const h=await setup(p,{edit:(r,data)=>{
  if(r.legs[0].end!=='5.002,44.999')return;
  data.routes[0]=road([start,[5.002,44.9995],end]);data.waypoints[1].location=[5.002,44.9995];
 }});
 await expand(p);await expect(content(p)).toContainText('56 m à vol d’oiseau');
 await expect(side(p,0)).toContainText('56 m avant l’accès');await shot(p,t,'retrait');
 await expect(content(p)).toContainText('Accès aux pompes à vérifier');await paused(p,h);
});
test('demi-tour annoncé, l’ouverture du volet ne vaut pas accord',async({page:p},t)=>{
 const h=await setup(p,{edit:r=>r.legs[0].steps[1].maneuver.modifier='uturn'});
 await expand(p);await expect(side(p,0)).toContainText('demi-tour');await shot(p,t,'demitour');
 await expect(choice(p)).toBeDisabled();await expect(p.locator('#fuelApproachConsent')).not.toBeChecked();
 await back(p);await empty(p);await paused(p,h);
});
test('modification des litres, exclure tout ancien extrait',async({page:p})=>{
 const h=await setup(p);await expand(p);
 await p.locator('#guidanceFuelLiters').evaluate(e=>{e.value='47';e.dispatchEvent(new Event('input',{bubbles:true}))});
 await empty(p);await expect(choice(p)).toBeHidden();await paused(p,h);
});
test('accès absent à la nouvelle vérification, retour obligatoire à la recherche',async({page:p})=>{
 const h=await setup(p);await expand(p);
 h.control.reply=r=>{
  const data=reply(r.request().url());
  return r.fulfill({json:data.routes[0].legs.length===2?{code:'NoRoute'}:data});
 };
 await apply(p);await expect(p.locator('#fuelReviewRefresh')).toBeVisible();
 await empty(p);await expect(choice(p)).toBeHidden();await paused(p,h);
});
test('revérification interrompue, aucune reprise automatique',async({page:p})=>{
 const h=await setup(p);await expand(p);let release;
 const delayed=new Promise(r=>release=r);
 h.control.reply=async r=>{await delayed;await r.abort().catch(()=>{})};
 try{
  await apply(p);await expect(p.locator('#fuelReviewCancel')).toBeVisible();await empty(p);
  await p.locator('#fuelReviewCancel').click();await expect(status(p)).toContainText('interrompue');
 }finally{release()}
 await expand(p);await expect(content(p)).toContainText('Aire B');await paused(p,h);
});
for(const part of ['entrée','sortie','panneau'])test(part+' modifié à géométrie constante, confirmation renouvelée',async({page:p},t)=>{
 const h=await setup(p);await expand(p);const line=await path(p);
 h.control.reply=r=>{
  const data=reply(r.request().url()),legs=data.routes[0].legs;
  if(legs.length===2){
   if(part==='panneau')legs[0].steps[1].destinations='Grenoble';
   else legs[part==='entrée'?0:1].steps[1].name='Nouvelle voie';
  }
  return r.fulfill({json:data});
 };
 await apply(p);await expect(status(p)).toContainText('Manœuvres autour de la station modifiées');
 expect(await path(p)).toEqual(line);await expand(p);
 await expect(side(p,part==='sortie'?1:0)).toContainText(part==='panneau'?'Vers Grenoble':'Nouvelle voie');
 if(part==='sortie')await shot(p,t,'revision');
 await paused(p,h);await apply(p);await expect(p.locator('#guidanceFuelDialog')).toBeHidden();
 await empty(p);await expect(p.locator('#guidanceTargetName')).toContainText('Aire B');expect(await watches(p)).toBe(2);
 expect(h.errors).toEqual([]);
});
test('absence de correspondance exploitable, aucune indication fabriquée',async({page:p})=>{
 const h=await setup(p,{hooks:'navTest.clear=()=>{guidance.fuel.rows.find(s=>s.id==="B").path.access=null}'});
 await back(p);await p.evaluate(()=>navTest.clear());await select(p);await expand(p);
 await expect(content(p)).toContainText('Manœuvres non vérifiables');await expect(content(p).locator('li')).toHaveCount(0);
 await paused(p,h);
});
test('lecture hors connexion de la proposition, sans appel ni modification du trajet',async({page:p})=>{
 const h=await setup(p);await p.context().setOffline(true);await expand(p);await expect(content(p)).toContainText('Aire B');
 await open(p).click();await close(p);await empty(p);expect(await h.reads()).toEqual(h.count);await paused(p,h);
});
test('libellés longs, texte agrandi à 200 %, paysage, clavier',async({page:p},t)=>{
 const h=await setup(p,{edit:r=>r.legs[0].steps[1].name='Rue <publique> '+'É'.repeat(145)});
 await enlargeText(p);await expand(p);await expect(content(p)).toContainText('Rue <publique>');
 await expect(content(p).locator('publique')).toHaveCount(0);await readingOverflow(p);
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);await reachable(open(p));
 await shot(p,t,'paysage');await open(p).press('Enter');await expect(content(p)).toBeHidden();await paused(p,h);
});
