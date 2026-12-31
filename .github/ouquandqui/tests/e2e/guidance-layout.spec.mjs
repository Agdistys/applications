import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,key)=>p.locator('#guidance'+key);
const details=p=>ui(p,'Sign').locator('summary');
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('ecran-'+n,{body,contentType:'image/png'}));
const tile='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/><path stroke="#fff" stroke-width="8" d="M0 180L256 76M50 0L206 256"/></svg>';
const serve=r=>r.fulfill({contentType:'image/svg+xml',body:tile}).catch(()=>{});
const tileUrl='https://tile.openstreetmap.org/**';
async function drive(p,{tiles=false,leaflet=true,stop,ign=false,long=false,holdVoice=false}={}){
 const route=trace([[0,0],[100,0],[100,70],[270,70]],ign?'ign':'osrm');
 const [prior,step,next]=route.legs[0].steps;
 if(ign||stop)return startDrive(p,{leaflet,tiles,route,stop,ign,holdVoice});
 Object.assign(next.maneuver||next.instruction,{modifier:'right',bearing_before:0,bearing_after:90});
 for(const s of [prior,step])Object.assign(s,{mode:'driving',driving_side:'right',intersections:[{location:s.geometry.coordinates[0]}]});
 Object.assign(step,{name:'Rue des Lilas',ref:'D 8',destinations:long?'Saint-Martin-de-la-Porte, '.repeat(14)+'Chambéry':'Hoche, Gares, Grenette-Téléphérique, Victor Hugo, Caserne de Bonne'});
 Object.assign(step.maneuver||step.instruction,{bearing_before:90,bearing_after:0});
 Object.assign(step.intersections[0],{in:3,out:0,bearings:[0,90,180,270],entry:[true,true,true,false],
  lanes:[{valid:true,indications:['left']},{valid:false,indications:['straight','right']}]});
 return startDrive(p,{leaflet,tiles,route,stop,ign,holdVoice});
}
async function startDrive(p,{leaflet,tiles,route,stop,ign,holdVoice}){
 const h=await fixture(p,{leaflet,ign,routeReply:stop?reply:url=>ign?
  {...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 if(stop)await p.evaluate(({r,stop})=>navTest.station(r,stop),{r:road([start,stop,end]),stop});
 if(tiles)await p.route(tileUrl,serve);
 await p.evaluate(holdVoice=>{
  if(window.L)L.Map.mergeOptions({fadeAnimation:false});
  const speak=speechSynthesis.speak;
  // A silent stub would trigger the real missing-start alert on a busy runner.
  speechSynthesis.speak=u=>{
   speak(u);u.onstart();
   if(holdVoice)gpsTest.utterance=u;
   else queueMicrotask(()=>u.onend());
  };
 },holdVoice);
 await begin(p);await ui(p,'Voice').check();await fix(p,start);
 if(leaflet&&tiles)await expect(ui(p,'Map').locator('.leaflet-tile-loaded').first()).toBeVisible();
 else if(leaflet)await expect(ui(p,'MapNotice')).toBeVisible();
 else await expect(ui(p,'Fallback').locator('svg')).toBeVisible();
 await frame(p);
 return {...h,initial:h.calls.length};
}
async function intact(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function rects(p){
 await frame(p);
 return p.evaluate(()=>{
  const box=el=>{const b=el.getBoundingClientRect();return [b.x,b.y,b.right,b.bottom,b.width,b.height].map(Math.round)};
  const dlg=document.querySelector('#guidanceDialog');
  const metrics={view:[innerWidth,innerHeight],scroll:[dlg.scrollTop,dlg.scrollHeight,dlg.clientHeight]};
  for(const name of ['Instruction','Close','Lanes','Map','Fallback','MapNotice','TimeBand','Pause','MoreButton','ScreenBack','OverviewBar','Continue','Start','Gap','FuelOpen','Follow','AudioAlert','AudioHelp']){
   const b=box(document.querySelector('#guidance'+name));if(b[4])metrics[name]=b;
  }
  return metrics;
 });
}
async function read(p,{min=170}={}){
 const r=await rects(p),[w,h]=r.view,map=r.Map||r.Fallback;
 expect(map[5],JSON.stringify(r)).toBeGreaterThanOrEqual(min);
 expect(map[3]).toBeLessThanOrEqual((r.OverviewBar||r.MapNotice||r.TimeBand)[1]+1);
 if(r.MapNotice)expect(r.MapNotice[3]).toBeLessThanOrEqual(r.TimeBand[1]+1);
 for(const key of ['Close','Instruction','TimeBand','Pause','MoreButton','FuelOpen']){
  const [x,y,right,bottom]=r[key];expect(Math.min(x,y,w-right,h-bottom),key+' '+JSON.stringify(r)).toBeGreaterThanOrEqual(-1);
 }
 await checkOverflow(p);return r;
}
async function show(p){
 await details(p).click();await expect(ui(p,'Sign').locator('.sign-direction')).toBeVisible();
 await expect(ui(p,'Lanes')).toBeVisible();await expect(ui(p,'Then')).toBeVisible();await frame(p);
}
test('écran 360 × 800, deux virages et détail ouvert, heure et commandes dans la vue',async({page:p},t)=>{
 await p.setViewportSize({width:360,height:800});
 const h=await drive(p);
 await show(p);await shot(p,t,'detail');await read(p);
 await intact(p,h);
});
test('rotation 800 × 360, le texte long ne chasse pas les horaires sous la carte',async({page:p},t)=>{
 await p.setViewportSize({width:800,height:360});
 const h=await drive(p);
 await show(p);await shot(p,t,'paysage');await read(p,{min:150});
 await intact(p,h);
});

const view=async(p,width,height)=>{await p.setViewportSize({width,height});await frame(p)};
const spoken=p=>p.evaluate(()=>gpsTest.spoken.map(x=>x.text));
const openSign=p=>expect(ui(p,'Sign').locator('details')).toHaveAttribute('open','');
async function centered(p){
 const map=ui(p,'Map'),pin=map.locator('.guidance-location');
 await expect(pin).toBeVisible();
 await expect.poll(async()=>{
  const a=await map.boundingBox(),b=await pin.boundingBox();
  return b?Math.hypot(a.x+a.width/2-b.x-b.width/2,a.y+a.height/2-b.y-b.height/2):Infinity;
 }).toBeLessThan(3);
}
async function button(p,key){
 const el=ui(p,key);await target44(el);await reachable(el);
}
async function sketch(p){
 const host=ui(p,'Fallback');
 await expect(host.locator('.guidance-route')).toHaveCount(1);
 await expect.poll(()=>host.evaluate(el=>{
  const a=el.getBoundingClientRect(),b=el.querySelector('svg').getBoundingClientRect();
  return b.width>0&&b.height>0&&b.top>=a.top-1&&b.bottom<=a.bottom+1&&b.right<=a.right+1&&b.left>=a.left-1;
 })).toBe(true);
}
test('carte chargée, la fermeture restitue la hauteur au tracé sans nouvelle annonce',async({page:p})=>{
 await view(p,390,844);const h=await drive(p,{tiles:true}),voice=await spoken(p);
 const before=await read(p);await show(p);const after=await read(p);await centered(p);
 await expect(ui(p,'AudioAlert')).toBeHidden();
 expect(after.Map[5]).toBeLessThan(before.Map[5]);await details(p).click();
 expect((await read(p)).Map[5]).toBe(before.Map[5]);await centered(p);
 expect(await spoken(p)).toEqual(voice);await intact(p,h);
});
test('au format d’origine, la fenêtre reste lisible et le suivi centré',async({page:p},t)=>{
 const h=await drive(p,{tiles:true});await show(p);await centered(p);await readingOverflow(p);
 await shot(p,t,'fenetre');await button(p,'Pause');await button(p,'MoreButton');await button(p,'Close');
 await intact(p,h);
});
test('rotation aller-retour, même panneau, même prochain virage et position centrée',async({page:p})=>{
 const h=await drive(p,{tiles:true});await show(p);const voice=await spoken(p);
 for(const wh of [[390,844],[844,390],[360,800]]){
  await view(p,...wh);await openSign(p);await centered(p);await read(p);
  await expect(ui(p,'Then')).toContainText('70 m');
 }
 expect(await spoken(p)).toEqual(voice);await intact(p,h);
});
test('le passage au schéma et le retour de la carte respectent la place des boutons',async({page:p},t)=>{
 await view(p,360,800);const h=await drive(p);await show(p);const voice=await spoken(p);
 await ui(p,'Sketch').click();await sketch(p);await read(p);await shot(p,t,'schema');
 await p.route(tileUrl,serve);await ui(p,'RetryMap').click();
 await expect(ui(p,'MapNotice')).toBeHidden();await centered(p);await read(p);await openSign(p);
 expect(await spoken(p)).toEqual(voice);await intact(p,h);
});
test('sans moteur de carte, le schéma suit la taille disponible dans les deux sens',async({page:p})=>{
 const h=await drive(p,{leaflet:false});await show(p);
 for(const wh of [[360,800],[844,390],[390,844]]){
  await view(p,...wh);await sketch(p);await read(p,{min:150});await openSign(p);
 }
 await intact(p,h);
});
test('un zoom volontaire survit au changement de place, puis Recentrer fonctionne',async({page:p})=>{
 await view(p,360,800);const h=await drive(p,{tiles:true});
 await ui(p,'Map').locator('.leaflet-control-zoom-in').click();
 await expect(ui(p,'Follow')).toBeVisible();const zoom=await p.evaluate(()=>navTest.camera()[2]);
 await show(p);await view(p,844,390);await button(p,'Follow');
 expect(await p.evaluate(()=>navTest.camera()[2])).toBe(zoom);await ui(p,'Follow').click();await centered(p);await intact(p,h);
});
test('trajet entier, les crédits et le retour restent en dehors du tracé',async({page:p},t)=>{
 const h=await drive(p);await show(p);await ui(p,'MoreButton').click();await ui(p,'Overview').click();
 for(const wh of [[390,844],[844,390]]){
  await view(p,...wh);await openSign(p);await button(p,'OverviewReturn');
  const r=await rects(p);expect(r.Map[3]).toBeLessThanOrEqual(r.OverviewBar[1]);
  expect(r.OverviewBar[3]).toBeLessThanOrEqual(r.MapNotice[1]+1);await readingOverflow(p);
 }
 await shot(p,t,'ensemble');await ui(p,'OverviewReturn').click();await centered(p);await intact(p,h);
});
test('Plus, le retour reste accessible pendant la lecture et retrouve le détail ouvert',async({page:p})=>{
 await view(p,360,800);const h=await drive(p);await show(p);await ui(p,'MoreButton').click();
 await ui(p,'Info').locator('summary').click();
 for(const wh of [[360,800],[800,360],[390,844]]){
  await view(p,...wh);await ui(p,'Viewport').evaluate(el=>el.scrollTop=el.scrollHeight);
  await reachable(ui(p,'ScreenBack'),{scroll:false,focus:false});await readingOverflow(p);
 }
 await ui(p,'ScreenBack').click();await openSign(p);await read(p);await centered(p);await intact(p,h);
});
test('pause et reprise depuis les commandes, une seule nouvelle écoute GPS',async({page:p})=>{
 await view(p,360,800);const h=await drive(p);await show(p);await button(p,'Pause');await ui(p,'Pause').click();
 await button(p,'Start');await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(2);
 await fix(p,point(40,0),{seconds:4});await centered(p);await expect(ui(p,'Pause')).toBeVisible();expect(h.errors).toEqual([]);
});
test('signal imprécis puis retrouvé, les directions disparaissent puis la carte se recale',async({page:p})=>{
 await view(p,390,844);const h=await drive(p);await show(p);
 await fix(p,point(55,0),{seconds:6,accuracy:90});await expect(ui(p,'Sign')).toBeHidden();
 await expect(ui(p,'Lanes')).toBeHidden();await readingOverflow(p);await button(p,'Pause');
 await fix(p,point(70,0),{seconds:8});await expect(ui(p,'Lanes')).toBeVisible();await centered(p);await read(p);await intact(p,h);
});
test('après le virage, la carte reprend la place du panneau disparu',async({page:p})=>{
 await view(p,360,800);const h=await drive(p);await show(p);const before=await read(p);
 await fix(p,point(100,5),{seconds:10});await fix(p,point(100,14),{seconds:12});
 await expect(ui(p,'Sign')).toBeHidden();await expect(ui(p,'Then')).toBeHidden();
 expect((await read(p)).Map[5]).toBeGreaterThan(before.Map[5]);await centered(p);await intact(p,h);
});
test('arrêt en station, le passage à la suite reste possible en paysage',async({page:p})=>{
 await view(p,844,390);const stop=point(100,65),h=await drive(p,{stop});
 await fix(p,point(100,15),{seconds:12});await fix(p,stop,{seconds:18,speed:0});await fix(p,stop,{seconds:21,speed:0});
 await button(p,'Continue');await readingOverflow(p);await ui(p,'Continue').click();await fix(p,stop,{seconds:23,speed:0});
 await expect(ui(p,'Continue')).toBeHidden();await expect(ui(p,'TimeBand')).toBeVisible();await button(p,'Pause');
 expect(h.errors).toEqual([]);
});
test('itinéraire IGN, pas de place vide réservée aux panneaux absents',async({page:p})=>{
 await view(p,390,844);const h=await drive(p,{ign:true,tiles:true});
 await expect(ui(p,'Sign')).toBeHidden();const r=await read(p);expect(r.Map[5]).toBeGreaterThan(300);await centered(p);await intact(p,h);
});
test('petit écran court, le défilement garde une carte exploitable et les actions atteignables',async({page:p})=>{
 await view(p,320,568);const h=await drive(p);await show(p);const r=await rects(p);
 expect(r.Map[5]).toBeGreaterThanOrEqual(180);expect(r.Map[3]).toBeLessThanOrEqual(r.MapNotice[1]);
 await readingOverflow(p);await button(p,'Pause');await button(p,'FuelOpen');await button(p,'Close');await intact(p,h);
});
test('texte à 200 %, aucune commande hors de portée après rotation',async({page:p},t)=>{
 const h=await drive(p);await show(p);await enlargeText(p);
 for(const wh of [[360,800],[844,390]]){
  await view(p,...wh);await openSign(p);await readingOverflow(p);await button(p,'MoreButton');await button(p,'Pause');
  await button(p,'Close');await centered(p);
 }
 await shot(p,t,'agrandi');await intact(p,h);
});
test('détail très long, le défilement préserve la fin du texte, les voies et le retour',async({page:p})=>{
 await view(p,360,800);const h=await drive(p,{long:true});await show(p);await readingOverflow(p);
 const r=await rects(p);expect(r.scroll[1]).toBeGreaterThan(r.scroll[2]);expect(r.Lanes[3]).toBeLessThanOrEqual(r.Map[1]);
 await button(p,'MoreButton');await ui(p,'MoreButton').click();await button(p,'ScreenBack');await ui(p,'ScreenBack').click();
 await openSign(p);await details(p).click();await read(p);await intact(p,h);
});
test('le volet déplié reste utilisable au clavier sans déplacer le focus',async({page:p})=>{
 await view(p,390,844);const h=await drive(p,{tiles:true});await details(p).focus();await p.keyboard.press('Enter');
 await openSign(p);await view(p,844,390);await expect(details(p)).toBeFocused();await p.keyboard.press('Space');
 await expect(ui(p,'Sign').locator('.sign-direction')).toBeHidden();await read(p);await centered(p);await intact(p,h);
});
test('écran de conduite, contrôles accessibles et sans débordement en mode compact',async({page:p},t)=>{
 const h=await drive(p);await show(p);await checkAccessibility(p,t,'compact');await checkOverflow(p);await intact(p,h);
});

for(const tiles of [false,true])test('voix interrompue en paysage, alerte et accès au réglage, '+(tiles?'carte chargée':'fond absent'),async({page:p},t)=>{
 await view(p,800,360);const h=await drive(p,{tiles,holdVoice:true});await show(p);
 await p.evaluate(()=>gpsTest.utterance.onerror());
 await expect(ui(p,'AudioMessage')).toContainText('Voix interrompue');
 await expect(ui(p,'Voice')).not.toBeChecked();
 const r=await read(p,{min:150});await shot(p,t,tiles?'voix':'voix-sans-fond');
 expect(r.AudioAlert[1]).toBeGreaterThanOrEqual(r.TimeBand[3]-1);
 expect(r.AudioAlert[3],JSON.stringify(r)).toBeLessThanOrEqual(r.view[1]);
 await reachable(ui(p,'AudioHelp'),{focus:false,scroll:false});await target44(ui(p,'AudioHelp'));
 await centered(p);await openSign(p);await intact(p,h);
 await ui(p,'AudioHelp').click();await expect(ui(p,'VoiceTest')).toBeFocused();
 await expect(ui(p,'Start')).toBeVisible();await button(p,'ScreenBack');
});
