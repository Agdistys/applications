import {test,expect} from '@playwright/test';
import {fixture,watches,reply} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';
import {key,reverse,ids,card,row,setup,intact} from '../helpers/compared-stations.mjs';

const before=(p,id)=>p.locator('[data-station=S'+id+']');
const list=p=>p.locator('#stationCards article').evaluateAll(cards=>cards.map(c=>c.dataset.station));
const order=p=>p.locator('#stationListMode');
const direction=p=>p.locator('#stationOrderDirection');
const item=(p,id)=>p.locator('#guidanceFuelCards article').filter({has:card(p,id)});
const equals=el=>el.locator('.station-ties');
const pair=()=>[row('A',5.003,1.52),row('B',5.00301,1.52)];
async function shot(p,info,anchor,name){
 if(!['mobile-390','desktop-1440'].includes(info.project.name))return;
 await anchor.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach('egalite-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function prepare(p,{count=2,archives=false,leaflet=false}={}){
 const h=await fixture(p,{leaflet});
 h.queries=0;h.groups=0;
 const rows=Array.from({length:count},(_,i)=>({
  id:'S'+(i+1),adresse:'Aire '+(i+1),ville:'Test',cp:'38000',geom:[45,5+(i+1)/10000],
  services_service:i%2?[]:['Toilettes'],horaires_automate_24_24:'Oui',e10_prix:1.55,
  e10_maj:archives&&i>=2?'2026-08-01T10:00:00Z':'2026-09-17T09:00:00Z'
 }));
 await p.route('https://data.economie.gouv.fr/**',r=>{h.queries++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  const points=new URL(r.request().url()).pathname.split('/').at(-1).split(';');
  const times=points.slice(1,-1).map(pt=>Math.round((Number(pt.split(',')[0])-5)*10000)===2?20:60);
  const distances=points.map((_,i)=>points.map((_,j)=>i===j?0:i===0&&j<points.length-1?250:950));
  const durations=points.map((_,i)=>points.map((_,j)=>i===j?0:i===0?(times[j-1]??95):120-(times[i-1]??0)));
  h.groups++;return r.fulfill({json:{code:'Ok',distances,durations}});
 });
 await p.locator('#stationsBtn').click();await expect(p.locator('#testedCount')).toHaveText(String(Math.min(count,20)));
 await p.locator('#jumpStationResult').click();h.saved={calls:h.calls.length,queries:h.queries};
 return h;
}
async function noNewSearch(p,h,groups=1){
 expect(h.groups).toBe(groups);expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
 expect(h.saved).toEqual({calls:h.calls.length,queries:h.queries});
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
test('CAL-11 • à même distance de départ, préférer les 20 secondes aux 60 secondes',async({page:p},info)=>{
 const h=await prepare(p,{leaflet:true});
 expect(await list(p)).toEqual(['S2','S1']);
 await expect(before(p,2)).toContainText('20 s de conduite');
 await expect(before(p,1)).toContainText('1 min de conduite');
 await expect(p.locator('#mapStationCount')).toHaveText('2');
 await expect(before(p,1).locator('.result-badge')).toHaveCount(3);
 await expect(equals(before(p,1))).toHaveText('2 ex æquo par critère');
 await shot(p,info,before(p,2),'depart');
 await p.locator('#stationOrderToggle').click();
 for(const mode of ['all','cost','price','detour']){
  await order(p).selectOption(mode);await direction(p).click();
  expect(await list(p)).toEqual(['S2','S1']);
  await expect(equals(before(p,2))).toHaveCount(1);
 }
 await checkOverflow(p);await noNewSearch(p,h);
});
test('T15 • le filtre retire la mention, garde les trois badges et le numéro',async({page:p})=>{
 const h=await prepare(p);const index=await before(p,1).locator('.station-index').textContent();
 await p.locator('#stationFilters summary').click();await p.locator('[data-service]').first().check();
 await expect(p.locator('#stationCards article')).toHaveCount(1);
 await expect(equals(before(p,1))).toHaveCount(0);await expect(before(p,1).locator('.result-badge')).toHaveCount(3);
 await p.locator('#resetStationFilters').click();
 await expect(equals(before(p,1))).toHaveText('2 ex æquo par critère');
 await expect(before(p,1).locator('.station-index')).toHaveText(index);await noNewSearch(p,h);
});
test('avant départ • égalités sur plusieurs groupes et pages, sans doublons',async({page:p})=>{
 const h=await prepare(p,{count:22});await order(p).selectOption('all');
 await expect(equals(before(p,2))).toContainText('20 ex æquo');
 await p.locator('#continueStationsBtn').click();await expect(p.locator('#testedCount')).toHaveText('22');
 await expect(equals(before(p,2))).toContainText('22 ex æquo');
 const first=await list(p);expect(first).toHaveLength(20);expect(first[0]).toBe('S2');
 await p.locator('[data-station-pagination=top] [data-station-page=next]').click();
 expect(new Set([...first,...await list(p)]).size).toBe(22);
 await expect(p.locator('#stationCards .station-ties')).toHaveText(['22 ex æquo par critère','22 ex æquo par critère']);
 await noNewSearch(p,h,2);
});
test('archives • prix anciens consultables sans badge ni égalité',async({page:p})=>{
 const h=await prepare(p,{count:4,archives:true});
 await expect(equals(before(p,2))).toContainText('2 ex æquo');
 await p.locator('#stationPriceView').selectOption('old');
 await expect(p.locator('#stationCards article')).toHaveCount(2);
 await expect(p.locator('#stationCards .station-ties,#stationCards .result-badge')).toHaveCount(0);
 await noNewSearch(p,h);
});
test('T16 • ex æquo sur la fiche et les raccourcis, clavier et tri inverse',async({page:p},info)=>{
 const h=await setup(p,{rows:pair()});
 await expect(equals(item(p,'A'))).toHaveText('2 ex æquo par critère');
 await expect(item(p,'B').locator('.badge')).toHaveCount(3);
 await key(p).selectOption('price');await reverse(p).click();
 await p.locator('#fuelOrderLeaders summary').click();
 const b=p.locator('[data-order-station=B]');
 await expect(equals(b)).toHaveText('2 ex æquo par critère');
 await checkAccessibility(p,info,'conseils');await b.press('Enter');
 await expect(p.locator('#guidanceFuelCards article:focus')).toContainText('Aire B');
 await shot(p,info,item(p,'B'),'conseil');await checkOverflow(p);await intact(h);
});
test('carte • le groupe de deux points conserve les deux identités',async({page:p},info)=>{
 const h=await setup(p,{leaflet:true,rows:pair()});
 const group=p.locator('#guidanceFuelMap .fuel-pin-group:not(.fuel-pin-hidden)');
 await expect(group).toHaveText('×2');await group.press('Enter');
 const b=p.locator('[data-fuel-point=B]');await expect(equals(b)).toContainText('2 ex æquo');
 await expect(p.locator('[data-fuel-point]')).toHaveCount(2);await shot(p,info,b,'carte');
 await b.click();await expect(p.locator('#guidanceFuelChoiceBody')).toContainText('Aire B');
 await p.locator('#guidanceFuelBack').click();await expect(b).toBeFocused();await intact(h);
});
test('guidage • égalités partielles, recherche locale et expiration',async({page:p})=>{
 const h=await setup(p,{rows:[...pair(),row('C',5.001,1.52)]});
 await expect(equals(item(p,'A'))).toHaveText('Ex æquo · Compromis (3) · Pompe (3) · Rapide (2)');
 await p.locator('#fuelFindText').fill('Aire B');expect(await ids(p)).toEqual(['B']);
 await expect(equals(item(p,'B'))).toContainText('Pompe (3)');
 await p.locator('#fuelFindReset').click();expect(await ids(p)).toHaveLength(3);
 await p.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(p.locator('#guidanceFuelCards')).toBeEmpty();
 await expect(p.locator('#fuelOrderShortcuts .station-ties')).toHaveCount(0);await intact(h);
});
test('guidage • groupe suivant, mise à jour des gagnantes sans perdre la station choisie',async({page:p})=>{
 const rows=Array.from({length:22},(_,i)=>row('S'+i,5.0001+i*.0002,i<20?1.55:1.42));
 const h=await setup(p,{rows});await expect(item(p,'S0').locator('.badge')).toHaveCount(3);
 await card(p,'S0').click();await p.locator('#guidanceFuelMore').click();
 await expect(card(p,'S21')).toBeVisible();await expect(item(p,'S0').locator('.badge')).toHaveText(['Rapide']);
 await expect(equals(item(p,'S21'))).toContainText('Pompe (2)');await expect(equals(item(p,'S0'))).toContainText('22 ex æquo');
 await expect(p.locator('#guidanceFuelChoiceBody')).toContainText('Aire S0');
 expect((await h.snapshot()).gets).toBe(1);expect(h.errors).toEqual([]);
});
test('lecture agrandie • badges et égalités restent accessibles au clavier',async({page:p},info)=>{
 const h=await setup(p,{rows:[...pair(),row('C',5.001,1.52)]});
 await enlargeText(p);await p.locator('#fuelOrderLeaders summary').click();
 const b=p.locator('[data-order-station=B]');await reachable(b);
 await readingOverflow(p);await b.press('Enter');await readingOverflow(p);await intact(h);
});
test('guidage • deux accès à 236 m se départagent par le temps affiché',async({page:p})=>{
 const h=await setup(p,{rows:pair(),configure:async page=>{
  await page.route('https://router.project-osrm.org/route/v1/driving/**',async request=>{
   const data=reply(request.request().url()),route=data.routes[0];
   if(route.legs.length===2){
    const leg=route.legs[0],distance=236-leg.distance;
    const time=leg.end==='5.003,45'?45:25;
    leg.steps[0].distance+=distance;leg.distance+=distance;route.distance+=distance;
    leg.steps[0].duration+=time-leg.duration;route.duration+=time-leg.duration;leg.duration=time;
   }
   await request.fulfill({json:data});
  });
 }});
 expect(await ids(p)).toEqual(['B','A']);
 await expect(item(p,'B')).toContainText('236 m · 25 s');
 await expect(item(p,'A')).toContainText('236 m · 45 s');
 await reverse(p).click();expect(await ids(p)).toEqual(['B','A']);
 await intact(h);
});
