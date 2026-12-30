import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace,crossing} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const pin=p=>p.locator('#guidanceTurnPoint');
const camera=p=>p.evaluate(()=>navTest.camera());
const line=p=>p.locator('#guidanceInstruction');
const photo=async(p,info,name)=>info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
async function drive(p,{leaflet=true,ign=false,shape=[[0,0],[160,0],[160,170],[310,170]],roundabout=false}={}){
 const route=trace(shape,ign?'ign':'osrm');
 if(roundabout){
  const first=route.legs[0].steps[1],second=route.legs[0].steps[2];
  Object.assign(first.maneuver,{type:'rotary',exit:3});
  Object.assign(second.maneuver,{type:'exit rotary',exit:3,modifier:'right'});
 }
 const h=await fixture(p,{ign,leaflet,routeReply:url=>ign?{...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 await begin(p);await expect(pin(p)).toBeHidden();
 const count=h.calls.length;await fix(p,start);
 return {...h,count};
}
async function stable(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.count);
 expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
// Use the path the browser actually painted, independently of the app projection.
async function onVertex(p,index){
 await expect(pin(p)).toBeVisible();
 await expect(pin(p)).toHaveCSS('pointer-events','none');
 await expect.poll(()=>p.evaluate(i=>{
  const svg=document.querySelector('#guidanceFallback:not([hidden]) svg');
  const line=svg?svg.querySelector('polyline'):document.querySelector('#guidanceMap path[stroke="#0758d9"]');
  if(!line)return 1e4;
  const coords=svg?[...line.points].map(v=>[v.x,v.y]):[...line.getAttribute('d').matchAll(/[ML](-?[.\d]+)[, ](-?[.\d]+)/g)].map(m=>[+m[1],+m[2]]);
  if(!coords[i])return 1e4;
  const a=new DOMPoint(...coords[i]).matrixTransform(line.getScreenCTM());
  const b=document.querySelector('#guidanceTurnPoint').getBoundingClientRect();
  return Math.hypot(a.x-b.left-b.width/2,a.y-b.top-b.height/2);
 },index)).toBeLessThan(2);
}
for(const ign of [false,true])for(const leaflet of [true,false]){
 const key=(ign?'ign':'osrm')+(leaflet?'-carte':'-schema');
 test(key+' • viser le virage puis changer de point sans deuxième surveillance',async({page},info)=>{
  const h=await drive(page,{ign,leaflet});
  await expect(line(page)).toContainText('Repère 1');await onVertex(page,1);
  await checkOverflow(page);await photo(page,info,'point-'+key);
  if(ign&&leaflet)await checkAccessibility(page,info,'point-guidage');
  await fix(page,point(157,0),{seconds:14});await expect(pin(page)).toBeHidden();
  await expect(page.locator('.guidance-location')).toBeVisible();
  await expect(line(page)).toContainText('Repère 1');
  await fix(page,point(160,14),{seconds:16});
  await expect(line(page)).toContainText('Repère 2');await onVertex(page,2);
  await fix(page,point(160,50),{seconds:19,accuracy:85});await expect(pin(page)).toBeHidden();
  await fix(page,point(160,60),{seconds:20});await onVertex(page,2);
  await page.locator('#guidancePause').click();await expect(pin(page)).toBeHidden();
  await stable(page,h);
 });
}
test('zoom libre, recentrage et passage au schéma puis retour à la carte',async({page},info)=>{
 const h=await drive(page,{shape:[[0,0],[115,0],[115,170],[310,170]]});await onVertex(page,1);
 const before=await camera(page);
 await page.locator('#guidanceMap .leaflet-control-zoom-in').click();
 await expect.poll(async()=>(await camera(page))[2]).toBe(before[2]+1);
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 const manual=await camera(page);
 await fix(page,point(35,0),{seconds:5});await onVertex(page,1);
 expect(await camera(page)).toEqual(manual);
 await page.locator('#guidanceFollow').click();
 await expect(page.locator('#guidanceFollow')).toBeHidden();
 await onVertex(page,1);
 expect((await camera(page))[0]).toBeCloseTo(point(35,0)[0],4);
 await page.locator('#guidanceSketch').click();await onVertex(page,1);
 await page.locator('#guidanceRetryMap').click();await onVertex(page,1);
 await page.locator('#guidanceClose').click();await expect(pin(page)).toHaveAttribute('hidden','');
 expect(h.errors).toEqual([]);
});
test('croisement ambigu • aucun repère avant confirmation du bon passage',async({page})=>{
 const h=await drive(page,{shape:crossing});
 await expect(pin(page)).toBeVisible();
 await fix(page,point(65,0),{seconds:8});await expect(pin(page)).toBeHidden();
 await fix(page,point(82,0),{seconds:9});await expect(pin(page)).toBeHidden();
 await fix(page,point(90,0),{seconds:10});
 await expect(page.locator('.guidance-location')).toHaveAttribute('data-mode','route');
 await fix(page,point(120,22),{seconds:15});
 await expect(line(page)).toContainText('Repère 2');await expect(pin(page)).toBeVisible();
 await stable(page,h);
});
test('virages rapprochés • repérer le premier uniquement puis le second',async({page},info)=>{
 const h=await drive(page,{shape:[[0,0],[100,0],[100,79],[230,79]],leaflet:false});
 await expect(page.locator('#guidanceThen')).toBeVisible();await onVertex(page,1);
 await photo(page,info,'point-duo');
 await fix(page,point(100,10),{seconds:11});await expect(page.locator('#guidanceThen')).toBeHidden();
 await onVertex(page,2);await stable(page,h);
});
test('rond-point et rotation de l’écran • le repère suit l’entrée puis la sortie',async({page},info)=>{
 const h=await drive(page,{roundabout:true,leaflet:false});await onVertex(page,1);
 await expect(page.locator('#guidanceExitNumber')).toHaveText('3');
 await page.setViewportSize({width:844,height:390});await onVertex(page,1);
 await photo(page,info,'point-paysage');
 await fix(page,point(160,20),{seconds:15});await onVertex(page,2);
 await expect(line(page)).toContainText('Sortir du rond-point');
 await page.setViewportSize({width:390,height:844});await enlargeText(page);await readingOverflow(page);
 await page.locator('#guidanceFallback').scrollIntoViewIfNeeded();await onVertex(page,2);
 await photo(page,info,'point-lecture');await stable(page,h);
});
test('un arrêt et l’arrivée gardent leur place, sans repère posé par-dessus',async({page})=>{
 const at=point(165,4),h=await fixture(page);
 await page.evaluate(({route,at})=>navTest.station(route,at),{route:road([start,at,end]),at});
 await begin(page);await fix(page,start);
 await expect(page.locator('.guidance-waypoint')).toHaveCount(2);
 await expect(page.locator('.guidance-waypoint[data-kind="station"]')).toBeVisible();
 await expect(line(page)).toContainText('Tourner');
 await expect(pin(page)).toBeHidden();
 await fix(page,at,{seconds:16});await expect(pin(page)).toBeHidden();
 expect(h.errors).toEqual([]);
});
test('recalcul • retirer le repère de la première route et attendre la nouvelle',async({page})=>{
 const h=await drive(page);await onVertex(page,1);
 let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 const at=[5.0005,45.001];
 try{
  for(const seconds of [2,5,8])await fix(page,at,{seconds});
  await expect(line(page)).toHaveText('Recalcul en cours…');
  await expect(pin(page)).toBeHidden();
 }finally{release()}
 await expect(line(page)).toContainText('Rue publique B');
 await onVertex(page,1);
 expect(h.calls).toHaveLength(h.count+1);expect(h.errors).toEqual([]);
});

test('hors cadre • ne pas rabattre le point sur le bord pendant une exploration',async({page},info)=>{
 await page.setViewportSize({width:390,height:844});
 const h=await drive(page);await onVertex(page,1);
 await page.locator('#guidanceMap .leaflet-control-zoom-in').click();
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 await fix(page,point(70,0),{seconds:7});
 await expect(pin(page)).toBeHidden();
 await expect(line(page)).toContainText('Repère 1');
 await photo(page,info,'point-hors-cadre');
 await page.locator('#guidanceFollow').click();await onVertex(page,1);
 await stable(page,h);
});

test('sur un schéma compact le disque bleu garde la priorité même si la consigne indique le virage',async({page})=>{
 await page.setViewportSize({width:1440,height:900});
 const h=await drive(page,{shape:[[0,0],[100,0],[100,70],[230,70]],leaflet:false});
 await onVertex(page,1);
 await fix(page,point(100,14),{seconds:11});
 await expect(line(page)).toContainText('Repère 2');
 await expect(pin(page)).toBeHidden();
 await expect(page.locator('.guidance-location')).toBeVisible();
 await stable(page,h);
});
test('la fin du trajet conserve uniquement le drapeau et la position',async({page})=>{
 const h=await fixture(page,{leaflet:true});
 await begin(page);await fix(page,[5.005,45.001]);
 await expect(line(page)).toHaveText('Destination');
 await expect(pin(page)).toBeHidden();
 await expect(page.locator('.guidance-waypoint[data-kind="end"]')).toBeVisible();
 await expect(page.locator('.guidance-location')).toBeVisible();
 expect(h.errors).toEqual([]);
});

for(const leaflet of [true,false]){
 test((leaflet?'Carte':'Schéma')+' • avant le redessin, les anciennes coordonnées ne doivent pas élargir le guidage',async({page},t)=>{
  const h=await drive(page,{leaflet});
  await onVertex(page,1);
  // Recreate a rotation in one layout pass, before ResizeObserver can
  // reproject the turn. Keep a real route and restore the original point.
  const measurement=await pin(page).evaluate(el=>{
   const dialog=el.closest('dialog'),map=el.closest('.guidance-map-wrap');
   const original=el.style.left;
   try{
    el.style.left=(dialog.clientWidth+160)+'px';
    return {outside:el.getBoundingClientRect().left>map.getBoundingClientRect().right,
     overflow:dialog.scrollWidth-dialog.clientWidth};
   }finally{el.style.left=original}
  });
  expect(measurement.outside).toBe(true);
  expect(measurement.overflow).toBeLessThanOrEqual(1);
  await page.setViewportSize({width:844,height:390});await readingOverflow(page);
  await onVertex(page,1);await readingOverflow(page);
  await photo(page,t,'rotation-'+(leaflet?'carte':'schema'));
  await page.setViewportSize({width:390,height:844});await readingOverflow(page);
  await onVertex(page,1);await stable(page,h);
 });
}
