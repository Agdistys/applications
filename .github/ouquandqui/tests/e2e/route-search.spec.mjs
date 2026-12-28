import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,open,watches} from '../helpers/navigation.mjs';
import {addressFeature,geocodingPattern,placesResponse} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const key='dragonroute.recent-places.v1.public',profileKey='dragonroute.profile.v4.public';
const home={lat:45.003,lon:5.003,label:'Bibliothèque de test',resolvedAt:'2026-09-10T09:00:00Z',source:'ign'};
const recent={name:'Cinéma',value:'Place des Arts',place:home};
const data={version:4,activeVehicleId:null,vehicles:[],folders:[],stations:[{id:'102',lat:45.002,lon:5.002,address:'Place du Parc',city:'Ville Test'}],
 addresses:[{id:'1',name:'École de musique',value:'Place du Marché',place:{...home,label:'Marché',lat:45.006}}]};
const one=addressFeature(5.006,45.006,'Saint-Martin',{postcode:'01001',city:'Commune du Nord'});
const two=addressFeature(5.007,45.007,'Saint-Martin',{postcode:'02002',city:'Commune du Sud'});
const response=placesResponse(one,two,one,{type:'Feature'});
const input=p=>p.locator('#routeBookSearch'),go=p=>p.locator('#routeSearchGo'),panel=p=>p.locator('#routeBookDialog');
const results=p=>p.locator('#routeSearchResults button'),local=p=>p.locator('#routeBookList button');
const confirm=p=>p.locator('#routeBookConfirm'),status=p=>p.locator('#routeSearchStatus');
const back=p=>p.locator('#routeBookReturn').click();
const shot=async(p,info,id)=>info.attach(id,{body:await p.screenshot(),contentType:'image/png'});
async function show(p){
 if(await p.locator('#guidanceMore').isHidden())await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceDestination').click();await expect(panel(p)).toBeVisible();
}
const snapshot=p=>p.evaluate(()=>({profile:JSON.stringify({...localStorage}),route:navTest.route(),
 watches:gpsTest.watches.length,cleared:gpsTest.cleared,spoken:gpsTest.spoken,gets:gpsTest.gets,
 fields:['start','end','routeVehicle','fuel','cons','liters'].map(id=>document.getElementById(id)?.value),
 station:document.getElementById('guidanceTargetName').textContent}));
