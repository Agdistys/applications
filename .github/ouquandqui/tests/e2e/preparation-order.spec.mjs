import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const capture=async(page,info,name)=>{
 await page.locator('#stationResultsTitle').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
 await info.attach('classement-'+name,{body:await page.screenshot(),contentType:'image/png'});
};
const order=page=>page.locator('#stationListMode');
const reverse=page=>page.locator('#stationOrderDirection');
const toggle=page=>page.locator('#stationOrderToggle');
const report=page=>page.locator('#stationResultReadout');
const ids=page=>page.locator('#stationCards article').evaluateAll(cards=>cards.map(c=>Number(c.dataset.station.slice(1))));
const first=async page=>(await ids(page))[0];
const numberList=(start,n,step=1)=>Array.from({length:n},(_,i)=>start+step*i);
function station(i){
 return {id:'S'+i,adresse:'Station S'+i,cp:'38000',ville:'Test',geom:[45,5+i/10000],e10_prix:(200-i)/100,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:i%2?['Toilettes']:[]};
}
async function setup(page,{count=8,archive=false,leaflet=false}={}){
 const h=await fixture(page,{leaflet});
 h.rows=numberList(1,count).map(station).reverse();
 if(archive){
  h.rows[0].e10_maj='2026-08-01T10:00:00Z';
  delete h.rows[1].e10_maj;
 }
 h.lookups=0;h.groups=[];
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.lookups++;return r.fulfill({json:{total_count:h.rows.length,results:h.rows}});
 });
 await page.route('https://router.project-osrm.org/table/v1/driving/**',async r=>{
  const p=new URL(r.request().url()).pathname.split('/').at(-1).split(';').map(x=>Number(x.split(',')[0]));
  const ids=p.slice(1,-1).map(lon=>Math.round((lon-5)*10000));
  h.groups.push(ids);
  const distances=p.map((_,i)=>p.map((_,j)=>i===j?0:i===0?10*ids[j-1]||950:950));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(row=>row.map(d=>d/10))}});
 });
 await page.locator('#stationsBtn').click();
 await expect(page.locator('#testedCount')).toHaveText(String(Math.min(20,count)));
 await page.locator('#jumpStationResult').click();
 await expect(page.locator('#stationResultsTitle')).toBeFocused();
 h.initial=h.calls.length;
 return h;
}
async function unchanged(page,h,groups=1){
 expect(h.groups).toHaveLength(groups);expect(h.lookups).toBe(2);expect(h.calls.length).toBe(h.initial);
 expect(await watches(page)).toBe(0);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
test('accès direct à toutes les stations et retour aux recommandations, sans nouveau calcul',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 const recommended=await ids(page);
 expect(recommended).toEqual([1,2,3,8]);
 await expect(page.locator('[data-station=S1]')).toContainText('À 10 m du départ');
 await expect(page.locator('[data-station=S2]')).toContainText('À 20 m du départ');
 await expect(toggle(page)).toContainText('Toutes (8)');
 await expect(reverse(page)).toBeHidden();
 await capture(page,info,'selection');
 await toggle(page).click();await expect(toggle(page)).toBeFocused();
 expect(await ids(page)).toEqual(numberList(1,8));
 await expect(order(page)).toHaveValue('all');
 await expect(report(page)).toContainText('8 fiches · Distance · ordre croissant');
 await expect(page.locator('#mapStationCount')).toHaveText('8');
 await reverse(page).click();
 expect(await ids(page)).toEqual(numberList(8,8,-1));
 await toggle(page).click();
 expect(await ids(page)).toEqual(recommended);
 await expect(reverse(page)).toBeHidden();
 await unchanged(page,h);
});
test('les quatre critères, le sens et les badges indépendants du tri',async({page},info)=>{
 const h=await setup(page);
 const labels=async()=>page.locator('.result-card').evaluateAll(rows=>Object.fromEntries(rows.map(row=>[row.dataset.station,[row.querySelector('.station-index').textContent,row.querySelector('.result-badges').textContent]])));
 await toggle(page).click();const ref=await labels();
 for(const [key,expected] of [['all',1],['cost',8],['price',8],['detour',1]]){
  await order(page).selectOption(key);
  expect(await first(page)).toBe(expected);
  await expect(reverse(page)).toHaveText('↑ Croissant');
  await reverse(page).click();
  await expect(report(page)).toContainText('ordre décroissant');
  expect(await first(page)).toBe(expected===1?8:1);
  expect(await labels()).toEqual(ref);
  if(key==='price')await capture(page,info,'prix');
 }
 await checkOverflow(page,info,'tri');await unchanged(page,h);
});
test('poursuivre la comparaison, inverser depuis la seconde page et retrouver la fiche',async({page})=>{
 const h=await setup(page,{count:34});
 await order(page).selectOption('price');
 await reverse(page).click();
 await expect(report(page)).toContainText('Comparaison partielle');
 await page.locator('#continueStationsBtn').click();
 await expect(page.locator('#testedCount')).toHaveText('34');
 await expect(reverse(page)).toHaveText('↓ Décroissant');
 await page.locator('[data-station-pagination=top] [data-station-page=next]').click();
 expect(await ids(page)).toEqual(numberList(21,14));
 await page.locator('#stationCards [data-details=S25]').click();
 await page.locator('#stationListReveal').click();
 await expect(page.locator('#stationCards [data-details=S25]')).toBeFocused();
 await reverse(page).click();
 expect(await ids(page)).toEqual(numberList(34,20,-1));
 await expect(page.locator('[data-station-pagination=top]')).toContainText('Page 1 sur 2');
 await unchanged(page,h,2);
});
test('services stricts, filtre vide, réinitialisation et prix hors classement',async({page})=>{
 const h=await setup(page,{archive:true});
 await order(page).selectOption('price');await reverse(page).click();
 await page.locator('#stationFilters summary').click();
 await page.locator('[data-service]').first().check();
 expect(await ids(page)).toEqual([1,3,5]);
 await page.locator('#maxDetourKm').fill('0');
 await expect(page.locator('#stationRankingControls')).toBeHidden();
 await page.locator('#resetStationFilters').click();
 await expect(order(page)).toHaveValue('recommended');
 for(const [key,id] of [['old',8],['unknown',7]]){
  await page.locator('#stationPriceView').selectOption(key);
  await expect(page.locator('#stationRankingControls')).toBeHidden();
  await expect(page.locator('.result-badge')).toHaveCount(0);
  await expect(report(page)).toContainText('hors classement et budget');
  expect(await ids(page)).toEqual([id]);
 }
 await page.locator('#stationPriceView').selectOption('recent');
 await toggle(page).click();expect(await ids(page)).toEqual(numberList(1,6));
 await unchanged(page,h);
});
test('choix de station préservé en inversant le tri, puis départ en guidage',async({page})=>{
 const h=await setup(page);
 await toggle(page).click();await page.locator('[data-select=S5]').click();
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('Station S5');
 h.initial=h.calls.length;
 await order(page).selectOption('cost');await reverse(page).click();
 await expect(page.locator('[data-select=S5]')).toHaveAttribute('aria-pressed','true');
 await toggle(page).click();await expect(page.locator('#selectedStop')).toContainText('Station S5');
 await unchanged(page,h);
 await begin(page);await fix(page,start);
 await expect(page.locator('#guidanceTargetName')).toContainText('Station S5');
 expect(h.errors).toEqual([]);
});
test('clavier et grands caractères, accès au sens du tri',async({page},info)=>{
 const h=await setup(page);
 await toggle(page).focus();await page.keyboard.press('Enter');
 await expect(toggle(page)).toBeFocused();
 await page.keyboard.press('Shift+Tab');await expect(reverse(page)).toBeFocused();
 await page.keyboard.press('Space');await expect(reverse(page)).toBeFocused();
 await expect(reverse(page)).toHaveAccessibleName(/Décroissant/);
 await checkAccessibility(page,info,'tri-stations');
 await enlargeText(page);
 for(const control of [order(page),reverse(page),toggle(page)]){await target44(control);await reachable(control)}
 await capture(page,info,'agrandi');
 await readingOverflow(page);
 await unchanged(page,h);
});
