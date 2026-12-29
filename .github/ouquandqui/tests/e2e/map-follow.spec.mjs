import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace,crossing} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const marker=p=>p.locator('#guidanceMotion');
const dot=p=>p.locator('#guidanceDialog .guidance-location');
const turn=p=>p.locator('#guidanceTurnPoint');
const stats=p=>p.locator('#guidanceTripStats');
const shot=async(p,i,name)=>i.attach('suivi-'+name,{body:await p.screenshot(),contentType:'image/png'});
const straight=[[0,0],[280,0],[280,230],[370,230]];
const move=(p,east,seconds,options={})=>fix(p,point(east,0),{seconds,...options});
async function drive(p,{ign=false,shape=straight,stop=null}={}){
 const route=trace(shape,ign?'ign':'osrm');
 const h=await fixture(p,{leaflet:true,ign,routeReply:stop?reply:url=>ign?{...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 if(stop)await p.evaluate(({via,station})=>navTest.station(via,station),{via:road([start,stop,end]),station:stop});
 await begin(p);await fix(p,start);
 await expect(marker(p)).toBeHidden();await expect(dot(p)).toBeVisible();
 return {...h,initial:h.calls.length};
}
async function intact(p,h,count=1){
 expect(await watches(p)).toBe(count);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>gpsTest.spoken)).toEqual([]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
const map=p=>p.locator('#guidanceMap');
const follow=p=>p.locator('#guidanceFollow');
const camera=p=>p.evaluate(()=>navTest.camera());
const zoom=p=>p.locator('#guidanceMap .leaflet-control-zoom-in').click();
async function pan(p,dx,dy=0){
 const r=await map(p).boundingBox(),x=r.x+r.width/2-dx/2,y=r.y+r.height/2-dy/2;
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:10});await p.mouse.up();
 await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
  navTest.stopPan();requestAnimationFrame(()=>resolve());
 })));
}
async function outside(p){
 const r=await map(p).boundingBox();await pan(p,r.width*.69);
 await expect(follow(p)).toHaveAttribute('data-view','outside');
 await expect(follow(p)).toHaveAttribute('aria-pressed','false');
 await expect(follow(p)).toContainText('Hors cadre');
 await expect(follow(p)).toHaveAccessibleName(/Recentrer/);
}
async function centered(p){
 await expect(follow(p)).toHaveAttribute('aria-pressed','true');
 await expect(follow(p)).toBeHidden();
 await expect.poll(async()=>{
  const a=await map(p).boundingBox(),b=await dot(p).boundingBox();
  return b?Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2):Infinity;
 }).toBeLessThan(3);
}
async function readable(p){
 const a=await map(p).boundingBox(),b=await follow(p).boundingBox();
 const credit=await p.locator('#guidanceMap .leaflet-control-attribution').boundingBox();
 expect(b.y).toBeGreaterThan(a.y);expect(b.height).toBeGreaterThanOrEqual(44);
 expect(b.x).toBeGreaterThan(a.x);expect(b.x+b.width).toBeLessThan(a.x+a.width);
 expect(b.y+b.height+4).toBeLessThanOrEqual(credit.y+.5);
 expect(await follow(p).evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))})).toBeTruthy();
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • hors cadre puis retour en un geste sur le dernier point',async({page:p},info)=>{
 const h=await drive(p,{ign});
 await zoom(p);await expect(follow(p)).toHaveAttribute('data-view','inside');
 await expect(follow(p)).toHaveText(/Recentrer/);await expect(p.locator('#guidanceFollowHint')).toBeHidden();
 await shot(p,info,ign?'ign-visible':'osrm-visible');
 await outside(p);const manual=await camera(p);
 await move(p,30,2);await move(p,60,4);await expect(marker(p)).toBeHidden();await expect(turn(p)).toBeHidden();
 await expect(stats(p)).toBeVisible();await readable(p);expect(await camera(p)).toEqual(manual);
 await shot(p,info,ign?'ign-hors':'osrm-hors');
 await follow(p).click();await centered(p);await expect(marker(p)).toBeVisible();
 expect((await camera(p))[2]).toBe(manual[2]);
 await move(p,85,6);await centered(p);await shot(p,info,ign?'ign-retour':'osrm-retour');
 await intact(p,h);
});
async function overview(p){
 await expect(follow(p)).toHaveAttribute('data-view','overview');
 await expect(follow(p)).toHaveAccessibleName('Vue d’ensemble du trajet');
 await expect(dot(p)).toHaveCount(0);await expect(marker(p)).toBeHidden();
}
async function fullLine(p){
 await expect.poll(()=>p.evaluate(()=>{
  const a=document.querySelector('#guidanceMap').getBoundingClientRect();
  const b=document.querySelector('#guidanceMap .leaflet-overlay-pane path').getBoundingClientRect();
  return b.width>0&&b.height>0&&b.top>=a.top&&b.left>=a.left&&b.bottom<=a.bottom&&b.right<=a.right;
 })).toBe(true);
}
test('perte du GPS • vue d’ensemble puis reprise GPS, sans réutiliser l’ancienne position',async({page:p},info)=>{
 const h=await drive(p);await zoom(p);await outside(p);
 const before=await camera(p);
 await p.evaluate(()=>gpsTest.callbacks[0].fail({code:2}));await overview(p);
 expect((await camera(p))[2]).toBe(before[2]);await readable(p);await shot(p,info,'ensemble');
 await follow(p).focus();await p.keyboard.press('Enter');await expect(map(p)).toBeFocused();
 await expect(follow(p)).toBeHidden();await fullLine(p);await expect(stats(p)).toBeHidden();
 await p.setViewportSize({width:844,height:390});await fullLine(p);await shot(p,info,'trace');
 await move(p,10,3);await centered(p);await expect(stats(p)).toBeVisible();await intact(p,h);
});
test('geste juste après expiration du point, avant le prochain contrôle périodique',async({page:p})=>{
 const h=await drive(p);await zoom(p);await outside(p);
 // One browser task, so the interval has no chance to clean up first.
 await follow(p).evaluate(el=>{
  const now=Date.now;
  try{Date.now=()=>now()+16000;el.click()}finally{Date.now=now}
 });
 await expect(dot(p)).toHaveCount(0);await fullLine(p);
 await expect(follow(p)).toBeHidden();await intact(p,h);
});
test('exploration préservée en schéma, bascule réseau et retour à la carte',async({page:p},info)=>{
 const h=await drive(p);await zoom(p);await outside(p);
 const previous=await camera(p);
 await p.locator('#guidanceSketch').click();await expect(follow(p)).toBeHidden();
 await p.context().setOffline(true);await move(p,20,2);await move(p,40,4);
 await expect(p.locator('#guidanceFallback')).toBeVisible();await expect(marker(p)).toBeVisible();
 await expect(p.locator('#guidanceRetryMap')).toBeDisabled();await p.context().setOffline(false);
 await p.locator('#guidanceRetryMap').click();await expect(follow(p)).toHaveAttribute('data-view','outside');
 const after=await camera(p);expect(after[2]).toBe(previous[2]);
 expect(after[0]).toBeCloseTo(previous[0],4);expect(after[1]).toBeCloseTo(previous[1],4);
 await shot(p,info,'reseau');await follow(p).click();await centered(p);
 await expect(marker(p)).toBeVisible();await intact(p,h);
});
test('pause puis reprise • vue d’ensemble sans réactiver le capteur',async({page:p},info)=>{
 const h=await drive(p);await zoom(p);
 await p.locator('#guidancePause').click();await overview(p);
 await follow(p).click();await fullLine(p);await expect(stats(p)).toBeHidden();await shot(p,info,'pause');
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);await intact(p,h);
 await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(2);
 await move(p,17,3);await centered(p);await intact(p,h,2);
});
test('étape station • vue d’ensemble disponible à l’arrêt, départ explicite',async({page:p},info)=>{
 const stop=[5.002,45.002],h=await drive(p,{stop});
 await move(p,100,8);await fix(p,stop,{seconds:18,speed:0});await fix(p,stop,{seconds:20,speed:0});
 await expect(p.locator('#guidanceContinue')).toBeVisible();await zoom(p);await overview(p);await follow(p).click();
 await fullLine(p);await expect(p.locator('#guidanceMap .guidance-waypoint[data-kind="station"]')).toBeVisible();
 await shot(p,info,'station');await intact(p,h);
 await p.locator('#guidanceContinue').click();await fix(p,stop,{seconds:22});await centered(p);await intact(p,h,2);
});
test('GPS seul pendant le recalcul • recentrer sans seconde annonce ni second calcul',async({page:p},info)=>{
 const h=await fixture(p,{leaflet:true});await begin(p);await p.locator('#guidanceVoice').check();await fix(p,start);
 let release;const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())})};
 const initial=h.calls.length;
 for(const seconds of [2,5,8])await fix(p,[5.0005,45.001],{seconds});
 await expect.poll(()=>h.calls.length).toBe(initial+1);await expect(dot(p)).toHaveAttribute('data-mode','gps');
 await outside(p);const spoken=await p.evaluate(()=>gpsTest.spoken.length);
 await fix(p,[5.0009,45.001],{seconds:11});await shot(p,info,'calcul');
 await follow(p).click();await centered(p);await expect(marker(p)).toBeHidden();await expect(stats(p)).toBeHidden();
 expect(await p.evaluate(()=>gpsTest.spoken.length)).toBe(spoken);release();
 await expect(dot(p)).toHaveAttribute('data-mode','route');await centered(p);await expect(stats(p)).toBeVisible();
 expect(h.calls).toHaveLength(initial+1);expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('orientation, texte doublé et accès au clavier',async({page:p},info)=>{
 const h=await drive(p);await zoom(p);await outside(p);
 await p.setViewportSize({width:844,height:390});await expect(follow(p)).toBeVisible();
 await checkOverflow(p);await readable(p);await shot(p,info,'paysage');
 await p.setViewportSize({width:360,height:800});await enlargeText(p);await readingOverflow(p);
 await expect(follow(p)).toHaveAttribute('data-view','outside');await readable(p);await shot(p,info,'lecture');
 await checkAccessibility(p,info,'suivi');await follow(p).focus();await p.keyboard.press('Space');await centered(p);await intact(p,h);
});
test('croisement incertain • aucune invitation à retrouver une position ambiguë',async({page:p})=>{
 const h=await drive(p,{shape:crossing});await zoom(p);await outside(p);await move(p,65,8);
 await expect(p.locator('#guidanceStatus')).toContainText('Routes proches');await overview(p);
 await move(p,82,9);await overview(p);await move(p,90,10);await expect(follow(p)).toHaveAttribute('data-view','outside');
 await follow(p).click();await centered(p);await intact(p,h);
});
test('le bouton ne masque pas le disque GPS lors de l’exploration',async({page:p},info)=>{
 const h=await drive(p);await zoom(p);await expect(follow(p)).toHaveAttribute('data-view','inside');
 const a=await map(p).boundingBox(),b=await follow(p).boundingBox();
 await pan(p,b.x+b.width/2-a.x-a.width/2,b.y+b.height/2-a.y-a.height/2);
 await expect(follow(p)).toHaveClass(/follow-left/);await readable(p);
 const x=await dot(p).boundingBox(),c=await follow(p).boundingBox();expect(x.x).toBeGreaterThan(c.x+c.width);
 await shot(p,info,'position');await follow(p).click();await centered(p);
 await p.setViewportSize({width:360,height:844});await enlargeText(p);await zoom(p);
 await map(p).scrollIntoViewIfNeeded();await expect(follow(p)).toBeVisible();
 const host=await map(p).boundingBox();
 await pan(p,10,host.height*.15);
 await expect(follow(p)).toHaveAttribute('data-view','inside');await readable(p);
 const large=await follow(p).boundingBox(),disc=await dot(p).boundingBox();
 expect(large.y+large.height).toBeLessThan(disc.y);
 await shot(p,info,'loupe');await follow(p).click();await centered(p);await intact(p,h);
});
test('le véhicule sort du cadre sans nouveau geste et les annonces continuent',async({page:p},info)=>{
 const h=await drive(p);await p.locator('#guidanceVoice').check();
 for(let n=0;n<3;n++)await zoom(p);
 await expect(follow(p)).toHaveAttribute('data-view','inside');const manual=await camera(p);
 for(const [x,seconds] of [[40,3],[85,6],[130,9],[175,12],[220,15]])await move(p,x,seconds);
 await expect(follow(p)).toHaveAttribute('data-view','outside');expect(await camera(p)).toEqual(manual);
 const count=await p.evaluate(()=>gpsTest.spoken.length);expect(count).toBeGreaterThan(0);
 await shot(p,info,'annonces');await follow(p).click();await centered(p);
 expect(await p.evaluate(()=>gpsTest.spoken.length)).toBe(count);expect(h.errors).toEqual([]);
 expect(h.calls).toHaveLength(h.initial);expect(await watches(p)).toBe(1);
});
