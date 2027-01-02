import {test,expect} from '@playwright/test';
import {fixture,reply,watches,fix,start} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const go=p=>p.locator('#guidanceStart'),status=p=>p.locator('#guidanceAccess');
const changes=p=>p.locator('#guidanceAccessChanges'),body=p=>p.locator('#stationDirectionsBody');
const review=p=>p.locator('#guidanceStationReview');
const launch=async p=>{await p.locator('#guidanceOpen').click();await go(p).click()};
async function shot(p,t,n){
 await status(p).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
 await t.attach('accord-'+n,{body:await p.screenshot(),contentType:'image/png'});
}
function adjust(r,field,delta){
 const [a,b]=r.legs;a[field]+=delta;a.steps[0][field]+=delta;b[field]-=delta;b.steps[1][field]-=delta;
}
function street(rt,ign,k=0){
 const s=rt.legs[k].steps[1];return ign?s.attributes:s;
}
const revised=(rt,ign)=>{street(rt,ign).name='Chemin des Prés'};
async function setup(p,{ign=false,local=false,read=true,edit=revised,limit=false,hooks=''}={}){
 const h=await fixture(p,{ign,hooks});
 h.prices=0;h.requests=[];h.edit=edit;
 h.control.reply=r=>{
  const url=r.request().url(),out=reply(url),rt=ign?out:out.routes[0];
  const steps=new URL(url).searchParams.get(ign?'getSteps':'steps')==='true';
  if(rt.legs.length===2){
   if(!steps&&!local)for(const l of rt.legs)l.steps=[];
   else{
    street(rt,ign).name='Rue du Moulin';street(rt,ign,1).name='Rue des Lilas';
    if(steps&&h.confirmed){
     h.requests.push(url);h.edit(rt,ign);
     if(h.onread)return h.onread(r,out);
    }
   }
  }
  return r.fulfill({json:out});
 };
 const station={id:'B',adresse:'Aire B',ville:'Test',cp:'38000',geom:[44.999,5.002],
  e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
 await p.route('https://data.economie.gouv.fr/**',r=>{h.prices++;return r.fulfill({json:{total_count:1,results:[station]}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{
  code:'Ok',distances:[[0,268,949],[268,0,903],[949,0,0]],durations:[[0,27,95],[27,0,90],[95,0,0]]}}));
 if(limit)await p.evaluate(()=>{
  document.querySelector('[name=stopMode][value=near]').click();
  const field=document.querySelector('#nearKm');field.value='0.27';field.dispatchEvent(new Event('input',{bubbles:true}));
 });
 await p.locator('#stationsBtn').click();await p.locator('[data-select=B]').click();
 if(read){
  await p.locator('#stationDirections summary').click();
  if(!local)await p.locator('#stationDirectionsLoad').click();
  await expect(body(p)).toContainText('Rue du Moulin');await p.locator('#stationDirectionsReturn').click();
 }
 await p.locator('#stationPreviewConfirm').click();await expect(p.locator('#selectedStop')).toContainText('Aire B');
 h.confirmed=true;h.count=h.prices;h.start=h.calls.length;h.stop=await p.locator('#selectedStop').textContent();
 return h;
}
async function held(p,h,n=1){
 expect(await p.evaluate(()=>[gpsTest.watches.length,gpsTest.spoken.length,gpsTest.wakes.length])).toEqual([0,0,0]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.requests).toHaveLength(n);expect(h.prices).toBe(h.count);expect(h.errors).toEqual([]);
 await expect(p.locator('#selectedStop')).toHaveText(h.stop);
}
async function consent(p){
 await expect(status(p)).toContainText('Manœuvres modifiées');await expect(status(p)).toBeFocused();
 await expect(changes(p)).toBeVisible();await expect(go(p)).toHaveText('Accepter et démarrer');
}
async function started(p,h,n=1){
 await expect.poll(()=>watches(p)).toBe(1);await expect(changes(p)).toBeHidden();await expect(changes(p)).toBeEmpty();
 await expect(status(p)).toBeHidden();expect(h.requests.length).toBe(n);expect(h.errors).toEqual([]);
}
for(const ign of [false,true]){
 const name=ign?'IGN':'OSRM';
 test(name+' • même tracé et mêmes chiffres, rue différente, un seul calcul avant accord',async({page:p},t)=>{
  const h=await setup(p,{ign});await launch(p);await consent(p);await held(p,h);
  await expect(changes(p)).toContainText('Vers la station');await expect(changes(p)).toContainText('Rue du Moulin');
  await expect(changes(p)).toContainText('Chemin des Prés');await expect(changes(p)).not.toContainText('Rue des Lilas');
  await shot(p,t,ign?'ign':'lecture');await checkOverflow(p);await target44(go(p));
  await go(p).click();await started(p,h);await fix(p,start);
  await expect(p.locator('#guidanceTargetTitle')).toContainText('Station');
  await p.locator('#guidanceClose').click();expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);
 });
 test(name+' • extrait inchangé, départ direct',async({page:p})=>{
  const h=await setup(p,{ign,edit:()=>{}});await launch(p);await started(p,h);
 });
 test(name+' • aucun extrait consulté, aucun accord supplémentaire',async({page:p})=>{
  const h=await setup(p,{ign,read:false});await launch(p);await started(p,h);
 });
 test(name+' • sortie différente, retour à la préparation sans activer le GPS',async({page:p},t)=>{
  const h=await setup(p,{ign,local:true,edit:(r,i)=>{street(r,i,1).name='Avenue des Arts'}});
  await launch(p);await consent(p);await expect(changes(p)).toContainText('Au départ de la station');
  await expect(changes(p)).not.toContainText('Vers la station');await expect(changes(p)).toContainText('Avenue des Arts');
  await expect(changes(p)).toContainText('Rue des Lilas');await held(p,h);
  await shot(p,t,'sortie-'+name);await review(p).click();await expect(p.locator('#removeStopBtn')).toBeFocused();
  await held(p,h);await expect(changes(p)).toBeEmpty();
 });
 test(name+' • la limite d’accès garde la priorité sur la nouvelle manœuvre',async({page:p})=>{
  const h=await setup(p,{ign,limit:true,edit:(r,i)=>{revised(r,i);adjust(r,'distance',6)}});
  await launch(p);await expect(status(p)).toHaveAttribute('data-state','blocked');
  await expect(status(p)).toContainText('Hors zone');await expect(changes(p)).toContainText('Chemin des Prés');
  await expect(go(p)).toBeDisabled();await held(p,h);
 });
 test(name+' • nouveau temps et nouvelle rue simultanés, un seul accord',async({page:p})=>{
  const h=await setup(p,{ign,edit:(r,i)=>{revised(r,i);adjust(r,'duration',5)}});
  await launch(p);await consent(p);await expect(status(p)).toContainText('Accès à la station');
  await expect(status(p)).toContainText('32 s');await held(p,h);await go(p).click();await started(p,h);
 });
}
test('nouveau panneau de direction, voies inchangées',async({page:p})=>{
 const h=await setup(p,{edit:r=>Object.assign(r.legs[0].steps[1],{destinations:'Centre',ref:'D1090'})});
 await launch(p);await consent(p);await expect(changes(p)).toContainText('Vers Centre');
 await expect(changes(p)).toContainText('D 1090');await held(p,h);
});
test('les indications ne sont pas réutilisées pour une nouvelle confirmation sans lecture',async({page:p})=>{
 const h=await setup(p);await launch(p);await consent(p);await review(p).click();
 await p.locator('[data-select=B]').click();await p.locator('#stationPreviewConfirm').click();
 await launch(p);await started(p,h,2);
});
for(const event of ['temps','masquage','réseau']){
 test('péremption • '+event+' • nouvelle lecture obligatoire et aucun départ automatique',async({page:p})=>{
  const h=await setup(p);await launch(p);await consent(p);
  if(event==='temps'){
   await p.locator('#previewItinerary').click();
   await expect(p.locator('#itineraryRows')).toContainText('Chemin des Prés');
   await expect(p.locator('#itineraryCaption')).toContainText('Proposition à confirmer');
   await p.clock.setFixedTime(new Date('2026-09-17T10:01:00Z'));
   await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
   await expect(p.locator('#itineraryDialog')).toBeHidden();await expect(p.locator('#itineraryRows')).toBeEmpty();
   await expect(p.locator('#previewItinerary')).toBeHidden();
  }
  if(event==='masquage')for(const hidden of [true,false])await p.evaluate(hidden=>{
   Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
   document.dispatchEvent(new Event('visibilitychange'));
  },hidden);
  if(event==='réseau'){
   await p.context().setOffline(true);await expect(go(p)).toBeDisabled();await p.context().setOffline(false);
  }
  await expect(go(p)).toHaveText('Revérifier');await expect(changes(p)).toBeEmpty();await held(p,h);
  h.edit=r=>{street(r,false).name='Voie du Canal'};
  await go(p).click();await consent(p);await expect(changes(p)).toContainText('Voie du Canal');
  await expect(changes(p)).not.toContainText('Chemin des Prés');await held(p,h,2);
  await go(p).click();await started(p,h,2);
 });
}
test('fermeture pendant le calcul, la réponse tardive ne reparaît pas',async({page:p})=>{
 const h=await setup(p);let deliver;
 h.onread=(r,out)=>new Promise(resolve=>{deliver=async()=>{try{await r.fulfill({json:out})}catch{}finally{resolve()}}});
 await launch(p);await expect.poll(()=>!!deliver).toBe(true);
 await p.locator('#guidanceClose').click();await deliver();await held(p,h);
 h.onread=null;h.edit=()=>{};await launch(p);await started(p,h,2);
});
test('modification après lecture, aucune adoption dans un autre contexte',async({page:p})=>{
 const h=await setup(p,{hooks:'navTest.alter=()=>{trip.base.distance++}'});
 await launch(p);await consent(p);
 await p.evaluate(()=>{navTest.alter();document.querySelector('#guidanceStart').click()});
 await expect(p.locator('#guidanceReturn')).toBeVisible();await expect(changes(p)).toBeEmpty();
 expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
test('clavier et caractères à 200 %, deux portions et libellé externe',async({page:p},t)=>{
 const h=await setup(p,{edit:r=>{
  street(r,false).name='Rue <publique> '+'É'.repeat(145);street(r,false,1).name='Rue des Jardins';
 }});
 await launch(p);await consent(p);await expect(changes(p)).toContainText('Rue <publique>');
 await expect(changes(p).locator('publique')).toHaveCount(0);await expect(changes(p).locator('dl')).toHaveCount(2);
 await checkAccessibility(p,t,'depart-acces');await enlargeText(p);await readingOverflow(p);
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);await reachable(review(p));
 await shot(p,t,'paysage');await review(p).press('Enter');await held(p,h);
});
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • instructions absentes, réessai sans perdre la lecture initiale',async({page:p})=>{
 const h=await setup(p,{ign,edit:rt=>{rt.legs[1].steps=[]}});
 await launch(p);await expect(status(p)).toContainText('non vérifiées');await expect(go(p)).toHaveText('Revérifier');
 await expect(changes(p)).toBeEmpty();await held(p,h);
 h.edit=revised;await go(p).click();await consent(p);await held(p,h,2);
});
test('proposition encore en chargement au choix de la station, réponse abandonnée',async({page:p})=>{
 const h=await setup(p,{read:false});await p.locator('[data-select=B]').click();
 let release;
 h.onread=(r,out)=>new Promise(resolve=>{release=async()=>{try{await r.fulfill({json:out})}catch{}finally{resolve()}}});
 await p.locator('#stationDirections summary').click();await p.locator('#stationDirectionsLoad').click();
 await expect.poll(()=>!!release).toBe(true);
 await p.locator('#stationPreviewConfirm').click();await release();h.onread=null;
 h.edit=rt=>{street(rt,false).name='Autre voie'};await launch(p);await started(p,h,2);
});
test('indication de sortie différente et lecture de la feuille, accord conservé pendant moins d’une minute',async({page:p})=>{
 const h=await setup(p,{edit:rt=>{street(rt,false,1).maneuver.modifier='right'}});
 await launch(p);await consent(p);await expect(changes(p)).toContainText('Tourner à droite');
 await expect(changes(p)).toContainText('Tourner à gauche');
 await p.locator('#previewItinerary').click();await expect(p.locator('#itineraryDialog')).toBeVisible();
 await p.keyboard.press('Escape');await expect(p.locator('#itineraryDialog')).toBeHidden();
 await expect(go(p)).toHaveText('Accepter et démarrer');await held(p,h);
 await go(p).click();await started(p,h);
});
