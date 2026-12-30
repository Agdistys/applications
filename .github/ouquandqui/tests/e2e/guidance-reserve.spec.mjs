import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {prepare,adopt} from '../helpers/fuel-plan.mjs';


const fuel=(p,id)=>p.locator('#guidanceFuel'+id),range=(p,id)=>p.locator('#guidanceRange'+id);
const fill=(p,id='')=>p.locator('#guidanceFill'+id);
const pump=p=>p.locator('#guidancePumpOpen'),next=p=>p.locator('#guidanceContinue');
const click=(p,id)=>fuel(p,id).click();
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('reserve-'+n,{body,contentType:'image/png'}));
const first=[5.003,45],second=[5.002,45];
function station(id,point){
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[point[1],point[0]],
  e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',e85_prix:.86,e85_maj:'2026-09-17T09:00:00Z',
  services_service:['Toilettes'],horaires_automate_24_24:'Oui'};
}
async function configure(p,h,point=first){
 h.record=station('101',point);h.lookups=0;
 await p.route('https://data.economie.gouv.fr/**',r=>{
  h.lookups++;
  return r.fulfill({json:{total_count:1,results:[h.record]}});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{code:'Ok',distances:[[0,220,950],[220,0,730],[950,730,0]],durations:[[0,22,95],[22,0,73],[95,73,0]]}}));
 await p.evaluate(pt=>{
  gpsTest.gets=0;gpsTest.here=pt;
  navigator.geolocation.getCurrentPosition=(ok,deny)=>{
   gpsTest.gets++;if(gpsTest.denied)return deny({code:1});
   const [longitude,latitude]=gpsTest.here;
   ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
  };
 },start);
}
async function beforeDrive(p,variant=false){
 await p.locator('#stationsBtn').click();await expect(p.locator('#testedCount')).toHaveText('1');
 await p.locator('[data-select="101"]').click();
 if(variant)await p.locator('#acceptVariant').check();
 await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Station 101');
}
async function arrive(p,pt=first,seconds=12){
 await p.evaluate(pt=>gpsTest.here=pt,pt);
 await fix(p,pt,{seconds,speed:0});await expect(next(p)).toBeHidden();
 await fix(p,pt,{seconds:seconds+3,speed:0});await expect(next(p)).toBeVisible();
}
const el=(p,id)=>p.locator('#'+id),recall=p=>el(p,'guidanceDepartureRecall');
async function preferences(p,{mode='liters',cons='6.25',amount='12.75',reserve='12.5',strict=false}={}){
 const area=el(p,'rangeOptions');
 if(!await area.evaluate(e=>e.open))await area.locator('summary').first().click();
 await el(p,'cons').fill(cons);await el(p,'rangeMode').selectOption(mode);
 if(mode==='none')return;
 await el(p,'rangeValue').fill(amount);
 if(mode==='liters')await el(p,'rangeCapacity').fill('42.25');
 await el(p,'reserveKm').fill(reserve);
 if(strict)await el(p,'rangeOnly').check();
}
async function drive(p,options={}){
 const h=await fixture(p,{ign:!!options.ign,leaflet:!!options.ign});
 await configure(p,h);await preferences(p,options);
 if(options.via)await beforeDrive(p);
 h.routeCount=h.calls.length;h.requests=h.lookups;
 await begin(p);await fix(p,start,{speed:0});
 return h;
}
async function openRange(p){
 if(!await range(p,'Open').isVisible())await el(p,'guidanceMoreButton').click();
 await range(p,'Open').click();await expect(range(p,'Dialog')).toBeVisible();
}
async function fields(p,cons='6.25',reserve='12.5',amount=''){
 for(const [id,value] of Object.entries({Cons:cons,Reserve:reserve,Amount:amount}))await expect(range(p,id)).toHaveValue(value);
}
async function noRead(p,h){
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
 expect(h.errors).toEqual([]);expect(h.lookups).toBe(h.requests);
 expect(await watches(p)).toBe(1);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
}
async function capture(p,t,n,id){
 await id.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await shot(p,t,n);
}
for(const ign of [false,true])for(const via of [false,true])test('AUT-03 • réserve du départ '+(via?'avec station ':'sans arrêt ')+(ign?'IGN':'OSRM'),async({page:p},t)=>{
 const h=await drive(p,{ign,via});await openRange(p);await fields(p);
 await expect(range(p,'Origin')).toHaveText('Réglages du départ');
 await expect(range(p,'Usable')).toBeHidden();await expect(recall(p)).toBeHidden();
 await range(p,'Mode').selectOption('liters');await fields(p);await range(p,'Amount').fill('12.75');
 await expect(range(p,'Usable')).toHaveText('Portée utile estimée · 191,5 km');
 if(!ign&&!via)await capture(p,t,'calcul',range(p,'Usable'));
 await noRead(p,h);await expect(el(p,'rangeValue')).toHaveValue('12.75');
});
async function apply(p,amount,settings={}){
 await openRange(p);await range(p,'Amount').fill(amount);
 for(const [id,value] of Object.entries(settings))await range(p,id).fill(value);
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeHidden();
 await el(p,'guidanceMoreButton').click();
 for(const seconds of [1,2,3])await fix(p,start,{seconds,speed:0});
}
test('AUT-01 • sans niveau, ignorer la réserve cachée',async({page:p})=>{
 const h=await fixture(p);await configure(p,h);await preferences(p);await el(p,'rangeMode').selectOption('none');
 await begin(p);await fix(p);await openRange(p);await fields(p,'6.25','30');
 await expect(range(p,'Origin')).toBeHidden();await expect(recall(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('AUT-02 • incohérence au départ, pas de réserve préremplie',async({page:p})=>{
 const h=await drive(p,{amount:'49'});await openRange(p);await fields(p,'6.25','');
 await expect(range(p,'Origin')).toContainText('à vérifier');await range(p,'Amount').fill('40');
 await range(p,'Save').click();await expect(range(p,'Reserve')).toBeFocused();
 await expect(range(p,'Usable')).toBeHidden();await noRead(p,h);
});
test('AUT-02 • une capacité insuffisante retire la portée immédiatement',async({page:p})=>{
 const h=await drive(p);await openRange(p);await range(p,'Mode').selectOption('liters');
 await el(p,'guidanceTankUse').click();await range(p,'Amount').fill('6.25');
 await expect(range(p,'Usable')).toContainText('87,5 km');await range(p,'Capacity').fill('6.24');
 await expect(range(p,'Usable')).toBeHidden();await expect(el(p,'guidanceTankIssue')).toContainText('6,24 L');
 await range(p,'Mode').selectOption('km');await fields(p);await expect(range(p,'Usable')).toBeHidden();await noRead(p,h);
});
test('AUT-03 • réserve zéro, aucune lecture de la jauge et marge inférieure à 100 m',async({page:p},t)=>{
 const h=await drive(p,{mode:'km',reserve:'0'});await openRange(p);await fields(p,'6.25','0');
 await range(p,'Amount').fill('0.035');await expect(range(p,'Usable')).toContainText('moins de 0,1 km');
 await range(p,'Amount').fill('0');await expect(range(p,'Usable')).toContainText('Réserve atteinte');
 await capture(p,t,'zero',range(p,'Usable'));await noRead(p,h);
});
test('AUT-03 • rappeler les valeurs sans effacer une quantité saisie',async({page:p},t)=>{
 const h=await drive(p,{mode:'km',reserve:'12.375'});await openRange(p);
 await range(p,'Mode').selectOption('liters');await range(p,'Amount').fill('1.125');
 await range(p,'Reserve').fill('80');await range(p,'Cons').fill('7.225');await expect(range(p,'Usable')).toContainText('Réserve atteinte');
 await expect(recall(p)).toHaveText('Reprendre le départ · 6,25 L/100 km · réserve 12,375 km');
 await capture(p,t,'rappel',recall(p));await reachable(recall(p));await target44(recall(p));
 await p.keyboard.press('Enter');await fields(p,'6.25','12.375','1.125');
 await expect(range(p,'Amount')).toBeFocused();await expect(recall(p)).toBeHidden();
 await expect(range(p,'Usable')).toContainText('5,6 km');await noRead(p,h);
});
test('AUT-03 • seuil de réserve atteint, alerte et estimation distinctes',async({page:p},t)=>{
 const h=await drive(p);await apply(p,'12.5');
 await expect(range(p,'Alert')).toContainText('Réserve atteinte');await expect(range(p,'Status')).toContainText('réserve 12,5 km');
 await expect(range(p,'Status')).toContainText('portée estimée 0,0 km');await shot(p,t,'seuil');
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);expect(h.errors).toEqual([]);
});
test('AUT-03 • pas de kilomètre inventé près du seuil',async({page:p})=>{
 const h=await drive(p);await apply(p,'12.595');await el(p,'guidanceMoreButton').click();
 await expect(range(p,'Open')).toContainText('moins de 0,1 km');await expect(range(p,'Open')).toHaveAccessibleName(/moins de 0,1 kilomètres/);
 await expect(range(p,'Status')).toContainText('portée estimée moins de 0,1 km');expect(h.errors).toEqual([]);
});
test('AUT-03 • session modifiée prioritaire puis retour explicite au départ',async({page:p})=>{
 const h=await drive(p);await apply(p,'56',{Reserve:'0',Cons:'7.25'});await openRange(p);
 await fields(p,'7.25','0');await range(p,'Amount').fill('3.25');await recall(p).click();await fields(p,'6.25','12.5','3.25');
 await range(p,'Close').click();await openRange(p);await fields(p,'7.25','0');expect(h.errors).toEqual([]);
});
test('STA-05 • réserve et consommation avant recherche, autonomie encore inconnue',async({page:p},t)=>{
 const h=await drive(p,{mode:'km',reserve:'10.875'});await click(p,'Open');
 await expect(fuel(p,'Cons')).toHaveValue('6.25');await expect(fuel(p,'Reserve')).toHaveValue('10.875');
 await expect(fuel(p,'Range')).toHaveValue('');await expect(fuel(p,'RangeReuse')).toBeHidden();
 await expect(fuel(p,'FiltersSummary')).toContainText('Réserve 10,875 km');await shot(p,t,'station');await noRead(p,h);
});
test('STA-05 • portée obligatoire, zéro demande à vide puis seuil routier exact',async({page:p})=>{
 const h=await drive(p,{reserve:'0.025',strict:true});h.record=station('101',[5.001,45]);await click(p,'Open');
 await expect(fuel(p,'OnlyRange')).toBeChecked();await expect(fuel(p,'Range')).toHaveValue('');
 await click(p,'Search');await expect(fuel(p,'Range')).toBeFocused();await noRead(p,h);
 await fuel(p,'Range').fill('0.1');await click(p,'Search');await expect(fuel(p,'Search')).toBeEnabled();
 expect(h.lookups).toBeGreaterThan(0);await expect(p.locator('[data-guidance-station="101"]')).toHaveCount(0);
 await fuel(p,'Reserve').fill('0.02');await click(p,'Search');await expect(p.locator('[data-guidance-station="101"]')).toBeVisible();
 expect(h.errors).toEqual([]);
});
test('STA-05 • toute nouvelle recherche garde la déclaration de session',async({page:p})=>{
 const h=await drive(p);await apply(p,'10.5',{Cons:'7.125',Reserve:'9.75'});await click(p,'Open');
 await expect(fuel(p,'Range')).toHaveValue('');await expect(fuel(p,'Reserve')).toHaveValue('9.75');
 await expect(fuel(p,'Cons')).toHaveValue('7.125');await click(p,'RangeReuse');
 await expect(fuel(p,'Range')).toHaveValue('10.5');await expect(fuel(p,'FiltersSummary')).toContainText('réserve 9,75 km');
 expect(h.errors).toEqual([]);
});
test('ARR-04 • station confirmée, critères de remplacement préservés',async({page:p})=>{
 const h=await drive(p,{via:true,strict:true});await apply(p,'54',{Reserve:'9.5'});await click(p,'Open');
 await expect(el(p,'fuelAddMode')).toHaveAttribute('aria-pressed','true');await expect(fuel(p,'Reserve')).toHaveValue('9.5');
 await expect(fuel(p,'OnlyRange')).toBeChecked();await expect(fuel(p,'Range')).toHaveValue('');
 await el(p,'fuelReplaceMode').click();await expect(el(p,'fuelReplaceMode')).toHaveAttribute('aria-pressed','true');
 await expect(fuel(p,'Reserve')).toHaveValue('12.5');await expect(fuel(p,'OnlyRange')).toBeChecked();
 await expect(fuel(p,'Range')).toHaveValue('');expect(h.errors).toEqual([]);
});
test('ARR-04 • à la pompe un seul rappel, lié à la station',async({page:p})=>{
 const h=await drive(p,{via:true});await arrive(p);await pump(p).click();await fields(p);
 await range(p,'Reserve').fill('14');await expect(fill(p,'Recall')).toBeVisible();await expect(recall(p)).toBeHidden();
 await fill(p,'Recall').click();await fields(p);await noRead(p,h);
});
test('ARR-06 • le parcours garde sa propre réserve',async({page:p})=>{
 const h=await fixture(p);await preferences(p);await prepare(p,h,{reserve:'21.75',cons:'7.25',first:'4'});
 await adopt(p);await p.locator('[data-multi-active="guidance"]').click();await el(p,'guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(1);await fix(p,start);await openRange(p);await fields(p,'7.25','21.75');await expect(recall(p)).toBeHidden();
 await range(p,'Reserve').fill('20');await expect(recall(p)).toBeHidden();expect(h.errors).toEqual([]);
});
const saved=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('dragonroute.prepared.v12.public')));
async function save(p){
 await el(p,'savePreparationBtn').click();await el(p,'preparedName').fill('Voyage public');
 await el(p,'preparedConfirm').check();await el(p,'preparedSave').click();
 await expect(el(p,'preparedMessage')).toContainText('Préparation enregistrée');
 return (await saved(p)).entries[0].preferences;
}

test('AUT-05 • une préparation rouverte ne fournit aucune valeur à confirmer en guidage',async({page:p})=>{
 const h=await fixture(p);await preferences(p);await save(p);await p.reload();
 await el(p,'preparedBtn').click();await p.locator('[data-prepared-show]').first().click();await el(p,'preparedResumeBtn').click();
 await el(p,'goBtn').click();await expect(el(p,'status')).toContainText('Trajet prêt');await configure(p,h);
 await begin(p);await fix(p);await openRange(p);await fields(p,'','');
 await expect(range(p,'Origin')).toContainText('à vérifier');await expect(recall(p)).toBeHidden();
 expect(h.errors).toEqual([]);expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
});
test('AUT-06 • contraste et clavier en cours de saisie',async({page:p},t)=>{
 const h=await drive(p);await openRange(p);await range(p,'Reserve').fill('15');await range(p,'Amount').fill('14.5');
 await checkAccessibility(p,t,'réserve-guidage');await checkOverflow(p);await noRead(p,h);
});
for(const landscape of [false,true])test('AUT-06 • texte à 200 % '+(landscape?'paysage':'portrait'),async({page:p})=>{
 const h=await drive(p,{reserve:'12.375'});await openRange(p);await range(p,'Reserve').fill('12');
 if(landscape)await p.setViewportSize({width:844,height:390});await enlargeText(p);await range(p,'Amount').fill('13.1');
 await readingOverflow(p);await reachable(recall(p));await recall(p).click();await fields(p,'6.25','12.375','13.1');
 await reachable(range(p,'Save'));await readingOverflow(p);await noRead(p,h);
});
