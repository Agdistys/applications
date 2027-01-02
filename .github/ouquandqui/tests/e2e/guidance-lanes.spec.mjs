import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const ui=(p,key)=>p.locator('#guidance'+key);
const current=p=>ui(p,'Steps').locator('li[aria-current=step]');
const lanes=p=>ui(p,'Lanes');
const spoken=p=>p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('voies-'+n,{body,contentType:'image/png'}));
// The synthetic road heads east, turns north, then turns east again.
const lane=(valid,...indications)=>({valid,indications});
function laneStep(route,index=1){
 const steps=route.legs[0].steps,step=steps[index],prior=steps[index-1],left=index===1;
 const angles=left?[90,0]:[0,90];
 const [before,after]=angles;
 for(const s of [prior,step])Object.assign(s,{driving_side:'right',mode:'driving'});
 prior.intersections??=[{location:prior.geometry.coordinates[0]}];
 const crossing={location:step.geometry.coordinates[0],in:left?3:2,out:left?0:1,bearings:[0,90,180,270],
  entry:[true,true,left,!left],
  lanes:left?[lane(true,'left'),lane(false,'straight','right')]:[lane(false,'straight','left'),lane(true,'right'),lane(true,'right')]};
 const m=step.maneuver||step.instruction;
 Object.assign(m,{bearing_before:before,bearing_after:after,modifier:left?'left':'right'});
 step.intersections=[crossing];return crossing;
}

