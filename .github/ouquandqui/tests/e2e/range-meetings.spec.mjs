import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {geocodingPattern,addressFeature,placesResponse} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const pickup=point(120,130),dropoff=point(270,320),during=point(220,230),after=point(330,420);
const forecast=p=>p.locator('#guidanceRangeForecast'),alert=p=>p.locator('#guidanceRangeAlert');
const fuel=p=>p.locator('#guidanceFuelOpen'),target=p=>p.locator('#guidanceTargetTitle');
const shot=async(p,t,name)=>t.attach('autonomie-rencontres-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function meetings(p,{ign=false,station=null,offset=false,long=false}={}){
 const first=long?point(1200,130):pickup;
 const h=await fixture(p,{ign,leaflet:ign,routeReply:url=>{
  const data=reply(url);
  if(offset&&(ign?data.portions:data.routes[0].legs).length===3){
   const path=road([start,pickup,dropoff,end],ign?'ign':'osrm');
   return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
  }
  return data;
 }});
 await p.route(geocodingPattern,r=>{
  const name=new URL(r.request().url()).searchParams.get('q');
  const place=name.includes('Place A')?(offset?point(70,130):first):dropoff;
  return r.fulfill({json:placesResponse(addressFeature(...place,name))});
 });
 await p.locator('#ridesTab').click({timeout:3000});
 await p.locator('#meetingPickup').fill('Place A publique');
 await p.locator('#meetingDropoff').fill('Place B publique');
 await p.locator('#meetingStationPosition').selectOption(station||'after');
 await p.locator('#meetingCalculate').click();
 await expect(p.locator('#meetingStatus')).toContainText('partagés');
 p.once('dialog',d=>d.accept());await p.locator('#meetingApply').click();
 await expect(p.locator('#meetingOrder')).toContainText('Place A publique');
 if(station){
  const pts=station==='during'?[start,first,during,dropoff,end]:[start,first,dropoff,after,end];
  await p.evaluate(({path,address})=>navTest.station(path,address),{path:road(pts,ign?'ign':'osrm'),address:station==='during'?during:after});
 }
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
  };
 },start);
 await begin(p);await fix(p,start);
 await expect(forecast(p)).toBeHidden();
 await expect(target(p)).toContainText('Prise en charge');
 return {...h,initial:h.calls.length,storage:await p.evaluate(()=>JSON.stringify({...localStorage}))};
}
async function declare(p,{amount='30.5',reserve='30',mode='km'}={}){
 if(await p.locator('#guidanceMore').isHidden())await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceRangeOpen').click();
 await p.locator('#guidanceRangeMode').selectOption(mode);
 await p.locator('#guidanceRangeAmount').fill(amount);
 await p.locator('#guidanceRangeReserve').fill(reserve);
 await p.locator('#guidanceRangeCons').fill('5');
 await p.locator('#guidanceRangeSave').click();
 await expect(p.locator('#guidanceRangeDialog')).toBeHidden();
 if(await p.locator('#guidanceMore').isVisible())await p.locator('#guidanceMoreButton').click();
 await fix(p,start,{seconds:1,speed:0});
}
async function stable(p,h){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.storage);
 expect(await watches(p)).toBe(2);
}
async function stopped(p){for(const seconds of [2,3])await fix(p,start,{seconds,speed:0})}
async function showDetails(p){
 await p.locator('#guidanceMoreButton').click();await p.locator('#guidanceInfo > summary').click();
 await forecast(p).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
}
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • deux rendez-vous, alerte de réserve à la destination',async({page:p},t)=>{
  const h=await meetings(p,{ign});await declare(p);
  await expect(alert(p)).toHaveText('Risque d’entamer la réserve avant la destination.');
  await expect(forecast(p)).toContainText('Destination à environ 949 m · prise en charge et dépose incluses');
  await expect(forecast(p)).toContainText('réserve entamée de 449 m');
  await expect(target(p)).toContainText('Prise en charge');await stable(p,h);
  if(!ign)await shot(p,t,'alerte');
 });
 test(provider+' • première station entre deux rencontres',async({page:p},t)=>{
  const h=await meetings(p,{ign,station:'during'});await declare(p,{amount:'1',reserve:'0'});
  await expect(alert(p)).toBeHidden();await expect(forecast(p)).toContainText('Station à environ 450 m · prise en charge incluse');
  await expect(forecast(p)).toContainText('marge avant réserve de 550 m');await showDetails(p);
  if(ign)await shot(p,t,'station');
  await stable(p,h);
 });
 test(provider+' • station après dépose, chercher un arrêt sans remplacer la rencontre',async({page:p},t)=>{
  const h=await meetings(p,{ign,station:'after'});await declare(p,{amount:'0.4',reserve:'0'});
  await expect(forecast(p)).toContainText('Station à environ 750 m · prise en charge et dépose incluses');
  await expect(forecast(p)).toContainText('manque estimé de 350 m');
  await expect(alert(p)).toHaveAttribute('data-level','short');await expect(alert(p)).toContainText('avant la station');
  await expect(fuel(p)).toHaveAttribute('data-range-action','');await stopped(p);
  await expect(fuel(p)).toHaveText('⛽ Station');await expect(fuel(p)).toHaveAttribute('data-range-action','search');
  if(!ign)await shot(p,t,'rencontres');
  await checkOverflow(p);await fuel(p).click();
  await expect(p.locator('#guidanceFuelTitle')).toContainText('Une station sur la suite');
  await expect(p.locator('#fuelOperation')).toBeHidden();await expect(p.locator('#guidanceFuelRange')).toHaveValue('');
  await p.locator('#guidanceFuelClose').click();await expect(target(p)).toContainText('Prise en charge');
  await expect(forecast(p)).toBeEmpty();await stable(p,h);
 });
 test(provider+' • après 100 m, destination plus proche et marge stable',async({page:p})=>{
  const h=await meetings(p,{ign});await declare(p,{amount:'0.1',reserve:'1',mode:'liters'});
  await expect(forecast(p)).toContainText('marge avant réserve de 51 m');
  await fix(p,point(100,0),{seconds:8});
  await expect(forecast(p)).toContainText('Destination à environ 849 m');
  await expect(forecast(p)).toContainText('marge avant réserve de 51 m');await stable(p,h);
 });
 test(provider+' • la prise en charge en retrait interdit une marge',async({page:p})=>{
  const h=await meetings(p,{ign,offset:true});await declare(p,{amount:'0.2',reserve:'0'});await stopped(p);
  await expect(forecast(p)).toContainText('inconnue');await expect(forecast(p)).not.toContainText('949 m');
  await expect(alert(p)).toBeHidden();await expect(fuel(p)).toHaveAttribute('data-range-action','');
  await stable(p,h);
 });
 test(provider+' • la priorité reste au guidage avant le prochain virage',async({page:p})=>{
  const h=await meetings(p,{ign});await declare(p,{amount:'0.2',reserve:'0'});
  await p.locator('#guidanceVoice').check();await fix(p,start,{seconds:2,speed:5});
  const spoken=await p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
  expect(spoken.some(t=>t.includes('tournez à gauche'))).toBe(true);
  expect(spoken.filter(t=>t.startsWith('Carburant.'))).toEqual([]);
  await expect(alert(p)).toContainText('avant la destination');await stable(p,h);
 });
}
test('AUT-06 • ligne droite, une annonce sur la bonne cible sans nommer les lieux',async({page:p})=>{
 const h=await meetings(p,{long:true,station:'after'});await declare(p,{amount:'1',reserve:'0'});
 await p.locator('#guidanceVoice').check();await fix(p,start,{seconds:2,speed:0});
 await fix(p,start,{seconds:4,speed:0});
 expect(await p.evaluate(()=>gpsTest.spoken.map(s=>s.text))).toEqual(['Carburant. Autonomie estimée insuffisante pour atteindre la station.']);
 await stable(p,h);
});
test('AUT-05 • le GPS périmé retire le détail et le raccourci',async({page:p})=>{
 const h=await meetings(p,{station:'after'});await declare(p);await stopped(p);
 await expect(fuel(p)).toHaveAttribute('data-range-action','search');
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:19Z'));
 await expect(alert(p)).toHaveText('Autonomie à réactualiser.');await expect(forecast(p)).toBeEmpty();
 await expect(fuel(p)).toHaveAttribute('data-range-action','');await stable(p,h);
});
test('ARR-06 • confirmation au rendez-vous avant de poursuivre, nouveau niveau requis',async({page:p})=>{
 const h=await meetings(p,{station:'after'});await declare(p);
 for(const seconds of [11,14])await fix(p,pickup,{speed:0,seconds});
 const next=p.locator('#guidanceContinue');await expect(next).toBeVisible();
 await expect(forecast(p)).toBeEmpty();await expect(p.locator('#guidancePumpOpen')).toBeHidden();
 await stable(p,h);await next.click();await fix(p,pickup,{speed:0,seconds:16});
 await expect(target(p)).toContainText('Dépose');await expect(forecast(p)).toBeEmpty();
 await expect(alert(p)).toContainText('réactualiser');
 expect(await watches(p)).toBe(3);expect(h.errors).toEqual([]);
});
test('STA-12 • message accessible, lecture agrandie et clavier',async({page:p},t)=>{
 const h=await meetings(p);await declare(p);await stopped(p);
 await target44(fuel(p));await checkAccessibility(p,t,'rencontres');await checkOverflow(p);
 await enlargeText(p);await readingOverflow(p);await reachable(fuel(p));await fuel(p).press('Enter');
 await expect(p.locator('#guidanceFuelTitle')).toBeFocused();
 await p.keyboard.press('Escape');await expect(fuel(p)).toBeFocused();await stable(p,h);
});
test('ARR-06 • nouvelle déclaration à la prise en charge, calcul depuis le rendez-vous',async({page:p})=>{
 const h=await meetings(p,{station:'after'});await declare(p);
 for(const seconds of [11,14])await fix(p,pickup,{speed:0,seconds});
 await expect(p.locator('#guidanceContinue')).toBeVisible();
 if(await p.locator('#guidanceMore').isHidden())await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceRangeOpen').click();
 await expect(p.locator('#guidanceRangeAmount')).toHaveValue('');
 await expect(p.locator('#guidanceFill')).toBeHidden();await p.locator('#guidanceRangeAmount').fill('31');
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:16Z'));await p.evaluate(([longitude,latitude])=>{
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()})};
 },pickup);
 await p.locator('#guidanceRangeSave').click();await expect(p.locator('#guidanceRangeDialog')).toBeHidden();
 await fix(p,pickup,{seconds:17,speed:0});
 await expect(target(p)).toContainText('Dépose');
 await expect(forecast(p)).toContainText('Station à environ 500 m · dépose incluse');
 await expect(forecast(p)).toContainText('marge avant réserve de 500 m');
 expect(await watches(p)).toBe(3);expect(await p.evaluate(()=>gpsTest.gets)).toBe(2);expect(h.errors).toEqual([]);
});
test('AUT-05 • perte du signal, aucune comparaison rétablie automatiquement',async({page:p})=>{
 const h=await meetings(p,{station:'during'});await declare(p,{amount:'0.3',reserve:'0'});
 await expect(alert(p)).toContainText('insuffisante');
 await p.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:2}));
 await expect(forecast(p)).toBeEmpty();await fix(p,start,{seconds:5,speed:0});
 await expect(forecast(p)).toBeEmpty();await expect(alert(p)).toHaveText('Autonomie à réactualiser.');await stable(p,h);
});
test('AUT-04 • hors connexion, marge sur le trajet déjà chargé, pas de raccourci',async({page:p})=>{
 const h=await meetings(p,{station:'after'});await declare(p);await stopped(p);
 await expect(fuel(p)).toHaveAttribute('data-range-action','search');
 await p.context().setOffline(true);await fix(p,start,{seconds:5,speed:0});
 await expect(fuel(p)).toHaveAttribute('data-range-action','');await expect(forecast(p)).toContainText('réserve entamée de 250 m');
 await stable(p,h);
});
test('STA-12 • en paysage, alerte et pause restent visibles',async({page:p})=>{
 await p.setViewportSize({width:844,height:390});
 const h=await meetings(p,{station:'after'});await declare(p,{amount:'0.3',reserve:'0'});
 await expect(alert(p)).toBeInViewport({ratio:1});await expect(p.locator('#guidancePause')).toBeInViewport({ratio:1});
 await readingOverflow(p);await stable(p,h);
});