async function setup(p,{preview=false,station=false,gps=false,badHistory=false}={}){
 await p.addInitScript(opts=>{
  localStorage.setItem(opts.key,opts.badHistory?'broken':JSON.stringify([opts.recent]));
  localStorage.setItem(opts.profileKey,JSON.stringify(opts.data));
 },{key,recent,profileKey,data,badHistory});
 const h=await fixture(p);
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 if(station){
  const pt=[5.002,45.002];await p.evaluate(({r,pt})=>navTest.station(r,pt,'Aire du Nord'),{r:road([start,pt,end]),pt});
 }
 if(gps){
  await p.locator('#gpsBtn').click();await p.locator('#gpsConfirm').click();await p.locator('#goBtn').click();
  await expect(p.locator('#status')).toContainText('Trajet prêt');
 }
 if(preview)await open(p,{settings:false});else{await begin(p);await fix(p,start)}
 h.callsBefore=h.calls.length;h.beforeSearch=await snapshot(p);h.requests=[];
 await p.route(geocodingPattern,async r=>{
  const u=new URL(r.request().url());h.requests.push(Object.fromEntries(u.searchParams));
  return h.respond?h.respond(r):r.fulfill({json:response});
 });
 await show(p);return h;
}
async function unchanged(p,h,preview=false){
 expect(await snapshot(p)).toEqual({...h.beforeSearch,cleared:preview?[]:[0]});
 expect(h.errors).toEqual([]);expect(h.calls.length).toBe(h.callsBefore);
}
async function search(p,text='Saint-Martin'){
 await input(p).fill(text);await input(p).press('Enter');
}
test('destination • homonymes, retour aux choix et abandon à la même étape',async({page},info)=>{
 const h=await setup(page,{station:true});
 await expect(input(page)).toBeFocused();await expect(local(page)).toHaveCount(3);
 await expect(page.locator('#routeBookPause')).toContainText('pause');
 await checkOverflow(page);await checkAccessibility(page,info,'destination');await shot(page,info,'accueil');
 await input(page).fill('  Saint-Martin    France  ');expect(h.requests).toEqual([]);await go(page).click();
 await expect(results(page)).toHaveCount(2);await expect(results(page).first()).toContainText('01001');
 await expect(results(page).last()).toContainText('02002');await expect(confirm(page)).toBeHidden();
 await expect(page.locator('#diag')).not.toContainText('Saint-Martin');
 expect(h.requests).toEqual([{q:'Saint-Martin France',index:'address,poi',limit:'5',autocomplete:'false'}]);
 await checkOverflow(page);await shot(page,info,'choix');await results(page).last().click();
 await expect(page.locator('#routeBookPoint')).toContainText('45.00700');await expect(page.locator('#routeBookLoss')).toContainText('étapes');
 await expect(page.locator('#routeBookSource')).toContainText('IGN');await shot(page,info,'verifier');
 await page.keyboard.press('Escape');await expect(results(page).last()).toBeFocused();
 await expect(input(page)).toHaveValue('  Saint-Martin    France  ');await expect(results(page)).toHaveCount(2);
 await results(page).first().click();await page.locator('#routeBookEdit').click();
 await back(page);await expect(page.locator('#guidanceDestination')).toBeFocused();
 await fix(page,end,{seconds:6,watch:0});await unchanged(page,h);
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire du Nord');
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:7});
 expect(await watches(page)).toBe(2);await expect(page.locator('#guidancePause')).toBeVisible();
});
test('destination • sélection exacte, historique à la confirmation et recalcul volontaire uniquement',async({page})=>{
 const h=await setup(page);await search(page);await results(page).last().click();await unchanged(page,h);
 await expect(confirm(page)).toHaveText('Arrêter et changer d’arrivée');await confirm(page).click();
 await expect(page.locator('#guidanceDialog')).toBeHidden();await expect(page.locator('#start')).toHaveValue('Lyon');
 await expect(page.locator('#end')).toHaveValue(/02002/);await expect(page.locator('#endPlaceNote')).toContainText('Commune du Sud');
 const list=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 expect(list).toHaveLength(2);expect(list[0].place).toMatchObject({lat:45.007,lon:5.007,source:'ign'});expect(list[1]).toEqual(recent);
 expect(h.calls.length).toBe(h.callsBefore);expect(await watches(page)).toBe(1);
 await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');
 expect(h.requests).toHaveLength(1);expect(h.calls.at(-1)).toContain('5.007,45.007');expect(h.errors).toEqual([]);
});
test('destination • récents, favoris et carnet hors ligne avant le départ',async({page})=>{
 const h=await setup(page,{preview:true});
 await input(page).fill('ecole');await expect(local(page)).toHaveCount(1);await local(page).click();
 await expect(page.locator('#routeBookName')).toContainText('École');await page.locator('#routeBookEdit').click();
 await input(page).fill('');await page.locator('#routeBookFolder').selectOption('stars');await expect(local(page)).toHaveCount(1);
 await local(page).click();await expect(page.locator('#routeBookSource')).toContainText('DGCCRF');
 await page.keyboard.press('Escape');await page.locator('#routeBookFolder').selectOption('recent');
 await expect(local(page)).toHaveCount(1);await local(page).click();await expect(confirm(page)).toHaveText('Préparer cette arrivée');
 await unchanged(page,h,true);await confirm(page).click();await expect(page.locator('#end')).toHaveValue('Place des Arts');
 expect(h.requests).toEqual([]);expect(await watches(page)).toBe(0);
});
test('destination • un seul résultat demande un choix, le GPS temporaire ne repart pas',async({page})=>{
 const h=await setup(page,{gps:true});h.respond=r=>r.fulfill({json:placesResponse(two)});
 await search(page);await expect(results(page)).toHaveCount(1);await expect(confirm(page)).toBeHidden();await unchanged(page,h);
 await results(page).click();await expect(page.locator('#routeBookOrigin')).toContainText('à actualiser');await confirm(page).click();
 await expect(page.locator('#start')).toHaveValue('');await expect(page.locator('#start')).toBeFocused();
 await expect(page.locator('#end')).toHaveValue(/02002/);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('destination • texte invalide, absence, réseau, réponse inutilisable, quota et abandon',async({page},info)=>{
 const h=await setup(page);
 for(const q of ['  ','Ma position','__CURRENT__']){
  await search(page,q);await expect(status(page)).toContainText('lieu fixe');
 }
 expect(h.requests).toEqual([]);
 h.respond=r=>r.fulfill({json:placesResponse()});await search(page,'Inconnu');await expect(status(page)).toContainText('Aucun résultat');
 h.respond=r=>r.abort();await search(page,'Réseau');await expect(status(page)).toContainText('indisponible');
 h.respond=r=>r.fulfill({json:placesResponse({})});await search(page,'Invalide');await expect(status(page)).toContainText('indisponible');
 h.respond=r=>r.fulfill({status:429,headers:{'Retry-After':'60'}});await search(page,'Quota');await expect(status(page)).toContainText('limitée');
 await search(page,'Autre');await expect(status(page)).toContainText('Réessayer');await expect(results(page)).toHaveCount(0);
 await expect(input(page)).toHaveValue('Autre');expect(h.requests).toHaveLength(4);await shot(page,info,'limite');
 await input(page).fill('cinema');await local(page).click();await back(page);await unchanged(page,h);
});
test('destination • annuler, modifier ou fermer pendant une réponse tardive',async({page})=>{
 const h=await setup(page);
 await page.evaluate(()=>{
  const real=window.fetch;window.lateSearch=[];
  window.fetch=(url,options)=>String(url).includes('/geocodage/search')?
   new Promise(resolve=>lateSearch.push(data=>resolve(Response.json(data)))):real(url,options);
 });
 const wait=async n=>expect.poll(()=>page.evaluate(()=>lateSearch.length)).toBe(n);
 await search(page,'Ancienne');await wait(1);await page.locator('#routeSearchCancel').click();await expect(status(page)).toContainText('annulée');
 await search(page,'Encore');await wait(2);await input(page).fill('Modifié');await expect(go(page)).toBeEnabled();
 await search(page,'Résultat');await wait(3);await page.evaluate(v=>lateSearch[2](v),placesResponse(two));await expect(results(page)).toHaveCount(1);
 await page.evaluate(v=>{lateSearch[0](v);lateSearch[1](v)},placesResponse(one));await expect(results(page)).toContainText('02002');
 await search(page,'Partir');await wait(4);await page.locator('#routeBookClose').click();await show(page);
 await page.evaluate(v=>lateSearch[3](v),placesResponse(one));await expect(input(page)).toHaveValue('');await expect(results(page)).toHaveCount(0);
 await back(page);await unchanged(page,h);
});
test('destination • délai dépassé, puis nouvel essai explicite',async({page})=>{
 const h=await setup(page);
 await page.evaluate(()=>{
  window.slowOnce=true;const real=window.setTimeout;
  window.setTimeout=(fn,ms,...a)=>real(fn,ms===16000&&window.slowOnce?(window.slowOnce=false,60):ms,...a);
 });
 h.respond=async r=>{await new Promise(resolve=>setTimeout(resolve,220));await r.fulfill({json:response}).catch(()=>{})};
 await search(page,'Test de délai');await expect(status(page)).toContainText('délai dépassé');
 await expect(go(page)).toBeEnabled();await expect(input(page)).toHaveValue('Test de délai');await unchanged(page,h);
 h.respond=null;await go(page).click();await expect(results(page)).toHaveCount(2);expect(h.requests).toHaveLength(2);
});
test('destination • visibilité perdue ou historique effacé avant validation',async({page})=>{
 const h=await setup(page);await search(page);await results(page).first().click();
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));document.getElementById('routeBookConfirm').click();
 });
 await expect(panel(page)).toBeHidden();await expect(results(page)).toHaveCount(0);await unchanged(page,h);
 await show(page);await local(page).first().click();await page.evaluate(k=>localStorage.removeItem(k),key);
 await confirm(page).click();await expect(page.locator('#routeBookAlert')).toContainText('historique');
 await expect(confirm(page)).toBeHidden();await back(page);await expect(page.locator('#end')).toHaveValue('Valence');
 expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBeNull();expect(h.errors).toEqual([]);
});
test('destination • noms longs, texte agrandi et mode paysage, historique illisible conservé',async({page},info)=>{
 const h=await setup(page,{badHistory:true});await expect(page.locator('#routeBookCount')).toContainText('illisible');
 const hostile='<img src=x onerror=alert(1)>'+'X'.repeat(280);h.respond=r=>r.fulfill({json:placesResponse(addressFeature(5.003,45.003,hostile))});
 await target44(go(page));await enlargeText(page);await readingOverflow(page);
 await search(page);await expect(results(page)).toContainText(hostile);await expect(panel(page).locator('img')).toHaveCount(0);
 await readingOverflow(page);await results(page).click();await readingOverflow(page);await reachable(confirm(page));
 await page.setViewportSize({width:740,height:360});await readingOverflow(page);await reachable(page.locator('#routeBookReturn'));await shot(page,info,'recherche-paysage');
 await confirm(page).click();await expect(page.locator('#endPlaceNote')).toContainText(hostile);
 expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBe('broken');expect(h.errors).toEqual([]);
});

