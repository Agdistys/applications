import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches,reply} from '../helpers/navigation.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';

const capture=async(page,info,name)=>info.attach('plein-'+name,{body:await page.screenshot(),contentType:'image/png'});
function dense(route){
 const coords=[];
 for(const leg of route.legs)for(const step of leg.steps){
  const [a,b]=step.geometry.coordinates;
  if(!step.distance)continue;
  const n=Math.max(1,Math.floor(step.distance*4));
  const points=Array.from({length:n},(_,i)=>a.map((v,j)=>v+(b[j]-v)*i/n)).concat([b]);
  step.geometry.coordinates=points;
  coords.push(...points.slice(coords.length?1:0));
 }
 route.geometry.coordinates=coords;
 return route;
}
function station(id,lon){
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[45,lon],
  e10_prix:1.75,horaires_automate_24_24:'Oui',e10_maj:'2026-09-17T09:00:00Z',services_service:['Toilettes']};
}

async function setup(page,{hold=false,leaflet=false}={}){
 const h=await fixture(page,{leaflet,routeReply:url=>{
  const data=reply(url);
  dense(data.routes[0]);
  return data;
 }});
 h.rows=Array.from({length:34},(_,i)=>station('S'+(i+1),5+(i+1)/10000)).reverse();
 h.lookups=0;h.groups=[];h.initial=h.calls.length;
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.lookups++;return r.fulfill({json:{total_count:h.rows.length,results:h.rows}});
 });
 await page.route('https://router.project-osrm.org/table/v1/driving/**',async r=>{
  const p=new URL(r.request().url()).pathname.split('/').at(-1).split(';').map(x=>Number(x.split(',')[0]));
  const ids=p.slice(1,-1).map(lon=>Math.round((lon-5)*10000));
  h.groups.push(ids);
  if(h.block){await h.block;return r.abort().catch(()=>{})}
  const distances=p.map((_,i)=>p.map((_,j)=>i===j?0:i===0?10*ids[j-1]||950:950));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(row=>row.map(d=>d/10))}});
 });
 if(hold)await page.evaluate(()=>{
  const timer=window.setTimeout;
  window.setTimeout=function(callback,ms,...args){
   if(ms===0&&document.querySelector('#fuelStatus').textContent.includes('Repérage sur le trajet')){
    window.setTimeout=timer;
    window.nextBatch=()=>callback(...args);
    return 0;
   }
   return timer.call(window,callback,ms,...args);
  };
 });
 return h;
}
async function intact(page,h){
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
const numberList=(start,n)=>Array.from({length:n},(_,i)=>i+start);
const search=page=>page.locator('#stationsBtn').click();
const cancel=page=>page.locator('#cancelStationsBtn').click();
const more=page=>page.locator('#continueStationsBtn').click();
const status=page=>page.locator('#fuelStatus');
for(const change of ['annuler','carburant','destination'])test('repérage avant départ · '+change,async({page},info)=>{
 const h=await setup(page,{hold:true});
 await search(page);
 await expect(status(page)).toContainText('32 / 34');
 if(change==='annuler'){
  await status(page).evaluate(el=>el.scrollIntoView({block:'center'}));
  await capture(page,info,'interrompre');
  await cancel(page);
 }else await page.evaluate(change=>{
  const input=document.querySelector(change==='carburant'?'#fuel':'#end');
  input.value=change==='carburant'?'E85':'Autre ville';
  input.dispatchEvent(new Event('input',{bubbles:true}));
 },change);
 await page.evaluate(()=>window.nextBatch());
 await expect(status(page)).toContainText(change==='annuler'?'Recherche interrompue':'Critères modifiés');
 await expect(page.locator('#stationSummary')).toBeHidden();
 await expect(page.locator('#cancelStationsBtn')).toBeHidden();
 expect(h.groups).toEqual([]);expect(h.lookups).toBe(2);expect(h.calls.length).toBe(h.initial);
 if(change==='annuler'){
  await search(page);await expect(page.locator('#testedCount')).toHaveText('20');
  expect(h.groups).toEqual([numberList(1,20)]);
  await intact(page,h);
 }
 expect(h.errors).toEqual([]);
});
test('les groupes suivent le trajet et un arrêt confirmé survit à la poursuite',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 await search(page);await expect(page.locator('#testedCount')).toHaveText('20');
 await expect(page.locator('#stationCount')).toHaveText('34');
 await page.locator('[data-select=S10]').click();
 await expect(page.locator('#stationPreviewBody')).toBeVisible();
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('Station S10');
 const calls=h.calls.length;
 await more(page);await expect(page.locator('#testedCount')).toHaveText('34');
 await expect(page.locator('#selectedStop')).toContainText('Station S10');
 await expect(page.locator('#continueStationsBtn')).toBeHidden();
 await page.locator('#stationCoverageBrief').evaluate(el=>el.scrollIntoView({block:'center'}));
 await capture(page,info,'couverture');await checkOverflow(page,info,'couverture');
 expect(h.groups).toEqual([numberList(1,20),numberList(21,14)]);
 expect(h.lookups).toBe(2);expect(h.calls.length).toBe(calls);
 await intact(page,h);
});
test('annuler le calcul du deuxième groupe, conserver le premier et poursuivre',async({page})=>{
 const h=await setup(page);
 await search(page);await expect(page.locator('#testedCount')).toHaveText('20');
 let unlock;h.block=new Promise(r=>unlock=r);
 await more(page);await expect.poll(()=>h.groups.length).toBe(2);
 await cancel(page);unlock();h.block=null;
 await expect(status(page)).toContainText('Recherche interrompue');
 await expect(page.locator('#testedCount')).toHaveText('20');
 await more(page);await expect(page.locator('#testedCount')).toHaveText('34');
 expect(h.groups).toEqual([numberList(1,20),numberList(21,14),numberList(21,14)]);
 expect(h.lookups).toBe(2);await intact(page,h);
});
test('la distance routière reste décisive dans la fenêtre demandée',async({page})=>{
 const h=await setup(page);
 await page.locator('input[name=stopMode][value=around]').check();
 await page.locator('#stopKmInput').fill('0.2');
 await page.locator('#stopTolerance').fill('0.1');
 await search(page);
 await expect(status(page)).toContainText('stations comparées');
 await more(page);
 await expect(page.locator('#stationCoverageBrief')).toContainText('34 candidates examinées');
 const compared=h.groups.flat().filter(id=>id*10/1000>=.2-.1&&id*10/1000<=.2+.1);
 await expect(page.locator('#testedCount')).toHaveText(String(compared.length));
 expect(h.groups[0][0]).toBe(25);
 expect(new Set(h.groups.flat()).size).toBe(34);await intact(page,h);
});
test('station préparée puis remplacée après le démarrage du guidage',async({page},info)=>{
 const h=await setup(page);
 await search(page);await expect(page.locator('#testedCount')).toHaveText('20');
 await page.locator('[data-select=S10]').click();
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('Station S10');
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()})};
 },start);
 await begin(page);await fix(page,start);
 await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();
 await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');
 h.rows=[station('S10',5.001),station('B',5.002)];
 const calls=h.calls.length;
 await page.locator('#guidanceFuelSearch').click();
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
 await page.locator('[data-guidance-station=B]').click();
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceTargetName')).toContainText('Station B');
 await capture(page,info,'guidage');
 expect(await watches(page)).toBe(2);expect(h.lookups).toBe(4);
 expect(h.groups).toHaveLength(1);expect(h.calls.length-calls).toBe(4);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(2);
 await intact(page,h);
});
