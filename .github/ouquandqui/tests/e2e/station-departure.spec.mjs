import {reply} from '../helpers/navigation.mjs';
import {test,expect} from '@playwright/test';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const fuel='https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?**';
const hours=JSON.stringify({'@automate-24-24':'',jour:Array.from({length:7},(_,i)=>({
 '@id':String(i+1),'@nom':['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'][i],
 '@ferme':'',horaire:[{'@ouverture':'08.00','@fermeture':'12.00'}]
}))});
const setClock=(page,time)=>page.clock.setFixedTime(new Date('2026-09-17T'+time+'Z'));
async function scenario(page,{detailed=false}={}){
 await mockDragonRoute(page);
 if(detailed){
  // The guidance fixture builds an orthogonal road through the station.
  // Use the same geometry model for T1 so this opening-hours scenario
  // doesn't introduce a second, artificially shorter route.
  await page.route('https://router.project-osrm.org/route/v1/driving/**',r=>{
   const data=reply(r.request().url()),route=data.routes[0];
   route.duration=3900;
   for(const leg of route.legs){
    leg.duration=route.duration*leg.distance/route.distance;
    for(const step of leg.steps)step.duration=leg.duration*step.distance/leg.distance;
   }
   return r.fulfill({json:data});
  });
 }
 const errors=[],settings={access:1200};page.on('pageerror',e=>errors.push(e.message));
 await page.route(fuel,r=>r.fulfill({json:{total_count:1,results:[{
  id:'B',adresse:'Station B',cp:'26000',ville:'Valence',geom:[45.5,4.87],e10_prix:1.75,
  e10_maj:'2026-09-17T08:00:00Z',horaires:hours,horaires_automate_24_24:'Non'
 }]}}));
 await page.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{
  code:'Ok',distances:[[0,20000,104000],[20000,0,86000],[104000,86000,0]],
  durations:[[0,1200,3900],[1200,0,3300],[3900,3300,0]]
 }}));
 await setClock(page,'09:30:00');
 await page.goto('/applications/ouquandqui/');
 await page.locator('#goBtn').click();
 await expect(page.locator('#status')).toContainText('Trajet prêt');
 await page.locator('#stationsBtn').click();
 await expect(page.locator('.result-card[data-station=B] .station-opening')).toContainText('11:50');
 await page.locator('#stationFilters').evaluate(e=>e.open=true);
 await page.locator('#stationOpeningFilter').selectOption('compatible');
 await page.route('https://router.project-osrm.org/route/v1/driving/**',r=>{
  const seconds=settings.access;
  return r.fulfill({json:{code:'Ok',routes:[{
   distance:106000,duration:4500,
   legs:seconds===null?undefined:[{distance:20000,duration:seconds},{distance:86000,duration:4500-seconds}],
   geometry:{type:'LineString',coordinates:[[4.8357,45.764],[4.87,45.5],[4.8924,44.9334]]}
  }]}});
 });
 return {settings,errors};
}
async function preview(page){
 await page.locator('[data-select=B]').click();
 await expect(page.locator('#stationPreviewBody')).toBeVisible();
}
test('filtre horaire strict • vérifier le détour final, la fermeture et la durée inconnue',async({page},info)=>{
 const {settings,errors}=await scenario(page);
 for(const [seconds,expected] of [[2100,'12:05'],[1800,'12:00'],[null,'inconnue']]){
  settings.access=seconds;await preview(page);
  await expect(page.locator('#stationPreviewOpening')).toContainText(expected);
  await expect(page.locator('#stationPreviewAccess')).not.toContainText('11:50');
  await expect(page.locator('#stationPreviewOpening')).toHaveAttribute('data-state','blocked');
  await expect(page.locator('#stationPreviewConfirm')).toBeDisabled();
  if(seconds===2100){
   await page.locator('#stationPreviewConfirm').scrollIntoViewIfNeeded();
   await info.attach('fermeture',{body:await page.screenshot(),contentType:'image/png'});
   await checkAccessibility(page,info,'fermeture-station');
  }
  await page.locator('#stationPreviewCancel').click();
  await expect(page.locator('#selectedStop')).toBeHidden();
 }
 settings.access=1200;await preview(page);
 await expect(page.locator('#stationPreviewOpening')).toHaveAttribute('data-state','compatible');
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
 expect(errors).toEqual([]);
});

