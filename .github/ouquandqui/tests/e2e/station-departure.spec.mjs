import {test,expect} from '@playwright/test';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const fuel='https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?**';
const hours=JSON.stringify({'@automate-24-24':'',jour:Array.from({length:7},(_,i)=>({
 '@id':String(i+1),'@nom':['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'][i],
 '@ferme':'',horaire:[{'@ouverture':'08.00','@fermeture':'12.00'}]
}))});
const setClock=(page,time)=>page.clock.setFixedTime(new Date('2026-09-17T'+time+'Z'));
async function scenario(page){
 await mockDragonRoute(page);
 const errors=[],settings={access:1200};page.on('pageerror',e=>errors.push(e.message));
 await page.route(fuel,r=>r.fulfill({json:{total_count:1,results:[{
  id:'B',adresse:'Station B',cp:'26000',ville:'Valence',geom:[45.5,4.87],e10_prix:1.75,
  e10_maj:'2026-09-17T08:00:00Z',horaires:hours,horaires_automate_24_24:'Non'
 }]}}));
 await page.route('https://router.project-osrm.org/table/v1/driving/**',r=>r.fulfill({json:{
  code:'Ok',distances:[[0,20000,104000],[20000,0,86000],[104000,86000,0]],
  durations:[[0,1200,3900],[1200,0,3300],[3900,3300,0]]
 }}));
 await setClock(page,'09:30:00');
 await page.goto('/applications/ouquandqui/');
 await page.locator('#goBtn').click();
 await expect(page.locator('#status')).toContainText('Trajet prêt');
 await page.locator('#stationsBtn').click();
 await expect(page.locator('.result-card[data-station=B] .station-opening')).toContainText('11:50');
 await page.locator('#stationFilters').evaluate(e=>e.open=true);
 await page.locator('#stationOpeningFilter').selectOption('compatible');
 await page.route('https://router.project-osrm.org/route/v1/driving/**',r=>{
  const seconds=settings.access;
  return r.fulfill({json:{code:'Ok',routes:[{
   distance:106000,duration:4500,
   legs:seconds===null?undefined:[{distance:20000,duration:seconds},{distance:86000,duration:4500-seconds}],
   geometry:{type:'LineString',coordinates:[[4.8357,45.764],[4.87,45.5],[4.8924,44.9334]]}
  }]}});
 });
 return {settings,errors};
}
async function preview(page){
 await page.locator('[data-select=B]').click();
 await expect(page.locator('#stationPreviewBody')).toBeVisible();
}
test('filtre horaire strict • vérifier le détour final, la fermeture et la durée inconnue',async({page},info)=>{
 const {settings,errors}=await scenario(page);
 for(const [seconds,expected] of [[2100,'12:05'],[1800,'12:00'],[null,'inconnue']]){
  settings.access=seconds;await preview(page);
  await expect(page.locator('#stationPreviewOpening')).toContainText(expected);
  await expect(page.locator('#stationPreviewAccess')).not.toContainText('11:50');
  await expect(page.locator('#stationPreviewOpening')).toHaveAttribute('data-state','blocked');
  await expect(page.locator('#stationPreviewConfirm')).toBeDisabled();
  if(seconds===2100){
   await page.locator('#stationPreviewConfirm').scrollIntoViewIfNeeded();
   await info.attach('fermeture',{body:await page.screenshot(),contentType:'image/png'});
   await checkAccessibility(page,info,'fermeture-station');
  }
  await page.locator('#stationPreviewCancel').click();
  await expect(page.locator('#selectedStop')).toBeHidden();
 }
 settings.access=1200;await preview(page);
 await expect(page.locator('#stationPreviewOpening')).toHaveAttribute('data-state','compatible');
 await page.locator('#stationPreviewConfirm').click();
 await expect(page.locator('#selectedStop')).toContainText('Station B');
 expect(errors).toEqual([]);
});

test('la confirmation vérifie à nouveau l’heure et préserve le trajet si la fenêtre est dépassée',async({page})=>{
 const {errors}=await scenario(page);
 const distance=await page.locator('#tripKm').textContent();
 await preview(page);
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 await setClock(page,'09:45:00');
 // The click may precede the next periodic check.
 await page.locator('#stationPreviewConfirm').evaluate(e=>e.click());
 await expect(page.locator('#stationPreviewConfirm')).toBeDisabled();
 await expect(page.locator('#stationPreviewOpening')).toContainText('12:05');
 await expect(page.locator('#stationPreviewOpening')).toContainText('Départ à actualiser');
 await checkOverflow(page);await enlargeText(page);await readingOverflow(page);
 await page.keyboard.press('Escape');
 await expect(page.locator('#selectedStop')).toBeHidden();
 await expect(page.locator('#tripKm')).toHaveText(distance);
 expect(errors).toEqual([]);
});

test('un départ planifié reste fixe, les informations seules autorisent une durée inconnue',async({page})=>{
 const {settings,errors}=await scenario(page);
 await page.locator('#routeSchedule summary').first().click();
 await page.locator('#stationDeparture').fill('2026-09-18T10:00');
 await setClock(page,'12:30:00');await preview(page);
 await expect(page.locator('#stationPreviewOpening')).toContainText('18/09/2026 10:20');
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 await page.locator('#stationPreviewCancel').click();
 await page.locator('#stationOpeningFilter').selectOption('all');
 settings.access=null;await preview(page);
 await expect(page.locator('#stationPreviewOpening')).toContainText('inconnue');
 await expect(page.locator('#stationPreviewConfirm')).toBeEnabled();
 expect(errors).toEqual([]);
});