const follow=(p,seconds,x,y,accuracy=5)=>fix(p,point(x,y),{seconds,accuracy});
async function drive(p,{ign=false,leaflet=false,sound=true,edit=()=>{},frozen=true}={}){
 const route=trace([[0,0],[100,0],[100,70],[270,70]],ign?'ign':'osrm');
 const [a,b]=route.legs[0].steps.slice(1,3);
 const first=laneStep(route),second=laneStep(route,2);
 Object.assign(a,{name:'Rue des Lilas',ref:'D 8'});b.name='Rue du Port';
 edit(first,a,second,b,route);
 const h=await fixture(p,{ign,leaflet,freeze:frozen,routeReply:url=>ign?
  {...reply(url),...route,portions:route.legs}:{...reply(url),routes:[route]}});
 if(!frozen)await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 await begin(p);
 if(sound)await ui(p,'Voice').check();
 await fix(p,start);
 return {...h,initial:h.calls.length};
}
async function intact(p,h){
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function check(p,label,mask){
 await expect(lanes(p)).toBeVisible();
 await expect(lanes(p)).toHaveText(label);
 const actual=await lanes(p).locator('[data-lane]').evaluateAll(items=>items.map(el=>el.dataset.lane==='selected'?'1':'0').join(''));
 expect(actual).toBe(mask);await expect(current(p).locator('.lanes-current')).toHaveText(label);
}
async function blank(p){
 await expect(lanes(p)).toBeHidden();await expect(lanes(p)).toBeEmpty();
 await expect(ui(p,'Steps').locator('.lanes-current')).toHaveCount(0);
}
test('virages rapprochés, une voie à gauche puis les deux voies de droite',async({page:p},t)=>{
 const h=await drive(p,{leaflet:true});
 await expect(lanes(p)).toHaveCount(1,{timeout:1000});
 await check(p,'Voie de gauche','10');await expect(ui(p,'Then')).toBeVisible();await shot(p,t,'gauche');
 await follow(p,9,100,6);await blank(p);
 await follow(p,11,100,16);await check(p,'2 voies de droite','011');await shot(p,t,'droite');
 await intact(p,h);
});

test('un deuxième carrefour 20 mètres plus loin ne remplace jamais le premier',async({page:p})=>{
 const h=await drive(p,{edit:(x,a,y,b,route)=>{
  a.intersections.push({...x,location:point(100,20),lanes:[lane(false,'straight'),lane(true,'left')]});
  a.geometry.coordinates.splice(1,0,point(100,20));route.geometry.coordinates.splice(2,0,point(100,20));
 }});
 await check(p,'Voie de gauche','10');await follow(p,9,100,12);await blank(p);
 await follow(p,12,100,30);await check(p,'2 voies de droite','011');await intact(p,h);
});
test('les voies d’une intersection éloignée ne comblent jamais une absence',async({page:p})=>{
 const h=await drive(p,{edit:(x,a)=>{
  a.intersections.push({...x,location:point(100,20)});delete x.lanes;
 }});
 await blank(p);await expect(ui(p,'Sign')).toHaveText('D 8');await intact(p,h);
});
test('hors de la zone d’approche, la consigne précède le dessin des voies',async({page:p},t)=>{
 const h=await fixture(p,{routeReply:url=>{
  const data=reply(url);laneStep(data.routes[0]);return data;
 }});
 await begin(p);await fix(p,start);await blank(p);
 await expect(ui(p,'Distance')).toHaveText('Dans 390 m');
 await fix(p,[5.002,45],{seconds:8});await blank(p);
 await fix(p,[5.003,45],{seconds:12});await check(p,'Voie de gauche','10');
 await shot(p,t,'approche');expect(h.errors).toEqual([]);
});
for(const leaflet of [true,false]){
 const mode=leaflet?'carte':'schéma';
 test(mode+' • IGN conserve sa consigne et ne reprend aucune indication de voies OSRM',async({page:p})=>{
  const h=await drive(p,{leaflet,ign:true});
  await expect(ui(p,'Arrow')).toHaveText('↰');await blank(p);await follow(p,12,100,20);
  await expect(ui(p,'Arrow')).toHaveText('↱');await blank(p);await intact(p,h);
 });
 test(mode+' • le recul bref ne réaffiche pas la voie franchie',async({page:p})=>{
  const h=await drive(p,{leaflet});await follow(p,8,90,0);await check(p,'Voie de gauche','10');
  const before=await spoken(p);await follow(p,10,100,5);await blank(p);
  await follow(p,11,98,0);await blank(p);expect(await spoken(p)).toEqual(before);
  await follow(p,14,100,16);await check(p,'2 voies de droite','011');
  await follow(p,20,115,70);await blank(p);await intact(p,h);
 });
}
test('données contradictoires, les autres instructions et le panneau restent lisibles',async({page:p})=>{
 const h=await drive(p,{edit:(x,a,y)=>{x.entry[x.out]=false;y.lanes[1].indications=['left']}});
 await blank(p);await expect(ui(p,'Then')).toBeVisible();await expect(ui(p,'Sign')).toContainText('D 8');
 await follow(p,12,100,15);await blank(p);await expect(ui(p,'Instruction')).toContainText('Rue du Port');await intact(p,h);
});
test('position trop incertaine pour préciser une voie, consigne conservée si disponible',async({page:p})=>{
 const h=await drive(p);await check(p,'Voie de gauche','10');
 await follow(p,2,20,0,25);await blank(p);await expect(ui(p,'Instruction')).toContainText('Rue des Lilas');
 await follow(p,4,40,0);await check(p,'Voie de gauche','10');
 await follow(p,6,55,0,90);await blank(p);await expect(ui(p,'Sign')).toBeHidden();
 await follow(p,8,70,0);await check(p,'Voie de gauche','10');await intact(p,h);
});
test('expiration au bout de cinq secondes, puis retour avec une position récente',async({page:p})=>{
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await drive(p,{frozen:false,sound:false});
 await check(p,'Voie de gauche','10');await p.clock.fastForward(6000);await blank(p);
 await fix(p,point(50,0));await check(p,'Voie de gauche','10');await intact(p,h);
});
test('pause, reprise puis fermeture du guidage',async({page:p})=>{
 const h=await drive(p);await check(p,'Voie de gauche','10');
 await ui(p,'Pause').click();await blank(p);await ui(p,'Start').click();await blank(p);
 await expect.poll(()=>watches(p)).toBe(2);await follow(p,8,60,0);
 await check(p,'Voie de gauche','10');await ui(p,'Close').click();await blank(p);expect(h.errors).toEqual([]);
});
test('une seule ligne active dans la liste et aucun déplacement du focus au virage',async({page:p},t)=>{
 const h=await drive(p);
 await ui(p,'MoreButton').click();const info=ui(p,'Info').locator('summary').first();await info.click();
 await check(p,'Voie de gauche','10');await expect(ui(p,'Steps').locator('.lanes-current')).toHaveCount(1);
 await current(p).scrollIntoViewIfNeeded();await shot(p,t,'liste');
 await follow(p,10,100,5);await blank(p);
 await follow(p,12,100,14);await check(p,'2 voies de droite','011');
 await expect(info).toBeFocused();await expect(ui(p,'Steps').locator('.lanes-current')).toHaveCount(1);await intact(p,h);
});
test('détail du panneau, carte de secours et voix restent indépendants des voies',async({page:p},t)=>{
 const h=await drive(p,{leaflet:true,edit:(x,a)=>{a.destinations='Hoche, Gares, Grenette-Téléphérique, Victor Hugo, Caserne de Bonne'}});
 const speech=await spoken(p);expect(speech.length).toBeGreaterThan(0);expect(speech.join(' ')).not.toMatch(/voie|Hoche/i);
 const summary=ui(p,'Sign').locator('summary');await summary.click();await follow(p,3,14,0);
 await expect(summary).toBeFocused();await check(p,'Voie de gauche','10');await shot(p,t,'panneau');
 await ui(p,'Sketch').click();await check(p,'Voie de gauche','10');
 await ui(p,'RetryMap').click();await check(p,'Voie de gauche','10');
 expect(await spoken(p)).toEqual(speech);await intact(p,h);
});
test('voie centrale à une bifurcation, jour et nuit',async({page:p},t)=>{
 const h=await drive(p,{leaflet:true,edit:(x,a)=>{
  a.maneuver.type='fork';x.lanes=[lane(false,'straight'),lane(true,'left','straight'),lane(false,'right')];
 }});
 await ui(p,'MoreButton').click();
 for(const mode of ['night','day']){
  await ui(p,'Theme').locator('input[value="'+mode+'"]').check();
  await check(p,'Voie centrale','010');await checkAccessibility(p,t,mode);
  await lanes(p).scrollIntoViewIfNeeded();await shot(p,t,mode);
 }
 await intact(p,h);
});
test('rotation et texte à 200 %, six voies restent distinctes',async({page:p},t)=>{
 const h=await drive(p,{sound:false,edit:x=>{x.lanes=[lane(false,'straight'),lane(true,'left'),lane(true,'left'),lane(false,'straight'),lane(false,'straight'),lane(false,'right')]}});
 await check(p,'Voies 2 et 3 sur 6','011000');await checkOverflow(p);
 await p.setViewportSize({width:844,height:390});await readingOverflow(p);await shot(p,t,'paysage');
 await enlargeText(p);await readingOverflow(p);
 await p.setViewportSize({width:360,height:800});await lanes(p).scrollIntoViewIfNeeded();await readingOverflow(p);
 const rects=await lanes(p).locator('[data-lane]').evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
 expect(rects.every((r,i)=>r.width>=22&&r.x>=0&&r.right<=360&&(!i||r.x>rects[i-1].right))).toBe(true);
 await shot(p,t,'agrandi');await reachable(ui(p,'Pause'));await target44(ui(p,'Pause'));await reachable(ui(p,'Close'));await intact(p,h);
});
test('station, pas de flèche de voie à l’arrêt ni de réemploi sur la deuxième étape',async({page:p})=>{
 const stop=point(100,65),h=await fixture(p,{routeReply:url=>{
  const res=reply(url);laneStep(res.routes[0]);return res;
 }});
 await p.evaluate(({path,stop})=>navTest.station(path,stop),{path:road([start,stop,end]),stop});
 await begin(p);await fix(p,start);await check(p,'Voie de gauche','10');
 await follow(p,12,100,15);await expect(ui(p,'Instruction')).toHaveText('Accès à la station');await blank(p);
 await fix(p,stop,{seconds:18,speed:0});await fix(p,stop,{seconds:21,speed:0});
 await expect(ui(p,'Continue')).toBeVisible();await blank(p);
 await ui(p,'Continue').click();await fix(p,stop,{seconds:23,speed:0});await blank(p);expect(h.errors).toEqual([]);
});
test('recalcul à la sortie du trajet, aucune voie héritée à index égal',async({page:p})=>{
 const h=await drive(p);await check(p,'Voie de gauche','10');
 let release;const pending=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await pending;await r.fulfill({json:reply(r.request().url())})};
 try{
  for(const seconds of [11,14,17])await fix(p,[5.02,45.02],{seconds});
  await expect(ui(p,'Instruction')).toHaveText('Recalcul en cours…');await blank(p);
 }finally{release()}
 await expect(ui(p,'Summary')).toContainText('recalculé');await blank(p);
 await expect(ui(p,'Steps')).not.toContainText('Rue des Lilas');expect(h.errors).toEqual([]);
});
test('aucune information ajoutée si toutes les voies sont possibles',async({page:p})=>{
 const h=await drive(p,{edit:x=>{x.lanes=[lane(true,'left'),lane(true,'left')]}});
 await blank(p);await intact(p,h);
});
test('un mouvement en retrait et une route parallèle suspendent les repères',async({page:p})=>{
 const h=await drive(p);await follow(p,4,45,0);await check(p,'Voie de gauche','10');
 await follow(p,6,30,0);await blank(p);
 await follow(p,8,50,0);await check(p,'Voie de gauche','10');
 await follow(p,10,55,-25);await blank(p);await intact(p,h);
});
