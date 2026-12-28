import {test,expect} from '@playwright/test';
import {mockDragonRoute,geocodingPattern,addressFeature,placesResponse} from '../helpers/dragonroute.mjs';
import {fixture,reply,start,end,road,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44} from '../helpers/reading-layout.mjs';

// Hit-test instead of locator.click(), which would silently scroll a hidden action into view.
async function pressHere(page,selector){
 const el=page.locator(selector);
 await expect(el).toBeEnabled();
 await target44(el);
 const hit=await el.evaluate(button=>{
  const r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
  const clear=[r.top+2,y,r.bottom-2].every(at=>button.contains(document.elementFromPoint(x,at)));
  return {x,y,clear,touch:navigator.maxTouchPoints>0};
 });
 expect(hit.clear,selector+' '+JSON.stringify(hit)).toBe(true);
 if(hit.touch)await page.touchscreen.tap(hit.x,hit.y);
 else await page.mouse.click(hit.x,hit.y);
}

test('favori → calcul → aperçu → GPS, sans défilement manuel ni demande anticipée',async({page},info)=>{
 await mockDragonRoute(page);
 const errors=[],routes=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify({version:4,addresses:[],stations:[{id:'78',lat:45.005,lon:5.005,city:'Barville',address:'Place publique, Barville'}],folders:[],activeVehicleId:null,vehicles:[]}));
  window.tracking=[];
  Object.defineProperty(navigator,'geolocation',{value:{
   watchPosition(){tracking.push('suivi');return 1},clearWatch(){},getCurrentPosition(){tracking.push('position')}
  }});
 });
 let geocoding=0;
 await page.route(geocodingPattern,r=>{geocoding++;return r.fulfill({json:placesResponse(addressFeature(...start,'Ville test'))})});
 await page.route('https://router.project-osrm.org/route/v1/driving/**',r=>{
  routes.push(new URL(r.request().url()).pathname.split('/').at(-1));
  return r.fulfill({json:reply(r.request().url())});
 });
 await page.goto('/applications/ouquandqui/');
 await page.locator('#homeSearch').click();
 await page.locator('#quickFavoriteList button').first().click();
 await expect(page.locator('#end')).toHaveValue('Place publique, Barville');
 await expect(page.locator('#departureCriteria')).toContainText('Voiture');
 expect(routes).toEqual([]);
 await pressHere(page,'#goBtn');
 await expect(page.locator('#status')).toContainText('Trajet prêt');
 await info.attach('depart-calcul',{body:await page.screenshot(),contentType:'image/png'});
 await pressHere(page,'#guidanceOpen');
 await expect(page.locator('#guidancePreview')).toBeVisible();
 await expect(page.locator('#previewPlaces')).toContainText('Place publique, Barville');
 await expect(page.locator('#previewTrace polyline')).toHaveAttribute('points',/^\d+\.\d,\d+\.\d /);
 const metrics=await page.locator('#tripKm,#tripTime').allTextContents();
 await expect(page.locator('#previewMetrics')).toHaveText(metrics.join(' · '));
 await expect(page.locator('#guidanceStart')).toBeFocused();
 expect(geocoding).toBe(1);
 expect(routes).toEqual(['5,45;5.005,45.005']);
 expect(await page.evaluate(()=>tracking)).toEqual([]);
 await checkOverflow(page);await info.attach('depart-apercu',{body:await page.screenshot(),contentType:'image/png'});
 await checkAccessibility(page,info,'depart-apercu');
 await pressHere(page,'#guidanceStart');
 await expect.poll(()=>page.evaluate(()=>tracking)).toEqual(['suivi']);
 await expect(page.locator('#guidancePreview')).toBeHidden();
 expect(errors).toEqual([]);
});

test('modifier et retrouver le calcul au clavier, une adresse manquante bloque le départ',async({page})=>{
 const {calls,errors}=await fixture(page);
 const n=calls.length;
 await page.locator('.departure-edit').focus();await page.keyboard.press('Enter');
 await expect(page.locator('#modeMenuToggle')).toBeFocused();
 await page.locator('#avoidHighways').check();
 await expect(page.locator('#departureCriteria')).toContainText('Éviter autoroutes');
 await expect(page.locator('#guidanceOpen')).toBeHidden();
 await page.locator('#end').fill('');
 await page.locator('[data-preparation-target="goBtn"]').click();
 await expect(page.locator('#goBtn')).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.locator('#tripValidation')).toBeVisible();
 await expect(page.locator('#guidanceOpen')).toBeHidden();
 expect(calls).toHaveLength(n);expect(await watches(page)).toBe(0);
 await enlargeText(page);await readingOverflow(page);
 expect(errors).toEqual([]);
});

test('le tracé et les lieux correspondent au détour choisi, fermeture sans démarrer',async({page})=>{
 const {calls,errors}=await fixture(page);
 const via=[5.015,45.002],route=road([start,via,end]);
 await page.evaluate(({route,via})=>navTest.station(route,via,'Station <du Val>'),{route,via});
 const n=calls.length;
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#previewPlaces li')).toHaveCount(3);
 await expect(page.locator('#previewPlaces li').nth(1)).toContainText('Station <du Val>');
 await expect(page.locator('#previewMetrics')).toContainText(Math.round(route.duration/60)+' min');
 expect((await page.locator('#previewTrace polyline').getAttribute('points')).split(' ')).toHaveLength(route.geometry.coordinates.length);
 await enlargeText(page);await readingOverflow(page);
 await page.keyboard.press('Escape');
 await expect(page.locator('#guidanceOpen')).toBeFocused();
 await expect(page.locator('#previewPlaces')).toBeEmpty();
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#previewPlaces li')).toHaveCount(3);
 expect(calls).toHaveLength(n);expect(await watches(page)).toBe(0);
 expect(errors).toEqual([]);
});
