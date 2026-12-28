import {test,expect} from '@playwright/test';
import {fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {data,setup,search,results,local,panel,back,unchanged,shot,snapshot} from '../helpers/guided-search.mjs';

const dialog=p=>p.locator('#routePointDialog'),host=p=>p.locator('#routePointMap');
const open=p=>p.locator('#routePointOpen'),close=p=>p.locator('#routePointBack');
const state=(p,s)=>expect(p.locator('#routePointNotice')).toHaveAttribute('data-state',s);
const tile={contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e1e9df"/><path stroke="white" stroke-width="8" d="M0 49h256M0 215h256M55 0v256M165 0v256"/></svg>'};
async function selected(p,options={}){
 const h=await setup(p,{leaflet:true,...options});await search(p);await results(p).last().click();
 await expect(open(p)).toBeVisible();
 h.images=[];h.mode='ok';
 await p.route('https://tile.openstreetmap.org/**',async r=>{
  const u=new URL(r.request().url());h.images.push(u.pathname+u.search);
  if(h.intercept)return h.intercept(r);
  const x=Number(u.pathname.split('/')[2]);
  return h.mode==='missing'||(h.mode==='partial'&&x%2===0)?r.abort():r.fulfill(tile);
 });
 return h;
}
async function inside(p,selector,centered=false){
 await expect.poll(()=>host(p).evaluate((el,{selector,centered})=>{
  const node=el.querySelector(selector);if(!node)return false;
  const r=node.getBoundingClientRect(),box=el.getBoundingClientRect();
  if(centered)return Math.abs(r.x+r.width/2-box.x-box.width/2)<2&&Math.abs(r.bottom-box.y-box.height/2)<2;
  return r.left>=box.left&&r.right<=box.right&&r.top>=box.top&&r.bottom<=box.bottom;
 },{selector,centered})).toBe(true);
}
test('repère • lieu IGN, vue trajet, clavier et retour à la même fiche sans déplacer le guidage',async({page},info)=>{
 const h=await selected(page);
 const camera=await page.evaluate(()=>navTest.camera()),before=await snapshot(page);
 const name=await page.locator('#routeBookName').textContent();
 expect(h.images).toEqual([]);await open(page).focus();await page.keyboard.press('Enter');
 await state(page,'ready');await expect(page.locator('#routePointClose')).toBeFocused();
 await expect(page.locator('#routePointName')).toHaveText(name);await expect(page.locator('#routePointCoords')).toContainText('45.00700 · 5.00700');
 await inside(page,'.point-pin',true);await checkOverflow(page);await shot(page,info,'lieu');
 await checkAccessibility(page,info,'carte-lieu');
 await page.locator('#routePointWhole').click();await state(page,'ready');
 await inside(page,'.point-pin');await inside(page,'.point-arrival');
 await expect(host(page).locator('.point-trace')).toHaveCount(1);await shot(page,info,'ensemble');
 await page.locator('#routePointCenter').click();await inside(page,'.point-pin',true);
 await host(page).focus();await page.keyboard.press('Escape');
 await expect(dialog(page)).toBeHidden();await expect(open(page)).toBeFocused();
 await expect(page.locator('#routeBookName')).toHaveText(name);
 expect(await page.evaluate(()=>navTest.camera())).toEqual(camera);
 expect(await snapshot(page)).toEqual(before);expect(h.requests).toHaveLength(1);
 expect(h.images.length).toBeGreaterThan(0);expect(h.images.every(path=>/^\/\d+\/\d+\/\d+\.png$/.test(path))).toBe(true);
 await back(page);await unchanged(page,h);
});
test('repère • station du carnet avant le départ et texte seul sans faux point',async({page})=>{
 const book={...data,addresses:[...data.addresses,{id:'texte',name:'Ancienne place',value:'Place sans coordonnées'}]};
 const h=await setup(page,{preview:true,leaflet:true,book});await back(page);
 if(await page.locator('#guidanceMore').isHidden())await page.locator('#guidanceMoreButton').click();
 await page.locator('#guidanceBook').click();
 await local(page).filter({hasText:'Place du Parc'}).click();await open(page).click();
 await expect(page.locator('#routePointCoords')).toContainText('45.00200 · 5.00200');await inside(page,'.point-pin',true);
 await close(page).click();await page.locator('#routeBookEdit').click();
 await local(page).filter({hasText:'Ancienne place'}).click();await expect(open(page)).toBeHidden();
 await expect(page.locator('#routeBookPoint')).toContainText('localiser');await expect(host(page).locator('.point-pin')).toHaveCount(0);
 await back(page);expect(await watches(page)).toBe(0);expect(h.errors).toEqual([]);
});
test('repère • vue complète avec étape et arrivée distinctes, position recentrée et suivi volontaire',async({page},info)=>{
 const h=await selected(page,{station:true});
 await open(page).click();await page.locator('#routePointWhole').click();await state(page,'ready');
 for(const pin of ['.point-step','.point-arrival','.point-pin'])await inside(page,pin);
 await expect(page.locator('#routePointStops')).toBeVisible();await shot(page,info,'etape');
 await host(page).locator('.leaflet-control-zoom-in').click();
 await page.locator('#routePointCenter').click();await inside(page,'.point-pin',true);
 await close(page).click();await expect(page.locator('#routeBookLoss')).toContainText('étapes');
 await back(page);await unchanged(page,h);await page.locator('#guidanceStart').click();
 await fix(page,start,{seconds:6});expect(await watches(page)).toBe(2);
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire du Nord');
});
test('repère • tuiles absentes et partielles puis nouvel essai explicite',async({page},info)=>{
 const h=await selected(page);h.mode='missing';
 await open(page).click();await state(page,'missing');await expect(dialog(page)).toContainText('Schéma sans fond');
 await inside(page,'.point-pin',true);await shot(page,info,'sans-fond');
 const count=h.images.length;await page.locator('#routePointWhole').click();await inside(page,'.point-arrival');
 expect(h.images).toHaveLength(count);h.mode='partial';await page.locator('#routePointRetry').click();
 await state(page,'partial');await expect(dialog(page)).toContainText('incomplet');
 h.mode='ok';await page.locator('#routePointRetry').click();await state(page,'ready');
 await expect(page.locator('#routePointRetry')).toBeHidden();await expect(page.locator('#routePointCenter')).toBeFocused();
 await close(page).click();await back(page);await unchanged(page,h);
});
test('repère • bibliothèque absente, coordonnées accessibles et retour au classement',async({page})=>{
 const h=await selected(page,{leaflet:false});
 await open(page).click();await state(page,'unavailable');await expect(host(page)).toBeHidden();
 await expect(dialog(page)).toContainText('45.00700 · 5.00700');await expect(page.locator('#routePointActions')).toBeHidden();
 await close(page).click();await page.locator('#routeSaveOpen').click();await page.locator('#fuelBookCancel').click();
 await back(page);await unchanged(page,h);expect(h.images).toEqual([]);
});
test('repère • fermeture rapide, tuiles tardives et deuxième fiche sans fuite du premier lieu',async({page})=>{
 const h=await selected(page,{preview:true});let release;
 const delay=new Promise(r=>{release=r});h.intercept=async r=>{await delay;await r.abort().catch(()=>{})};
 try{
  await open(page).click();await expect.poll(()=>h.images.length).toBeGreaterThan(0);
  await page.locator('#routePointClose').click();await expect(open(page)).toBeFocused();
  await page.locator('#routeBookEdit').click();await results(page).first().click();h.intercept=null;
  await open(page).click();await state(page,'ready');release();await inside(page,'.point-pin',true);
  await expect(page.locator('#routePointCoords')).toContainText('45.00600 · 5.00600');await state(page,'ready');
  await close(page).click();await expect(host(page).locator('.leaflet-pane')).toHaveCount(0);await back(page);await unchanged(page,h,true);
 }finally{release()}
});
test('repère • récent et conflit de profil, aucune validation sous la carte',async({page})=>{
 const h=await setup(page,{leaflet:true});await local(page).filter({hasText:'Cinéma'}).click();await open(page).click();
 await page.evaluate(()=>{document.querySelector('#routeBookConfirm').click();document.querySelector('#routeSaveOpen').click()});
 await expect(dialog(page)).toBeVisible();await expect(page.locator('#fuelBookDialog')).toBeHidden();
 await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'dragonroute.profile.v4.public'})));
 await expect(dialog(page)).toBeVisible();
 await page.evaluate(()=>{const key='dragonroute.profile.v4.public';localStorage.removeItem(key);window.dispatchEvent(new StorageEvent('storage',{key}))});
 await expect(dialog(page)).toBeHidden();await expect(page.locator('#routeBookAlert')).toBeVisible();
 await expect(page.locator('#routeBookReturn')).toBeFocused();await back(page);
 expect((await snapshot(page)).route).toEqual(h.beforeSearch.route);expect(h.errors).toEqual([]);
});
test('repère • perte de visibilité, aucune relance du GPS ni changement d’arrivée',async({page})=>{
 const h=await selected(page,{gps:true});await open(page).click();await state(page,'ready');
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));document.querySelector('#routeBookConfirm').click();
 });
 await expect(dialog(page)).toBeHidden();await expect(panel(page)).toBeHidden();
 await expect(host(page).locator('.point-pin')).toHaveCount(0);
 await expect(page.locator('#guidanceStart')).toHaveText(/Reprendre/);await unchanged(page,h);
});
test('repère • rotation, boutons tactiles et texte doublé',async({page},info)=>{
 const h=await selected(page);await open(page).click();await state(page,'ready');
 for(const selector of ['#routePointClose','#routePointBack','#routePointCenter','#routePointWhole','.leaflet-control-zoom-in','.leaflet-control-zoom-out']){
  const control=dialog(page).locator(selector);await target44(control);await reachable(control);
 }
 await page.locator('#routePointWhole').click();await page.setViewportSize({width:844,height:390});
 await inside(page,'.point-pin');await inside(page,'.point-arrival');await readingOverflow(page);
 await page.setViewportSize({width:360,height:800});await enlargeText(page);await readingOverflow(page);
 await reachable(page.locator('#routePointCenter'));await shot(page,info,'agrandi');
 await reachable(close(page));await close(page).click();await expect(open(page)).toBeFocused();await back(page);await unchanged(page,h);
});
test('repère • raccourci eau, point au nord-ouest hors des commandes, retour sans autre demande',async({page},info)=>{
 const h=await setup(page,{leaflet:true});let requests=0;
 await page.route('https://overpass.private.coffee/api/interpreter',r=>{
  requests++;
  return r.fulfill({json:{elements:[{type:'node',id:111,lat:45.006,lon:4.996,
   tags:{name:'La fontaine',amenity:'drinking_water','addr:street':'La fontaine,','addr:city':'Ville Test'}}]}});
 });
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill(tile));
 await page.locator('[data-near=water]').click();await page.locator('#routeNearGo').click();
 await page.locator('#routeNearList button').first().click();await open(page).click();
 await expect(page.locator('#routePointName')).toHaveText('La fontaine, Ville Test');
 await page.locator('#routePointWhole').click();await state(page,'ready');await inside(page,'.point-pin');
 const pin=await host(page).locator('.point-pin').boundingBox(),zoom=await host(page).locator('.leaflet-control-zoom').boundingBox();
 expect(pin.x>zoom.x+zoom.width||pin.y>zoom.y+zoom.height).toBe(true);
 await shot(page,info,'fontaine');await close(page).click();
 await page.locator('#routeBookEdit').click();await expect(page.locator('#routeNearList button')).toBeFocused();
 expect(requests).toBe(1);expect(h.requests).toHaveLength(0);await back(page);await unchanged(page,h);
});