test('la confirmation vérifie à nouveau l’heure et préserve le trajet si la fenêtre est dépassée',async({page})=>{
 const {errors}=await scenario(page);
 const distance=await page.locator('#tripKm').textContent();
 await preview(page);
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 await setClock(page,'09:45:00');
 // The click may precede the next periodic check.
 await page.locator('#stationPreviewConfirm').evaluate(e=>e.click());
 await expect(page.locator('#stationPreviewConfirm')).toBeDisabled();
 await expect(page.locator('#stationPreviewOpening')).toContainText('12:05');
 await expect(page.locator('#stationPreviewOpening')).toContainText('Départ à actualiser');
 await checkOverflow(page);await enlargeText(page);await readingOverflow(page);
 await page.keyboard.press('Escape');
 await expect(page.locator('#selectedStop')).toBeHidden();
 await expect(page.locator('#tripKm')).toHaveText(distance);
 expect(errors).toEqual([]);
});

test('un départ planifié reste fixe, les informations seules autorisent une durée inconnue',async({page})=>{
 const {settings,errors}=await scenario(page);
 await page.locator('#routeSchedule summary').first().click();
 await page.locator('#stationDeparture').fill('2026-09-18T10:00');
 await setClock(page,'12:30:00');await preview(page);
 await expect(page.locator('#stationPreviewOpening')).toContainText('18/09/2026 10:20');
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 await page.locator('#stationPreviewCancel').click();
 await page.locator('#stationOpeningFilter').selectOption('all');
 settings.access=null;await preview(page);
 await expect(page.locator('#stationPreviewOpening')).toContainText('inconnue');
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 expect(errors).toEqual([]);
});

// V147 — Synthetic clock and station. Guidance uses the public UI and actual
// application code, with instructions built from the requested coordinates.
async function waitUntil(page,time,event='pageshow'){
 await setClock(page,time);
 await page.evaluate(type=>{
  (type==='visibilitychange'?document:window).dispatchEvent(new Event(type));
 },event);
}
async function guidanceScenario(page){
 await page.addInitScript(()=>{
  window.positionRequests={get:0,watch:0};window.fixes=[];window.cancelled=[];
  Object.defineProperty(navigator,'geolocation',{value:{
   getCurrentPosition(){positionRequests.get++},
   watchPosition(ok,fail){window.fixes.push({ok,fail});return ++positionRequests.watch},
   clearWatch(id){window.cancelled.push(id)}
  }});
 });
 const {errors}=await scenario(page,{detailed:true});
 const state={instructions:0,seconds:1200};
 await page.route('https://router.project-osrm.org/route/v1/driving/**',async r=>{
  const url=r.request().url(),steps=new URL(url).searchParams.get('steps')==='true';
  if(steps){state.instructions++;if(state.hold)await state.hold}
  const data=reply(url),route=data.routes[0],access=steps?state.seconds:1200;
  route.duration=4500;
  for(const [i,leg] of route.legs.entries()){
   leg.duration=i===0?access:4500-access;
   for(const step of leg.steps)step.duration=leg.duration*step.distance/leg.distance;
  }
  await r.fulfill({json:data});
 });
 return {state,errors};
}
async function choose(page){
 await preview(page);
 await expect(page.locator('#variantWarning')).toBeHidden();
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
}
const positions=page=>page.evaluate(()=>positionRequests);

