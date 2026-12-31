import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,start,end,road,reply,watches,offroute} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const ui=(page,name)=>page.locator('#guidance'+name);
test('horloge visible sous la carte et arrivée distincte',async({page})=>{
 const h=await fixture(page,{leaflet:true});
 await begin(page);await fix(page,start);
 await expect(ui(page,'TimeBand').locator('time')).toHaveCount(1,{timeout:1200});
 await expect(ui(page,'Clock')).toHaveText('12:00');
 await expect(ui(page,'Arrival')).toHaveText('Arrivée 12:01');
 await expect(ui(page,'Minutes')).toHaveText('2 min');
 expect(h.errors).toEqual([]);
});
const stop=[5.002,45.002];
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('horloge-'+n,{body,contentType:'image/png'}));
const voice=p=>p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
const clock=(p,text)=>expect(ui(p,'Clock')).toHaveText(text);
async function noEstimate(p){
 await expect(ui(p,'Clock')).toBeVisible();
 for(const key of ['Arrival','Minutes','Remaining','Kilometers','TargetTime','Shift'])await expect(ui(p,key)).toBeEmpty();
 await expect(ui(p,'TripStats')).toBeHidden();
}
function durations(route,times){
 route.duration=0;
 for(const [i,leg] of route.legs.entries()){
  leg.duration=times[i];route.duration+=leg.duration;
  leg.steps[0].duration=Math.floor(leg.duration/2);
  leg.steps[1].duration=leg.duration-leg.steps[0].duration;
 }
 return route;
}
async function drive(p,{ign=false,times=[3900],at='2026-09-17T10:00:00Z',leaflet=true}={}){
 const via=times.length>1;
 const path=durations(road(via?[start,stop,end]:[start,end],ign?'ign':'osrm'),times);
 const h=await fixture(p,{ign,leaflet,routeReply:url=>{
  const data=reply(url);
  if((ign?data.portions:data.routes[0].legs).length!==times.length)return data;
  return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
 }});
 if(via)await p.evaluate(({path,stop})=>navTest.station(path,stop),{path,stop});
 await p.clock.setFixedTime(new Date(at));
 await begin(p);await fix(p,start);
 return {...h,initial:h.calls.length};
}
async function stable(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
}
for(const ign of [false,true]){
 const name=ign?'IGN':'OSRM';
 test(name+' • durée au-delà d’une heure et heure de Paris',async({page:p},t)=>{
  const h=await drive(p,{ign});
  await clock(p,'12:00');
  await expect(ui(p,'Clock')).toHaveAttribute('datetime','2026-09-17T10:00Z');
  await expect(ui(p,'Minutes')).toHaveText('1 h 05 min');
  await expect(ui(p,'Remaining')).toContainText('1 h 05 min de conduite');
  await expect(ui(p,'Arrival')).toHaveText('Arrivée 13:05');
  await expect(ui(p,'Shift')).toBeHidden();
  await expect(ui(p,'TimeBand')).toBeInViewport({ratio:0.99});
  await expect(ui(p,'Pause')).toBeInViewport({ratio:0.99});
  await checkOverflow(p);await shot(p,t,'route');await stable(p,h);
 });
 test(name+' • prochaine station puis départ volontaire',async({page:p},t)=>{
  const h=await drive(p,{ign,times:[3660,7200]});
  await clock(p,'12:00');
  await expect(ui(p,'TargetTime')).toHaveText('≈ 13:01');
  await expect(ui(p,'TargetEstimate')).toContainText('1 h 01 min de conduite');
  await expect(ui(p,'Arrival')).toHaveText('Arrivée finale 15:01');
  await expect(ui(p,'Minutes')).toHaveText('3 h 01 min');
  await shot(p,t,'station');
  await fix(p,stop,{seconds:10,speed:0});await fix(p,stop,{seconds:13,speed:0});
  await expect(ui(p,'Continue')).toBeVisible();await noEstimate(p);
  await ui(p,'Continue').click();await expect.poll(()=>watches(p)).toBe(2);await noEstimate(p);
  await fix(p,stop,{seconds:15});await expect(ui(p,'Arrival')).toHaveText('Arrivée 14:00');
  await expect(ui(p,'Minutes')).toHaveText('2 h');await stable(p,h);
 });
 test(name+' • signal insuffisant, pause puis reprise',async({page:p})=>{
  const h=await drive(p,{ign,times:[3599]});
  await expect(ui(p,'Minutes')).toHaveText('1 h');
  await fix(p,start,{seconds:1,accuracy:90});await noEstimate(p);
  await fix(p,start,{seconds:3});await expect(ui(p,'Arrival')).toHaveText('Arrivée 13:00');
  await ui(p,'Pause').click();await noEstimate(p);
  await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(2);
  await fix(p,start,{seconds:5,watch:0});await noEstimate(p);
  await fix(p,start,{seconds:6});await expect(ui(p,'Minutes')).toHaveText('1 h');
  await ui(p,'Close').click();await expect(ui(p,'Clock')).toBeEmpty();
  await expect(ui(p,'Clock')).not.toHaveAttribute('datetime',/.+/);
  await expect(ui(p,'TimeBand')).toBeHidden();await stable(p,h);
 });
 test(name+' • la date accompagne l’arrivée après le nouvel an',async({page:p},t)=>{
  const h=await drive(p,{ign,times:[240,4500],at:'2026-12-31T22:58:30Z'});
  await clock(p,'23:58');
  await expect(ui(p,'TargetTime')).toHaveText('≈ 00:02 · 01/01/2027');
  await expect(ui(p,'Arrival')).toHaveText('Arrivée finale 01:17 · 01/01/2027');
  await expect(ui(p,'Shift')).toBeHidden();
  await expect(ui(p,'Minutes')).toHaveText('1 h 19 min');
  await readingOverflow(p);await shot(p,t,'minuit');await stable(p,h);
 });
}
for(const [date,now,arrival,shift] of [
 ['2026-03-29T00:50:00Z','01:50','03:10','+1 h'],
 ['2026-10-25T00:50:00Z','02:50','02:10','−1 h']
])test('heure de Paris • changement de '+shift,async({page:p},t)=>{
 const h=await drive(p,{at:date,times:[1200],leaflet:false});
 await clock(p,now);await expect(ui(p,'Minutes')).toHaveText('20 min');
 await expect(ui(p,'Arrival')).toHaveText('Arrivée '+arrival);
 await expect(ui(p,'Shift')).toHaveText('Changement d’heure · '+shift);
 await shot(p,t,'changement');await ui(p,'Pause').click();await noEstimate(p);await stable(p,h);
});

