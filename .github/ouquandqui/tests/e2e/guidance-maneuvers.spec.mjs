import {test,expect} from '@playwright/test';
import {fixture,begin,fix,offroute,reply,watches,road,start,end} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const list=p=>p.locator('#guidanceSteps');
const current=p=>list(p).locator('li[aria-current=step]');
const distance=p=>p.locator('#guidanceDistance');
const said=p=>p.evaluate(()=>gpsTest.spoken.map(item=>item.text));
const photo=async(p,t,name)=>t.attach('manoeuvre-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function show(p){
 await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceInfo > summary').click();
 await list(p).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
}
async function drive(p,{ign=false,sound=false,roundabout=false}={}){
 const r=trace([[0,0],[100,0],[100,50],[250,50]],ign?'ign':'osrm');
 const [a,b,c,d]=r.legs[0].steps;
 a.distance+=7;b.distance+=7;c.distance-=7;d.distance-=7;
 (ign?b.attributes:b).name='Rue des Lilas';
 (ign?c.attributes:c).name='Rue du Port';
 (c.instruction||c.maneuver).modifier='right';
 if(roundabout)Object.assign(b.instruction||b.maneuver,{type:'roundabout',exit:3});
 const h=await fixture(p,{ign,leaflet:ign,routeReply:url=>ign?{...reply(url),...r,portions:r.legs}:{...reply(url),routes:[r]}});
 await begin(p);
 if(sound)await p.locator('#guidanceVoice').check();
 await fix(p,start);
 h.count=h.calls.length;return h;
}
async function stable(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
 expect(h.calls).toHaveLength(h.count);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • les deux distances annoncées suivent la route et correspondent au bandeau',async({page:p},t)=>{
  const h=await drive(p,{ign,sound:true});
  await expect(distance(p)).toHaveText('Dans 110 m');
  await expect(p.locator('#guidanceThen')).toHaveText('Puis ↱ à droite 60 m plus loin');
  expect(await said(p)).toEqual(['Dans 110 mètres, tournez à gauche, puis à droite 60 mètres plus loin.']);
  await checkOverflow(p);if(!ign)await photo(p,t,'duo');
  await show(p);
  await expect(current(p)).toHaveText('Prochaine indication · 110 m Tourner à gauche · Rue des Lilas');
  await expect(list(p).locator('li:visible')).toHaveCount(5);
  await expect(list(p).locator('li:visible').last()).toHaveText('Destination');
  expect(await said(p)).toHaveLength(1);await stable(p,h);
 });
 test(provider+' • liste ouverte, le repère suit le GPS sans remettre le défilement à zéro',async({page:p},t)=>{
  const h=await drive(p,{ign});await show(p);
  await expect(p.locator('#guidanceInfo > summary')).toHaveAccessibleName(/Suite du trajet/);
  const el=await current(p).elementHandle();
  await fix(p,point(40,0),{seconds:4});
  await expect(distance(p)).toHaveText('Dans 60 m');
  await expect(current(p)).toContainText('Prochaine indication · 60 m');
  await expect(list(p).locator('li:visible')).toHaveCount(4);
  expect(await current(p).evaluate((li,prev)=>li===prev,el)).toBe(true);
  await expect(p.locator('#guidanceInfo > summary')).toBeFocused();
  await readingOverflow(p);if(ign)await photo(p,t,'liste');
  await fix(p,point(36,0),{seconds:5});
  await expect(current(p)).toContainText('Prochaine indication · 70 m');
  await expect(distance(p)).toHaveText('Dans 70 m');
  await stable(p,h);
 });
 test(provider+' • entre deux virages, pas de rappel de celui déjà franchi',async({page:p},t)=>{
  const h=await drive(p,{ign,sound:true});await show(p);
  await fix(p,point(100,4),{seconds:10});
  await expect(current(p)).toHaveCount(0);
  await expect(list(p).locator('li:visible')).toHaveCount(3);
  await expect(list(p).locator('li:visible').first()).toContainText('Rue du Port');
  expect(await said(p)).toHaveLength(1);
  await fix(p,point(100,14),{seconds:11});
  await expect(current(p)).toHaveText('Prochaine indication · 40 m Tourner à droite · Rue du Port');
  await expect(distance(p)).toHaveText('Dans 40 m');
  await expect(p.locator('#guidanceThen')).toBeHidden();
  if(!ign)await photo(p,t,'suite');
  await stable(p,h);
 });
 test(provider+' • précision dégradée, reprise puis pause sans indication périmée',async({page:p})=>{
  const h=await drive(p,{ign});await show(p);
  await expect(current(p)).toBeVisible();
  await fix(p,point(15,0),{seconds:1,accuracy:91});
  await expect(current(p)).toHaveCount(0);await expect(list(p)).toBeHidden();
  await expect(p.locator('#guidanceStepsTitle')).toBeHidden();
  await fix(p,point(20,0),{seconds:2});
  await expect(current(p)).toContainText('90 m');
  await p.locator('#guidancePause').click();
  await expect(current(p)).toHaveCount(0);await expect(list(p)).toBeHidden();
  expect(await said(p)).toEqual([]);await stable(p,h);
 });
 test(provider+' • le rond-point reste identifié avec du texte agrandi',async({page:p},t)=>{
  const h=await drive(p,{ign,roundabout:true});
  await expect(p.locator('#guidanceExitNumber')).toHaveText('3');
  await show(p);
  await expect(current(p)).toContainText('rond-point');
  await expect(current(p)).toContainText('110 m');
  if(ign)await checkAccessibility(p,t,'liste-manoeuvres');
  await enlargeText(p);await readingOverflow(p);
  await reachable(p.locator('#guidanceInfo > summary'));
  const box=await p.locator('#guidanceDestination').boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(200);
  await current(p).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  if(!ign)await photo(p,t,'lecture');
  await stable(p,h);
 });
}
test('à la station, la suite se consulte sans anticiper la reprise',async({page:p},t)=>{
 const station=point(100,50),route=road([start,station,end]);
 const h=await fixture(p);
 await p.evaluate(({route,station})=>navTest.station(route,station),{route,station});
 await begin(p);await fix(p,start);await show(p);
 await expect(list(p).locator('[data-role=station]')).toHaveText('Station');
 await fix(p,point(100,20),{seconds:10});
 await expect(current(p)).toHaveText('Prochaine indication · 30 m Station');
 await fix(p,station,{speed:0,seconds:13});await fix(p,station,{speed:0,seconds:16});
 await expect(p.locator('#guidanceStepsTitle')).toHaveText('Après l’arrêt');
 await expect(current(p)).toHaveCount(0);
 await expect(list(p).locator('li:visible').first()).toContainText('Repartir de la station');
 await expect(list(p).locator('li:visible')).toHaveCount(3);await photo(p,t,'pause');
 await p.locator('#guidanceContinue').click();await fix(p,station,{seconds:18});
 await expect(current(p)).toHaveCount(1);await expect(list(p).locator('[data-role=station]')).toHaveCount(0);
 await expect(p.locator('#guidanceStepsTitle')).toHaveText('Suite du trajet');
 expect(h.errors).toEqual([]);
});
test('recalcul • remplacer la liste seulement avec les indications qualifiées',async({page:p})=>{
 const h=await drive(p);await show(p);
 let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())})};
 try{
  await offroute(p);
  await expect(list(p)).toBeHidden();await expect(current(p)).toHaveCount(0);
 }finally{release()}
 await expect(p.locator('#guidanceSummary')).toContainText('recalculé');
 await expect(current(p)).toContainText('Rue publique B');
 await expect(list(p)).not.toContainText('Rue des Lilas');
 expect(h.errors).toEqual([]);
});
test('fin de trajet • aucun ancien virage sous l’arrivée',async({page:p})=>{
 const h=await fixture(p);await begin(p);await fix(p,start);await show(p);
 await fix(p,[5.005,45],{seconds:10});
 await fix(p,[5.005,45.0002],{seconds:12});
 await expect(current(p)).toContainText('Destination');
 await expect(current(p)).not.toContainText('à proximité');
 await fix(p,end,{seconds:24,speed:0});await fix(p,end,{seconds:27,speed:0});
 await expect(p.locator('#guidanceInstruction')).toHaveText('Arrivée');
 await expect(list(p)).toBeHidden();await expect(current(p)).toHaveCount(0);
 expect(h.errors).toEqual([]);
});
