import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,reply,watches} from '../helpers/navigation.mjs';
import {point,trace,crossing,folds} from '../helpers/close-roads.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';

const line='#guidanceFallback polyline:first-child',dot='#guidanceFallback .guidance-location';
const shot=async(page,info,name)=>info.attach('fluide-'+name,{body:await page.screenshot(),contentType:'image/png'});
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
async function drive(page,{ign=false,leaflet=false,shape=null}={}){
 let count;
 const h=await fixture(page,{ign,leaflet,routeReply:url=>{
  const data=reply(url),route=dense(shape?trace(shape):ign?data:data.routes[0]);
  count=route.geometry.coordinates.length;
  return ign?{...route,portions:route.legs}:{...data,routes:[route]};
 }});
 await begin(page);await fix(page,start);
 expect(count).toBeGreaterThan(2000);
 return {...h,initial:h.calls.length,count};
}
async function verify(page,h){
 await checkOverflow(page);
 expect(h.errors).toEqual([]);expect(await watches(page)).toBe(1);
 expect(h.calls).toHaveLength(h.initial);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 await page.locator('#guidanceClose').click();
 expect(await page.evaluate(()=>gpsTest.cleared)).toEqual([0]);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' · schéma détaillé stable et position à jour',async({page},info)=>{
 const h=await drive(page,{ign});
 const path=page.locator(line),marker=page.locator(dot),svg=page.locator('#guidanceFallback svg');
 await expect(marker).toHaveAttribute('data-mode','route');
 const initial=await marker.getAttribute('transform');
 await path.evaluate(n=>window.baseLine=n);
 const label=await svg.getAttribute('aria-label');
 for(let i=1;i<=8;i++)await fix(page,point(i*12,0),{seconds:i});
 expect(await path.evaluate(n=>n===window.baseLine)).toBe(true);
 expect(await path.evaluate(n=>n.points.numberOfItems)).toBe(h.count);
 expect(await marker.getAttribute('transform')).not.toBe(initial);
 await expect(svg).toHaveAttribute('aria-label',label);
 await shot(page,info,'schema');
 await fix(page,point(108,0),{seconds:9,accuracy:75});
 await expect(marker).toHaveCount(0);
 expect(await svg.getAttribute('aria-label')).not.toBe(label);
 await fix(page,point(120,0),{seconds:10});
 await expect(marker).toHaveCount(1);await expect(svg).toHaveAttribute('aria-label',label);
 await verify(page,h);
});
test('recadrage du schéma hors route puis retour et rotation',async({page},info)=>{
 const h=await drive(page,{}),path=page.locator(line),marker=page.locator(dot);
 const initial=await path.getAttribute('points');
 await fix(page,point(5,-130),{seconds:3});
 await expect(marker).toHaveAttribute('data-mode','gps');
 expect(await path.getAttribute('points')).not.toBe(initial);
 await shot(page,info,'ecart');
 await fix(page,point(55,0),{seconds:6});
 await expect(marker).toHaveAttribute('data-mode','route');
 await expect.poll(()=>path.getAttribute('points')).toBe(initial);
 const box=()=>page.locator('#guidanceFallback svg').getAttribute('viewBox'),before=await box();
 const {height,width}=page.viewportSize();
 await page.setViewportSize({width:width<600?1024:390,height:width<600?550:844});
 await expect.poll(box).not.toBe(before);
 await page.setViewportSize({width,height});
 await expect.poll(box).toBe(before);
 await expect(marker).toHaveCount(1);await verify(page,h);
});
for(const [shape,name] of [[crossing,'Croisement'],[folds,'Retour parallèle']]){
 test(name+' · guidage suspendu sur tracé dense puis reprise',async({page},info)=>{
  const h=await drive(page,{shape});
  await fix(page,shape===crossing?point(65,0):point(60,4),{seconds:10});
  await expect(page.locator('#guidanceStatus')).toContainText('Routes proches');
  await expect(page.locator('#guidanceTripStats')).toBeHidden();
  await shot(page,info,'prudence');
  const exit=shape===crossing?[[82,0],[90,0]]:[[20,30],[20,45]];
  await fix(page,point(...exit[0]),{seconds:11});
  await expect(page.locator('#guidanceTripStats')).toBeHidden();
  await fix(page,point(...exit[1]),{seconds:12});
  await expect(page.locator('#guidanceTripStats')).toBeVisible();
  await verify(page,h);
 });
}
test('carte, recentrage, schéma et retour sans ancien repère',async({page},info)=>{
 const h=await drive(page,{leaflet:true});
 await page.locator('#guidanceMap .leaflet-control-zoom-in').click();
 await page.locator('#guidanceFollow').click();
 await page.locator('#guidanceSketch').click();
 await expect(page.locator(dot)).toHaveCount(1);
 await fix(page,point(30,0),{seconds:3});
 await page.locator('#guidanceRetryMap').click();
 await expect(page.locator('#guidanceMap .guidance-location')).toHaveCount(1);
 await expect(page.locator(line)).toHaveCount(0);
 await fix(page,point(60,0),{seconds:6});
 await shot(page,info,'carte');
 await verify(page,h);
});