test('la minute avance sans annonce, même pendant une pause',async({page:p})=>{
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{freeze:false});
 await open(p,{settings:false});await expect(ui(p,'TimeBand')).toBeHidden();
 await p.clock.pauseAt(new Date('2026-09-17T10:00:56Z'));
 await ui(p,'Start').click();await expect.poll(()=>watches(p)).toBe(1);
 await noEstimate(p);await ui(p,'Voice').check();await fix(p,start);
 const calls=h.calls.length,phrases=await voice(p);
 await clock(p,'12:00');
 await expect(ui(p,'Arrival')).toHaveText('Arrivée 12:02');
 await p.clock.runFor(5000);await clock(p,'12:01');
 expect(await voice(p)).toEqual(phrases);
 expect(await ui(p,'Clock').evaluate(e=>e.closest('[aria-live="polite"],[aria-live="assertive"],[role=status],[role=alert]')===null)).toBe(true);
 await p.clock.runFor(11000);await noEstimate(p);
 await ui(p,'Pause').click();await p.clock.fastForward(60000);
 await clock(p,'12:02');await noEstimate(p);
 expect(await watches(p)).toBe(1);expect(h.calls).toHaveLength(calls);
 expect(h.errors).toEqual([]);
});

test('la nouvelle estimation attend la réponse du recalcul',async({page:p})=>{
 const h=await drive(p);let resume;
 const wait=new Promise(resolve=>resume=resolve);
 h.control.reply=async r=>{await wait;return r.fulfill({json:reply(r.request().url())})};
 await offroute(p);await expect(ui(p,'Instruction')).toContainText('Recalcul en cours');
 await noEstimate(p);await clock(p,'12:00');resume();
 await expect(ui(p,'Summary')).toContainText('recalculé');
 await expect(ui(p,'Arrival')).toHaveText(/Arrivée 12:0[1-9]/);
 await expect(ui(p,'Minutes')).not.toContainText(' h');
 expect(h.errors).toEqual([]);
});
test('fin du guidage • l’heure seule subsiste, même après un ancien relevé',async({page:p})=>{
 const h=await drive(p);
 await fix(p,[end[0],start[1]],{seconds:10});await fix(p,[end[0],45.0002],{seconds:12});
 await fix(p,end,{seconds:24,speed:0});await fix(p,end,{seconds:27,speed:0});
 await expect(ui(p,'Instruction')).toHaveText('Arrivée');
 await noEstimate(p);await fix(p,start,{seconds:29,watch:0});
 await noEstimate(p);expect(await watches(p)).toBe(1);await stable(p,h);
});
test('la vue d’ensemble préserve l’heure et les commandes en paysage',async({page:p},t)=>{
 const h=await drive(p);
 await ui(p,'MoreButton').click();await ui(p,'Overview').click();
 await p.setViewportSize({width:844,height:390});
 await expect(ui(p,'OverviewReturn')).toBeInViewport();
 await clock(p,'12:00');await expect(ui(p,'Minutes')).toHaveText('1 h 05 min');
 await expect(ui(p,'TimeBand')).toBeInViewport({ratio:0.99});
 await expect(ui(p,'Pause')).toBeInViewport({ratio:0.99});
 await expect(ui(p,'Close')).toBeInViewport({ratio:0.99});
 await expect(ui(p,'Target')).toBeVisible();
 await readingOverflow(p);await shot(p,t,'paysage');
 await p.setViewportSize({width:390,height:844});
 for(const key of ['Close','Pause','TimeBand'])await expect(ui(p,key)).toBeInViewport({ratio:0.99});
 await ui(p,'OverviewReturn').click();await stable(p,h);
});
test('texte à 200 % • accès au bandeau, à la pause et aux informations',async({page:p},t)=>{
 const h=await drive(p,{times:[240,4500],at:'2026-12-31T22:58:30Z'});
 await enlargeText(p);await readingOverflow(p);await checkOverflow(p);
 await reachable(ui(p,'Clock'),{focus:false});await reachable(ui(p,'Arrival'),{focus:false});
 await shot(p,t,'agrandi');
 await reachable(ui(p,'Pause'));await checkAccessibility(p,t,'horloge');
 await ui(p,'MoreButton').click();await ui(p,'Info').locator('summary').click();
 await expect(ui(p,'Info')).toContainText('Les heures sont celles de Paris.');
 await stable(p,h);
});
test.describe('horloge indépendante du fuseau du téléphone',()=>{
 test.use({timezoneId:'America/Toronto'});
 test('heure de Paris en hiver',async({page:p})=>{
  const h=await drive(p,{at:'2026-12-25T10:00:00Z'});
  expect(await p.evaluate(()=>new Date().getHours())).toBe(5);
  await clock(p,'11:00');await expect(ui(p,'Arrival')).toHaveText('Arrivée 12:05');
  await stable(p,h);
 });
});

