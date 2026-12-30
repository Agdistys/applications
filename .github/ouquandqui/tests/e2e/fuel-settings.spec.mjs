import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches,road,end} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {prepare,adopt} from '../helpers/fuel-plan.mjs';

const fuel=(p,id)=>p.locator('#guidanceFuel'+id),range=(p,id)=>p.locator('#guidanceRange'+id);
const click=(p,id)=>fuel(p,id).click();
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('reglages-carburant-'+n,{body,contentType:'image/png'}));
const point=[5.003,45];
const record={id:'B',adresse:'Station B',cp:'38000',ville:'Test',geom:[45,5.001],
 e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',services_service:['Toilettes'],horaires_automate_24_24:'Oui'};

async function locate(p,h){
 h.lookups=0;
 await p.route('https://data.economie.gouv.fr/**',r=>{
  h.lookups++;
  return r.fulfill({json:{total_count:1,results:[record]}});
 });
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;
   ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
  };
 },start);
}
async function startTrip(p,{ign=false,via=false}={}){
 const h=await fixture(p,{ign,leaflet:ign});
 if(via)await p.evaluate(({path,point})=>navTest.station(path,point,'Ancienne station'),
  {path:road([start,point,end],ign?'ign':'osrm'),point});
 await locate(p,h);await begin(p);await fix(p,start);
 return h;
}
async function declare(p,{amount='11.6',cons='7.25',reserve='11.5',mode='km'}={}){
 await p.locator('#guidanceMoreButton').click();await range(p,'Open').click();
 await range(p,'Mode').selectOption(mode);await range(p,'Amount').fill(amount);
 await range(p,'Cons').fill(cons);await range(p,'Reserve').fill(reserve);await range(p,'Save').click();
 await expect(range(p,'Dialog')).toBeHidden();
 await p.locator('#guidanceMoreButton').click();
 for(const seconds of [1,2,3])await fix(p,start,{seconds,speed:0});
}
async function fields(p,values){
 for(const [suffix,v] of Object.entries(values))await expect(fuel(p,suffix)).toHaveValue(v);
}
async function compare(p){
 await click(p,'Search');await p.locator('[data-guidance-station=B]').click();
 await expect(fuel(p,'Apply')).toBeEnabled();
}
async function unchanged(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
async function adopted(p,opts={}){
 const h=await fixture(p),before=h.before;
 await prepare(p,h,opts);h.before=before;
 await adopt(p);await locate(p,h);
 await p.locator('[data-multi-active="guidance"]').click();await p.locator('#guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(1);await fix(p,start);
 await p.locator('#guidancePause').click();await click(p,'Open');
 await expect(p.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');return h;
}
for(const ign of [false,true])for(const via of [false,true]){
 test((ign?'IGN':'OSRM')+' • alerte décimale, '+(via?'remplacement':'ajout')+', confirmation et reprise',async({page:p},t)=>{
  const h=await startTrip(p,{ign,via});await declare(p);
  await expect(fuel(p,'Open')).toHaveAttribute('data-range-action',via?'replace':'search');
  await click(p,'Open');await fields(p,{Range:'',Cons:'7.25',Reserve:'11.5'});
  await expect(fuel(p,'RangeReuse')).toHaveText('Je confirme 11,6 km · réserve 11,5 km · 7,25 L/100 km');
  if(!ign&&!via)await shot(p,t,'alerte');
  await click(p,'RangeReuse');await fields(p,{Range:'11.6',Cons:'7.25',Reserve:'11.5'});
  await expect(fuel(p,'SettingsSummary')).toContainText('7,25 L/100 km');
  await expect(fuel(p,'FiltersSummary')).toContainText('réserve 11,5 km');
  await expect(fuel(p,'Range')).toBeFocused();
  expect(await fuel(p,'Form').evaluate(f=>f.checkValidity())).toBe(true);
  expect(h.lookups).toBe(0);expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);
  await fuel(p,'OnlyRange').check();
  await compare(p);if(ign&&via)await shot(p,t,'choix');
  await click(p,'Apply');await expect(fuel(p,'Dialog')).toBeHidden();
  await expect(p.locator('#guidanceTargetName')).toContainText('Station B');
  expect(await watches(p)).toBe(3);await fix(p,start,{seconds:5});
  await expect(range(p,'Alert')).toContainText('réactualiser');
  await p.locator('#guidancePause').click();await click(p,'Open');
  await fields(p,{Range:'',Cons:'7.25',Reserve:'11.5'});
  await expect(fuel(p,'RangeReuse')).toBeHidden();
  await expect(fuel(p,'RangeSnapshot')).toContainText('Trajet modifié');
  await expect(fuel(p,'OnlyRange')).toBeChecked();
  const reads=h.lookups;await click(p,'Search');expect(h.lookups).toBe(reads);
  await expect(fuel(p,'Range')).toBeFocused();
  if(!ign&&via)await shot(p,t,'actualiser');
  await click(p,'Close');await unchanged(p,h);
 });
}
test('parcours adopté • retrouver les quantités propres à la station après un changement de mode',async({page:p},t)=>{
 const h=await adopted(p,{first:'12.75'});
 await fields(p,{Liters:'12.75',Cons:'7.25',Reserve:'11.5',Range:''});
 await expect(fuel(p,'SettingsSummary')).toContainText('12,75 L · 7,25 L/100 km');
 await p.locator('#fuelAddMode').click();
 await fields(p,{Liters:'40',Cons:'7.25',Reserve:'11.5',Range:''});
 await p.locator('#fuelReplaceMode').click();await fields(p,{Liters:'12.75',Range:''});
 await click(p,'Temporary');await fuel(p,'Cons').fill('6.25');
 await expect(fuel(p,'Restore')).toBeVisible();await click(p,'Restore');
 await fields(p,{Liters:'12.75',Cons:'7.25',Reserve:'11.5',Range:''});
 await checkOverflow(p);await shot(p,t,'parcours');
 expect(h.lookups).toBe(0);expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
 await unchanged(p,h);
});
test('parcours adopté • vérifier et remplacer une station sans renoncer à la suivante',async({page:p},t)=>{
 const h=await adopted(p,{first:'8.25',cons:'7.235',reserve:'21.75'});
 await fields(p,{Liters:'8.25',Cons:'7.235',Reserve:'21.75',Range:''});
 await compare(p);await click(p,'Apply');await expect(fuel(p,'Dialog')).toBeHidden();
 await expect(p.locator('#guidanceTargetName')).toContainText('Station B');
 await expect(p.locator('#guidanceTargetUpcoming')).toContainText('Station 102');
 await fix(p,start,{seconds:2});await p.locator('#guidancePause').click();await click(p,'Open');
 await fields(p,{Liters:'8.25',Cons:'7.235',Reserve:'21.75',Range:''});
 await expect(fuel(p,'RangeReuse')).toBeHidden();await unchanged(p,h);
});
test('parcours adopté • un arrêt sans achat prévu demande une quantité',async({page:p})=>{
 const h=await adopted(p,{first:'0'});
 await fields(p,{Liters:'',Range:'',Reserve:'11.5'});
 await expect(fuel(p,'PresetNote')).toContainText('litres à acheter');
 await click(p,'Search');await expect(fuel(p,'Liters')).toBeFocused();
 expect(h.lookups).toBe(0);
 await fuel(p,'Liters').fill('6.75');await expect(fuel(p,'PresetNote')).toBeEmpty();
 await click(p,'Restore');await expect(fuel(p,'Liters')).toBeFocused();await fields(p,{Liters:''});
 await unchanged(p,h);
});
test('les litres de la déclaration ne deviennent jamais la quantité à acheter',async({page:p})=>{
 const h=await startTrip(p);await declare(p,{amount:'1',mode:'liters',cons:'7.2575',reserve:'10.875'});
 await click(p,'Open');await fields(p,{Liters:'40',Range:'',Cons:'7.2575',Reserve:'10.875'});
 await fuel(p,'Filters').locator('summary').click();
 await expect(fuel(p,'RangeSnapshot')).toContainText('13,7 km · réserve 10,875 km · 7,2575 L/100 km');
 await click(p,'RangeReuse');await fields(p,{Range:'13.7',Liters:'40'});
 await click(p,'Close');await click(p,'Open');await fields(p,{Range:''});
 expect(h.lookups).toBe(0);await unchanged(p,h);
});
test('reprise personnelle • conserver les filtres choisis avant confirmation',async({page:p})=>{
 const h=await startTrip(p);await declare(p);await click(p,'Open');
 await click(p,'Temporary');await fuel(p,'Liters').fill('21.75');
 await fuel(p,'Type').selectOption('E85');await fuel(p,'Cons').fill('9.5');
 await fuel(p,'Filters').locator('summary').click();await fuel(p,'MaxKm').fill('0');
 await fuel(p,'Opening').selectOption('compatible');await fuel(p,'OnlyRange').check();
 await fields(p,{Range:'',Cons:'9.5'});
 await click(p,'RangeReuse');
 await fields(p,{Type:'E85',Liters:'21.75',MaxKm:'0',Opening:'compatible',Range:'11.6',Cons:'7.25',Reserve:'11.5'});
 await expect(fuel(p,'OnlyRange')).toBeChecked();
 expect(h.lookups).toBe(0);await unchanged(p,h);
});
test('réserve nulle • le filtre strict écarte une station trop loin sans arrondir en sa faveur',async({page:p})=>{
 const h=await startTrip(p);await declare(p,{amount:'0.199',reserve:'0'});
 await click(p,'Open');await expect(fuel(p,'RangeReuse')).toContainText('0,1 km · réserve 0 km');
 await click(p,'RangeReuse');await fields(p,{Range:'0.1',Reserve:'0'});
 await fuel(p,'Reserve').fill('0.025');await fuel(p,'OnlyRange').check();await click(p,'Search');
 await expect(fuel(p,'Status')).not.toContainText('Choisir les critères');
 await expect(fuel(p,'Search')).toBeEnabled();await expect(p.locator('[data-guidance-station=B]')).toHaveCount(0);
 expect(h.lookups).toBeGreaterThan(0);
 await fuel(p,'Reserve').fill('0.02');await compare(p);await unchanged(p,h);
});
test('une estimation sous les 100 m ne se transforme pas en zéro à confirmer',async({page:p})=>{
 const h=await startTrip(p);await declare(p,{amount:'0.095',reserve:'0'});
 await click(p,'Open');await expect(fuel(p,'RangeReuse')).toBeHidden();
 await fields(p,{Range:'',Reserve:'0'});await unchanged(p,h);
});
test('contrôles invalides • consommation et réserve hors limites bloquent le GPS',async({page:p})=>{
 const h=await startTrip(p);await click(p,'Open');await click(p,'Temporary');
 await fuel(p,'Cons').fill('100.01');await click(p,'Search');await expect(fuel(p,'Cons')).toBeFocused();
 await fuel(p,'Cons').fill('7.225');await fuel(p,'Filters').locator('summary').click();
 await fuel(p,'Reserve').fill('-0.1');await click(p,'Search');await expect(fuel(p,'Reserve')).toBeFocused();
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);expect(h.lookups).toBe(0);await unchanged(p,h);
});
test('alertes • texte agrandi, clavier et retour sur le champ',async({page:p},t)=>{
 const h=await startTrip(p);await declare(p);await click(p,'Open');
 await enlargeText(p);await checkOverflow(p);await readingOverflow(p);await reachable(fuel(p,'RangeReuse'));await target44(fuel(p,'RangeReuse'));
 await fuel(p,'RangeReuse').focus();await p.keyboard.press('Enter');await expect(fuel(p,'Range')).toBeFocused();
 await checkOverflow(p);await readingOverflow(p);await unchanged(p,h);
});
test('lecture accessible • quantité, réserve et consommation précises',async({page:p},t)=>{
 const h=await startTrip(p);await declare(p);await click(p,'Open');
 await checkAccessibility(p,t,'reglages-essence');await click(p,'RangeReuse');
 await checkOverflow(p);await shot(p,t,'declaration');await unchanged(p,h);
});
test('un nouveau carburant efface uniquement une estimation reprise',async({page:p})=>{
 const h=await startTrip(p);await declare(p);await click(p,'Open');await click(p,'RangeReuse');
 await click(p,'Temporary');await fuel(p,'Type').selectOption('E85');
 await fields(p,{Range:'',Reserve:'11.5'});await expect(fuel(p,'RangeSnapshot')).toContainText('Réglage modifié');
 await fuel(p,'Range').fill('26.5');await fuel(p,'Cons').fill('7.65');
 await fields(p,{Range:'26.5',Cons:'7.65'});expect(h.lookups).toBe(0);await unchanged(p,h);
});
test('le véhicule mémorisé exige une nouvelle confirmation après une reprise',async({page:p})=>{
 const profile={version:4,vehicles:[{id:'car',name:'Voiture publique',type:'car',fuel:'E85',cons:8,liters:35}],
  activeVehicleId:'car',preferences:{defaultMode:'car',lastMode:null,theme:'day'},folders:[],addresses:[],stations:[]};
 await p.addInitScript(data=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify(data)),profile);
 const h=await startTrip(p);await declare(p);await click(p,'Open');await click(p,'RangeReuse');
 await fuel(p,'OnlyRange').check();await click(p,'Preset');
 await fields(p,{Type:'E85',Liters:'35',Cons:'8',Range:'',Reserve:'11.5'});
 await expect(fuel(p,'PresetNote')).toContainText('Voiture publique');
 await click(p,'Search');expect(h.lookups).toBe(0);await unchanged(p,h);
});
test('corriger la consommation invalide une proposition même si le carburant ne change pas',async({page:p})=>{
 const h=await startTrip(p);await declare(p);await click(p,'Open');await click(p,'RangeReuse');
 await compare(p);await click(p,'Temporary');await fuel(p,'Cons').fill('7.285');
 await fields(p,{Range:''});await expect(fuel(p,'Apply')).toBeHidden();
 await expect(p.locator('[data-guidance-station=B]')).toHaveCount(0);expect(await watches(p)).toBe(2);await unchanged(p,h);
});
test('modifier seulement la quantité à acheter conserve le choix de reprendre l’estimation',async({page:p})=>{
 const h=await startTrip(p);await declare(p);await click(p,'Open');await click(p,'RangeReuse');
 await click(p,'Temporary');await fuel(p,'Liters').fill('22.65');await fields(p,{Range:'11.6',Liters:'22.65'});
 await expect(fuel(p,'SettingsSummary')).toContainText('22,65 L');
 await compare(p);await unchanged(p,h);
});
test('porter la réserve à zéro ne valide pas une distance absente',async({page:p})=>{
 const h=await startTrip(p);await click(p,'Open');await fuel(p,'Filters').locator('summary').click();
 await fuel(p,'Reserve').fill('0');await fuel(p,'OnlyRange').check();await click(p,'Search');
 await expect(fuel(p,'Range')).toBeFocused();expect(h.lookups).toBe(0);await unchanged(p,h);
});
test('mode paysage • lecture de l’offre puis retour à la conduite sans recherche',async({page:p},t)=>{
 await p.setViewportSize({width:740,height:360});
 const h=await startTrip(p);await declare(p);await click(p,'Open');
 await reachable(fuel(p,'RangeReuse'));await click(p,'RangeReuse');await checkOverflow(p);
 await fields(p,{Range:'11.6'});await click(p,'Close');await expect(fuel(p,'Dialog')).toBeHidden();
 expect(h.lookups).toBe(0);await unchanged(p,h);
});
