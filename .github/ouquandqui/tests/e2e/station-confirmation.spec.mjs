import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches,reply} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {target44} from '../helpers/reading-layout.mjs';

const time=(page,seconds)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+seconds*1000));
const apply=page=>page.locator('#guidanceFuelApply').click();
const status=page=>page.locator('#fuelReviewStatus');
const reads=page=>page.evaluate(()=>gpsTest.gets);
async function comparison(page,ign=false,priceAt='2026-09-17T09:00:00Z',schedule=null){
 const h=await fixture(page,{ign});
 h.fuelCalls=0;
 const row={id:'A',adresse:'Station publique A',cp:'38000',ville:'Test',geom:[45,5.003],e10_prix:1.55,e10_maj:priceAt,e10_rupture_type:null};
 if(schedule){
  row.horaires_automate_24_24='Non';
  row.horaires={jour:[{'@id':'3','@ferme':'1'},{'@id':'4',horaire:{'@ouverture':'08.00','@fermeture':'12.01'}}]};
 }
 await page.route('https://data.economie.gouv.fr/**',r=>{
  h.fuelCalls++;
  return r.fulfill({json:{total_count:1,results:[row]}});
 });
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=(ok,fail)=>{
   gpsTest.gets++;
   if(gpsTest.refused)return fail({code:1});
   ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()});
  };
 },start);
 await begin(page);await fix(page,start);
 await page.locator('#guidanceFuelOpen').click();
 if(schedule==='strict'){
  await page.locator('#guidanceFuelFilters > summary').click();
  await page.locator('#guidanceFuelOpening').selectOption('compatible');
 }
 await page.locator('#guidanceFuelSearch').click();
 await page.locator('[data-guidance-station]').first().click();
 await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
 h.count=h.calls.length;h.initial=h.fuelCalls;
 return h;
}
async function paused(page,h){
 await expect(page.locator('#guidanceFuelDialog')).toBeVisible();
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);expect(h.initial).toBe(h.fuelCalls);
}
async function resume(page,h){
 await apply(page);
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceSummary')).toContainText('Station publique A');
 await expect(page.locator('#guidanceSourceChange')).toHaveText('Station ajoutée');
 expect(await reads(page)).toBe(3);expect(await watches(page)).toBe(2);
 expect(h.errors).toEqual([]);expect(h.initial).toBe(h.fuelCalls);
}
for(const [stage,ign] of [[1,true],[2,false]]){
 test('position périmée après calcul '+(ign?'IGN du trajet direct':'OSRM avec arrêt')+' puis nouvelle confirmation',async({page},info)=>{
  const h=await comparison(page,ign);
  h.control.reply=async r=>{
   if(h.calls.length===h.count+stage)await time(page,20);
   await r.fulfill({json:reply(r.request().url())});
  };
  await apply(page);
  await expect(status(page)).toContainText('15 secondes');
  await expect(status(page)).toBeFocused();
  await expect(status(page)).toBeInViewport();
  await expect(page.locator('#guidanceFuelApply')).toContainText('Revérifier');
  await target44(page.locator('#guidanceFuelApply'));
  await paused(page,h);
  expect(h.calls).toHaveLength(h.count+stage);expect(await reads(page)).toBe(2);
  if(!ign){
   await checkOverflow(page);await checkAccessibility(page,info,'station-reprise');
   await page.screenshot({path:info.outputPath('paused.png')});
  }
  h.control.reply=null;await resume(page,h);
 });
}
test('comparaison dépassée en cours de calcul, actualisation sur demande uniquement',async({page})=>{
 const h=await comparison(page);
 await time(page,299);
 h.control.reply=async r=>{await time(page,301);await r.fulfill({json:reply(r.request().url())})};
 await apply(page);
 await expect(status(page)).toContainText('expiré');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await paused(page,h);
 expect(h.calls).toHaveLength(h.count+1);
 h.control.reply=null;
 await page.locator('#fuelReviewRefresh').click();
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 expect(h.fuelCalls).toBeGreaterThan(h.initial);expect(await reads(page)).toBe(3);expect(await watches(page)).toBe(1);
});
test('refus GPS sans calcul ni départ et nouvelle tentative explicite',async({page})=>{
 const h=await comparison(page);
 await page.evaluate(()=>gpsTest.refused=true);await apply(page);
 await expect(status(page)).toContainText('GPS refusé');
 await paused(page,h);expect(h.calls).toHaveLength(h.count);
 await page.evaluate(()=>gpsTest.refused=false);
 await resume(page,h);
});
test('interruption pendant le détour, réponse tardive ignorée',async({page})=>{
 const h=await comparison(page);
 let release;
 const held=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{
  if(h.calls.length===h.count+2)await held;
  await r.fulfill({json:reply(r.request().url())}).catch(()=>{});
 };
 await apply(page);
 await expect.poll(()=>h.calls.length).toBe(h.count+2);
 await page.locator('#fuelReviewCancel').click();
 await expect(status(page)).toContainText('interrompue');
 release();await paused(page,h);
 h.control.reply=null;await resume(page,h);
});
test('durée modifiée, nouvelle lecture et confirmation avant tout départ',async({page})=>{
 const h=await comparison(page);
 h.control.reply=async r=>{
  const data=reply(r.request().url()),via=data.routes[0];
  if(via.legs.length===2){
   via.duration+=120;via.legs[0].duration+=120;via.legs[0].steps[0].duration+=120;
  }
  await r.fulfill({json:data});
 };
 await apply(page);
 await expect(status(page)).toContainText('estimation a changé');
 await expect(page.locator('#guidanceFuelApply')).toContainText('Confirmer le nouvel arrêt');
 await paused(page,h);await resume(page,h);
});

