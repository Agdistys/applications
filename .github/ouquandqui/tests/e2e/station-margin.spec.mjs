import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const select=(page,id='B')=>page.locator('[data-guidance-station='+id+']').click();
const choice=page=>page.locator('#guidanceFuelChoiceBody');
const alert=page=>choice(page).locator('[data-margin]');
const confirm=page=>page.locator('#guidanceFuelRangeConsent');
const apply=page=>page.locator('#guidanceFuelApply');
const search=page=>page.locator('#guidanceFuelSearch').click();
const stamp=(page,t)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
function station(id,lon){
 return {id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[45,lon],e10_prix:1.65,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
async function setup(page,{replace=false,declaration=false,edge=false,via=false}={}){
 const h=await fixture(page);
 const rows=[station('B',edge?5.00127:5.001),station('C',5.002)];
 await page.route('https://data.economie.gouv.fr/**',r=>r.fulfill({json:{total_count:rows.length,results:rows}}));
 const nodes=[start,[via?5.0015:5.003,45],end];
 await page.evaluate(({replace,via,nodes,route})=>{
  if(replace||via)navTest.station(route,nodes[1],'Ancienne station');
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=nodes[0];gpsTest.gets++;
   ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{replace,via,nodes,route:road(nodes)});
 await begin(page);await fix(page,start);
 if(replace||via)await page.locator('#guidancePause').click();
 if(declaration){
  if(await page.locator('#guidanceMore').isHidden())await page.locator('#guidanceMoreButton').click();
  await page.locator('#guidanceRangeOpen').click();
  await page.locator('#guidanceRangeMode').selectOption('liters');
  await page.locator('#guidanceRangeAmount').fill('2');
  await page.locator('#guidanceRangeCons').fill('5');
  await stamp(page,1);await page.locator('#guidanceRangeSave').click();
  await expect(page.locator('#guidanceRangeDialog')).toBeHidden();
  await fix(page,start,{seconds:2});
 }
 await page.locator('#guidanceFuelOpen').click();
 if(via)await page.locator('#fuelAddMode').click();
 await page.locator('#guidanceFuelSettings > summary').click();
 await page.locator('#guidanceFuelFilters > summary').click();
 return h;
}
async function request(page,range,strict=false){
 await page.locator('#guidanceFuelRange').fill(range);
 if(strict)await page.locator('#guidanceFuelOnlyRange').check();
 await search(page);await expect(page.locator('[data-guidance-station=B]')).toBeEnabled();
}
async function shot(page,info,loc,name){
 await loc.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach(name,{body:await page.screenshot(),contentType:'image/png'});
}
// A one-metre change crosses the 100 m threshold without changing the route
// shape, rounded price, ETA or triggering the ordinary route revision.
function adjust(h,distance){
 h.control.reply=r=>{
  const data=reply(r.request().url()),route=data.routes[0];
  if(route.legs.length===2){
   const leg=route.legs[0];
   leg.steps[0].distance+=distance-leg.distance;
   route.distance+=distance-leg.distance;leg.distance=distance;
  }
  return r.fulfill({json:data});
 };
}
test('autonomie • réserve et marge jusque sur la fiche, lecture agrandie',async({page},info)=>{
 const h=await setup(page);await request(page,'30.1');
 const cards=page.locator('#guidanceFuelCards [data-margin]');
 await expect(cards).toHaveText(['Marge avant réserve ≈ 21 m','Réserve entamée d’environ 57 m']);
 await shot(page,info,cards.first(),'marge');
 await select(page,'C');
 await expect(alert(page)).toHaveText('Réserve entamée d’environ 57 m');
 await expect(choice(page)).toContainText('157 m');
 await expect(apply(page)).toBeDisabled();
 await shot(page,info,confirm(page),'reserve');
 await choice(page).locator('summary').click();
 const detail=choice(page).locator('.fuel-range-detail');
 await expect(detail).toContainText('Portée après réserve : 100 m');
 await expect(detail).toContainText('avant le plein : 29,9 km');
 await shot(page,info,detail,'detail');
 await checkAccessibility(page,info,'reserve');await checkOverflow(page);
 await enlargeText(page);await readingOverflow(page);await reachable(confirm(page));
 await confirm(page).check();await expect(apply(page)).toBeEnabled();
 await page.locator('#guidanceFuelBack').click();await select(page,'B');
 await expect(confirm(page)).toBeHidden();await expect(confirm(page)).not.toBeChecked();
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('autonomie • estimation absente puis nulle, pas de plein déduit des litres à acheter',async({page})=>{
 await setup(page);await request(page,'');await select(page);
 await expect(alert(page)).toHaveText('Autonomie inconnue');await expect(confirm(page)).toBeHidden();
 await page.locator('#guidanceFuelBack').click();await request(page,'0');await select(page);
 await expect(alert(page)).toContainText('manque estimé ≈ 79 m');
 await expect(apply(page)).toBeDisabled();await expect(confirm(page)).toBeVisible();
});
test('autonomie • remplacement, filtre strict et nouvelle position hors limite',async({page})=>{
 const h=await setup(page,{replace:true,edge:true});await request(page,'30.1',true);
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);await select(page);
 await expect(alert(page)).toContainText('moins de 1 m');
 adjust(h,100.3);await apply(page).click();
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await expect(alert(page)).toHaveText('Marge à réévaluer');
 await expect(apply(page)).toBeHidden();await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');expect(await watches(page)).toBe(1);
});
test('autonomie • un petit écart change la réserve en déficit, nouvel accord requis',async({page},info)=>{
 const h=await setup(page,{edge:true});await request(page,'0.1');await select(page);
 await expect(alert(page)).toHaveAttribute('data-margin','low');await confirm(page).check();
 adjust(h,100.3);await apply(page).click();
 await expect(page.locator('#fuelRouteRevised')).toContainText('Autonomie à la station révisée');
 await expect(alert(page)).toContainText('Autonomie insuffisante');
 await expect(confirm(page)).not.toBeChecked();await expect(apply(page)).toBeDisabled();
 await shot(page,info,page.locator('#fuelRouteRevised'),'revision');
 await confirm(page).check();await apply(page).click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();expect(await watches(page)).toBe(2);
});
test('autonomie • arrivée à la limite exacte, confirmation distincte même sans dépassement',async({page})=>{
 const h=await setup(page,{edge:true});await request(page,'30.1');await select(page);
 adjust(h,100);await apply(page).click();
 await expect(alert(page)).toHaveText('Limite estimée · aucune marge avant réserve');
 await expect(confirm(page)).toBeHidden();await expect(apply(page)).toBeEnabled();
 expect(await watches(page)).toBe(1);
});
test('autonomie • comparaison périmée, marge et accord précédent retirés',async({page})=>{
 await setup(page);await request(page,'30.1');await select(page,'C');await confirm(page).check();
 await stamp(page,301);await expect(alert(page)).toHaveText('Marge à réévaluer');
 await expect(confirm(page)).toBeHidden();await expect(apply(page)).toBeHidden();
 await page.locator('#fuelReviewRefresh').click();await select(page,'C');
 await expect(confirm(page)).not.toBeChecked();await expect(apply(page)).toBeDisabled();
});
test('autonomie • ne pas créditer un plein futur avant une autre station',async({page})=>{
 await setup(page,{via:true});await request(page,'30.1');await select(page,'C');
 await expect(alert(page)).toContainText('Réserve entamée');
 await choice(page).locator('summary').click();
 await expect(choice(page)).toContainText('sans plein intermédiaire supposé');
 await expect(page.locator('#fuelRouteLegs li')).toHaveCount(3);
});
test('autonomie • déclaration en litres reprise explicitement, suivi à actualiser après ajout',async({page})=>{
 const h=await setup(page,{declaration:true});
 await expect(page.locator('#guidanceFuelRange')).toHaveValue('');
 await expect(page.locator('#guidanceFuelRangeSnapshot')).toContainText('Distance depuis l’interruption inconnue');
 await page.locator('#guidanceFuelRangeReuse').click();await expect(page.locator('#guidanceFuelRange')).toHaveValue('40');
 await search(page);await select(page);await expect(alert(page)).toContainText('9,92 km');
 await apply(page).click();await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceRangeAlert')).toHaveText('Autonomie à réactualiser.');
 await expect(page.locator('#guidanceRangeStatus')).toContainText('Dernière estimation, à réactualiser');
 expect(h.errors).toEqual([]);
});
