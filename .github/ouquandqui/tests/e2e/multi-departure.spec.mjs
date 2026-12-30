import {test,expect} from '@playwright/test';
import {fixture,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {row,adopt} from '../helpers/fuel-plan.mjs';
import fs from 'node:fs/promises';

const el=(p,id)=>p.locator('#'+id),field=(p,id)=>el(p,'multi'+id);
const main=p=>field(p,'DepartureFuel'),summary=p=>field(p,'DepartureSummary'),use=p=>field(p,'DepartureUse');
const note=p=>field(p,'DepartureNote'),reach=p=>field(p,'DepartureReach'),open=p=>field(p,'Open').click();
const amount=p=>el(p,'rangeValue'),capacity=p=>el(p,'rangeCapacity');
const car={id:'car',name:'Citadine',type:'car',fuel:'E10',cons:6.25,liters:40,capacity:42.25};
async function seed(p,vehicle=car){
 const profile={version:4,vehicles:[vehicle],activeVehicleId:vehicle.id,preferences:{defaultMode:'car',lastMode:null,theme:'day'},folders:[],addresses:[],stations:[]};
 await p.addInitScript(data=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify(data)),profile);
}


async function prices(p,h){
 h.lookups=0;
 const results=[101,102,103].map(id=>row(id,{e85_prix:0.98,e85_maj:'2026-09-17T08:30:00Z'}));
 await p.route('https://data.economie.gouv.fr/**',r=>{h.lookups++;return r.fulfill({json:{total_count:3,results}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  const distances=Array.from({length:5},(_,i)=>Array.from({length:5},(_,j)=>Math.abs(i-j)*220));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(a=>a.map(v=>v/10))}});
 });
}
async function configure(p,{mode='liters',initial='12.75',tank='42.25',reserve='12.5'}={}){
 const area=el(p,'rangeOptions');
 if(!await area.evaluate(e=>e.open))await area.locator('summary').first().click();
 await el(p,'rangeMode').selectOption(mode);
 if(mode==='none')return;
 if(mode==='liters')await capacity(p).fill(tank);
 await amount(p).fill(initial);await el(p,'reserveKm').fill(reserve);
}
async function search(p){
 await el(p,'stationsBtn').click();await expect(el(p,'cancelStationsBtn')).toBeHidden();
 await expect(field(p,'Open')).toBeVisible();
}
async function setup(p,opts={}){
 await seed(p);const h=await fixture(p,{ign:!!opts.ign,leaflet:!!opts.map});await prices(p,h);
 await configure(p,opts);await search(p);
 h.initial=h.calls.length;h.beforeSearch=h.lookups;
 if(!opts.hold)await open(p);
 return h;
}
async function values(p,initial='12.75',tank='42.25',reserve='12.5',cons='6.25'){
 for(const [id,value] of [['Initial',initial],['Capacity',tank],['Reserve',reserve],['Cons',cons]])await expect(field(p,id)).toHaveValue(value);
}
async function shot(p,t,n,anchor=main(p)){
 await anchor.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
 await t.attach('etapes-'+n,{body:await p.screenshot(),contentType:'image/png'});
}
async function add(p,count=2){
 for(let i=1;i<=count;i++){
  await field(p,'Candidate').selectOption(String(100+i));await field(p,'Add').click();
  await field(p,'Liters'+i).fill('4');await field(p,'Pause'+i).fill('5');
 }
}
async function unchanged(p,h){
 expect(await watches(p)).toBe(0);
 expect(h.errors).toEqual([]);expect([h.calls.length,h.lookups]).toEqual([h.initial,h.beforeSearch]);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
}
async function preview(p){
 await field(p,'Calculate').click();await expect(field(p,'Preview')).toBeVisible();
}
async function confirmPlan(p){
 await field(p,'Accept').check();await field(p,'Confirm').click();await expect(field(p,'Confirmed')).toBeVisible();
}
async function exported(p){
 const download=p.waitForEvent('download');await field(p,'Json').click();
 return JSON.parse(await fs.readFile(await(await download).path(),'utf8')).entries[0];
}
for(const ign of [false,true])test('ARR-06 • deux arrêts depuis le niveau au départ '+(ign?'IGN':'OSRM'),async({page:p},t)=>{
 const h=await setup(p,{ign,map:ign});await values(p);await expect(use(p)).toBeHidden();
 await expect(summary(p)).toContainText('12,75 / 42,25 L · Réserve 12,5 km');await expect(reach(p)).toContainText('191,5 km');
 await expect(note(p)).toContainText('reprises du départ');await add(p);await unchanged(p,h);
 if(ign)await shot(p,t,'depart');
 await preview(p);await expect(field(p,'PreviewBody')).toContainText('départ 12,75 L · capacité 42,25 L · réserve 12,5 km');
 await confirmPlan(p);const data=await exported(p);expect(data.inputs).toMatchObject({initial:12.75,capacity:42.25,cons:6.25,reserve:12.5});
 expect(data.nodes).toHaveLength(4);expect(data.departureSnapshot).toBeUndefined();expect(data.sourceKey).toBeUndefined();
 expect(h.errors).toEqual([]);
});
test('AUT-01 • kilomètres seuls et achat prévu distinct',async({page:p},t)=>{
 const h=await setup(p,{mode:'km',initial:'100'});await values(p,'','');
 await expect(note(p)).toContainText('pas convertis');await expect(reach(p)).toContainText('inconnue');
 await shot(p,t,'distance');await add(p);await unchanged(p,h);await preview(p);
 await expect(field(p,'PreviewBody')).toContainText('Autonomie inconnue');expect(h.errors).toEqual([]);
});
test('AUT-02 • incohérence au départ et retour au bon champ',async({page:p},t)=>{
 const h=await setup(p,{hold:true});await amount(p).fill('48');await open(p);await values(p,'','');
 await expect(use(p)).toBeHidden();await expect(note(p)).toContainText('42,25 L');await shot(p,t,'alerte');
 await field(p,'DepartureReview').click();await expect(amount(p)).toBeFocused();
 await amount(p).fill('12.75');await open(p);await values(p,'','');await use(p).click();await values(p);await unchanged(p,h);
});
test('AUT-01 • sans niveau, un achat de 40 L ne donne aucune autonomie',async({page:p})=>{
 const h=await setup(p,{mode:'none'});await values(p,'','','30');await expect(use(p)).toBeHidden();
 await expect(reach(p)).toContainText('inconnue');await unchanged(p,h);
});
test('AUT-01 • niveau seul et ajustement local du réservoir',async({page:p})=>{
 const h=await setup(p,{tank:''});await values(p,'12.75','');await expect(reach(p)).toContainText('inconnue');
 await field(p,'DepartureEdit').click();await expect(field(p,'Capacity')).toBeFocused();
 await field(p,'Capacity').fill('42.25');await expect(use(p)).toBeHidden();await expect(reach(p)).toContainText('191,5 km');await unchanged(p,h);
 await p.keyboard.press('Escape');await expect(capacity(p)).toHaveValue('');
});
test('AUT-03 • réserve nulle et niveau nul restent distincts des inconnues',async({page:p})=>{
 const h=await setup(p,{initial:'0',reserve:'0'});await values(p,'0','42.25','0');await expect(reach(p)).toContainText('0,0 km');
 await add(p);await preview(p);await expect(field(p,'PreviewBody')).toContainText('insuffisant');expect(h.errors).toEqual([]);
});
test('AUT-03 • les valeurs hors limites restent à renseigner',async({page:p})=>{
 const h=await setup(p,{tank:'1100'});await values(p,'','');await expect(note(p)).toContainText('1 000 L');
 await expect(use(p)).toBeHidden();await unchanged(p,h);
});
test('AUT-02 • incohérence locale, aucun calcul et correction',async({page:p})=>{
 const h=await setup(p);await add(p);await field(p,'Initial').fill('42.251');
 await expect(summary(p)).toContainText('dépasse');await field(p,'Calculate').click();
 await expect(field(p,'Initial')).toBeFocused();await expect(field(p,'Preview')).toBeHidden();await unchanged(p,h);
 await field(p,'Initial').fill('42.25');await preview(p);await expect(field(p,'PreviewBody')).toContainText('supérieur à la place disponible');
});
test('ARR-06 • passer à trois stations, enregistrer puis relire',async({page:p},t)=>{
 const h=await setup(p,{ign:true});await add(p,3);await preview(p);await confirmPlan(p);
 const before=await exported(p);expect(before.nodes).toHaveLength(5);expect(before.inputs.initial).toBe(12.75);
 await field(p,'SaveConsent').check();await p.locator('#multiSaveForm button').click();
 await field(p,'Library').click();await p.locator('[data-multi-read="0"]').click();
 const saved=await exported(p);expect(saved.inputs).toEqual(before.inputs);
 await shot(p,t,'archive',field(p,'ConfirmedTitle'));await field(p,'Edit').click();await values(p);
 await expect(use(p)).toBeHidden();await expect(note(p)).toContainText('indépendantes');
 await field(p,'Initial').fill('18.5');await field(p,'Library').click();await p.locator('[data-multi-read="0"]').click();
 expect(await exported(p)).toEqual(saved);expect(h.errors).toEqual([]);
});
test('ARR-06 • ajuster le départ sans écraser un aperçu confirmé',async({page:p},t)=>{
 const h=await setup(p);await add(p);await preview(p);await confirmPlan(p);const before=await exported(p);
 await field(p,'Edit').click();await field(p,'Initial').fill('10.25');await field(p,'Reserve').fill('2');
 await expect(reach(p)).toContainText('162,0 km');await expect(use(p)).toBeHidden();await preview(p);
 await shot(p,t,'copie');expect(await exported(p)).toEqual(before);expect(h.errors).toEqual([]);
});
test('AUT-03 • nouvelle déclaration disponible sur demande, étapes et prix conservés',async({page:p},t)=>{
 const h=await setup(p);await add(p);await field(p,'Price').fill('1.991');await field(p,'Initial').fill('9');
 await p.keyboard.press('Escape');await amount(p).fill('16.12');await capacity(p).fill('46.3');await el(p,'reserveKm').fill('10');
 await open(p);await values(p,'9');await expect(note(p)).toContainText('Départ modifié');
 await expect(use(p)).toContainText('16,12 / 46,3 L');await shot(p,t,'reprise');
 await use(p).click();await values(p,'16.12','46.3','10');await expect(field(p,'Price')).toHaveValue('1.991');
 await expect(field(p,'Liters2')).toHaveValue('4');await expect(use(p)).toBeHidden();await unchanged(p,h);
});
test('AUT-04 • nouvelle saisie et reprise annulent la proposition avant confirmation',async({page:p})=>{
 const h=await setup(p);await add(p);await field(p,'Reserve').fill('15');await preview(p);
 await field(p,'Accept').check();await use(p).click();await expect(field(p,'Confirm')).toBeDisabled();
 await expect(field(p,'Preview')).toBeHidden();await values(p);expect(h.errors).toEqual([]);
});
for(const what of ['carburant','départ'])test('VEH-08 • garder le brouillon séparé après changement de '+what,async({page:p})=>{
 const h=await setup(p);await add(p);await field(p,'Initial').fill('6');await p.keyboard.press('Escape');
 if(what==='carburant')await el(p,'fuel').selectOption('E85');
 else{await el(p,'start').fill('Valence');await el(p,'end').fill('Lyon');await el(p,'goBtn').click();await expect(el(p,'status')).toContainText('Trajet prêt')}
 await configure(p,{initial:'20',tank:'55'});await search(p);await open(p);
 await expect(note(p)).toContainText('Autre trajet');await values(p,'6');await expect(use(p)).toBeHidden();await expect(field(p,'Add')).toBeDisabled();
 await field(p,'New').click();await values(p,'20','55');await expect(field(p,'Liters1')).toHaveCount(0);
 expect(h.errors).toEqual([]);
});
const saved=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('dragonroute.prepared.v12.public')));
async function save(p){
 await el(p,'savePreparationBtn').click();await el(p,'preparedName').fill('Voyage public');
 await el(p,'preparedConfirm').check();await el(p,'preparedSave').click();
 await expect(el(p,'preparedMessage')).toContainText('Préparation enregistrée');
 return (await saved(p)).entries[0].preferences;
}

