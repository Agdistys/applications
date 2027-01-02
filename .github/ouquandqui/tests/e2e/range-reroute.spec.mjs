import {test,expect} from '@playwright/test';
import {fixture,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const station=[5.0038,45],away=[5.02,45.02];
const alert=p=>p.locator('#guidanceRangeAlert'),cta=p=>p.locator('#guidanceReachOpen');
const l=(p,id)=>p.locator('#guidance'+id);
const shot=(p,info,name)=>p.screenshot().then(body=>info.attach('portee-'+name,{body,contentType:'image/png'}));
async function startTrip(p,{strict=true,live=false,closing=false}={}){
 const h=await fixture(p,{leaflet:true});
 const rows=[{id:'A',adresse:'Aire A',cp:'38000',ville:'Test',geom:[station[1],station[0]],e10_prix:1.75,horaires_automate_24_24:'Oui',e10_maj:'2026-09-17T09:00:00Z'}];
 if(closing){
  rows[0].horaires_automate_24_24='Non';
  rows[0].horaires=JSON.stringify({'@automate-24-24':'',jour:Array.from({length:7},(_,i)=>({
   '@id':String(i+1),'@nom':['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'][i],
   '@ferme':'',horaire:[{'@ouverture':'08.00','@fermeture':'12.03'}]
  }))});
 }
 h.prices=0;
 await p.route('https://data.economie.gouv.fr/**',r=>{h.prices++;return r.fulfill({json:{total_count:1,results:rows}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{code:'Ok',distances:[[0,220,950],[220,0,730],[950,730,0]],durations:[[0,22,95],[22,0,73],[95,73,0]]}}));
 await p.locator('#stationsBtn').click();await expect(p.locator('#testedCount')).toHaveText('1');
 if(closing){
  await p.locator('#stationFilters').evaluate(e=>e.open=true);
  await p.locator('#stationOpeningFilter').selectOption('compatible');
 }
 if(strict)await p.evaluate(()=>{
  for(const [id,value] of [['rangeMode','km'],['rangeValue','0.3'],['reserveKm','0']]){
   const f=document.getElementById(id);f.value=value;f.dispatchEvent(new Event('input',{bubbles:true}));
  }
  document.getElementById('rangeOnly').click();
 });
 await p.locator('[data-select=A]').click();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Aire A');
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  gpsTest.position={longitude,latitude,speed:0,accuracy:4};
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;
   const respond=()=>ok({coords:gpsTest.position,timestamp:Date.now()-(gpsTest.age||0)});
   if(gpsTest.delay)gpsTest.respond=respond;else respond();
  };
 },start);
 await p.locator('#guidanceOpen').click();await l(p,'Start').click();
 await expect.poll(()=>watches(p)).toBe(1);await fix(p,start,{speed:0});
 await expect(alert(p)).toBeHidden();
 if(live){
  await l(p,'MoreButton').click();await l(p,'RangeOpen').click();
  await declare(p,'1');
  await l(p,'MoreButton').click();await fix(p,start,{seconds:1,speed:0});
  await expect(l(p,'RangeForecast')).toContainText('marge avant réserve');
 }
 await p.evaluate(([longitude,latitude])=>Object.assign(gpsTest.position,{longitude,latitude}),away);
 h.initial=h.calls.length;h.initialPrices=h.prices;h.watchCount=await watches(p);
 return h;
}
async function declare(p,value){
 await l(p,'RangeAmount').fill(value);await l(p,'RangeReserve').fill('0');
 await l(p,'RangeSave').click();await expect(l(p,'RangeDialog')).toBeHidden();
}
async function recalc(p,h){
 for(const seconds of [2,5,8])await fix(p,away,{seconds});
 await expect(l(p,'Summary')).toContainText('guidage recalculé');
 await expect(l(p,'TripStats')).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);expect(await watches(p)).toBe(h.watchCount);
}
async function parked(p){
 await fix(p,away,{seconds:9,speed:0});await expect(cta(p)).toBeHidden();
 await fix(p,away,{seconds:11,speed:0});await expect(cta(p)).toBeVisible();
}
async function stable(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);expect(h.prices).toBe(h.initialPrices);expect(h.calls).toHaveLength(h.initial+1);
}
test('portée imposée au départ • accès allongé, alerte sans interrompre le guidage',async({page:p},info)=>{
 const h=await startTrip(p);await recalc(p,h);
 await shot(p,info,'recalcul');
 await expect(alert(p)).toContainText('Portée à revérifier');
 await expect(cta(p)).toBeHidden();await expect(l(p,'RangeForecast')).toBeEmpty();
 await expect(l(p,'TargetName')).toContainText('Aire A');await expect(l(p,'Pause')).toBeVisible();
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
 await checkOverflow(p);await checkAccessibility(p,info,'recalcul');await stable(p,h);
});
test('nouvelle déclaration à l’arrêt • manque estimé sur le nouveau trajet puis choix de remplacement',async({page:p},info)=>{
 const h=await startTrip(p);await recalc(p,h);await parked(p);
 await shot(p,info,'arret');await checkOverflow(p);await target44(cta(p));
 await expect(l(p,'FuelOpen')).toHaveText('⛽ Changer');
 await cta(p).click();await expect(l(p,'RangeAmount')).toHaveValue('');
 await expect(l(p,'RangeNote')).toContainText('distance hors suivi');
 await declare(p,'1');await fix(p,away,{seconds:12,speed:0});
 await expect(alert(p)).toHaveText('Autonomie estimée insuffisante avant la station.');
 await expect(l(p,'RangeForecast')).toContainText('manque estimé');
 await fix(p,away,{seconds:14,speed:0});await expect(l(p,'FuelOpen')).toHaveText('⛽ Changer');
 await shot(p,info,'manque');
 await l(p,'FuelOpen').click();await expect(l(p,'FuelDialog')).toBeVisible();
 await expect(l(p,'FuelRange')).toHaveValue('');expect(await watches(p)).toBe(2);
 await stable(p,h);
});
test('estimation guidée • ne pas réutiliser les anciens kilomètres pour le remplacement',async({page:p},info)=>{
 const h=await startTrip(p,{strict:false,live:true});await recalc(p,h);
 await expect(alert(p)).toContainText('Portée à revérifier');
 await expect(l(p,'RangeForecast')).toBeEmpty();
 await parked(p);await l(p,'FuelOpen').click();
 await expect(l(p,'FuelDialog')).toBeVisible();await expect(l(p,'FuelRange')).toHaveValue('');
 await expect(l(p,'FuelRangeReuse')).toBeHidden();
 await expect(l(p,'FuelRangeSnapshot')).toContainText('Portée à revérifier');
 await stable(p,h);
});
test('position trop ancienne, imprécise ou en mouvement • seules les valeurs actuelles relancent le suivi',async({page:p})=>{
 const h=await startTrip(p);await recalc(p,h);await parked(p);await cta(p).click();
 await l(p,'RangeAmount').fill('40');
 for(const [age,speed,accuracy,msg] of [[1,0,4,'Nouveau relevé'],[0,8,4,'mouvement'],[0,0,25,'Nouveau relevé']]){
  await p.evaluate(([age,speed,accuracy])=>{gpsTest.age=age;Object.assign(gpsTest.position,{speed,accuracy})},[age,speed,accuracy]);
  await l(p,'RangeSave').click();await expect(l(p,'RangeNote')).toContainText(msg);
  expect(await watches(p)).toBe(1);
 }
 await p.evaluate(()=>Object.assign(gpsTest.position,{accuracy:4}));
 await declare(p,'40');await fix(p,away,{seconds:12,speed:0});
 await expect(alert(p)).toBeHidden();await expect(l(p,'RangeForecast')).toContainText('marge avant réserve');
 await stable(p,h);
});
test('action retirée si le véhicule repart, si le relevé expire ou si le signal est perdu',async({page:p})=>{
 const h=await startTrip(p);await recalc(p,h);await parked(p);
 const next=[5.0198,45.02];await fix(p,next,{seconds:12,speed:9});await expect(cta(p)).toBeHidden();
 await fix(p,next,{seconds:14,speed:0});await fix(p,next,{seconds:16,speed:0});await expect(cta(p)).toBeVisible();
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:19Z'));await expect(cta(p)).toBeHidden();
 await fix(p,next,{seconds:20,speed:0});await fix(p,next,{seconds:22,speed:0});await expect(cta(p)).toBeVisible();
 await fix(p,next,{seconds:23,speed:0,accuracy:90});await expect(cta(p)).toBeHidden();
 await expect(l(p,'FuelOpen')).toHaveAttribute('data-range-action','');
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
 await stable(p,h);
});
test('pause volontaire • annulation et position tardive, puis retrait de la station',async({page:p})=>{
 const h=await startTrip(p);await recalc(p,h);await l(p,'Pause').click();await cta(p).click();
 await p.evaluate(()=>gpsTest.delay=true);await l(p,'RangeAmount').fill('40');await l(p,'RangeSave').click();
 await expect.poll(()=>p.evaluate(()=>!!gpsTest.respond)).toBe(true);
 await l(p,'RangeClose').click();await p.evaluate(()=>{gpsTest.delay=false;gpsTest.respond()});
 await expect(l(p,'Start')).toBeVisible();await expect(cta(p)).toBeFocused();
 await stable(p,h);expect(await watches(p)).toBe(1);
 await l(p,'Skip').click();await p.locator('#skipCalculate').click();
 await p.locator('#skipConfirm').click();await expect.poll(()=>watches(p)).toBe(2);
 await fix(p,away,{seconds:10,speed:0});await expect(alert(p)).toBeHidden();
 await expect(l(p,'TargetTitle')).toContainText('Destination');
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial+2);
});
test('sans déclaration ni filtre de portée, aucun rappel indu',async({page:p})=>{
 const h=await startTrip(p,{strict:false});await recalc(p,h);
 await fix(p,away,{seconds:9,speed:0});await fix(p,away,{seconds:11,speed:0});
 await expect(alert(p)).toBeHidden();await expect(cta(p)).toBeHidden();
 await expect(l(p,'FuelOpen')).toHaveText('⛽ Station');await stable(p,h);
});
test('horaires stricts incompatibles après recalcul • priorité à la station hors filtre',async({page:p})=>{
 const h=await startTrip(p,{closing:true});
 for(const seconds of [2,5,8])await fix(p,away,{seconds});
 await expect(l(p,'Instruction')).toHaveText('Station hors filtre');
 await expect(cta(p)).toBeHidden();await expect(l(p,'Skip')).toBeVisible();
 await expect(l(p,'StationOpening')).toHaveAttribute('data-state','blocked');
 await expect(l(p,'Start')).toHaveText('Revérifier');await stable(p,h);
});
test('texte agrandi, clavier, hors connexion et retour sans nouvelle déclaration',async({page:p},info)=>{
 const h=await startTrip(p);await recalc(p,h);await p.context().setOffline(true);await parked(p);
 await expect(l(p,'FuelOpen')).toHaveAttribute('data-range-action','');
 await enlargeText(p);await readingOverflow(p);await reachable(cta(p));await shot(p,info,'agrandi');
 await cta(p).press('Enter');await expect(l(p,'RangeAmount')).toHaveValue('');
 await readingOverflow(p);await p.keyboard.press('Escape');
 await expect(cta(p)).toBeFocused();await l(p,'Start').click();
 await fix(p,away,{seconds:12,speed:0});await expect(cta(p)).toBeHidden();await expect(alert(p)).toContainText('Portée à revérifier');
 await p.context().setOffline(false);await stable(p,h);
});
test('paysage • retour du signal et contrôle accessible sans couper la manœuvre',async({page:p},info)=>{
 const h=await startTrip(p);await recalc(p,h);
 await p.setViewportSize({width:844,height:390});await parked(p);
 await reachable(cta(p));await checkOverflow(p);await target44(cta(p));
 await expect(l(p,'Instruction')).toContainText('Tourner');
 await shot(p,info,'paysage');
 await fix(p,away,{seconds:12,speed:0,accuracy:90});
 await expect(cta(p)).toBeHidden();
 await fix(p,away,{seconds:14,speed:0});await expect(cta(p)).toBeHidden();
 await fix(p,away,{seconds:16,speed:0});await fix(p,away,{seconds:18,speed:0});
 await expect(cta(p)).toBeVisible();await stable(p,h);
});
