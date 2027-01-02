import {expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,watches} from './navigation.mjs';

export const select=(page,id='B')=>page.locator('[data-guidance-station='+id+']').click();
function station(id,lon,lat,price){
 return {id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[lat,lon],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
export async function setup(page,{leaflet=false,multi=false,via=false,configure,routeReply}={}){
 const h=await fixture(page,{leaflet,ign:multi,routeReply});
 const rows=via?[station('B',5.001,45,1.65),station('C',5.003,45,1.51)]:[station('B',5.002,44.999,1.65),station('C',5.003,45,1.51)];
 h.fuelCalls=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.fuelCalls++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 const nodes=via?[start,[5.0015,45],end]:[start,[5.001,45],[5.004,45.003],end];
 await page.evaluate(({multi,via,nodes,route})=>{
  if(via)navTest.station(route,nodes[1],'Autre arrêt');
  if(multi)navTest.multi(route,nodes);
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=nodes[0];gpsTest.gets++;
   ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{multi,via,nodes,route:road(nodes,multi?'ign':'osrm')});
 await begin(page);await fix(page,start);
 if(multi||via)await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();
 if(via)await page.locator('#fuelAddMode').click();
 if(configure)await configure(page);
 await page.locator('#guidanceFuelSearch').click();
 await expect(page.locator('[data-guidance-station=B]')).toBeEnabled();
 h.reads=async()=>[h.fuelCalls,h.calls.length,await page.evaluate(()=>gpsTest.gets)];
 h.count=await h.reads();
 await select(page);
 return h;
}
export async function paused(page,h){
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