test('destination • un lieu local reste disponible pendant la recherche et la reprise réactive le suivi',async({page})=>{
 const h=await setup(page);
 await page.evaluate(()=>{
  const real=window.fetch;
  window.fetch=(url,options)=>String(url).includes('/geocodage/search')?
    new Promise(resolve=>{window.finishLookup=data=>resolve(Response.json(data));window.lookupSignal=options.signal}):real(url,options);
 });
 await page.setViewportSize({width:360,height:410});
 await search(page,'cinema');
 await expect.poll(()=>page.evaluate(()=>!!window.finishLookup)).toBe(true);
 await expect(page.locator('#routeSearchCancel')).toBeVisible();await reachable(local(page));
 await local(page).click();await expect(page.locator('#routeBookName')).toHaveText('Cinéma');
 expect(await page.evaluate(()=>window.lookupSignal.aborted)).toBe(true);
 await page.evaluate(v=>window.finishLookup(v),response);
 await page.keyboard.press('Escape');await expect(results(page)).toHaveCount(0);await expect(go(page)).toBeEnabled();
 await page.locator('#routeBookClose').click();await unchanged(page,h);
 await page.setViewportSize({width:360,height:800});
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:8});
 expect(await watches(page)).toBe(2);await expect(page.locator('#guidancePause')).toBeVisible();
 expect(h.errors).toEqual([]);
});
