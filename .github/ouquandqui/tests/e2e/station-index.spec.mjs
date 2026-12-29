import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,watches,reply,road} from '../helpers/navigation.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';

const old=[5.003,45],status='#guidanceFuelStatus',card='[data-guidance-station=B]';
const capture=async(page,info,name)=>info.attach('indice-'+name,{body:await page.screenshot(),contentType:'image/png'});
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
  e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',services_service:['Toilettes']};
}
async function setup(page,{ign=false,replace=false,hold=false,leaflet=false}={}){
 const h=await fixture(page,{ign,leaflet,routeReply:url=>{
  const data=reply(url),route=dense(ign?data:data.routes[0]);
  expect(route.geometry.coordinates.length).toBeGreaterThan(2000);
  return ign?{...route,portions:route.legs}:data;
 }});
 // All but the last record are behind the origin. None needs a road request.
 const results=Array.from({length:64},(_,i)=>station('A'+i,4.999-i*.00001));
 results.push(station('B',5.001));
 h.lookups=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.lookups++;
  return r.fulfill({json:{total_count:results.length,results}});
 });
 await page.evaluate(({route,old,start,replace,hold})=>{
  if(replace)navTest.station(route,old,'Ancienne station');
  window.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   window.gets++;
   ok({coords:{longitude:start[0],latitude:start[1],accuracy:5,speed:0},timestamp:Date.now()});
  };
  if(hold){
   // Freeze exactly the first yield, independent of the test clock.
   const run=window.setTimeout;
   window.setTimeout=function(callback,ms,...args){
    if(ms===0&&document.querySelector('#guidanceFuelStatus')?.textContent.includes('Repérage des stations')){
     window.setTimeout=run;
     window.releaseSearch=()=>callback(...args);
     return 0;
    }
    return run.call(window,callback,ms,...args);
   };
  }
 },{route:dense(road([start,old,end],ign?'ign':'osrm')),old,start,replace,hold});
 await begin(page);await fix(page,start);
 if(replace)await page.locator('#guidancePause').click();
 h.count=h.calls.length;
 await page.locator('#guidanceFuelOpen').click();
 return h;
}
async function preserved(page,h){
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
for(const ign of [false,true])for(const replace of [false,true]){
 test('station en fin de liste sur un trajet dense · '+(ign?'IGN':'OSRM')+' · '+(replace?'remplacer':'ajouter'),async({page},info)=>{
  const h=await setup(page,{ign,replace,leaflet:replace});
  await page.locator('#guidanceFuelSearch').click();
  await expect(page.locator(card)).toBeVisible();
  await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
  expect(h.calls.length-h.count).toBe(2);
  expect(h.lookups).toBe(2);
  await page.locator(card).click();
  const apply=page.locator('#guidanceFuelApply');
  await expect(apply).toContainText(replace?'Remplacer':'Ajouter');
  expect(await watches(page)).toBe(1);
  if(!ign){
   await apply.scrollIntoViewIfNeeded();
   await capture(page,info,replace?'remplacer':'ajouter');
   await checkOverflow(page,info,'station');
  }
  await apply.click();
  await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
  await expect(page.locator('#guidanceTargetName')).toContainText('Station B');
  expect(await watches(page)).toBe(2);
  expect(await page.evaluate(()=>window.gets)).toBe(2);
  expect(h.calls.length-h.count).toBe(4);
  expect(h.lookups).toBe(2);
  await preserved(page,h);
 });
}
for(const close of [false,true]){
 test('repérage suspendu avant tout détour · '+(close?'fermer et rouvrir':'interrompre et relancer'),async({page},info)=>{
  const h=await setup(page,{replace:true,hold:true});
  await page.locator('#guidanceFuelSearch').click();
  await expect(page.locator(status)).toContainText('64 / 65');
  await page.locator('#guidanceFuelCancel').scrollIntoViewIfNeeded();
  await capture(page,info,close?'fermer':'interrompre');
  expect(h.calls.length-h.count).toBe(1);
  if(close){
   await page.locator('#guidanceFuelClose').click();
   await page.locator('#guidanceFuelOpen').click();
  }else await page.locator('#guidanceFuelCancel').click();
  await page.evaluate(()=>window.releaseSearch());
  if(!close)await expect(page.locator(status)).toContainText('Recherche interrompue');
  await expect(page.locator('#guidanceFuelSearch')).toBeEnabled();
  await expect(page.locator('[data-guidance-station]')).toHaveCount(0);
  await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
  expect(h.calls.length-h.count).toBe(1);
  expect(await watches(page)).toBe(1);
  await page.locator('#guidanceFuelSearch').click();
  await expect(page.locator(card)).toBeVisible();
  expect(h.calls.length-h.count).toBe(3);
  await page.locator('#guidanceFuelClose').click();
  await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
  await preserved(page,h);
 });
}
