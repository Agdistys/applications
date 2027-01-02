import {test,expect} from '@playwright/test';
import {begin,fixture,fix,reply,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {back,panel,show,snapshot,setup} from '../helpers/guided-search.mjs';

const endpoint='https://overpass.private.coffee/api/interpreter',point=[5.001,45.001];
const calc=p=>p.locator('#haltCalculate').click(),add=p=>p.locator('#haltConfirm').click();
const status=p=>p.locator('#haltStatus'),order=p=>p.locator('#haltOrder li');
const road=p=>new URL(p).pathname.split('/').at(-1);
async function fountain(p,h,coords=point){
 h.zones=[];
 await p.route(endpoint,async r=>{
  h.zones.push(new URLSearchParams(r.request().postData()).get('data'));
  await r.fulfill({json:{elements:[{id:12,type:'node',tags:{amenity:'drinking_water',name:'Fontaine du parc'},lat:coords[1],lon:coords[0]}]}});
 });
 await p.locator('[data-near=water]').click();
 await p.locator('#routeNearGo').click();
 await p.locator('#routeNearList button').click();
 return h;
}
async function ready(p,station=true){
 return fountain(p,await setup(p,{station}));
}
async function preserved(p,h){
 await back(p);
 await expect(p.locator('#guidanceStart')).toBeVisible();
 expect(await snapshot(p)).toEqual({...h.beforeSearch,cleared:[0],gets:expect.any(Number)});
 expect(h.errors).toEqual([]);
}
test('halte • comparer, confirmer, atteindre la halte et repartir vers la station',async({page},info)=>{
 const h=await ready(page);
 await expect(page.locator('#routeBookConfirm')).toBeVisible();
 await expect(page.locator('#haltBefore')).toHaveValue('1');
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(0);
 await calc(page);
 await expect(status(page)).toContainText('Depuis la position GPS');
 await expect(order(page)).toHaveText(['Halte · Fontaine du parc','Station · Aire du Nord',/Destination/]);
 await expect(page.locator('#haltDelta')).toContainText('Détour');
 await expect(page.locator('#routeBookConfirm')).toBeHidden();
 await expect(page.locator('#haltDrawing path')).not.toHaveCount(0);
 expect(h.calls.slice(h.callsBefore).map(road)).toEqual(['5,45;5.002,45.002;5.005,45.005','5,45;5.001,45.001;5.002,45.002;5.005,45.005']);
 expect(await watches(page)).toBe(1);
 await checkOverflow(page);await target44(page.locator('#haltConfirm'));
 await page.screenshot({path:info.outputPath('halte.png'),animations:'disabled'});
 await checkAccessibility(page,info,'halte-comparee');
 await add(page);
 await expect(panel(page)).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Fontaine du parc');
 expect(h.calls.slice(-2)).toEqual(h.calls.slice(h.callsBefore,h.callsBefore+2));
 expect(h.zones).toEqual(['[out:json][timeout:15][maxsize:1048576];nwr["amenity"="drinking_water"](around:1000,45.002,5.002);out center tags 100;']);
 expect(await watches(page)).toBe(2);
 expect(await snapshot(page)).toMatchObject({gets:2,route:h.beforeSearch.route,profile:h.beforeSearch.profile});
 await fix(page,start,{seconds:2});
 for(const seconds of [8,11])await fix(page,point,{seconds,speed:0});
 await expect(page.locator('#guidanceContinue')).toBeVisible();
 await page.locator('#guidanceContinue').click();await fix(page,point,{seconds:14});
 await expect(page.locator('#guidanceTargetName')).toHaveText('Aire du Nord');
 expect(h.errors).toEqual([]);
});
test('halte • passer après la station, revenir à la fiche et conserver le guidage',async({page})=>{
 const h=await ready(page);
 await enlargeText(page);await readingOverflow(page);
 await page.locator('#haltBefore').selectOption('2');
 await calc(page);
 await expect(order(page)).toHaveText(['Station · Aire du Nord','Halte · Fontaine du parc',/Destination/]);
 expect(road(h.calls.at(-1))).toBe('5,45;5.002,45.002;5.001,45.001;5.005,45.005');
 await expect(page.locator('#haltDelta')).toContainText('+');
 await readingOverflow(page);await reachable(page.locator('#haltConfirm'));
 await page.setViewportSize({width:740,height:360});await readingOverflow(page);
 await page.locator('#haltCancel').click();
 await expect(page.locator('#routeBookConfirm')).toBeEnabled();
 await expect(page.locator('#haltPlan')).toBeHidden();
 await expect(page.locator('#haltBefore')).toHaveValue('2');
 await preserved(page,h);
});
test('halte • retirer uniquement la halte et retrouver la station en tête',async({page})=>{
 const h=await ready(page);
 await calc(page);await add(page);
 await expect(panel(page)).toBeHidden();
 await fix(page,start,{seconds:2});await page.locator('#guidancePause').click();
 await page.locator('#guidanceSkip').click();
 await expect(page.locator('#skipName')).toHaveText('Fontaine du parc');
 await expect(page.locator('#skipIcon')).toHaveText('📍');
 await page.locator('#skipCalculate').click();
 await expect(page.locator('#skipStatus')).toContainText('cette halte');
 expect(road(h.calls.at(-1))).toBe('5,45;5.002,45.002;5.005,45.005');
 await page.locator('#skipConfirm').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Aire du Nord');
 expect(await watches(page)).toBe(3);expect(h.errors).toEqual([]);
});
test('halte • nouvelle comparaison exigée si le moteur déplace l’accès',async({page})=>{
 const h=await ready(page,false);
 await expect(page.locator('#haltBefore')).toBeHidden();
 await calc(page);await expect(page.locator('#haltConfirm')).toBeVisible();
 h.control.reply=r=>r.fulfill({json:reply(r.request().url().replace('5.001,45.001','5.001,45.0014'))});
 await add(page);
 await expect(status(page)).toContainText('Trajet modifié');
 await expect(order(page).first()).toContainText('Accès routier à 44 m');
 expect(await watches(page)).toBe(1);
 await add(page);await expect(panel(page)).toBeHidden();
 expect(await watches(page)).toBe(2);expect(h.zones).toHaveLength(1);expect(h.errors).toEqual([]);
});
test('halte • expiration, déplacement et impossibilité de calculer sans perte',async({page})=>{
 const h=await ready(page);
 await calc(page);await expect(page.locator('#haltConfirm')).toBeVisible();
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(status(page)).toContainText('expirée');
 await calc(page);await expect(page.locator('#haltConfirm')).toBeVisible();
 await page.evaluate(()=>navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude:5,latitude:45.001,accuracy:5},timestamp:Date.now()}));
 await add(page);await expect(status(page)).toContainText('déplacée');
 expect(h.calls.length).toBe(h.callsBefore+4);
 h.control.reply=r=>r.fulfill({status:400,json:{code:'NoRoute'}});
 await calc(page);await expect(status(page)).toContainText('Trajet conservé en pause');
 await expect(page.locator('#haltConfirm')).toBeHidden();
 await preserved(page,h);
});
test('halte • fermer pendant la vérification empêche une adoption tardive',async({page})=>{
 const h=await ready(page);
 await calc(page);await expect(page.locator('#haltConfirm')).toBeVisible();
 let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 await add(page);await expect.poll(()=>h.calls.length).toBe(h.callsBefore+3);
 await back(page);release();
 await expect(panel(page)).toBeHidden();await show(page);
 await expect(page.locator('#routeHalt')).toBeHidden();
 await preserved(page,h);
});
test('halte • IGN reprend l’évitement des autoroutes à chaque calcul',async({page})=>{
 const h=await fixture(page,{ign:true});
 await page.evaluate(()=>navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude:5,latitude:45,accuracy:5},timestamp:Date.now()}));
 await begin(page);await fix(page,start);await show(page);await fountain(page,h);
 const n=h.calls.length;
 await calc(page);await add(page);await expect(panel(page)).toBeHidden();
 expect(h.calls.length).toBe(n+4);
 for(const url of h.calls.slice(n)){
  const u=new URL(url);expect(u.hostname).toBe('data.geopf.fr');
  expect(u.searchParams.get('constraints')).toContain('autoroute');
 }
 expect(h.errors).toEqual([]);
});
test('halte • ne jamais proposer un détour avec une portion payante réservée',async({page})=>{
 const h=await fixture(page,{hooks:'window.withSection=()=>{guidance.owner={...guidance.owner,toll:{}}}'});
 await begin(page);await fix(page,start);await show(page);
 await page.evaluate(()=>withSection());
 const n=h.calls.length;
 await fountain(page,h);
 await expect(status(page)).toContainText('portion payante');
 await expect(page.locator('#haltCalculate')).toBeHidden();
 await expect(page.locator('#routeBookConfirm')).toBeEnabled();
 expect(h.calls).toHaveLength(n);expect(h.errors).toEqual([]);
});
test('halte • refus de reprise GPS, retour effectif au trajet précédent',async({page})=>{
 const h=await ready(page);
 await calc(page);await expect(page.locator('#haltConfirm')).toBeVisible();
 await page.evaluate(()=>navigator.geolocation.watchPosition=()=>null);
 await add(page);await expect(status(page)).toContainText('Suivi GPS indisponible');
 await expect(page.locator('#haltConfirm')).toBeHidden();
 await preserved(page,h);
});
test('halte • le lieu coïncide avec la station, aucun calcul en double',async({page})=>{
 const h=await fountain(page,await setup(page,{station:true}),[5.002,45.002]);
 await expect(status(page)).toContainText('déjà sur');
 await expect(page.locator('#haltCalculate')).toBeHidden();
 expect(h.calls).toHaveLength(h.callsBefore);
 await preserved(page,h);
});
