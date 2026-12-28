import {expect} from '@playwright/test';
import {fixture,begin,fix,start,reply} from './navigation.mjs';

const key=page=>page.locator('#fuelOrderKey');
const reverse=page=>page.locator('#fuelOrderReverse');
const reset=page=>page.locator('#fuelOrderReset');
const ids=page=>page.locator('[data-guidance-station]').evaluateAll(els=>els.map(e=>e.dataset.guidanceStation));
const card=(page,id)=>page.locator('[data-guidance-station="'+id+'"]');
const search=page=>page.locator('#guidanceFuelSearch').click();
const snapshot=page=>page.locator('#guidanceFuelCards article').evaluateAll(cards=>Object.fromEntries(cards.map(c=>[
 c.querySelector('button').dataset.guidanceStation,[c.querySelector('strong').innerText,c.querySelector('.badges').textContent]
])));
function row(id,lon,price){
 return {id,adresse:'Aire '+id,ville:'Test',cp:'38000',geom:[45,lon],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']};
}
const normal=()=>[row('A',5.001,1.65),row('B',5.002,1.42),row('C',5.004,1.54)];
async function setup(page,{leaflet=false,mode='soon',replacement=false,rows=normal(),strict=false,configure,respond}={}){
 const h=await fixture(page,{leaflet,routeReply:url=>{
  const data=reply(url),rt=data.routes[0];
  if(rt.legs.length===2){
   const seconds=rt.legs[0].end==='5.001,45'?120:rt.legs[0].end==='5.002,45'?240:60;
   rt.duration+=seconds;rt.legs[1].duration+=seconds;rt.legs[1].steps[0].duration+=seconds;
  }
  return data;
 }});
 h.count=0;h.rows=rows;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.count++;if(respond)return respond(r,h);return r.fulfill({json:{total_count:h.rows.length,results:h.rows}})});
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 await begin(page);await fix(page,start);
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelMode').selectOption(mode);
 if(strict){
  await page.locator('#guidanceFuelFilters summary').click();
  await page.locator('#guidanceFuelOpening').selectOption('compatible');
 }
 if(configure)await configure(page);
 await search(page);
 await expect(page.locator('#guidanceFuelSearch')).toBeEnabled({timeout:26000});
 if(replacement){
  await card(page,'A').click();await page.locator('#guidanceFuelApply').click();
  await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
  await fix(page,start,{seconds:2});await page.locator('#guidancePause').click();
  await page.locator('#guidanceFuelOpen').click();
  await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');await search(page);
  await expect(page.locator('#guidanceFuelSearch')).toBeEnabled();
 }
 h.snapshot=async()=>({calls:h.calls.length,fuel:h.count,...await page.evaluate(()=>({gets:gpsTest.gets,watch:gpsTest.watches.length,storage:JSON.stringify({...localStorage}),route:navTest.route()}))});
 h.initial=await h.snapshot();
 return h;
}
async function intact(h){
 expect(await h.snapshot()).toEqual(h.initial);expect(h.errors).toEqual([]);
}
export {key,reverse,reset,ids,card,search,snapshot,row,normal,setup,intact};
