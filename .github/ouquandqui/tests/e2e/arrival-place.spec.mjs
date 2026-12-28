import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const pin=p=>p.locator('#guidancePlacePin'),button=p=>p.locator('#guidancePlaceOpen');
const panel=p=>p.locator('#guidancePlaceDialog'),close=p=>p.locator('#guidancePlaceClose');
const camera=p=>p.evaluate(()=>navTest.camera());
const shot=async(p,i,name)=>i.attach('lieu-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function arrive(page,{station=false,ign=false,leaflet=false,east=0,north=-92}={}){
 const requested=station?point(240,260):end;
 const access=[requested[0]-east/78627,requested[1]-north/111195];
 const path=road(station?[start,access,end]:[start,access],ign?'ign':'osrm');
 const h=await fixture(page,{ign,leaflet,routeReply:url=>{
  const data=reply(url);
  if(station&&(ign?data.portions:data.routes[0].legs).length<2)return data;
  return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
 }});
 if(station)await page.evaluate(({path,requested})=>navTest.station(path,requested),{path,requested});
 await begin(page);
 const count=h.calls.length;
 await fix(page,access,{speed:9});
 await expect(pin(page)).toBeHidden();await expect(button(page)).toBeHidden();
 await fix(page,access,{speed:0,seconds:2});
 await expect(pin(page)).toBeHidden();await expect(button(page)).toBeHidden();
 await fix(page,access,{speed:0,seconds:4});
 await expect(page.locator('#guidanceInstruction')).toHaveText(station?'Arrêt à l’étape':Math.hypot(east,north)>25?'Fin du guidage':'Arrivée');
 return {...h,access,count,requested};
}
async function unchanged(p,h){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.count);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(await p.evaluate(()=>gpsTest.cleared.length)).toBe(1);
 expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);
}
// Check the rendered point against the painted route, not the app's helper.
async function correctPin(page,leaflet,h){
 await expect(pin(page)).toBeVisible();await expect(pin(page)).toHaveCSS('pointer-events','none');
 const [x,y,zoom]=leaflet?await camera(page):[];
 const delta=await page.evaluate(({leaflet,h,x,y,zoom})=>{
  const b=document.querySelector('#guidancePlacePin').getBoundingClientRect();
  const actual=[b.left+b.width/2,b.top+b.height/2];
  let expected;
  if(leaflet){
   const el=document.querySelector('#guidanceMap'),v=el.getBoundingClientRect();
   const pt=L.CRS.EPSG3857.latLngToPoint(L.latLng(...h.requested.slice().reverse()),zoom);
   const c=L.CRS.EPSG3857.latLngToPoint(L.latLng(y,x),zoom);
   expected=[v.left+v.width/2+pt.x-c.x,v.top+v.height/2+pt.y-c.y];
  }else{
   const poly=document.querySelector('#guidanceFallback polyline');
   const points=[...poly.points].map(p=>new DOMPoint(p.x,p.y).matrixTransform(poly.getScreenCTM()));
   const scale=(points[2].y-points[0].y)/(h.access[1]-h.start[1]);
   expected=[points[2].x,points[2].y+scale*(h.requested[1]-h.access[1])];
  }
  return Math.hypot(actual[0]-expected[0],actual[1]-expected[1]);
 },{leaflet,h:{requested:h.requested,access:h.access,start},x,y,zoom});
 expect(delta).toBeLessThan(2);
}
for(const ign of [false,true])for(const leaflet of [true,false]){
 const key=(ign?'ign':'osrm')+(leaflet?'-carte':'-schema');
 test(key+' • situer le lieu demandé au sud sans modifier la route ni le GPS',async({page},info)=>{
  const station=ign,h=await arrive(page,{station,ign,leaflet});
  await expect(button(page)).toHaveAccessibleName(station?'Situer la station':'Situer la destination');
  await correctPin(page,leaflet,h);await expect(page.locator('.guidance-location')).toHaveCount(0);
  await expect(page.locator('#guidanceTurnPoint')).toBeHidden();
  await target44(button(page));await checkOverflow(page);await shot(page,info,key);
  const c=leaflet?await camera(page):null;
  const requests=[];page.on('request',r=>requests.push(r.url()));
  await button(page).focus();await page.keyboard.press('Enter');
  await expect(panel(page)).toBeVisible();await expect(close(page)).toBeFocused();
  await expect(page.locator('#guidancePlaceBearing')).toContainText('92 m au sud');
  await expect(page.locator('#guidancePlaceKey')).toHaveText(station?'Station':'Destination');
  const a=await page.locator('#guidancePlaceRoad').boundingBox(),b=await panel(page).locator('#guidancePlacePlan .place-dot').boundingBox();
  expect(b.y-a.y).toBeGreaterThan(70);
  expect(Math.abs(a.x+a.width/2-b.x-b.width/2)).toBeLessThan(1);
  await expect(panel(page).locator('path,line,polyline,img,a')).toHaveCount(0);
  await shot(page,info,'plan-'+key);
  await page.keyboard.press('Escape');await expect(panel(page)).toBeHidden();await expect(button(page)).toBeFocused();
  if(leaflet)expect(await camera(page)).toEqual(c);
  expect(requests).toEqual([]);expect(await watches(page)).toBe(1);
  await unchanged(page,h);
  if(station){
   await page.locator('#guidanceContinue').click();await expect(pin(page)).toBeHidden();await expect(button(page)).toBeHidden();
   await expect(page.locator('#guidancePlaceBearing')).toBeEmpty();
   await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
   expect(await watches(page)).toBe(2);await unchanged(page,h);
  }
  await page.locator('#guidanceClose').click();await expect(panel(page)).toBeHidden();
  await expect(page.locator('#guidancePlaceBearing')).toBeEmpty();
 });
}
test('repères proches • zoom manuel et retour au schéma sans déplacer le marqueur',async({page},info)=>{
 const h=await arrive(page,{east:28,north:0,leaflet:true});
 await expect(pin(page)).toBeHidden();await expect(button(page)).toBeVisible();
 await button(page).click();await expect(page.locator('#guidancePlaceBearing')).toContainText('28 m à l’est');
 await close(page).click();await expect(button(page)).toBeFocused();
 const zoom=page.locator('#guidanceMap .leaflet-control-zoom-in');
 for(let i=0;i<3;i++)await zoom.click();
 await correctPin(page,true,h);const c=await camera(page);
 await shot(page,info,'zoom');await button(page).click();await close(page).click();expect(await camera(page)).toEqual(c);
 await page.locator('#guidanceSketch').click();await expect(pin(page)).toBeHidden();await expect(button(page)).toBeVisible();
 await page.locator('#guidanceRetryMap').click();await correctPin(page,true,h);
 // Rebuilding a Leaflet map rounds its origin to the new pixel grid.
 const restored=await camera(page);expect(restored[2]).toBe(c[2]);
 const shift=await page.evaluate(([a,b])=>{
  const project=([lon,lat,z])=>L.CRS.EPSG3857.latLngToPoint(L.latLng(lat,lon),z);
  return project(a).distanceTo(project(b));
 },[c,restored]);
 expect(shift).toBeLessThanOrEqual(1.01);
 await unchanged(page,h);
});
test('petit écart • aucune commande ni repère supplémentaire à 24 mètres',async({page})=>{
 const h=await arrive(page,{north:24});await expect(button(page)).toBeHidden();
 await expect(pin(page)).toBeHidden();await expect(panel(page)).toBeHidden();await unchanged(page,h);
});
test('orientation et contraste • accès au détail, paysage, texte agrandi et clavier',async({page},info)=>{
 await page.setViewportSize({width:844,height:390});
 const h=await arrive(page,{east:-53,north:44,station:true,leaflet:true});
 await button(page).click();await expect(page.locator('#guidancePlaceBearing')).toContainText('69 m au nord-ouest');
 await reachable(close(page));await target44(close(page));await shot(page,info,'paysage');
 await checkAccessibility(page,info,'lieu-arret');await page.keyboard.press('Escape');
 await page.setViewportSize({width:360,height:800});await enlargeText(page);
 await reachable(button(page));await button(page).click();
 await readingOverflow(page);await reachable(close(page));
 await shot(page,info,'lecture');
 await page.keyboard.press('Escape');await expect(button(page)).toBeFocused();
 await reachable(page.locator('#guidanceContinue'));await unchanged(page,h);
});
test('fin de séance • le panneau ne conserve aucun lieu de la séance précédente',async({page})=>{
 const h=await arrive(page,{east:56,north:0});
 await button(page).click();await expect(panel(page)).toBeVisible();
 await page.evaluate(()=>document.querySelector('#guidanceClose').click());
 await expect(panel(page)).toBeHidden();await expect(page.locator('#guidanceDialog')).toBeHidden();
 await expect(pin(page)).toBeHidden();await expect(button(page)).toBeHidden();
 await expect(page.locator('#guidancePlaceBearing')).toBeEmpty();await unchanged(page,h);
});
