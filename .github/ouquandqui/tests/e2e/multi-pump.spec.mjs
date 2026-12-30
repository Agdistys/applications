import {test,expect} from '@playwright/test';
import {fixture,watches,reply,fix,road} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,readingSizes} from '../helpers/reading-layout.mjs';
import fs from 'node:fs/promises';
import {point} from '../helpers/close-roads.mjs';
import {enter,sample,access,address} from '../helpers/recessed-station.mjs';
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
async function prepare(p,h,{count=2,manual='1.61',unknown=false,initial='20',capacity='60',first='10',reserve='11.5',cons='7.25',rowsOverride=null}={}){
 h.requests=[];h.records=new Map();let list=0;
 const rows=rowsOverride||Array.from({length:count},(_,i)=>row(101+i));
 for(const item of rows)h.records.set(item.id,fresh(Number(item.id)));
 await p.evaluate(()=>{gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>{gpsTest.gets++}});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  const u=new URL(r.request().url()),where=u.searchParams.get('where')||'';
  if(where.includes('within_distance')){list++;return r.fulfill({json:replyFor(...rows)})}
  const id=where.slice(3);h.requests.push(u);
  return h.handle?h.handle(r,id):r.fulfill({json:replyFor(h.records.get(id))});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  const distances=Array.from({length:count+2},(_,i)=>Array.from({length:count+2},(_,j)=>Math.abs(i-j)*220));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(a=>a.map(v=>v/10))}});
 });
 await p.locator('#stationsBtn').click();await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await p.locator('#multiOpen').click();
 for(let i=0;i<count;i++){
  await p.locator('#multiCandidate').selectOption(String(101+i));await p.locator('#multiAdd').click();
  if(!unknown||i!==1)await p.locator('#multiLiters'+(i+1)).fill(i===0?first:'10');
  await p.locator('#multiPause'+(i+1)).fill('5');
 }
 await p.locator('#multiInitial').fill(initial);await p.locator('#multiCapacity').fill(capacity);await p.locator('#multiReserve').fill(reserve);
 await p.locator('#multiCons').fill(cons);
 await p.locator('#multiPrice').fill(manual);
 await p.locator('#multiCalculate').click();await expect(p.locator('#multiPreview')).toBeVisible();
 await p.locator('#multiAccept').check();await p.locator('#multiConfirm').click();await expect(p.locator('#multiConfirmed')).toBeVisible();
 await p.locator('#multiOpeningOpen').click();
 h.startCount=h.calls.length;h.initial=await p.evaluate(()=>JSON.stringify({...localStorage}));h.lists=()=>list;h.before=list;
 expect(h.requests).toHaveLength(0);return h;
}
async function requestCheck(p){
 await p.locator('#multiVerify').click();
 await expect(p.locator('#multiOpeningApply')).toBeVisible();
}
async function accept(p){
 await p.locator('#multiOpeningApply').click();await expect(p.locator('#multiMessage')).toContainText('Informations de stations conservées');
}
async function adopt(p){
 await p.locator('#multiAdoptOpen').click();await p.locator('#multiAdoptAccept').check();await p.locator('#multiAdoptConfirm').click();
 await expect(p.locator('#multiActiveBody')).toBeVisible();await expect(p.locator('#multiDialog')).toBeHidden();
}
const proposal=p=>p.locator('#multiOpeningProposal [data-pump-summary]');
const confirmed=p=>p.locator('#multiConfirmedBody [data-pump-summary]');
const drive=p=>p.locator('[data-multi-active="guidance"]');
async function unmodified(p,h){
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.initial);
 expect([h.calls.length,h.lists(),await watches(p),await p.evaluate(()=>gpsTest.gets)]).toEqual([h.startCount,h.before,0,0]);expect(h.errors).toEqual([]);
}
const setup=async(p,opts={})=>prepare(p,await fixture(p,{ign:!!opts.ign}),opts);
async function capture(p,t,element,name){
 await element.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
 await t.attach('plein-etapes-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function exported(p){
 const download=p.waitForEvent('download');await p.locator('#multiJson').click();
 return JSON.parse(await fs.readFile(await(await download).path(),'utf8')).entries[0];
}

const pump=p=>p.locator('#guidancePumpOpen'),next=p=>p.locator('#guidanceContinue');
const range=(p,key)=>p.locator('#guidanceRange'+key);
const fill=(p,key='')=>p.locator('#guidanceFill'+key);
const stationPoint=id=>[...row(id).geom].reverse();
async function reachStation(p,id=101,seconds=10){
 await fix(p,stationPoint(id),{speed:0,seconds});
 await fix(p,stationPoint(id),{speed:0,seconds:seconds+3});
 await expect(next(p)).toBeVisible({timeout:4200});
}
async function runGuidance(p,h){
 await adopt(p);await drive(p).click();await p.locator('#guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(1);h.departure=h.calls.length;
}
async function firstStop(p,opts={}){
 const h=await setup(p,opts);await runGuidance(p,h);await reachStation(p);return h;
}
async function startNote(p,value='',mode='liters'){
 await pump(p).click();await expect(range(p,'Amount')).toHaveValue('');
 await range(p,'Mode').selectOption(mode);if(value!=='')await range(p,'Amount').fill(value);
}
async function untouched(p,h,n=1){
 expect(h.errors).toEqual([]);expect(h.calls.length).toBe(h.departure);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
 expect(await watches(p)).toBe(n);expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.initial);
}
test('AUT-01 • rappel des litres prévus, niveau volontaire et portée déclarée',async({page:p},t)=>{
 const h=await firstStop(p);await startNote(p);await expect(fill(p,'Plan')).toContainText('Achat prévu ici · 10 L');
 await expect(range(p,'Cons')).toHaveValue('7.25');await expect(range(p,'Reserve')).toHaveValue('11.5');
 await expect(fill(p,'Result')).toContainText('Saisir');await expect(fill(p,'Distance')).toContainText('Station 102');
 await range(p,'Amount').fill('5');await expect(fill(p,'Result')).toContainText('Marge estimée');
 await expect(fill(p,'Result')).toContainText('Écart');await capture(p,t,range(p,'Title'),'niveau');await checkOverflow(p);await untouched(p,h);
});
test('ARR-06 • itinéraire IGN et trois arrêts, dernière station vers la destination',async({page:p},t)=>{
 const h=await firstStop(p,{count:3,ign:true});
 for(const id of [102,103]){
  await next(p).click();await fix(p,stationPoint(id-1),{seconds:(id-101)*16,speed:0});
  await reachStation(p,id,(id-101)*16+9);
 }
 await startNote(p,'0','km');await expect(fill(p,'Distance')).toContainText('Arrivée publique');
 await expect(fill(p,'Result')).toContainText('insuffisante');await capture(p,t,range(p,'Title'),'arrivee');await untouched(p,h,3);
});
test('AUT-01 • zéro est distinct de la valeur absente',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'0');
 await expect(fill(p,'Result')).toContainText('insuffisante');await expect(fill(p,'Result')).toContainText('190 m');
 await range(p,'Amount').fill('');await expect(fill(p,'Result')).toContainText('Saisir');
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeVisible();await untouched(p,h);
});
test('AUT-02 • kilomètres, changement d’unité, aucune conversion implicite',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'200','km');await expect(fill(p,'Result')).toContainText('Marge estimée');
 await expect(fill(p,'Result')).not.toContainText('Écart');await range(p,'Mode').selectOption('liters');
 await expect(range(p,'Amount')).toHaveValue('');await expect(fill(p,'Result')).not.toContainText('Marge estimée');
 await range(p,'Amount').fill('3');await expect(fill(p,'Result')).toContainText('Écart');await untouched(p,h);
});
test('AUT-03 • seuil de réserve, consommation et portée changent ensemble',async({page:p},t)=>{
 const h=await firstStop(p,{reserve:'0'});await startNote(p,'1');await expect(fill(p,'Result')).toContainText('Marge estimée');
 await range(p,'Reserve').fill('9');await range(p,'Cons').fill('11');await expect(fill(p,'Result')).toContainText('entamer');
 await capture(p,t,range(p,'Title'),'reserve');await range(p,'Reserve').fill('10');await expect(fill(p,'Result')).toContainText('déjà entamée');
 await range(p,'Cons').fill('');await expect(fill(p,'Result')).toContainText('Saisir');await untouched(p,h);
});
test('AUT-02 • litres dépassant la capacité, sans sollicitation du GPS',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'61');await expect(fill(p,'Result')).toContainText('capacité déclarée de 60 L');
 await range(p,'Save').click();await expect(range(p,'Note')).toContainText('capacité déclarée');
 await range(p,'Amount').fill('60');await expect(range(p,'Note')).not.toContainText('supérieur');await expect(fill(p,'Result')).toContainText('Marge estimée');await untouched(p,h);
});
test('AUT-01 • niveau de départ absent, aucune projection de niveau après achat',async({page:p})=>{
 const h=await firstStop(p,{initial:'',first:'40'});await startNote(p);
 await expect(fill(p,'Plan')).toContainText('40 L');await expect(fill(p,'Plan')).not.toContainText('après l’arrêt');
 await range(p,'Amount').fill('21');await expect(fill(p,'Result')).not.toContainText('Écart');await expect(fill(p,'Result')).toContainText('Marge');
 await untouched(p,h);
});
test('ARR-06 • aucun achat prévu et valeur saisie indépendante',async({page:p})=>{
 const h=await firstStop(p,{first:'0'});await startNote(p,'20');
 await expect(fill(p,'Plan')).toContainText('Achat prévu ici · 0 L');await expect(fill(p,'Result')).toContainText('+0,01 L');
 await range(p,'Close').click();await expect(next(p)).toBeVisible();await startNote(p);await expect(fill(p,'Result')).toContainText('Saisir');await untouched(p,h);
});
test('ARR-06 • deuxième station, achat non renseigné et destination',async({page:p})=>{
 const h=await firstStop(p,{unknown:true});await next(p).click();await fix(p,stationPoint(101),{seconds:15,speed:0});await reachStation(p,102,24);
 await startNote(p,'1');await expect(fill(p,'Plan')).toContainText('non renseigné');
 await expect(fill(p,'Distance')).toContainText('Arrivée publique');await expect(fill(p,'Result')).not.toContainText('Écart');await untouched(p,h,2);
});
test('AUT-05 • consentement explicite et position actuelle avant de repartir',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'5');await untouched(p,h);
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:16Z'));await p.evaluate(()=>{
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude:5.001,latitude:45.001,accuracy:4,speed:0},timestamp:Date.now()})};
 });
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeHidden();await expect.poll(()=>watches(p)).toBe(2);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);await expect(p.locator('#guidanceTarget')).toContainText('Station 102');expect(h.errors).toEqual([]);
});
test('AUT-03 • les réglages déclarés en guidage priment sur la préparation',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'5');await range(p,'Cons').fill('8');await range(p,'Reserve').fill('0');
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:16Z'));await p.evaluate(()=>{
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude:5.001,latitude:45.001,accuracy:4,speed:0},timestamp:Date.now()})};
 });
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeHidden();await fix(p,stationPoint(101),{seconds:17,speed:0});await reachStation(p,102,24);
 await startNote(p);await expect(range(p,'Cons')).toHaveValue('8');await expect(range(p,'Reserve')).toHaveValue('0');expect(h.errors).toEqual([]);
});
test('AUT-05 • refus de position, guidage en pause et aucune estimation courante',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'5');await p.evaluate(()=>{navigator.geolocation.getCurrentPosition=(ok,fail)=>{gpsTest.gets++;fail({code:1})}});
 await range(p,'Save').click();await expect(range(p,'Note')).toContainText('refusé');await expect(range(p,'Dialog')).toBeVisible();
 await range(p,'Close').click();await expect(next(p)).toBeVisible();expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('AUT-05 • saisie modifiée pendant la demande, réponse tardive écartée',async({page:p})=>{
 const h=await firstStop(p);await startNote(p,'5');await p.evaluate(()=>{navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;gpsTest.late=ok}});
 await range(p,'Save').click();await expect.poll(()=>p.evaluate(()=>gpsTest.gets)).toBe(1);await range(p,'Amount').fill('0');
 await p.evaluate(()=>gpsTest.late({coords:{longitude:5.001,latitude:45.001,accuracy:4,speed:0},timestamp:Date.now()}));
 await expect(fill(p,'Result')).toContainText('insuffisante');await expect(range(p,'Note')).toContainText('modifiée');
 await expect(range(p,'Dialog')).toBeVisible();expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('ARR-06 • station en retrait, note en attente sans prédire un accès inconnu',async({page:p})=>{
 const h=await fixture(p),path=road([[5,45],access,point(325,340),[5.005,45.005]]);
 h.control.reply=r=>{
  const json=reply(r.request().url());if(json.routes[0].legs.length===3)json.routes=[path];return r.fulfill({json});
 };
 await prepare(p,h,{rowsOverride:[row(101,{geom:[...address].reverse()}),row(102,{geom:point(325,340).reverse()})]});
 await runGuidance(p,h);await sample(p,1,0);await enter(p);await sample(p,20,90,0);await sample(p,22,89,0);
 await startNote(p,'4');await expect(fill(p,'Plan')).toContainText('10 L');await expect(fill(p,'Distance')).toContainText('Retour à la route');
 await expect(fill(p,'Result')).toBeEmpty();await expect(range(p,'Save')).toHaveText('Noter sans repartir');await range(p,'Save').click();
 await expect(pump(p)).toContainText('4 L');await expect(next(p)).toBeVisible();await untouched(p,h);
});
test('AUT-05 • avant confirmation de l’arrêt, aucun rappel de plein',async({page:p})=>{
 const h=await setup(p);await runGuidance(p,h);await fix(p,stationPoint(101),{speed:0,seconds:10});
 await expect(pump(p)).toBeHidden();await expect(next(p)).toBeHidden();await expect(fill(p)).toBeHidden();await untouched(p,h);
});
test('T18 • achat modifié dans la préparation puis adopté, seule la nouvelle quantité est montrée',async({page:p})=>{
 const h=await setup(p);await p.locator('#multiRangeOpen').click();await p.locator('#multiRangeLiters1').fill('6.5');
 await p.locator('#multiRangeAccept').check();await p.locator('#multiRangeApply').click();await runGuidance(p,h);await reachStation(p);
 await startNote(p);await expect(fill(p,'Plan')).toContainText('6,5 L');await expect(fill(p,'Plan')).not.toContainText('10 L');await untouched(p,h);
});
test('AUT-06 • pas de rappel au simple arrêt du guidage hors station',async({page:p})=>{
 const h=await setup(p);await runGuidance(p,h);await fix(p,[5,45]);await p.locator('#guidanceMoreButton').click();
 await range(p,'Open').click();await expect(range(p,'Dialog')).toBeVisible();await expect(fill(p)).toBeHidden();
 await expect(range(p,'Cons')).toHaveValue('7.25');await expect(range(p,'Reserve')).toHaveValue('11.5');await untouched(p,h);
});
test('AUT-01 • saisie en kilomètres même si la capacité est inconnue',async({page:p})=>{
 const h=await firstStop(p,{capacity:''});await startNote(p,'0.1','km');
 await expect(fill(p,'Result')).toContainText('insuffisante');await expect(fill(p,'Result')).toContainText('90 m');await untouched(p,h);
});
test('STA-12 • agrandissement du texte et retour clavier',async({page:p},t)=>{
 const h=await firstStop(p);await p.setViewportSize(readingSizes[t.project.name]);await pump(p).focus();await p.keyboard.press('Enter');
 await range(p,'Amount').fill('1');await enlargeText(p);await reachable(range(p,'Close'));await readingOverflow(p);await checkOverflow(p);
 await p.keyboard.press('Escape');await expect(pump(p)).toBeFocused();await untouched(p,h);
});
test('STA-12 • lecture accessible et nom issu d’une fiche sans balisage actif',async({page:p},t)=>{
 const h=await firstStop(p,{rowsOverride:[row(101,{adresse:'<i>Station</i>'}),row(102)]});
 await startNote(p,'5');await expect(fill(p,'Title')).toContainText('<i>Station</i>');await expect(fill(p).locator('i')).toHaveCount(0);
 await checkAccessibility(p,t,'autonomie-pompe');await checkOverflow(p);await untouched(p,h);
});
