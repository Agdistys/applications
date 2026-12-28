import {test,expect} from '@playwright/test';
import {fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {key,input,panel,results,confirm,back,shot,show,setup,unchanged,search} from '../helpers/guided-search.mjs';

const endpoint='https://overpass.private.coffee/api/interpreter';
const button=(p,k)=>p.locator('[data-near='+k+']');
const list=p=>p.locator('#routeNearList button'),area=p=>p.locator('#routeNearArea');
const radius=p=>p.locator('#routeNearRadius'),state=p=>p.locator('#routeNearStatus');
const launch=p=>p.locator('#routeNearGo').click(),leave=p=>p.locator('#routeNearBack').click();
const later=(p,s)=>p.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+1000*s));
const point=(id,tags,lat=45.004,lon=5.004)=>({id,type:'node',tags,lat,lon});
const water={amenity:'drinking_water'};
const fountain=point(12,{...water,name:'Fontaine de la mairie','addr:street':'Rue des Écoles',wheelchair:'yes',fee:'no'});
const sample={elements:[point(11,water,45.006,5.007),fountain,fountain,point(13,{...water,access:'private'}),
 point(14,{...water,drinking_water:'no'}),point(15,{amenity:'fountain'}),point(16,water,46,5.002)],
 osm3s:{timestamp_osm_base:'2026-09-16T13:00:00Z'}};
