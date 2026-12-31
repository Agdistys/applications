import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,key)=>p.locator('#guidance'+key);
const current=p=>ui(p,'Steps').locator('li[aria-current=step]');
const spoken=p=>p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('transition-'+n,{body,contentType:'image/png'}));
async function monitor(p,h,sound=true){
 await begin(p);
 if(sound)await ui(p,'Voice').check();
 await fix(p,start);
 return {...h,initial:h.calls.length};
}
async function intact(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function between(p,number=null){
 await expect(ui(p,'Instruction')).toHaveText(number?'Rond-point':'Suivi en cours',{timeout:1500});
 for(const name of ['Distance','ThenArrow','ThenLabel'])await expect(ui(p,name)).toBeEmpty();
 for(const name of ['Then','TurnPoint','Replay'])await expect(ui(p,name)).toBeHidden();
 await expect(current(p)).toHaveCount(0);
 await expect(ui(p,'ExitNumber')).toHaveText(number?String(number):'');
 await expect(ui(p,'ExitLabel')).toHaveText(number?'Sortie numéro '+number:'');
 await expect(ui(p,'Roundabout')).toBeVisible({visible:!!number});
 await expect(ui(p,'Arrow')).toHaveText(number?'':'●');
 await expect(ui(p,'TripStats')).toBeVisible();
 await expect(ui(p,'Arrival')).toContainText('Arrivée');
 await expect(ui(p,'Remaining')).toContainText('km restants');
 await expect(p.locator('.guidance-location[data-mode=route]')).toBeVisible();
}
test('cinq mètres après le virage • la flèche disparaît avant la prochaine indication',async({page:p},t)=>{
 const h=await monitor(p,await fixture(p,{leaflet:true}));
 await fix(p,[5.0046,45],{seconds:8});await expect(ui(p,'Arrow')).toHaveText('↰');
 const before=await spoken(p);
 await fix(p,[5.005,45.000045],{seconds:10,speed:0});await between(p);
 await fix(p,[5.005,45.000045],{seconds:13,speed:0});await between(p);
 await shot(p,t,'arret');expect(await spoken(p)).toEqual(before);
 await fix(p,[5.005,45.00015],{seconds:15});
 await expect(ui(p,'Instruction')).toHaveText('Destination');await expect(ui(p,'Arrow')).toHaveText('⚑');
 await intact(p,h);
});
async function drive(p,{ign=false,leaflet=false,ring=false,confirm=3,gap=50,sound=true}={}){
 const route=trace([[0,0],[100,0],[100,gap],[270,gap]],ign?'ign':'osrm');
 const [a,b]=route.legs[0].steps.slice(1,3);
 const maneuver=s=>ign?s.instruction:s.maneuver;
 (ign?a.attributes:a).name='Rue des Lilas';
 (ign?b.attributes:b).name='Rue du Port';
 maneuver(b).modifier='right';
 if(ring){
  const type=ign?'roundabout':'rotary';
  Object.assign(maneuver(a),{type,exit:3});
  Object.assign(maneuver(b),{type:'exit '+type,exit:confirm});
 }
 return monitor(p,await fixture(p,{ign,leaflet,routeReply:url=>ign?
  {...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}}),sound);
}
const follow=(p,seconds,x,y,speed=0)=>fix(p,point(x,y),{seconds,speed});
async function nextRight(p,meters=40){
 await expect(ui(p,'Instruction')).toHaveText('Tourner à droite · Rue du Port');
 await expect(ui(p,'Arrow')).toHaveText('↱');
 await expect(ui(p,'Arrow')).not.toHaveAttribute('data-tracking','');
 await expect(ui(p,'Distance')).toHaveText('Dans '+meters+' m');
 await expect(current(p)).toHaveText('Prochaine indication · '+meters+' m Tourner à droite · Rue du Port');
 await expect(ui(p,'Then')).toBeHidden();
}
for(const ign of [false,true]){
 const source=ign?'IGN':'OSRM';
 for(const leaflet of [false,true]){
  const mode=leaflet?'carte':'schéma';
  test(source+' • '+mode+' • un seul repère avant et après le virage, tracé continu',async({page:p},t)=>{
   const h=await drive(p,{ign,leaflet,gap:170});
   await expect(ui(p,'TurnPoint')).toBeVisible();await expect(ui(p,'Arrow')).toHaveText('↰');
   await follow(p,8,90,0,10);await expect(ui(p,'Distance')).toHaveText('À proximité');
   const n=await spoken(p);
   await follow(p,10,100,4);await between(p);
   const map=ui(p,leaflet?'Map':'Fallback');
   await expect(map).toHaveAttribute('data-progress','active');
   await expect(map.locator('.guidance-ahead').first()).toHaveCSS('stroke-dasharray','none');
   await expect(map.locator('.guidance-route')).toHaveCSS('stroke-dasharray',/8px.*6px/);
   await follow(p,13,100,7);await between(p);expect(await spoken(p)).toEqual(n);
   await follow(p,15,100,12);await nextRight(p,160);await expect(ui(p,'TurnPoint')).toBeVisible();
   expect((await spoken(p)).at(-1)).toContain('tournez à droite');
   if(ign&&leaflet)await shot(p,t,'suite');
   await intact(p,h);
  });
 }
 test(source+' • enchaînement proche, petit recul et retour au-delà de la zone de confirmation',async({page:p},t)=>{
  const h=await drive(p,{ign,leaflet:ign});
  await expect(ui(p,'Then')).toHaveText('Puis ↱ à droite 50 m plus loin');
  await follow(p,8,98,0,10);await expect(ui(p,'Arrow')).toHaveText('↰');
  const before=await spoken(p);
  await follow(p,9,100,4);await between(p);
  await follow(p,10,96,0);await between(p);
  await follow(p,12,100,5);await between(p);
  await ui(p,'Replay').evaluate(b=>b.click());expect(await spoken(p)).toEqual(before);
  await follow(p,14,100,13);await nextRight(p);
  const after=await spoken(p);expect(after).toHaveLength(before.length+1);
  expect(after.at(-1)).toContain('tournez à droite');
  await follow(p,16,100,6);await nextRight(p);
  expect(await spoken(p)).toEqual(after);await intact(p,h);
 });
 test(source+' • rond-point, garder le numéro confirmé sans redemander d’entrer ni de sortir',async({page:p},t)=>{
  const h=await drive(p,{ign,leaflet:ign,ring:true});
  await expect(ui(p,'Instruction')).toContainText('prendre la sortie 3');
  await follow(p,10,100,4);await between(p,3);
  await expect(ui(p,'Instruction')).toHaveAccessibleDescription('Sortie numéro 3');
  await shot(p,t,'anneau-'+source);
  await follow(p,11,100,13);await expect(ui(p,'Instruction')).toContainText('Sortir du rond-point à droite');
  await expect(ui(p,'ExitNumber')).toHaveText('3');await expect(ui(p,'Distance')).toHaveText('Dans 40 m');
  const before=await spoken(p);
  await follow(p,15,104,50);await between(p);
  await expect(ui(p,'Instruction')).toHaveAccessibleDescription('');
  await follow(p,16,100,48);await between(p);
  expect(await spoken(p)).toEqual(before);
  await follow(p,18,115,50);await expect(ui(p,'Instruction')).toContainText('Repère 3');
  await expect(ui(p,'ExitLabel')).toBeEmpty();await intact(p,h);
 });
 test(source+' • numéro contradictoire après l’entrée et sortie rapprochée',async({page:p})=>{
  const h=await drive(p,{ign,ring:true,confirm:5,gap:25});
  await expect(ui(p,'ExitNumber')).toHaveText('3');
  await follow(p,9,100,6);await between(p);
  await follow(p,11,100,12);await expect(ui(p,'Instruction')).toContainText('Sortir du rond-point');
  await expect(ui(p,'ExitNumber')).toBeEmpty();await expect(ui(p,'ExitLabel')).toBeEmpty();
  await expect(ui(p,'Roundabout')).toBeHidden();
  await follow(p,14,104,25);await between(p);await intact(p,h);
 });
 test(source+' • texte et liste, aucune indication active pendant le passage',async({page:p})=>{
  const h=await drive(p,{ign,sound:false});
  await ui(p,'MoreButton').click();const info=ui(p,'Info').locator('summary').first();
  await info.click();await expect(current(p)).toBeVisible();
  await follow(p,10,100,5);await between(p);
  await expect(info).toBeFocused();
  await expect(ui(p,'Steps').locator('li:visible').first()).toHaveText('Tourner à droite · Rue du Port');
  await follow(p,12,100,12);await nextRight(p);
  await expect(info).toBeFocused();expect(await spoken(p)).toEqual([]);await intact(p,h);
 });
}
test('perte de signal, pause puis reprise dans la zone de transition',async({page:p})=>{
 const h=await drive(p,{ring:true});await follow(p,10,100,5);await between(p,3);
 await fix(p,point(100,5),{seconds:11,accuracy:90});
 await expect(ui(p,'Roundabout')).toBeHidden();await expect(ui(p,'TripStats')).toBeHidden();
 await expect(ui(p,'Instruction')).not.toHaveText('Rond-point');
 await follow(p,13,100,5);await between(p,3);
 await ui(p,'Pause').click();await expect(ui(p,'Instruction')).toHaveText('Guidage en pause');
 await expect(ui(p,'ExitLabel')).toBeEmpty();await expect(ui(p,'TripStats')).toBeHidden();
 await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(2);
 await follow(p,15,100,6);await between(p,3);
 await follow(p,17,100,12);await expect(ui(p,'Instruction')).toContainText('Sortir du rond-point');
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
});
test('station • conserver l’étape, attendre son approche puis repartir volontairement',async({page:p},t)=>{
 const stop=point(100,65),h=await fixture(p);
 await p.evaluate(({path,stop})=>navTest.station(path,stop),{path:road([start,stop,end]),stop});
 await monitor(p,h);
 await follow(p,10,100,5);await between(p);
 await expect(ui(p,'TargetTitle')).toContainText('Station');
 await expect(ui(p,'TargetTime')).toBeVisible();await expect(ui(p,'Arrival')).toContainText('Arrivée finale');
 await expect(ui(p,'TargetDistance')).toContainText('60 m');await shot(p,t,'station');
 await follow(p,12,100,15);await expect(ui(p,'Instruction')).toHaveText('Accès à la station');
 await expect(ui(p,'Arrow')).toHaveText('⛽');await expect(ui(p,'Distance')).toHaveText('Dans 50 m');
 await fix(p,stop,{seconds:18,speed:0});await fix(p,stop,{seconds:21,speed:0});
 await expect(ui(p,'Continue')).toBeVisible();await expect(ui(p,'TripStats')).toBeHidden();
 await ui(p,'Continue').click();await fix(p,stop,{seconds:23,speed:0});
 await expect(ui(p,'TargetTitle')).toContainText('Destination');await expect(ui(p,'Arrow')).toHaveText('↰');
 expect(h.errors).toEqual([]);
});
test('changer de fond de carte, recentrer et changer de nouveau sans ressusciter la flèche',async({page:p})=>{
 const h=await drive(p,{leaflet:true,gap:170});await follow(p,10,100,4);await between(p);
 const speech=await spoken(p);
 await ui(p,'Map').locator('.leaflet-control-zoom-in').click();await expect(ui(p,'Follow')).toBeVisible();
 await ui(p,'Follow').click();await between(p);
 await ui(p,'Sketch').click();await expect(ui(p,'Fallback')).toBeVisible();await between(p);
 await ui(p,'RetryMap').click();await expect(ui(p,'Map')).toBeVisible();await between(p);
 expect(await spoken(p)).toEqual(speech);
 await follow(p,13,100,14);await nextRight(p,160);await intact(p,h);
});
test('sortie de route pendant la transition, priorité au recalcul',async({page:p})=>{
 const h=await drive(p);
 await follow(p,10,100,4);await between(p);
 let release;const pending=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await pending;await r.fulfill({json:reply(r.request().url())})};
 try{
  for(const seconds of [11,14,17])await fix(p,[5.02,45.02],{seconds});
  await expect(ui(p,'Instruction')).toHaveText('Recalcul en cours…');
  await expect(ui(p,'Arrow')).toHaveText('…');await expect(ui(p,'TurnPoint')).toBeHidden();
  await expect(ui(p,'ExitLabel')).toBeEmpty();await expect(ui(p,'TripStats')).toBeHidden();
 }finally{release()}
 await expect(ui(p,'Summary')).toContainText('recalculé');
 await expect(ui(p,'Instruction')).not.toContainText('Rue des Lilas');expect(h.errors).toEqual([]);
});
test('lecture au clavier, rotation et texte à 200 %',async({page:p},t)=>{
 const h=await drive(p,{ring:true,sound:false});
 await ui(p,'Instruction').focus();await follow(p,10,100,5);await between(p,3);
 await expect(ui(p,'Instruction')).toBeFocused();await checkAccessibility(p,t,'anneau');await checkOverflow(p);
 await follow(p,15,105,50);await between(p);await expect(ui(p,'Instruction')).toBeFocused();
 await checkAccessibility(p,t,'transition');
 const {width,height}=p.viewportSize();await p.setViewportSize({width:height,height:width});
 await enlargeText(p);await readingOverflow(p);await reachable(ui(p,'Pause'));await target44(ui(p,'Pause'));
 await ui(p,'Instruction').scrollIntoViewIfNeeded();
 const gap=await ui(p,'Arrow').evaluate(el=>{
  const glyph=document.createRange();glyph.selectNodeContents(el);
  return document.querySelector('#guidanceInstruction').getBoundingClientRect().left-glyph.getBoundingClientRect().right;
 });
 expect(gap).toBeGreaterThanOrEqual(6);await shot(p,t,'agrandi');
 await reachable(ui(p,'Close'));await target44(ui(p,'Close'));await intact(p,h);
});
test('réécoute • le franchissement met fin à la lecture et la prochaine manœuvre reste disponible',async({page:p})=>{
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{freeze:false});
 await p.evaluate(()=>{
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{gpsTest.current=u;speak(u);u.onstart()};
 });
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 const session=await monitor(p,h);
 const read=async(ms,x,y)=>{await p.clock.fastForward(ms);await fix(p,point(x,y),{speed:0})};
 const cancels=()=>p.evaluate(()=>gpsTest.cancelled);
 await p.evaluate(()=>gpsTest.current.onend());
 await read(7000,392,0);const active=await cancels(p);
 await read(1200,393,5);const n=await cancels(p);expect(n).toBeGreaterThan(active);
 await between(p);await read(2500,393,5);await between(p);await ui(p,'Replay').evaluate(b=>b.click());
 const turns=await spoken(p);expect(turns).toHaveLength(2);expect(await cancels(p)).toBe(n);
 await read(2000,393,13);await read(3000,393,13);
 await expect(ui(p,'Replay')).toBeEnabled();await ui(p,'Replay').click();
 expect((await spoken(p)).at(-1)).toMatch(/^Destination dans /);
 await intact(p,session);
});
test('retour sur le même virage après un écart GPS court • aucune nouvelle manœuvre ni annonce',async({page:p})=>{
 const h=await drive(p,{gap:170,leaflet:true});
 await follow(p,8,90,0,10);const first=await spoken(p);
 await follow(p,10,100,6);await between(p);
 await fix(p,point(100,6),{seconds:12,accuracy:85});
 await expect(ui(p,'TurnPoint')).toBeHidden();await expect(ui(p,'TripStats')).toBeHidden();
 await follow(p,14,97,0);await between(p);
 expect(await spoken(p)).toEqual(first);
 await follow(p,17,100,12);await nextRight(p,160);
 await intact(p,h);
});
