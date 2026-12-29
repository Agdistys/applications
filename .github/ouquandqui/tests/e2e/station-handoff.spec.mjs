import {test,expect} from '@playwright/test';
import {fixture,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const go=p=>p.locator('#guidanceStart');
const notice=p=>p.locator('#guidanceAccess');
const review=p=>p.locator('#guidanceStationReview');
const station=[5.003,45],alt=[5.002,45.002];
const shot=async(p,info,name)=>{
 await notice(p).scrollIntoViewIfNeeded();
 await info.attach('acces-'+name,{body:await p.screenshot(),contentType:'image/png'});
};
// Move the cost of a few metres/seconds to the first leg. The overall
// geometry, duration and distance stay identical to the accepted route.
function result(url,state){
 const data=reply(url),rt=data.routes[0];
 if(data.waypoints.length===2){
  if(state.alt)data.routes.push(road([start,alt,end]));
 }else if(url.includes('steps=true')){
  state.instructions++;
  const [a,b]=rt.legs;
  for(const [key,d] of [['distance',state.meters],['duration',state.seconds]]){
   a[key]+=d;a.steps[0][key]+=d;b[key]-=d;b.steps[1][key]-=d;
  }
  if(state.total){rt.distance+=state.total;b.distance+=state.total;b.steps[1].distance+=state.total}
  if(state.bad)data.waypoints[1].location=[2,48];
 }else if(state.missing)delete rt.legs;
 return data;
}
async function setup(p,config={}){
 const state={instructions:0,meters:0,seconds:0,prices:0,table:0,...config};
 const h=await fixture(p,{routeReply:url=>result(url,state)});
 const places=state.alt?[alt]:state.range?[[5.0038,45]]:state.two?[station,[5.004,45]]:[station];
 const rows=places.map(([lon,lat],i)=>({id:i?'B':'A',adresse:'Aire '+(i?'B':'A'),cp:'38000',ville:'Test',geom:[lat,lon],e10_prix:1.75,horaires_automate_24_24:'Oui',e10_maj:'2026-09-17T09:00:00Z'}));
 await p.route('https://data.economie.gouv.fr/**',r=>{state.prices++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  state.table++;
  const points=r.request().url().split('?')[0].split('/').at(-1).split(';');
  const finish=state.cap?road().distance-220:730;
  const distances=points.map((_,i)=>points.map((_,j)=>i===j?0:i===0?220:finish));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(row=>row.map(d=>d/10))}});
 });
 if(state.alt){
  await p.locator('#routeChoices [data-route-choice="1"]').click();
  await p.locator('#routeChoiceConfirm').click();
  h.before.route=await p.evaluate(()=>navTest.route());
 }
 if(state.near)await p.evaluate(()=>{
  document.querySelector('[name=stopMode][value=near]').click();
  const field=document.querySelector('#nearKm');field.value='0.24';field.dispatchEvent(new Event('input',{bubbles:true}));
 });
 await p.locator('#stationsBtn').click();
 if(state.range)await expect(p.locator('#testedCount')).toHaveText('1');
 if(state.range)await p.evaluate(()=>{
  for(const [id,value] of [['rangeMode','km'],['rangeValue','0.3'],['reserveKm','0']]){
   const f=document.getElementById(id);f.value=value;f.dispatchEvent(new Event('input',{bubbles:true}));
  }
  document.getElementById('rangeOnly').click();
 });
 if(state.cap){
  await p.locator('#stationFilters').evaluate(e=>e.open=true);
  await p.locator('#maxDetourKm').fill('0');
 }
 await selectStop(p,'A');
 state.original=await p.locator('#selectedStop').textContent();
 state.initial=state.prices;
 return {h,state};
}
async function selectStop(p,id){
 await p.locator('[data-select='+id+']').click();
 await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Aire '+id);
}
async function launch(p){
 await p.locator('#guidanceOpen').click();
 await go(p).click();
 await expect.poll(()=>p.locator('#guidanceStatus').textContent()).not.toContain('Recherche des instructions');
}
async function unchanged(p,{h,state}){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(await p.evaluate(()=>[gpsTest.watches.length,gpsTest.spoken.length,gpsTest.wakes.length])).toEqual([0,0,0]);
 await expect(p.locator('#selectedStop')).toHaveText(state.original);
 expect(state.initial).toBe(state.prices);expect(state.table).toBe(state.alt?0:1);expect(h.errors).toEqual([]);
}
test('accès confirmé • même total mais station au-delà de la zone, retour sans GPS',async({page:p},info)=>{
 const ctx=await setup(p,{near:true,meters:6});
 await launch(p);await expect(go(p)).toBeDisabled();
 await expect(notice(p)).toContainText('zone');
 await expect(notice(p)).toContainText('236 m');await expect(notice(p)).toContainText('242 m');
 await shot(p,info,'zone');await checkOverflow(p);await checkAccessibility(p,info,'zone');
 await unchanged(p,ctx);await review(p).click();await expect(p.locator('#removeStopBtn')).toBeFocused();
 await unchanged(p,ctx);
});

