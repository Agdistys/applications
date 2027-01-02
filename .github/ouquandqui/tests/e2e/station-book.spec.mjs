import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44} from '../helpers/reading-layout.mjs';

const key='dragonroute.profile.v4.public';
const stored=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const favorite=page=>page.locator('#fuelFavorite');
const editor=page=>page.locator('#fuelBookDialog');
const book=page=>page.locator('#fuelBookOpen');
const row=(page,id)=>page.locator('[data-guidance-station="'+id+'"]');
const submit=page=>page.locator('#fuelBookSave').click();
const initial={version:4,vehicles:[],activeVehicleId:null,addresses:[{id:'one',name:'École',value:'Rue des tests'}],stations:[],folders:[{id:'f',name:'Famille'}]};
// Compare the entire original list independently of the personalized labels.
const comparison=p=>p.locator('#guidanceFuelCards').evaluate(el=>{
 const copy=el.cloneNode(true);copy.querySelectorAll('.fuel-memory-tag').forEach(tag=>tag.remove());
 return copy.innerHTML;
});
async function prepare(page,{leaflet=false}={}){
 await page.addInitScript(({key,initial})=>{
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(initial));
 },{key,initial});
 const h=await fixture(page,{leaflet});
 h.fuelCalls=0;
 const results=['101','202'].map((id,i)=>({
  id,adresse:'Aire '+(i?'Sud':'Nord'),cp:'38000',ville:'Test',geom:[45,5.003+i*.00001],
  e10_prix:1.55+i*.01,e10_maj:'2026-09-17T09:00:00Z',e10_rupture_type:null,
  horaires_automate_24_24:'Oui',services_service:['Toilettes']
 }));
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.fuelCalls++;return r.fulfill({json:{total_count:2,results}});
 });
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 await begin(page);await fix(page,start);
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSearch').click();
 await expect(row(page,101)).toBeEnabled({timeout:18000});
 h.count=h.calls.length;h.fuels=h.fuelCalls;h.profile=await stored(page);
 h.list=await comparison(page);
 return h;
}
async function paused(page,h){
 expect(await page.evaluate(()=>navTest.route())).toBe(h.before.route);
 expect(h.calls.length).toBe(h.count);expect(h.fuelCalls).toBe(h.fuels);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);expect(await watches(page)).toBe(1);
 expect(await comparison(page)).toBe(h.list);
 expect(h.errors).toEqual([]);
}
test('enregistrer une station, créer un dossier et le retrouver au prochain démarrage',async({page},info)=>{
 const h=await prepare(page);await row(page,101).click();
 await target44(favorite(page));await target44(book(page));
 await favorite(page).click();await expect(favorite(page)).toHaveAttribute('aria-pressed','true');
 const fav=await stored(page);
 expect(fav.stations).toEqual([{id:'101',address:'Aire Nord, 38000, Test',city:'Test',lat:45,lon:5.003}]);
 expect(fav.addresses).toEqual(initial.addresses);
 await book(page).click();await expect(editor(page)).toBeVisible();
 await expect(page.locator('#fuelBookTitle')).toBeFocused();
 await page.locator('#fuelBookName').fill('Ma pause');
 await page.locator('#fuelBookNewFolder').click();
 await page.locator('#fuelBookFolderName').fill('Essence');
 await checkOverflow(page);await checkAccessibility(page,info,'station-carnet');
 await page.screenshot({path:info.outputPath('carnet.png')});
 await submit(page);
 await expect(editor(page)).toBeHidden();await expect(book(page)).toBeFocused();
 await expect(page.locator('#fuelBookSummary')).toHaveText('Ma pause · Essence');
 await expect(page.locator('#guidanceFuelCards .fuel-memory-tag')).toHaveText('★ Favori · 📓 Ma pause · Essence');
 const data=await stored(page),a=data.addresses[1];
 expect(data.addresses[0]).toEqual(initial.addresses[0]);
 expect(data.folders).toEqual([...initial.folders,{id:a.folderId,name:'Essence'}]);
 expect(a).toEqual({id:expect.any(String),name:'Ma pause',stationId:'101',folderId:expect.any(String),value:'Aire Nord, 38000, Test',
  place:{lat:45,lon:5.003,label:'Aire Nord, 38000, Test',source:'dgccrf',resolvedAt:expect.any(String)}});
 expect(data.stations).toEqual(fav.stations);
 await paused(page,h);
 await page.locator('#guidanceFuelClose').click();await expect(page.locator('#guidanceDialog')).toBeVisible();
 expect(await watches(page)).toBe(1);
 await page.reload();await page.locator('#homeSearch').click();
 await expect(page.locator('#quickFavoriteList')).toContainText('Ma pause');
 await page.keyboard.press('Escape');
 await page.locator('#profileBtn').click();
 await expect(page.locator('#savedAddresses')).toContainText('Essence');
 await page.route('https://data.economie.gouv.fr/**',r=>r.abort());
 await page.locator('[data-favorite-open="101"]').click();
 await expect(page.locator('#stationMessage')).toContainText('indisponibles',{timeout:20000});
 await expect(page.locator('#stationDetails')).toContainText('Aire Nord');
 await expect(page.locator('#stationDetails')).not.toContainText('1,550');
 expect(await stored(page)).toEqual(data);
});
test('groupe de stations, annulation et retour au bon repère, reprise volontaire',async({page})=>{
 const h=await prepare(page,{leaflet:true});
 const group=page.locator('#guidanceFuelMap .fuel-pin-group:not(.fuel-pin-hidden)');
 await group.click();await page.locator('[data-fuel-point="202"]').click();
 await book(page).click();await expect(page.locator('#fuelBookAddress')).toContainText('Aire Sud');
 await page.locator('#fuelBookName').fill('Brouillon');await page.keyboard.press('Escape');
 await expect(book(page)).toBeFocused();expect(await stored(page)).toEqual(h.profile);
 await favorite(page).click();
 await page.locator('#guidanceFuelBack').click();
 await expect(page.locator('[data-fuel-point="202"]')).toBeFocused();
 await page.locator('[data-fuel-point="101"]').click();
 await expect(favorite(page)).toHaveAttribute('aria-pressed','false');
 await book(page).click();await expect(page.locator('#fuelBookName')).not.toHaveValue('Brouillon');
 await page.locator('#fuelBookFolders').selectOption('f');await submit(page);
 const profile=await stored(page);
 expect(profile.addresses[1].stationId).toBe('101');expect(profile.stations[0].id).toBe('202');
 await paused(page,h);await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceSummary')).toContainText('Aire Nord');
 expect(await watches(page)).toBe(2);expect(await stored(page)).toEqual(profile);
});
test('reclasser sans doublon et retirer le favori indépendamment du carnet',async({page})=>{
 const h=await prepare(page);await row(page,101).click();await favorite(page).click();await book(page).click();
 await page.locator('#fuelBookName').fill('École');await submit(page);await expect(page.locator('#fuelBookError')).toContainText('déjà');
 await page.locator('#fuelBookName').fill('Halte');await page.locator('#fuelBookNewFolder').click();
 await page.locator('#fuelBookFolderName').fill('  famille ');await submit(page);
 await expect(page.locator('#fuelBookError')).toContainText('existe déjà');
 await page.locator('#fuelBookNewFolder').click();await submit(page);
 const first=(await stored(page)).addresses[1];
 await page.locator('#guidanceFuelBack').click();await row(page,101).click();
 await expect(favorite(page)).toHaveAttribute('aria-pressed','true');
 await book(page).click();await page.locator('#fuelBookFolders').selectOption('f');
 await page.locator('#fuelBookName').fill('Pause A');await submit(page);
 await favorite(page).click();const saved=await stored(page);
 expect(saved.addresses).toEqual([initial.addresses[0],{...first,name:'Pause A',folderId:'f'}]);
 expect(saved.stations).toEqual([]);await paused(page,h);
});
for(const incident of ['quota','conflit']){
 test('échec sans écriture partielle • '+incident,async({page})=>{
  const h=await prepare(page);await row(page,101).click();
  await page.evaluate(({key,incident})=>{
   if(incident==='quota')Storage.prototype.setItem=()=>{throw new DOMException('Stockage plein','QuotaExceededError')};
   else{const value=JSON.parse(localStorage.getItem(key));value.folders[0].name='Autre onglet';localStorage.setItem(key,JSON.stringify(value))}
  },{key,incident});
  const prior=await stored(page),message=incident==='quota'?'Stockage indisponible':'autre onglet';
  await favorite(page).click();await expect(page.locator('#fuelBookMessage')).toContainText(message);
  await expect(favorite(page)).toHaveAttribute('aria-pressed','false');
  await book(page).click();await page.locator('#fuelBookNewFolder').click();
  await page.locator('#fuelBookFolderName').fill('Essence');await submit(page);
  await expect(page.locator('#fuelBookError')).toContainText(message);
  await expect(page.locator('#fuelBookFolderName')).toHaveValue('Essence');
  expect(await stored(page)).toEqual(prior);
  await page.locator('#fuelBookCancel').click();await paused(page,h);
 });
}
test('changement de contexte, aucune sauvegarde tardive ni reprise du GPS',async({page})=>{
 const h=await prepare(page);await row(page,101).click();await book(page).click();
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
  document.getElementById('fuelBookForm').requestSubmit();
 });
 await expect(editor(page)).toBeHidden();await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceDialog')).toBeVisible();
 expect(await stored(page)).toEqual(h.profile);
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('lisibilité agrandie et sauvegarde locale après expiration de la comparaison',async({page},info)=>{
 const h=await prepare(page);
 await row(page,101).click();await enlargeText(page);
 await readingOverflow(page);await book(page).click();
 await page.locator('#fuelBookName').fill('Station de la colline');
 await page.locator('#fuelBookNewFolder').click();
 await page.locator('#fuelBookFolderName').fill('Été & <sorties>');
 await expect(page.locator('#fuelBookFolders')).toBeHidden();
 await target44(page.locator('#fuelBookSave'));await readingOverflow(page);
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await submit(page);
 await expect(page.locator('#fuelBookSummary')).toContainText('Été & <sorties>');
 await expect(page.locator('#fuelBookSummary sorties')).toHaveCount(0);
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await readingOverflow(page);await page.screenshot({path:info.outputPath('lecture.png')});
 expect((await stored(page)).addresses[1].stationId).toBe('101');
 expect(await watches(page)).toBe(1);expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);
 expect(h.calls.length).toBe(h.count);expect(h.fuelCalls).toBe(h.fuels);
 expect(h.errors).toEqual([]);
});
test('la fiche du favori retrouve le prix de la source à la réouverture',async({page})=>{
 const h=await prepare(page);await row(page,202).click();await favorite(page).click();
 await paused(page,h);
 await page.reload();await page.locator('#profileBtn').click();
 let fetches=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{
  fetches++;
  return r.fulfill({json:{total_count:1,results:[{id:202,adresse:'Aire Sud',cp:'38000',ville:'Test',geom:[45,5.00301],
   e10_prix:1.689,e10_maj:'2026-09-17T09:50:00Z',e10_rupture_type:null}]}});
 });
 await page.locator('[data-favorite-open="202"]').click();
 await expect(page.locator('#stationMessage')).toContainText('actualisée');
 await expect(page.locator('#stationDetails')).toContainText('1,689');
 await expect(page.locator('#stationDetails')).not.toContainText('1,560');
 expect(fetches).toBe(1);
 expect((await stored(page)).stations[0]).not.toHaveProperty('price');
});
test('recherche locale par dossier, adresse et station favorite sans doublon ni géocodage',async({page})=>{
 const h=await prepare(page);
 await row(page,101).click();await favorite(page).click();await book(page).click();
 await page.locator('#fuelBookName').fill('Halte du nord');
 await page.locator('#fuelBookFolders').selectOption('f');await submit(page);
 await page.locator('#guidanceFuelBack').click();await row(page,202).click();await favorite(page).click();
 await paused(page,h);
 await page.reload();
 const before=await stored(page);
 let geocoding=0;
 page.on('request',r=>{if(r.url().includes('geocodage/search'))geocoding++});
 await page.locator('#homeSearch').click();
 const list=page.locator('#quickFavoriteList');
 await expect(list.locator('button')).toHaveCount(3);
 await page.locator('#quickSearchInput').fill('famille');
 await expect(list.locator('button')).toHaveCount(1);await expect(list).toContainText('Halte du nord');
 await page.locator('#quickSearchInput').fill('station');
 await expect(list.locator('button')).toHaveCount(2);
 await page.locator('#quickSearchInput').fill('sud');
 await list.locator('button').click();
 await expect(page.locator('#end')).toHaveValue('Aire Sud, 38000, Test');
 await expect(page.locator('#endPlaceNote')).toContainText('DGCCRF');
 await expect(page.locator('#summary')).toBeHidden();
 expect(geocoding).toBe(0);
 expect(h.calls.length).toBe(h.count);expect(h.fuelCalls).toBe(h.fuels);
 expect(await watches(page)).toBe(0);expect(await stored(page)).toEqual(before);
 expect(h.errors).toEqual([]);
});
