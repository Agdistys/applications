import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,start,end,road,offroute,watches} from '../helpers/navigation.mjs';
import {checkAccessibility} from '../helpers/inspection.mjs';
import {target44,reachable,enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const ui=(p,id)=>p.locator('#guidance'+id);
const option=(p,value)=>ui(p,'Theme').locator('input[value="'+value+'"]');
const pane=p=>ui(p,'Map').locator('.leaflet-tile-pane');
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
const photo=(p,info,n)=>p.screenshot().then(body=>info.attach('theme-'+n,{body,contentType:'image/png'}));
const snapshot=p=>p.evaluate(()=>({
 storage:JSON.stringify({...localStorage}),route:navTest.route(),watches:gpsTest.watches.length,
 stopped:gpsTest.cleared,voice:gpsTest.spoken,muted:gpsTest.cancelled,locks:gpsTest.wakes.length,
 released:gpsTest.released,step:document.querySelector('#guidanceInstruction').textContent,
 distance:document.querySelector('#guidanceDistance').textContent
}));
async function prepare(p,{theme='day',tiles=true,stop=false}={}){
 await p.addInitScript(theme=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify({
  version:4,vehicles:[{id:'car',name:'Voiture publique',type:'car',fuel:'E10',cons:7,liters:35}],
  activeVehicleId:'car',preferences:{defaultMode:'car',lastMode:null,theme},folders:[],addresses:[],stations:[]
 })),theme);
 const h=await fixture(p,{leaflet:tiles});
 h.tiles=0;
 // A frozen clock must not leave the test tiles at the start of their fade.
 if(tiles)await p.evaluate(()=>L.Map.mergeOptions({fadeAnimation:false}));
 if(tiles)await p.route('https://tile.openstreetmap.org/**',r=>{
  ++h.tiles;
  // Synthetic background. No external tile request.
  return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/><path stroke="#fff" stroke-width="8" d="M0 180L256 76M50 0L206 256"/></svg>'}).catch(()=>{});
 });
 if(stop){
  const at=[5.002,45.001];
  await p.evaluate(({r,at})=>navTest.station(r,at),{r:road([start,at,end]),at});
 }
 await p.evaluate(()=>{
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{speak(u);u.onstart();queueMicrotask(()=>u.onend())};
 });
 return h;
}
async function drive(p,options){
 const h=await prepare(p,options);
 await begin(p);await ui(p,'Voice').check();await fix(p,start);
 if(options?.tiles!==false)await expect(ui(p,'Map').locator('.leaflet-tile-loaded').first()).toBeVisible();
 await frame(p);
 return h;
}
async function show(p){
 await ui(p,'MoreButton').click();
 await expect(ui(p,'Theme')).toBeVisible();await frame(p);
}
async function choose(p,value){
 await option(p,value).check();await expect(option(p,value)).toBeChecked();
}
async function palette(p,value,{auto=false,sketch=false}={}){
 const night=value==='night';
 await expect(ui(p,'Dialog')).toHaveAttribute('data-map-theme',value);
 await expect(ui(p,'ThemeNow')).toHaveText((auto?'Auto · ':'')+(night?'Nuit':'Jour'));
 if(sketch){
  await expect(ui(p,'Fallback')).toHaveCSS('background-color',night?'rgb(7, 14, 25)':'rgb(52, 79, 104)');
 }else{
  await expect(pane(p)).toHaveCSS('filter',night?/invert\(1\)/:'none');
  await expect(ui(p,'Map').locator('.leaflet-overlay-pane')).toHaveCSS('filter','none');
  await expect(ui(p,'Map').locator('.leaflet-marker-pane')).toHaveCSS('filter','none');
 }
}