test('prix de plus de sept jours pendant le calcul, la position récente ne suffit pas',async({page})=>{
 const h=await comparison(page,false,'2026-09-10T10:00:01Z');
 h.control.reply=async r=>{await time(page,2);await r.fulfill({json:reply(r.request().url())})};
 await apply(page);
 await expect(status(page)).toContainText('critères');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await paused(page,h);expect(h.calls).toHaveLength(h.count+1);
});
test('temps d’accès modifié sans changement du détour, confirmation obligatoire',async({page},info)=>{
 const h=await comparison(page);
 h.control.reply=async r=>{
  const data=reply(r.request().url()),path=data.routes[0];
  path.duration+=120;path.legs[0].duration+=120;path.legs[0].steps[0].duration+=120;
  await r.fulfill({json:data});
 };
 await apply(page);
 await expect(status(page)).toContainText('Accès à la station de 1 à 3 min');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('+0,0 min');
 await paused(page,h);await checkOverflow(page);
 await checkAccessibility(page,info,'station-acces');
 await resume(page,h);
});
for(const filter of ['strict','all']){
 test('guichet fermé à l’arrivée après une minute de pause • '+filter,async({page})=>{
  const h=await comparison(page,true,undefined,filter);
  const review=page.locator('#guidanceFuelChoiceBody');
  await expect(review).toContainText('Dans les horaires habituels');
  await review.locator('summary').click();
  await expect(review).toContainText('Arrivée vers 12:00 le 17/09 (Paris)');
  await time(page,60);
  await expect(page.locator('#fuelAddWhen')).toContainText('12:01');
  await expect(page.locator('#fuelAddAlerts')).toContainText('Hors horaires déclarés');
  expect(await reads(page)).toBe(1);expect(h.calls).toHaveLength(h.count);
  await apply(page);
  if(filter==='strict'){
   await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
   await expect(page.locator('#guidanceFuelApply')).toBeHidden();
   await paused(page,h);
  }else{
   await expect(status(page)).toContainText('hors horaires déclarés');
   await expect(review).toContainText('Arrivée vers 12:01 le 17/09 (Paris)');
   await paused(page,h);await resume(page,h);
  }
 });
}
test('fermeture franchie pendant le calcul avec une position de moins de quinze secondes',async({page})=>{
 const h=await comparison(page,false,undefined,'strict');
 await time(page,32);
 h.control.reply=async r=>{
  if(h.calls.length===h.count+2)await time(page,42);
  await r.fulfill({json:reply(r.request().url())});
 };
 await apply(page);
 await expect(status(page)).toContainText('horaires à l’arrivée ont changé');
 await expect(page.locator('#guidanceFuelApply')).toContainText('Revérifier');
 await paused(page,h);
 h.control.reply=null;await apply(page);
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await paused(page,h);
});