test('passage en arrière-plan • heure actualisée au retour, GPS toujours arrêté',async({page:p})=>{
 const h=await drive(p);
 const visibility=hidden=>p.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await visibility(true);await p.clock.setFixedTime(new Date('2026-09-17T10:27:00Z'));
 await visibility(false);await clock(p,'12:27');await noEstimate(p);
 await expect(ui(p,'Status')).toContainText('GPS arrêté');
 expect(await watches(p)).toBe(1);expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);await stable(p,h);
});
test('durée de plus de 24 h • date et total sans retour à zéro',async({page:p})=>{
 const h=await drive(p,{times:[90001]});
 await clock(p,'12:00');await expect(ui(p,'Minutes')).toHaveText('25 h 01 min');
 await expect(ui(p,'Arrival')).toHaveText('Arrivée 13:00 · 18/09');
 await stable(p,h);
});
test('minuit • retrait de la date après le passage au jour d’arrivée',async({page:p})=>{
 const h=await drive(p,{at:'2026-12-31T22:59:58Z'});
 await expect(ui(p,'Arrival')).toHaveText('Arrivée 01:04 · 01/01/2027');
 await p.clock.setFixedTime(new Date('2026-12-31T23:00:02Z'));
 await fix(p,start);
 await clock(p,'00:00');await expect(ui(p,'Arrival')).toHaveText('Arrivée 01:05');
 await stable(p,h);
});

test('rotation à 200 % • les commandes restent accessibles',async({page:p},t)=>{
 const h=await drive(p);
 await enlargeText(p);await p.setViewportSize({width:844,height:390});
 await readingOverflow(p);
 await reachable(ui(p,'Close'));await reachable(ui(p,'Pause'));
 await reachable(ui(p,'Clock'),{focus:false});await reachable(ui(p,'Minutes'),{focus:false});
 await shot(p,t,'rotation');await stable(p,h);
});
