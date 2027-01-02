import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches,end,reply,road} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {prepare,adopt} from '../helpers/fuel-plan.mjs';
import {sample,enter,access,address} from '../helpers/recessed-station.mjs';

const fuel=(p,id)=>p.locator('#guidanceFuel'+id),range=(p,id)=>p.locator('#guidanceRange'+id);
const fill=(p,id='')=>p.locator('#guidanceFill'+id);
const pump=p=>p.locator('#guidancePumpOpen'),next=p=>p.locator('#guidanceContinue');
const click=(p,id)=>fuel(p,id).click();
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('achat-pompe-'+n,{body,contentType:'image/png'}));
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
async function choose(p,{id='101',type='E85',liters='12.75',cons='7.25',reserve='11.5'}={}){
 await click(p,'Open');await click(p,'Temporary');await fuel(p,'Type').selectOption(type);
 await fuel(p,'Liters').fill(liters);await fuel(p,'Cons').fill(cons);
 if(!await fuel(p,'Reserve').isVisible())await fuel(p,'Filters').locator('summary').click();
 await fuel(p,'Reserve').fill(reserve);await click(p,'Search');
 await p.locator('[data-guidance-station="'+id+'"]').click();await click(p,'Apply');
 await expect(fuel(p,'Dialog')).toBeHidden();
 await expect(p.locator('#guidanceTargetName')).toContainText('Station '+id);
}
async function arrive(p,pt=first,seconds=12){
 await p.evaluate(pt=>gpsTest.here=pt,pt);
 await fix(p,pt,{seconds,speed:0});await expect(next(p)).toBeHidden();
 await fix(p,pt,{seconds:seconds+3,speed:0});await expect(next(p)).toBeVisible();
}
async function drive(p,{ign=false,via=false,change=false,options={}}={}){
 const h=await fixture(p,{ign,leaflet:ign});await configure(p,h);
 if(via)await beforeDrive(p);
 await begin(p);await fix(p,start);
 if(!via||change){
  if(change){h.record=station('102',second);await p.locator('#guidancePause').click()}
  await choose(p,{...options,id:change?'102':'101'});await fix(p,start,{seconds:1});
 }
 h.reads=h.lookups;h.initial=h.calls.length;h.watches=await watches(p);h.gets=await p.evaluate(()=>gpsTest.gets);
 return h;
}
async function stable(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);expect(h.lookups).toBe(h.reads);expect(h.calls).toHaveLength(h.initial);
}
async function openNote(p){
 await pump(p).click();await expect(range(p,'Amount')).toHaveValue('');
 await expect(range(p,'Title')).toBeFocused();
}
for(const ign of [false,true])for(const mode of ['préparation','ajout','remplacement']){
 test((ign?'IGN':'OSRM')+' • '+mode+' et reprise à la pompe',async({page:p},t)=>{
  const change=mode==='remplacement',simple=mode==='préparation';
  const h=await drive(p,{ign,via:mode!=='ajout',change});
  await expect(pump(p)).toBeHidden();await arrive(p,change?second:first);
  const choice=simple?'E10 · 40 L':'E85 · 12,75 L';
  await expect(pump(p)).toContainText(choice);await target44(pump(p));
  if(!ign&&change)await shot(p,t,'arret');
  await openNote(p);
  await expect(fill(p,'Plan')).toHaveText('Achat comparé · '+choice);
  await expect(fill(p,'Title')).toContainText('Station '+(change?'102':'101'));
  await expect(fill(p,'Distance')).toContainText('Arrivée');
  await expect(range(p,'Cons')).toHaveValue(simple?'6.2':'7.25');
  await expect(range(p,'Reserve')).toHaveValue(simple?'30':'11.5');
  await expect(fill(p,'Result')).toContainText('Saisir');
  expect(await p.evaluate(()=>gpsTest.gets)).toBe(h.gets);
  await range(p,'Mode').selectOption('liters');await range(p,'Amount').fill('4.25');
  await expect(fill(p,'Result')).toContainText('Marge estimée');
  await expect(fill(p,'Result')).not.toContainText('Écart');
  if(ign&&!simple&&!change)await shot(p,t,'niveau');
  if(!ign&&simple)await shot(p,t,'preparation');
  await checkOverflow(p);await stable(p,h);
  await p.clock.setFixedTime(new Date('2026-09-17T10:00:18Z'));await range(p,'Save').click();
  await expect(range(p,'Dialog')).toBeHidden();expect(await watches(p)).toBe(h.watches+1);
  await expect(p.locator('#guidanceTargetTitle')).toContainText('Destination');
  await expect(range(p,'Status')).toContainText(simple?'68,5 km':'58,6 km');
  expect(await p.evaluate(()=>gpsTest.gets)).toBe(h.gets+1);await stable(p,h);
 });
}
test('AUT-03 • reprendre les deux réglages au clavier, conserver le niveau saisi',async({page:p},t)=>{
 const h=await drive(p);await arrive(p);await openNote(p);
 await range(p,'Mode').selectOption('liters');await range(p,'Amount').fill('4.25');
 const result=await fill(p,'Result').textContent();
 await range(p,'Reserve').fill('120');await range(p,'Cons').fill('8');
 await expect(fill(p,'Result')).not.toHaveText(result);
 const recall=fill(p,'Recall');await expect(recall).toHaveText('Reprendre 7,25 L/100 km · réserve 11,5 km');
 await target44(recall);await reachable(recall);await shot(p,t,'rappel');await p.keyboard.press('Enter');
 await expect(recall).toBeHidden();await expect(range(p,'Amount')).toBeFocused();
 await expect(range(p,'Amount')).toHaveValue('4.25');await expect(range(p,'Mode')).toHaveValue('liters');
 await expect(fill(p,'Result')).toHaveText(result);await stable(p,h);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(h.gets);
});
test('AUT-02 • une donnée absente efface la prévision, zéro reste explicite',async({page:p})=>{
 const h=await drive(p,{options:{reserve:'0'}});await arrive(p);await openNote(p);
 await expect(range(p,'Reserve')).toHaveValue('0');await range(p,'Amount').fill('100');
 await expect(fill(p,'Result')).toContainText('Marge estimée');await range(p,'Reserve').fill('');
 await expect(fill(p,'Result')).toContainText('Saisir');await expect(fill(p,'Recall')).toContainText('réserve 0 km');
 await fill(p,'Recall').click();await range(p,'Amount').fill('0');await expect(fill(p,'Result')).toContainText('insuffisante');
 await stable(p,h);
});
test('AUT-05 • un refus GPS conserve la déclaration sans relance',async({page:p})=>{
 const h=await drive(p);await arrive(p);await openNote(p);await range(p,'Amount').fill('140');
 await p.evaluate(()=>gpsTest.denied=true);await range(p,'Save').click();
 await expect(range(p,'Note')).toContainText('pause');await expect(range(p,'Dialog')).toBeVisible();
 await expect(range(p,'Amount')).toHaveValue('140');await expect(fill(p,'Plan')).toContainText('E85');
 expect(await watches(p)).toBe(h.watches);expect(await p.evaluate(()=>gpsTest.gets)).toBe(h.gets+1);await stable(p,h);
});
test('AUT-01 • fermer et rouvrir oublie le brouillon, aucun achat déduit',async({page:p})=>{
 const h=await drive(p);await arrive(p);await openNote(p);await range(p,'Amount').fill('18');
 await range(p,'Cons').fill('9');await p.keyboard.press('Escape');await expect(pump(p)).toBeFocused();
 await openNote(p);await expect(range(p,'Cons')).toHaveValue('7.25');await expect(fill(p,'Recall')).toBeHidden();
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeVisible();await stable(p,h);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(h.gets);
});
test('VEH-02 • priorité aux paramètres déclarés en session, reprise volontaire',async({page:p})=>{
 const h=await fixture(p);await configure(p,h);await beforeDrive(p);await begin(p);await fix(p,start);
 await p.locator('#guidanceMoreButton').click();await range(p,'Open').click();
 await range(p,'Amount').fill('100');await range(p,'Cons').fill('9.5');await range(p,'Reserve').fill('15');
 await range(p,'Save').click();await expect(range(p,'Dialog')).toBeHidden();await p.locator('#guidanceMoreButton').click();
 for(const seconds of [1,2,3])await fix(p,start,{seconds,speed:0});
 await arrive(p);await openNote(p);await expect(range(p,'Cons')).toHaveValue('9.5');
 await expect(range(p,'Reserve')).toHaveValue('15');await expect(fill(p,'Plan')).toContainText('E10');
 await fill(p,'Recall').click();await expect(range(p,'Cons')).toHaveValue('6.2');
 await expect(range(p,'Reserve')).toHaveValue('30');await expect(range(p,'Amount')).toHaveValue('');
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);expect(h.errors).toEqual([]);
});
test('ARR-06 • remplacement dans un trajet multi-arrêts, prochaine station conservée',async({page:p},t)=>{
 const h=await fixture(p);await prepare(p,h,{first:'8.25'});await adopt(p);await configure(p,h);h.record=station('103',second);
 await p.locator('[data-multi-active="guidance"]').click();await p.locator('#guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(1);await fix(p,start);await p.locator('#guidancePause').click();
 await choose(p,{id:'103'});await fix(p,start,{seconds:1});await arrive(p,second);await openNote(p);
 await expect(fill(p,'Title')).toContainText('Station 103');await expect(fill(p,'Plan')).toHaveText('Achat comparé · E85 · 12,75 L');
 await expect(fill(p,'Distance')).toContainText('Station 102');await range(p,'Mode').selectOption('liters');
 await range(p,'Amount').fill('5');await expect(fill(p,'Result')).not.toContainText('Écart');
 await expect(fill(p,'Result')).toContainText('Marge estimée');await shot(p,t,'etapes');expect(h.errors).toEqual([]);
});
test('ARR-04 • station en retrait, note locale sans marge inventée',async({page:p},t)=>{
 const path=road([start,access,end]);
 const h=await fixture(p,{routeReply:url=>{const data=reply(url);return data.routes[0].legs.length<2?data:{...data,routes:[path]}}});
 await configure(p,h,address);await beforeDrive(p,true);await begin(p);await sample(p,1,0);await enter(p);
 await sample(p,20,90,0);await sample(p,22,89,0);await openNote(p);
 await expect(fill(p,'Plan')).toContainText('E10 · 40 L');await range(p,'Mode').selectOption('liters');await range(p,'Amount').fill('4');
 await expect(fill(p,'Distance')).toContainText('Retour à la route');await expect(fill(p,'Result')).toBeEmpty();
 await expect(range(p,'Save')).toHaveText('Noter sans repartir');await shot(p,t,'retrait');await range(p,'Save').click();
 await expect(pump(p)).toContainText('4 L');await expect(next(p)).toBeVisible();expect(h.errors).toEqual([]);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);
});
test('AUT-06 • accessibilité du rappel et du formulaire',async({page:p},t)=>{
 const h=await drive(p);await arrive(p);await checkAccessibility(p,t,'pompe-arrêt');await openNote(p);
 await range(p,'Reserve').fill('4');await checkAccessibility(p,t,'pompe-réglages');await stable(p,h);
});
for(const landscape of [false,true])test('AUT-06 • texte agrandi, '+(landscape?'paysage':'portrait'),async({page:p})=>{
 const h=await drive(p,{options:{type:'E10',liters:'17.5'}});await arrive(p);
 if(landscape)await p.setViewportSize({width:844,height:390});await enlargeText(p);await readingOverflow(p);
 await reachable(pump(p));await openNote(p);await range(p,'Cons').fill('');await readingOverflow(p);
 await reachable(fill(p,'Recall'));await fill(p,'Recall').click();await reachable(range(p,'Save'));await stable(p,h);
});
