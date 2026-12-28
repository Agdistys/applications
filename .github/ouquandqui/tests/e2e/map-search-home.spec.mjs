import {test,expect} from '@playwright/test';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {capture,checkAccessibility,checkOverflow} from '../helpers/inspection.mjs';
const profile={version:4,vehicles:[{id:'car',name:'Ma voiture',type:'car',fuel:'E85',cons:7,liters:30,capacity:42}],activeVehicleId:'car',addresses:[{id:'a',name:'École publique',value:'Lyon'}],stations:[],folders:[],preferences:{defaultMode:'car',lastMode:null,theme:'day'}};
async function setup(page,{seed=false}={}){if(seed)await page.addInitScript(p=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify(p)),profile);await mockDragonRoute(page);const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/applications/ouquandqui/');await expect(page.locator('#hJS')).toContainText('✓');return errors}
const open=page=>page.locator('#homeSearch').click();
test('accueil carte : recherche visible, aides regroupées et contraste ambre noir',async({page},info)=>{const errors=await setup(page);await expect(page.locator('#homeSearch')).toBeInViewport();await expect(page.locator('#map')).toBeInViewport();await expect(page.locator('#mapArrival')).toBeInViewport();expect(await page.locator('#mapArrival').evaluate(e=>e.getBoundingClientRect().bottom<=document.querySelector('.bottom-nav').getBoundingClientRect().top)).toBe(true);expect(await page.locator('#map').evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThan(200);await expect(page.locator('#tripHeading').locator('..').locator(':scope > details')).toHaveCount(1);await expect(page.locator('#goBtn')).toHaveCSS('color','rgb(9, 9, 14)');await page.locator('#homeSection').selectOption('stations');await expect(page.locator('#homeNotice')).toContainText('Préparer le trajet');await page.locator('#homeSearch').scrollIntoViewIfNeeded();await capture(page,info,'accueil-carte');await open(page);await checkAccessibility(page,info,'recherche-unifiee');await checkOverflow(page);expect(errors).toEqual([])});
test('accueil recherche : favoris locaux, recherche volontaire et historique effaçable',async({page})=>{await setup(page,{seed:true});let calls=0;page.on('request',r=>{if(r.url().includes('geocodage/search'))calls++});await open(page);await expect(page.locator('#quickFavoriteList')).toContainText('École');await page.locator('#quickSearchInput').fill('Valence');expect(calls).toBe(0);await page.locator('#quickSearchForm button').click();await expect(page.locator('#quickSearchResults button')).toBeVisible();expect(calls).toBe(1);await page.locator('#quickSearchResults button').click();await expect(page.locator('#end')).toHaveValue('Valence, France');await expect(page.locator('#summary')).toBeHidden();await open(page);await expect(page.locator('#quickRecentList')).toContainText('Valence');await page.locator('#quickClearRecents').click();await expect(page.locator('#quickRecentList')).toContainText('Aucune adresse récente');await expect(page.locator('#quickFavoriteList')).toContainText('École')});
test('stations réglages : profil, réservoir et changement ponctuel restent distincts',async({page})=>{const errors=await setup(page,{seed:true});await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');await page.locator('#stationPreferences > summary').click();await expect(page.locator('#stationPresetSummary')).toContainText('réservoir 42 L');const before=await page.evaluate(()=>localStorage.getItem('dragonroute.profile.v4.public'));await page.locator('#stationTemporary > summary').click();await page.locator('#stationTemporaryFuel').selectOption('E10');await page.locator('#stationTemporaryLiters').fill('12');await page.locator('#stationTemporaryForm button').click();await expect(page.locator('#fuel')).toHaveValue('E10');await expect(page.locator('#liters')).toHaveValue('12');expect(await page.evaluate(()=>localStorage.getItem('dragonroute.profile.v4.public'))).toBe(before);await page.locator('#stationPreset').click();await expect(page.locator('#fuel')).toHaveValue('E85');await expect(page.locator('#liters')).toHaveValue('30');await page.locator('#stationPresetEdit').click();await expect(page.locator('#vehicleCapacity')).toHaveValue('42');expect(errors).toEqual([])});
test('recherche rapide : zone explicite, eau déclarée, provenance et sauvegarde',async({page},info)=>{const errors=await setup(page);await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');let calls=0;await page.route('https://overpass.private.coffee/api/interpreter',r=>{calls++;expect(r.request().postData()).toContain('drinking_water');return r.fulfill({contentType:'application/json',body:JSON.stringify({elements:[{type:'node',id:1,lat:45.764,lon:4.8357,tags:{amenity:'drinking_water',name:'<img src=x onerror=alert(1)>'}},{type:'node',id:2,lat:45.764,lon:4.8357,tags:{amenity:'fountain'}}],osm3s:{timestamp_osm_base:'2026-09-17T09:00:00Z'}})})});await open(page);await page.locator('[data-quick-category=water]').click();await page.locator('#quickPoiArea').selectOption('start');expect(calls).toBe(0);await page.locator('#quickPoiSearch').click();await expect(page.locator('#quickSearchStatus')).toContainText('1 lieu proposé');await expect(page.locator('#quickSearchResults img')).toHaveCount(0);await page.locator('#quickSearchResults details summary').click();await expect(page.locator('#quickSearchResults')).toContainText('Accès déclaré : non renseigné');await checkAccessibility(page,info,'lieux-rapides');await checkOverflow(page);await page.locator('#quickSearchResults').getByRole('button',{name:'Enregistrer dans mes adresses',exact:false}).click();await expect(page.locator('#addressPlaceStatus')).toContainText('OpenStreetMap');await page.locator('#addressForm button[type=submit]').click();await expect(page.locator('#profileMessage')).toContainText('enregistrée');expect(calls).toBe(1);expect(errors).toEqual([])});
test('recherche rapide : panne et quota ne deviennent pas absence de lieux',async({page})=>{await setup(page);await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');let calls=0;await page.route('https://overpass.private.coffee/api/interpreter',r=>{calls++;return r.fulfill({status:429})});await open(page);await page.locator('[data-quick-category=toilets]').click();await page.locator('#quickPoiArea').selectOption('start');await page.locator('#quickPoiSearch').click();await expect(page.locator('#quickSearchStatus')).toContainText('occupé');await page.locator('#quickPoiSearch').click();await expect(page.locator('#quickSearchStatus')).toContainText('en attente');expect(calls).toBe(1)});
test('recherche rapide : réponse tardive ignorée après changement de zone',async({page})=>{await setup(page);await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');let release,started;const ready=new Promise(r=>started=r);await page.route('https://overpass.private.coffee/api/interpreter',async r=>{started();await new Promise(r=>release=r);await r.fulfill({contentType:'application/json',body:'{"elements":[]}'}).catch(()=>{})});await open(page);await page.locator('[data-quick-category=atm]').click();await page.locator('#quickPoiArea').selectOption('start');await page.locator('#quickPoiSearch').click();await ready;await page.locator('#quickPoiArea').selectOption('end');release();await expect(page.locator('#quickSearchStatus')).toContainText('Zone modifiée');await expect(page.locator('#quickSearchResults')).toBeEmpty()});

const endpoint='https://overpass.private.coffee/api/interpreter';
const initialTime=Date.parse('2026-09-17T10:00:00Z');
async function nearby(page){
 await setup(page,{seed:true});
 await page.locator('#goBtn').click();
 await expect(page.locator('#status')).toContainText('Trajet prêt');
 await open(page);
 await page.locator('[data-quick-category=atm]').click();
 await page.locator('#quickPoiArea').selectOption('start');
 return {search:page.locator('#quickPoiSearch'),radius:page.locator('#quickPoiRadius'),status:page.locator('#quickSearchStatus'),rows:page.locator('#quickSearchResults article')};
}
test('rayon explicite, zone arrondie, mémoire séparée et aucune relance',async({page},info)=>{
 const calls=[];
 const {search,radius,status,rows}=await nearby(page);
 await page.route(endpoint,r=>{
  const q=new URLSearchParams(r.request().postData()).get('data');
  calls.push(q);
  expect(r.request().headers().referer).toBeUndefined();
  return r.fulfill({json:{elements:q.includes('around:1000')?[]:[{type:'node',id:10,lat:45.780,lon:4.836,tags:{amenity:'atm'}}]}});
 });
 await expect(radius).toHaveValue('1000');
 await page.locator('#quickPoiInfo summary').click();
 await expect(page.locator('#quickPoiNote')).toBeVisible();
 await checkOverflow(page);
 await page.locator('#quickPoiInfo summary').click();
 expect(calls).toHaveLength(0);
 await search.click();
 await expect(status).toContainText('Essayer 3 km');
 expect(calls[0]).toMatch(/around:1000,45\.764,4\.836\);out center tags 100;$/);
 expect(calls[0]).not.toMatch(/Lyon|Valence|cole|45\.7640|4\.8357/);
 await radius.selectOption('3000');
 await expect(status).toContainText('Zone modifiée');
 expect(calls).toHaveLength(1);
 await page.clock.setFixedTime(new Date(initialTime+6000));
 await search.click();
 await expect(rows).toHaveCount(1);
 expect(calls[1]).toContain('around:3000');
 await checkOverflow(page);
 await capture(page,info,'rayon-3km');
 await radius.selectOption('1000');
 await expect(rows).toHaveCount(0);
 await search.click();
 await expect(status).toContainText('Essayer 3 km');
 expect(calls).toHaveLength(2);
 await page.locator('#quickSearchInput').fill('Lyon');
 await expect(page.locator('#quickPoiOptions')).toBeHidden();
});
test('service occupé, délai respecté après changement de rayon, réponse illisible',async({page})=>{
 let n=0;
 const {search,radius,status}=await nearby(page);
 await page.route(endpoint,r=>++n===1?r.fulfill({status:504,headers:{'retry-after':'90','access-control-expose-headers':'Retry-After'},body:''}):r.fulfill({status:200,body:'<html>Erreur</html>'}));
 await search.click();
 await expect(status).toContainText('90 s');
 await radius.selectOption('3000');
 await page.clock.setFixedTime(new Date(initialTime+61000));
 await search.click();
 await expect(status).toContainText('29 s');
 expect(n).toBe(1);
 await page.clock.setFixedTime(new Date(initialTime+91000));
 expect(n).toBe(1);
 await search.click();
 await expect(status).toContainText('illisible');
 expect(n).toBe(2);
});
test('changement de rayon pendant la requête, réponse périmée écartée',async({page})=>{
 let release,started;
 const ready=new Promise(resolve=>{started=resolve});
 const delayed=new Promise(resolve=>{release=resolve});
 const {search,radius,status,rows}=await nearby(page);
 await page.route(endpoint,async r=>{
  started();
  await delayed;
  await r.fulfill({json:{elements:[{type:'node',id:5,lat:45.764,lon:4.836,tags:{amenity:'atm'}}]}}).catch(()=>{});
 });
 await search.click();
 await ready;
 await radius.selectOption('3000');
 release();
 await expect(search).toBeEnabled();
 await expect(status).toContainText('Zone modifiée');
 await expect(rows).toHaveCount(0);
});
