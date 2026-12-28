import {test,expect} from '@playwright/test';
import {setup,intact,search,row,card,ids} from '../helpers/compared-stations.mjs';
import {reply,meters} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const consent=p=>p.locator('#fuelApproachConsent');
const note=p=>p.locator('#fuelApproachWarning');
const apply=p=>p.locator('#guidanceFuelApply');
const coverage=p=>p.locator('#guidanceFuelCoverage');
const dialog=p=>p.locator('#guidanceFuelDialog');
const back=p=>p.locator('#guidanceFuelBack').click();
const close=p=>p.locator('#guidanceFuelClose').click();
const cheap=()=>row('A',5.001,1.20);
const other=()=>row('B',5.002,1.65);
const infoText=p=>p.locator('#fuelReviewStatus');
async function shot(page,info,el,name){
 await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach(name,{body:await page.screenshot(),contentType:'image/png'});
}
// Replace only the first step, preserving via points, actual distances and leg totals.
function bend(route,points){
 const leg=route.legs[0],step=leg.steps[0],line=step.geometry.coordinates;
 line.splice(1,0,...points);route.geometry.coordinates.splice(1,0,...points);
 const delta=line.slice(1).reduce((sum,p,i)=>sum+meters(line[i],p),0)-step.distance;
 for(const part of [route,leg,step]){part.distance+=delta;part.duration+=delta/10}
}
const intercept=(state,which='5.001,45')=>async page=>{
 await page.route('https://router.project-osrm.org/route/v1/driving/**',r=>{
  const data=reply(r.request().url()),route=data.routes[0],leg=route.legs[0];
  if(route.legs.length===1&&state.loop){
   bend(route,[[5.004,45],[5.004,45.0001],[5.0008,45.0001]]);
  }else if(route.legs.length===2&&leg.end===which){
   if(state.kind==='turn')leg.steps[1].maneuver.modifier='uturn';
   if(state.kind==='river')bend(route,[[5.005,45]]);
   if(state.kind==='junction')bend(route,[[4.998,45],[4.998,45.001],[5.001,45.001]]);
   if(state.kind==='missing')leg.steps=[];
  }else return r.fallback();
  return r.fulfill({json:data});
 });
};
test('accès • demi-tour indiqué sans récompense de prix, fiche et refus',async({page},info)=>{
 const h=await setup(page,{rows:[cheap(),other()],configure:intercept({kind:'turn'})});
 expect(await ids(page)).toEqual(['B','A']);
 const a=page.locator('#guidanceFuelCards article').filter({has:card(page,'A')});
 await expect(a).toContainText('Demi-tour indiqué');
 await expect(a.locator('.badge')).toHaveCount(0);
 await expect(page.locator('#fuelOrderShortcuts')).toContainText('Station 2');
 await expect(page.locator('#fuelOrderShortcuts')).not.toContainText('Station 1');
 await shot(page,info,a,'retour-route');
 await card(page,'A').click();await expect(consent(page)).not.toBeChecked();
 await expect(apply(page)).toBeDisabled();await expect(note(page)).toContainText('Demi-tour');
 await shot(page,info,note(page),'retour-choix');await checkOverflow(page);await checkAccessibility(page,info,'retour-choix');
 await back(page);await expect(note(page)).toBeHidden();await close(page);
 await expect(page.locator('#guidanceStart')).toBeVisible();await intact(h);
});
test('accès • un pont plus loin impose de revenir, accord puis contrôle GPS',async({page})=>{
 const h=await setup(page,{rows:[cheap()],configure:intercept({kind:'river'})});
 await card(page,'A').click();
 await expect(note(page)).toContainText('Retour en arrière');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('708 m');
 await expect(apply(page)).toBeDisabled();await consent(page).check();await intact(h);
 await apply(page).click();await expect(dialog(page)).toBeHidden();
 const now=await h.snapshot();expect(now.gets).toBe(h.initial.gets+1);expect(now.watch).toBe(h.initial.watch+1);
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire A');expect(h.errors).toEqual([]);
});
test('accès • échangeur en sens opposé, accord distinct de la portée',async({page})=>{
 const h=await setup(page,{rows:[cheap()],configure:async p=>{
  await intercept({kind:'junction'})(p);
  await p.locator('#guidanceFuelFilters summary').click();await p.locator('#guidanceFuelRange').fill('30');
 }});
 await card(page,'A').click();await expect(note(page)).toContainText('sens opposé');
 const range=page.locator('#guidanceFuelRangeConsent');
 await range.check();await expect(apply(page)).toBeDisabled();await consent(page).check();await expect(apply(page)).toBeEnabled();
 await range.uncheck();await expect(apply(page)).toBeDisabled();
 await back(page);await card(page,'A').click();
 await expect(consent(page)).not.toBeChecked();await expect(range).not.toBeChecked();await intact(h);
});
test('accès • une boucle sur la même étape et une position en arrière sont expliquées',async({page},info)=>{
 const state={loop:true};
 const h=await setup(page,{rows:[cheap(),row('C',4.999,1.33)],configure:intercept(state)});
 expect(await ids(page)).toEqual([]);
 await expect(coverage(page)).toContainText('Passage ambigu');
 await expect(coverage(page)).toContainText('Position en arrière');
 await expect(page.locator('#fuelEmptyNote')).toContainText('Passage ambigu');
 await shot(page,info,page.locator('#fuelEmpty'),'retour-ambigu');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();await intact(h);
});
test('accès • sens révisé à la confirmation avec les mêmes distances',async({page})=>{
 const state={kind:'usual'},h=await setup(page,{rows:[cheap()],configure:intercept(state)});
 await card(page,'A').click();await expect(note(page)).toBeHidden();state.kind='turn';
 await apply(page).click();await expect(infoText(page)).toContainText('Sens d’accès révisé');
 await expect(consent(page)).not.toBeChecked();await expect(apply(page)).toBeDisabled();
 await expect(page.locator('#fuelCoverageTitle')).toBeHidden();
 expect((await h.snapshot()).watch).toBe(h.initial.watch);
 await consent(page).check();await apply(page).click();await expect(dialog(page)).toBeHidden();
 expect((await h.snapshot()).gets).toBe(h.initial.gets+2);expect(h.errors).toEqual([]);
});
test('accès • un nouvel aller-retour annule le premier accord',async({page})=>{
 const state={kind:'turn'},h=await setup(page,{rows:[cheap()],configure:intercept(state)});
 await card(page,'A').click();await consent(page).check();state.kind='river';await apply(page).click();
 await expect(infoText(page)).toContainText('Sens d’accès révisé');
 await expect(note(page)).toContainText('Retour en arrière');
 await expect(consent(page)).not.toBeChecked();await expect(apply(page)).toBeDisabled();
 await close(page);const now=await h.snapshot();expect(now.route).toBe(h.initial.route);
 expect(now.watch).toBe(h.initial.watch);expect(h.errors).toEqual([]);
});
test('accès • nouvelle ambiguïté au recalcul, aucune adoption',async({page})=>{
 const state={},h=await setup(page,{rows:[cheap()],configure:intercept(state)});
 await card(page,'A').click();state.loop=true;await apply(page).click();
 await expect(infoText(page)).toContainText('Passage ambigu');
 await expect(apply(page)).toBeHidden();await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 expect((await h.snapshot()).watch).toBe(h.initial.watch);expect(h.errors).toEqual([]);
});
test('accès • refuser le remplacement et conserver la cible déjà choisie',async({page})=>{
 const h=await setup(page,{replacement:true,rows:[cheap(),other()],configure:intercept({kind:'turn'},'5.002,45')});
 await card(page,'B').click();await expect(apply(page)).toBeDisabled();await expect(note(page)).toContainText('Demi-tour');
 await close(page);await expect(page.locator('#guidanceTargetName')).toContainText('Aire A');await intact(h);
});
test('accès • instructions incomplètes, aucune proposition inventée',async({page})=>{
 const state={kind:'missing'},h=await setup(page,{rows:[cheap()],configure:intercept(state)});
 expect(await ids(page)).toEqual([]);await expect(page.locator('#guidanceFuelStatus')).toContainText('Manœuvres');
 await expect(apply(page)).toBeHidden();await intact(h);
 state.kind='usual';await search(page);await expect(card(page,'A')).toBeVisible();
 await expect(note(page)).toBeHidden();expect(h.errors).toEqual([]);
});
test('accès • lisibilité doublée, consentement au clavier et retrait',async({page},info)=>{
 const h=await setup(page,{rows:[cheap()],configure:intercept({kind:'turn'})});
 await card(page,'A').click();await page.setViewportSize(readingSizes[info.project.name]);await enlargeText(page);
 await readingOverflow(page);await target44(note(page));
 await shot(page,info,note(page),'retour-grand');
 await reachable(consent(page));await consent(page).press('Space');
 await expect(apply(page)).toBeEnabled();await consent(page).press('Space');
 await expect(apply(page)).toBeDisabled();await intact(h);
});
