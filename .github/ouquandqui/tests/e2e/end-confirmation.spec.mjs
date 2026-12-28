import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const note=p=>p.locator('#guidanceEndNote');
const line=p=>p.locator('#guidanceInstruction');
const next=p=>p.locator('#guidanceContinue');
const cleared=p=>p.evaluate(()=>gpsTest.cleared.length);
const shot=async(p,info,name)=>info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
const offset=(p,east=0,north=0)=>[p[0]+east/78627,p[1]+north/111195];
async function prepare(page,{ign=false,station=false,gap=0,leaflet=false}={}){
 const address=station?point(240,260):end,access=offset(address,-gap);
 const path=road(station?[start,access,end]:[start,access],ign?'ign':'osrm');
 const h=await fixture(page,{ign,leaflet,routeReply:url=>{
  const data=reply(url);
  if(station&&(ign?data.portions:data.routes[0].legs).length<2)return data;
  return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
 }});
 if(station)await page.evaluate(({path,address})=>navTest.station(path,address),{path,address});
 await begin(page);
 await expect(note(page)).toBeHidden();
 return {...h,access,count:h.calls.length};
}
async function unchanged(p,h){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.count);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
for(const ign of [false,true])for(const station of [false,true]){
 const name=(ign?'ign':'osrm')+(station?'-station':'-fin');
 test(name+' • passage sans arrêt, immobilisation, fin du suivi et départ volontaire',async({page},info)=>{
  const h=await prepare(page,{ign,station,gap:58,leaflet:ign}),at=h.access;
  await fix(page,offset(at,0,-218));await expect(note(page)).toBeHidden();
  await fix(page,offset(at,0,-105),{seconds:9});
  await expect(note(page)).toHaveText('Point routier à environ 58 m '+(station?'de la station':'du lieu indiqué'));
  await expect(page.locator('#guidanceTarget')).not.toHaveAttribute('open','');
  await checkOverflow(page);await shot(page,info,'fin-approche-'+name);
  for(const [seconds,north] of [[17,-12],[18,-2],[19,8]]){
   await fix(page,offset(at,0,north),{seconds,speed:10});
   await expect(note(page)).toContainText('En mouvement · suivi actif');
   expect(await cleared(page)).toBe(0);await expect(next(page)).toBeHidden();
  }
  await shot(page,info,'fin-passage-'+name);
  await fix(page,offset(at,0,9),{seconds:20,speed:0});
  await expect(note(page)).toContainText('Vérification de la position');
  await fix(page,offset(at,0,10),{seconds:21.9,speed:0});
  expect(await cleared(page)).toBe(0);
  await fix(page,offset(at,0,10),{seconds:22,speed:0});
  await expect(line(page)).toHaveText(station?'Arrêt à l’étape':'Fin du guidage');
  await expect(note(page)).toContainText('Point routier à environ 58 m');
  await expect(note(page)).not.toContainText('Vérification');
  await expect(page.locator('#guidanceTripStats')).toBeHidden();
  await expect(page.locator('#guidanceTurnPoint')).toBeHidden();
  expect(await cleared(page)).toBe(1);expect(await watches(page)).toBe(1);
  await shot(page,info,'fin-confirmee-'+name);
  await fix(page,at,{seconds:23,speed:10,watch:0});
  if(station){
   await expect(next(page)).toBeVisible();
   await expect(page.locator('#guidanceStatus')).toContainText('Repartir');
   await expect(page.locator('#guidanceStatus')).not.toContainText('plein');
   if(ign)await checkAccessibility(page,info,'fin-etape');
   await next(page).click();await expect(note(page)).toBeHidden();
   await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
   await fix(page,at,{seconds:24,watch:0});await expect(note(page)).toBeHidden();
   expect(await watches(page)).toBe(2);
  }else{
   await expect(next(page)).toBeHidden();await expect(line(page)).toHaveText('Fin du guidage');
   await expect(page.locator('#guidanceStatus')).toHaveText('Accès final à vérifier.');
   if(!ign)await checkAccessibility(page,info,'fin-trajet');
   await page.locator('#guidanceClose').click();await expect(note(page)).toBeEmpty();
  }
  await unchanged(page,h);
 });
}
test('position imprécise ou ancienne • retirer la confirmation puis exiger une nouvelle série',async({page},info)=>{
 const h=await prepare(page);
 await fix(page,end,{speed:0});
 await fix(page,end,{speed:0,accuracy:27,seconds:3});
 await expect(note(page)).toContainText('GPS à préciser');
 await shot(page,info,'fin-precision');
 await fix(page,end,{speed:0,seconds:6,timestamp:Date.parse('2026-09-17T10:00:03.500Z')});
 await expect(note(page)).toContainText('GPS à préciser');
 await fix(page,end,{speed:0,seconds:7});
 await expect(note(page)).toContainText('Vérification');
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:3}));
 await expect(note(page)).toBeHidden();
 await fix(page,end,{speed:0,seconds:10});expect(await cleared(page)).toBe(0);
 await fix(page,end,{speed:0,seconds:12});await expect(line(page)).toHaveText('Arrivée');
 await expect(note(page)).toBeHidden();expect(await cleared(page)).toBe(1);
 await unchanged(page,h);
});
test('sans vitesse • un déplacement progressif et un point au-delà de l’accès empêchent la clôture',async({page})=>{
 const h=await prepare(page);
 for(const [seconds,north] of [[1,-9],[2,-4],[3,1],[4,6],[5,11],[6,24]]){
  await fix(page,offset(end,0,north),{seconds,speed:null});
  expect(await cleared(page)).toBe(0);
 }
 await expect(note(page)).toContainText('Proximité à confirmer');
 await fix(page,end,{seconds:8,speed:null});expect(await cleared(page)).toBe(0);
 await fix(page,end,{seconds:10,speed:null});await expect(line(page)).toHaveText('Arrivée');
 await unchanged(page,h);
});
test('pause, reprise et perte de signal • l’ancien suivi ne peut pas confirmer le nouveau',async({page})=>{
 const h=await prepare(page,{station:true,gap:24});
 await fix(page,h.access,{speed:0});
 await expect(note(page)).not.toContainText('Point routier');
 await page.locator('#guidancePause').click();await expect(note(page)).toBeHidden();
 await page.locator('#guidanceStart').click();
 await fix(page,h.access,{seconds:3,watch:0,speed:0});await expect(note(page)).toBeHidden();
 await fix(page,h.access,{seconds:4,speed:0});await expect(next(page)).toBeHidden();
 await fix(page,h.access,{seconds:7,speed:0,accuracy:75});await expect(note(page)).toBeHidden();
 await fix(page,h.access,{seconds:8,speed:0});await expect(next(page)).toBeHidden();
 await fix(page,h.access,{seconds:10,speed:0});await expect(next(page)).toBeVisible();
 await expect(note(page)).toBeHidden();
 await unchanged(page,h);
});
test('écart à la station • paysage et texte agrandi, sans empiéter sur les commandes',async({page},info)=>{
 await page.setViewportSize({width:844,height:390});
 const h=await prepare(page,{gap:78,station:true});
 await fix(page,h.access,{speed:8});await expect(note(page)).toContainText('78 m');
 await checkOverflow(page);await shot(page,info,'fin-paysage');
 await page.setViewportSize({width:360,height:800});
 await enlargeText(page);await readingOverflow(page);
 await note(page).scrollIntoViewIfNeeded();
 expect(await page.locator('#guidanceDistance').evaluate(el=>{
  const r=document.createRange(),n=el.firstChild;
  r.setStart(n,2);r.setEnd(n,n.length);return r.getClientRects().length;
 })).toBe(1);
 await shot(page,info,'fin-lecture');
 await fix(page,h.access,{speed:0,seconds:2});await fix(page,h.access,{speed:0,seconds:5});
 await reachable(next(page));await unchanged(page,h);
});