test('limite du détour maintenue après modification de la liste, même à un mètre près',async({page:p})=>{
 const ctx=await setup(p,{cap:true,total:1});
 await p.locator('#maxDetourKm').fill('');
 await launch(p);await expect(go(p)).toBeDisabled();
 await expect(notice(p)).toContainText('Limite de détour');await unchanged(p,ctx);
 await review(p).click();
 // A fresh confirmation replaces the old conditions.
 await selectStop(p,'A');await launch(p);
 await expect(p.locator('#guidancePause')).toBeVisible();
 expect(await watches(p)).toBe(1);expect(ctx.state.instructions).toBe(2);expect(ctx.h.errors).toEqual([]);
});
test('autonomie imposée lors du choix, même si le filtre est désactivé ensuite',async({page:p})=>{
 const ctx=await setup(p,{range:true,meters:6});
 await expect(p.locator('#rangeOnly')).toBeChecked();
 await p.locator('#rangeOnly').evaluate(el=>el.click());
 await launch(p);await expect(go(p)).toBeDisabled();
 await expect(notice(p)).toContainText('Portée imposée');
 await unchanged(p,ctx);
});
test('durée modifiée • horloge et accord spécifique avant le premier suivi, sans nouvel appel',async({page:p},info)=>{
 const ctx=await setup(p,{seconds:30});
 await launch(p);await expect(notice(p)).toBeFocused();
 await expect(notice(p)).toContainText('54 s');await expect(notice(p)).toContainText('24 s');
 await expect(go(p)).toHaveText('Démarrer avec cet accès');
 await shot(p,info,'temps');await unchanged(p,ctx);
 await go(p).press('Enter');await expect.poll(()=>watches(p)).toBe(1);
 await expect(notice(p)).toBeHidden();await fix(p,start);
 await expect(p.locator('#guidanceTargetTitle')).toContainText('Station');
 await p.locator('#guidanceClose').click();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);expect(ctx.state.instructions).toBe(1);expect(ctx.h.errors).toEqual([]);
});
test('accès initial inconnu, détail à examiner et retour sans changement',async({page:p},info)=>{
 const ctx=await setup(p,{missing:true});
 await launch(p);await expect(notice(p)).toContainText('Accès inconnu');
 await expect(go(p)).toHaveText('Démarrer avec cet accès');
 await enlargeText(p);await readingOverflow(p);await reachable(go(p));
 await shot(p,info,'agrandi');
 await unchanged(p,ctx);await review(p).click();await unchanged(p,ctx);
});
test('variante T2 • information revue après une minute, aucun départ automatique',async({page:p})=>{
 const ctx=await setup(p,{alt:true,seconds:10});
 await launch(p);await expect(notice(p)).toHaveAttribute('data-state','review');
 await p.clock.setFixedTime(new Date('2026-09-17T10:01:01Z'));
 await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(notice(p)).toHaveAttribute('data-state','expired');
 await expect(go(p)).toHaveText('Revérifier');await unchanged(p,ctx);
 await go(p).click();await expect(notice(p)).toHaveAttribute('data-state','review');
 await unchanged(p,ctx);expect(ctx.state.instructions).toBe(2);
 await go(p).click();await expect.poll(()=>watches(p)).toBe(1);expect(ctx.state.instructions).toBe(2);
});
test('remplacement de station et fermeture avant une réponse tardive',async({page:p})=>{
 const ctx=await setup(p,{two:true,seconds:15});
 await selectStop(p,'B');ctx.state.original=await p.locator('#selectedStop').textContent();
 let release;const delay=new Promise(resolve=>{release=resolve});
 let sent=0,done=false;
 ctx.h.control.reply=async r=>{
  const data=result(r.request().url(),ctx.state);sent++;await delay;
  try{await r.fulfill({json:data})}finally{done=true}
 };
 await p.locator('#guidanceOpen').click();await go(p).click();
 try{await expect.poll(()=>sent).toBe(1);await p.locator('#guidanceClose').click()}finally{release()}
 await expect.poll(()=>done).toBe(true);await unchanged(p,ctx);await expect(notice(p)).toBeHidden();
 ctx.h.control.reply=null;ctx.state.seconds=0;
 await launch(p);await expect.poll(()=>watches(p)).toBe(1);
 await expect(p.locator('#guidanceTargetName')).toContainText('Aire B');
 expect(ctx.h.errors).toEqual([]);
});
test('retour après masquage, nouvelle vérification et refus d’un accès éloigné',async({page:p})=>{
 const ctx=await setup(p,{seconds:10});
 await launch(p);await expect(notice(p)).toHaveAttribute('data-state','review');
 for(const hidden of [true,false])await p.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
 await expect(notice(p)).toHaveAttribute('data-state','expired');
 ctx.state.bad=true;await go(p).click();await expect.poll(()=>ctx.state.instructions).toBe(2);
 await expect(p.locator('#guidanceStatus')).toContainText('Accès aux étapes non confirmés');
 await unchanged(p,ctx);
});
