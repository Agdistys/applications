import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,watches,reply,road} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';

const old=[5.003,45],step=[5.004,45.003],other=[5.001,44.9995],moved=[5.0005,45];
function station(id,p,price){
 return {id,adresse:'Station '+id,cp:'38000',ville:'Test',geom:[p[1],p[0]],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'};
}
async function comparison(page,{multi=false,point=start,outage=false,closing=false,range=null,strict=false}={}){
 const h=await fixture(page,{ign:multi});
 const records=[{...station('public',old,1.8),...(outage?{e10_rupture_type:'temporaire'}:{})},
  station('B',other,1.7),station('alias',old,.8)];
 if(closing)for(const r of records){
  r.horaires_automate_24_24='Non';
  r.horaires={jour:[{'@id':'3','@ferme':'1'},{'@id':'4',horaire:{'@ouverture':'08.00','@fermeture':'12.01'}}]};
 }
 h.reads=0;
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.reads++;return r.fulfill({json:{total_count:records.length,results:records}});
 });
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
 if(range!==null){
  await page.locator('#guidanceFuelFilters').evaluate(e=>e.open=true);
  await page.locator('#guidanceFuelRange').fill(String(range));
  await page.locator('#guidanceFuelReserve').fill('0.1');
  if(strict){
   await page.locator('#guidanceFuelOnlyRange').check();
   await page.locator('#guidanceFuelOpening').selectOption('compatible');
  }
 }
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
 await expect(page.locator('#fuelComparePumps dd')).toHaveText([/Accès non calculé/,/Automate 24 h/]);
 await expect(page.locator('#fuelCompareCost')).toContainText('non comparable');
 h.control.reply=null;await page.locator('#fuelCompareRetry').click();
 await expect(status(page)).toContainText('En changeant');
 await expect(page.locator('#fuelCompareNumbers')).not.toContainText('€');
 await expect(page.locator('#fuelComparePumps dd').first()).toContainText('Horaires à vérifier');
 await expect(page.locator('#fuelComparePumps dd').first()).not.toContainText('Automate');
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
test('accès aux deux pompes • réserve et horaires distincts, fermeture pendant la pause, filtre strict',async({page},info)=>{
 const h=await comparison(page,{range:.3,closing:true,strict:true}),reads=h.reads;
 const stamp=seconds=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+seconds*1000));
 const pumps=page.locator('#fuelComparePumps dd');
 await toggle(page);
 await expect(pumps.locator('.pump-trip')).toHaveText(['236 m · 24 s','134 m · 13 s']);
 await expect(pumps.nth(0)).toContainText('Réserve entamée d’environ 36 m');
 await expect(pumps.nth(1)).toContainText('Marge avant réserve ≈ 66 m');
 await expect(pumps.locator('.pump-hours')).toHaveCount(2);
 await expect(page.locator('#fuelCompareNumbers dd')).toHaveText([/949 m/,/1,06 km/]);
 const result=page.locator('[data-guidance-station=B]');
 await result.focus();
 await stamp(37);
 await expect(pumps.first()).toContainText('12:01 · Hors horaires déclarés');
 await expect(pumps.last()).toContainText('12:00 · Guichet dans les horaires déclarés');
 await expect(result).toBeFocused();
 await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
 await page.locator('#fuelComparePanel').evaluate(e=>e.scrollIntoView({block:'center'}));
 await page.screenshot({path:info.outputPath('acces.png'),animations:'disabled'});
 await checkAccessibility(page,info,'acces-deux-stations');
 await stamp(47);
 await expect(pumps.last()).toContainText('12:01 · Hors horaires déclarés');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Hors horaires déclarés');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await expect(page.locator('#fuelReviewStatus')).toContainText('ne correspondent plus au filtre');
 await toggle(page);
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Ancienne station');
 expect(h.calls).toHaveLength(h.n);expect(h.reads).toBe(reads);
 expect(await page.evaluate(()=>loc.gets)).toBe(1);expect(await watches(page)).toBe(1);
 expect(h.errors).toEqual([]);
});
test('accès aux deux pompes • demi-tour sur le seul trajet prévu, autonomie nulle et nouvelle recherche',async({page})=>{
 const h=await comparison(page,{point:moved,range:0});
 h.control.reply=r=>{
  const data=reply(r.request().url());
  data.routes[0].legs[0].steps[1].maneuver.modifier='uturn';
  return r.fulfill({json:data});
 };
 await toggle(page);
 const pumps=page.locator('#fuelComparePumps dd');
 await expect(pumps.first()).toContainText('Demi-tour indiqué avant la station');
 await expect(pumps.last()).not.toContainText('Demi-tour');
 await expect(pumps).toHaveText([/Autonomie insuffisante/,/Autonomie insuffisante/]);
 await expect(page.locator('#guidanceFuelApply')).toBeDisabled();
 await expect(page.locator('#guidanceFuelRangeConsent')).not.toBeChecked();
 await page.locator('#guidanceFuelRange').fill('10');
 await expect(page.locator('#fuelComparePanel')).toBeHidden();
 await expect(pumps).toHaveCount(0);
 expect(h.calls).toHaveLength(h.n+1);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
