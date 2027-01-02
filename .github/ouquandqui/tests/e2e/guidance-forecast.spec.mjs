import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches,offroute} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const station=[5.002,45.002],second=[5.003,45.003];
const el=(p,key)=>p.locator('#guidance'+key);
const snap=(p,t,n)=>p.screenshot().then(body=>t.attach('heure-'+n,{body,contentType:'image/png'}));
function timed(r){
 const [first,second]=r.legs;
 first.distance+=18;
 const multi=r.legs.length===3;
 second.distance-=multi?12:18;
 if(multi){r.legs[2].distance-=6;r.legs[2].steps[0].distance-=6;}
 for(const [leg,deltas,times] of [[first,[8,10,0],[120,60,0]],[second,multi?[-6,-6,0]:[-8,-10,0],[210,80,0]]]){
  leg.steps.forEach((s,i)=>{s.distance+=deltas[i];s.duration=times[i]});
  leg.duration=times.reduce((a,b)=>a+b);
 }
 r.duration=r.legs.reduce((a,l)=>a+l.duration,0);
 return r;
}
async function drive(p,{ign=false,multi=false,offset=false,night=false,direct=false}={}){
 const points=multi?[start,station,second,end]:[start,station,end],provider=ign?'ign':'osrm';
 const h=await fixture(p,{ign,leaflet:true,routeReply:url=>{
  const data=reply(url),rt=ign?data:data.routes[0];
  if((ign?rt.portions:rt.legs).length>1){
   const path=timed(road(points,provider));
   if(ign)return {...data,...path,portions:path.legs};
   return {...data,routes:[path]};
  }
  return data;
 }});
 if(!direct)await p.evaluate(({r,pt,points,multi})=>{
  if(multi)navTest.multi(r,points);else navTest.station(r,pt);
 },{r:timed(road(points,provider)),pt:offset?[5.0026,45.002]:station,points,multi});
 if(night)await p.clock.setFixedTime(new Date('2026-12-31T22:58:30Z'));
 await begin(p);
 await expect(el(p,'TargetTime')).toBeHidden();await expect(el(p,'Arrival')).toBeEmpty();
 await fix(p,start);
 return {...h,initial:h.calls.length};
}
async function hidden(p){
 for(const key of ['TargetTime','TargetEstimate','TargetDistance','Arrival','Minutes','Kilometers','Remaining'])
  await expect(el(p,key)).toBeEmpty();
 await expect(el(p,'TripStats')).toBeHidden();
}
async function stable(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
}
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • l’heure de la station et celle de destination sont distinctes',async({page:p},t)=>{
  const h=await drive(p,{ign});
  await expect(el(p,'TargetTime')).toHaveText('≈ 12:03');
  await expect(el(p,'TargetDistance')).toContainText('400 m');
  await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:07');
  await expect(el(p,'Minutes')).toHaveText('8 min');
  await expect(el(p,'Kilometers')).toHaveText('0,9 km');
  await expect(el(p,'StationOpening')).not.toContainText('Arrivée inconnue');
  await snap(p,t,'station');await checkOverflow(p);
  await el(p,'Target').locator('summary').click();
  await expect(el(p,'TargetEstimate')).toContainText('400 m · 3 min');
  await expect(el(p,'TargetEstimate')).toContainText('Hors trafic et pauses');
  await fix(p,[5.001,45],{seconds:4});
  await expect(el(p,'TargetTime')).toHaveText('≈ 12:02');
  await expect(el(p,'TargetEstimate')).toContainText('2 min');
  await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:06');
  await expect(el(p,'Kilometers')).toHaveText('0,9 km');
  await snap(p,t,'detail');await stable(p,h);
 });
 test(provider+' • en approche, la distance routière est affichée une seule fois',async({page:p},t)=>{
  const h=await drive(p,{ign});
  await fix(p,[5.002,45.0009],{seconds:8});
  await expect(el(p,'Distance')).toContainText('130 m');
  await expect(el(p,'TargetDistance')).toBeEmpty();await expect(el(p,'TargetTime')).toHaveText('≈ 12:00');
  await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:05');
  await snap(p,t,'approche');await stable(p,h);
 });
 test(provider+' • une mauvaise position efface les estimations dès le premier relevé refusé',async({page:p})=>{
  const h=await drive(p,{ign});await expect(el(p,'TargetTime')).toBeVisible();
  await fix(p,station,{seconds:2,accuracy:91});await hidden(p);
  await fix(p,start,{seconds:4});await expect(el(p,'TargetTime')).toHaveText('≈ 12:03');
  await el(p,'Pause').click();await hidden(p);await stable(p,h);
 });
 test(provider+' • prochain arrêt à minuit, jour et année explicites',async({page:p},t)=>{
  const h=await drive(p,{ign,night:true});
  await expect(el(p,'TargetTime')).toHaveText('≈ 00:01 · 01/01/2027');
  await expect(el(p,'Arrival')).toHaveText('Arrivée finale 00:06 · 01/01/2027');
  await checkOverflow(p);await snap(p,t,'minuit');await stable(p,h);
 });
 test(provider+' • le trajet direct conserve une seule heure',async({page:p})=>{
  const h=await drive(p,{ign,direct:true});
  await expect(el(p,'TargetTime')).toBeHidden();await expect(el(p,'TargetEstimate')).toBeEmpty();
  await expect(el(p,'Arrival')).toHaveText('Arrivée 12:01');
  await expect(el(p,'TargetTitle')).toContainText('Destination');await stable(p,h);
 });
 test(provider+' • après un premier arrêt, seule la nouvelle portion compte',async({page:p},t)=>{
  const h=await drive(p,{ign,multi:true});await expect(el(p,'TargetTime')).toHaveText('≈ 12:03');
  await fix(p,station,{seconds:10,speed:0});await fix(p,station,{seconds:13,speed:0});
  await expect(el(p,'Continue')).toBeVisible();await hidden(p);
  await el(p,'Continue').click();await expect.poll(()=>watches(p)).toBe(2);await hidden(p);
  await fix(p,station,{seconds:14,watch:0});await hidden(p);
  await fix(p,station,{seconds:15});await expect(el(p,'TargetName')).toHaveText('Point public 2');
  await expect(el(p,'TargetTime')).toHaveText('≈ 12:05');await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:05');
  await expect(el(p,'TargetDistance')).toContainText('180 m');await snap(p,t,'reprise');await stable(p,h);
 });
}
test('accès en retrait • l’heure désigne le point routier',async({page:p},t)=>{
 const h=await drive(p,{offset:true});await expect(el(p,'TargetTime')).toHaveText('Accès ≈ 12:03');
 await el(p,'Target').locator('summary').click();await expect(el(p,'TargetAccess')).toContainText('47 m');
 await snap(p,t,'acces');await stable(p,h);
});
test('sortie de route • aucune heure pendant le recalcul, nouvel accès après la réponse',async({page:p})=>{
 const h=await drive(p);let resume;
 const wait=new Promise(resolve=>resume=resolve);
 h.control.reply=async r=>{await wait;return r.fulfill({json:reply(r.request().url())})};
 await offroute(p);await expect(el(p,'Instruction')).toContainText('Recalcul en cours');await hidden(p);
 resume();await expect(el(p,'Summary')).toContainText('recalculé');
 await expect(el(p,'TargetTime')).toHaveText('≈ 12:05');await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:06');
 await expect(el(p,'TargetDistance')).toContainText('3,4 km');expect(h.errors).toEqual([]);
});
for(const landscape of [false,true])test('texte agrandi • '+(landscape?'paysage':'portrait'),async({page:p},t)=>{
 const h=await drive(p,{night:true,offset:true});
 if(landscape)await p.setViewportSize({width:844,height:390});
 await enlargeText(p);await expect(el(p,'TargetTime')).toBeVisible();await readingOverflow(p);
 await reachable(el(p,'Target').locator('summary'));await reachable(el(p,'Pause'));
 await el(p,'Dialog').evaluate(e=>e.scrollTop=0);
 await expect(el(p,'Instruction')).toBeInViewport();
 await checkAccessibility(p,t,'heure-etape');await snap(p,t,landscape?'paysage':'portrait');await stable(p,h);
});

test('horloge • les heures avancent ensemble, puis disparaissent après la coupure',async({page:p})=>{
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{freeze:false});
 await p.evaluate(({r,pt})=>navTest.station(r,pt),{r:road([start,station,end]),pt:station});
 await el(p,'Open').click();
 await p.clock.pauseAt(new Date('2026-09-17T10:00:21Z'));
 await el(p,'Start').click();await expect.poll(()=>watches(p)).toBe(1);
 await fix(p,start);
 const initial=h.calls.length;
 await expect(el(p,'TargetTime')).toHaveText('≈ 12:00');
 await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:01');
 await p.clock.runFor(6000);
 await expect(el(p,'TargetTime')).toHaveText('≈ 12:01');
 await expect(el(p,'Arrival')).toHaveText('Arrivée finale 12:02');
 await p.clock.runFor(10000);await hidden(p);
 expect(await watches(p)).toBe(1);expect(h.calls).toHaveLength(initial);
 expect(h.errors).toEqual([]);expect(await p.evaluate(()=>gpsTest.spoken.length)).toBe(0);
});
