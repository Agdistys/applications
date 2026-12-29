import {expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply} from './navigation.mjs';
import {point} from './close-roads.mjs';
const access=point(240,260),address=point(150,260);
const line=p=>p.locator('#guidanceInstruction'),note=p=>p.locator('#guidanceStatus');
const next=p=>p.locator('#guidanceContinue'),estimate=p=>p.locator('#guidanceTripStats');
async function sample(page,seconds,west,speed=5,options={}){
 await fix(page,point(240-west,260),{seconds,speed,...options});
}
async function prepare(page,{ign=false,leaflet=false}={}){
 const path=road([start,access,end],ign?'ign':'osrm');
 const h=await fixture(page,{ign,leaflet,routeReply:url=>{
  const data=reply(url);
  if((ign?data.portions:data.routes[0].legs).length<2)return data;
  return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
 }});
 await page.evaluate(({path,address})=>navTest.station(path,address),{path,address});
 await begin(page);
 await page.locator('#guidanceVoice').check();
 await sample(page,1,0);
 await expect(line(page)).toHaveText('Accès à la station');
 return {...h,count:h.calls.length,spoken:await page.evaluate(()=>gpsTest.spoken.length)};
}
async function enter(page){
 for(const [t,x] of [[5,22],[9,44],[13,62],[17,78]])await sample(page,t,x);
 await expect(line(page)).toHaveText('Station à proximité');
 await expect(note(page)).toContainText('Hors tracé');
 await expect(estimate(page)).toBeHidden();await expect(next(page)).toBeHidden();
 await expect(page.locator('#guidanceLocationKey')).toBeVisible();
 await expect(page.locator('.guidance-location[data-mode=gps]')).toHaveCount(1);
 await expect(page.locator('.guidance-location[data-mode=route]')).toHaveCount(0);
 await expect(page.locator('#guidanceTurnPoint')).toBeHidden();
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await expect(page.locator('#guidancePlaceOpen')).toBeHidden();
}
async function unchanged(p,h){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.count);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
export {access,address,sample,prepare,enter,unchanged};