test('AUT-05 • une préparation non confirmée ne fournit aucun niveau',async({page:p})=>{
 await seed(p);const h=await fixture(p);await configure(p);await save(p);await p.reload();
 await el(p,'preparedBtn').click();await p.locator('[data-prepared-show]').first().click();await el(p,'preparedResumeBtn').click();
 await el(p,'goBtn').click();await expect(el(p,'status')).toContainText('Trajet prêt');
 await el(p,'preparedBtn').click();await field(p,'LibraryOpen').click();await field(p,'New').click();
 await values(p,'','');await expect(note(p)).toContainText('Valeur mémorisée');await expect(use(p)).toBeHidden();
 expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
});
for(const bad of [false,true])test('ARR-06 • réservoir repris et guidage '+(bad?'bloqué en cas de débordement':'disponible'),async({page:p},t)=>{
 const h=await setup(p,{map:!bad});await add(p);
 if(bad)await field(p,'Liters1').fill('40');await preview(p);await confirmPlan(p);
 await field(p,'OpeningOpen').click();await adopt(p);await p.locator('[data-multi-active="guidance"]').click();
 const start=el(p,'guidanceStart');await expect(start).toBeVisible();expect(await watches(p)).toBe(0);
 if(bad){await expect(start).toBeDisabled();await expect(el(p,'guidanceMultiRange')).toContainText('Achat supérieur');
  await shot(p,t,'guidage',el(p,'guidanceMultiRange'))}
 else{await expect(start).toBeEnabled();await start.click();await expect.poll(()=>watches(p)).toBe(1)}
 expect(h.errors).toEqual([]);
});
test('AUT-06 • clavier, contraste, focus et taille des commandes',async({page:p},t)=>{
 const h=await setup(p);const edit=field(p,'DepartureEdit');await reachable(edit);await target44(edit);
 await p.keyboard.press('Enter');await expect(field(p,'Initial')).toBeFocused();await field(p,'Initial').fill('2');
 await target44(use(p));await reachable(use(p));await checkAccessibility(p,t,'étapes-départ');await checkOverflow(p);
 await p.keyboard.press('Enter');await expect(edit).toBeFocused();await unchanged(p,h);
});
for(const landscape of [false,true])test('AUT-06 • texte à 200 % '+(landscape?'paysage':'portrait'),async({page:p})=>{
 const h=await setup(p);await field(p,'Initial').fill('3');
 if(landscape)await p.setViewportSize({width:844,height:390});await enlargeText(p);
 await readingOverflow(p);await reachable(use(p));await use(p).click();await values(p);
 await readingOverflow(p);await unchanged(p,h);
});
test('ARR-06 • horaires et niveau de carburant restent deux saisies distinctes',async({page:p})=>{
 const h=await setup(p);await add(p);await preview(p);await confirmPlan(p);await field(p,'TimingOpen').click();
 await field(p,'Departure').fill('2026-09-18T10:30');await expect(field(p,'Departure')).toHaveValue('2026-09-18T10:30');
 expect(await p.evaluate(()=>document.querySelectorAll('[id]').length===new Set([...document.querySelectorAll('[id]')].map(e=>e.id)).size)).toBe(true);
 expect(h.errors).toEqual([]);
});
