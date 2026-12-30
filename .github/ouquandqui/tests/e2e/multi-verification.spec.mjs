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
 await t.attach('etapes-verifiees-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function exported(p){
 const download=p.waitForEvent('download');await p.locator('#multiJson').click();
 return JSON.parse(await fs.readFile(await(await download).path(),'utf8')).entries[0];
}
test('ARR-06 • deux prix, total distinct et application explicite',async({page:p},t)=>{
 const h=await setup(p);const before=await exported(p);await requestCheck(p);
 await expect(proposal(p)).toContainText('1,693 €/L · −0,057 €/L');
 await expect(proposal(p)).toContainText('1,810 €/L · +0,060 €/L');
 await expect(proposal(p)).toContainText('35,03 €');await expect(confirmed(p)).toHaveCount(0);
 await capture(p,t,proposal(p),'prix');await checkOverflow(p);await checkAccessibility(p,t,'etapes-prix');
 await accept(p);const after=await exported(p);
 expect(after.stationChecks.version).toBe(2);expect(after.nodes).toEqual(before.nodes);
 expect(after.route).toEqual(before.route);expect(after.inputs).toEqual(before.inputs);
 expect(after.inputs.referencePrice).toBe(1.61);await expect(confirmed(p)).toContainText('35,03 €');
 expect(h.requests.map(u=>u.searchParams.get('where'))).toEqual(['id=101','id=102']);
 for(const u of h.requests){
  expect([...u.searchParams.keys()].sort()).toEqual(['limit','select','where']);
  expect(u.searchParams.get('select')).toContain('e10_rupture_type');
 }
 await unmodified(p,h);
});
test('STA-09 • rupture de la deuxième station, retour avant tout GPS',async({page:p},t)=>{
 const h=await setup(p);h.records.set('102',fresh(102,{e10_rupture_type:'temporaire'}));
 await requestCheck(p);await expect(proposal(p)).toContainText('total inconnu');await accept(p);await adopt(p);
 await drive(p).click();await expect(p.locator('#guidanceStart')).toBeDisabled();
 await expect(p.locator('#guidanceStationOpening')).toContainText('Station 102');await expect(p.locator('#guidanceStationOpening')).toContainText('indisponible');
 await t.attach('etapes-verifiees-guidage',{body:await p.screenshot(),contentType:'image/png'});
 await p.locator('#guidanceStationReview').click();await expect(p.locator('#multiVerify')).toBeVisible();
 await unmodified(p,h);
});