async function nearby(p,opts={}){
 const h=await setup(p,opts);
 h.near=[];
 await p.route(endpoint,async r=>{
  const req=r.request();
  h.near.push({method:req.method(),headers:req.headers(),payload:[...new URLSearchParams(req.postData())]});
  return h.reply?h.reply(r):r.fulfill({json:sample});
 });
 return h;
}
test('proximité • zone et requête volontaire, données minimales, résultat et retour à la station',async({page},info)=>{
 const h=await nearby(page,{station:true});
 await input(page).fill('mon texte confidentiel');
 await expect(panel(page).locator('[data-near]')).toHaveCount(4);await checkOverflow(page);
 await shot(page,info,'prox-choix');await button(page,'water').click();
 await expect(area(page)).toHaveValue('next');await expect(radius(page)).toHaveValue('1000');
 await expect(page.locator('#routeNearCenter')).toContainText('Aire du Nord');await expect(page.locator('#routeNearCenter')).toContainText('45.002');
 await checkAccessibility(page,info,'zone-de-recherche');await shot(page,info,'prox-zone');
 expect(h.near).toHaveLength(0);await launch(page);await expect(list(page)).toHaveCount(2);
 expect(h.requests).toHaveLength(0);expect(h.near).toHaveLength(1);
 const req=h.near[0];expect(req.method).toBe('POST');expect(req.headers.referer).toBeUndefined();expect(req.headers.cookie).toBeUndefined();
 expect(req.payload).toEqual([['data','[out:json][timeout:15][maxsize:1048576];nwr["amenity"="drinking_water"](around:1000,45.002,5.002);out center tags 100;']]);
 await expect(list(page).first()).toContainText('Fontaine de la mairie');
 await expect(list(page).first()).toContainText('à vol d’oiseau');
 await expect(page.locator('#routeNearSource')).toContainText('OpenStreetMap');
 await expect(page.locator('#routeNearSource')).toContainText('16/09/2026');
 await checkOverflow(page);await shot(page,info,'prox-liste');await list(page).first().click();
 await expect(page.locator('#routeBookSource')).toContainText('OpenStreetMap');
 await expect(page.locator('#routeBookLoss')).toContainText('étapes');
 await page.locator('#routeNearDetails summary').click();await expect(page.locator('#routeNearFacts')).toContainText('Horaires déclarés · non renseigné');
 await expect(page.locator('#routeNearFacts')).toContainText('Payant · non');
 await expect(page.locator('#routeNearFacts')).toContainText('Fauteuil roulant · oui');await shot(page,info,'prox-fiche');
 await page.keyboard.press('Escape');await expect(list(page).first()).toBeFocused();
 await page.keyboard.press('Escape');await expect(button(page,'water')).toBeFocused();await expect(input(page)).toHaveValue('mon texte confidentiel');
 await back(page);await unchanged(page,h);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:6});expect(await watches(page)).toBe(2);
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire du Nord');
});
test('proximité • station, centre de carte et arrivée, réutilisation bornée et rayon volontaire',async({page})=>{
 const h=await nearby(page,{station:true,leaflet:true});
 await button(page,'water').click();await area(page).selectOption('map');
 await expect(page.locator('#routeNearCenter')).toContainText('Centre arrondi');await area(page).selectOption('end');
 await launch(page);await expect(list(page)).toHaveCount(2);expect(h.near[0].payload[0][1]).toContain('around:1000,45.005,5.005');
 await radius(page).selectOption('3000');await expect(list(page)).toHaveCount(0);expect(h.near).toHaveLength(1);
 await later(page,6);await launch(page);await expect(list(page)).toHaveCount(2);expect(h.near[1].payload[0][1]).toContain('around:3000');
 await radius(page).selectOption('1000');await launch(page);await expect(list(page)).toHaveCount(2);expect(h.near).toHaveLength(2);
 await later(page,301);await launch(page);await expect(list(page)).toHaveCount(2);expect(h.near).toHaveLength(3);
 await back(page);await unchanged(page,h);
});
test('proximité • distributeur choisi comme arrivée sans nouveau GPS et réutilisation du point exact',async({page})=>{
 const h=await nearby(page);
 h.reply=r=>r.fulfill({json:{elements:[point(4,{amenity:'atm',name:'Guichet public'},45.00614,5.00627)]}});
 await button(page,'atm').click();await expect(area(page)).toHaveValue('end');await launch(page);
 await list(page).click();await unchanged(page,h);
 await expect(page.locator('#routeBookPoint')).toContainText('45.00614');await confirm(page).click();
 await expect(page.locator('#end')).toHaveValue(/Guichet public/);await expect(page.locator('#endPlaceNote')).toContainText('OpenStreetMap');
 const places=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 expect(places[0].place).toMatchObject({source:'osm',lat:45.00614,lon:5.00627});expect(h.calls.length).toBe(h.callsBefore);
 expect(await watches(page)).toBe(1);await page.locator('#goBtn').click();await expect(page.locator('#status')).toContainText('Trajet prêt');
 expect(h.calls.at(-1)).toContain('5.00627,45.00614');expect(h.requests).toEqual([]);expect(h.errors).toEqual([]);
});
test('proximité • toilettes, choix avant départ et retour aux propositions IGN sans nouvelle transmission',async({page})=>{
 const h=await nearby(page,{preview:true});
 await search(page);await expect(results(page)).toHaveCount(2);
 h.reply=r=>r.fulfill({json:{elements:[point(2,{amenity:'toilets',fee:'yes',opening_hours:'Mo-Fr 08:00-17:00'})]}});
 await button(page,'toilets').click();await area(page).selectOption('start');await launch(page);
 await list(page).click();await expect(confirm(page)).toHaveText('Préparer cette arrivée');
 await page.locator('#routeNearDetails summary').click();await expect(page.locator('#routeNearFacts')).toContainText('Mo-Fr');
 await expect(page.locator('#routeNearFacts')).toContainText('Payant · oui');
 await page.locator('#routeBookEdit').click();await leave(page);await expect(input(page)).toHaveValue('Saint-Martin');await expect(results(page)).toHaveCount(2);
 await results(page).last().click();await expect(page.locator('#routeNearDetails')).toBeHidden();await expect(page.locator('#routeBookSource')).toContainText('IGN');
 await back(page);expect(h.requests).toHaveLength(1);expect(h.near).toHaveLength(1);await unchanged(page,h,true);
});
test('proximité • supermarché, adresse exacte et départ GPS à actualiser',async({page})=>{
 const h=await nearby(page,{gps:true});
 h.reply=r=>r.fulfill({json:{elements:[{id:12,type:'way',center:{lat:45.004,lon:5.006},tags:{shop:'supermarket',name:'Les halles','addr:street':'Rue du Marché'}}]}});
 await button(page,'supermarket').click();await launch(page);await list(page).click();
 expect(h.near[0].payload[0][1]).toContain('["shop"="supermarket"]');
 await expect(page.locator('#routeBookOrigin')).toContainText('à actualiser');await unchanged(page,h);await confirm(page).click();
 await expect(page.locator('#start')).toHaveValue('');await expect(page.locator('#end')).toHaveValue('Rue du Marché');
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);expect(h.requests).toEqual([]);
});
test('proximité • absence, saturation, accès partiel et panne ne lancent ni élargissement ni nouvelle demande',async({page})=>{
 const h=await nearby(page);h.reply=r=>r.fulfill({json:{elements:[]}});
 await button(page,'atm').click();await launch(page);await expect(state(page)).toContainText('Essayer 3 km');
 await radius(page).selectOption('3000');await launch(page);await expect(state(page)).toContainText('attente');
 expect(h.near).toHaveLength(1);await later(page,6);
 h.reply=r=>r.fulfill({status:429,headers:{'retry-after':'90','access-control-expose-headers':'Retry-After'},body:''});
 await launch(page);await expect(state(page)).toContainText('90 s');
 await later(page,65);await leave(page);await button(page,'water').click();await launch(page);await expect(state(page)).toContainText('31 s');
 expect(h.near).toHaveLength(2);await later(page,97);h.reply=r=>r.fulfill({json:{...sample,remark:'partial'}});
 await launch(page);await expect(state(page)).toContainText('incomplète');await later(page,103);
 h.reply=r=>r.abort();await launch(page);await expect(state(page)).toContainText('impossible');await expect(list(page)).toHaveCount(0);
 await back(page);await unchanged(page,h);
});
test('proximité • réponse tardive ignorée après changement de zone, annulation et fermeture',async({page})=>{
 const h=await nearby(page);
 await page.evaluate(()=>{
  const real=window.fetch;window.waiting=[];
  window.fetch=(url,options)=>String(url).includes('overpass.private.coffee')?
   new Promise(resolve=>waiting.push({reply:data=>resolve(Response.json(data)),signal:options.signal})):real(url,options);
 });
 const wait=async n=>expect.poll(()=>page.evaluate(()=>waiting.length)).toBe(n);
 await button(page,'water').click();await launch(page);await wait(1);await area(page).selectOption('start');
 await later(page,6);await launch(page);await wait(2);await page.locator('#routeNearCancel').click();await expect(state(page)).toContainText('annulée');
 await later(page,12);await launch(page);await wait(3);await leave(page);await button(page,'atm').click();
 await page.evaluate(v=>waiting.forEach(w=>w.reply(v)),sample);await expect(list(page)).toHaveCount(0);
 expect(await page.evaluate(()=>waiting.every(w=>w.signal.aborted))).toBe(true);
 await later(page,20);await launch(page);await wait(4);await back(page);
 await show(page);await button(page,'water').click();await page.evaluate(v=>waiting[3].reply(v),sample);await expect(list(page)).toHaveCount(0);
 await back(page);await unchanged(page,h);
});
test('proximité • délai maximal, aucun lieu présumé et retour au guidage',async({page})=>{
 const h=await nearby(page);
 await page.evaluate(()=>{
  const real=window.setTimeout;
  window.setTimeout=(fn,ms,...a)=>real(fn,ms===20000?80:ms,...a);
 });
 h.reply=async r=>{await new Promise(resolve=>setTimeout(resolve,270));await r.fulfill({json:sample}).catch(()=>{})};
 await button(page,'water').click();await launch(page);await expect(state(page)).toContainText('Délai dépassé');
 await expect(list(page)).toHaveCount(0);await expect(page.locator('#routeNearGo')).toBeEnabled();await back(page);await unchanged(page,h);
});
test('proximité • sélection abandonnée après passage en arrière-plan ou modification du profil',async({page})=>{
 const h=await nearby(page);await button(page,'water').click();await launch(page);await list(page).first().click();
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));document.getElementById('routeBookConfirm').click();
 });
 await expect(panel(page)).toBeHidden();await expect(list(page)).toHaveCount(0);await unchanged(page,h);
 await show(page);await button(page,'water').click();await launch(page);await list(page).first().click();
 await page.evaluate(()=>localStorage.removeItem('dragonroute.profile.v4.public'));await confirm(page).click();
 await expect(page.locator('#routeBookAlert')).toContainText('modifié');await expect(confirm(page)).toBeHidden();await back(page);
 await expect(page.locator('#end')).toHaveValue('Valence');expect(h.near).toHaveLength(1);expect(h.errors).toEqual([]);
});
test('proximité • libellés non exécutés et consultation agrandie au clavier et en paysage',async({page},info)=>{
 const h=await nearby(page);await target44(button(page,'supermarket'));await button(page,'water').click();
 const name='<img src=x onerror=alert(1)>'+'X'.repeat(270);
 h.reply=r=>r.fulfill({json:{elements:[point(1,{...water,name,opening_hours:name})]}});
 await enlargeText(page);await readingOverflow(page);await reachable(area(page));await launch(page);
 await expect(list(page)).toContainText(name);await expect(panel(page).locator('img')).toHaveCount(0);await readingOverflow(page);
 await list(page).press('Enter');await page.locator('#routeNearDetails summary').click();await readingOverflow(page);
 await page.setViewportSize({width:740,height:360});await readingOverflow(page);await reachable(confirm(page));
 await shot(page,info,'prox-lecture');await page.keyboard.press('Escape');await leave(page);await back(page);await unchanged(page,h);
});
