import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44} from '../helpers/reading-layout.mjs';

const near=[5.002,45.002],other=[5.004,45.004];
const card=p=>p.locator('#stationCards article'),variant=p=>p.locator('[data-variant-stop]');
const change=async(p,i)=>{
 await p.locator('#routeChoices [data-route-choice="'+i+'"]').click();
 await p.locator('#routeChoiceConfirm').click();
 await expect(p.locator('#routeChoices [data-route-choice="'+i+'"]')).toHaveAttribute('aria-pressed','true');
};
const capture=async (p,info,id,name)=>{
 await p.locator('#'+id).evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
 await info.attach('variante-'+name,{body:await p.screenshot(),contentType:'image/png'});
};
async function setup(p,mode='both'){
 const tally={tables:0,paths:0,prices:0};
 const h=await fixture(p,{routeReply:url=>{
  const data=reply(url);
  if(data.waypoints.length===2){
   const t2=road([start,near,end]);
   data.routes.push(t2);
  }else if(!url.includes('steps=true')){
   tally.paths++;
   if(mode==='missing')data.waypoints[1].location=[2,48];
   if(mode==='faster'){
    data.routes[0].duration-=3;
    data.routes[0].legs[1].duration-=3;
   }
  }
  return data;
 }});
 const rows=(mode==='onlyOther'?[other]:[near,other]).map((point,i)=>({
  id:point===near?'A':'B',adresse:point===near?'Station A':'Station B',cp:'38000',ville:'Test',geom:[point[1],point[0]],
  e10_prix:point===near?1.95:1.55,e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:i?[]:['Toilettes']
 }));
 await p.route('https://data.economie.gouv.fr/**',r=>{tally.prices++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  tally.tables++;
  const points=r.request().url().split('?')[0].split('/').at(-1).split(';');
  const distances=points.map((_,i)=>points.map((_,j)=>i===j?0:600));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(row=>row.map(d=>d/10))}});
 });
 await change(p,1);
 return {h,tally,original:await p.evaluate(()=>navTest.route())};
}
async function search(p,n=1,more=false){
 await p.locator(more?'#continueStationsBtn':'#stationsBtn').click();
 await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await expect(p.locator('#variantCheckNote')).toContainText('T2');
 await expect(p.locator('#testedCount')).toHaveText(String(n));
}
async function openDifferent(p){
 await p.locator('#variantSummary').click();await variant(p).click();
 await expect(p.locator('#stationPreviewBody')).toBeVisible();
 await expect(p.locator('#stationPreviewConfirm')).toBeDisabled();
}
test('T2 • une vérification par demande et aucun avantage pour le prix sur un autre tracé',async({page:p},info)=>{
 const {h,tally,original}=await setup(p);
 await search(p);
 const prices=tally.prices;
 expect(tally.paths).toBe(1);expect(tally.tables).toBe(0);
 await expect(p.locator('#continueStationsBtn')).toContainText('1 autre');
 await expect(card(p)).toHaveCount(1);await expect(card(p)).toContainText('Station A');
 await search(p,1,true);
 expect(tally.paths).toBe(2);expect(tally.tables).toBe(0);expect(tally.prices).toBe(prices);
 await expect(card(p)).toHaveCount(1);await expect(card(p)).toContainText('POMPE');
 await p.locator('#jumpStationResult').click();await p.locator('#variantSummary').click();
 await expect(variant(p)).toContainText('Station B');await expect(variant(p)).toContainText('Tracé différent');
 await expect(variant(p)).not.toContainText('POMPE');await target44(variant(p));
 await capture(p,info,'stationResultsTitle','choix');await checkOverflow(p);
 const infoButton=p.locator('[data-variant-info]');
 await infoButton.click();await expect(p.locator('#stationDetails')).toContainText('Station B');
 await expect(p.locator('#favoriteBtn')).toBeEnabled();await p.keyboard.press('Escape');
 await expect(infoButton).toBeFocused();
 await variant(p).click();await expect(p.locator('#variantDelta')).toContainText('T2');
 await expect(p.locator('#stationPreviewConfirm')).toBeDisabled();
 await capture(p,info,'variantWarning','apercu');
 await p.locator('#stationPreviewCancel').click();await expect(variant(p)).toBeFocused();
 expect(await p.evaluate(()=>navTest.route())).toBe(original);expect(tally.paths).toBe(2);
 expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
});
test('T2 • accepter un autre tracé, le retirer et revenir à la matrice seulement sur T1',async({page:p},info)=>{
 const {h,tally,original}=await setup(p,'onlyOther');await search(p,0);
 await expect(card(p)).toHaveCount(0);await openDifferent(p);
 await p.locator('#acceptVariant').check();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Station B');
 await expect(p.locator('#filteredStopNote')).toContainText('Retirer');
 await capture(p,info,'selectedStop','adopte');await p.locator('#removeStopBtn').click();
 expect(await p.evaluate(()=>navTest.route())).toBe(original);
 await variant(p).click();await expect(p.locator('#acceptVariant')).not.toBeChecked();
 await p.locator('#stationPreviewCancel').click();
 await change(p,0);await expect(p.locator('#stationVariants')).toBeHidden();
 await p.locator('#stationsBtn').click();await expect(card(p)).toHaveCount(1);
 expect(tally.tables).toBe(1);expect(tally.paths).toBe(1);expect(h.errors).toEqual([]);
});
test('T2 • condition stricte de détour et service requis masquent les changements',async({page:p},info)=>{
 const {tally}=await setup(p);await search(p);await search(p,1,true);
 await p.locator('#stationFilters summary').first().click();await p.locator('#variantSummary').click();
 await p.locator('#maxDetourKm').fill('4');await expect(variant(p)).toHaveCount(0);
 await p.locator('#maxDetourKm').fill('');await expect(variant(p)).toHaveCount(1);
 await p.locator('[data-service]').first().check();await expect(variant(p)).toHaveCount(0);
 await p.locator('#resetStationFilters').click();await expect(variant(p)).toHaveCount(1);
 await enlargeText(p);await readingOverflow(p);await capture(p,info,'variantSummary','agrandi');
 expect(tally.paths).toBe(2);
});
test('T2 • accès non confirmé sans détour ni adoption',async({page:p})=>{
 const {tally}=await setup(p,'missing');await search(p,0);
 await expect(p.locator('#fuelStatus')).toContainText('sans accès calculable');
 await expect(variant(p)).toHaveCount(0);await expect(card(p)).toHaveCount(0);
 expect(tally.tables).toBe(0);expect(tally.paths).toBe(1);
});
test('T2 • gain de trois secondes affiché et jamais classé comme détour nul',async({page:p},info)=>{
 await setup(p,'faster');await search(p,0);await openDifferent(p);
 await expect(p.locator('#variantDelta')).toContainText('−3 s');
 await checkAccessibility(p,info,'variante-accord');
 await p.keyboard.press('Escape');await expect(p.locator('#selectedStop')).toBeHidden();
});
test('T2 • annulation de la deuxième vérification, reprise explicite et guidage sur l’arrêt retenu',async({page:p})=>{
 const {tally,h}=await setup(p);await search(p);
 await card(p).locator('[data-select]').click();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Station A');
 const n=h.calls.length;let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;return r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 await p.locator('#continueStationsBtn').click();await expect.poll(()=>h.calls.length).toBe(n+1);
 await p.locator('#cancelStationsBtn').click();h.control.reply=null;release();
 await expect(p.locator('#continueStationsBtn')).toBeEnabled();await expect(variant(p)).toHaveCount(0);
 await expect(p.locator('#selectedStop')).toContainText('Station A');await search(p,1,true);
 await expect(p.locator('#selectedStop')).toContainText('Station A');expect(tally.paths).toBe(2);
 await begin(p);await fix(p,start);await expect(p.locator('#guidanceTripStats')).toBeVisible();
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);
});

