import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {target44} from '../helpers/reading-layout.mjs';

const require=createRequire(import.meta.url);
const tile='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/></svg>';
const state=(page,view,status)=>expect(page.locator('#'+view+'Notice')).toHaveAttribute('data-state',status);
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
async function setup(page,mode='missing',{library=true}={}){
 const ctx={mode,errors:[],hits:0,calls:[],waiting:[]};
 await mockDragonRoute(page);
 page.on('pageerror',e=>ctx.errors.push(e.message));
 page.on('request',r=>{if(/geocodage|\/route\/|\/table\/|data.economie|overpass/.test(r.url()))ctx.calls.push(r.url())});
 if(library)for(const [file,contentType] of [['leaflet.js','application/javascript'],['leaflet.css','text/css']]){
  await page.route('https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/'+file,r=>r.fulfill({path:require.resolve('leaflet/dist/'+file),contentType}));
 }
 await page.route('https://tile.openstreetmap.org/**',async r=>{
  ctx.hits++;
  const [x,y]=new URL(r.request().url()).pathname.split('/').slice(-2).map(s=>parseInt(s));
  const ok=ctx.mode==='ready'||ctx.mode==='partial'&&(x+y)%2===0;
  if(ctx.mode==='slow')await new Promise(resolve=>ctx.waiting.push(resolve));
  await r.fulfill(ok?{contentType:'image/svg+xml',body:tile}:{status:503,body:''}).catch(()=>{});
 });
 await page.goto('/applications/ouquandqui/',{waitUntil:'domcontentloaded'});
 return ctx;
}
async function stations(page){
 await page.locator('#goBtn').click();
 await expect(page.locator('#status')).toContainText('Trajet prêt');
 await page.locator('#stationsBtn').click();
 await expect(page.locator('#fuelStatus')).toContainText('stations comparées');
 await page.locator('#stationListMode').selectOption('all');
 await expect(page.locator('#mapStationCount')).toHaveText('2');
}
async function preview(page,id='A'){
 await page.locator('[data-select='+id+']').first().click();
 await expect(page.locator('#stationPreviewBody')).toBeVisible();
}
const snapshot=page=>page.evaluate(()=>({
 storage:JSON.stringify({...localStorage}),
 values:['tripKm','stationPreviewPrice','stationPreviewMetrics','stationPreviewDifference','stationPreviewContext','selectedStop']
  .map(id=>document.getElementById(id).textContent)
}));
test('accueil sans images • recherche et liste opérationnelles, arrêt confirmé conservé au retour du fond',async({page},info)=>{
 const ctx=await setup(page);
 await state(page,'routeMap','missing');
 await expect(page.locator('#hMap')).toHaveText('sans fond de carte');
 await expect(page.locator('#routeMapMessage')).toBeInViewport();
 await expect(page.locator('#mapEmpty')).toBeVisible();
 await expect(page.locator('#mapArrival')).toBeInViewport();
 await expect(page.locator('#map .leaflet-tile')).toHaveCount(0);
 await expect(page.locator('#map .leaflet-control-attribution')).toContainText('OpenStreetMap');
 await target44(page.locator('#routeMapRetry'));
 await checkAccessibility(page,info,'accueil-sans-images');
 await checkOverflow(page);
 await page.screenshot({path:info.outputPath('accueil.png')});
 const initial=ctx.hits;
 await stations(page);
 await expect(page.locator('#mapEmpty')).toBeHidden();
 await expect(page.locator('#map [data-station-point]')).toHaveCount(2);
 expect(ctx.hits).toBe(initial);
 await preview(page);
 await state(page,'previewMap','missing');
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('1 route test');
 const before=await snapshot(page),count=ctx.calls.length;
 ctx.mode='ready';
 await page.locator('#routeMapRetry').press('Enter');
 await state(page,'routeMap','ready');
 await expect(page.locator('#routeMapNotice')).toBeHidden();
 await expect(page.locator('#hMap')).toHaveText('carte ✓');
 await expect(page.locator('#map .leaflet-tile-loaded').first()).toBeVisible();
 await expect(page.locator('#map')).toBeFocused();
 expect(await snapshot(page)).toEqual(before);
 expect(ctx.calls).toHaveLength(count);expect(ctx.errors).toEqual([]);
});
test('détour • deux fonds indépendants, choix de tracé, prix et cadrage conservés',async({page},info)=>{
 const ctx=await setup(page);
 await state(page,'routeMap','missing');
 await stations(page);
 ctx.mode='partial';await preview(page);
 await state(page,'previewMap','partial');
 await state(page,'routeMap','missing');
 await expect(page.locator('#stationPreviewMap .leaflet-tile-loaded').first()).toBeVisible();
 await target44(page.locator('#previewMapRetry'));
 await checkOverflow(page);
 await checkAccessibility(page,info,'detour-partiel');
 await page.screenshot({path:info.outputPath('detour.png')});
 const before=await snapshot(page),count=ctx.calls.length;
 // A fresh zoom avoids assuming the browser will discard already loaded images.
 ctx.mode='missing';
 const zoom=page.locator('#stationPreviewMap .leaflet-control-zoom-in');
 await zoom.click();
 await state(page,'previewMap','missing');
 await expect(page.locator('#stationPreviewMap .leaflet-zoom-anim')).toHaveCount(0);
 const line=page.locator('#stationPreviewMap path[stroke="#0758d9"]');
 await expect(line).toBeVisible();
 const n=ctx.hits,d=await line.getAttribute('d');
 await zoom.click();
 await expect(line).not.toHaveAttribute('d',d);
 await expect(page.locator('#stationPreviewMap .leaflet-zoom-anim')).toHaveCount(0);
 const zoomed=await line.getAttribute('d');
 await page.locator('#stationPreviewReference').uncheck();
 await expect(page.locator('#stationPreviewMap path[stroke="#82baff"]')).toHaveCount(0);
 expect(ctx.hits).toBe(n);
 ctx.mode='ready';
 await page.locator('#previewMapRetry').click();
 await state(page,'previewMap','ready');
 await expect(line).toHaveAttribute('d',zoomed);
 await expect(page.locator('#stationPreviewReference')).not.toBeChecked();
 await state(page,'routeMap','missing');
 expect(await snapshot(page)).toEqual(before);
 expect(ctx.calls).toHaveLength(count);
 await page.locator('#stationPreviewCancel').click();
 await expect(page.locator('#selectedStop')).toBeHidden();
 expect(ctx.errors).toEqual([]);
});
test('changement de zone • échec et délai au nouveau zoom, aucune relance cachée',async({page})=>{
 const ctx=await setup(page,'partial');
 await state(page,'routeMap','partial');
 await expect(page.locator('#hMap')).toHaveText('carte partielle');
 ctx.mode='ready';
 const zoom=page.locator('#map .leaflet-control-zoom-in');
 await zoom.click();
 await state(page,'routeMap','ready');
 await expect(page.locator('#map .leaflet-zoom-anim')).toHaveCount(0);
 ctx.mode='slow';await zoom.click();
 await expect.poll(()=>ctx.waiting.length).toBeGreaterThan(0);
 await expect(page.locator('#hMap')).toHaveText('carte…');
 await expect(page.locator('#routeMapNotice')).toHaveAttribute('data-state','missing',{timeout:12500});
 const n=ctx.hits;
 ctx.waiting.splice(0).forEach(f=>f());
 await zoom.click();await frames(page);
 expect(ctx.hits).toBe(n);
 await state(page,'routeMap','missing');
 expect(ctx.calls).toEqual([]);expect(ctx.errors).toEqual([]);
});
test('fermer une comparaison en attente puis en ouvrir une autre • les anciennes réponses restent sans effet',async({page})=>{
 const ctx=await setup(page);
 await state(page,'routeMap','missing');
 await stations(page);await preview(page);
 await state(page,'previewMap','missing');
 ctx.mode='slow';await page.locator('#previewMapRetry').click();
 await expect.poll(()=>ctx.waiting.length).toBeGreaterThan(0);
 await expect(page.locator('#previewMapRetry')).toHaveAttribute('aria-disabled','true');
 await page.locator('#stationPreviewClose').click();
 ctx.mode='ready';await preview(page,'B');
 await state(page,'previewMap','ready');
 const before=await snapshot(page);
 ctx.waiting.splice(0).forEach(f=>f());
 await frames(page);
 await expect(page.locator('#stationPreviewContext')).toContainText('2 route test');
 await state(page,'previewMap','ready');
 expect(await snapshot(page)).toEqual(before);expect(ctx.errors).toEqual([]);
});
test('sans composant de carte • schémas et comparaison, aucune commande de reprise impossible',async({page})=>{
 const ctx=await setup(page,'missing',{library:false});
 await expect(page.locator('#mapFallback')).toBeVisible();
 await expect(page.locator('#routeMapRetry')).toBeHidden();
 await stations(page);await preview(page);
 await expect(page.locator('#stationPreviewSvg')).toBeVisible();
 await expect(page.locator('#stationPreviewMapNote')).toContainText('Schéma');
 await expect(page.locator('#previewMapRetry')).toBeHidden();
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 expect(ctx.hits).toBe(0);expect(ctx.errors).toEqual([]);
});
test('stations en pause • reprise des images sans nouvelle position, ni activation du guidage',async({page})=>{
 const h=await fixture(page,{leaflet:true});
 await state(page,'routeMap','missing');
 let searches=0,mode='missing';
 await page.route('https://tile.openstreetmap.org/**',r=>r.fulfill(mode==='ready'?{contentType:'image/svg+xml',body:tile}:{status:503,body:''}));
 await page.route('https://data.economie.gouv.fr/**',r=>{
  searches++;
  return r.fulfill({json:{total_count:1,results:[{id:'A',adresse:'Station publique A',cp:'38000',ville:'Test',geom:[45,5.003],e10_prix:1.5,e10_maj:'2026-09-17T09:00:00Z',e10_rupture_type:null}]}});
 });
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 await begin(page);await fix(page,start);
 await expect(page.locator('#guidanceMapNotice')).toHaveAttribute('data-state','missing');
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSearch').click();
 await state(page,'fuelMap','missing');
 await expect(page.locator('#guidanceFuelCards')).toContainText('Station publique A');
 await expect(page.locator('#guidanceFuelMap .station-marker')).toHaveCount(1);
 expect(searches).toBeGreaterThan(0);
 const fuelBefore=searches,count=h.calls.length,prices=await page.locator('#guidanceFuelCards').innerText();
 await target44(page.locator('#fuelMapRetry'));
 mode='ready';await page.locator('#fuelMapRetry').click();
 await state(page,'fuelMap','ready');
 await expect(page.locator('#guidanceFuelMap .leaflet-tile-loaded').first()).toBeVisible();
 await expect(page.locator('#guidanceMapNotice')).toHaveAttribute('data-state','missing');
 expect(await page.locator('#guidanceFuelCards').innerText()).toBe(prices);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);
 expect(searches).toBe(fuelBefore);expect(h.calls).toHaveLength(count);expect(await watches(page)).toBe(1);
 await page.locator('#guidanceFuelMap .station-marker').press('Enter');
 await expect(page.locator('#guidanceFuelChoice')).toBeVisible();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#fuelMapNotice')).toBeHidden();
 await expect(page.locator('#guidanceFuelMap .leaflet-tile')).toHaveCount(0);
 await expect(page.locator('#guidanceStart')).toBeVisible();
 await expect(page.locator('#guidanceStart')).toContainText('Reprendre');
 expect(h.errors).toEqual([]);
});
