import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,start,end,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const newer=[5.001,45.001], at=(p,seconds)=>p.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+seconds*1000));
const ui=(p,id)=>p.locator('#'+id);
const click=(p,id)=>ui(p,id).click();
const photo=(p,t,n)=>p.screenshot().then(body=>t.attach('origine-'+n,{body,contentType:'image/png'}));
const get=p=>p.evaluate(()=>window.once.length);
async function answer(p,point=newer,accuracy=6,age=0,index=-1){
 await p.evaluate(({point,accuracy,age,index})=>{
  const [longitude,latitude]=point;
  window.once.at(index).ok({coords:{longitude,latitude,accuracy},timestamp:Date.now()-age});
 },{point,accuracy,age,index});
}
async function prepare(p,{ign=false,station=false,address=false}={}){
 const ctx=await fixture(p,{prepare:false,hooks:`window.snapshot=()=>JSON.stringify([trip,selectedStop,currentPos,currentFix,rangeMeasuredAt,localStorage]);
 window.variant=()=>{trip.choice=1;trip.choices.push(structuredClone(trip.base))};
 window.mutate=()=>trip.base.distance++;
 window.meeting=()=>{trip.meetings={pickup:{lat:45.001,lon:5.001,label:"Place A"},dropoff:{lat:45.002,lon:5.002,label:"Place B"}}};`});
 await p.evaluate(()=>{
  window.once=[];
  navigator.geolocation.getCurrentPosition=(ok,fail,opts)=>window.once.push({ok,fail,opts});
 });
 if(ign)await ui(p,'avoidHighways').check();
 if(!address){
  await click(p,'gpsBtn');await answer(p,start,12);await click(p,'gpsConfirm');
  await expect(ui(p,'gpsOriginNote')).toContainText('12:00:00');
 }
 await click(p,'goBtn');
 await expect(ui(p,'status')).toContainText('Trajet prêt');
 if(station){
  const point=[5.002,45.002];
  await p.evaluate(({via,point})=>navTest.station(via,point),{via:road([start,point,end]),point});
 }
 await at(p,125);
 return ctx;
}
async function preview(p,options){
 const ctx=await prepare(p,options);await open(p,{settings:false});
 await expect(ui(p,'previewOriginFix')).toContainText('17/09/2026 12:00:00 (Paris) · ±12 m');
 expect(await get(p)).toBe(1);expect(await watches(p)).toBe(0);
 return {...ctx,initial:await p.evaluate(()=>snapshot())};
}
async function compare(p){
 await click(p,'previewOriginCheck');
 await expect(ui(p,'gpsDialog')).toBeVisible();
 await expect(ui(p,'gpsCancel')).toBeFocused();
}
async function kept(p,ctx){
 await expect(ui(p,'guidancePreview')).toBeVisible();
 expect(await p.evaluate(()=>snapshot())).toEqual(ctx.initial);
 expect(await watches(p)).toBe(0);
 expect(ctx.errors).toEqual([]);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le relevé reste fixe, seul un accord recalcule et seul Démarrer suit',async({page:p},t)=>{
 const ctx=await preview(p,{ign});
 await expect(ui(p,'previewOriginCheck')).toBeInViewport();
 await target44(ui(p,'previewOriginCheck'));
 await expect(ui(p,'guidanceStart')).toBeInViewport();
 await checkOverflow(p);if(!ign)await photo(p,t,'apercu');
 await compare(p);
 await answer(p);await expect(ui(p,'gpsOffset')).toContainText('136 m');
 await expect(ui(p,'gpsObservedAt')).toContainText('12:02:05');
 expect(await p.evaluate(()=>once[1].opts.maximumAge)).toBe(0);
 await expect(ui(p,'gpsConfirm')).toBeEnabled();
 if(!ign){await photo(p,t,'releve');await checkAccessibility(p,t,'point')}
 expect(ctx.calls).toHaveLength(1);
 await click(p,'gpsConfirm');
 await expect(ui(p,'status')).toContainText('Départ GPS actualisé');
 await expect(ui(p,'guidanceDialog')).toBeHidden();
 await expect(ui(p,'guidanceOpen')).toBeFocused();
 expect(await watches(p)).toBe(0);expect(await get(p)).toBe(2);
 expect(ctx.calls).toHaveLength(2);
 const url=new URL(ctx.calls[1]);
 if(ign){
  expect(url.searchParams.get('start')).toBe(newer.join(','));
  expect(url.searchParams.get('end')).toBe(end.join(','));
  expect(url.searchParams.get('constraints')).toBe(new URL(ctx.calls[0]).searchParams.get('constraints'));
 }else expect(url.pathname.endsWith('/'+newer.join(',')+';'+end.join(','))).toBe(true);
 await open(p,{settings:false});
 await expect(ui(p,'previewOriginFix')).toContainText('12:02:05 (Paris) · ±6 m');
 await expect(ui(p,'previewPlaces')).toContainText('Arrivée publique');
 await click(p,'guidanceStart');await expect.poll(()=>watches(p)).toBe(1);
 expect(await get(p)).toBe(2);expect(ctx.errors).toEqual([]);
});
test('refus, nouvel essai, Échap et retour à la préparation avec station',async({page:p})=>{
 const ctx=await preview(p,{station:true});
 await compare(p);
 await p.evaluate(()=>once.at(-1).fail({code:1}));
 await expect(ui(p,'gpsStatus')).toContainText('refusé');
 await click(p,'gpsRetry');await answer(p);await p.keyboard.press('Escape');
 await expect(ui(p,'previewOriginCheck')).toBeFocused();await kept(p,ctx);
 await expect(ui(p,'previewPlaces')).toContainText('Station publique');
 await click(p,'guidanceClose');await click(p,'gpsBtn');
 await expect(ui(p,'gpsEffect')).toBeVisible();await expect(ui(p,'gpsOffset')).toBeHidden();
 await expect(ui(p,'gpsConfirm')).toHaveText('Utiliser ce point comme départ');
 expect(ctx.calls).toHaveLength(1);
});
test('incertitude et retrait de station demandent deux choix distincts, remis à zéro après nouvelle mesure',async({page:p},t)=>{
 const ctx=await preview(p,{station:true});await compare(p);await answer(p,newer,250);
 await expect(ui(p,'gpsOffset')).toContainText('marges');
 await ui(p,'gpsResetConfirmed').check();await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await ui(p,'gpsAcceptImprecise').check();await expect(ui(p,'gpsConfirm')).toBeEnabled();
 await click(p,'gpsRetry');await answer(p,newer,250);
 await expect(ui(p,'gpsResetConfirmed')).not.toBeChecked();
 await expect(ui(p,'gpsAcceptImprecise')).not.toBeChecked();
 await ui(p,'gpsAcceptImprecise').check();await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await photo(p,t,'station');
 await ui(p,'gpsResetConfirmed').check();await click(p,'gpsConfirm');
 await expect(ui(p,'status')).toContainText('Départ GPS actualisé');
 await open(p,{settings:false});await expect(ui(p,'previewPlaces')).not.toContainText('Station publique');
 await expect(ui(p,'previewOriginFix')).toContainText('peu précis');
 expect(ctx.errors).toEqual([]);
});

