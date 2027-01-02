import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {point,trace,crossing} from '../helpers/close-roads.mjs';
const loc=page=>page.locator('#guidanceDialog .guidance-location');
const camera=page=>page.evaluate(()=>navTest.camera());
const current=[5.0005,45.001],moved=[5.0009,45.001],back=[5.001,45];
async function noInstructions(page){
 await expect(page.locator('#guidanceDistance')).toBeEmpty();
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(page.locator('#guidanceArrival')).toBeEmpty();
 await expect(page.locator('#guidanceArrow')).not.toHaveText('↰');
}
async function held(page,{leaflet=true,station=false,away=current}={}){
 const h=await fixture(page,{leaflet});
 if(station){
  const at=[5.002,45.003];
  await page.evaluate(({route,at})=>navTest.station(route,at),{route:road([start,at,end]),at});
 }
 await begin(page);await page.locator('#guidanceVoice').check();await fix(page,start);
 let release,done;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=r=>done=(async()=>{
  const status=await wait;
  await r.fulfill({status,json:status===200?reply(r.request().url()):{}}).catch(()=>{});
 })();
 const initial=h.calls.length,phrases=await page.evaluate(()=>gpsTest.spoken.length);
 for(const seconds of [2,5,8])await fix(page,away,{seconds});
 await expect.poll(()=>!!done).toBe(true);
 await noInstructions(page);
 return {...h,initial,phrases,finish:async(status=200)=>{
  release(status);await done;
  await expect(page.locator('#guidanceInstruction')).not.toHaveText('Recalcul en cours…');
  expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(initial+1);
  expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 }};
}
async function centered(page,coords){
 const [x,y]=await camera(page);
 expect(Math.abs(x-coords[0])).toBeLessThan(.00008);
 expect(Math.abs(y-coords[1])).toBeLessThan(.00008);
 const a=await page.locator('#guidanceMap').boundingBox(),b=await loc(page).boundingBox();
 expect(Math.abs(a.x+a.width/2-b.x-b.width/2)).toBeLessThan(3);
 expect(Math.abs(a.y+a.height/2-b.y-b.height/2)).toBeLessThan(3);
}
test('suivi GPS seul pendant le calcul, puis retour au guidage sans perdre la station',async({page},info)=>{
 const h=await held(page,{station:true});
 await expect(loc(page)).toHaveAttribute('data-mode','gps');
 await expect(loc(page)).toHaveAccessibleName(/Position GPS/);
 await centered(page,current);
 await fix(page,moved,{seconds:11});
 await centered(page,moved);await noInstructions(page);
 expect(await page.evaluate(()=>gpsTest.spoken.length)).toBe(h.phrases);
 await expect(page.locator('.guidance-waypoint')).toHaveCount(2);
 await checkOverflow(page);await checkAccessibility(page,info,'position-seule');
 await page.screenshot({path:info.outputPath('gps.png')});
 await h.finish();
 await expect(loc(page)).toHaveAttribute('data-mode','route');
 await centered(page,moved);
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 await expect(page.locator('.guidance-waypoint')).toHaveCount(2);
 expect(await watches(page)).toBe(1);
});
test('déplacement manuel maintenu à travers un recalcul, recentrage sur le dernier relevé',async({page})=>{
 const h=await held(page);
 const map=await page.locator('#guidanceMap').boundingBox(),x=map.x+map.width/2,y=map.y+map.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+72,y+58,{steps:10});await page.mouse.up();
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 // Leaflet schedules the inertia animation on the frame after pointer-up.
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
  navTest.stopPan();requestAnimationFrame(()=>resolve());
 })));
 const manual=await camera(page);
 await fix(page,moved,{seconds:11});
 await h.finish();
 const after=await camera(page);
 expect(after[2]).toBe(manual[2]);
 // When the map height changes by an odd number of pixels, Leaflet
 // rounds its pan offset to whole pixels. Compare the projected centers.
 const shift=await page.evaluate(([before,after])=>{
  const project=([lng,lat,z])=>L.CRS.EPSG3857.latLngToPoint(L.latLng(lat,lng),z);
  return project(before).distanceTo(project(after));
 },[manual,after]);
 expect(shift).toBeLessThanOrEqual(0.51);
 const button=await page.locator('#guidanceFollow').boundingBox();
 const credits=await page.locator('#guidanceMap .leaflet-control-attribution').boundingBox();
 expect(button.y+button.height+4).toBeLessThanOrEqual(credits.y);
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 await page.locator('#guidanceFollow').click();
 await expect(page.locator('#guidanceFollow')).toBeHidden();
 await centered(page,moved);
 expect(h.calls).toHaveLength(h.initial+1);expect(await watches(page)).toBe(1);
});
test('panne de calcul, signal perdu puis retour au tracé sans nouvelle demande',async({page})=>{
 const h=await held(page);
 await h.finish(503);
 await expect(loc(page)).toHaveAttribute('data-mode','gps');
 await noInstructions(page);
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:2}));
 await expect(loc(page)).toHaveCount(0);
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await fix(page,back,{seconds:10});
 await expect(loc(page)).toHaveAttribute('data-mode','route');
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);
});
for(const event of ['pause','précision','délai'])test('effacement immédiat du point GPS • '+event,async({page})=>{
 const h=await held(page);
 await expect(loc(page)).toHaveCount(1);
 if(event==='pause')await page.locator('#guidancePause').click();
 if(event==='précision')await fix(page,moved,{seconds:10,accuracy:90});
 if(event==='délai')await page.clock.setFixedTime(new Date('2026-09-17T10:00:24Z'));
 await expect(loc(page)).toHaveCount(0);
 await h.finish();await noInstructions(page);
 await expect(loc(page)).toHaveCount(0);
});
test('schéma sans fond • véhicule hors cadre initial, étapes présentes et signal retiré à la coupure',async({page},info)=>{
 const h=await held(page,{leaflet:false,station:true,away:[5.02,45.02]});
 const svg=page.locator('#guidanceFallback svg');
 await expect(svg).toHaveAttribute('aria-label',/Position GPS/);
 await expect(loc(page)).toHaveAttribute('data-mode','gps');
 const a=await svg.boundingBox(),b=await loc(page).boundingBox();
 expect(b.x).toBeGreaterThanOrEqual(a.x);expect(b.y).toBeGreaterThanOrEqual(a.y);
 expect(b.x+b.width).toBeLessThanOrEqual(a.x+a.width+1);expect(b.y+b.height).toBeLessThanOrEqual(a.y+a.height+1);
 await expect(page.locator('.guidance-waypoint')).toHaveCount(2);
 await page.screenshot({path:info.outputPath('schema.png')});
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:3}));
 await h.finish();await expect(loc(page)).toHaveCount(0);
 await expect(svg).not.toHaveAttribute('aria-label',/Position GPS/);
 await expect(page.locator('.guidance-waypoint')).toHaveCount(2);
});
test('croisement ambigu • aucun point GPS présenté comme confirmé',async({page})=>{
 await fixture(page,{leaflet:true,routeReply:url=>({...reply(url),routes:[trace(crossing)]})});
 await begin(page);await fix(page,start);await expect(loc(page)).toHaveAttribute('data-mode','route');
 await fix(page,point(65,0),{seconds:8});
 await expect(loc(page)).toHaveCount(0);await noInstructions(page);
 await fix(page,point(82,0),{seconds:9});await expect(loc(page)).toHaveCount(0);
 await fix(page,point(90,0),{seconds:10});await expect(loc(page)).toHaveAttribute('data-mode','route');
});
test('zoom choisi à la main respecté après retour sur la route et recentrage volontaire',async({page})=>{
 const h=await held(page);
 const [, , initialZoom]=await camera(page);
 await page.locator('#guidanceMap .leaflet-control-zoom-out').click();
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 await expect.poll(async()=> (await camera(page))[2]).toBe(initialZoom-1);
 await fix(page,back,{seconds:10});
 await h.finish();
 expect((await camera(page))[2]).toBe(initialZoom-1);
 await expect(loc(page)).toHaveAttribute('data-mode','route');
 await page.locator('#guidanceFollow').click();
 await centered(page,back);
 expect(h.calls).toHaveLength(h.initial+1);
});
