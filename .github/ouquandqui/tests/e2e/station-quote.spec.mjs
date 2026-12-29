import {test,expect} from '@playwright/test';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const confirm=p=>p.locator('#stationPreviewConfirm');
const cancel=p=>p.locator('#stationPreviewCancel');
const reason=p=>p.locator('#stationQuoteBlock');
const box=p=>p.locator('#stationQuote');
const card=p=>p.locator('.result-card[data-station=B]');
async function prepare(p,{near,range,old=false,around=false}={}){
 await mockDragonRoute(p);
 const h={access:26000,distance:110000,seconds:4380,legs:true,priceCalls:0,table:0,via:0,errors:[]};
 p.on('pageerror',e=>h.errors.push(e.message));
 await p.route('https://data.economie.gouv.fr/**',r=>{
  h.priceCalls++;
  return r.fulfill({json:{total_count:1,results:[{id:'B',adresse:'Station B',cp:'26000',ville:'Valence',geom:[45.5,4.87],
   e10_prix:1.75,e10_maj:old?'2026-08-01T10:00:00Z':'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'}]}});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  h.table++;
  return r.fulfill({json:{code:'Ok',distances:[[0,20000,104000],[20000,0,86000],[104000,86000,0]],
   durations:[[0,1200,3900],[1200,0,3000],[3900,3000,0]]}});
 });
 await p.goto('/applications/ouquandqui/');
 await p.locator('#goBtn').click();await expect(p.locator('#status')).toContainText('Trajet prêt');
 if(near||around)await p.evaluate(({near,around})=>{
  document.querySelector('input[name=stopMode][value='+(around?'around':'near')+']').click();
  for(const [id,value] of (around?[['stopKmInput',25],['stopTolerance',5]]:[['nearKm',near]])){
   const field=document.getElementById(id);field.value=value;field.dispatchEvent(new Event('input',{bubbles:true}));
  }
 },{near,around});
 await p.locator('#stationsBtn').click();
 await expect(p.locator('#testedCount')).toHaveText('1');
 if(old)await p.locator('#stationPriceView').evaluate(el=>{el.value='old';el.dispatchEvent(new Event('input',{bubbles:true}))});
 if(range)await p.evaluate(()=>{
  for(const [id,v] of [['rangeMode','km'],['rangeValue','25'],['reserveKm','0']]){
   const el=document.getElementById(id);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));
  }
  document.getElementById('rangeOnly').click();
 });
 await p.locator('#stationFilters').evaluate(e=>e.open=true);
 await expect(card(p)).toBeVisible();
 h.initial=h.priceCalls;
 await p.route('https://router.project-osrm.org/route/v1/driving/**',r=>{
  h.via++;const {access,distance,seconds}=h;
  return r.fulfill({json:{code:'Ok',routes:[{distance,duration:seconds,
   legs:h.legs?[{distance:access,duration:1500},{distance:distance-access,duration:seconds-1500}]:undefined,
   geometry:{type:'LineString',coordinates:[[4.8357,45.764],[4.87,45.5],[4.8924,44.9334]]}}]}});
 });
 return h;
}
async function preview(p){
 await p.locator('[data-select=B]').click();await expect(p.locator('#stationPreviewBody')).toBeVisible();
}
async function capture(p,info,name){
 await box(p).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach('devis-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
function calls(h,count){expect([h.table,h.priceCalls,h.via,h.errors]).toEqual([1,h.initial,count,[]])}
test('trajet complet • plafond de distance franchi après estimation, annulation intacte',async({page:p},info)=>{
 const h=await prepare(p);
 await p.locator('#maxDetourKm').fill('3');
 await preview(p);
 await expect(confirm(p)).toBeDisabled();
 await expect(reason(p)).toContainText('3 km');
 await expect(box(p)).toContainText('6,0 km');
 await capture(p,info,'limite');
 await checkOverflow(p);await checkAccessibility(p,info,'limite-detour');
 await cancel(p).click();await expect(p.locator('#selectedStop')).toBeHidden();
 await expect(p.locator('#tripKm')).toContainText('104');await expect(card(p)).toContainText('70,22');
 calls(h,1);
});

test('nouveau prix du détour, confirmation à la limite exacte et classement révisé',async({page:p},info)=>{
 const h=await prepare(p);
 await p.locator('#maxDetourKm').fill('6');await p.locator('#maxDetourMin').fill('8');
 await preview(p);
 await expect(box(p)).toContainText('Détour révisé');await expect(box(p)).toContainText('26,0 km');
 await expect(box(p)).toContainText('70,65');await expect(confirm(p)).toBeEnabled();
 await p.locator('#stationQuoteMore summary').click();
 await expect(p.locator('#stationQuoteDetails')).toContainText('70,22');
 await expect(p.locator('#stationQuoteDetails')).toContainText('0,65');
 await capture(p,info,'calcul');
 await confirm(p).click();
 await expect(p.locator('#selectedStop')).toContainText('110,0');
 await expect(card(p)).toContainText('70,65');await expect(card(p)).toContainText('26,0 km');
 await expect(card(p)).toContainText('+8 min');
 await p.locator('#removeStopBtn').click();
 await expect(p.locator('#tripKm')).toContainText('104');
 await p.locator('#maxDetourMin').fill('7.9');await expect(card(p)).toHaveCount(0);
 calls(h,1);
});
test('remplacement • la limite reste calculée depuis le trajet sans arrêt',async({page:p})=>{
 const h=await prepare(p);
 await preview(p);await confirm(p).click();
 h.seconds=4440;h.distance=111000;
 await p.locator('#maxDetourMin').fill('8.5');
 await preview(p);
 await expect(confirm(p)).toBeDisabled();await expect(reason(p)).toContainText('8,5 min');
 await expect(box(p)).toContainText('+9 min');
 await expect(p.locator('#stationPreviewDifference')).toContainText('+1,0 min');
 await p.keyboard.press('Escape');
 await expect(p.locator('#selectedStop')).toContainText('110,0');await expect(card(p)).toContainText('70,65');
 calls(h,2);
});
test('portée stricte • l’accord hors portée ne contourne pas le filtre',async({page:p})=>{
 const h=await prepare(p,{range:true});
 await expect(p.locator('#rangeOnly')).toBeChecked();
 await preview(p);await expect(reason(p)).toContainText('Portée');
 await p.locator('#stationPreviewAcceptRange').check();
 await expect(confirm(p)).toBeDisabled();
 await cancel(p).click();
 await p.locator('#rangeOnly').evaluate(el=>el.click());
 await preview(p);await expect(confirm(p)).toBeDisabled();
 await p.locator('#stationPreviewAcceptRange').check();
 await expect(confirm(p)).toBeEnabled();await cancel(p).click();calls(h,2);
});
test('plage précise • borne basse après nouveau calcul, borne incluse',async({page:p})=>{
 const h=await prepare(p,{around:true});
 h.access=19999;
 await preview(p);await expect(confirm(p)).toBeDisabled();await expect(reason(p)).toContainText('20 à 30 km');
 await cancel(p).click();h.access=20000;
 await preview(p);await expect(confirm(p)).toBeEnabled();await cancel(p).click();calls(h,2);
});
test('accès absent • pas de preuve par la matrice, même lorsque le total est connu',async({page:p},info)=>{
 const h=await prepare(p,{near:30});
 h.legs=false;await preview(p);
 await expect(confirm(p)).toBeDisabled();await expect(reason(p)).toContainText('Accès non confirmé');
 await expect(box(p)).toContainText('Distance d’accès à vérifier');
 await enlargeText(p);await readingOverflow(p);await reachable(cancel(p));
 await capture(p,info,'agrandi');
 await cancel(p).click();h.legs=true;h.access=31000;
 await preview(p);await expect(confirm(p)).toBeDisabled();await expect(reason(p)).toContainText('30 km');
 await cancel(p).click();calls(h,2);
});
test('gain de temps • accord spécifique hors classement, retrait et réexamen',async({page:p},info)=>{
 const h=await prepare(p);
 h.seconds=3840;await preview(p);
 await expect(confirm(p)).toBeDisabled();
 await expect(p.locator('#variantDelta')).toContainText('−1 min');
 await expect(box(p)).not.toContainText('70,65');await expect(box(p)).toContainText('Hors classement');
 await capture(p,info,'gain');
 await p.locator('#acceptVariant').check();await confirm(p).click();
 await expect(p.locator('#selectedStop')).toContainText('110,0');
 await expect(card(p)).toHaveCount(0);await expect(p.locator('#testedCount')).toHaveText('0');
 await p.locator('#removeStopBtn').click();
 await expect(p.locator('#tripKm')).toContainText('104');
 await p.locator('#variantSummary').click();await p.locator('[data-variant-stop=B]').click();
 await expect(p.locator('#acceptVariant')).not.toBeChecked();await expect(confirm(p)).toBeDisabled();
 await cancel(p).click();calls(h,1);
});
test('prix ancien • pas de sous-total et nouvelle vérification au clic',async({page:p})=>{
 const h=await prepare(p,{old:true});
 await preview(p);
 await expect(box(p)).not.toContainText('€');await expect(confirm(p)).toBeDisabled();
 await p.locator('#stationPreviewAcceptPrice').check();await expect(confirm(p)).toBeEnabled();
 await p.evaluate(()=>{document.querySelector('#maxDetourKm').value='2';document.querySelector('#stationPreviewConfirm').click()});
 await expect(confirm(p)).toBeDisabled();await expect(reason(p)).toContainText('2 km');
 await cancel(p).click();await expect(p.locator('#selectedStop')).toBeHidden();calls(h,1);
});
