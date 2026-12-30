import {test,expect} from '@playwright/test';
import {fixture,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,readingSizes} from '../helpers/reading-layout.mjs';
import fs from 'node:fs/promises';
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
async function prepare(p,h,{count=2,manual='1.61',unknown=false}={}){
 h.requests=[];h.records=new Map();let list=0;
 const rows=Array.from({length:count},(_,i)=>row(101+i));
 for(const item of rows)h.records.set(item.id,fresh(Number(item.id)));
 await p.evaluate(()=>{gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>{gpsTest.gets++}});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  const u=new URL(r.request().url()),where=u.searchParams.get('where')||'';
  if(where.includes('within_distance')&&h.neighbors)return h.neighbors(r,u);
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
  if(!unknown||i!==1)await p.locator('#multiLiters'+(i+1)).fill('10');
  await p.locator('#multiPause'+(i+1)).fill('5');
 }
 await p.locator('#multiInitial').fill('20');await p.locator('#multiCapacity').fill('60');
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
 await t.attach('station-remplacee-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function exported(p){
 const download=p.waitForEvent('download');await p.locator('#multiJson').click();
 return JSON.parse(await fs.readFile(await(await download).path(),'utf8')).entries[0];
}

function neighbors(h){
 h.areas=[];h.near=[row(104),row(106,{geom:[45.0042,5.003]})];
 h.records.set('104',fresh(104));h.records.set('106',fresh(106,{geom:[45.0042,5.003]}));
 h.neighbors=(r,u)=>{h.areas.push(u);return r.fulfill({json:replyFor(...h.near)})};
}
async function openSwap(p,h){
 neighbors(h);await p.locator('#multiSwapOpen').click();await expect(p.locator('#multiSwapDialog')).toBeVisible();
}
async function find(p,id='104'){
 await p.locator('#multiSwapFind').click();await expect(p.locator('#multiSwapOptions')).toBeVisible();
 await p.locator('#multiSwapChoice').selectOption(id);
}
async function calculate(p){
 await p.locator('#multiSwapCalculate').click();await expect(p.locator('#multiSwapPreview')).toBeVisible({timeout:4000});
}
async function applySwap(p){
 await p.locator('#multiSwapAccept').check();await p.locator('#multiSwapApply').click();
 await expect(p.locator('#multiMessage')).toContainText('Station remplacée dans la préparation');
}
async function failed(p){
 await expect(p.locator('#multiSwapStatus')).toContainText('Parcours confirmé conservé');
 await expect(p.locator('#multiSwapPreview')).toBeHidden();
}
test('ARR-06 • trois arrêts, seul celui en rupture est remplacé, IGN conservé',async({page:p},t)=>{
 const h=await setup(p,{count:3,ign:true});
 h.records.set('102',fresh(102,{e10_rupture_type:'temporaire'}));await requestCheck(p);await accept(p);
 const before=await exported(p);await openSwap(p,h);await expect(p.locator('#multiSwapSlot')).toHaveValue('2');
 await find(p);await calculate(p);await expect(p.locator('#multiSwapApply')).toBeDisabled();
 await capture(p,t,p.locator('#multiSwapReviewTitle'),'prix');await checkOverflow(p);
 await applySwap(p);const after=await exported(p);
 expect(after.nodes.map(n=>n.id)).toEqual([before.nodes[0].id,'station:101','station:104','station:103',before.nodes[4].id]);
 expect(after.nodes[2]).toMatchObject({liters:10,pause:5,price:1.81});expect(after.inputs).toEqual(before.inputs);
 expect(after.routing).toEqual(before.routing);expect(after.id).not.toBe(before.id);
 expect(h.requests.map(u=>u.searchParams.get('where'))).toEqual(['id=101','id=102','id=103','id=102','id=101','id=104','id=103']);
 expect(h.calls.length).toBe(h.startCount+1);expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.initial);expect(h.errors).toEqual([]);
});
test('ARR-06 • deuxième étape proposée puis refusée',async({page:p},t)=>{
 const h=await setup(p),before=await exported(p);await openSwap(p,h);
 await p.locator('#multiSwapSlot').selectOption('2');await find(p);await calculate(p);
 await p.locator('#multiSwapBack').click();expect(await exported(p)).toEqual(before);
 expect(h.calls.length).toBe(h.startCount+1);expect(h.errors).toEqual([]);
});
test('ARR-04 • guidage bloqué, remplacement, adoption distincte puis démarrage volontaire',async({page:p},t)=>{
 const h=await setup(p);h.records.set('102',fresh(102,{e10_rupture_type:'temporaire'}));
 await requestCheck(p);await accept(p);await adopt(p);await drive(p).click();await expect(p.locator('#guidanceStart')).toBeDisabled();
 await p.locator('#guidanceStationReview').click();await openSwap(p,h);await expect(p.locator('#multiSwapSlot')).toHaveValue('2');
 await find(p);await calculate(p);await applySwap(p);await expect(p.locator('#multiActiveBody')).toContainText('Station 102');
 await adopt(p);await expect(p.locator('#multiActiveBody')).toContainText('Station 104');await drive(p).click();
 await expect(p.locator('#guidanceStart')).toBeEnabled();expect(await watches(p)).toBe(0);
 await t.attach('station-remplacee-guidage',{body:await p.screenshot(),contentType:'image/png'});
 await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('ARR-06 • accès direct depuis le trajet adopté, aucune lecture implicite',async({page:p})=>{
 const h=await setup(p);await adopt(p);await p.locator('[data-multi-active="swap"]').click();
 await expect(p.locator('#multiSwapDialog')).toBeVisible();await p.keyboard.press('Escape');
 await expect(p.locator('#multiSwapDialog')).toBeHidden();await expect(p.locator('#multiDialog')).toBeVisible();
 expect(h.requests).toHaveLength(0);expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
test('STA-10 • services requis conservés, fiche incomplète écartée, consultation limitée',async({page:p},t)=>{
 const h=await setup(p);await p.locator('#multiRequirements summary').click();await p.locator('#multiServices [value="Eau"]').check();
 await requestCheck(p);await accept(p);await openSwap(p,h);
 h.near=[...h.near,row(107,{services_service:[]}),row(108,{e10_prix:null}),row(109,{carburants_indisponibles:['E10']}),row(102)];
 await find(p);await expect(p.locator('#multiSwapChoice option')).toHaveCount(2);
 expect(h.requests.at(-1).searchParams.get('select')).toBe('id,geom');
 expect(h.areas).toHaveLength(1);const q=h.areas[0].searchParams;
 expect(q.get('where')).toBe("within_distance(geom, geom'POINT(5.001 45.001)', 12 km) and e10_prix is not null");
 expect(q.get('limit')).toBe('100');expect([...q.keys()].sort()).toEqual(['limit','order_by','select','where']);
 await capture(p,t,p.locator('#multiSwapTitle'),'zone');await checkAccessibility(p,t,'remplacement');
 await calculate(p);await applySwap(p);expect((await exported(p)).stationChecks.required).toEqual(['Eau']);expect(h.errors).toEqual([]);
});
test('STA-10 • service disparu au second contrôle',async({page:p})=>{
 const h=await setup(p);await p.locator('#multiRequirements summary').click();await p.locator('#multiServices [value="Eau"]').check();
 await requestCheck(p);await accept(p);await openSwap(p,h);await find(p);
 h.records.set('104',fresh(104,{services_service:null}));await p.locator('#multiSwapCalculate').click();await failed(p);
 await expect(p.locator('#multiSwapStatus')).toContainText('Eau');expect(h.errors).toEqual([]);
});
test('STA-09 • rupture annoncée entre la liste et la vérification',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);await find(p);h.records.set('104',fresh(104,{e10_rupture_type:'temporaire'}));
 await p.locator('#multiSwapCalculate').click();await failed(p);await expect(p.locator('#multiSwapStatus')).toContainText('indisponible');
 await p.locator('#multiSwapCancel').click();expect((await exported(p)).nodes[1].id).toBe('station:101');expect(h.errors).toEqual([]);
});
test('FIC-06 • déplacement du point public, zone jamais envoyée',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);h.records.set('101',fresh(101,{geom:[45.7,5.1]}));
 await p.locator('#multiSwapFind').click();await failed(p);expect(h.areas).toHaveLength(0);
 expect(h.requests).toHaveLength(1);await unmodified(p,h);
});
test('FIC-07 • retour à un prix plus ancien sur la nouvelle fiche',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);await find(p);
 h.records.set('104',fresh(104,{e10_maj:'2026-09-17T06:30:00Z'}));await p.locator('#multiSwapCalculate').click();await failed(p);
 await expect(p.locator('#multiSwapStatus')).toContainText('Remplacement non confirmé');expect(h.errors).toEqual([]);
});
test('FIC-08 • une autre station en rupture reste bloquante après une panne',async({page:p})=>{
 const h=await setup(p);h.records.set('102',fresh(102,{carburants_indisponibles:['E10']}));await requestCheck(p);await accept(p);
 await openSwap(p,h);await p.locator('#multiSwapSlot').selectOption('1');await find(p);
 h.handle=(r,id)=>id==='102'?r.abort():r.fulfill({json:replyFor(h.records.get(id))});
 await calculate(p);await expect(p.locator('#multiSwapDelta')).toContainText('Autre arrêt à revoir');
 await applySwap(p);expect((await exported(p)).nodes[2].price).toBe(null);await adopt(p);await drive(p).click();
 await expect(p.locator('#guidanceStart')).toBeDisabled();expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
test('T21 • annuler la demande pendant la lecture de la zone',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);let unlock;const wait=new Promise(resolve=>unlock=resolve);
 h.neighbors=async(r,u)=>{h.areas.push(u);await wait;return r.fulfill({json:replyFor(...h.near)})};
 await p.locator('#multiSwapFind').click();await expect.poll(()=>h.areas.length).toBe(1);
 await p.locator('#multiSwapStop').click();unlock();await expect(p.locator('#multiSwapStatus')).toContainText('annulée');
 await expect(p.locator('#multiSwapOptions')).toBeHidden();await unmodified(p,h);
});
test('T21 • fermer pendant la vérification de la nouvelle station',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);await find(p);let unlock;const wait=new Promise(resolve=>unlock=resolve);
 h.handle=async(r,id)=>{await wait;return r.fulfill({json:replyFor(h.records.get(id))})};
 await p.locator('#multiSwapCalculate').click();await expect.poll(()=>h.requests.length).toBe(2);
 await p.locator('#multiSwapBack').click();unlock();await openSwap(p,h);await expect(p.locator('#multiSwapOptions')).toBeHidden();
 await expect(p.locator('#multiSwapPreview')).toBeHidden();expect(h.requests).toHaveLength(2);expect(h.errors).toEqual([]);
});
test('ARR-06 • modifier le choix ou la station annule le consentement',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);await find(p);await calculate(p);await p.locator('#multiSwapAccept').check();
 await p.locator('#multiSwapChoice').selectOption('106');await expect(p.locator('#multiSwapPreview')).toBeHidden();
 await calculate(p);await expect(p.locator('#multiSwapApply')).toBeDisabled();await expect(p.locator('#multiSwapDelta')).toContainText('Station 106');
 await p.locator('#multiSwapSlot').selectOption('2');await expect(p.locator('#multiSwapOptions')).toBeHidden();
 await expect(p.locator('#multiSwapPreview')).toBeHidden();expect(h.errors).toEqual([]);
});
test('STA-04 • quotas, aucun repli sur une autre source',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);h.handle=r=>r.fulfill({status:429,headers:{'Retry-After':'60'},json:{}});
 await p.locator('#multiSwapFind').click();await failed(p);await expect(p.locator('#multiSwapStatus')).toContainText('Limite du service');
 expect(h.areas).toHaveLength(0);expect(h.requests).toHaveLength(1);await unmodified(p,h);
});
test('CAL-06 • quantité inconnue et aucune hypothèse de prix du carburant',async({page:p})=>{
 const h=await setup(p,{unknown:true,manual:''});await openSwap(p,h);await p.locator('#multiSwapSlot').selectOption('2');await find(p);await calculate(p);
 await expect(p.locator('#multiSwapDelta')).toContainText('Achats prévus · inconnu');
 await expect(p.locator('#multiSwapDelta')).toContainText('inconnu → inconnu');await applySwap(p);
 expect((await exported(p)).nodes[2].liters).toBeNull();expect(h.errors).toEqual([]);
});
test('ARR-06 • calcul impossible, aucune tournée de vérification',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);await find(p);h.control.reply=r=>r.fulfill({json:{code:'NoRoute',routes:[]}});
 await p.locator('#multiSwapCalculate').click();await failed(p);expect(h.requests).toHaveLength(1);
 await expect(p.locator('#multiSwapCalculate')).toBeEnabled();expect(h.errors).toEqual([]);
});
test('ARR-06 • préparation conservée à la réouverture et historique non modifiable',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);await find(p);await calculate(p);await applySwap(p);
 const after=await exported(p);await p.keyboard.press('Escape');await expect(p.locator('#multiDialog')).toBeHidden();
 await p.locator('#multiOpen').click();expect(await exported(p)).toEqual(after);
 await p.locator('#multiSaveConsent').check();await p.locator('#multiSaveForm button').click();
 await p.locator('#multiLibrary').click();await p.locator('[data-multi-read="0"]').click();
 await expect(p.locator('#multiSwapOpen')).toBeHidden();expect(h.errors).toEqual([]);
});
test('T22 • texte extérieur inerte, liste partielle et identifiants en double exclus',async({page:p})=>{
 const h=await setup(p);await openSwap(p,h);h.near=[row(104,{adresse:'<i>Commerce</i>'}),row(103),row(103)];
 h.neighbors=r=>r.fulfill({json:{results:h.near,total_count:104}});await find(p);
 await expect(p.locator('#multiSwapChoice option')).toHaveCount(1);await expect(p.locator('#multiSwapStatus')).toContainText('partielle');
 await expect(p.locator('#multiSwapInfo')).toContainText('<i>Commerce</i>');await expect(p.locator('#multiSwapDialog i')).toHaveCount(0);
 await calculate(p);await expect(p.locator('#multiSwapDelta i')).toHaveCount(0);expect(h.errors).toEqual([]);
});
test('FIC-03 • consultation en suspens puis liste vide',async({page:p})=>{
 const h=await setup(p);await requestCheck(p);await p.locator('#multiSwapOpen').click();await expect(p.locator('#multiSwapDialog')).toBeHidden();
 await accept(p);await openSwap(p,h);h.near=[row(101),row(102),row(110,{e10_maj:null})];await p.locator('#multiSwapFind').click();
 await expect(p.locator('#multiSwapStatus')).toContainText('Aucune autre station');await expect(p.locator('#multiSwapOptions')).toBeHidden();
 await unmodified(p,h);
});
test('STA-12 • agrandissement du texte, rotation et clavier',async({page:p},t)=>{
 const h=await setup(p);await p.setViewportSize(readingSizes[t.project.name]);
 await p.locator('#multiSwapOpen').focus();neighbors(h);await p.keyboard.press('Enter');await find(p);await calculate(p);
 await enlargeText(p);await reachable(p.locator('#multiSwapApply'));await readingOverflow(p);await checkOverflow(p);
 expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
