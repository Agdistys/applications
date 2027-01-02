import {test,expect} from '@playwright/test';
import {reply,watches} from '../helpers/navigation.mjs';
import {select,setup,paused} from '../helpers/station-preview.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const ui=(page,id)=>page.locator('#fuelDuo'+id);
const add=page=>page.locator('#fuelAddAddress');
const back=page=>page.locator('#guidanceFuelBack').click();
async function compare(page){
 await ui(page,'Start').click();
 await expect(ui(page,'First')).toBeFocused();
 await expect(ui(page,'First')).toContainText('Aire B');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await ui(page,'List').click();await expect(page.locator('[data-guidance-station=C]')).toBeFocused();
 await select(page,'C');
 await expect(ui(page,'Panel')).toBeVisible();
 await expect(ui(page,'B')).toHaveAttribute('aria-pressed','true');
}
async function unchanged(page,h){
 expect(await h.reads()).toEqual(h.count);await paused(page,h);
}
test('duo • achat et détour, accès, retour à A sans calcul puis contrôle final',async({page},info)=>{
 const h=await setup(page);
 const drawing=()=>page.locator('#fuelRouteDrawing path').nth(1).getAttribute('d');
 const trace=await drawing();
 await expect(ui(page,'Start')).toBeVisible();await target44(ui(page,'Start'));
 await compare(page);
 await expect(ui(page,'NameA')).toContainText('Aire B');await expect(ui(page,'NameB')).toContainText('Aire C');
 await expect(ui(page,'DataA')).toContainText('66,02 €');await expect(ui(page,'DataB')).toContainText('60,40 €');
 await expect(ui(page,'DataA')).toContainText('Autonomie inconnue');
 await expect(ui(page,'Diff')).toContainText('−5,62 € · −22 s de conduite');
 await expect(ui(page,'Diff')).toContainText('plus près');
 await expect(add(page)).toContainText('Aire C');expect(await drawing()).not.toBe(trace);
 await page.screenshot({path:info.outputPath('duo.png'),animations:'disabled'});
 await checkOverflow(page);await checkAccessibility(page,info,'deux-stations');
 await page.locator('#fuelOrderKey').selectOption('price');
 await ui(page,'A').press('Enter');await expect(add(page)).toContainText('Aire B');
 await expect(ui(page,'A')).toHaveAttribute('aria-pressed','true');expect(await drawing()).toBe(trace);
 await expect(page.locator('#guidanceFuelChoiceTitle')).toBeFocused();
 await unchanged(page,h);
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire B');
 expect(await watches(page)).toBe(2);expect(await page.evaluate(()=>gpsTest.gets)).toBe(2);
 expect(h.errors).toEqual([]);
});
test('duo • liste et carte, sélection temporaire, annulation et retour au repère',async({page})=>{
 const h=await setup(page,{leaflet:true});
 await ui(page,'Start').click();await ui(page,'Return').press('Enter');
 await expect(add(page)).toContainText('Aire B');await expect(ui(page,'Panel')).toBeHidden();
 await ui(page,'Start').click();await ui(page,'Cancel').click();await expect(ui(page,'First')).toBeEmpty();
 await select(page);await ui(page,'Start').click();await expect(ui(page,'Hint')).toContainText('carte');
 const group=page.locator('#guidanceFuelMap .fuel-pin-group:not(.fuel-pin-hidden)');
 const grouped=await group.count();
 if(grouped)await group.first().press('Enter');
 const point=page.locator(grouped?'[data-fuel-point=C]':'[data-fuel-pin=C]');
 await point.press('Enter');await expect(ui(page,'Panel')).toBeVisible();
 await ui(page,'A').click();await ui(page,'B').click();await expect(add(page)).toContainText('Aire C');
 await ui(page,'End').click();await expect(ui(page,'Panel')).toBeHidden();
 await expect(ui(page,'Diff')).toBeEmpty();await expect(add(page)).toContainText('Aire C');
 await back(page);await expect(point).toBeFocused();
 if(grouped)await page.locator('#fuelGroupClose').click();
 await page.locator('#guidanceFuelClose').click();await unchanged(page,h);
});
test('duo • portée insuffisante, accords à renouveler et lecture agrandie',async({page},info)=>{
 const h=await setup(page,{configure:async p=>{
  await p.locator('#guidanceFuelSettings > summary').click();await p.locator('#guidanceFuelFilters > summary').click();
  await p.locator('#guidanceFuelRange').fill('0');await p.locator('#guidanceFuelReserve').fill('0.1');
 }});
 const consent=page.locator('#guidanceFuelRangeConsent'),apply=page.locator('#guidanceFuelApply');
 await consent.check();await compare(page);
 for(const id of ['A','B']){
  await expect(ui(page,'Data'+id)).toContainText('Autonomie insuffisante');
  await expect(consent).not.toBeChecked();await expect(apply).toBeDisabled();
  await consent.check();await expect(apply).toBeEnabled();
  await ui(page,id).click();await expect(consent).not.toBeChecked();await expect(apply).toBeDisabled();
 }
 await enlargeText(page);await readingOverflow(page);
 await reachable(ui(page,'A'));await target44(ui(page,'B'));await reachable(ui(page,'End'));
 await ui(page,'End').press('Enter');await expect(add(page)).toContainText('Aire C');
 await expect(consent).not.toBeChecked();await unchanged(page,h);
});
test('duo • prix du détour inconnu pour un autre tracé, aucun accord transféré',async({page})=>{
 const h=await setup(page,{routeReply:url=>{
  const data=reply(url),rt=data.routes[0],leg=rt.legs.at(-1);
  if(rt.legs.length===2&&rt.legs[0].end==='5.003,45'){
   for(const part of [rt,leg,leg.steps[1]]){part.distance+=20;part.duration-=15}
  }
  return data;
 }});
 await compare(page);
 await expect(ui(page,'DataB')).toContainText('Autre itinéraire');
 await expect(ui(page,'Diff')).toContainText('Coût non comparable');await expect(ui(page,'Diff')).not.toContainText('€');
 const consent=page.locator('#fuelVariantConsent');
 await consent.check();await ui(page,'A').click();await expect(consent).toBeHidden();
 await ui(page,'B').click();await expect(consent).not.toBeChecked();await expect(page.locator('#guidanceFuelApply')).toBeDisabled();
 await unchanged(page,h);
});
test('duo • retrait immédiat à expiration, même après un tri',async({page})=>{
 const h=await setup(page);await compare(page);
 await page.locator('#fuelOrderKey').selectOption('price');
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(ui(page,'Panel')).toBeHidden();await expect(ui(page,'Diff')).toBeEmpty();
 await expect(ui(page,'Start')).toBeHidden();await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await unchanged(page,h);
});
test('duo • changement des critères pendant le choix de B et nouvelle recherche',async({page})=>{
 const h=await setup(page);await ui(page,'Start').click();
 await page.locator('#guidanceFuelSettings > summary').click();await page.locator('#guidanceFuelLiters').fill('25');
 await expect(ui(page,'Pick')).toBeHidden();await expect(ui(page,'First')).toBeEmpty();
 await unchanged(page,h);
 await page.locator('#guidanceFuelSearch').click();await select(page,'C');
 await expect(ui(page,'Panel')).toBeHidden();await expect(ui(page,'Start')).toBeVisible();
 await expect(page.locator('#fuelAddAmount')).toContainText('25 L');
});
test('duo • le remplacement conserve sa comparaison avec la station prévue',async({page})=>{
 const h=await setup(page,{multi:true});
 await expect(ui(page,'Start')).toBeHidden();await expect(ui(page,'Panel')).toBeHidden();
 await expect(page.locator('#fuelCompareToggle')).toBeVisible();await unchanged(page,h);
 await page.locator('#fuelAddMode').click();await page.locator('#guidanceFuelSearch').click();
 await select(page);await ui(page,'Start').click();await expect(ui(page,'Pick')).toBeVisible();
 await page.locator('#fuelReplaceMode').click();await expect(ui(page,'Pick')).toBeHidden();
 await expect(ui(page,'First')).toBeEmpty();await paused(page,h);
});
test('duo • retirer une proposition de la liste annule le duo sans modifier le trajet',async({page})=>{
 const h=await setup(page);await compare(page);
 await page.locator('#fuelFindText').fill('Aire C');
 await expect(page.locator('[data-guidance-station]')).toHaveCount(1);
 await expect(ui(page,'Panel')).toBeHidden();await expect(ui(page,'Start')).toBeHidden();
 await expect(ui(page,'Diff')).toBeEmpty();await expect(add(page)).toContainText('Aire C');
 await page.locator('#fuelFindReset').click();await expect(ui(page,'Start')).toBeVisible();
 await expect(ui(page,'Panel')).toBeHidden();await unchanged(page,h);
});
