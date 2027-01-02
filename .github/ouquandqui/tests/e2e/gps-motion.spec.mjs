import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace,crossing} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const marker=p=>p.locator('#guidanceMotion');
const dot=p=>p.locator('#guidanceDialog .guidance-location');
const turn=p=>p.locator('#guidanceTurnPoint');
const stats=p=>p.locator('#guidanceTripStats');
const shot=async(p,i,name)=>i.attach('sens-'+name,{body:await p.screenshot(),contentType:'image/png'});
const straight=[[0,0],[280,0],[280,230],[370,230]];
const move=(p,east,seconds,options={})=>fix(p,point(east,0),{seconds,...options});
async function drive(p,{leaflet=true,ign=false,shape=straight,clock=false,stop=null}={}){
 const route=trace(shape,ign?'ign':'osrm');
 if(clock)await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{leaflet,ign,freeze:!clock,routeReply:stop?reply:url=>ign?{...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 if(stop)await p.evaluate(({via,station})=>navTest.station(via,station),{via:road([start,stop,end]),station:stop});
 if(clock)await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 await begin(p);await fix(p,start);
 await expect(marker(p)).toBeHidden();await expect(dot(p)).toBeVisible();
 return {...h,initial:h.calls.length};
}
async function intact(p,h,count=1){
 expect(await watches(p)).toBe(count);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function centred(p,label,angle){
 await expect(marker(p)).toBeVisible();await expect(marker(p)).toHaveCSS('pointer-events','none');
 await expect(marker(p)).toHaveAccessibleName('Déplacement observé vers '+label);
 await expect.poll(()=>p.evaluate(()=>{
  const a=document.querySelector('#guidanceMotion').getBoundingClientRect();
  const b=document.querySelector('.guidance-location[data-mode=route]').getBoundingClientRect();
  return Math.hypot(a.left+a.width/2-b.left-b.width/2,a.top+a.height/2-b.top-b.height/2);
 })).toBeLessThan(1.5);
 const actual=await marker(p).locator('path').evaluate(path=>{
  const transform=path.getScreenCTM();
  return (360+Math.atan2(-transform.c,transform.d)*180/Math.PI)%360;
 });
 expect(Math.abs((actual-angle+540)%360-180)).toBeLessThan(2);
}
for(const ign of [false,true])for(const leaflet of [true,false]){
 const key=(ign?'ign':'osrm')+'-'+(leaflet?'carte':'schema');
 test(key+' • déplacement réel vers l’est, virage futur à gauche, puis mouvement au nord',async({page:p},info)=>{
  const h=await drive(p,{leaflet,ign});
  await move(p,30,2);await expect(marker(p)).toBeHidden();
  await move(p,60,4);await centred(p,'l’est',90);
  await expect(p.locator('#guidanceInstruction')).toContainText('Repère 1');
  await expect(turn(p)).toBeVisible();await checkOverflow(p);await shot(p,info,key);
  for(const [x,t] of [[120,7],[180,10],[240,13],[280,15]])await move(p,x,t);
  await expect(turn(p)).toBeHidden();
  await fix(p,point(280,30),{seconds:17});await expect(marker(p)).toBeHidden();
  await fix(p,point(280,60),{seconds:19});await centred(p,'le nord',0);
  await expect(p.locator('#guidanceInstruction')).toContainText('Repère 2');
  await shot(p,info,'nord-'+key);await intact(p,h);
 });
}
test('à l’arrêt, précision faible puis reprise • garder seulement le point',async({page:p})=>{
 const h=await drive(p);
 await move(p,30,2);await move(p,60,4);await centred(p,'l’est',90);
 await move(p,61,5,{speed:0});await expect(marker(p)).toBeHidden();await expect(dot(p)).toBeVisible();
 await move(p,62,7,{speed:null});await move(p,64,8,{speed:null});await expect(marker(p)).toBeHidden();
 await move(p,95,10,{accuracy:38});await expect(marker(p)).toBeHidden();await expect(stats(p)).toBeVisible();
 await move(p,120,12);await move(p,150,14);await expect(marker(p)).toBeHidden();
 await move(p,180,16);await centred(p,'l’est',90);await intact(p,h);
});
test('trop ancien pour déduire le déplacement, position encore valable puis interruption',async({page:p})=>{
 const h=await drive(p,{clock:true});
 await p.clock.fastForward(2000);await fix(p,point(30,0));
 await p.clock.fastForward(2000);await fix(p,point(60,0));await centred(p,'l’est',90);
 await p.clock.fastForward(5001);await expect(marker(p)).toBeHidden();await expect(dot(p)).toBeVisible();
 await expect(stats(p)).toBeVisible();await p.clock.fastForward(12000);
 await expect(dot(p)).toHaveCount(0);await expect(marker(p)).toBeHidden();
 await fix(p,point(70,0));await expect(dot(p)).toBeVisible();await expect(marker(p)).toBeHidden();await intact(p,h);
});
test('pause puis reprise • ignorer le suivi précédent et repartir de trois observations',async({page:p})=>{
 const h=await drive(p);await move(p,25,2);await move(p,50,4);await centred(p,'l’est',90);
 await p.locator('#guidancePause').click();await expect(marker(p)).toBeHidden();
 await p.locator('#guidanceStart').click();await move(p,80,6,{watch:0});await move(p,80,6);
 await move(p,110,8);await expect(marker(p)).toBeHidden();await move(p,140,10);await centred(p,'l’est',90);
 await p.locator('#guidanceClose').click();await expect(marker(p)).toHaveAttribute('hidden','');await intact(p,h,2);
});
test('écart et mesure imprécise • GPS seul, interruption puis retour sans cap hérité',async({page:p})=>{
 const h=await drive(p);await move(p,25,2);await move(p,50,4);await centred(p,'l’est',90);
 await fix(p,point(70,-85),{seconds:6});await expect(marker(p)).toBeHidden();
 await expect(dot(p)).toHaveAttribute('data-mode','gps');
 await move(p,90,8,{accuracy:75});await expect(dot(p)).toHaveCount(0);
 await move(p,110,10);await expect(marker(p)).toBeHidden();await expect(dot(p)).toHaveAttribute('data-mode','route');
 await intact(p,h);
});
test('exploration libre, recentrage, schéma puis retour à la carte',async({page:p},info)=>{
 const h=await drive(p);await move(p,20,2);await move(p,45,4);await centred(p,'l’est',90);
 await p.locator('#guidanceMap .leaflet-control-zoom-in').click();
 await expect(p.locator('#guidanceFollow')).toBeVisible();await centred(p,'l’est',90);
 const manual=await p.evaluate(()=>navTest.camera());
 await move(p,70,6);await centred(p,'l’est',90);expect(await p.evaluate(()=>navTest.camera())).toEqual(manual);
 await p.locator('#guidanceFollow').click();await centred(p,'l’est',90);
 await p.locator('#guidanceSketch').click();await centred(p,'l’est',90);
 await p.locator('#guidanceRetryMap').click();await centred(p,'l’est',90);
 await shot(p,info,'recentrage');await intact(p,h);
});
test('croisement ambigu • aucun sens avant confirmation',async({page:p})=>{
 const h=await drive(p,{shape:crossing});await move(p,17,1);await move(p,34,2);await centred(p,'l’est',90);
 await move(p,65,10);await expect(marker(p)).toBeHidden();await expect(dot(p)).toHaveCount(0);
 await expect(p.locator('#guidanceStatus')).toContainText('Routes proches');await intact(p,h);
});
test('entrée en station • la flèche disparaît à l’étape et ne traverse pas l’arrêt',async({page:p},info)=>{
 const stop=[5.002,45.002];const h=await drive(p,{stop});
 await move(p,20,2);await move(p,40,4);await centred(p,'l’est',90);
 await move(p,140,9);await fix(p,stop,{seconds:18,speed:0});await fix(p,stop,{seconds:20,speed:0});
 await expect(p.locator('#guidanceContinue')).toBeVisible();await expect(marker(p)).toBeHidden();
 await shot(p,info,'station');await p.locator('#guidanceContinue').click();await fix(p,stop,{seconds:22});
 await expect(marker(p)).toBeHidden();await intact(p,h,2);
});
test('paysage, texte doublé et accessibilité du repère',async({page:p},info)=>{
 const h=await drive(p);await move(p,30,2);await move(p,60,4);await centred(p,'l’est',90);
 await p.setViewportSize({width:844,height:390});await centred(p,'l’est',90);
 await checkOverflow(p);await shot(p,info,'paysage');await p.setViewportSize({width:360,height:800});
 await enlargeText(p);await readingOverflow(p);await centred(p,'l’est',90);await shot(p,info,'lecture');
 await checkAccessibility(p,info,'sens');await intact(p,h);
});
test('repère de péage • laisser sa place puis retrouver la direction sans déplacer le point',async({page:p},info)=>{
 // Exercise an overlap at a known map coordinate independently of toll pricing.
 const h=await drive(p);await move(p,30,2);await move(p,60,4);await centred(p,'l’est',90);
 await p.evaluate(()=>{
  const host=document.getElementById('guidanceMap');
  const label=document.createElement('span');
  label.className='guidance-toll-landmark';
  label.textContent='D';
  label.style.cssText='position:absolute;left:50%;top:50%;margin-left:-9px;margin-top:-9px;width:18px;height:18px;z-index:410;text-align:center';
  host.append(label);
 });
 await move(p,90,6);await expect(marker(p)).toBeHidden();await expect(dot(p)).toBeVisible();
 await shot(p,info,'peage');await p.locator('#guidanceMap .guidance-toll-landmark').evaluate(el=>el.remove());
 await move(p,120,8);await centred(p,'l’est',90);await intact(p,h);
});
test('direction en diagonale • le repère suit le mouvement même en l’absence de réseau',async({page:p},info)=>{
 const h=await drive(p,{shape:[[0,0],[180,180],[340,180]]});await p.context().setOffline(true);
 await fix(p,point(20,20),{seconds:2});await fix(p,point(40,40),{seconds:4});
 await centred(p,'le nord-est',45);await shot(p,info,'diagonale');
 await p.context().setOffline(false);await centred(p,'le nord-est',45);await intact(p,h);
});