test('reprise GPS • conserver le filtre propre à la station ajoutée et ne pas annoncer une direction bloquée',async({page})=>{
 const h=await comparison(page,false,undefined,'strict');
 await apply(page);
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceSummary')).toContainText('Station publique A');
 expect(await reads(page)).toBe(2);expect(await watches(page)).toBe(2);
 await page.locator('#guidanceVoice').evaluate(el=>{el.checked=true;el.dispatchEvent(new Event('change'))});
 await fix(page,start,{seconds:2});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','compatible');
 const spoken=await page.evaluate(()=>gpsTest.spoken.length);
 await page.locator('#guidancePause').click();await time(page,60);
 await page.locator('#guidanceStart').click();
 await fix(page,start,{seconds:61});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 await expect(page.locator('#guidanceStart')).toHaveText('Revérifier');
 expect(await page.evaluate(()=>gpsTest.spoken.length)).toBe(spoken);
 page.once('dialog',d=>d.dismiss());
 await page.locator('#guidanceStationReview').click();
 await expect(page.locator('#guidanceSummary')).toContainText('Station publique A');
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 expect(h.initial).toBe(h.fuelCalls);expect(h.errors).toEqual([]);
});

test('retrait GPS • station temporaire hors filtre, confirmation avant reprise et annonces actualisées',async({page},info)=>{
 const h=await comparison(page,false,undefined,'strict');
 await apply(page);await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await page.locator('#guidanceVoice').check();
 await fix(page,start,{seconds:2});
 await page.locator('#guidancePause').click();await time(page,60);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:61});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 const before=await page.evaluate(()=>gpsTest.spoken);
 expect(before.length).toBeGreaterThan(0);
 await expect(page.locator('#guidanceSkip')).toBeVisible();
 const n=h.calls.length;
 await page.locator('#guidanceSkip').click();
 await expect(page.locator('#skipName')).toContainText('Station publique A');
 expect(h.calls.length).toBe(n);expect(await reads(page)).toBe(2);
 await page.locator('#skipCalculate').click();
 await expect(page.locator('#skipConfirm')).toBeVisible();
 await expect(page.locator('#skipStatus')).toContainText('min de conduite');
 await expect(page.locator('#skipRemaining li')).toHaveCount(1);
 expect(await watches(page)).toBe(3);expect(await reads(page)).toBe(3);
 expect(h.calls.length).toBe(n+1);expect(h.calls.at(-1)).not.toContain('5.003,45');
 await info.attach('retrait-proposition',{body:await page.screenshot(),contentType:'image/png'});
 await checkAccessibility(page,info,'proposition-sans-station');await checkOverflow(page,info,'proposition-sans-station');
 await page.locator('#skipConfirm').click();
 await expect(page.locator('#skipDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
 await expect(page.locator('#guidanceSummary')).toContainText('autonomie à revoir');
 await expect(page.locator('#guidanceStationOpening')).toBeHidden();
 expect(await watches(page)).toBe(4);expect(await reads(page)).toBe(4);
 expect(h.calls.length).toBe(n+1);
 await fix(page,start,{watch:2,seconds:62});
 await fix(page,start,{timestamp:Date.parse('2026-09-17T10:01:00Z')});
 expect(await page.evaluate(()=>gpsTest.spoken)).toEqual(before);
 await fix(page,start,{seconds:64});
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 const after=await page.evaluate(()=>gpsTest.spoken);
 expect(after.length).toBeGreaterThan(before.length);
 expect(after.at(-1).text).not.toContain('Station');
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);expect(h.initial).toBe(h.fuelCalls);
});
