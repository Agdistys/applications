import {test,expect} from '@playwright/test';
import {fixture,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const panel=p=>p.locator('#stationDirections'),summary=p=>panel(p).locator('summary');
const body=p=>p.locator('#stationDirectionsBody'),status=p=>p.locator('#stationDirectionsStatus');
const load=p=>p.locator('#stationDirectionsLoad'),confirm=p=>p.locator('#stationPreviewConfirm');
const back=p=>p.locator('#stationDirectionsReturn'),cancel=p=>p.locator('#stationPreviewCancel');
const select=p=>p.locator('[data-select=B]').click();
const collect=p=>p.evaluate(()=>({route:navTest.route(),storage:JSON.stringify({...localStorage}),
 proposal:document.getElementById('stationPreviewDifference').innerText,
 consent:['stationPreviewAcceptPrice','stationPreviewAcceptRange','acceptVariant'].map(id=>document.getElementById(id).checked),
 disabled:document.getElementById('stationPreviewConfirm').disabled}));
async function shot(p,t,n){
 await panel(p).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await t.attach('avant-'+n,{body:await p.screenshot(),contentType:'image/png'});
}
async function setup(p,{ign=false,local=false,old=false,leaflet=false,edit=()=>{}}={}){
 const h=await fixture(p,{ign,leaflet});
 h.prices=0;h.reads=[];h.edit=edit;
 h.control.reply=r=>{
  const url=r.request().url(),u=new URL(url),out=reply(url),route=ign?out:out.routes[0];
  const steps=u.searchParams.get(ign?'getSteps':'steps')==='true';
  if(route.legs.length===2){
   if(!steps&&!local)for(const l of route.legs)l.steps=[];
   else{
    if(steps)h.reads.push(url);
    h.edit(route,out);
    if(steps&&h.onread)return h.onread(r,out);
   }
  }
  return r.fulfill({json:out});
 };
 const station={id:'B',adresse:'Aire B',ville:'Test',cp:'38000',geom:[44.999,5.002],
  e10_prix:1.75,e10_maj:old?'2026-08-01T10:00:00Z':'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
 await p.route('https://data.economie.gouv.fr/**',r=>{
  h.prices++;return r.fulfill({json:{total_count:1,results:[station]}});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{
  code:'Ok',distances:[[0,268,949],[268,0,903],[949,0,0]],durations:[[0,27,95],[27,0,90],[95,0,0]]}}));
 await p.locator('#stationsBtn').click();await expect(p.locator('#testedCount')).toHaveText('1');
 if(old)await p.locator('#stationPriceView').evaluate(el=>{el.value='old';el.dispatchEvent(new Event('input',{bubbles:true}))});
 await select(p);await expect(p.locator('#stationPreviewBody')).toBeVisible();
 await expect(body(p)).toBeHidden();h.prior=await collect(p);h.count=h.prices;h.start=h.calls.length;
 return h;
}
async function stable(p,h){
 expect(await collect(p)).toEqual(h.prior);expect(await watches(p)).toBe(0);
 expect(h.prices).toBe(h.count);expect(h.errors).toEqual([]);
}
async function show(p){
 await summary(p).click();await expect(load(p)).toHaveText('Charger les manœuvres');await load(p).click();
}
async function ready(p){
 await expect(body(p)).toContainText('Aire B');
 await expect(body(p).locator('h5')).toHaveText(['Vers la station','Au départ de la station']);
 await expect(body(p).locator('li')).toHaveCount(2);await expect(back(p)).toBeVisible();
}
for(const ign of [false,true]){
 const name=ign?'IGN':'OSRM';
 test(name+' • lecture à la demande, réouverture et retour au trajet',async({page:p},t)=>{
  const h=await setup(p,{ign,leaflet:true});
  await summary(p).click();await expect(status(p)).toContainText(name);
  expect(h.calls.length).toBe(h.start);expect(h.reads).toEqual([]);
  await load(p).click();await ready(p);await stable(p,h);
  const u=new URL(h.reads[0]);
  if(ign){
   expect(u.hostname).toBe('data.geopf.fr');expect(u.searchParams.get('constraints')).toContain('autoroute');
   expect(u.searchParams.get('intermediates')).toBe('5.002,44.999');
  }else expect(u.pathname).toContain('5,45;5.002,44.999;5.005,45.005');
  await shot(p,t,ign?'ign':'lecture');await back(p).click();await expect(summary(p)).toBeFocused();
  await summary(p).press('Enter');await ready(p);await summary(p).press('Escape');
  await expect(body(p)).toBeHidden();await expect(summary(p)).toBeFocused();expect(h.calls.length).toBe(h.start+1);
  await stable(p,h);await cancel(p).click();await expect(p.locator('#stationPreviewDialog')).toBeHidden();
  expect(await p.evaluate(()=>navTest.route())).toBe(h.before.route);await expect(body(p)).toBeEmpty();
 });
 test(name+' • indications déjà présentes, lecture hors ligne sans appel',async({page:p})=>{
  const h=await setup(p,{ign,local:true});await p.context().setOffline(true);
  await summary(p).click();await ready(p);await expect(load(p)).toBeHidden();expect(h.calls.length).toBe(h.start);
  await stable(p,h);
 });
 for(const fault of ['tracé','étapes','repères','instruction']){
  test(name+' • refus de la réponse modifiée, '+fault,async({page:p})=>{
   const h=await setup(p,{ign,edit:(r,out)=>{
    if(fault==='tracé')r.geometry.coordinates[1][0]+=.001;
    if(fault==='étapes'){r.legs[0].duration+=5;r.legs[1].duration-=5}
    if(fault==='repères'){
     if(ign)r.legs[0].end='6,45';else out.waypoints[1].location=[6,45];
    }
    if(fault==='instruction')r.legs[1].steps=[];
   }});
   await show(p);await expect(status(p)).toContainText('non vérifiables');
   await expect(body(p)).toBeEmpty();await stable(p,h);
   h.edit=()=>{};await load(p).click();await ready(p);await stable(p,h);
   expect(h.reads.length).toBe(2);
  });
 }
}

test('hors connexion puis retour du réseau sans chargement automatique',async({page:p})=>{
 const h=await setup(p);await p.context().setOffline(true);await show(p);
 await expect(status(p)).toContainText('Sans réseau');await p.context().setOffline(false);
 expect(h.calls.length).toBe(h.start);await load(p).click();await ready(p);await stable(p,h);
});
test('prix ancien • la lecture ne confirme ni la réserve ni l’arrêt',async({page:p})=>{
 const h=await setup(p,{old:true});await expect(confirm(p)).toBeDisabled();
 await show(p);await ready(p);await stable(p,h);await back(p).click();
 await p.locator('#stationPreviewAcceptPrice').check();await expect(confirm(p)).toBeEnabled();
 await confirm(p).click();await expect(p.locator('#stationPreviewDialog')).toBeHidden();
 await expect(body(p)).toBeEmpty();expect(await watches(p)).toBe(0);
});
for(const event of ['interrompre','refermer','annuler','masquer','paramètre']){
 test('réponse tardive • '+event,async({page:p})=>{
  const h=await setup(p);
  let deliver;
  h.onread=(r,out)=>new Promise(resolve=>{deliver=async()=>{
   out.routes[0].legs[0].steps[1].name='Indication périmée';
   try{await r.fulfill({json:out})}catch{}finally{resolve()}
  }});
  await show(p);await expect.poll(()=>!!deliver).toBe(true);
  await expect(load(p)).toHaveText('Interrompre');
  if(event==='interrompre')await load(p).click();
  if(event==='refermer')await summary(p).click();
  if(event==='annuler'){await cancel(p).click();await select(p);await expect(p.locator('#stationPreviewBody')).toBeVisible()}
  if(event==='masquer')await p.evaluate(()=>{
   Object.defineProperty(document,'hidden',{value:true,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  });
  if(event==='paramètre')await p.evaluate(()=>{document.querySelector('#maxDetourKm').value='2'});
  h.onread=null;
  if(event==='paramètre'){
   await deliver();await expect(panel(p)).not.toHaveAttribute('open','');
   await expect(body(p)).toBeEmpty();await expect(load(p)).toBeHidden();
   await cancel(p).click();expect(await p.evaluate(()=>navTest.route())).toBe(h.before.route);return;
  }
  if(['refermer','annuler'].includes(event))await summary(p).click();
  await expect(load(p)).toHaveText(event==='annuler'?'Charger les manœuvres':'Réessayer');
  await load(p).click();await ready(p);await deliver();await expect(body(p)).not.toContainText('périmée');
  await stable(p,h);
 });
}
test('clavier, très grandes lettres et nom de voie contenant du balisage',async({page:p},t)=>{
 const h=await setup(p,{edit:r=>r.legs[0].steps[1].name='Rue <publique> '+'É'.repeat(145)});
 await summary(p).press('Enter');await target44(load(p));await load(p).press('Enter');await ready(p);
 await expect(body(p)).toContainText('Rue <publique>');await expect(body(p).locator('publique')).toHaveCount(0);
 await checkOverflow(p);await target44(summary(p));await target44(back(p));await checkAccessibility(p,t,'station-avant-depart');
 await enlargeText(p);await readingOverflow(p);await p.setViewportSize({width:800,height:360});
 await readingOverflow(p);await reachable(summary(p));await shot(p,t,'paysage');
 await back(p).press('Enter');await expect(summary(p)).toBeFocused();await stable(p,h);
});
