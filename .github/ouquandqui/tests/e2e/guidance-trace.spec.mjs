import {test,expect} from '@playwright/test';
import {fixture,begin,fix,reply,watches,road,start,end} from '../helpers/navigation.mjs';
import {point,trace,crossing,folds} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const host=p=>p.locator('#guidanceDialog .guidance-map:visible');
const base=p=>host(p).locator('.guidance-route');
const blue=p=>host(p).locator('.guidance-ahead');
const key=p=>p.locator('#guidanceTraceKey');
const photo=(p,t,n)=>p.screenshot().then(body=>t.attach('trace-'+n,{body,contentType:'image/png'}));
const step=(p,x,seconds,options={})=>fix(p,point(x,0),{seconds,...options});
async function startTrip(p,{station,shape,ign=false,leaflet=false}={}){
 const r=shape&&trace(shape,ign?'ign':'osrm');
 const h=await fixture(p,{ign,leaflet,routeReply:r?url=>ign?{...reply(url),...r,portions:r.legs}:{...reply(url),routes:[r]}:reply});
 if(station)await p.evaluate(({r,station})=>navTest.station(r,station),{r:road([start,station,end]),station});
 await begin(p);
 await neutral(p);await fix(p,start);
 return {...h,initial:h.calls.length};
}
async function intact(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function neutral(p){
 await expect(host(p)).not.toHaveAttribute('data-progress',/.+/);
 await expect(base(p)).toHaveCSS('stroke-dasharray','none');
 await expect(blue(p).first()).toHaveCSS('display','none');
 await expect(key(p)).toBeHidden();
}
async function active(p,leaflet,status='active'){
 await expect(host(p)).toHaveAttribute('id',leaflet?'guidanceMap':'guidanceFallback');
 await expect(host(p)).toHaveAttribute('data-progress',status);
 await expect(host(p)).toHaveAttribute('aria-describedby','guidanceTraceKey');
 await expect(base(p)).toHaveCSS('stroke','rgb(83, 101, 124)');
 await expect(base(p)).toHaveCSS('stroke-dasharray',/8px.*6px/);
 await expect(blue(p).first()).toHaveCSS('stroke',leaflet?'rgb(7, 88, 217)':'rgb(130, 186, 255)');
 await expect(blue(p).first()).toHaveCSS('stroke-dasharray','none');
 expect(await host(p).evaluate(el=>!!(el.querySelector('.guidance-route').compareDocumentPosition(el.querySelector('.guidance-ahead'))&4))).toBe(true);
}
// Compare actual SVG screen coordinates rather than a saved distance.
async function alignment(p){
 await expect.poll(()=>host(p).evaluate(el=>{
  const line=el.querySelector('.guidance-ahead'),dot=el.querySelector('.guidance-location');
  const at=line.getPointAtLength(0).matrixTransform(line.getScreenCTM()),r=dot.getBoundingClientRect();
  return Math.hypot(at.x-r.left-r.width/2,at.y-r.top-r.height/2);
 })).toBeLessThan(2);
}
for(const leaflet of [false,true]){
 const view=leaflet?'carte':'schema';
 for(const ign of [false,true])test(view+' • '+(ign?'IGN':'OSRM')+' • le trait restant commence au point retenu',async({page:p},t)=>{
  const h=await startTrip(p,{leaflet,ign});
  await step(p,120,5);await active(p,leaflet);await alignment(p);
  const el=await base(p).elementHandle();
  await step(p,230,10);await alignment(p);
  expect(await base(p).evaluate((b,prev)=>b===prev,el)).toBe(true);
  await checkOverflow(p);if(!ign)await photo(p,t,view);
  await fix(p,[5.005,45.0008],{seconds:17});await alignment(p);
  if(!leaflet)expect(await blue(p).evaluate(e=>e.points.length)).toBe(2);
  await intact(p,h);
 });
 test(view+' • perdre le signal, le retrouver puis mettre en pause',async({page:p},t)=>{
  const h=await startTrip(p,{leaflet});await step(p,90,4);
  await active(p,leaflet);await step(p,180,7,{accuracy:85});await neutral(p);
  await step(p,195,9);await alignment(p);await active(p,leaflet);
  await p.locator('#guidancePause').click();await neutral(p);
  if(!leaflet)await photo(p,t,'pause');
  await step(p,215,10);await neutral(p);await intact(p,h);
 });
 test(view+' • arrêt confirmé, reprise, destination, sans ancienne portion bleue',async({page:p},t)=>{
  const station=point(180,120),h=await startTrip(p,{leaflet,station});
  await step(p,150,6);await fix(p,station,{seconds:10,speed:0});await fix(p,station,{seconds:13,speed:0});
  await active(p,leaflet,'stop');
  if(!leaflet){
   const lengths=await host(p).evaluate(el=>[...el.querySelectorAll('.guidance-route,.guidance-ahead')].map(e=>e.getTotalLength()));
   expect(lengths[0]).toBeGreaterThan(lengths[1]);expect(lengths[1]).toBeGreaterThan(0);
   await photo(p,t,'station');
  }
  await p.locator('#guidanceContinue').click();await neutral(p);
  await fix(p,station,{seconds:15});await active(p,leaflet);await alignment(p);
  await fix(p,[5.005,station[1]],{seconds:20});await fix(p,end,{seconds:30,speed:0});await fix(p,end,{seconds:33,speed:0});
  await active(p,leaflet,'arrived');expect(await blue(p).evaluate(e=>e.getTotalLength())).toBe(0);
  expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 });
 test(view+' • légende clavier, texte agrandi et navigation sans changement de guidage',async({page:p},t)=>{
  const h=await startTrip(p,{leaflet});await step(p,180,6);
  await p.locator('#guidanceMoreButton').click();await p.locator('#guidanceInfo > summary').press('Enter');
  await expect(key(p)).toBeVisible();await expect(key(p)).toContainText('Déjà parcouru');
  await expect(key(p)).toContainText('À suivre');
  if(!leaflet)await checkAccessibility(p,t,'trace-descriptions');
  await enlargeText(p);await key(p).evaluate(el=>el.scrollIntoView({block:'center'}));await readingOverflow(p);
  if(!leaflet)await photo(p,t,'legende');await intact(p,h);
 });
}
for(const [shape,name] of [[crossing,'Croisement'],[folds,'Routes parallèles']]){
 test(name+' • aucun tronçon confirmé avant la levée de l’ambiguïté',async({page:p})=>{
  const h=await startTrip(p,{shape});
  await fix(p,shape===crossing?point(65,0):point(60,4),{seconds:10});
  await expect(p.locator('#guidanceStatus')).toContainText('Routes proches');await neutral(p);
  const [a,b]=shape===crossing?[[82,0],[90,0]]:[[20,30],[20,45]];
  await fix(p,point(...a),{seconds:11});await neutral(p);
  await fix(p,point(...b),{seconds:12});await active(p,false);await alignment(p);await intact(p,h);
 });
}
test('demi-tour • départ commun aux deux sens, aucune progression inventée',async({page:p})=>{
 const shape=[[0,0],[180,0],[180,160],[180,0],[0,0],[0,290]];
 const h=await startTrip(p,{shape});await step(p,125,4);
 await expect(p.locator('#guidanceStatus')).toContainText('Routes proches');
 await neutral(p);await intact(p,h);
});
test('demi-tour • la portion commune à rejoindre reste continue et au premier plan',async({page:p},t)=>{
 const shape=[[0,0],[180,0],[180,160],[180,0],[60,0],[60,290]];
 const h=await startTrip(p,{shape});await step(p,125,4);
 await active(p,false);await alignment(p);
 const vertices=await blue(p).evaluate(e=>[...e.points].map(v=>[v.x,v.y]));
 expect(vertices[0][0]).toBeLessThan(vertices[1][0]);
 expect(vertices[1]).toEqual(vertices[3]);expect(vertices[4][0]).toBeLessThan(vertices[0][0]);
 await photo(p,t,'retour');await intact(p,h);
});
test('zoom libre puis recentrage, schéma, rotation et retour à la carte',async({page:p},t)=>{
 const h=await startTrip(p,{leaflet:true});await step(p,110,4);
 await p.locator('#guidanceMap .leaflet-control-zoom-in').click();
 await expect(p.locator('#guidanceFollow')).toBeVisible();
 const before=await p.evaluate(()=>navTest.camera());
 await step(p,160,6);expect(await p.evaluate(()=>navTest.camera())).toEqual(before);
 await alignment(p);await p.locator('#guidanceFollow').click();await alignment(p);
 await p.locator('#guidanceSketch').click();await active(p,false);await alignment(p);
 await p.setViewportSize({width:844,height:390});await step(p,230,9);await alignment(p);
 await photo(p,t,'paysage');await p.locator('#guidanceRetryMap').click();
 await active(p,true);await alignment(p);await expect(blue(p)).toHaveCount(1);await intact(p,h);
});
test('recalcul • retirer le découpage précédent, garder le nouveau tracé seul',async({page:p})=>{
 const h=await startTrip(p,{leaflet:true});await step(p,140,1);
 const el=await base(p).elementHandle();
 let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())})};
 try{
  for(const seconds of [2,5,8])await fix(p,[5.02,45.02],{seconds});
  await expect(p.locator('#guidanceInstruction')).toHaveText('Recalcul en cours…');await neutral(p);
 }finally{release()}
 await expect(p.locator('#guidanceSummary')).toContainText('recalculé');
 await active(p,true);await alignment(p);
 expect(await el.evaluate(e=>e.isConnected)).toBe(false);await expect(blue(p)).toHaveCount(1);
 expect(h.errors).toEqual([]);
});
test('grand tracé • les blocs éloignés restent inchangés entre les positions',async({page:p})=>{
 const h=await fixture(p,{routeReply:url=>{
  const data=reply(url),route=data.routes[0],coords=[];
  for(const step of route.legs[0].steps){
   if(!step.distance)continue;
   const [a,b]=step.geometry.coordinates;
   const vertices=Array.from({length:2000},(_,i)=>a.map((v,j)=>v+(b[j]-v)*i/2000)).concat([b]);
   step.geometry.coordinates=vertices;coords.push(...vertices.slice(coords.length?1:0));
  }
  route.geometry.coordinates=coords;return data;
 }});
 await begin(p);await fix(p,start);await expect(blue(p)).toHaveCount(11);
 const last=await blue(p).last().elementHandle();
 await last.evaluate(e=>{window.touched=0;new MutationObserver(()=>window.touched++).observe(e,{attributes:true})});
 for(let i=1;i<=9;i++)await step(p,29*i,i);
 expect(await blue(p).last().evaluate((el,prev)=>el===prev&&window.touched===0,last)).toBe(true);
 expect(await blue(p).first().evaluate(e=>e.points.length)).toBe(0);
 expect(await base(p).evaluate(e=>e.points.length)).toBe(4001);
 expect(h.errors).toEqual([]);
});
