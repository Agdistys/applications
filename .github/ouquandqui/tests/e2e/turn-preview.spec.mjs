import {test,expect} from '@playwright/test';
import {fixture,begin,fix,offroute,reply,watches,road,start,end} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const line=p=>p.locator('#guidanceInstruction');
const row=p=>p.locator('#guidanceThen');
const ring=p=>p.locator('#guidanceRoundabout');
const arrow=p=>p.locator('#guidanceArrow');
const said=p=>p.evaluate(()=>gpsTest.spoken.map(item=>item.text));
const photo=async(p,info,name)=>info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
async function drive(p,{ign=false,kind='turn',exit=3,other=exit,later='right',length=50,sound=false,leaflet=false}={}){
 const route=trace([[0,0],[100,0],[100,length],[250,length]],ign?'ign':'osrm');
 const [a,b]=route.legs[0].steps.slice(1,3);
 const data=step=>ign?step.instruction:step.maneuver;
 (ign?a.attributes:a).name='Rue des Lilas';
 (ign?b.attributes:b).name='Rue du Port';
 Object.assign(data(a),{type:kind});
 Object.assign(data(b),{modifier:later});
 if(['roundabout','rotary'].includes(kind)){
  data(a).exit=exit;
  Object.assign(data(b),{type:'exit '+kind,exit:other});
 }
 const h=await fixture(p,{ign,leaflet,routeReply:url=>ign?{...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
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
async function clear(p){
 for(const el of [ring(p),row(p)])await expect(el).toBeHidden();
 for(const id of ['guidanceThenLabel','guidanceThenArrow','guidanceExitNumber','guidanceExitLabel'])await expect(p.locator('#'+id)).toBeEmpty();
}
for(const ign of [false,true]){
 const source=ign?'IGN':'OSRM';
 test(source+' • son coupé, priorité au premier virage puis passage au deuxième',async({page},info)=>{
  const h=await drive(page,{ign,leaflet:ign});
  await expect(line(page)).toHaveText('Tourner à gauche · Rue des Lilas');
  await expect(arrow(page)).toHaveText('↰');
  await expect(page.locator('#guidanceDistance')).toHaveText('Dans 100 m');
  await expect(row(page)).toBeVisible();
  await expect(row(page)).toHaveText('Puis ↱ à droite 50 m plus loin');
  await expect(ring(page)).toBeHidden();
  await checkOverflow(page);await photo(page,info,ign?'duo-ign':'duo-osrm');
  if(ign)await checkAccessibility(page,info,'deux-virages');
  await fix(page,point(85,0),{seconds:9});
  await expect(row(page)).toHaveText('Puis ↱ à droite 50 m plus loin');
  await fix(page,point(100,14),{seconds:12});
  await clear(page);await expect(arrow(page)).toHaveText('↱');
  await expect(line(page)).toHaveText('Tourner à droite · Rue du Port');
  await expect(page.locator('#guidanceDistance')).toHaveText('Dans 40 m');
  expect(await said(page)).toEqual([]);await stable(page,h);
 });
 test(source+' • numéro à l’entrée et dans le rond-point, effacement à la sortie',async({page},info)=>{
  const h=await drive(page,{ign,kind:ign?'roundabout':'rotary',sound:true});
  await expect(arrow(page)).toBeHidden();await expect(ring(page)).toBeVisible();
  await expect(page.locator('#guidanceExitNumber')).toHaveText('3');
  await expect(line(page)).toContainText('Au rond-point, prendre la sortie 3');
  await expect(row(page)).toBeHidden();
  expect(await said(page)).toHaveLength(1);expect((await said(page))[0]).toContain('sortie numéro 3');
  await photo(page,info,ign?'sortie-ign':'sortie-osrm');
  await fix(page,point(100,14),{seconds:11});
  await expect(line(page)).toContainText('Sortir du rond-point à droite');
  await expect(page.locator('#guidanceExitLabel')).toHaveText('Sortie numéro 3');
  await expect(ring(page)).toBeVisible();
  if(!ign)await checkAccessibility(page,info,'sortie-confirmee');
  await fix(page,point(125,50),{seconds:15});
  await clear(page);await expect(arrow(page)).toBeVisible();await stable(page,h);
 });
}
test('virages répétés • même sens annoncé et affiché sans répétition au mouvement suivant',async({page},info)=>{
 const h=await drive(page,{later:'left',sound:true});
 await expect(row(page)).toHaveText('Puis ↰ encore à gauche 50 m plus loin');
 expect(await said(page)).toEqual(['Dans 100 mètres, tournez à gauche, puis encore à gauche 50 mètres plus loin.']);
 await fix(page,point(30,0),{seconds:3});expect(await said(page)).toHaveLength(1);
 await enlargeText(page);await readingOverflow(page);await reachable(page.locator('#guidancePause'));
 await page.locator('.guidance-instruction').scrollIntoViewIfNeeded();
 const bounds=await page.evaluate(()=>{
  const rect=s=>document.querySelector(s).getBoundingClientRect();
  const head=rect('#guidanceDialog .dialog-heading');
  const top=getComputedStyle(document.querySelector('#guidanceDialog .dialog-heading')).position==='sticky'?head.bottom:0;
  const r=document.createRange();r.selectNodeContents(document.querySelector('#guidanceThen>span').firstChild);
  return {top,distance:rect('#guidanceDistance').top,lines:r.getClientRects().length};
 });
 expect(bounds.distance).toBeGreaterThanOrEqual(bounds.top-1);
 expect(bounds.lines).toBe(1);
 await photo(page,info,'duo-lecture');await stable(page,h);
});
test('paysage • deux chiffres lisibles, sans garder un numéro divergent',async({page},info)=>{
 await page.setViewportSize({width:844,height:390});
 const h=await drive(page,{kind:'roundabout',exit:12,other:2});
 await expect(page.locator('#guidanceExitNumber')).toHaveText('12');
 await checkOverflow(page);await photo(page,info,'sortie-paysage');
 await enlargeText(page);await readingOverflow(page);
 const boxes=await ring(page).evaluate(el=>[el.clientWidth,el.querySelector('strong').getBoundingClientRect().width]);
 expect(boxes[1]).toBeLessThan(boxes[0]*.76);
 await photo(page,info,'sortie-lecture');
 await fix(page,point(100,15),{seconds:11});
 await clear(page);await expect(arrow(page)).toHaveText('⟲');
 await expect(line(page)).toContainText('Sortir du rond-point');await stable(page,h);
});
for(const kind of ['turn','rotary'])test(kind+' • perdre le signal, retrouver le repère puis suspendre le guidage',async({page})=>{
 const h=await drive(page,{kind});
 const active=kind==='turn'?row(page):ring(page);
 await expect(active).toBeVisible();
 await fix(page,point(10,0),{seconds:1,accuracy:75});
 await clear(page);await expect(arrow(page)).toBeVisible();
 await fix(page,point(20,0),{seconds:2});await expect(active).toBeVisible();
 await page.locator('#guidancePause').click();await clear(page);
 await fix(page,point(30,0),{seconds:3});await clear(page);await stable(page,h);
});
test('aucune prévision au-delà de la station ni à la reprise de l’étape',async({page})=>{
 const station=point(100,50),points=[start,station,end],route=road(points);
 const h=await fixture(page);
 await page.evaluate(({route,station})=>navTest.station(route,station),{route,station});
 await begin(page);await fix(page,start);
 await clear(page);await expect(line(page)).toContainText('Tourner à gauche');
 await fix(page,station,{speed:0,seconds:10});await clear(page);
 await expect(line(page)).toHaveText('Accès à la station');
 await fix(page,station,{speed:0,seconds:13});await clear(page);
 await page.locator('#guidanceContinue').click();await clear(page);
 await fix(page,station,{seconds:15});await clear(page);
 expect(h.errors).toEqual([]);
});
test('pendant un recalcul, ne pas maintenir la seconde flèche de l’ancien tracé',async({page})=>{
 const h=await drive(page);await expect(row(page)).toBeVisible();
 let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({status:503,json:{}}).catch(()=>{})};
 try{
  await offroute(page);
  await expect(line(page)).toHaveText('Recalcul en cours…');
  await clear(page);
 }finally{release()}
 await expect(arrow(page)).not.toHaveText('…');await clear(page);
 expect(h.errors).toEqual([]);
});
test('une bretelle ne forme pas une paire de virages',async({page})=>{
 const h=await drive(page,{kind:'off ramp'});
 await expect(line(page)).toContainText('Prendre la sortie');await clear(page);await stable(page,h);
});