test('T2 • accès impossible puis réponse limitée, conserver la file sans requête anticipée',async({page:p})=>{
 const {h,tally}=await setup(p);
 h.control.reply=r=>r.fulfill({status:400,json:{code:'NoSegment'}});
 await search(p,0);
 await expect(p.locator('#fuelStatus')).toContainText('sans accès calculable');
 await expect(p.locator('#stationCoverageBrief')).toContainText('1 candidate examinée sur 2');
 h.control.reply=r=>r.fulfill({status:429,headers:{'Retry-After':'70'},json:{}});
 await search(p,0,true);
 const calls=h.calls.length;
 await expect(p.locator('#stationCoverageBrief')).toContainText('1 candidate examinée sur 2');
 await expect(p.locator('#continueStationsBtn')).toBeDisabled();
 await expect(p.locator('#plannedRouteWait')).toContainText('Limite');
 await p.locator('#continueStationsBtn').dispatchEvent('click');
 await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await expect(p.locator('#continueStationsBtn')).toBeDisabled();
 expect(h.calls.length).toBe(calls);expect(tally.tables).toBe(0);
 await expect(variant(p)).toHaveCount(0);expect(h.errors).toEqual([]);
});
test('T2 • refus du changement et sauvegarde du choix initial jusqu’à acceptation',async({page:p})=>{
 const {h,tally}=await setup(p);await search(p);
 await card(p).locator('[data-select]').click();await p.locator('#stationPreviewConfirm').click();
 await search(p,1,true);await openDifferent(p);
 await p.locator('#stationPreviewCancel').click();await expect(p.locator('#selectedStop')).toContainText('Station A');
 await variant(p).click();await p.locator('#acceptVariant').check();
 await p.locator('#stationPreviewConfirm').click();await expect(p.locator('#selectedStop')).toContainText('Station B');
 await expect(card(p)).toContainText('Station A');await expect(card(p)).not.toContainText('Station B');
 await begin(p);await fix(p,start);await expect(p.locator('#guidanceTripStats')).toBeVisible();
 await expect(p.locator('#guidanceTargetName')).toContainText('Station B');
 expect(await watches(p)).toBe(1);expect(tally.tables).toBe(0);expect(h.errors).toEqual([]);
});
