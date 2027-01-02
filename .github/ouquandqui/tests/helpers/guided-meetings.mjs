import {expect} from '@playwright/test';
import {fixture,open,start,end,road,reply,watches} from './navigation.mjs';
import {point} from './close-roads.mjs';
import {geocodingPattern,addressFeature,placesResponse} from './dragonroute.mjs';

export const pickup=point(120,130),dropoff=point(270,320),during=point(220,230),after=point(330,420);
export async function meetings(p,{ign=false,station=null,offset=false,preview=false,sound=true}={}){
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
