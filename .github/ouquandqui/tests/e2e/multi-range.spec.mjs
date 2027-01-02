import {test,expect} from '@playwright/test';
import {fixture,watches,reply} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,readingSizes} from '../helpers/reading-layout.mjs';
import fs from 'node:fs/promises';
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
async function prepare(p,h,{count=2,manual='1.61',unknown=false,initial='20',capacity='60',first='10',reserve='30'}={}){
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
  if(!unknown||i!==1)await p.locator('#multiLiters'+(i+1)).fill(i===0?first:'10');
  await p.locator('#multiPause'+(i+1)).fill('5');
 }
 await p.locator('#multiInitial').fill(initial);await p.locator('#multiCapacity').fill(capacity);await p.locator('#multiReserve').fill(reserve);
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
 await t.attach('autonomie-etapes-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function exported(p){
 const download=p.waitForEvent('download');await p.locator('#multiJson').click();
 return JSON.parse(await fs.readFile(await(await download).path(),'utf8')).entries[0];
}

const alertRange=p=>p.locator('#guidanceMultiRange');
const editor=p=>p.locator('#multiRangeDialog');
const dose=(p,i=1)=>p.locator('[data-dose="'+i+'"]');
const apply=p=>p.locator('#multiRangeApply');
const status=p=>p.locator('#multiRangeStatus');
async function openRange(p){
 await p.locator('#multiRangeOpen').click();await expect(editor(p)).toBeVisible();
}
async function proposalOk(p){
 await p.locator('#multiRangeAccept').check();await apply(p).click();
 await expect(p.locator('#multiMessage')).toContainText('Quantités ajustées dans la préparation');
}
async function ahead(p){
 await adopt(p);await drive(p).click();await expect(alertRange(p)).toBeVisible();
}
async function correct(p){
 await alertRange(p).click();await expect(editor(p)).toBeVisible();
}
test('ARR-06 • deux arrêts, volume insuffisant au deuxième, correction puis départ volontaire',async({page:p},t)=>{
 const h=await setup(p,{initial:'0.02',first:'0'});await ahead(p);
 await expect(p.locator('#guidanceStart')).toBeDisabled();await expect(alertRange(p)).toContainText('Station 102');
 await t.attach('autonomie-etapes-guidage',{body:await p.screenshot(),contentType:'image/png'});
 await correct(p);await expect(dose(p)).toContainText('1,9 L');await dose(p).click();
 await expect(p.locator('#multiRangeLiters1')).toHaveValue('1.9');await expect(status(p)).toContainText('Réserve entamée');
 await proposalOk(p);const after=await exported(p);expect(after.nodes[1].liters).toBe(1.9);
 expect(after.nodes[2].liters).toBe(10);expect(await watches(p)).toBe(0);
 await ahead(p);await expect(p.locator('#guidanceStart')).toBeEnabled();await p.locator('#guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('AUT-03 • IGN, trois stations, réserve et volume de départ modifiés en local',async({page:p},t)=>{
 const h=await setup(p,{ign:true,count:3}),before=await exported(p);await openRange(p);
 await p.locator('#multiRangeInitial').fill('4');await p.locator('#multiRangeReserve').fill('70');
 await expect(dose(p)).toContainText('0,4 L');await capture(p,t,p.locator('#multiRangeTitle'),'quantites');await checkOverflow(p);
 await dose(p).click();await expect(apply(p)).toBeDisabled();await proposalOk(p);
 const after=await exported(p);expect(after.inputs).toEqual({...before.inputs,initial:4,reserve:70});expect(after.nodes[1].liters).toBe(.4);
 expect(after.route).toEqual(before.route);expect(after.routing).toEqual(before.routing);expect(after.calculatedAt).toBe(before.calculatedAt);
 expect(after.id).not.toBe(before.id);expect(h.requests).toHaveLength(0);await unmodified(p,h);
});
test('AUT-04 • première pompe trop loin, remplacement ciblé sans appel automatique',async({page:p},t)=>{
 const h=await setup(p,{initial:'0'});await ahead(p);await expect(p.locator('#guidanceInstruction')).toHaveText('Autonomie à revoir');
 await correct(p);await expect(status(p)).toContainText('Station 101');await expect(dose(p)).toBeHidden();
 await capture(p,t,p.locator('#multiRangeTitle'),'premiere');await p.locator('#multiRangeReplace').click();
 await expect(p.locator('#multiSwapSlot')).toHaveValue('1');await p.locator('#multiSwapBack').click();
 expect(h.requests).toHaveLength(0);await unmodified(p,h);
});
test('AUT-01 • le volume acheté ne détermine pas celui au départ',async({page:p})=>{
 const h=await setup(p,{initial:'',first:'40'});await ahead(p);await expect(alertRange(p)).toContainText('inconnue');
 await expect(p.locator('#guidanceStart')).toBeEnabled();await correct(p);
 await expect(p.locator('#multiRangeInitial')).toHaveValue('');await expect(dose(p)).toBeHidden();
 await expect(p.locator('#multiRangeReach')).toContainText('Renseigner');await unmodified(p,h);
});
test('AUT-01 • capacité absente, conseil après saisie',async({page:p})=>{
 const h=await setup(p,{capacity:''});await openRange(p);await expect(status(p)).toContainText('inconnue');await expect(dose(p)).toBeHidden();
 await p.locator('#multiRangeCapacity').fill('60');await expect(status(p)).toContainText('préservée');
 await expect(dose(p)).toContainText('0,0 L');await proposalOk(p);expect((await exported(p)).inputs.capacity).toBe(60);await unmodified(p,h);
});
test('AUT-01 • achat inconnu, zéro déclaré et suivants recalculés',async({page:p})=>{
 const h=await setup(p,{count:3,unknown:true});await openRange(p);await expect(status(p)).toContainText('Achat à préciser');
 await expect(dose(p,3)).toBeHidden();await dose(p,2).click();await expect(p.locator('#multiRangeLiters2')).toHaveValue('0');
 await expect(dose(p,3)).toBeVisible();await proposalOk(p);expect((await exported(p)).nodes[2].liters).toBe(0);await unmodified(p,h);
});
test('AUT-03 • dépassement de capacité, aucune correction silencieuse',async({page:p})=>{
 const h=await setup(p,{first:'50'});await ahead(p);await expect(p.locator('#guidanceStart')).toBeDisabled();
 await expect(alertRange(p)).toContainText('place disponible');await correct(p);await expect(p.locator('#multiRangeLiters1')).toHaveValue('50');
 await p.locator('#multiRangeLiters1').fill('41');await expect(p.locator('#multiRangeAccept')).toBeDisabled();
 await p.locator('#multiRangeLiters1').fill('20');await proposalOk(p);await ahead(p);await expect(p.locator('#guidanceStart')).toBeEnabled();
 await unmodified(p,h);
});
test('AUT-03 • réserve entamée, trajectoire toujours à confirmer',async({page:p})=>{
 const h=await setup(p,{initial:'1'});await ahead(p);await expect(alertRange(p)).toContainText('Réserve entamée');
 await expect(p.locator('#guidanceInstruction')).toContainText('Vérifier l’autonomie');await expect(p.locator('#guidanceStart')).toBeEnabled();
 await correct(p);await p.locator('#multiRangeReserve').fill('0');await expect(status(p)).toContainText('préservée');
 await proposalOk(p);expect((await exported(p)).inputs.reserve).toBe(0);await unmodified(p,h);
});
test('ARR-06 • édition depuis le parcours adopté, retour sans modifier le parcours',async({page:p})=>{
 const h=await setup(p,{first:'50'});await adopt(p);await p.locator('[data-multi-active="range"]').click();
 await expect(editor(p)).toBeVisible();await p.locator('#multiRangeLiters1').fill('5');await proposalOk(p);
 await p.keyboard.press('Escape');await drive(p).click();await expect(p.locator('#guidanceStart')).toBeDisabled();
 await expect(alertRange(p)).toContainText('place disponible');await unmodified(p,h);
});
test('ARR-06 • préparation rouverte et copie historique protégée',async({page:p})=>{
 const h=await setup(p);await openRange(p);await p.locator('#multiRangeLiters2').fill('3.7');await proposalOk(p);
 const draft=await exported(p);await p.keyboard.press('Escape');await p.locator('#multiOpen').click();expect(await exported(p)).toEqual(draft);
 await p.locator('#multiSaveConsent').check();await p.locator('#multiSaveForm button').click();
 await p.locator('#multiLibrary').click();await p.locator('[data-multi-read="0"]').click();
 await expect(p.locator('#multiRangeOpen')).toBeHidden();expect(h.errors).toEqual([]);
});
test('ARR-06 • revenir sans modifier et fermer par Échap',async({page:p})=>{
 const h=await setup(p),before=await exported(p);await openRange(p);await dose(p).click();await p.keyboard.press('Escape');
 await expect(editor(p)).toBeHidden();await openRange(p);await expect(p.locator('#multiRangeLiters1')).toHaveValue('10');
 await p.locator('#multiRangeBack').click();expect(await exported(p)).toEqual(before);await unmodified(p,h);
});
test('AUT-02 • invalidité et modification après accord désactivent la confirmation',async({page:p})=>{
 const h=await setup(p);await openRange(p);const level=p.locator('#multiRangeInitial'),check=p.locator('#multiRangeAccept');
 await level.fill('21');await check.check();await expect(apply(p)).toBeEnabled();
 await level.fill('61');await expect(check).not.toBeChecked();await expect(apply(p)).toBeDisabled();await expect(status(p)).toContainText('dépasse');
 await level.fill('21');await check.check();await p.locator('#multiRangeReserve').fill('');await expect(check).toBeDisabled();
 await expect(dose(p)).toBeHidden();await p.locator('#multiRangeReserve').fill('-1');await expect(check).toBeDisabled();
 await unmodified(p,h);
});
test('STA-09 • une rupture reste bloquante après modification des litres',async({page:p})=>{
 const h=await setup(p);h.records.set('102',fresh(102,{e10_rupture_type:'temporaire'}));await requestCheck(p);await accept(p);
 const before=await exported(p);await openRange(p);await expect(dose(p,2)).toBeHidden();await expect(editor(p)).toContainText('indisponible');
 await dose(p).click();await proposalOk(p);const changed=await exported(p);expect(changed.stationChecks).toEqual(before.stationChecks);
 await ahead(p);await expect(p.locator('#guidanceStart')).toBeDisabled();await expect(p.locator('#guidanceStationOpening')).toContainText('Station 102');
 await p.locator('#guidanceStationReview').click();await expect(p.locator('#multiVerify')).toBeVisible();expect(h.requests).toHaveLength(2);await unmodified(p,h);
});
test('STA-10 • services et pauses conservés, prix recalculés sans nouvelle requête',async({page:p})=>{
 const h=await setup(p);await p.locator('#multiRequirements summary').click();await p.locator('#multiServices [value="Eau"]').check();
 await requestCheck(p);await accept(p);const before=await exported(p);await openRange(p);await p.locator('#multiRangeLiters1').fill('20');await proposalOk(p);
 const after=await exported(p);expect(after.stationChecks).toEqual(before.stationChecks);expect(after.nodes[1].pause).toBe(5);
 await expect(confirmed(p)).toContainText('51,96 €');expect(h.requests).toHaveLength(2);await unmodified(p,h);
});
test('ARR-06 • budget lié aux anciennes hypothèses à examiner de nouveau',async({page:p})=>{
 const h=await setup(p);await p.locator('#multiBudgetOpen').click();await p.locator('#multiBudgetPreview').click();
 await p.locator('#multiBudgetAccept').check();await p.locator('#multiBudgetApply').click();const previous=await exported(p);
 expect(previous.budget).toBeTruthy();await openRange(p);await dose(p).click();await expect(p.locator('#multiRangeChanges')).toContainText('budget');
 await proposalOk(p);const current=await exported(p);expect(current.budget).toBeNull();expect(current.sharing).toBeNull();
 expect(current.inputs.referencePrice).toBe(previous.inputs.referencePrice);await unmodified(p,h);
});
test('AUT-04 • réserve plus grande que le réservoir, aucune dose suggérée',async({page:p})=>{
 const h=await setup(p,{capacity:'3',initial:'1',first:'0',reserve:'120'});await openRange(p);
 await expect(editor(p).locator('[data-fill="1"]')).toContainText('même réservoir plein');
 await expect(dose(p)).toBeHidden();await unmodified(p,h);
});
test('T18 • mêmes totaux mais distances déplacées, arrêt avant le GPS',async({page:p})=>{
 const h=await setup(p);await ahead(p);h.control.reply=r=>{
  const json=reply(r.request().url()),legs=json.routes[0].legs;
  legs[0].distance+=3;legs[0].steps[0].distance+=3;legs[1].distance-=3;legs[1].steps[0].distance-=3;
  return r.fulfill({json});
 };
 await p.locator('#guidanceStart').click();await expect(alertRange(p)).toContainText('Distances par étape modifiées');
 await expect(p.locator('#guidanceStart')).toBeDisabled();expect(await watches(p)).toBe(0);
 await alertRange(p).click();await expect(p.locator('#multiEdit')).toBeFocused();expect(h.errors).toEqual([]);
});
test('FIC-03 • consultation en attente puis ajustement après accord',async({page:p})=>{
 const h=await setup(p);await requestCheck(p);await p.locator('#multiRangeOpen').click();await expect(editor(p)).toBeHidden();
 await expect(p.locator('#multiMessage')).toContainText('modification en cours');await accept(p);await openRange(p);
 await expect(status(p)).toContainText('préservée');await unmodified(p,h);
});
test('STA-12 • lecture agrandie et clavier, trois arrêts',async({page:p},t)=>{
 const h=await setup(p,{count:3});await p.setViewportSize(readingSizes[t.project.name]);
 await p.locator('#multiRangeOpen').focus();await p.keyboard.press('Enter');await expect(editor(p)).toBeVisible();
 await dose(p).focus();await p.keyboard.press('Enter');await expect(p.locator('#multiRangeLiters1')).toBeFocused();
 await enlargeText(p);await reachable(p.locator('#multiRangeBack'));await readingOverflow(p);await checkOverflow(p);await unmodified(p,h);
});
test('STA-12 • affichage accessible de l’aide à l’achat',async({page:p},t)=>{
 const h=await setup(p);await openRange(p);await checkAccessibility(p,t,'autonomie-etapes');await checkOverflow(p);
 await expect(apply(p)).toBeDisabled();await unmodified(p,h);
});