test('STA-10 • services pour chaque étape, une seule fiche muette',async({page:p},t)=>{
 const h=await setup(p,{count:3});h.records.set('102',fresh(102,{services_service:[]}));
 await p.locator('#multiRequirements summary').click();await p.locator('#multiServices [value="Eau"]').check();
 await requestCheck(p);await expect(proposal(p)).toContainText('Service à confirmer · Eau');
 await expect(proposal(p).locator('li')).toHaveCount(3);await capture(p,t,proposal(p),'service');
 await accept(p);await adopt(p);await drive(p).click();
 await expect(p.locator('#guidanceStationOpening')).toContainText('Eau');
 await expect(p.locator('#guidanceStart')).toBeDisabled();await unmodified(p,h);
});
test('STA-10 • changement des exigences avant confirmation',async({page:p})=>{
 const h=await setup(p);await requestCheck(p);
 await p.locator('#multiRequirements summary').click();await p.locator('#multiServices [value="Eau"]').check();
 await expect(proposal(p)).toHaveCount(0);await expect(p.locator('#multiOpeningApply')).toBeHidden();
 await expect(p.locator('#multiOpeningRefresh')).toBeHidden();await requestCheck(p);await accept(p);
 expect((await exported(p)).stationChecks.required).toEqual(['Eau']);await unmodified(p,h);
});
test('ARR-06 • trois stations avec autoroutes exclues, aucun changement de tracé',async({page:p})=>{
 const h=await setup(p,{count:3,ign:true});await requestCheck(p);await accept(p);
 const plan=await exported(p);expect(plan.routing.avoid).toEqual(['highways']);expect(plan.routing.provider).toBe('ign');
 expect(plan.stationChecks.rows).toHaveLength(3);await expect(confirmed(p)).toContainText('53,13 €');await unmodified(p,h);
});
test('CAL-06 • litres inconnus, aucun total trompeur',async({page:p})=>{
 const h=await setup(p,{unknown:true,manual:''});await requestCheck(p);await expect(proposal(p)).toContainText('total inconnu');
 await accept(p);const plan=await exported(p);expect(plan.nodes[2].liters).toBe(null);expect(plan.inputs.referencePrice).toBe(null);await unmodified(p,h);
});
test('FIC-06 • panne partielle, reprise volontaire',async({page:p})=>{
 const h=await setup(p,{count:3});
 h.handle=(r,id)=>id==='102'?r.abort():r.fulfill({json:replyFor(h.records.get(id))});
 await requestCheck(p);await expect(p.locator('#multiOpeningMessage')).toContainText('2 station(s) reçue(s) sur 3');
 await expect(proposal(p)).toContainText('Prix non vérifié');await expect(proposal(p)).toContainText('total inconnu');
 await expect(proposal(p).locator('li').last()).toContainText('1,810');h.handle=null;
 await requestCheck(p);await expect(proposal(p)).toContainText('53,13');await unmodified(p,h);
});
test('FIC-07 • recul ou contradiction après confirmation',async({page:p})=>{
 const h=await setup(p);await requestCheck(p);await accept(p);
 h.records.set('101',fresh(101,{e10_prix:1.55}));h.records.set('102',fresh(102,{e10_maj:'2026-09-17T09:00:00Z'}));
 await p.locator('#multiOpeningOpen').click();await requestCheck(p);
 await expect(proposal(p).locator('li').first()).toContainText('contradictoire');
 await expect(proposal(p).locator('li').last()).toContainText('antérieur');
 await expect(confirmed(p)).toContainText('35,03');await p.locator('#multiOpeningCancel').click();
 await expect(confirmed(p)).toContainText('35,03');await unmodified(p,h);
});
test('FIC-05 • un déplacement de la deuxième station ne déplace pas l’arrêt',async({page:p})=>{
 const h=await setup(p);h.records.set('102',fresh(102,{geom:[45.9,5.1]}));await requestCheck(p);
 await expect(proposal(p)).toContainText('Position à vérifier');await accept(p);
 expect((await exported(p)).nodes[2].point).toEqual(row(102).geom);
 await adopt(p);await drive(p).click();await expect(p.locator('#guidanceStart')).toBeDisabled();await unmodified(p,h);
});
test('FIC-09 • refus des doublons et de la mauvaise station',async({page:p})=>{
 const h=await setup(p);
 h.handle=(r,id)=>r.fulfill({json:id==='101'?replyFor(fresh(101),fresh(101)):replyFor(fresh(101))});
 await requestCheck(p);await expect(p.locator('#multiOpeningMessage')).toContainText('0 station(s) reçue(s)');
 await expect(proposal(p)).not.toContainText('1,693');await unmodified(p,h);
});
test('STA-04 • limite du service, aucune relance automatique',async({page:p})=>{
 const h=await setup(p);h.handle=r=>r.fulfill({status:429,headers:{'Retry-After':'60'},json:{}});
 await requestCheck(p);await expect(p.locator('#multiOpeningProposal')).toContainText('Limite du service carburants');
 await requestCheck(p);expect(h.requests).toHaveLength(1);await unmodified(p,h);
});
test('T21 • annuler après la première réponse neutralise une seconde réponse tardive',async({page:p})=>{
 const h=await setup(p,{count:3});let release;const wait=new Promise(resolve=>release=resolve);
 h.handle=async(r,id)=>{if(id==='102')await wait;return r.fulfill({json:replyFor(h.records.get(id))})};
 await p.locator('#multiVerify').click();await expect.poll(()=>h.requests.length).toBe(2);
 await p.locator('#multiOpeningCancel').click();release();await p.locator('#multiOpeningOpen').click();
 await expect(p.locator('#multiOpeningApply')).toBeHidden();await expect(confirmed(p)).toHaveCount(0);
 expect(h.requests).toHaveLength(2);await unmodified(p,h);
});
test('FIC-03 • ancienne lecture des horaires sans prix puis contrôle complet',async({page:p})=>{
 const h=await setup(p);await p.locator('#multiOpeningRefresh').click();await accept(p);
 expect((await exported(p)).stationChecks.version).toBe(1);
 expect(h.requests[0].searchParams.get('select')).not.toContain('prix');await expect(confirmed(p)).toHaveCount(0);
 await p.locator('#multiOpeningOpen').click();await requestCheck(p);await accept(p);
 expect((await exported(p)).stationChecks.version).toBe(2);await unmodified(p,h);
});
test('FIC-08 • une rupture garde la priorité après une panne',async({page:p})=>{
 const h=await setup(p);h.records.set('101',fresh(101,{carburants_indisponibles:['E10']}));await requestCheck(p);await accept(p);
 h.handle=r=>r.abort();await p.locator('#multiOpeningOpen').click();await requestCheck(p);
 await expect(proposal(p)).toContainText('Fin de rupture à confirmer');await accept(p);
 await adopt(p);await drive(p).click();await expect(p.locator('#guidanceStart')).toBeDisabled();await unmodified(p,h);
});
test('ARR-04 • nouvelle consultation et nouvelle adoption lèvent le blocage',async({page:p})=>{
 const h=await setup(p);h.records.set('101',fresh(101,{e10_rupture_type:'temporaire'}));await requestCheck(p);await accept(p);
 await adopt(p);await drive(p).click();await p.locator('#guidanceStationReview').click();
 h.records.set('101',fresh(101));await requestCheck(p);await accept(p);
 await expect(p.locator('#multiActiveBody [data-pump-summary]')).toContainText('indisponible');
 await adopt(p);await drive(p).click();await expect(p.locator('#guidanceStart')).toBeEnabled();await unmodified(p,h);
});
test('STA-09 • prix absent seul, départ possible et GPS uniquement au démarrage',async({page:p})=>{
 const h=await setup(p);h.records.set('102',fresh(102,{e10_prix:null}));await requestCheck(p);await accept(p);await adopt(p);await drive(p).click();
 await expect(p.locator('#guidanceStationOpening')).toContainText('Prix non renseigné');
 await unmodified(p,h);await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('ARR-06 • sauvegarde volontaire et historique daté sans appel',async({page:p})=>{
 const h=await setup(p);await requestCheck(p);await accept(p);await unmodified(p,h);
 await p.locator('#multiSaveConsent').check();await p.locator('#multiSaveForm button').click();
 await expect(p.locator('#multiMessage')).toContainText('Copie enregistrée');
 await p.locator('#multiLibrary').click();await p.locator('[data-multi-read="0"]').click();
 await expect(confirmed(p)).toContainText('Copie historique');await expect(confirmed(p)).not.toContainText('35,03 €');
 await expect(p.locator('#multiOpeningOpen')).toBeDisabled();expect(h.requests).toHaveLength(2);expect(h.errors).toEqual([]);
});
test('T22 • date de déclaration invalide et texte de service non interprété',async({page:p})=>{
 const h=await setup(p);h.records.set('101',fresh(101,{e10_maj:'demain',services_service:['<i>eau</i>']}));
 await requestCheck(p);await expect(proposal(p)).toContainText('Prix non vérifiable');
 await expect(p.locator('#multiOpeningProposal i')).toHaveCount(0);
 await expect(p.locator('#multiOpeningProposal')).toContainText('<i>eau</i>');await unmodified(p,h);
});
test('STA-12 • agrandissement du texte, rotation et contrôle au clavier',async({page:p},t)=>{
 const h=await setup(p);await p.setViewportSize(readingSizes[t.project.name]);
 await p.locator('#multiVerify').focus();await p.keyboard.press('Enter');await expect(proposal(p)).toBeVisible();
 await enlargeText(p);await reachable(p.locator('#multiOpeningApply'));await readingOverflow(p);await checkOverflow(p);await unmodified(p,h);
});
test('ARR-06 • les pauses modifient les arrivées sans rajeunir les relevés',async({page:p})=>{
 const h=await setup(p);await requestCheck(p);await accept(p);const before=await exported(p);
 await p.locator('#multiTimingOpen').click();await p.locator('#multiDeparture').fill('2026-09-18T10:00');
 await p.locator('#multiSchedulePause0').fill('23');await p.locator('#multiTimingPreview').click();
 await p.locator('#multiTimingAccept').check();await p.locator('#multiTimingApply').click();
 const after=await exported(p);expect(after.stationChecks).toEqual(before.stationChecks);
 expect(after.nodes[1].pause).toBe(23);await expect(confirmed(p)).toContainText('35,03');
 await expect(p.locator('#multiConfirmedBody [data-multi-opening-result="1"]')).toContainText('Automate');
 expect(h.requests).toHaveLength(2);await unmodified(p,h);
});
