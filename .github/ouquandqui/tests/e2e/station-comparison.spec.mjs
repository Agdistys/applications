import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,watches,reply,road} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';

const old=[5.003,45],step=[5.004,45.003],other=[5.001,44.9995],moved=[5.0005,45];
function station(id,p,price){
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[p[1],p[0]],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
async function comparison(page,{multi=false,point=start,outage=false}={}){
 const h=await fixture(page,{ign:multi});
 const records=[{...station('public',old,1.8),...(outage?{e10_rupture_type:'temporaire'}:{})},
  station('B',other,1.7),station('alias',old,.8)];
 await page.route('https://data.economie.gouv.fr/**',r=>r.fulfill({json:{total_count:records.length,results:records}}));
 const nodes=multi?[start,old,step,end]:[start,old,end];
 await page.evaluate(({route,nodes,point,multi})=>{
  if(multi)navTest.multi(route,nodes);
  else navTest.station(route,nodes[1],'Ancienne station');
  window.loc={gets:0,point};
  navigator.geolocation.getCurrentPosition=ok=>{
   const [longitude,latitude]=loc.point;loc.gets++;
   ok({coords:{longitude,latitude,accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{route:road(nodes,multi?'ign':'osrm'),nodes,point,multi});
 await begin(page);await fix(page);await page.locator('#guidancePause').click();
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSettings').evaluate(e=>e.open=true);
 await page.locator('#guidanceFuelType').selectOption('E10');
 await page.locator('#guidanceFuelLiters').fill('40');
 await page.locator('#guidanceFuelSearch').click();
 await page.locator('[data-guidance-station=B]').click();
 h.n=h.calls.length;return h;
}
const toggle=p=>p.locator('#fuelCompareToggle').click();
const status=p=>p.locator('#fuelCompareStatus');
test('station prévue • deux pleins de 40 L, même départ, garder sans réveiller le GPS',async({page},info)=>{
 const h=await comparison(page);
 await toggle(page);
 await expect(status(page)).toHaveText('En changeant · +111 m · +11 s');
 const values=page.locator('#fuelCompareNumbers dd');
 await expect(values).toHaveText([/72,00 €/,/68,00 €/]);
 await expect(page.locator('#fuelCompareCost')).toHaveText('−4,00 € pour 40 L · E10');
 await expect(page.locator('#fuelCompareNote')).toContainText('Péages non chiffrés');
 await expect(page.locator('#fuelRouteWithout')).toBeVisible();
 expect(h.calls).toHaveLength(h.n);expect(await page.evaluate(()=>loc.gets)).toBe(1);
 await page.locator('#guidanceFuelChoice').evaluate(e=>e.scrollIntoView({block:'start'}));
 await page.screenshot({path:info.outputPath('comparison.png'),animations:'disabled'});
 await checkOverflow(page);await checkAccessibility(page,info,'comparaison');
 await page.locator('#fuelCompareKeep').click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 await expect(page.locator('#guidanceStart')).toBeVisible();
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
});
test('station prévue • recalcul IGN au départ déplacé, étapes et exclusions, réutilisation et confirmation',async({page})=>{
 const h=await comparison(page,{multi:true,point:moved});
 await toggle(page);await expect(status(page)).toContainText('En changeant');
 const p=new URL(h.calls.at(-1)).searchParams;
 expect(p.get('start')).toBe('5.0005,45');expect(p.get('end')).toBe(end.join(','));
 expect(p.get('intermediates')).toBe('5.003,45|5.004,45.003');
 expect(p.get('constraints')).toContain('autoroute');
 await expect(page.locator('#fuelCompareCost')).toContainText('non comparable');
 await toggle(page);await toggle(page);await expect(status(page)).toContainText('En changeant');
 expect(h.calls).toHaveLength(h.n+1);
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceTargetName')).toContainText('Station B');
 await expect(page.locator('#guidanceTargetUpcoming li')).toHaveText(['Station · Point public 2','Destination · Point public 3']);
 expect(await watches(page)).toBe(2);expect(h.errors).toEqual([]);
});
test('station prévue • aucun prix de substitution en rupture, route indisponible puis récupérée, nouvelle position',async({page})=>{
 const h=await comparison(page,{point:moved,outage:true});
 h.control.reply=r=>r.fulfill({status:400,json:{code:'NoRoute'}});
 await toggle(page);await expect(status(page)).toContainText('Aucun accès');
 await expect(page.locator('#fuelCompareNumbers')).toBeHidden();
 await expect(page.locator('#fuelCompareCost')).toContainText('non comparable');
 h.control.reply=null;await page.locator('#fuelCompareRetry').click();
 await expect(status(page)).toContainText('En changeant');
 await expect(page.locator('#fuelCompareNumbers')).not.toContainText('€');
 await page.evaluate(point=>loc.point=point,old);
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#fuelReviewStatus')).toContainText('déplacée');
 await expect(page.locator('#fuelCompare')).toBeHidden();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('station prévue • annulation et modification des critères pendant une réponse tardive',async({page})=>{
 const h=await comparison(page,{point:moved});
 for(const cancel of [true,false]){
  let release,waiting;
  const gate=new Promise(r=>release=r),entered=new Promise(r=>waiting=r);
  h.control.reply=async r=>{waiting();await gate;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
  await toggle(page);await entered;
  await expect(status(page)).toContainText('Calcul');
  if(cancel)await toggle(page);else await page.locator('#guidanceFuelLiters').fill('25');
  release();
  await expect(page.locator('#fuelComparePanel')).toBeHidden();
  await expect(status(page)).toBeEmpty();
 }
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