test('un même point, un horodatage ancien ou incohérent ne proposent pas de remplacement',async({page:p})=>{
 const ctx=await preview(p);
 await compare(p);await answer(p,start);
 await expect(ui(p,'gpsOffset')).toContainText('Même point');
 await expect(ui(p,'gpsConfirm')).toBeHidden();
 for(const age of [60001,-5001]){
  await click(p,'gpsRetry');await answer(p,newer,8,age);
  await expect(ui(p,'gpsConfirm')).toBeDisabled();
  await expect(ui(p,'gpsOffset')).toBeHidden();
 }
 await click(p,'gpsRetry');await answer(p);
 await expect(ui(p,'gpsConfirm')).toBeEnabled();
 await at(p,186);await ui(p,'gpsConfirm').evaluate(e=>e.click());
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await click(p,'gpsCancel');await kept(p,ctx);
 expect(ctx.calls).toHaveLength(1);
});
test('la mesure abandonnée ne valide ni une autre demande ni une autre adresse',async({page:p})=>{
 const ctx=await preview(p);
 await compare(p);await click(p,'gpsCancel');await compare(p);
 await answer(p,newer,7,0,1);
 await expect(ui(p,'gpsStatus')).toContainText('Recherche ponctuelle');
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await click(p,'gpsClose');await click(p,'guidanceClose');
 await ui(p,'start').fill('Départ public');await click(p,'goBtn');
 await expect(ui(p,'status')).toContainText('Trajet prêt');
 await open(p,{settings:false});await answer(p);
 await expect(ui(p,'previewOrigin')).toBeHidden();
 await expect(ui(p,'previewPlaces')).toContainText('Départ public');
 expect(await watches(p)).toBe(0);
 expect(ctx.calls).toHaveLength(2);expect(ctx.errors).toEqual([]);
});
test('réponse du GPS hors délai et appareil sans capteur',async({page:p})=>{
 const ctx=await preview(p);await compare(p);
 await p.evaluate(()=>once.at(-1).fail({code:3}));
 await answer(p);await expect(ui(p,'gpsStatus')).toContainText('Délai');
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await p.evaluate(()=>Object.defineProperty(navigator,'geolocation',{value:undefined}));
 await click(p,'gpsRetry');await expect(ui(p,'gpsStatus')).toContainText('non disponible');
 await click(p,'gpsCancel');await kept(p,ctx);expect(ctx.calls).toHaveLength(1);
});
test('recalcul impossible • conserver le tracé, la station et la mesure initiale',async({page:p})=>{
 const ctx=await preview(p,{station:true});
 ctx.control.reply=r=>r.fulfill({json:{code:'NoRoute',routes:[]}});
 await compare(p);await answer(p);
 await ui(p,'gpsResetConfirmed').check();await click(p,'gpsConfirm');
 await expect(ui(p,'gpsStatus')).toContainText('Trajet conservé');
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await click(p,'gpsRetry');await answer(p);
 await expect(ui(p,'gpsResetConfirmed')).not.toBeChecked();
 await click(p,'gpsCancel');await kept(p,ctx);expect(ctx.calls).toHaveLength(2);
});
for(const event of ['Annuler','Expiration','Masquage'])test(event+' en plein recalcul • aucune substitution tardive',async({page:p})=>{
 const ctx=await preview(p);
 let release;
 const arrived=new Promise(resolve=>{
  ctx.control.reply=async r=>{
   const deferred=new Promise(done=>{release=done;resolve()});
   await deferred;
   await r.fulfill({json:reply(r.request().url())}).catch(()=>{});
  };
 });
 await compare(p);await answer(p);await click(p,'gpsConfirm');
 await arrived;
 await expect(ui(p,'gpsRetry')).toBeDisabled();
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await ui(p,'gpsConfirm').evaluate(e=>e.dispatchEvent(new Event('click')));
 if(event==='Annuler')await click(p,'gpsCancel');
 if(event==='Masquage')await p.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));
 });
 if(event==='Expiration')await at(p,186);
 release();
 if(event==='Expiration'){
  await expect(ui(p,'gpsStatus')).toContainText('revérifier');
  await click(p,'gpsCancel');
 }
 await expect(ui(p,'gpsDialog')).toBeHidden();
 await kept(p,ctx);expect(ctx.calls).toHaveLength(2);
});
test('le changement de trajet ferme aussi la demande GPS imbriquée',async({page:p})=>{
 const ctx=await preview(p);await compare(p);
 await p.evaluate(()=>mutate());await answer(p);
 await expect(ui(p,'gpsDialog')).toBeHidden();
 await expect(ui(p,'guidanceReturn')).toBeFocused();
 expect(ctx.calls).toHaveLength(1);expect(ctx.errors).toEqual([]);
});
test('une variante choisie ne disparaît pas sans accord',async({page:p})=>{
 const ctx=await prepare(p);await p.evaluate(()=>variant());await open(p,{settings:false});
 await compare(p);await answer(p);
 await expect(ui(p,'gpsResetLabel')).toContainText('variante T2');
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await click(p,'gpsCancel');await expect(ui(p,'previewDetails')).toContainText('T2');
 expect(ctx.calls).toHaveLength(1);expect(ctx.errors).toEqual([]);
});
test('itinéraire partagé • comparer sans effacer les rendez-vous',async({page:p})=>{
 const ctx=await prepare(p);await p.evaluate(()=>meeting());await open(p,{settings:false});
 await compare(p);await answer(p);
 await expect(ui(p,'gpsRefreshEffect')).toContainText('Comparaison seule');
 await expect(ui(p,'gpsConfirm')).toBeHidden();
 await click(p,'gpsCancel');await expect(ui(p,'previewPlaces')).toContainText('Place A');
 expect(ctx.calls).toHaveLength(1);expect(ctx.errors).toEqual([]);
});
test('aucune localisation à l’ouverture pour une adresse ou un parcours indépendant',async({page:p})=>{
 const ctx=await prepare(p,{address:true});await open(p,{settings:false});
 await expect(ui(p,'previewOrigin')).toBeHidden();
 await click(p,'guidanceClose');
 await p.evaluate(({r,points})=>navTest.multi(r,points),{r:road(),points:[start,end]});
 await open(p,{settings:false});await expect(ui(p,'previewOrigin')).toBeHidden();
 expect(await get(p)).toBe(0);expect(await watches(p)).toBe(0);
 expect(ctx.errors).toEqual([]);
});
test('lecture à 200 % • comparaison, maintien et retour au clavier en paysage',async({page:p},t)=>{
 const ctx=await preview(p);
 await p.setViewportSize({width:740,height:360});await enlargeText(p);
 await reachable(ui(p,'previewOriginCheck'));await p.keyboard.press('Enter');await answer(p,newer,235);
 await readingOverflow(p);
 for(const id of ['gpsCancel','gpsClose','gpsRetry']){
  await target44(ui(p,id));await reachable(ui(p,id));
 }
 await ui(p,'gpsAcceptImprecise').check();
 await reachable(ui(p,'gpsConfirm'));await photo(p,t,'lecture');
 await p.keyboard.press('Escape');
 await expect(ui(p,'previewOriginCheck')).toBeFocused();await kept(p,ctx);
});

test('une mesure plus ancienne ou tardive et un tracé sans rapport sont écartés',async({page:p})=>{
 const ctx=await preview(p);
 await at(p,2);await compare(p);await answer(p,newer,8,3000);
 await expect(ui(p,'gpsStatus')).toContainText('antérieure');
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 await click(p,'gpsRetry');await at(p,19);await answer(p);
 await expect(ui(p,'gpsStatus')).toContainText('Délai');
 await expect(ui(p,'gpsConfirm')).toBeDisabled();
 ctx.control.reply=r=>r.fulfill({json:{code:'Ok',routes:[road([[6,46],end])]}});
 await click(p,'gpsRetry');await answer(p);await click(p,'gpsConfirm');
 await expect(ui(p,'gpsStatus')).toContainText('500 m');
 await click(p,'gpsCancel');await kept(p,ctx);
 expect(ctx.calls).toHaveLength(2);
});
