import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,offroute,reply,watches,road,start,end} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const ui=(p,id)=>p.locator('#guidance'+id);
const back=p=>ui(p,'ScreenBack');
const more=p=>ui(p,'MoreButton');
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
const photo=(p,t,n)=>p.screenshot().then(body=>t.attach('retour-'+n,{body,contentType:'image/png'}));
const input=async p=>p.evaluate(()=>({
 storage:JSON.stringify({...localStorage}),route:navTest.route(),watches:gpsTest.watches.length,
 stopped:gpsTest.cleared,voice:gpsTest.spoken,muted:gpsTest.cancelled,locks:gpsTest.wakes.length,
 released:gpsTest.released,stamp:document.getElementById('guidanceSourceStamp').textContent
}));
async function drive(p,{ign=false,long=false,station=false,tiles=false}={}){
 const offsets=Array.from({length:48},(_,i)=>[Math.floor((i+1)/2)*100,Math.floor(i/2)*50]);
 const r=long?trace(offsets,ign?'ign':'osrm'):null;
 const h=await fixture(p,{ign,leaflet:tiles,hooks:'window.changeItinerary=()=>{trip.base.geometry.coordinates[1][0]+=.001};',
  routeReply:r?url=>ign?{...reply(url),...r,portions:r.legs}:{...reply(url),routes:[r]}:reply});
 h.tiles=0;
 if(tiles)await p.route('https://tile.openstreetmap.org/**',req=>{
  ++h.tiles;
  return req.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/></svg>'}).catch(()=>{});
 });
 if(station){
  const at=point(100,50);
  await p.evaluate(({r,at})=>navTest.station(r,at),{r:road([start,at,end]),at});
 }
 // The generic spy records speech but never reports its start. A live
 // watchdog would then cancel it during the independent keyboard checks.
 await p.evaluate(()=>{
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{speak(u);u.onstart();queueMicrotask(()=>u.onend())};
 });
 await begin(p);await ui(p,'Voice').check();await fix(p,start);
 if(tiles)await expect.poll(()=>h.tiles).toBeGreaterThan(0);
 await frame(p);return h;
}
async function details(p,id){
 await more(p).click();await ui(p,id+' > summary').click();await frame(p);
 await expect(more(p)).toHaveAttribute('aria-expanded','true');
 await expect(back(p)).toBeVisible();
}
async function visible(p){
 await target44(back(p));await reachable(back(p),{scroll:false,focus:false});
 const boxes=await p.evaluate(()=>{
  const rect=id=>document.getElementById(id).getBoundingClientRect();
  return {content:rect('guidanceViewport').bottom,action:rect('guidanceScreenBack').top};
 });
 expect(boxes.content).toBeLessThanOrEqual(boxes.action);
}
async function returned(p,h,how='button'){
 const n=h.calls.length,before=await input(p);
 if(how==='esc')await p.keyboard.press('Escape');
 else if(how==='more')await more(p).click();
 else if(how==='keyboard'){await back(p).focus();await p.keyboard.press('Enter')}
 else await back(p).click();
 await expect(back(p)).toBeHidden();await expect(ui(p,'Dialog')).toBeVisible();
 await expect(ui(p,'More')).toBeHidden();await expect(more(p)).toHaveAttribute('aria-expanded','false');
 await expect(ui(p,'Dialog details[open]')).toHaveCount(0);await frame(p);
 expect(await ui(p,'Dialog').evaluate(e=>e.scrollTop)).toBe(0);
 await expect(ui(p,'Instruction')).toBeInViewport();
 const focus=await p.evaluate(()=>document.activeElement.id);
 expect(['guidanceMoreButton','guidanceInstruction']).toContain(focus);
 await expect(p.locator('#'+focus)).toBeInViewport();
 expect(await input(p)).toEqual(before);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(n);
}
for(const ign of [false,true]){
 test((ign?'IGN':'OSRM')+' • quitter une liste longue au milieu ou à la fin, sans perdre le prochain virage',async({page:p},t)=>{
  const h=await drive(p,{long:true,ign,tiles:ign});
  await details(p,'Info');
  const list=ui(p,'Steps li');expect(await list.count()).toBeGreaterThan(40);
  await list.nth(23).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await visible(p);
  if(!ign)await photo(p,t,'liste');
  await fix(p,point(80,0),{seconds:8});await fix(p,point(100,25),{seconds:12});
  await expect(ui(p,'Steps li[aria-current=step]')).toContainText('Repère 2');
  await list.last().evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  await visible(p);await checkAccessibility(p,t,ign?'fin-ign':'fin-osrm');
  await returned(p,h);await expect(ui(p,'Instruction')).toContainText('Repère 2');
  await expect(ui(p,ign?'Map':'Fallback')).toBeInViewport();expect(await watches(p)).toBe(1);
  if(ign)await photo(p,t,'guidage');
  await more(p).click();await expect(ui(p,'Info')).toHaveJSProperty('open',false);
  await returned(p,h,'more');
 });
}
for(const id of ['Settings','Source','Info']){
 test('retour clavier • '+id+' • texte agrandi et écran horizontal',async({page:p},t)=>{
  const h=await drive(p);await enlargeText(p);await details(p,id);
  await ui(p,'Viewport').evaluate(e=>e.scrollTop=e.scrollHeight);
  await visible(p);await readingOverflow(p);await checkOverflow(p,t,'lecture-'+id);
  if(id==='Source')await photo(p,t,'lecture');
  await p.setViewportSize({width:740,height:360});await frame(p);
  await ui(p,'Viewport').evaluate(e=>e.scrollTop=e.scrollHeight);
  await visible(p);await readingOverflow(p);await checkAccessibility(p,t,'paysage-'+id);
  if(id==='Settings')await photo(p,t,'paysage');
  await returned(p,h,'keyboard');
 });
}
test('Échap quitte la fiche puis les outils avant de fermer le guidage',async({page:p})=>{
 const h=await drive(p);await details(p,'Info');
 await ui(p,'RoadInfo').click();await expect(p.locator('#roadInfoDialog')).toBeVisible();
 await p.keyboard.press('Escape');await expect(ui(p,'RoadInfo')).toBeFocused();
 await expect(back(p)).toBeVisible();await returned(p,h,'esc');
 await p.keyboard.press('Escape');await expect(ui(p,'Dialog')).toBeHidden();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);await expect(ui(p,'Open')).toBeFocused();
});
test('retour sur une carte en pause, sans activer le GPS ou la voix',async({page:p},t)=>{
 const h=await drive(p);await ui(p,'Pause').click();await details(p,'Source');
 await expect(ui(p,'SourceState')).toHaveText('Guidage en pause');
 await expect(ui(p,'SourceState')).toBeInViewport({ratio:1});
 await expect(ui(p,'Source > summary')).toBeInViewport({ratio:1});
 await visible(p);await photo(p,t,'pause');await returned(p,h);
 await expect(ui(p,'Start')).toBeVisible();await expect(ui(p,'Pause')).toBeHidden();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);
});
test('la perte du signal reste visible malgré la fermeture des options',async({page:p})=>{
 const h=await drive(p);await details(p,'Info');await fix(p,start,{seconds:2,accuracy:105});
 await expect(ui(p,'Steps')).toBeHidden();await expect(ui(p,'Distance')).toBeEmpty();
 await returned(p,h,'esc');await expect(ui(p,'Distance')).toBeEmpty();
 await expect(ui(p,'TripStats')).toBeHidden();
});
test('retour après recalcul • ne pas réactiver les indications de la préparation',async({page:p})=>{
 const h=await drive(p);await details(p,'Source');await offroute(p);
 await expect(ui(p,'SourceChange')).toHaveText('Recalcul depuis la position');
 const cue=await ui(p,'Instruction').textContent();
 await returned(p,h);await expect(ui(p,'Instruction')).toHaveText(cue);
 await expect(ui(p,'SourceStamp')).toContainText('12:00:07');
});
test('recalcul en attente • retour immédiat et adoption de la seule réponse attendue',async({page:p})=>{
 const h=await drive(p);await details(p,'Info');
 let release;const delay=new Promise(r=>release=r);
 const count=h.calls.length;
 h.control.reply=async req=>{await delay;await req.fulfill({json:reply(req.request().url())})};
 await offroute(p);await expect(ui(p,'Instruction')).toHaveText('Recalcul en cours…');
 await expect.poll(()=>h.calls.length).toBe(count+1);
 try{await returned(p,h)}finally{release()}
 await expect(ui(p,'SourceChange')).toHaveText('Recalcul depuis la position');
 expect(h.calls).toHaveLength(count+1);expect(await watches(p)).toBe(1);
});
test('retour à la station • attendre le choix de repartir avant de changer d’étape',async({page:p})=>{
 const h=await drive(p,{station:true}),at=point(100,50);await details(p,'Info');
 await fix(p,point(100,20),{seconds:10});await fix(p,at,{speed:0,seconds:13});await fix(p,at,{speed:0,seconds:16});
 await expect(ui(p,'StepsTitle')).toHaveText('Après l’arrêt');
 await returned(p,h);await expect(ui(p,'Continue')).toBeVisible();
 expect(await watches(p)).toBe(1);await ui(p,'Continue').click();await fix(p,at,{seconds:18});
 await details(p,'Info');await expect(ui(p,'Steps [data-role=station]')).toHaveCount(0);
 await returned(p,h,'esc');await expect(ui(p,'TargetTitle')).toContainText('Destination');
});
test('un trajet modifié invalide aussi le bouton de retour au guidage',async({page:p})=>{
 await drive(p);await details(p,'Source');await p.evaluate(()=>changeItinerary());await fix(p,start,{seconds:3});
 await expect(back(p)).toBeHidden();await expect(ui(p,'Return')).toBeFocused();
 await ui(p,'Return').click();await expect(ui(p,'Dialog')).toBeHidden();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);
});
test('la commande Terminer reste explicite, y compris au milieu du parcours',async({page:p})=>{
 await drive(p);await details(p,'Info');await ui(p,'Stop').click();
 await expect(ui(p,'Dialog')).toBeHidden();await expect(back(p)).toBeHidden();
 await open(p,{settings:false});await more(p).click();await expect(back(p)).toBeHidden();
 await expect(ui(p,'Start')).toBeVisible();expect(await watches(p)).toBe(1);
});
test('le fond de carte déjà chargé reste disponible, sans nouvelle demande au retour',async({page:p})=>{
 const h=await drive(p,{tiles:true});
 await details(p,'Source');await frame(p);
 const before=h.tiles;await returned(p,h);
 await expect(ui(p,'Map')).toBeInViewport();expect(h.tiles).toBe(before);
 await expect(ui(p,'Follow')).toBeHidden();
});
test('passage en arrière-plan depuis la liste • le retour attend une reprise volontaire',async({page:p})=>{
 const h=await drive(p);await details(p,'Info');
 const visible=hidden=>p.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 const n=h.calls.length;await visible(true);await visible(false);
 await expect(ui(p,'More')).toBeHidden();await expect(back(p)).toBeHidden();
 await expect(ui(p,'Start')).toBeVisible();await expect(ui(p,'Instruction')).toBeInViewport();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);expect(await watches(p)).toBe(1);
 expect(h.calls).toHaveLength(n);await details(p,'Settings');await returned(p,h);
 await expect(ui(p,'Start')).toBeVisible();expect(await watches(p)).toBe(1);
});
test('la consultation du détail respecte une exploration manuelle de la carte',async({page:p})=>{
 const h=await drive(p,{tiles:true});
 const r=await ui(p,'Map').boundingBox(),x=r.x+r.width*.35,y=r.y+r.height*.5;
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+92,y+24,{steps:10});await p.mouse.up();
 await frame(p);await p.evaluate(()=>navTest.stopPan());await frame(p);
 await expect(ui(p,'Follow')).toHaveAttribute('aria-pressed','false');
 const zoom=await p.evaluate(()=>navTest.camera()[2]);
 await details(p,'Info');await returned(p,h);
 await expect(ui(p,'Follow')).toHaveAttribute('aria-pressed','false');
 expect(await p.evaluate(()=>navTest.camera()[2])).toBe(zoom);
 await ui(p,'Follow').click();await expect(ui(p,'Follow')).toBeHidden();
 expect(await watches(p)).toBe(1);
});
