import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const select=(page,id='B')=>page.locator('[data-guidance-station='+id+']').click();
const apply=page=>page.locator('#guidanceFuelApply').click();
const svg=page=>page.locator('#fuelRouteDrawing');
const zoom=page=>page.locator('#fuelRouteZoom');
const path=page=>svg(page).locator('path').nth(1).getAttribute('d');
const view=page=>page.locator('#fuelRouteView');
const status=page=>page.locator('#fuelReviewStatus');
const stamp=(page,t)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
function station(id,lon,lat,price){
 return {id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[lat,lon],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
async function setup(page,{leaflet=false,multi=false}={}){
 const h=await fixture(page,{leaflet,ign:multi});
 const rows=[station('B',5.002,44.999,1.65),station('C',5.003,45,1.51)];
 h.fuelCalls=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.fuelCalls++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 const nodes=[start,[5.001,45],[5.004,45.003],end];
 await page.evaluate(({multi,nodes,route})=>{
  if(multi)navTest.multi(route,nodes);
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=nodes[0];gpsTest.gets++;
   ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{multi,nodes,route:road(nodes,'ign')});
 await begin(page);await fix(page,start);
 if(multi)await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSearch').click();
 await expect(page.locator('[data-guidance-station=B]')).toBeEnabled();
 h.reads=async()=>[h.fuelCalls,h.calls.length,await page.evaluate(()=>gpsTest.gets)];
 h.count=await h.reads();
 await select(page);
 return h;
}
async function paused(page,h){
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
async function shot(page,info,name){
 await view(page).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach(name,{body:await page.screenshot(),contentType:'image/png'});
}
test('aperçu • détour et trajet restant, commandes locales, carte et choix conservés',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 await expect(svg(page)).toBeVisible();
 await expect(page.locator('#fuelRouteWith')).toHaveText('1,17 km 1 min 57 s');
 await expect(page.locator('#fuelRouteWithout')).toHaveText('949 m 1 min 35 s');
 await expect(view(page)).toContainText('Hors plein');
 const first=await path(page);
 expect(first).not.toEqual(await svg(page).locator('path').first().getAttribute('d'));
 await shot(page,info,'trajet');
 await checkAccessibility(page,info,'trajet-avec-arret');await checkOverflow(page);
 await target44(zoom(page));await zoom(page).press('Enter');
 await shot(page,info,'zoom');await expect(zoom(page)).toHaveText('Vue d’ensemble');expect(await path(page)).not.toBe(first);
 await zoom(page).click();expect(await path(page)).toBe(first);
 await page.locator('#fuelRouteSteps summary').click();
 await expect(page.locator('#fuelRouteLegs li')).toHaveCount(2);
 await expect(page.locator('#fuelRouteLegs li').first()).toContainText('Aire B');
 await page.locator('#fuelOrderKey').selectOption('price');
 await expect(page.locator('#fuelRouteSteps')).toHaveAttribute('open','');
 await page.locator('#fuelOrderChoice').click();expect(await path(page)).toBe(first);
 await page.locator('#guidanceFuelBack').click();
 await expect(view(page)).toBeHidden();await expect(svg(page)).toBeEmpty();
 await select(page,'C');expect(await path(page)).not.toBe(first);
 await expect(page.locator('#fuelRouteSteps')).not.toHaveAttribute('open','');
 expect(await h.reads()).toEqual(h.count);await paused(page,h);
});
test('aperçu • remplacement IGN, ordre des étapes, texte agrandi et navigation sans carte',async({page},info)=>{
 const h=await setup(page,{multi:true});
 await expect(page.locator('#guidanceFuelMap')).toBeHidden();
 await expect(page.locator('#guidanceFuelChoiceTitle')).toContainText('Point public 1');
 await page.locator('#fuelRouteSteps summary').press('Enter');
 const legs=page.locator('#fuelRouteLegs li');
 await expect(legs).toHaveCount(3);
 for(const [i,t] of ['Aire B','Point public 2','Point public 3'].entries())await expect(legs.nth(i)).toContainText(t);
 await expect(view(page)).not.toContainText('Point public 1');
 await expect(view(page)).toContainText('exclut la station à remplacer');
 await shot(page,info,'etapes');
 await enlargeText(page);await readingOverflow(page);await reachable(zoom(page));
 await zoom(page).press('Enter');await readingOverflow(page);
 expect(await h.reads()).toEqual(h.count);await paused(page,h);
 await apply(page);await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire B');
 await expect(page.locator('#guidanceTargetUpcoming li')).toHaveCount(2);
 for(const url of h.calls.slice(h.count[1]))expect(new URL(url).searchParams.get('constraints')).toContain('autoroute');
 expect(h.errors).toEqual([]);
});
test('aperçu • changement du tracé sans changement de prix ni de durée, seconde confirmation',async({page},info)=>{
 const h=await setup(page),original=await path(page);
 h.control.reply=r=>{
  const data=reply(r.request().url()),route=data.routes[0];
  if(route.legs.length===2){
   const leg=route.legs[0],mid=[5,44.999],steps=leg.steps;
   route.geometry.coordinates[1]=mid;
   steps[0].geometry.coordinates[1]=mid;steps[1].geometry.coordinates[0]=mid;
   steps[1].maneuver.location=mid;
   for(const k of ['duration','distance'])[steps[0][k],steps[1][k]]=[steps[1][k],steps[0][k]];
  }
  return r.fulfill({json:data});
 };
 await apply(page);await expect(status(page)).toContainText('Tracé modifié');
 await expect(page.locator('#fuelRouteRevised')).toBeFocused();
 expect(await path(page)).not.toEqual(original);
 await shot(page,info,'revision');await paused(page,h);
 await apply(page);await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire B');
 expect(await watches(page)).toBe(2);expect(h.errors).toEqual([]);
});
test('aperçu • allongement après la station sur les deux routes, ancien et nouveau temps',async({page})=>{
 const h=await setup(page);
 h.control.reply=r=>{
  const data=reply(r.request().url()),route=data.routes[0],leg=route.legs.at(-1);
  route.duration+=240;leg.duration+=240;leg.steps[0].duration+=240;
  return r.fulfill({json:data});
 };
 await apply(page);await expect(status(page)).toContainText('durée restante modifiée');
 await expect(page.locator('#fuelRouteRevised')).toContainText('1 min 57 s');
 await expect(page.locator('#fuelRouteWith')).toContainText('5 min 57 s');
 await expect(page.locator('#fuelRouteWithout')).toContainText('5 min 35 s');
 await paused(page,h);
 await page.locator('#guidanceFuelClose').click();await paused(page,h);
 await expect(svg(page)).toBeEmpty();await expect(page.locator('#guidanceStart')).toBeVisible();
});
test('aperçu • position expirée et retour, aucun tracé périmé après actualisation',async({page})=>{
 const h=await setup(page);
 await zoom(page).click();await stamp(page,301);
 await expect(view(page)).toBeHidden();await expect(svg(page)).toBeEmpty();
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 expect(await h.reads()).toEqual(h.count);await paused(page,h);
 await page.locator('#fuelReviewRefresh').click();await select(page,'C');
 await expect(page.locator('#fuelRouteWith')).toHaveText('949 m 1 min 35 s');
 await expect(zoom(page)).toHaveText('Voir l’accès');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire C');
});
test('aperçu • indisponibilité puis refus de suivi à l’ajout, la destination initiale reste active',async({page})=>{
 const h=await setup(page);
 h.control.reply=r=>r.abort();
 await apply(page);await expect(status(page)).toContainText('Aucun arrêt ajouté');
 await paused(page,h);await expect(view(page)).toBeVisible();
 h.control.reply=null;await page.evaluate(()=>navigator.geolocation.watchPosition=()=>{throw Error('refus simulé')});
 await apply(page);await expect(status(page)).toContainText('Suivi GPS indisponible');
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
 await expect(page.locator('#guidanceTargetName')).not.toContainText('Aire B');
 await paused(page,h);
});
test('aperçu • changement du trajet de référence seul, affichage de la nouvelle comparaison',async({page})=>{
 const h=await setup(page);
 h.control.reply=r=>{
  const data=reply(r.request().url()),route=data.routes[0];
  if(route.legs.length===1){
   route.duration+=10;route.legs[0].duration+=10;route.legs[0].steps[0].duration+=10;
  }
  return r.fulfill({json:data});
 };
 await apply(page);
 await expect(page.locator('#fuelRouteRevised')).toContainText('Trajet de référence modifié.');
 await expect(page.locator('#fuelRouteRevised')).toContainText('949 m · 1 min 35 s');
 await expect(page.locator('#fuelRouteWithout')).toHaveText('949 m 1 min 45 s');
 await expect(page.locator('#fuelRouteWith')).toHaveText('1,17 km 1 min 57 s');
 await paused(page,h);
});
test('aperçu • quitter la vérification ignore la réponse tardive et efface le schéma',async({page})=>{
 const h=await setup(page);
 let notify,release;
 const started=new Promise(resolve=>notify=resolve),hold=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{
  notify();await hold;
  await r.fulfill({json:reply(r.request().url())}).catch(()=>{});
 };
 await apply(page);await started;
 await page.locator('#guidanceFuelClose').click();release();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(svg(page)).toBeEmpty();
 await page.locator('#guidanceFuelOpen').click();
 await expect(view(page)).toBeHidden();
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await expect(page.locator('#fuelRouteLegs')).toBeEmpty();
 await paused(page,h);
});
