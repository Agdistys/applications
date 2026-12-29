import {test,expect} from '@playwright/test';
import {fixture,reply,road,start,end} from '../helpers/navigation.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const make=(id,n)=>({id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[45,5+n/1000],
 e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']});
const A=make('A',1),B=make('B',2),C=make('C',3),blank={results:[],total_count:0};
const full=()=>[A,...Array.from({length:99},(_,i)=>({...B,id:'D'+i,geom:[44,3]}))];
const batch=(total_count,...results)=>({total_count,results});
const more=p=>p.locator('#plannedMore'),point=p=>p.locator('#plannedPoint'),retry=p=>p.locator('#plannedRetry');
const compare=p=>p.locator('#continueStationsBtn'),notice=p=>p.locator('#plannedNotice');
const card=(p,id)=>p.locator('#stationCards [data-station="'+id+'"]');
const total=p=>p.locator('#testedCount');
async function snapshot(p,info,id,name){
 await p.locator('#'+id).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach('plan-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function run(p,{first=batch(3,A),second=blank,next=batch(3,B,C),ign=false,alternative=false}={}){
 const h=await fixture(p,{ign,routeReply:url=>{
  const data=reply(url);
  if(alternative&&data.waypoints.length===2)data.routes.push(road([start,[5.002,45.002],end]));
  return data;
 }});
 if(alternative){
  await p.locator('#routeChoices [data-route-choice="1"]').click();
  await p.locator('#routeChoiceConfirm').click();
 }
 h.before.route=await p.evaluate(()=>navTest.route());
 Object.assign(h,{prices:[],groups:[],next});
 await p.route('https://data.economie.gouv.fr/**',async r=>{
  const q=new URL(r.request().url()).searchParams;
  const i=Number(q.get('where').includes('5.005')),offset=Number(q.get('offset'));
  h.prices.push([i,offset,q.get('order_by'),q.get('limit')]);
  const res=h.prices.length>2?h.next:i?second:first;
  if(typeof res==='function')return res(r);
  if(!res)return r.abort();
  return r.fulfill({json:res});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  const nodes=new URL(r.request().url()).pathname.split('/').at(-1).split(';');
  const ids=nodes.slice(1,-1).map(pair=>Math.round((Number(pair.split(',')[0])-5)*1000));
  h.groups.push(ids);
  const distances=nodes.map((_,i)=>nodes.map((_,j)=>i===j?0:i===0?100*ids[j-1]||950:950));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(row=>row.map(d=>d/10))}});
 });
 await p.locator('#stationsBtn').click();
 await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await expect(p.locator('#stationSummary')).toBeVisible();
 h.initial=h.calls.length;
 return h;
}
async function intact(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route(),gps:gpsTest.watches.length}))).toEqual({...h.before,gps:0});
 expect(h.errors).toEqual([]);
}
async function read(p,action=more){
 await action(p).click();
 await expect(p.locator('#cancelStationsBtn')).toBeHidden();
}
test('STA-07 • avant départ, 100 fiches et deux autres, accès sur demande uniquement',async({page:p},info)=>{
 const h=await run(p,{first:batch(102,...full()),next:batch(102,B,C)});
 await expect(total(p)).toHaveText('1');await expect(p.locator('#plannedHint')).toContainText('100 sur 102');
 await snapshot(p,info,'plannedCollection','suite');await read(p);
 expect(h.prices.at(-1)).toEqual([0,100,'id asc','100']);expect(h.groups).toEqual([[1]]);
 await expect(p.locator('#stationCount')).toHaveText('3');await expect(compare(p)).toContainText('2 autres');
 await expect(notice(p)).toContainText('2 accès');await snapshot(p,info,'stationContinuation','comparer');
 await read(p,compare);await expect(total(p)).toHaveText('3');await expect(more(p)).toBeHidden();
 expect(h.groups).toEqual([[1],[2,3]]);expect(h.prices.length).toBe(3);await intact(p,h);await checkOverflow(p);
});
test('STA-06 • deux zones, la seconde est consultée seule',async({page:p},info)=>{
 const h=await run(p,{first:batch(2,A),second:batch(2,B),next:batch(2,C)});
 await point(p).selectOption('1');await snapshot(p,info,'plannedCollection','zones');await read(p);
 expect(h.prices.at(-1).slice(0,2)).toEqual([1,1]);await expect(point(p)).toBeHidden();
 await expect(p.locator('#plannedHint')).toContainText('Point 1');expect(h.groups).toEqual([[1,2]]);await intact(p,h);
});
test('ERR-04 • point manquant et point tronqué se reprennent séparément',async({page:p},info)=>{
 const h=await run(p,{first:batch(2,A),second:null,next:batch(2,A,B)});
 await expect(retry(p)).toBeVisible();await expect(more(p)).toBeVisible();
 await snapshot(p,info,'plannedCollection','reprise');
 await read(p,retry);await expect(retry(p)).toBeHidden();expect(h.prices.at(-1).slice(0,2)).toEqual([1,0]);
 h.next=batch(2,C);await read(p);expect(h.prices.at(-1).slice(0,2)).toEqual([0,1]);
 await read(p,compare);await expect(total(p)).toHaveText('3');expect(h.groups).toEqual([[1],[2,3]]);await intact(p,h);
});
test('ERR-04 • pas encore de station reçue, reprise du seul point manquant',async({page:p})=>{
 const h=await run(p,{first:blank,second:null,next:batch(1,B)});
 await expect(notice(p)).toContainText('incomplète');await expect(compare(p)).toBeHidden();
 await read(p,retry);await expect(p.locator('#stationCount')).toHaveText('1');
 expect(h.groups).toEqual([]);await read(p,compare);expect(h.groups).toEqual([[2]]);await intact(p,h);
});
test('STA-09 • nouveau prix, coût mis à jour sans redemander les accès',async({page:p})=>{
 const h=await run(p,{first:batch(1,A),second:null,next:batch(2,{...A,e10_prix:1.5,e10_maj:'2026-09-17T09:30:00Z'},B)});
 await expect(p.locator('#liters')).toHaveValue('40');
 await read(p,retry);await expect(card(p,'A')).toContainText('1,500');await expect(card(p,'A')).toContainText('Achat 60,00');
 await read(p,compare);expect(h.groups).toEqual([[1],[2]]);await intact(p,h);
});
test('STA-09 • rupture et numéros stables après retrait',async({page:p})=>{
 const h=await run(p,{first:batch(2,A,B),second:null,next:batch(2,{...A,e10_rupture_type:'temporaire'},C)});
 await read(p,retry);await expect(card(p,'A')).toHaveCount(0);await expect(card(p,'B')).toContainText('Point 2');
 await read(p,compare);await expect(card(p,'C')).toContainText('Point 3');expect(h.groups).toEqual([[1,2],[3]]);await intact(p,h);
});
test('STA-05 • un déplacement de pompe impose un nouveau contrôle',async({page:p})=>{
 const h=await run(p,{first:batch(1,A),second:null,next:batch(1,{...A,geom:[45,5.004]})});
 await read(p,retry);await expect(total(p)).toHaveText('0');await expect(card(p,'A')).toHaveCount(0);
 await read(p,compare);await expect(total(p)).toHaveText('1');expect(h.groups).toEqual([[1],[4]]);await intact(p,h);
});
test('STA-06 • service impératif conservé, donnée absente exclue',async({page:p})=>{
 const h=await run(p,{next:batch(3,{...B,services_service:null},C)});
 await p.locator('#stationFilters summary').first().click();await p.locator('[data-service]').first().check();
 await read(p);await read(p,compare);await expect(total(p)).toHaveText('3');
 await expect(card(p,'B')).toHaveCount(0);await expect(card(p,'C')).toBeVisible();await intact(p,h);
});
test('ERR-05 • limite du service, conserver la possibilité de comparer les fiches reçues',async({page:p})=>{
 const h=await run(p,{first:batch(4,A),next:batch(4,B)});
 await read(p);h.next=r=>r.fulfill({status:429,headers:{'retry-after':'90','access-control-expose-headers':'Retry-After'},json:{}});
 await read(p);await expect(more(p)).toBeDisabled();await expect(p.locator('#plannedWait')).toContainText('Limite');
 await read(p,compare);await expect(total(p)).toHaveText('2');expect(h.prices.length).toBe(4);await intact(p,h);
});
test('ERR-02 • erreur réseau sur la suite puis reprise au même endroit',async({page:p})=>{
 const h=await run(p,{next:null});
 await read(p);await expect(notice(p)).toContainText('conservés');await expect(card(p,'A')).toBeVisible();
 h.next=batch(3,B,C);await read(p);
 expect(h.prices.slice(2).map(row=>row[1])).toEqual([1,1]);expect(h.groups).toEqual([[1]]);await intact(p,h);
});
test('ERR-04 • répétition de page, arrêt des demandes',async({page:p})=>{
 const h=await run(p,{next:batch(3,A)});
 await read(p);await expect(more(p)).toBeHidden();await expect(notice(p)).toContainText('déjà reçus');
 await expect(total(p)).toHaveText('1');await intact(p,h);
});
for(const cancel of [true,false])test('ERR-01 • ignorer les données tardives après '+(cancel?'annulation':'changement de zone'),async({page:p})=>{
 let finish;const hold=new Promise(resolve=>finish=resolve);
 const h=await run(p,{next:async r=>{await hold;await r.fulfill({json:batch(3,B,C)}).catch(()=>{})}});
 await more(p).click();await expect.poll(()=>h.prices.length).toBe(3);
 if(cancel)await p.locator('#plannedCancel').click();
 else await p.locator('#stationRadiusKm').evaluate(el=>{el.value='4';el.dispatchEvent(new Event('input',{bubbles:true}))});
 finish();await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await expect(card(p,'B')).toHaveCount(0);expect(h.groups).toEqual([[1]]);
 if(cancel){await expect(total(p)).toHaveText('1');await expect(more(p)).toBeEnabled()}
 else await expect(p.locator('#stationSummary')).toBeHidden();
 await intact(p,h);
});
test('STA-07 • variante choisie, un accès par demande et aucune matrice',async({page:p})=>{
 const h=await run(p,{alternative:true,first:batch(3,{...A,geom:[45.002,5.002]}),next:batch(3,{...B,geom:[45.004,5.004]},C)});
 await read(p);expect(h.calls.length).toBe(h.initial);await expect(compare(p)).toContainText('1 autre');
 await read(p,compare);expect(h.calls.length).toBe(h.initial+1);expect(h.groups).toEqual([]);
 await expect(p.locator('#variantCheckNote')).toContainText('T2');await intact(p,h);
});
test('STA-05 • IGN avec exclusions, aucune nouvelle requête routière à la lecture',async({page:p})=>{
 const h=await run(p,{ign:true,first:batch(2,A),next:batch(2,B)});
 await read(p);expect(h.calls.length).toBe(h.initial);await read(p,compare);
 expect(h.calls.length).toBe(h.initial+1);expect(h.groups).toEqual([]);await intact(p,h);
});
for(const changed of [true,false])test('STA-06 • arrêt confirmé '+(changed?'à revoir après rupture':'conservé lors de la lecture'),async({page:p})=>{
 const h=await run(p,{first:batch(1,A),second:null,next:batch(2,changed?{...A,e10_rupture_type:'temporaire'}:A,B)});
 await p.locator('[data-select="A"]').click();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toBeVisible();
 await read(p,retry);
 if(changed){await expect(p.locator('#selectedStop')).toBeHidden();await expect(notice(p)).toContainText('Arrêt retiré')}
 else await expect(p.locator('#selectedStop')).toContainText('Station A');
 await intact(p,h);
});
test('STA-07 • zoom texte, cibles tactiles et consultation au clavier',async({page:p},info)=>{
 const h=await run(p,{first:batch(2,A),second:batch(2,B),next:batch(2,C)});
 await p.setViewportSize(readingSizes[info.project.name]);await enlargeText(p);
 await readingOverflow(p);await target44(point(p));await target44(more(p));await reachable(more(p));
 await more(p).press('Enter');await expect(compare(p)).toBeVisible();await intact(p,h);
});
