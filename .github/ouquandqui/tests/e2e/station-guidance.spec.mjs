import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,offroute,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
const station=[5.002,45.002], second=[5.003,45.003];
const target=page=>page.locator('#guidanceTarget');
const markers=page=>page.locator('#guidanceDialog .guidance-waypoint');
async function prepare(page,{leaflet=true,multi=false,ign=false}={}){
 const h=await fixture(page,{leaflet,ign});
 const points=multi?[start,station,second,end]:[start,station,end];
 await page.evaluate(({route,points,multi})=>{
  if(multi)navTest.multi(route,points);else navTest.station(route,points[1]);
 },{route:road(points,ign?'ign':'osrm'),points,multi});
 await begin(page);
 await page.locator('#guidanceVoice').check();
 return h;
}
async function stable(page,h){
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
async function stop(page){
 await fix(page,station,{speed:0,seconds:10});
 await expect(page.locator('#guidanceContinue')).toBeHidden();
 await fix(page,station,{speed:0,seconds:13});
 await expect(page.locator('#guidanceContinue')).toBeVisible();
}
test('station puis destination • distances distinctes, voix et départ volontaire',async({page},info)=>{
 const h=await prepare(page);
 await fix(page,start);
 await expect(target(page)).toContainText('Station publique');
 await expect(page.locator('#guidanceTargetDistance')).toContainText('380 m');
 await expect(page.locator('#guidanceKilometers')).toHaveText('0,9 km');
 await expect(markers(page)).toHaveCount(2);
 await expect(page.locator('.guidance-waypoint[data-kind="station"]')).toHaveCount(1);
 await fix(page,[5.002,45.0012],{seconds:8});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Accès à la station');
 await expect(page.locator('#guidanceArrow')).toHaveText('⛽');
 await expect(page.locator('#guidanceArrival')).toContainText('Arrivée finale');
 await expect(page.locator('#guidanceTargetDistance')).toBeEmpty();
 await expect(page.locator('#guidanceDistance')).toContainText('90 m');
 expect((await page.evaluate(()=>gpsTest.spoken.at(-1).text))).toMatch(/station/i);
 await page.screenshot({path:info.outputPath('approche.png')});
 await stop(page);
 await expect(page.locator('#guidanceStatus')).toContainText('Repartir');
 await expect(page.locator('#guidanceTargetDistance')).toBeEmpty();
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await page.screenshot({path:info.outputPath('station.png')});
 await fix(page,end,{seconds:14,watch:0});
 expect(await watches(page)).toBe(1);
 await expect(page.locator('#guidanceContinue')).toBeVisible();
 await page.locator('#guidanceContinue').click();
 await expect(target(page)).toContainText('Destination');
 await expect(page.locator('#guidanceSteps')).not.toContainText('Station à proximité');
 await expect(target(page)).not.toContainText('Station publique');
 await expect(markers(page)).toHaveCount(1);
 await fix(page,end,{seconds:15,timestamp:Date.parse('2026-09-17T10:00:12Z')});
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await fix(page,station,{seconds:16});
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 await expect(page.locator('#guidanceKilometers')).toHaveText('0,6 km');
 await fix(page,end,{speed:0,seconds:28});await fix(page,end,{speed:0,seconds:31});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Arrivée');
 expect(h.calls).toHaveLength(2);expect(await watches(page)).toBe(2);
 await stable(page,h);
});
test('deux stations • passage de relais après la première et recalcul sur le reste',async({page})=>{
 const h=await prepare(page,{multi:true});
 await stop(page);
 await target(page).locator('summary').click();
 await expect(page.locator('#guidanceTargetUpcoming')).toContainText('Point public 2');
 await expect(page.locator('#guidanceTargetUpcoming')).toContainText('Point public 3');
 await page.locator('#guidanceContinue').click();
 await expect(target(page)).not.toHaveAttribute('open','');
 await expect(page.locator('#guidanceTargetName')).toHaveText('Point public 2');
 await fix(page,station,{seconds:14});
 for(const seconds of [18,21,24])await fix(page,[5.02,45.02],{seconds});
 await expect(page.locator('#guidanceSummary')).toContainText('recalculé');
 expect(h.calls.at(-1)).toContain('5.02,45.02;5.003,45.003;5.005,45.005');
 expect(h.calls.at(-1)).not.toContain('5.002,45.002');
 await expect(page.locator('#guidanceTargetName')).toHaveText('Point public 2');
 await expect(markers(page)).toHaveCount(2);
 await stable(page,h);
});
test('écran de secours IGN • repères accessibles et aucune distance sans GPS',async({page},info)=>{
 const h=await prepare(page,{leaflet:false,ign:true});
 await fix(page,start);
 await expect(page.locator('#guidanceFallback')).toBeVisible();
 await expect(markers(page)).toHaveCount(2);
 await expect(page.locator('#guidanceFallback svg')).toHaveAttribute('aria-label',/Station publique/);
 await fix(page,station,{seconds:3,accuracy:75});
 await expect(page.locator('#guidanceTargetDistance')).toBeEmpty();
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await target(page).locator('summary').click();
 await checkOverflow(page);await checkAccessibility(page,info,'station-sans-carte');
 // The inaccurate sample broke continuity. Reacquire the station before
 // starting the separate arrival check at t=10.
 await fix(page,station,{seconds:8});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Position à confirmer');
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(page.locator('#guidanceContinue')).toBeHidden();
 await stop(page);await page.locator('#guidanceContinue').click();
 await expect(markers(page)).toHaveCount(1);
 await expect(page.locator('#guidanceFallback svg')).not.toHaveAttribute('aria-label',/Station publique/);
 await stable(page,h);
});
test('station conservée avant le plein, retirée après une reprise même si le réseau échoue',async({page})=>{
 const h=await prepare(page);
 await fix(page,start);await offroute(page);
 await expect(page.locator('#guidanceSummary')).toContainText('recalculé');
 await expect(target(page)).toContainText('Station publique');
 expect(h.calls.at(-1)).toContain(';5.002,45.002;');
 // Long GPS silence after the recalculation. The first fix must not
 // advance the station clock or issue a premature arrival instruction.
 await fix(page,station,{seconds:85});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Position à confirmer');
 await expect(page.locator('#guidanceContinue')).toBeHidden();
 await fix(page,station,{speed:0,seconds:86});
 await expect(page.locator('#guidanceContinue')).toBeHidden();
 await fix(page,station,{speed:0,seconds:88});
 await page.locator('#guidanceContinue').click();
 await fix(page,station,{seconds:89});
 h.control.reply=r=>r.fulfill({status:503,json:{}});
 for(const seconds of [92,96,99])await fix(page,[5.02,45.02],{seconds});
 await page.locator('#guidanceRecalculate').click();
 await expect(page.locator('#guidanceStatus')).toContainText('Recalcul impossible');
 await expect(target(page)).not.toContainText('Station publique');
 await expect(markers(page)).toHaveCount(1);
 expect(h.calls.at(-1)).not.toContain(';5.002,45.002;');
 await stable(page,h);
});
test('autonomie après le plein • refuser une position ancienne puis accepter le relevé au point atteint',async({page})=>{
 const h=await prepare(page);
 await stop(page);
 await page.evaluate(point=>{
  gpsTest.rangeTime=Date.now()-1000;
  navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude:point[0],latitude:point[1],accuracy:5},timestamp:gpsTest.rangeTime});
 },station);
 await page.locator('#guidanceMoreButton').click();
 await page.locator('#guidanceRangeOpen').click();
 await page.locator('#guidanceRangeAmount').fill('400');
 await page.locator('#guidanceRangeSave').click();
 await expect(page.locator('#guidanceRangeNote')).toContainText('Nouveau relevé');
 expect(await watches(page)).toBe(1);
 await page.evaluate(()=>gpsTest.rangeTime=Date.now());
 await page.locator('#guidanceRangeSave').click();
 await expect(page.locator('#guidanceRangeDialog')).toBeHidden();
 await expect(target(page)).toContainText('Destination');
 await expect(page.locator('#guidanceSteps')).not.toContainText('Station à proximité');
 await expect(markers(page)).toHaveCount(1);
 await fix(page,[5.003,45.002],{seconds:21});
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 expect(await watches(page)).toBe(2);await stable(page,h);
});
test('bandeau dépliable • libellé externe long inerte, adresse entière consultable et effacée à la fermeture',async({page})=>{
 const h=await fixture(page,{leaflet:true});
 const text='Station publique <img src=x onerror=alert(1)> '+('Accès'.repeat(22));
 await page.evaluate(({via,station,text})=>{navTest.station(via,station,text)}, {via:road([start,station,end]),station,text});
 await begin(page);await fix(page,start);
 await expect(page.locator('#guidanceTargetName')).toHaveText(text);
 await target(page).locator('summary').focus();await page.keyboard.press('Enter');
 await expect(page.locator('#guidanceTargetName')).toHaveCSS('white-space','normal');
 await expect(target(page).locator('img')).toHaveCount(0);
 await expect(page.locator('.guidance-waypoint img')).toHaveCount(0);
 await page.evaluate(()=>document.documentElement.style.fontSize='200%');
 expect(await page.locator('#guidanceDialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
 await page.locator('#guidanceClose').click();
 await expect(page.locator('#guidanceTargetName')).toBeEmpty();
 await stable(page,h);
});
test('ajout depuis le guidage • pas de virage fictif au point routier de la station',async({page})=>{
 const h=await fixture(page,{leaflet:true});
 await page.evaluate(()=>{
  navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude:5,latitude:45,accuracy:5},timestamp:Date.now()});
 });
 await page.route('https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?**',r=>r.fulfill({json:{total_count:1,results:[{id:'essai-guidage',adresse:'Station de la place',cp:'38000',ville:'Test',geom:[45,5.003],e10_prix:1.5,e10_maj:'2026-09-17T09:00:00Z',e10_rupture_type:null,horaires_automate_24_24:'Oui'}]}}));
 await begin(page);
 await page.locator('#guidanceVoice').check();
 await fix(page,start);
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelSearch').click();
 await page.locator('[data-guidance-station]').click();
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 const before=await page.evaluate(()=>gpsTest.spoken.length);
 await fix(page,[5.002,45],{seconds:8});
 await expect(target(page)).toContainText('Station de la place');
 await expect(page.locator('#guidanceInstruction')).toHaveText('Accès à la station');
 await expect(page.locator('#guidanceSteps li')).toHaveCount(5);
 await fix(page,[5.003,45],{seconds:12});
 const spoken=await page.evaluate(n=>gpsTest.spoken.slice(n).map(u=>u.text),before);
 expect(spoken).toHaveLength(2);expect(spoken.every(text=>/station/i.test(text))).toBe(true);
 await fix(page,[5.003,45],{seconds:14});
 await expect(page.locator('#guidanceContinue')).toBeHidden();
 await expect(page.locator('#guidanceEndNote')).toContainText('En mouvement');
 await fix(page,[5.003,45],{speed:0,seconds:15});
 await fix(page,[5.003,45],{speed:0,seconds:17});
 await expect(page.locator('#guidanceContinue')).toBeVisible();
 await page.locator('#guidanceContinue').click();
 await fix(page,[5.003,45],{seconds:20});
 await expect(page.locator('#guidanceSteps li')).toHaveCount(3);
 await expect(page.locator('#guidanceInstruction')).toContainText('Tourner à gauche');
 await expect(target(page)).toContainText('Destination');
 await stable(page,h);
});
