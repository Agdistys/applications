import {test,expect} from '@playwright/test';
import {select,setup,paused} from '../helpers/station-preview.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const ui=(p,id)=>p.locator('#fuelTrace'+id);
const mode=(p,key)=>p.locator('[data-trace="'+key+'"]');
const root=p=>ui(p,'Svg');
const summary=p=>p.locator('#fuelTrace>summary');
async function open(page,options){
 const h=await setup(page,options);
 await page.locator('#fuelDuoStart').click();
 await select(page,'C');
 await expect(summary(page)).toBeVisible();
 await summary(page).press('Enter');
 await expect(root(page).locator('[data-access]')).toHaveText(['A','B']);
 return h;
}
async function intact(page,h){
 expect(await h.reads()).toEqual(h.count);await paused(page,h);
}
async function shot(page,info,name){
 await ui(page,'').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
 await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled'});
}
test('duo tracés • superposer, isoler, zoomer et examiner sans modifier le guidage',async({page},info)=>{
 const h=await open(page,{leaflet:true});
 await expect(ui(page,'Common')).toBeVisible();await expect(root(page).locator('[data-route]')).toHaveCount(2);
 await expect(ui(page,'Inspect')).toBeHidden();
 await expect(ui(page,'Modes')).not.toContainText('Prévue');
 await shot(page,info,'ensemble');await checkOverflow(page);await checkAccessibility(page,info,'duo-traces');
 const a=mode(page,'A');
 await target44(a);await a.press('Enter');await expect(a).toHaveAttribute('aria-pressed','true');
 await expect(root(page).locator('[data-access]')).toHaveText(['A']);
 await ui(page,'Zoom').click();await expect(ui(page,'Zoom')).toHaveText('Vue d’ensemble');
 await ui(page,'Text').locator('summary').click();await expect(ui(page,'Description')).toContainText('Aire B');
 await ui(page,'Access').locator('summary').click();await ui(page,'Phases').locator('[data-phase=after]').click();
 await expect(ui(page,'Cues')).toContainText('Départ routier');
 const zoom=await root(page).innerHTML();
 await ui(page,'Inspect').press('Enter');
 await expect(page.locator('#fuelAddAddress')).toBeFocused();await expect(page.locator('#fuelAddAddress')).toContainText('Aire B');
 await page.locator('#fuelDuoTraceBack').press('Enter');await expect(summary(page)).toBeFocused();
 expect(await root(page).innerHTML()).toEqual(zoom);
 await expect(ui(page,'Cues')).toContainText('Départ routier');
 await mode(page,'B').click();await expect(ui(page,'Description')).toContainText('Aire C');
 await expect(ui(page,'Description')).not.toContainText('Aire B');
 await expect(page.locator('#fuelAddAddress')).toContainText('Aire B');
 await ui(page,'Inspect').click();await expect(page.locator('#fuelAddAddress')).toContainText('Aire C');
 await page.locator('#fuelDuoTraceBack').click();await mode(page,'both').click();
 await expect(ui(page,'Cues').locator('[data-stop]')).toHaveCount(2);
 await page.locator('#fuelDuoEnd').click();
 await expect(root(page)).toBeEmpty();await expect(ui(page,'Cues')).toBeEmpty();
 await expect(page.locator('#fuelDuoTraceBack')).toBeHidden();
 await intact(page,h);
});
test('duo tracés • une pompe avant et une après l’étape, accès cumulés sans créditer de plein',async({page},info)=>{
 const h=await open(page,{via:true});
 await ui(page,'Text').locator('summary').click();
 const rows=ui(page,'Description').locator('p');
 await expect(rows.nth(0)).toContainText(/Aire B.*79 m.*Puis Autre arrêt/);
 await expect(rows.nth(1)).toContainText(/Autre arrêt → Aire C.*236 m.*24 s.*hors pauses/);
 await expect(root(page).locator('[data-site]')).toHaveCount(0);
 await ui(page,'Access').locator('summary').click();
 await expect(ui(page,'Cues').locator('[data-stop=B]')).toContainText('Aire C');
 await expect(ui(page,'Cues')).not.toContainText('Autre arrêt');
 await mode(page,'B').click();await ui(page,'Zoom').click();
 await expect(root(page).locator('[data-access]')).toHaveText(['B']);
 await shot(page,info,'etape');await enlargeText(page);await readingOverflow(page);
 await reachable(ui(page,'Inspect'));await ui(page,'Inspect').press('Enter');
 await expect(page.locator('#fuelAddAddress')).toContainText('Aire C');
 await expect(page.locator('#fuelRouteLegs li').first()).toContainText('Autre arrêt');
 await expect(page.locator('#fuelRouteLegs li').nth(1)).toContainText('Aire C');
 await intact(page,h);
});
test('duo tracés • expiration en plein zoom et retrait des repères comme des instructions',async({page})=>{
 const h=await open(page);
 await mode(page,'B').click();await ui(page,'Zoom').click();
 await ui(page,'Access').locator('summary').click();await expect(ui(page,'Cues')).toContainText('Aire C');
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(ui(page,'')).toBeHidden();await expect(root(page)).toBeEmpty();
 await expect(ui(page,'Cues')).toBeEmpty();await expect(ui(page,'Description')).toBeEmpty();
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();await intact(page,h);
});
test('duo tracés • un changement de mode restitue la légende de remplacement et libère la carte',async({page})=>{
 const h=await open(page,{via:true});
 await mode(page,'A').click();await ui(page,'Zoom').click();
 await page.locator('#fuelReplaceMode').click();
 await expect(ui(page,'')).toBeHidden();await expect(root(page)).toBeEmpty();
 await page.locator('#guidanceFuelSearch').click();await select(page,'C');
 await page.locator('#fuelCompareToggle').click();
 await expect(page.locator('#fuelComparePanel #fuelTrace')).toBeVisible();
 await summary(page).click();
 await expect(mode(page,'A')).toHaveText('A · Prévue');
 await expect(mode(page,'B')).toHaveText('B · Proposée');
 await expect(mode(page,'both')).toHaveAttribute('aria-pressed','true');
 await expect(root(page).locator('[data-access]')).toHaveText(['A','B']);
 await expect(ui(page,'Inspect')).toBeHidden();await paused(page,h);
});
test('duo tracés • isoler A ne suffit pas pour l’ajouter et un choix explicite relance la vérification',async({page})=>{
 const h=await open(page),apply=page.locator('#guidanceFuelApply');
 await mode(page,'A').click();await expect(apply).toContainText('station B');
 await ui(page,'Inspect').click();await expect(apply).toContainText('station A');
 await expect(page.locator('#fuelAddAddress')).toContainText('A · Aire B');
 await intact(page,h);
 await apply.click();await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire B');
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(2);expect(h.errors).toEqual([]);
});
test('duo tracés • les accords ne passent pas d’un tracé à l’autre',async({page})=>{
 const h=await open(page,{configure:async p=>{
  await p.locator('#guidanceFuelSettings > summary').click();await p.locator('#guidanceFuelFilters > summary').click();
  await p.locator('#guidanceFuelRange').fill('0');await p.locator('#guidanceFuelReserve').fill('0');
 }});
 const consent=page.locator('#guidanceFuelRangeConsent'),apply=page.locator('#guidanceFuelApply');
 await consent.check();await mode(page,'A').click();await expect(consent).toBeChecked();
 await ui(page,'Inspect').click();await expect(consent).not.toBeChecked();await expect(apply).toBeDisabled();
 await page.locator('#fuelDuoTraceBack').click();await summary(page).click();
 await expect(page.locator('#fuelDuoTraceBack')).toBeHidden();
 await expect(page.locator('#fuelDuoA')).toBeVisible();
 await page.locator('#guidanceFuelBack').click();await expect(root(page)).toBeEmpty();
 await select(page,'C');await expect(ui(page,'')).not.toHaveAttribute('open','');
 await summary(page).press('Enter');await expect(mode(page,'both')).toHaveAttribute('aria-pressed','true');
 await intact(page,h);
});
