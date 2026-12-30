import {test,expect} from '@playwright/test';
import {fixture,open,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {geocodingPattern,addressFeature,placesResponse} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const pickup=point(120,130),dropoff=point(270,320),during=point(220,230),after=point(330,420);
const line=p=>p.locator('#guidanceInstruction'),target=p=>p.locator('#guidanceTargetTitle');
const next=p=>p.locator('#guidanceContinue'),steps=p=>p.locator('#guidanceSteps'),status=p=>p.locator('#guidanceStatus');
const phrases=p=>p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
const shot=async(p,t,name)=>t.attach('guidage-etapes-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function meetings(p,{ign=false,station=null,offset=false,preview=false,sound=true}={}){
 const first=pickup;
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
 await open(p,{settings:false});
 if(preview)return h;
 await p.locator('#guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(1);
 if(sound)await p.locator('#guidanceVoice').check();
 return {...h,initial:h.calls.length,storage:await p.evaluate(()=>JSON.stringify({...localStorage}))};
}
async function approach(p){
 await fix(p,point(120,40),{seconds:4,speed:5});
 await expect(target(p)).toContainText('Prise en charge');
}
async function pause(p,place=pickup,time=10){
 await fix(p,place,{seconds:time,speed:0});await fix(p,place,{seconds:time+3,speed:0});
 await expect(next(p)).toBeVisible();
}
async function stable(p,h,n=1){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await watches(p)).toBe(n);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.storage);
 expect((await phrases(p)).join(' ')).not.toMatch(/Place [AB]|Station publique|Lieu confidentiel/);
}
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • prise en charge annoncée puis pause vers la dépose',async({page:p},t)=>{
  const h=await meetings(p,{ign});await approach(p);
  await expect(p.locator('#guidanceTargetTime')).toHaveText('≈ 12:00');await expect(p.locator('#guidanceArrival')).toContainText('Arrivée finale');
  await expect(line(p)).toHaveText('Prise en charge');expect(await phrases(p)).toEqual(['Prise en charge dans 90 mètres.']);
  await fix(p,point(120,48),{seconds:5,speed:5});expect(await phrases(p)).toHaveLength(1);
  if(ign)await shot(p,t,'approche');
  await pause(p);await expect(line(p)).toHaveText('Pause · prise en charge');
  await expect(p.locator('#guidanceTargetTime')).toBeEmpty();
  await expect(next(p)).toHaveAccessibleName('Repartir vers le point de dépose');
  await expect(status(p)).toContainText('Vérifier le lieu du rendez-vous.');
  await expect(steps(p)).toContainText('Repartir du point de prise en charge');
  await checkOverflow(p);if(!ign)await shot(p,t,'pause');await stable(p,h);
 });
 test(provider+' • dépose et destination après une reprise volontaire',async({page:p},t)=>{
  const h=await meetings(p,{ign});await pause(p);await next(p).click();
  await fix(p,pickup,{seconds:15,speed:0});await expect(target(p)).toContainText('Dépose');
  await expect(p.locator('#guidanceTargetTime')).toHaveText('≈ 12:00');
  await expect(steps(p)).not.toContainText('Rejoindre le départ');
  await fix(p,point(270,230),{seconds:23,speed:5});
  await expect(line(p)).toHaveText('Dépose');expect((await phrases(p)).at(-1)).toBe('Dépose dans 90 mètres.');
  await pause(p,dropoff,32);
  await expect(line(p)).toHaveText('Pause · dépose');
  await expect(next(p)).toHaveAccessibleName('Repartir vers la destination');
  if(ign)await shot(p,t,'depose');await stable(p,h,2);
 });
 test(provider+' • aperçu des rencontres avant toute position',async({page:p})=>{
  const h=await meetings(p,{ign,station:'during',preview:true});
  await expect(p.locator('#previewPlaces span')).toHaveText(['Départ','Prise en charge','⛽ Station','Dépose','Arrivée']);
  await expect(p.locator('#previewPlaces')).toContainText('Place A publique');
  expect(await watches(p)).toBe(0);expect(await phrases(p)).toEqual([]);expect(h.errors).toEqual([]);
  await checkOverflow(p);
 });
 test(provider+' • liste des manœuvres, un seul départ et trois reprises explicites',async({page:p},t)=>{
  const h=await meetings(p,{ign,station:'during'});await fix(p,start);
  const items=await steps(p).locator('li').allTextContents();
  expect(items.filter(x=>x.startsWith('Rejoindre le départ'))).toHaveLength(1);
  expect(items.filter(x=>x.startsWith('Repartir'))).toEqual(['Repartir du point de prise en charge · Rue publique A','Repartir de la station · Rue publique A','Repartir du point de dépose · Rue publique A']);
  expect(items.some(x=>x.includes('à proximité'))).toBe(false);
  expect(await steps(p).locator('li[data-kind=arrive]').allTextContents()).toEqual(['Prise en charge','Station','Dépose','Destination']);
  await p.locator('#guidanceMoreButton').click();await p.locator('#guidanceInfo > summary').click();
  await steps(p).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  if(!ign)await shot(p,t,'liste');await readingOverflow(p);await stable(p,h);
 });
 test(provider+' • une station entre les rendez-vous conserve ses propres contrôles',async({page:p})=>{
  const h=await meetings(p,{ign,station:'during'});await pause(p);
  await expect(next(p)).toHaveAccessibleName('Repartir vers la station');
  await next(p).click();await fix(p,pickup,{speed:0,seconds:15});
  await expect(target(p)).toContainText('Station');
  await fix(p,point(220,165),{seconds:21});
  await expect(line(p)).toHaveText('Accès à la station');await expect(p.locator('#guidanceArrow')).toHaveText('⛽');
  await pause(p,during,27);
  await expect(next(p)).toHaveAccessibleName('Repartir vers le point de dépose');
  await next(p).click();await fix(p,during,{speed:0,seconds:32});
  await expect(target(p)).toContainText('Dépose');await expect(steps(p).locator('li[data-role=station]')).toHaveCount(0);
  await expect(steps(p)).toContainText('Repartir de la station');await stable(p,h,3);
 });
 test(provider+' • rendez-vous en retrait, accès annoncé et lieu consultable à l’arrêt',async({page:p},t)=>{
  const h=await meetings(p,{ign,offset:true});await approach(p);
  await expect(p.locator('#guidanceTargetTime')).toHaveText('Accès ≈ 12:00');
  await expect(line(p)).toHaveText('Accès au point de prise en charge');
  await expect(p.locator('#guidanceEndNote')).toContainText('50 m');
  expect(await phrases(p)).toEqual(['Accès au point de prise en charge dans 90 mètres.']);
  await pause(p);await expect(p.locator('#guidancePlaceOpen')).toContainText('Situer le point de prise en charge');
  await p.locator('#guidancePlaceOpen').click();
  await expect(p.locator('#guidancePlaceKey')).toHaveText('Prise en charge');
  if(ign)await shot(p,t,'retrait');await checkOverflow(p);
  await p.locator('#guidancePlaceClose').click();await expect(next(p)).toBeVisible();await stable(p,h);
 });
 test(provider+' • pas de prise en charge présumée lors du passage en mouvement',async({page:p})=>{
  const h=await meetings(p,{ign});await approach(p);
  for(const seconds of [11,14,16])await fix(p,pickup,{speed:9,seconds});
  await expect(next(p)).toBeHidden();await expect(target(p)).toContainText('Prise en charge');
  await expect(p.locator('#guidanceEndNote')).toContainText('En mouvement');
  await expect(line(p)).toHaveText('Prise en charge à proximité');
  await expect(p.locator('#guidanceArrow')).toHaveText('◆');await stable(p,h);
 });
 test(provider+' • une position reçue en retard ne lance pas la suite',async({page:p})=>{
  const h=await meetings(p,{ign});await pause(p);await next(p).click();
  const before=await phrases(p);
  await fix(p,dropoff,{seconds:14,watch:0});
  expect(await phrases(p)).toEqual(before);await expect(next(p)).toBeHidden();
  await expect(target(p)).toContainText('Dépose');await expect(line(p)).not.toContainText('Pause');
  await stable(p,h,2);
 });
}
test('Réglages • essayer les deux annonces sans GPS ni itinéraire',async({page:p})=>{
 const h=await fixture(p,{prepare:false});
 await p.locator('#sourcesBtn').click();await p.locator('#settingsVoice').click();
 for(const [k,text] of [['pickup','Prise en charge dans 90 mètres.'],['dropoff','Dépose à proximité.']]){
  const n=(await phrases(p)).length;await p.locator('#guidanceVoiceSample').selectOption(k);
  expect(await phrases(p)).toHaveLength(n);await p.locator('#guidanceVoiceTest').click();
  expect((await phrases(p)).at(-1)).toBe(text);
  await p.locator('#guidanceVoiceTest').click();
 }
 expect(await watches(p)).toBe(0);expect(h.calls).toEqual([]);expect(h.errors).toEqual([]);
 expect(await p.evaluate(()=>gpsTest.spoken.every(s=>s.local))).toBe(true);
});
test('Son coupé • guidage visuel et pause sans synthèse vocale',async({page:p})=>{
 const h=await meetings(p,{sound:false});await approach(p);await pause(p);
 expect(await phrases(p)).toEqual([]);await expect(next(p)).toBeEnabled();await stable(p,h);
});
test('Lecture agrandie • action accessible et clavier à la prise en charge',async({page:p},t)=>{
 const h=await meetings(p);await pause(p);await target44(next(p));await checkAccessibility(p,t,'prise-en-charge');
 await enlargeText(p);await readingOverflow(p);await reachable(next(p));await next(p).press('Enter');
 await expect(target(p)).toContainText('Dépose');await stable(p,h,2);
});
test('Paysage • la dépose conserve la commande de reprise visible',async({page:p})=>{
 await p.setViewportSize({width:844,height:390});
 const h=await meetings(p,{station:'after'});await pause(p);await next(p).click();await fix(p,pickup,{seconds:15,speed:0});
 // A gap of 17 seconds needs a fresh observation before the stop timer.
 await fix(p,dropoff,{seconds:32,speed:0});await fix(p,dropoff,{seconds:35,speed:0});
 await expect(next(p)).toBeHidden();await expect(p.locator('#guidanceEndNote')).toContainText('Vérification');
 await fix(p,dropoff,{seconds:38,speed:0});
 await expect(next(p)).toHaveAccessibleName('Repartir vers la station');
 await expect(next(p)).toBeInViewport({ratio:1});await readingOverflow(p);await stable(p,h,2);
});
