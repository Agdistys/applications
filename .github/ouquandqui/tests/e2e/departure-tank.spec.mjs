import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const el=(p,id)=>p.locator('#'+id),mode=p=>el(p,'rangeMode'),amount=p=>el(p,'rangeValue');
const capacity=p=>el(p,'rangeCapacity'),use=p=>el(p,'rangeTankUse'),only=p=>el(p,'rangeOnly');
const status=p=>el(p,'rangeStatus'),search=p=>el(p,'stationsBtn'),select=p=>p.locator('[data-select="101"]');
const shot=async(p,t,n)=>{
 await el(p,'rangeOptions').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
 await t.attach('depart-'+n,{body:await p.screenshot(),contentType:'image/png'});
};
const car={id:'car',name:'Citadine',type:'car',fuel:'E10',cons:6.25,liters:40,capacity:42.25};
async function seed(p,vehicle=car){
 const profile={version:4,vehicles:[vehicle],activeVehicleId:vehicle.id,preferences:{defaultMode:'car',lastMode:null,theme:'day'},folders:[],addresses:[],stations:[]};
 await p.addInitScript(data=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify(data)),profile);
}

async function prices(p,h){
 h.lookups=0;h.matrix=0;
 const row={id:'101',adresse:'Station 101',cp:'38000',ville:'Test',geom:[45,5.003],e10_prix:1.75,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']};
 await p.route('https://data.economie.gouv.fr/**',r=>{
  h.lookups++;return r.fulfill({json:{total_count:1,results:[row]}});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  h.matrix++;return r.fulfill({json:{code:'Ok',distances:[[0,220,950],[220,0,730],[950,730,0]],durations:[[0,22,95],[22,0,73],[95,73,0]]}});
 });
}
async function expand(p){
 await el(p,'rangeOptions').locator('summary').first().click();
 await mode(p).selectOption('liters');
}
async function setup(p,{vehicle=car,ign=false}={}){
 if(vehicle)await seed(p,vehicle);const h=await fixture(p,{ign,leaflet:ign});await prices(p,h);await expand(p);
 h.initial=h.calls.length;return h;
}
async function unchanged(p,h){
 expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function compare(p){
 await search(p).click();await expect(el(p,'testedCount')).toHaveText('1');await expect(select(p)).toBeVisible();
}
async function choose(p){
 await select(p).click();await el(p,'stationPreviewConfirm').click();await expect(el(p,'selectedStop')).toContainText('Station 101');
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • contrôle avant la requête, puis itinéraire et arrêt',async({page:p},t)=>{
 const h=await setup(p,{ign});await expect(use(p)).toContainText('Citadine · 42,25 L');
 await expect(capacity(p)).toHaveValue('');await expect(amount(p)).toHaveValue('');await target44(use(p));
 if(!ign)await shot(p,t,'profil');
 await use(p).click();await expect(capacity(p)).toHaveValue('42.25');await expect(amount(p)).toBeFocused();
 await expect(amount(p)).toHaveValue('');await amount(p).fill('50');await expect(status(p)).toContainText('42,25 L');
 await search(p).click();await expect(amount(p)).toBeFocused();
 expect([h.lookups,h.matrix,h.calls.length]).toEqual([0,0,h.initial]);await unchanged(p,h);
 if(ign)await shot(p,t,'alerte');
 await amount(p).fill('42.25');await expect(status(p)).toContainText('646,0 km utiles');
 await only(p).check();await compare(p);await choose(p);await unchanged(p,h);
});
test('AUT-01 • sans profil, sans réservoir et sans niveau automatique',async({page:p})=>{
 const h=await setup(p,{vehicle:null});await expect(use(p)).toBeHidden();await expect(amount(p)).toHaveValue('');
 await amount(p).fill('10');await compare(p);await expect(only(p)).toBeEnabled();await unchanged(p,h);
});
test('AUT-03 • un filtre strict subsiste pendant la correction, sans nouvelle requête',async({page:p},t)=>{
 const h=await setup(p);await amount(p).fill('40');await only(p).check();await compare(p);
 const before=[h.lookups,h.matrix,h.calls.length];await capacity(p).fill('38');await expect(only(p)).toBeChecked();
 await expect(status(p)).toContainText('Filtre de portée conservé');await expect(select(p)).toHaveCount(0);
 await expect(el(p,'eligibleCount')).toHaveText('0');await shot(p,t,'filtre');
 await amount(p).fill('');await expect(only(p)).toBeChecked();await amount(p).fill('38');
 await expect(only(p)).toBeChecked();await expect(select(p)).toBeVisible();
 expect([h.lookups,h.matrix,h.calls.length]).toEqual(before);await unchanged(p,h);
});
test('AUT-03 • changer d’unité conserve le filtre puis son retrait est explicite',async({page:p})=>{
 const h=await setup(p);await use(p).click();await amount(p).fill('4');await only(p).check();
 await mode(p).selectOption('km');await expect(only(p)).toBeChecked();await expect(el(p,'rangeTank')).toBeHidden();
 await expect(amount(p)).toHaveValue('');await expect(capacity(p)).toHaveValue('');
 await search(p).click();await expect(amount(p)).toBeFocused();expect(h.lookups).toBe(0);
 await amount(p).fill('60');await compare(p);await mode(p).selectOption('none');
 await expect(only(p)).not.toBeChecked();await expect(only(p)).toBeDisabled();await expect(status(p)).toContainText('Filtre de portée retiré');
 await unchanged(p,h);
});
test('VEH-02 • la quantité à acheter ne préremplit aucune jauge, même après modification',async({page:p})=>{
 const h=await setup(p);await use(p).click();await el(p,'liters').fill('45.5');
 await expect(capacity(p)).toHaveValue('42.25');await expect(amount(p)).toHaveValue('');
 await amount(p).fill('1.125');await el(p,'reserveKm').fill('0.5');await expect(status(p)).toContainText('17,5 km utiles');
 await compare(p);await unchanged(p,h);
});
test('VEH-08 • un changement de carburant écarte les résultats précédents et les litres du départ',async({page:p})=>{
 const h=await setup(p);await use(p).click();await amount(p).fill('10');await only(p).check();await compare(p);
 await el(p,'stationPreferences').locator('summary').first().click();await el(p,'stationTemporary').locator('summary').click();
 await el(p,'stationTemporaryFuel').selectOption('E85');await el(p,'stationTemporaryCons').fill('8.75');
 await el(p,'stationTemporaryLiters').fill('12.5');await p.locator('#stationTemporaryForm button').click();
 await expect(el(p,'fuel')).toHaveValue('E85');await expect(use(p)).toBeHidden();await expect(amount(p)).toHaveValue('');
 await expect(capacity(p)).toHaveValue('');await expect(only(p)).toBeChecked();await expect(select(p)).toHaveCount(0);
 await unchanged(p,h);
});
test('VEH-08 • réglages détachés et profil sans capacité',async({page:p})=>{
 const h=await setup(p,{vehicle:{...car,capacity:undefined}});await expect(use(p)).toBeHidden();
 await capacity(p).fill('53.5');await amount(p).fill('45');await el(p,'cons').fill('7.5');
 await expect(status(p)).toContainText('570,0 km utiles');await expect(capacity(p)).toHaveValue('53.5');
 await compare(p);await unchanged(p,h);
});
test('AUT-01 • capacité hors limites avant toute recherche, puis retrait volontaire',async({page:p})=>{
 const h=await setup(p);await amount(p).fill('25');
 for(const v of ['0','2001','-3']){
  await capacity(p).fill(v);await search(p).click();await expect(capacity(p)).toBeFocused();
  await expect(status(p)).toContainText('1 et 2 000 L');expect(h.lookups).toBe(0);
 }
 await capacity(p).fill('');await compare(p);await unchanged(p,h);
});
test('AUT-03 • zéro, marge trop faible puis réserve réduite sans nouvelle recherche',async({page:p})=>{
 const h=await setup(p);await amount(p).fill('0');await expect(status(p)).toContainText('0,0 km utiles');
 await only(p).check();await search(p).click();await expect(el(p,'testedCount')).toHaveText('1');
 const before=h.lookups;await expect(select(p)).toHaveCount(0);await amount(p).fill('1.875');
 await expect(select(p)).toHaveCount(0);await el(p,'reserveKm').fill('29.5');await expect(select(p)).toBeVisible();
 expect(h.lookups).toBe(before);await unchanged(p,h);
});
test('ARR-04 • une correction pendant l’aperçu retire la possibilité de confirmer l’ancienne proposition',async({page:p})=>{
 const h=await setup(p);await amount(p).fill('26');await compare(p);await select(p).click();
 await expect(el(p,'stationPreviewConfirm')).toBeEnabled();await capacity(p).evaluate(e=>{
  e.value='13';e.dispatchEvent(new Event('input',{bubbles:true}));
 });
 await expect(el(p,'stationPreviewDialog')).toBeHidden();await expect(el(p,'selectedStop')).toBeHidden();
 await expect(select(p)).toHaveCount(0);await capacity(p).fill('30');await choose(p);await unchanged(p,h);
});
test('ARR-04 • nouvelle portée trop courte, arrêt conservé mais guidage à revoir',async({page:p},t)=>{
 const h=await setup(p);await amount(p).fill('25');await only(p).check();await compare(p);await choose(p);
 await amount(p).fill('0');await expect(status(p)).toContainText('hors de la nouvelle portée');
 const calls=h.calls.length;await el(p,'guidanceOpen').click();await expect(el(p,'guidanceDialog')).toBeHidden();
 await expect(amount(p)).toBeFocused();await expect(el(p,'selectedStop')).toContainText('Station 101');await shot(p,t,'arret');
 expect(h.calls).toHaveLength(calls);await unchanged(p,h);await amount(p).fill('25');
 await begin(p);await expect.poll(()=>watches(p)).toBe(1);expect(h.errors).toEqual([]);
});
test('AUT-05 • en guidage reprise manuelle du réservoir ponctuel, sans transférer le niveau',async({page:p},t)=>{
 const h=await setup(p);await amount(p).fill('16');await capacity(p).fill('50.5');await compare(p);await choose(p);
 await begin(p);await fix(p,start);await el(p,'guidanceMoreButton').click();await el(p,'guidanceRangeOpen').click();
 await el(p,'guidanceRangeMode').selectOption('liters');await expect(el(p,'guidanceRangeAmount')).toHaveValue('');
 await expect(el(p,'guidanceRangeCapacity')).toHaveValue('');await expect(el(p,'guidanceTankUse')).toContainText('Réservoir du départ · 50,5 L');
 await el(p,'guidanceTankUse').click();await expect(el(p,'guidanceRangeCapacity')).toHaveValue('50.5');
 await expect(el(p,'guidanceRangeAmount')).toHaveValue('');expect(await watches(p)).toBe(1);
 await t.attach('depart-guidage',{body:await p.screenshot(),contentType:'image/png'});expect(h.errors).toEqual([]);
});
test('VEH-08 • un nouveau départ efface le niveau et la capacité',async({page:p})=>{
 const h=await setup(p);await use(p).click();await amount(p).fill('15');await only(p).check();
 await el(p,'start').evaluate(e=>{e.value='Autre départ';e.dispatchEvent(new Event('input',{bubbles:true}))});
 await expect(mode(p)).toHaveValue('none');await expect(only(p)).not.toBeChecked();await expect(amount(p)).toHaveValue('');
 await expect(capacity(p)).toHaveValue('');expect(h.lookups).toBe(0);expect(h.errors).toEqual([]);
});
const saved=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('dragonroute.prepared.v12.public')));
async function save(p){
 await el(p,'savePreparationBtn').click();await el(p,'preparedName').fill('Voyage public');
 await el(p,'preparedConfirm').check();await el(p,'preparedSave').click();
 await expect(el(p,'preparedMessage')).toContainText('Préparation enregistrée');
 return (await saved(p)).entries[0].preferences;
}
test('AUT-05 • sauvegarde impossible pour une déclaration incohérente',async({page:p})=>{
 const h=await setup(p);await amount(p).fill('50');await use(p).click();await el(p,'savePreparationBtn').click();
 await expect(el(p,'preparedMessage')).toContainText('42,25 L');expect(await saved(p)).toBeNull();await unchanged(p,h);
});
for(const withTank of [false,true])test('AUT-05 • préparation reprise '+(withTank?'avec réservoir':'sans capacité'),async({page:p},t)=>{
 const h=await setup(p);await amount(p).fill('12.75');await el(p,'reserveKm').fill('12.5');
 if(withTank)await use(p).click();await only(p).check();const entry=await save(p);
 expect(entry.rangeCapacity).toBe(withTank?42.25:undefined);expect(entry.rangeValue).toBe(12.75);expect(entry.reserveKm).toBe(12.5);
 await p.reload();await el(p,'preparedBtn').click();await p.locator('[data-prepared-show]').first().click();
 await el(p,'preparedResumeBtn').click();await el(p,'goBtn').click();await expect(el(p,'status')).toContainText('Trajet prêt');
 await expect(only(p)).toBeChecked();await expect(capacity(p)).toHaveValue(withTank?'42.25':'');
 await expect(status(p)).toContainText('Valeur mémorisée');await search(p).click();await expect(el(p,'rangeReconfirm')).toBeFocused();
 await el(p,'reserveKm').fill('12');await expect(el(p,'rangeReconfirm')).toBeVisible();expect(h.lookups).toBe(0);
 if(withTank)await shot(p,t,'reprise');
 await el(p,'rangeReconfirm').click();await expect(amount(p)).toBeFocused();await expect(status(p)).toContainText('192,0 km utiles');
 await compare(p);expect((await saved(p)).entries[0].preferences).toEqual(entry);expect(h.errors).toEqual([]);
});
test('AUT-06 • clavier, contraste et accès sans carte',async({page:p},t)=>{
 const h=await setup(p);await reachable(use(p));await p.keyboard.press('Enter');await expect(amount(p)).toBeFocused();
 await amount(p).fill('51');await checkAccessibility(p,t,'réservoir-départ');await checkOverflow(p);await unchanged(p,h);
});
for(const landscape of [false,true])test('AUT-06 • texte à 200 % et nom long '+(landscape?'paysage':'portrait'),async({page:p})=>{
 const h=await setup(p,{vehicle:{...car,name:'<b>Voiture</b>'+'M'.repeat(60)}});
 if(landscape)await p.setViewportSize({width:844,height:390});await enlargeText(p);await readingOverflow(p);
 await expect(use(p).locator('b')).toHaveCount(0);await expect(use(p)).toContainText('<b>');
 await reachable(use(p));await use(p).click();await amount(p).fill('43');await readingOverflow(p);
 await reachable(search(p));await unchanged(p,h);
});
