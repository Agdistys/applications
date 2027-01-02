import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,start,end,road,reply,offroute,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkAccessibility} from '../helpers/inspection.mjs';
import {target44,reachable,enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const ui=(p,id)=>p.locator('#guidance'+id);
const map=p=>ui(p,'Map');
const pin=p=>map(p).locator('.guidance-location');
const full=p=>ui(p,'Overview');
const back=p=>ui(p,'OverviewReturn');
const camera=p=>p.evaluate(()=>navTest.camera());
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
const photo=(p,info,n)=>p.screenshot().then(body=>info.attach('ensemble-'+n,{body,contentType:'image/png'}));
const step=(p,x,seconds)=>fix(p,point(x,0),{seconds});
const state=p=>p.evaluate(()=>({
 storage:JSON.stringify({...localStorage}),route:navTest.route(),watches:gpsTest.watches.length,
 stopped:gpsTest.cleared,voice:gpsTest.spoken,muted:gpsTest.cancelled,locks:gpsTest.wakes.length,
 released:gpsTest.released,step:document.querySelector('#guidanceInstruction').textContent,
 distance:document.querySelector('#guidanceDistance').textContent
}));
const shape=[[0,0],[280,0],[280,230],[1560,230],[1560,1650],[400,1650]];
async function drive(p,{ign=false,tiles=true,stop,leaflet=true}={}){
 const r=trace(shape,ign?'ign':'osrm');
 const h=await fixture(p,{ign,leaflet,routeReply:stop?reply:url=>ign?{...reply(url),...r,portions:r.legs}:{...reply(url),routes:[r]}});
 if(stop)await p.evaluate(({r,stop})=>navTest.station(r,stop),{r:road([start,stop,end]),stop});
 if(tiles)await p.route('https://tile.openstreetmap.org/**',r=>r.fulfill({
  contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/><path stroke="#fff" stroke-width="8" d="M0 180L256 76M50 0L206 256"/></svg>'
 }).catch(()=>{}));
 await p.evaluate(()=>{
  if(window.L)L.Map.mergeOptions({fadeAnimation:false});
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{speak(u);u.onstart();queueMicrotask(()=>u.onend())};
 });
 await begin(p);await ui(p,'Voice').check();await fix(p,start);
 await expect(p.locator('#guidanceDialog .guidance-location')).toBeVisible();
 await frame(p);
 return {...h,initial:h.calls.length};
}
async function overview(p){
 await ui(p,'MoreButton').click();
 await expect(full(p)).toHaveAccessibleName('Trajet entier');await target44(full(p));
 await full(p).click();await frame(p);
 await expect(ui(p,'More')).toBeHidden();await expect(ui(p,'Follow')).toBeHidden();
 await expect(back(p)).toBeFocused();await target44(back(p));
}
async function fitted(p){
 await expect(back(p)).toBeVisible();await expect(map(p)).toBeVisible();
 await expect.poll(()=>p.evaluate(()=>{
  const host=document.querySelector('#guidanceMap'),rect=sel=>host.querySelector(sel).getBoundingClientRect();
  const a=host.getBoundingClientRect(),b=rect('.leaflet-overlay-pane path'),credits=rect('.leaflet-control-attribution');
  const controls=rect('.leaflet-control-zoom'),bar=document.querySelector('#guidanceOverviewBar').getBoundingClientRect();
  const inside=b.width>0&&b.height>0&&b.top>=a.top&&b.left>controls.right&&b.bottom<credits.top&&b.right<a.right&&bar.top>=a.bottom-1;
  return inside?{inside}:{inside,map:a.toJSON(),path:b.toJSON(),zoom:controls.toJSON(),credits:credits.toJSON(),bar:bar.toJSON()};
 })).toEqual({inside:true});
}
async function centered(p){
 await expect(back(p)).toBeHidden();await expect(ui(p,'Follow')).toBeHidden();await expect(pin(p)).toBeVisible();
 await expect.poll(async()=>{
  const a=await map(p).boundingBox(),b=await pin(p).boundingBox();
  return b?Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2):Infinity;
 }).toBeLessThan(3);
}
async function intact(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 const s=await state(p);expect(s.storage).toBe(h.before.storage);expect(s.route).toBe(h.before.route);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le tracé entier reste cadré pendant que les indications avancent',async({page:p},info)=>{
 const h=await drive(p,{ign});await centered(p);
 const before=await state(p),zoom=(await camera(p))[2];
 expect(before.locks).toBe(1);expect(before.voice.length).toBeGreaterThan(0);
 await overview(p);await fitted(p);await expect(back(p)).toHaveText('Recentrer');
 const bounds=await camera(p);expect(bounds[2]).toBeLessThan(zoom);
 expect(await state(p)).toEqual(before);
 await step(p,60,4);await step(p,150,8);await fitted(p);
 expect(await camera(p)).toEqual(bounds);await expect(map(p)).toHaveAttribute('data-progress','active');
 await expect(ui(p,'Distance')).not.toHaveText(before.distance);
 await expect(pin(p)).toBeVisible();await expect(ui(p,'TripStats')).toBeVisible();
 if(!ign)await photo(p,info,'trajet');
 const then=await state(p);await back(p).click();await centered(p);
 expect((await camera(p))[2]).toBe(zoom);expect(await state(p)).toEqual(then);await intact(p,h);
});
test('ensemble • premier signal attendu et fermeture du guidage sans préférence persistante',async({page:p})=>{
 const h=await fixture(p,{leaflet:true});await open(p,{settings:false});await ui(p,'MoreButton').click();
 await expect(full(p)).toBeHidden();await ui(p,'MoreButton').click();await ui(p,'Start').click();
 await expect.poll(()=>watches(p)).toBe(1);
 await overview(p);await fitted(p);await expect(back(p)).toHaveText('Cadrage auto');await expect(pin(p)).toHaveCount(0);
 await fix(p,start);await fitted(p);await expect(back(p)).toHaveText('Recentrer');
 await ui(p,'Close').click();await expect(ui(p,'Dialog')).toBeHidden();
 await open(p,{settings:false});await ui(p,'MoreButton').click();await expect(full(p)).toBeHidden();await expect(back(p)).toBeHidden();
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('ensemble • perte du signal, retour automatique volontaire puis position fraîche',async({page:p})=>{
 const h=await drive(p);await overview(p);await p.evaluate(()=>gpsTest.callbacks[0].fail({code:2}));
 await expect(pin(p)).toHaveCount(0);await expect(ui(p,'Distance')).toBeEmpty();await fitted(p);
 await expect(back(p)).toHaveText('Cadrage auto');await back(p).click();
 await expect(pin(p)).toHaveCount(0);await expect(back(p)).toBeHidden();
 await step(p,20,3);await centered(p);await intact(p,h);
});
test('ensemble • une position qui expire au moment du retour ne peut pas recentrer',async({page:p})=>{
 const h=await drive(p);await overview(p);
 await back(p).evaluate(el=>{
  const now=Date.now;
  try{Date.now=()=>now()+16000;el.click()}finally{Date.now=now}
 });
 await expect(pin(p)).toHaveCount(0);await expect(back(p)).toBeHidden();
 await step(p,20,17);await centered(p);await intact(p,h);
});
test('ensemble • pause et reprise, aucune réactivation du GPS par le cadrage',async({page:p})=>{
 const h=await drive(p);await ui(p,'Pause').click();await overview(p);await fitted(p);
 await expect(back(p)).toHaveText('Cadrage auto');await expect(pin(p)).toHaveCount(0);
 const before=await state(p);await back(p).click();expect(await state(p)).toEqual(before);
 await expect(ui(p,'Start')).toBeVisible();await intact(p,h);
 await overview(p);await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(2);
 await step(p,12,2);await fitted(p);await back(p).click();await centered(p);
});
test('ensemble • arrivée à la station et départ volontaire vers la suite',async({page:p},info)=>{
 const stop=point(180,120),h=await drive(p,{stop});await overview(p);
 await expect(map(p).locator('.guidance-waypoint[data-kind="station"]')).toHaveCount(1);
 await step(p,150,6);await fix(p,stop,{seconds:10,speed:0});await fix(p,stop,{seconds:13,speed:0});
 await expect(map(p)).toHaveAttribute('data-progress','stop');await fitted(p);
 await expect(ui(p,'Continue')).toBeVisible();await expect(pin(p)).toHaveCount(0);
 await photo(p,info,'station');await intact(p,h);
 await ui(p,'Continue').click();await fix(p,stop,{seconds:15});
 await fitted(p);await expect(back(p)).toHaveText('Recentrer');await back(p).click();await centered(p);
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
});
test('ensemble • le recalcul recadre la nouvelle ligne puis recentre sur le point récent',async({page:p})=>{
 const h=await drive(p,{stop:[5.002,45.001]});await overview(p);
 const previous=await camera(p);await offroute(p);
 await expect(ui(p,'SourceChange')).toHaveText('Recalcul depuis la position');
 await fitted(p);expect(await camera(p)).not.toEqual(previous);
 await expect(map(p).locator('.guidance-waypoint[data-kind="station"]')).toHaveCount(1);
 await back(p).click();await centered(p);
 expect(h.calls).toHaveLength(h.initial+1);expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('ensemble • le zoom manuel cède la place à Recentrer et revient au zoom choisi',async({page:p})=>{
 const h=await drive(p);const zoom=map(p).locator('.leaflet-control-zoom-in');
 await zoom.click();await frame(p);const wanted=await camera(p);
 await overview(p);await back(p).click();await centered(p);expect((await camera(p))[2]).toBe(wanted[2]);
 await overview(p);await zoom.click();await frame(p);await expect(back(p)).toBeHidden();
 await expect(ui(p,'Follow')).toBeVisible();await ui(p,'Follow').click();await centered(p);
 await intact(p,h);
});
test('ensemble • schéma de secours, puis retour au tracé entier avec le mode nuit',async({page:p},info)=>{
 const h=await drive(p,{tiles:false});await ui(p,'MoreButton').click();
 await p.locator('#guidanceTheme input[value="night"]').check();await full(p).click();await fitted(p);
 await ui(p,'Sketch').click();await expect(ui(p,'Fallback')).toBeVisible();await expect(back(p)).toBeHidden();
 await ui(p,'MoreButton').click();await expect(full(p)).toBeHidden();await ui(p,'ScreenBack').click();
 await step(p,40,4);await ui(p,'RetryMap').click();await fitted(p);
 await expect(ui(p,'Dialog')).toHaveAttribute('data-map-theme','night');await photo(p,info,'nuit');
 await back(p).click();await centered(p);await intact(p,h);
});
test('ensemble • le schéma seul ne promet pas de recentrage ni de carte routière',async({page:p})=>{
 const h=await drive(p,{leaflet:false});await ui(p,'MoreButton').click();
 await expect(full(p)).toBeHidden();await expect(back(p)).toBeHidden();
 await expect(ui(p,'Fallback').locator('.guidance-route')).toHaveCount(1);
 await ui(p,'ScreenBack').click();await intact(p,h);
});
test('ensemble • Échap ferme les détails puis rétablit le suivi au clavier',async({page:p},info)=>{
 const h=await drive(p);await ui(p,'MoreButton').click();await full(p).press('Enter');
 await expect(back(p)).toBeFocused();await ui(p,'MoreButton').click();await expect(full(p)).toBeHidden();
 await p.keyboard.press('Escape');await fitted(p);
 await checkAccessibility(p,info,'vue-ensemble');
 await p.keyboard.press('Escape');await centered(p);await expect(map(p)).toBeFocused();
 await expect(ui(p,'Dialog')).toBeVisible();await intact(p,h);
});
for(const zoom of [false,true])test('ensemble • rotation et crédits lisibles à '+(zoom?200:100)+' %',async({page:p},info)=>{
 await p.setViewportSize({width:360,height:800});
 const h=await drive(p);if(zoom)await enlargeText(p);
 await overview(p);
 for(const [width,height] of [[360,800],[844,390],[390,844]]){
  await p.setViewportSize({width,height});await frame(p);await fitted(p);await readingOverflow(p);
  await reachable(back(p));await target44(back(p));
  if(width===844)await photo(p,info,zoom?'agrandi':'paysage');
 }
 await back(p).click();await centered(p);await intact(p,h);
});
test('ensemble • GPS hors cadre pendant le recalcul, retour explicite sur le GPS seul',async({page:p})=>{
 const h=await drive(p,{stop:[5.002,45.001]});await overview(p);
 let release;const delay=new Promise(r=>release=r);
 h.control.reply=async req=>{await delay;await req.fulfill({json:reply(req.request().url())})};
 try{
  await offroute(p);await expect(ui(p,'Instruction')).toHaveText('Recalcul en cours…');
  await expect(ui(p,'OverviewLabel')).toHaveText('GPS hors cadre');await fitted(p);
  await expect(ui(p,'TripStats')).toBeHidden();
  await back(p).click();await centered(p);
  await expect(pin(p)).toHaveAttribute('data-mode','gps');await expect(ui(p,'Distance')).toBeEmpty();
 }finally{release()}
 await expect(ui(p,'SourceChange')).toHaveText('Recalcul depuis la position');
 await centered(p);expect(h.calls).toHaveLength(h.initial+1);expect(await watches(p)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('ensemble • masquer puis rouvrir le guidage garde la pause et retire la position',async({page:p})=>{
 const h=await drive(p);await overview(p);
 for(const hidden of [true,false])await p.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await fitted(p);await expect(pin(p)).toHaveCount(0);await expect(back(p)).toHaveText('Cadrage auto');
 await expect(ui(p,'Start')).toBeVisible();await back(p).click();
 await expect(ui(p,'Start')).toBeVisible();await expect(pin(p)).toHaveCount(0);
 expect((await state(p)).stopped).toEqual([0]);await intact(p,h);
});
test('ensemble • la perte du réseau conserve le tracé et le centrage reste disponible',async({page:p})=>{
 const h=await drive(p);await p.context().setOffline(true);await overview(p);
 await step(p,80,5);await fitted(p);
 await back(p).click();await centered(p);await intact(p,h);
});