test('attente • carte, liste et fiche ouverte évoluent ensemble sans nouvelle recherche',async({page},info)=>{
 const {errors}=await scenario(page);
 let calls=0;
 page.on('request',r=>{if(/data\.economie|geocodage|\/table\/|\/route\//.test(r.url()))calls++});
 const first=await page.locator('#stationDeparture').inputValue();
 const card=page.locator('[data-station=B]'),point=page.locator('#map [data-station-point=B]');
 await point.focus();
 await waitUntil(page,'09:32:00','visibilitychange');
 await expect(point).toBeFocused();
 await expect(point).toHaveAttribute('aria-label',/11:52/);
 await expect(card.locator('.station-opening')).toContainText('11:52');
 await page.locator('#mapStationsBtn').click();
 const row=page.locator('[data-picker-station=B]');
 await expect(row).toContainText('11:52');
 await row.click();
 const detail=page.locator('#stationDetails .station-opening');
 await expect(detail).toContainText('11:52');
 await waitUntil(page,'09:40:00');
 await expect(detail).toContainText('12:00');
 await expect(detail).toHaveAttribute('data-opening','outside');
 await expect(page.locator('#detailChooseBtn')).toBeDisabled();
 await expect(page.locator('#stationListReveal')).toBeDisabled();
 await expect(row).toHaveCount(0);
 await expect(card).toHaveCount(0);
 await expect(point).toHaveCount(0);
 await expect(page.locator('#eligibleCount')).toHaveText('0');
 await expect(page.locator('#stationDeparture')).toHaveValue(first);
 await info.attach('fiche-apres-attente',{body:await page.screenshot(),contentType:'image/png'});
 await page.locator('#detailDepartureNow').click();
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-17T11:40');
 await expect(page.locator('#stationDialog')).toBeVisible();
 await expect(page.locator('#detailChooseBtn')).toBeDisabled();
 await page.keyboard.press('Escape');
 await expect(page.locator('#stationPickerSearch')).toBeFocused();
 await page.keyboard.press('Escape');
 await expect(page.locator('#stationClockNotice')).toBeHidden();
 await expect(page.locator('#selectedStop')).toBeHidden();
 await checkOverflow(page);
 expect(calls).toBe(0);
 expect(errors).toEqual([]);
});

test('attente • arrêt conservé hors filtre et refus avant la première demande GPS',async({page},info)=>{
 const {state,errors}=await guidanceScenario(page);
 await choose(page);
 const km=await page.locator('#tripKm').textContent();
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#guidanceStationOpening')).toContainText('11:50');
 await waitUntil(page,'09:45:00','visibilitychange');
 await expect(page.locator('#guidanceStationOpening')).toContainText('12:05');
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 await expect(page.locator('#guidanceInstruction')).toHaveText('Station à revoir');
 await expect(page.locator('#guidanceStart')).toBeDisabled();
 await expect(page.locator('#selectedOpening')).toContainText('Hors filtre');
 await expect(page.locator('#filteredStopNote')).toContainText('reste dans le trajet');
 await expect(page.locator('#map [data-station-point=B]')).toHaveAttribute('aria-label',/12:05/);
 await expect(page.locator('[data-station=B]')).toHaveCount(0);
 await page.locator('#guidanceStationReview').scrollIntoViewIfNeeded();
 await info.attach('avant-depart',{body:await page.screenshot(),contentType:'image/png'});
 await checkAccessibility(page,info,'horaire-depart');
 await enlargeText(page);await readingOverflow(page);
 await page.locator('#guidanceStationReview').click();
 await expect(page.locator('#removeStopBtn')).toBeFocused();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
 await expect(page.locator('#tripKm')).toHaveText(km);
 await page.locator('#stationClockNow').click();
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-17T11:45');
 await expect(page.locator('#stationClockNotice')).toBeHidden();
 await page.locator('#removeStopBtn').click();
 await expect(page.locator('#selectedOpening')).toBeHidden();
 await expect(page.locator('#map [data-station-point=B]')).toHaveCount(0);
 expect(state.instructions).toBe(0);
 expect(await positions(page)).toEqual({get:0,watch:0});
 expect(errors).toEqual([]);
});

test('attente • le départ prévu reste fixe et la vérification du guidage se fait à l’heure réelle',async({page})=>{
 const {state,errors}=await guidanceScenario(page);
 await page.locator('#routeSchedule summary').first().click();
 await page.locator('#stationDeparture').fill('2026-09-18T10:00');
 await choose(page);
 await waitUntil(page,'10:10:00','focus');
 await expect(page.locator('[data-station=B] .station-opening')).toContainText('18/09/2026 10:20');
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#guidanceStart')).toBeDisabled();
 await expect(page.locator('#guidanceStationOpening')).toContainText('12:30');
 await expect(page.locator('#previewClock')).toContainText('10:00');
 await page.locator('#guidanceClose').click();
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-18T10:00');
 await expect(page.locator('#selectedOpening')).toContainText('18/09/2026 10:20');
 expect(state.instructions).toBe(0);
 expect(await positions(page)).toEqual({get:0,watch:0});
 expect(errors).toEqual([]);
});

test('attente • fermeture pendant la réponse de guidage et accès rallongé sur le même tracé',async({page})=>{
 const {state,errors}=await guidanceScenario(page);
 await choose(page);
 await page.locator('#guidanceOpen').click();
 state.seconds=1800;
 await page.locator('#guidanceStart').click();
 await expect(page.locator('#guidanceStationOpening')).toContainText('12:00');
 await expect(page.locator('#guidanceStart')).toBeDisabled();
 await expect(page.locator('#guidanceStationReview')).toBeVisible();
 expect(await positions(page)).toEqual({get:0,watch:0});
 await page.locator('#guidanceClose').click();
 state.seconds=1200;
 await page.locator('#guidanceOpen').click();
 let release;state.hold=new Promise(resolve=>{release=resolve});
 try{
  await page.locator('#guidanceStart').click();
  await expect.poll(()=>state.instructions).toBe(2);
  await setClock(page,'09:41:00');
 }finally{release()}
 await expect(page.locator('#guidanceStationOpening')).toContainText('12:01');
 await expect(page.locator('#guidanceStart')).toBeDisabled();
 await expect(page.locator('#guidanceStationReview')).toBeVisible();
 await page.locator('#guidanceClose').click();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
 expect(await positions(page)).toEqual({get:0,watch:0});
 expect(errors).toEqual([]);
});

test('attente • démarrage volontaire possible avec accès compatible et filtre strict',async({page})=>{
 const {state,errors}=await guidanceScenario(page);
 await choose(page);
 await waitUntil(page,'09:35:00');
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#guidanceStationOpening')).toContainText('11:55');
 expect(await positions(page)).toEqual({get:0,watch:0});
 await page.locator('#guidanceStart').click();
 await expect(page.locator('#guidancePause')).toBeVisible();
 await expect(page.locator('#guidanceStationOpening')).toBeHidden();
 expect(await positions(page)).toEqual({get:0,watch:1});
 expect(state.instructions).toBe(1);
 expect(errors).toEqual([]);
});

test('attente • hors filtre strict, prévenir du changement avant un nouveau geste volontaire',async({page})=>{
 const {state,errors}=await guidanceScenario(page);
 await choose(page);
 await page.locator('#stationOpeningFilter').selectOption('all');
 await page.locator('#guidanceOpen').click();
 state.seconds=2100;
 await page.locator('#guidanceStart').click();
 await expect(page.locator('#guidanceStationOpening')).toContainText('12:05');
 await expect(page.locator('#guidanceStart')).toBeEnabled();
 expect(await positions(page)).toEqual({get:0,watch:0});
 await page.locator('#guidanceStart').click();
 await expect(page.locator('#guidancePause')).toBeVisible();
 expect(await positions(page)).toEqual({get:0,watch:1});
 expect(errors).toEqual([]);
});

test('attente • une durée absente ne redevient pas connue après avoir choisi la station',async({page})=>{
 const {errors,settings}=await scenario(page);
 settings.access=null;
 await page.locator('#stationOpeningFilter').selectOption('all');
 await choose(page);
 await expect(page.locator('#selectedOpening')).toContainText('non estimée');
 await page.locator('#stationOpeningFilter').selectOption('compatible');
 await expect(page.locator('#eligibleCount')).toHaveText('0');
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#guidanceStationOpening')).toContainText('Arrivée inconnue');
 await expect(page.locator('#guidanceStart')).toBeDisabled();
 await page.locator('#guidanceStationReview').click();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
 expect(errors).toEqual([]);
});

test('attente • actualisation depuis la proposition sans confirmation tacite',async({page})=>{
 const {errors}=await scenario(page);
 await preview(page);
 await waitUntil(page,'09:34:00');
 await expect(page.locator('#stationPreviewNow')).toBeVisible();
 await expect(page.locator('#stationPreviewConfirm')).toBeDisabled();
 await page.locator('#stationPreviewNow').click();
 await expect(page.locator('#stationPreviewDialog')).toBeHidden();
 await expect(page.locator('#selectedStop')).toBeHidden();
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-17T11:34');
 await expect(page.locator('[data-station=B] .station-opening')).toContainText('11:54');
 await choose(page);
 await expect(page.locator('#selectedOpening')).toContainText('11:54');
 expect(errors).toEqual([]);
});

test('attente • choix sur la carte au clavier en paysage avec texte doublé',async({page},info)=>{
 const {errors}=await scenario(page);
 await page.setViewportSize({width:844,height:390});
 await enlargeText(page);
 await page.locator('#mapStationsBtn').click();
 await page.locator('#stationPickerSearch').focus();
 await page.keyboard.press('Tab');
 const row=page.locator('[data-picker-station=B]');
 await expect(row).toBeFocused();
 await expect(row).toContainText('11:50 · Compatible');
 await reachable(row,{focus:false,scroll:false});
 await waitUntil(page,'09:32:00');
 await expect(row).toContainText('11:52 · Compatible');
 await expect(row).toBeFocused();
 await reachable(row,{focus:false,scroll:false});
 await info.attach('carte-paysage',{body:await page.screenshot(),contentType:'image/png'});
 await page.keyboard.press('Enter');
 await expect(page.locator('#stationDetails .station-opening')).toContainText('11:52');
 await page.keyboard.press('Escape');
 await expect(row).toBeFocused();
 await readingOverflow(page);
 expect(errors).toEqual([]);
});

async function injectFix(page,p=[4.8357,45.764],{age=0,accuracy=5,index=-1}={}){
 await page.evaluate(({p,age,accuracy,index})=>window.fixes.at(index).ok({
  coords:{longitude:p[0],latitude:p[1],accuracy,speed:0},timestamp:Date.now()-age
 }),{p,age,accuracy,index});
}
async function started(page,strict=true){
 const h=await guidanceScenario(page);
 await choose(page);
 if(!strict)await page.locator('#stationOpeningFilter').selectOption('all');
 await page.locator('#guidanceOpen').click();
 await page.locator('#guidanceStart').click();
 await expect(page.locator('#guidancePause')).toBeVisible();
 await injectFix(page);
 await expect(page.locator('#guidanceStationOpening')).toContainText('11:50');
 return h;
}
const hidden=(page,value)=>page.evaluate(value=>{
 Object.defineProperty(document,'hidden',{value,configurable:true});
 document.dispatchEvent(new Event('visibilitychange'));
},value);

test('reprise GPS • écarter les anciennes positions, protéger le filtre et retrouver l’arrêt',async({page},info)=>{
 const {state,errors}=await started(page);
 const status=page.locator('#guidanceStationOpening');
 await page.locator('#guidancePause').click();
 await waitUntil(page,'09:45:00');
 await expect(status).toContainText('revérifier');
 await page.locator('#guidanceStart').click();
 await injectFix(page,undefined,{index:0});
 await injectFix(page,undefined,{age:1000});
 await expect(status).toContainText('En attente');
 await injectFix(page);
 await expect(status).toHaveAttribute('data-state','blocked');
 await expect(status).toContainText('12:05');
 await expect(page.locator('#guidanceStart')).toHaveText('Revérifier');
 await expect(page.locator('#guidanceSteps')).toBeHidden();
 await expect(page.locator('#guidancePause')).toBeHidden();
 expect(await positions(page)).toEqual({get:0,watch:2});
 expect(await page.evaluate(()=>cancelled)).toEqual([1,2]);
 await info.attach('reprise-bloquee',{body:await page.screenshot(),contentType:'image/png'});
 await checkOverflow(page,info,'reprise-bloquee');
 await checkAccessibility(page,info,'reprise-bloquee');
 await page.locator('#guidanceStationReview').click();
 await expect(page.locator('#removeStopBtn')).toBeFocused();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
 expect(state.instructions).toBe(1);
 expect(errors).toEqual([]);
});

test('reprise GPS • retour au premier plan, progression mesurée puis station déjà franchie',async({page},info)=>{
 const {state,errors}=await started(page);
 const status=page.locator('#guidanceStationOpening');
 await hidden(page,true);await setClock(page,'09:45:00');await hidden(page,false);
 expect(await positions(page)).toEqual({get:0,watch:1});
 await page.locator('#guidanceStart').click();
 await injectFix(page,undefined,{accuracy:90});
 await expect(status).not.toContainText('11:50');
 await expect(page.locator('#guidanceSteps')).toBeHidden();
 await setClock(page,'09:45:03');await injectFix(page,[4.87,45.535]);
 await expect(status).toHaveAttribute('data-state','pending');
 await expect(status).not.toContainText(/\d{2}:\d{2}/);
 await expect(page.locator('#guidanceSteps')).toBeHidden();
 await setClock(page,'09:45:05');await injectFix(page,[4.87,45.535]);
 await expect(status).toHaveAttribute('data-state','compatible');
 await expect(status).toContainText('11:47');
 await info.attach('reprise-active',{body:await page.screenshot(),contentType:'image/png'});
 await checkOverflow(page,info,'reprise-active');
 // A far fix cannot establish arrival. The dwell starts at confirmation.
 for(const t of ['09:47:00','09:47:02']){
  await setClock(page,t);await injectFix(page,[4.87,45.5]);
  await expect(page.locator('#guidanceContinue')).toBeHidden();
 }
 await setClock(page,'09:47:04');await injectFix(page,[4.87,45.5]);
 await expect(page.locator('#guidanceContinue')).toBeVisible();
 await expect(status).toBeHidden();
 await setClock(page,'10:05:00');await page.locator('#guidanceContinue').click();
 await injectFix(page,[4.87,45.5]);
 await expect(status).toBeHidden();
 await expect(page.locator('#guidancePause')).toBeVisible();
 expect(state.instructions).toBe(1);expect(errors).toEqual([]);
});

test('reprise GPS • sans filtre, le changement attend une décision, sans redemander à chaque position',async({page})=>{
 const {errors}=await started(page,false);
 await page.locator('#guidancePause').click();await setClock(page,'09:45:00');
 await page.locator('#guidanceStart').click();await injectFix(page);
 await expect(page.locator('#guidanceStart')).toHaveText('Garder l’arrêt');
 await page.locator('#guidanceStart').click();await injectFix(page);
 await setClock(page,'09:45:03');await injectFix(page);
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','outside');
 await expect(page.locator('#guidanceStationReview')).toBeHidden();
 await expect(page.locator('#guidancePause')).toBeVisible();
 expect(await positions(page)).toEqual({get:0,watch:3});expect(errors).toEqual([]);
});

test('reprise GPS • la fermeture entre deux positions suspend les indications, même après une nouvelle vérification',async({page})=>{
 const {errors}=await started(page);
 await page.locator('#guidancePause').click();await setClock(page,'09:39:56');
 await page.locator('#guidanceStart').click();await injectFix(page);
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','compatible');
 await setClock(page,'09:40:00');
 await expect(page.locator('#guidanceStart')).toHaveText('Revérifier');
 await page.locator('#guidanceStart').click();await injectFix(page);
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 expect(errors).toEqual([]);
});

test('reprise GPS • après un recalcul, la nouvelle durée d’accès prime',async({page})=>{
 const {state,errors}=await started(page);
 state.seconds=1800;
 for(const t of ['09:30:01','09:30:04','09:30:07']){
  await setClock(page,t);await injectFix(page,[4.836,45.77]);
 }
 await expect.poll(()=>state.instructions).toBe(2);
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 await expect(page.locator('#guidanceStationOpening')).toContainText('12:00');
 await expect(page.locator('#guidanceStart')).toHaveText('Revérifier');
 expect(errors).toEqual([]);
});

test('reprise GPS • une position périmée ne donne aucune heure, une nouvelle position peut rétablir la compatibilité',async({page})=>{
 const {errors}=await started(page);
 const status=page.locator('#guidanceStationOpening');
 await setClock(page,'09:45:00');
 await expect(status).toBeHidden();
 await expect(page.locator('#guidanceSteps')).toBeHidden();
 await injectFix(page);
 await expect(status).toHaveAttribute('data-state','blocked');
 await setClock(page,'09:46:00');
 await page.locator('#guidanceStart').click();
 await injectFix(page,[4.87,45.535],{age:1000});
 await expect(status).toHaveAttribute('data-state','pending');
 await injectFix(page,[4.87,45.535]);
 await expect(status).toHaveAttribute('data-state','pending');
 await expect(status).not.toContainText(/\d{2}:\d{2}/);
 await expect(page.locator('#guidanceSteps')).toBeHidden();
 // Even a pair of fixes cannot establish a 25 km advance in one minute.
 await setClock(page,'09:46:02');await injectFix(page,[4.87,45.535]);
 await expect(status).toHaveAttribute('data-state','pending');
 await expect(status).not.toContainText(/\d{2}:\d{2}/);
 await expect(page.locator('#guidanceSteps')).toBeHidden();
 // A plausible advance still requires confirmation before the 12:00 cut-off.
 await setClock(page,'09:57:00');await injectFix(page,[4.87,45.535]);
 await expect(status).toHaveAttribute('data-state','pending');
 await setClock(page,'09:57:02');await injectFix(page,[4.87,45.535]);
 await expect(status).toHaveAttribute('data-state','compatible');
 await expect(status).toContainText('11:59');
 await expect(page.locator('#guidancePause')).toBeVisible();
 expect(errors).toEqual([]);
});
