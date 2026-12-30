import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {prepare,adopt} from '../helpers/fuel-plan.mjs';
import {sample,enter,prepare as recessed} from '../helpers/recessed-station.mjs';

const range=(p,id)=>p.locator('#guidanceRange'+id),tank=(p,id='')=>p.locator('#guidanceTank'+id);
const pump=p=>p.locator('#guidancePumpOpen'),result=p=>p.locator('#guidanceFillResult');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('reservoir-'+n,{body,contentType:'image/png'}));
const car={id:'car',name:'Citadine',type:'car',fuel:'E10',cons:6.25,liters:40,capacity:42.25};
async function seed(p,vehicle=car){
 const profile={version:4,vehicles:[vehicle],activeVehicleId:vehicle.id,preferences:{defaultMode:'car',lastMode:null,theme:'day'},folders:[],addresses:[],stations:[]};
 await p.addInitScript(data=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify(data)),profile);
}
async function gps(p,pt=start){
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=(ok,deny)=>{
   gpsTest.gets++;
   const deliver=()=>gpsTest.denied?deny({code:1}):ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
   if(gpsTest.hold)gpsTest.release=deliver;else deliver();
  };
 },pt);
}
async function openRange(p){
 if(!await range(p,'Open').isVisible())await p.locator('#guidanceMoreButton').click();
 await range(p,'Open').click();await expect(range(p,'Dialog')).toBeVisible();
}
async function liters(p){
 await range(p,'Mode').selectOption('liters');await expect(tank(p)).toBeVisible();
}
async function drive(p,{ign=false,vehicle=car,detached=false}={}){
 if(vehicle)await seed(p,vehicle);
 const h=await fixture(p,{ign,prepare:!detached});
 if(detached){
  await p.locator('#cons').evaluate(el=>{el.value='8';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await p.locator('#goBtn').click();await expect(p.locator('#status')).toContainText('Trajet prêt');
 }
 await gps(p);await begin(p);await fix(p,start);h.routes=h.calls.length;await openRange(p);
 await expect(tank(p)).toBeHidden();await liters(p);return h;
}
async function stable(p,h,gets=0,count=1){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.routes);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(gets);expect(await watches(p)).toBe(count);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
}
async function accept(p){
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeHidden();
 await fix(p,start,{seconds:2,speed:0});
}
for(const ign of [true,false]){
 test((ign?'IGN':'OSRM')+' • le réservoir est proposé séparément, sans déduire le niveau',async({page:p},t)=>{
  const h=await drive(p,{ign});
  await expect(range(p,'Capacity')).toHaveValue('');await expect(tank(p,'Use')).toHaveText('Reprendre · Citadine · 42,25 L');
  await target44(tank(p,'Use'));if(ign)await shot(p,t,'profil');
  await tank(p,'Use').click();await expect(range(p,'Amount')).toBeFocused();
  await expect(range(p,'Amount')).toHaveValue('');await expect(range(p,'Capacity')).toHaveValue('42.25');
  await expect(tank(p,'Use')).toBeHidden();await stable(p,h);
  await range(p,'Amount').fill('42.26');await expect(tank(p,'Issue')).toContainText('42,25 L');
  if(!ign)await shot(p,t,'limite');await range(p,'Save').click();
  await expect(range(p,'Note')).toContainText('42,25 L');await stable(p,h);
  await range(p,'Amount').fill('42.25');await expect(tank(p,'Issue')).toBeHidden();
  await expect(range(p,'Note')).not.toContainText('supérieur');await accept(p);await stable(p,h,1,2);
  await openRange(p);await liters(p);await expect(range(p,'Capacity')).toHaveValue('42.25');
  await expect(range(p,'Amount')).toHaveValue('');await stable(p,h,1,2);
 });
}
test('VEH-02 • réglages ponctuels, aucun réservoir du profil imposé',async({page:p})=>{
 const h=await drive(p,{detached:true});await expect(tank(p,'Use')).toBeHidden();
 await range(p,'Capacity').fill('53.5');await range(p,'Amount').fill('50');await accept(p);await stable(p,h,1,2);
});
test('AUT-01 • pas de véhicule enregistré, capacité facultative',async({page:p})=>{
 const h=await drive(p,{vehicle:null});await expect(tank(p,'Use')).toBeHidden();
 await expect(range(p,'Capacity')).toHaveValue('');await range(p,'Amount').fill('47');await accept(p);await stable(p,h,1,2);
});
test('AUT-02 • une capacité corrigée conserve les litres et la consommation',async({page:p},t)=>{
 const h=await drive(p);await range(p,'Amount').fill('44.5');await range(p,'Cons').fill('7.25');
 await range(p,'Capacity').fill('46');await reachable(tank(p,'Use'));await p.keyboard.press('Enter');
 await expect(range(p,'Amount')).toHaveValue('44.5');await expect(range(p,'Cons')).toHaveValue('7.25');
 await expect(range(p,'Amount')).toHaveAttribute('aria-invalid','true');
 await range(p,'Capacity').fill('44.5');await expect(tank(p,'Issue')).toBeHidden();
 await expect(range(p,'Amount')).toHaveAttribute('aria-invalid','false');await shot(p,t,'ponctuel');
 await accept(p);await openRange(p);await liters(p);await expect(range(p,'Capacity')).toHaveValue('44.5');
 await expect(tank(p,'Use')).toContainText('42,25 L');await stable(p,h,1,2);
});
test('VEH-02 • un véhicule sans capacité ne propose jamais les litres à acheter',async({page:p})=>{
 const h=await drive(p,{vehicle:{...car,capacity:undefined}});await expect(tank(p,'Use')).toBeHidden();
 await expect(range(p,'Amount')).toHaveValue('');await expect(range(p,'Capacity')).toHaveValue('');
 await range(p,'Amount').fill('0');await accept(p);await stable(p,h,1,2);
});
test('AUT-01 • capacité hors limites corrigée, aucun relevé prématuré',async({page:p})=>{
 const h=await drive(p);await range(p,'Amount').fill('2');
 for(const bad of ['0','2001','-5']){
  await range(p,'Capacity').fill(bad);await expect(tank(p,'Issue')).toContainText('entre 1 et 2 000');
  await range(p,'Save').click();await expect(range(p,'Dialog')).toBeVisible();await stable(p,h);
 }
 await range(p,'Capacity').fill('');await accept(p);await stable(p,h,1,2);
});
test('AUT-01 • passer en kilomètres neutralise le brouillon invalide et vide le niveau',async({page:p})=>{
 const h=await drive(p);await range(p,'Capacity').fill('0');await range(p,'Amount').fill('15');
 await range(p,'Mode').selectOption('km');await expect(tank(p)).toBeHidden();await expect(range(p,'Capacity')).toBeDisabled();
 await expect(range(p,'Amount')).toHaveValue('');await range(p,'Amount').fill('450');
 await accept(p);await openRange(p);await liters(p);await expect(range(p,'Capacity')).toHaveValue('');
 await stable(p,h,1,2);
});
test('AUT-05 • un changement de capacité annule la vérification en cours',async({page:p})=>{
 const h=await drive(p);await range(p,'Capacity').fill('50');await range(p,'Amount').fill('49');
 await p.evaluate(()=>gpsTest.hold=true);await range(p,'Save').click();await expect(range(p,'Save')).toBeDisabled();
 await tank(p,'Use').click();await p.evaluate(()=>gpsTest.release());
 await expect(range(p,'Save')).toBeEnabled();await expect(range(p,'Dialog')).toBeVisible();
 await expect(tank(p,'Issue')).toContainText('42,25 L');await range(p,'Save').click();await stable(p,h,1);
});
test('AUT-05 • un refus GPS ne valide ni le niveau ni le réservoir',async({page:p})=>{
 const h=await drive(p);await range(p,'Capacity').fill('44');await range(p,'Amount').fill('40');
 await p.evaluate(()=>gpsTest.denied=true);await range(p,'Save').click();await expect(range(p,'Note')).toContainText('pause');
 await expect(range(p,'Capacity')).toHaveValue('44');await p.keyboard.press('Escape');await openRange(p);await liters(p);
 await expect(range(p,'Capacity')).toHaveValue('');await expect(range(p,'Amount')).toHaveValue('');await stable(p,h,1);
});
test('VEH-02 • abandonner un brouillon puis effacer la déclaration',async({page:p})=>{
 const h=await drive(p);await range(p,'Capacity').fill('50.5');await range(p,'Amount').fill('20');
 await accept(p);await openRange(p);await liters(p);await range(p,'Capacity').fill('10');await p.keyboard.press('Escape');
 await openRange(p);await liters(p);await expect(range(p,'Capacity')).toHaveValue('50.5');
 await range(p,'Clear').click();await openRange(p);await liters(p);await expect(range(p,'Capacity')).toHaveValue('');
 await expect(tank(p,'Use')).toBeVisible();await stable(p,h,1,2);
});
test('AUT-01 • un retour en kilomètres conserve seulement la capacité déjà validée',async({page:p})=>{
 const h=await drive(p);await range(p,'Capacity').fill('49');await range(p,'Amount').fill('10');
 await accept(p);await openRange(p);await liters(p);await range(p,'Capacity').fill('53');
 await range(p,'Mode').selectOption('km');await range(p,'Amount').fill('155');
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:04Z'));await range(p,'Save').click();
 await expect(range(p,'Dialog')).toBeHidden();await fix(p,start,{seconds:6,speed:0});
 await openRange(p);await liters(p);await expect(range(p,'Capacity')).toHaveValue('49');await stable(p,h,2,3);
});
test('ARR-04 • station en retrait, note limitée et même capacité au retour',async({page:p},t)=>{
 const h=await recessed(p);await enter(p);await sample(p,20,90,0);await sample(p,22,89,0);
 await pump(p).click();await liters(p);await range(p,'Capacity').fill('32.5');await range(p,'Amount').fill('34');
 await range(p,'Save').click();await expect(range(p,'Note')).toContainText('32,5 L');
 await range(p,'Amount').fill('11');await range(p,'Save').click();await expect(pump(p)).toContainText('11 L');
 await p.locator('#guidanceContinue').click();
 for(const [t,x] of [[120,90],[124,66],[128,47],[132,23]])await sample(p,t,x);
 await sample(p,136,0,0);await pump(p).click();await expect(range(p,'Capacity')).toHaveValue('32.5');
 await expect(range(p,'Amount')).toHaveValue('11');await shot(p,t,'retour');
 await range(p,'Amount').fill('33');await range(p,'Save').click();await expect(range(p,'Note')).toContainText('32,5 L');
 await expect(range(p,'Dialog')).toBeVisible();expect(h.errors).toEqual([]);expect(await watches(p)).toBe(2);
});
for(const fixed of [true,false]){
 test('ARR-06 • parcours adopté '+(fixed?'avec capacité prioritaire':'sans capacité, saisie ponctuelle'),async({page:p},t)=>{
  await seed(p);const h=await fixture(p);await prepare(p,h,{capacity:fixed?'60':''});await adopt(p);
  await p.locator('[data-multi-active="guidance"]').click();await p.locator('#guidanceStart').click();
  await expect.poll(()=>watches(p)).toBe(1);await fix(p,[5.001,45.001],{speed:0,seconds:10});
  await fix(p,[5.001,45.001],{speed:0,seconds:13});await pump(p).click();await liters(p);
  await expect(tank(p,'Use')).toBeHidden();
  if(fixed){
   await expect(tank(p,'Plan')).toContainText('60 L');await expect(range(p,'Capacity')).toBeDisabled();
   await expect(range(p,'Capacity')).toBeHidden();
  }else{
   await expect(tank(p,'Plan')).toBeHidden();await expect(range(p,'Capacity')).toHaveValue('');await range(p,'Capacity').fill('60');
  }
  await range(p,'Amount').fill('50');await expect(result(p)).toContainText('Marge estimée');
  await range(p,'Amount').fill('61');await expect(result(p)).toContainText('capacité déclarée de 60 L');
  if(fixed)await shot(p,t,'parcours');
  await range(p,'Save').click();await expect(range(p,'Dialog')).toBeVisible();
  await range(p,'Amount').fill('60');await expect(result(p)).toContainText('Marge estimée');
  expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);expect(h.errors).toEqual([]);
 });
}
test('AUT-06 • accessibilité du contrôle du réservoir',async({page:p},t)=>{
 const h=await drive(p);await checkAccessibility(p,t,'réservoir');await range(p,'Amount').fill('49');await tank(p,'Use').click();
 await checkAccessibility(p,t,'niveau-excessif');await checkOverflow(p);await stable(p,h);
});
for(const landscape of [false,true])test('AUT-06 • nom long et texte agrandi '+(landscape?'paysage':'portrait'),async({page:p})=>{
 const h=await drive(p,{vehicle:{...car,name:'<b>Véhicule</b>'+'A'.repeat(60)}});
 if(landscape)await p.setViewportSize({width:844,height:390});await enlargeText(p);await readingOverflow(p);
 await expect(tank(p,'Use').locator('b')).toHaveCount(0);await expect(tank(p,'Use')).toContainText('<b>');
 await reachable(tank(p,'Use'));await tank(p,'Use').click();await range(p,'Amount').fill('43');
 await readingOverflow(p);await reachable(range(p,'Save'));await stable(p,h);
});
for(const type of ['E10','E85']){
 test('ARR-04 • station ajoutée en guidage, choix du réservoir avec '+type,async({page:p},t)=>{
  await seed(p);const h=await fixture(p);const point=[5.003,45];
  const row={id:'101',adresse:'Station 101',cp:'38000',ville:'Test',geom:[45,5.003],e10_prix:1.75,
   e10_maj:'2026-09-17T09:00:00Z',e85_prix:.86,e85_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
  await p.route('https://data.economie.gouv.fr/**',r=>r.fulfill({json:{total_count:1,results:[row]}}));
  await gps(p);await begin(p);await fix(p,start);
  const fuel=id=>p.locator('#guidanceFuel'+id);
  await fuel('Open').click();await fuel('Temporary').click();await fuel('Type').selectOption(type);
  await fuel('Liters').fill('12.75');await fuel('Search').click();
  await p.locator('[data-guidance-station="101"]').click();await fuel('Apply').click();
  await expect(fuel('Dialog')).toBeHidden();await fix(p,start,{seconds:1});
  for(const seconds of [12,15])await fix(p,point,{seconds,speed:0});
  await pump(p).click();await liters(p);await expect(p.locator('#guidanceFillPlan')).toContainText(type+' · 12,75 L');
  await expect(range(p,'Amount')).toHaveValue('');await expect(range(p,'Capacity')).toHaveValue('');
  const before=await p.evaluate(()=>gpsTest.gets);
  await range(p,'Amount').fill('43');await expect(result(p)).toContainText('Marge estimée');
  if(type==='E10')await tank(p,'Use').click();
  else{await expect(tank(p,'Use')).toBeHidden();await range(p,'Capacity').fill('42.25')}
  await expect(result(p)).toContainText('capacité déclarée de 42,25 L');
  await range(p,'Save').click();expect(await p.evaluate(()=>gpsTest.gets)).toBe(before);
  await range(p,'Amount').fill('15');await expect(result(p)).toContainText('Marge estimée');
  if(type==='E10')await shot(p,t,'station');
  await gps(p,point);await p.clock.setFixedTime(new Date('2026-09-17T10:00:18Z'));await range(p,'Save').click();
  await expect(range(p,'Dialog')).toBeHidden();await expect(p.locator('#guidanceTargetTitle')).toContainText('Destination');
  expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);expect(h.errors).toEqual([]);
  expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
 });
}
