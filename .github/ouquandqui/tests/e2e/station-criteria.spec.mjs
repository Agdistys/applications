import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const away=[5.02,45.02],old=[5.003,45],other=[5.001,45];
const field=(p,k)=>p.locator('#guidanceFuel'+k);
const nav=(p,k)=>p.locator('#guidance'+k);
const restore=p=>field(p,'Restore');
const shot=(p,info,name)=>p.screenshot().then(body=>info.attach('criteres-'+name,{body,contentType:'image/png'}));
const stamp=(p,seconds)=>p.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+seconds*1000));
function station(id,point){
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[point[1],point[0]],e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',services_service:['Toilettes'],horaires_automate_24_24:'Oui'};
}
async function setup(p){
 const h=await fixture(p,{leaflet:true});
 h.rows=[station('A',old)];h.lookups=0;
 await p.route('https://data.economie.gouv.fr/**',r=>{h.lookups++;return r.fulfill({json:{total_count:h.rows.length,results:h.rows}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{code:'Ok',distances:[[0,220,950],[220,0,730],[950,730,0]],durations:[[0,22,95],[22,0,73],[95,73,0]]}}));
 await p.evaluate(pt=>{
  window.loc={gets:0,pt};
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=loc.pt;loc.gets++;
   const respond=()=>ok({coords:{longitude,latitude,accuracy:4,speed:0},timestamp:Date.now()});
   if(loc.delay)loc.respond=respond;else respond();
  };
 },start);
 return h;
}
async function drive(p){
 await begin(p);await fix(p,start,{speed:0});
}
async function openFilters(p){
 await field(p,'Filters').evaluate(e=>e.open=true);
}
async function adopt(p,id,{strict=true}={}){
 await field(p,'Open').click();await openFilters(p);
 await field(p,'OnlyRange').setChecked(strict);
 await field(p,'Reserve').fill('2');await field(p,'Range').fill('3');
 await field(p,'MaxKm').fill('1');await field(p,'Search').click();
 await p.locator('[data-guidance-station='+id+']').click();await field(p,'Apply').click();
 await expect(field(p,'Dialog')).toBeHidden();
 await expect(nav(p,'TargetName')).toContainText('Station '+id);
}
async function recalc(p){
 await p.evaluate(pt=>loc.pt=pt,away);
 for(const seconds of [4,7,10])await fix(p,away,{seconds});
 await expect(nav(p,'Summary')).toContainText('guidage recalculé');
 await expect(nav(p,'TripStats')).toBeVisible();
}
async function check(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
async function prepared(p){
 await p.locator('#stationsBtn').click();await expect(p.locator('#testedCount')).toHaveText('1');
 await p.locator('#stationFilters').evaluate(e=>e.open=true);
 await p.locator('#maxDetourKm').fill('3');await p.locator('#maxDetourMin').fill('2');
 await p.evaluate(()=>{
  for(const [id,value] of [['rangeMode','km'],['rangeValue','40'],['reserveKm','12']]){
   const f=document.getElementById(id);f.value=value;f.dispatchEvent(new Event('input',{bubbles:true}));
  }
  document.getElementById('rangeOnly').click();
 });
 await p.locator('[data-select=A]').click();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Station A');
 await p.locator('#maxDetourKm').fill('8');await p.locator('#maxDetourMin').fill('');
 await p.locator('#rangeOnly').evaluate(e=>e.click());
 await p.locator('#reserveKm').evaluate(e=>{e.value=6;e.dispatchEvent(new Event('input',{bubbles:true}))});
 await drive(p);await nav(p,'Pause').click();await field(p,'Open').click();
}
test('station ajoutée en pause • la limite de portée suit cet arrêt après sortie de route',async({page:p},info)=>{
 const h=await setup(p);await drive(p);await adopt(p,'A');await fix(p,start,{seconds:1});
 await recalc(p);await shot(p,info,'recalcul');
 await expect(nav(p,'RangeAlert')).toContainText('Portée à revérifier');
 await expect(nav(p,'ReachOpen')).toBeHidden();await expect(nav(p,'RangeForecast')).toBeEmpty();
 await nav(p,'Pause').click();await field(p,'Open').click();
 await expect(field(p,'Range')).toHaveValue('');await expect(field(p,'OnlyRange')).toBeChecked();
 await expect(field(p,'Reserve')).toHaveValue('2');await expect(field(p,'MaxKm')).toHaveValue('1');
 expect(await watches(p)).toBe(2);expect(await p.evaluate(()=>loc.gets)).toBe(2);await check(p,h);
});
test('station préparée • conserver la sélection confirmée malgré la modification de la liste',async({page:p},info)=>{
 const h=await setup(p);await prepared(p);
 await shot(p,info,'choix');
 await expect(field(p,'MaxKm')).toHaveValue('3');await expect(field(p,'MaxMin')).toHaveValue('2');
 await expect(field(p,'OnlyRange')).toBeChecked();await expect(field(p,'Range')).toHaveValue('');
 await expect(field(p,'Reserve')).toHaveValue('12');await expect(field(p,'Filters')).toHaveAttribute('open','');
 await field(p,'Search').click();await expect(field(p,'Range')).toBeFocused();
 expect(await p.evaluate(()=>loc.gets)).toBe(0);await check(p,h);
});
test('critères de la préparation • restauration au clavier sans emprunter une valeur ancienne',async({page:p},info)=>{
 const h=await setup(p);await prepared(p);
 await expect(restore(p)).toBeHidden();
 await expect(field(p,'RangeLabel')).toHaveText('requise pour ce filtre');
 await field(p,'OnlyRange').uncheck();
 await expect(field(p,'RangeLabel')).toHaveText('facultative');
 await field(p,'Reserve').fill('0');await field(p,'Range').fill('75');
 await field(p,'MaxKm').fill('');await field(p,'MaxMin').fill('0');
 await field(p,'Settings').evaluate(e=>e.open=true);
 await field(p,'Type').selectOption('E85');
 await field(p,'Mode').selectOption('near');await field(p,'Near').fill('5');
 await expect(field(p,'Status')).not.toContainText('Renseigner l’autonomie');
 await reachable(restore(p));await target44(restore(p));await shot(p,info,'retour');
 await checkOverflow(p);await checkAccessibility(p,info,'retour');
 await restore(p).press('Enter');await expect(restore(p)).toBeHidden();
 for(const [key,value] of Object.entries({Range:'',Reserve:'12',MaxKm:'3',MaxMin:'2',Type:'E10',Mode:'soon'}))
  await expect(field(p,key)).toHaveValue(value);
 await expect(field(p,'Range')).toBeFocused();await expect(field(p,'OnlyRange')).toBeChecked();
 await expect(field(p,'Range')).toHaveJSProperty('required',true);
 await expect(field(p,'Status')).toHaveText('Critères de l’arrêt repris.');
 expect(await p.evaluate(()=>loc.gets)).toBe(0);
 await check(p,h);
});
for(const initial of [true,false]){
 test('station B • seule la portée '+(initial?'indicative':'imposée')+' de la remplaçante fait foi',async({page:p})=>{
  const h=await setup(p);await drive(p);await adopt(p,'A',{strict:initial});await fix(p,start,{seconds:1});
  await nav(p,'Pause').click();h.rows=[station('B',other)];
  await adopt(p,'B',{strict:!initial});await fix(p,start,{seconds:2});await recalc(p);
  await expect(nav(p,'TargetName')).toContainText('Station B');
  if(initial)await expect(nav(p,'RangeAlert')).toBeHidden();
  else await expect(nav(p,'RangeAlert')).toContainText('Portée à revérifier');
  await nav(p,'Pause').click();await field(p,'Open').click();
  await expect(field(p,'OnlyRange')).toBeChecked({checked:!initial});
  await expect(field(p,'Range')).toHaveValue('');
  await expect(field(p,'Range')).toHaveJSProperty('required',!initial);
  await check(p,h);
 });
}
test('rétablir interrompt une recherche et invalide sa position tardive',async({page:p})=>{
 const h=await setup(p);await prepared(p);
 await field(p,'Range').fill('30');await field(p,'MaxKm').fill('6');
 await p.evaluate(()=>loc.delay=true);const before=h.calls.length;
 await field(p,'Search').click();await expect.poll(()=>p.evaluate(()=>!!loc.respond)).toBe(true);
 await restore(p).click();await p.evaluate(()=>{loc.delay=false;loc.respond()});
 await expect(field(p,'Search')).toBeEnabled();await expect(field(p,'Apply')).toBeHidden();
 await expect(field(p,'Range')).toHaveValue('');await expect(field(p,'MaxKm')).toHaveValue('3');
 await field(p,'Close').click();await expect(nav(p,'TargetName')).toContainText('Station A');
 expect(h.calls).toHaveLength(before);expect(await watches(p)).toBe(1);await check(p,h);
});
test('proposition expirée • la réinitialisation retire le résultat et garde la station',async({page:p})=>{
 const h=await setup(p);await prepared(p);h.rows=[station('B',other)];
 await field(p,'Range').fill('30');await field(p,'Search').click();
 await p.locator('[data-guidance-station=B]').click();await expect(field(p,'Apply')).toBeVisible();
 await stamp(p,301);await restore(p).click();
 await expect(field(p,'Apply')).toBeHidden();await expect(p.locator('[data-guidance-station]')).toHaveCount(0);
 await expect(field(p,'Range')).toHaveValue('');await expect(nav(p,'TargetName')).toContainText('Station A');
 await expect(field(p,'Search')).toBeEnabled();expect(await watches(p)).toBe(1);await check(p,h);
});
test('ajouter puis revenir à remplacer • texte agrandi et choix non adoptés',async({page:p},info)=>{
 const h=await setup(p);await drive(p);await adopt(p,'A');await fix(p,start,{seconds:1});await nav(p,'Pause').click();
 await field(p,'Open').click();await field(p,'Reserve').fill('15');
 await p.locator('#fuelAddMode').click();await expect(restore(p)).toBeHidden();
 await expect(field(p,'OnlyRange')).not.toBeChecked();
 await p.locator('#fuelReplaceMode').click();await expect(field(p,'Reserve')).toHaveValue('2');
 await expect(field(p,'OnlyRange')).toBeChecked();
 await enlargeText(p);await field(p,'OnlyRange').uncheck();await readingOverflow(p);await reachable(restore(p));
 await shot(p,info,'agrandi');await restore(p).click();await readingOverflow(p);
 await expect(field(p,'OnlyRange')).toBeChecked();await expect(field(p,'Range')).toHaveValue('');
 await field(p,'Close').click();await expect(nav(p,'Start')).toBeVisible();
 await check(p,h);
});