for(const theme of ['day','night']){
 test('carte • le guidage peut inverser le profil '+theme+' puis le retrouver sans toucher au trajet',async({page:p},info)=>{
  const h=await drive(p,{theme,stop:true});
  await expect(ui(p,'Theme')).toBeHidden();
  await show(p);
  const inverse=theme==='day'?'night':'day';
  await expect(option(p,'profile')).toBeChecked();
  await palette(p,theme);
  const before=await snapshot(p),calls=h.calls.length;
  expect(before.voice.length).toBeGreaterThan(0);expect(before.locks).toBe(1);
  await choose(p,inverse);await palette(p,inverse);
  await expect(p.locator('html')).toHaveAttribute('data-map-theme',theme);
  await expect(p.locator('#map .leaflet-tile-pane')).toHaveCSS('filter',theme==='night'?/invert/:'none');
  await expect(ui(p,'Map').locator('.guidance-waypoint[data-kind="station"]')).toHaveCount(1);
  await expect(ui(p,'Map').locator('.guidance-ahead').first()).toHaveCSS('stroke','rgb(7, 88, 217)');
  await expect(ui(p,'Map').locator('.guidance-route')).toHaveCSS('stroke-dasharray',/8px.*6px/);
  await expect(ui(p,'Map').locator('.leaflet-tile-loaded').first()).toHaveCSS('opacity','1');
  if(inverse==='night')await photo(p,info,'choix');
  await ui(p,'ScreenBack').click();await palette(p,inverse);
  await photo(p,info,inverse==='night'?'nuit':'jour');
  await show(p);await choose(p,'profile');await palette(p,theme);
  expect(await snapshot(p)).toEqual(before);expect(h.calls).toHaveLength(calls);expect(h.errors).toEqual([]);
 });
}
test('carte • le système ne pilote que le choix Profil automatique',async({page:p})=>{
 await p.emulateMedia({colorScheme:'light'});
 const h=await drive(p,{theme:'system'});await show(p);
 const before=await snapshot(p);
 await palette(p,'day',{auto:true});
 await p.emulateMedia({colorScheme:'dark'});await palette(p,'night',{auto:true});
 await choose(p,'night');await p.emulateMedia({colorScheme:'light'});
 await expect(p.locator('html')).toHaveAttribute('data-map-theme','day');
 await palette(p,'night');
 await choose(p,'profile');await palette(p,'day',{auto:true});
 await ui(p,'ScreenBack').click();
 await p.emulateMedia({colorScheme:'dark'});await palette(p,'night',{auto:true});
 expect(await snapshot(p)).toEqual(before);expect(h.errors).toEqual([]);
});
test('carte • préparer sans GPS, quitter et retrouver la préférence au guidage suivant',async({page:p})=>{
 const h=await prepare(p,{theme:'night'});
 await open(p,{settings:false});await show(p);
 const before=await snapshot(p);await choose(p,'day');
 expect(await snapshot(p)).toEqual(before);expect(h.calls).toHaveLength(1);
 await ui(p,'MoreButton').click();await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(1);
 await fix(p,start);await palette(p,'day');
 await show(p);await ui(p,'Stop').click();
 await expect(ui(p,'Dialog')).toBeHidden();await expect(p.locator('html')).toHaveAttribute('data-map-theme','night');
 await open(p,{settings:false});await show(p);
 await expect(option(p,'profile')).toBeChecked();await expect(ui(p,'ThemeNow')).toHaveText('Nuit');
 expect((await snapshot(p)).storage).toBe(before.storage);
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('carte • caméra déplacée, mêmes tuiles et aucune nouvelle requête de fond',async({page:p})=>{
 const h=await drive(p);
 const r=await ui(p,'Map').boundingBox(),x=r.x+r.width*.35,y=r.y+r.height*.5;
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+92,y+24,{steps:10});await p.mouse.up();
 await frame(p);await p.evaluate(()=>navTest.stopPan());await frame(p);
 await expect(ui(p,'Follow')).toHaveAttribute('aria-pressed','false');
 await show(p);
 await p.waitForFunction(()=>[...document.querySelectorAll('#guidanceMap img.leaflet-tile')].every(i=>i.complete));
 const camera=await p.evaluate(()=>navTest.camera()),n=h.tiles,calls=h.calls.length;
 const paneNode=await pane(p).elementHandle();
 for(const value of ['night','day','profile','night'])await choose(p,value);
 await frame(p);
 expect(await paneNode.evaluate(el=>el===document.querySelector('#guidanceMap .leaflet-tile-pane'))).toBe(true);
 expect(await p.evaluate(()=>navTest.camera())).toEqual(camera);
 expect(h.tiles).toBe(n);expect(h.calls).toHaveLength(calls);
 await ui(p,'ScreenBack').click();await expect(ui(p,'Follow')).toHaveAttribute('aria-pressed','false');
 await palette(p,'night');expect(h.errors).toEqual([]);
});
test('schéma • bascule hors ligne, même étape, tracé et position conservés',async({page:p},info)=>{
 const h=await drive(p,{tiles:false,stop:true});
 await p.context().setOffline(true);await show(p);
 const before=await snapshot(p),n=h.calls.length;
 await palette(p,'day',{sketch:true});
 const svg=await ui(p,'Fallback').locator('svg').elementHandle();
 await choose(p,'night');await palette(p,'night',{sketch:true});
 expect(await svg.evaluate(el=>el===document.querySelector('#guidanceFallback svg'))).toBe(true);
 await expect(ui(p,'Fallback').locator('.guidance-waypoint[data-kind="station"]')).toHaveCount(1);
 await expect(ui(p,'Fallback').locator('.guidance-ahead').first()).toHaveCSS('stroke','rgb(130, 186, 255)');
 await expect(ui(p,'Fallback').locator('.guidance-location')).toHaveCount(1);
 await ui(p,'ScreenBack').click();await photo(p,info,'schema');
 expect(await snapshot(p)).toEqual(before);expect(h.calls).toHaveLength(n);expect(h.errors).toEqual([]);
});
test('carte • pause et reprise volontaire gardent le mode temporaire',async({page:p})=>{
 const h=await drive(p);
 await ui(p,'Pause').click();await show(p);
 const before=await snapshot(p);
 await choose(p,'night');await ui(p,'ScreenBack').click();await palette(p,'night');
 expect(await snapshot(p)).toEqual(before);expect(before.stopped).toEqual([0]);
 await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(2);await fix(p,start,{seconds:2});
 await palette(p,'night');await show(p);await expect(option(p,'night')).toBeChecked();
 expect(h.errors).toEqual([]);
});
test('carte • un recalcul garde le mode choisi sans relancer le GPS',async({page:p})=>{
 const h=await drive(p);await show(p);await choose(p,'night');await ui(p,'ScreenBack').click();
 const n=h.calls.length;await offroute(p);await expect.poll(()=>h.calls.length).toBe(n+1);
 await expect(ui(p,'SourceChange')).toHaveText('Recalcul depuis la position');
 await palette(p,'night');expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('carte • perte du fond, schéma puis retour explicite en gardant la nuit',async({page:p})=>{
 const h=await prepare(p,{stop:true});let available=false;
 await p.route('https://tile.openstreetmap.org/**',r=>available?r.fallback():r.abort());
 await begin(p);await fix(p,start);
 await expect(ui(p,'MapNotice')).toHaveAttribute('data-state','missing');
 const n=h.calls.length;
 await show(p);await choose(p,'night');await ui(p,'ScreenBack').click();
 await ui(p,'Sketch').click();await palette(p,'night',{sketch:true});
 await expect(ui(p,'Fallback').locator('.guidance-waypoint')).toHaveCount(2);
 expect(h.tiles).toBe(0);
 available=true;await ui(p,'RetryMap').click();
 await expect(ui(p,'Map').locator('.leaflet-tile-loaded').first()).toBeVisible();
 await palette(p,'night');await expect(ui(p,'Map').locator('.guidance-waypoint')).toHaveCount(2);
 expect(h.calls).toHaveLength(n);expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('carte • choix au clavier, contrôle des contrastes et retour par Échap',async({page:p},info)=>{
 const h=await drive(p);await show(p);
 await option(p,'profile').focus();await p.keyboard.press('ArrowRight');await expect(option(p,'day')).toBeChecked();
 await p.keyboard.press('ArrowRight');await expect(option(p,'night')).toBeChecked();await palette(p,'night');
 await checkAccessibility(p,info,'carte-mode-nuit');
 await p.keyboard.press('Escape');await expect(ui(p,'More')).toBeHidden();await palette(p,'night');
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
for(const [width,height] of [[360,640],[844,390]]){
 test('carte • texte doublé et commandes accessibles '+width,async({page:p},info)=>{
  await p.setViewportSize({width,height});const h=await drive(p,{tiles:false});
  await enlargeText(p);await show(p);
  for(const name of ['profile','day','night']){
   const radio=option(p,name);
   await target44(radio);await reachable(radio);await choose(p,name);
  }
  await readingOverflow(p);await photo(p,info,width===360?'zoom':'paysage');
  await ui(p,'ScreenBack').click();await expect(ui(p,'Instruction')).toBeInViewport();
  expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
 });
}
