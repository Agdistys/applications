import {test,expect} from '@playwright/test';
import {fixture,reply,road,start,end} from '../helpers/navigation.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const make=(id,n)=>({id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[45,5+n/1000],
 e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']});
const A=make('A',1),B=make('B',2),C=make('C',3),blank={results:[],total_count:0};
const D=make('D',4);
const batch=(total_count,...results)=>({total_count,results});
const more=p=>p.locator('#plannedMore'),group=p=>p.locator('#plannedGroup'),pass=p=>p.locator('#plannedPass');
const block=p=>p.locator('#plannedBlock'),status=p=>p.locator('#fuelStatus');
const compare=p=>p.locator('#continueStationsBtn'),area=p=>p.locator('#plannedAccess');
const card=(p,id)=>p.locator('#stationCards [data-station="'+id+'"]');
const total=p=>p.locator('#testedCount');
async function snapshot(p,info,id,name){
 await p.locator('#'+id).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach('acces-plan-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function run(p,{first=batch(3,A,B,C),second=blank,next=blank,ign=false,alternative=false,size=0,problem=null}={}){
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
 Object.assign(h,{prices:[],groups:[],next,problem});
 if(size){
  await p.locator('#samplingOptions > summary').click();
  await group(p).selectOption(String(size));
  await p.locator('#samplingOptions > summary').click();
 }
 if(ign||alternative){
  h.control.reply=r=>{
   const url=r.request().url();
   if(h.problem==='B'&&url.includes('5.002'))return r.abort();
   return r.fulfill({json:reply(url)});
  };
 }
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
  const durations=distances.map(row=>row.map(d=>d/10));
  if(typeof h.problem==='function')return h.problem(r);
  if(h.problem==='network')return r.abort();
  if(h.problem==='limited')return r.fulfill({status:429,headers:{'retry-after':'90','access-control-expose-headers':'Retry-After'},json:{}});
  if(h.problem==='invalid')return r.fulfill({json:{code:'Ok',distances:[],durations:[]}});
  const i=ids.indexOf(2)+1;
  if(i&&h.problem==='partial')durations[0][i]=null;
  if(i&&h.problem==='absent')distances[0][i]=durations[0][i]=null;
  return r.fulfill({json:{code:'Ok',distances,durations}});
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
async function read(p,action=compare){
 await action(p).click();
 await expect(p.locator('#cancelStationsBtn')).toBeHidden();
}
test('STA-07 • réglage avant départ puis modification sans nouvelle collecte',async({page:p},info)=>{
 const h=await run(p,{size:1,first:batch(4,A,B,C,D)});
 expect(h.groups).toEqual([[1]]);await expect(total(p)).toHaveText('1');
 await group(p).selectOption('2');await expect(compare(p)).toContainText('2 autres');
 await snapshot(p,info,'plannedAccess','taille');expect(h.groups).toEqual([[1]]);
 await read(p);await expect(total(p)).toHaveText('3');await expect(compare(p)).toContainText('1 autre');
 await read(p);await expect(total(p)).toHaveText('4');await expect(area(p)).toBeHidden();
 expect(h.groups).toEqual([[1],[2,3],[4]]);expect(h.prices.length).toBe(2);await intact(p,h);
});
test('ERR-04 • échec du groupe, reprise réduite et aucun accès déduit',async({page:p},info)=>{
 const h=await run(p,{problem:'invalid'});
 await expect(status(p)).toContainText('non concluant');await expect(block(p)).toContainText('incomplète');
 await expect(total(p)).toHaveText('0');await expect(compare(p)).toContainText('3 stations');
 await expect(p.locator('#stationResultReadout')).toContainText('Accès en attente');await expect(p.locator('#stationFilterStatus')).toBeHidden();
 await group(p).selectOption('1');await expect(compare(p)).toContainText('Réessayer cette station');
 await snapshot(p,info,'plannedAccess','incident');h.problem=null;await read(p);
 await expect(total(p)).toHaveText('1');await expect(block(p)).toBeHidden();
 await group(p).selectOption('20');await read(p);
 expect(h.groups).toEqual([[1,2,3],[1],[2,3]]);expect(h.prices.length).toBe(2);await intact(p,h);
});
test('STA-05 • conserver A, passer à C, puis revenir à B sans renuméroter',async({page:p},info)=>{
 const h=await run(p,{size:1});h.problem='network';await read(p);
 await expect(block(p)).toContainText('Station B');await expect(total(p)).toHaveText('1');
 await expect(card(p,'B')).toHaveCount(0);await expect(pass(p)).toBeVisible();
 h.problem=null;await read(p,pass);await expect(card(p,'C')).toContainText('Point 2');
 await expect(block(p)).toContainText('Station B');await expect(pass(p)).toBeHidden();
 await snapshot(p,info,'plannedAccess','report');await read(p);
 await expect(card(p,'B')).toContainText('Point 3');await expect(card(p,'A')).toContainText('Point 1');
 await expect(total(p)).toHaveText('3');expect(h.groups).toEqual([[1],[2],[3],[2]]);
 expect(h.prices.length).toBe(2);await intact(p,h);await checkOverflow(p);
});
test('ERR-04 • une cellule manque pour B, A et C restent comparables et B attend',async({page:p})=>{
 const h=await run(p,{problem:'partial'});
 await expect(total(p)).toHaveText('2');await expect(status(p)).toContainText('Réponse routière incomplète');
 await expect(status(p)).not.toContainText('sans accès calculable');await expect(card(p,'C')).toContainText('Point 2');
 await expect(card(p,'B')).toHaveCount(0);await expect(block(p)).toContainText('Station B');
 h.problem=null;await read(p);expect(h.groups).toEqual([[1,2,3],[2]]);
 await expect(total(p)).toHaveText('3');await expect(area(p)).toBeHidden();await intact(p,h);
});
test('STA-05 • absence explicite d’accès, aucune relance proposée pour B',async({page:p})=>{
 const h=await run(p,{problem:'absent'});await expect(total(p)).toHaveText('2');
 await expect(status(p)).toContainText('sans accès calculable');await expect(block(p)).toBeHidden();
 await expect(area(p)).toBeHidden();await expect(card(p,'B')).toHaveCount(0);await intact(p,h);
});
test('ERR-05 • le délai de routage bloque les deux actions sans bloquer la collecte',async({page:p})=>{
 const h=await run(p,{size:1,first:batch(4,A,B,C),next:batch(4,D)});
 h.problem='limited';await read(p);
 await expect(p.locator('#plannedRouteWait')).toContainText('Limite');await expect(pass(p)).toBeDisabled();
 await expect(compare(p)).toBeDisabled();await compare(p).dispatchEvent('click');await pass(p).dispatchEvent('click');
 await read(p,more);await expect(p.locator('#stationCount')).toHaveText('4');
 await expect(compare(p)).toBeDisabled();expect(h.groups).toEqual([[1],[2]]);
 await p.evaluate(()=>{const yes=performance.now.bind(performance);performance.now=()=>yes()+95000});
 await expect(compare(p)).toBeEnabled();expect(h.groups).toEqual([[1],[2]]);
 h.problem=null;await read(p);expect(h.groups).toEqual([[1],[2],[2]]);await intact(p,h);
});
test('ERR-02 • retour du réseau sans relance automatique',async({page:p})=>{
 const h=await run(p,{problem:'network'});
 await p.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:false});window.dispatchEvent(new Event('offline'))});
 await expect(compare(p)).toBeDisabled();await expect(pass(p)).toBeDisabled();
 await p.evaluate(()=>{Object.defineProperty(navigator,'onLine',{configurable:true,value:true});window.dispatchEvent(new Event('online'))});
 await expect(compare(p)).toBeEnabled();expect(h.groups).toHaveLength(1);
 h.problem=null;await read(p,pass);expect(h.groups).toEqual([[1,2,3],[2]]);await intact(p,h);
});
test('STA-04 • page supplémentaire, garder la station reportée en dernier',async({page:p})=>{
 const h=await run(p,{size:1,first:batch(4,A,B,C),next:batch(4,D)});
 h.problem='network';await read(p);h.problem=null;await read(p,pass);
 await read(p,more);await expect(compare(p)).toContainText('1 autre');await read(p);
 await expect(card(p,'D')).toContainText('Point 3');await expect(block(p)).toContainText('Station B');
 await read(p);expect(h.groups).toEqual([[1],[2],[3],[4],[2]]);expect(h.prices.length).toBe(3);await intact(p,h);
});
test('STA-09 • une rupture retire la station en attente, aucun accès obsolète',async({page:p})=>{
 const h=await run(p,{size:1,first:batch(5,A,B,C),next:batch(5,{...B,e10_rupture_type:'temporaire'},D)});
 h.problem='network';await read(p);h.problem=null;await read(p,pass);await read(p,more);
 await expect(block(p)).toBeHidden();await read(p);await expect(area(p)).toBeHidden();
 expect(h.groups).toEqual([[1],[2],[3],[4]]);await expect(card(p,'B')).toHaveCount(0);await intact(p,h);
});
test('ERR-04 • deux reports, revenir à chacun sans boucle',async({page:p})=>{
 const h=await run(p,{size:1,problem:'network'});await read(p,pass);h.problem=null;await read(p,pass);
 await expect(total(p)).toHaveText('1');await expect(block(p)).toContainText('2 stations reportées');
 await read(p,pass);await expect(card(p,'B')).toContainText('Point 2');await read(p);
 expect(h.groups).toEqual([[1],[2],[3],[2],[1]]);await expect(area(p)).toBeHidden();await intact(p,h);
});
test('STA-07 • IGN, conserver le premier accès quand le deuxième échoue',async({page:p})=>{
 const h=await run(p,{ign:true,problem:'B'});
 await expect(block(p)).toContainText('Station B');await expect(total(p)).toHaveText('1');h.problem=null;
 await read(p,pass);await expect(card(p,'C')).toBeVisible();await read(p);
 expect(h.groups).toEqual([]);expect(h.calls.length).toBe(h.initial+2);await expect(total(p)).toHaveText('3');await intact(p,h);
});
test('STA-07 • variante choisie, un seul accès par demande même si le réglage initial était vingt',async({page:p})=>{
 const h=await run(p,{first:batch(3,{...A,geom:[45.002,5.002]},B,C),alternative:true});
 await expect(group(p)).toBeHidden();await expect(compare(p)).toContainText('1 autre');await read(p);
 expect(h.calls.length).toBe(h.initial+1);expect(h.groups).toEqual([]);await intact(p,h);
});
for(const cancel of [true,false])test('ERR-01 • ignorer les données tardives après '+(cancel?'arrêt du calcul':'changement de carburant'),async({page:p})=>{
 const h=await run(p,{size:1});let finish;const hold=new Promise(resolve=>finish=resolve);
 h.problem=async r=>{await hold;await r.abort().catch(()=>{})};
 await compare(p).click();await expect.poll(()=>h.groups.length).toBe(2);
 if(cancel)await p.locator('#plannedAccessCancel').click();
 else await p.locator('#fuel').evaluate(el=>{el.value='E85';el.dispatchEvent(new Event('input',{bubbles:true}))});
 finish();await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 if(cancel){
  await expect(total(p)).toHaveText('1');await expect(block(p)).toContainText('interrompue');
  h.problem=null;await read(p);await expect(total(p)).toHaveText('2');
 }else await expect(p.locator('#stationSummary')).toBeHidden();
 await intact(p,h);
});
test('STA-11 • conserver la confirmation et les numéros après la reprise',async({page:p})=>{
 const h=await run(p,{size:1});await p.locator('[data-select="A"]').click();await p.locator('#stationPreviewConfirm').click();
 h.problem='network';await read(p);h.problem=null;await read(p,pass);await read(p);
 await expect(p.locator('#selectedStop')).toContainText('Station A');
 await expect(card(p,'A')).toContainText('Point 1');await expect(p.locator('[data-select="A"]')).toHaveAttribute('aria-pressed','true');
 await intact(p,h);
});
test('STA-07 • contrôle au clavier et grandes lettres',async({page:p},info)=>{
 const h=await run(p,{problem:'network'});await p.setViewportSize(readingSizes[info.project.name]);await enlargeText(p);
 await readingOverflow(p);for(const el of [pass(p),compare(p),group(p)]){await target44(el);await reachable(el)}
 h.problem=null;await pass(p).press('Enter');await expect(total(p)).toHaveText('1');await intact(p,h);
});
