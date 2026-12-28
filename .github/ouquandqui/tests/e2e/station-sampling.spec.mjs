import {test,expect} from '@playwright/test';
import {setup,intact,search,normal,ids,card} from '../helpers/compared-stations.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const grid=p=>p.locator('#fuelGrid summary');
const field=(p,k)=>p.locator('#fuelGrid-'+k);
const report=p=>p.locator('#fuelGridReport');
const more=p=>p.locator('#guidanceFuelMore');
const coverage=p=>p.locator('#fuelCoverageTitle');
const reset=p=>p.locator('#fuelGridReset');
const status=p=>p.locator('#guidanceFuelStatus');
const submit=p=>p.locator('#guidanceFuelSearch');
async function enter(page,settings){
 await grid(page).click();
 for(const [k,v] of Object.entries(settings))await field(page,k).fill(String(v));
}
async function capture(p,el,info,name){
 await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
}
test('zone en pause • réglages initiaux repliés et bilan par portion',async({page},info)=>{
 const h=await setup(page,{mode:'near',configure:p=>p.locator('#guidanceFuelNear').fill('0.2')});
 await expect(field(page,'group')).toBeHidden();
 await expect(grid(page)).toContainText('Rayon 12 km · 24 points max. · 20 par groupe');
 await coverage(page).click();
 await expect(report(page)).toContainText('0 à 0,2 km');
 await expect(report(page)).toContainText('2 sur 2 points avec réponse');
 await expect(report(page)).toContainText('calcul routier');
 await expect(page.locator('#guidanceFuelCoverage')).toContainText('2 comparées');
 await capture(page,report(page),info,'rapport-zone');
 await checkOverflow(page);await checkAccessibility(page,info,'rapport-zone');await intact(h);
});
test('zone en pause • rayon transmis et aller-retour au clavier sans relance',async({page},info)=>{
 const where=[];
 const h=await setup(page,{configure:p=>enter(p,{radius:3.5,spacing:7,maxPoints:6,group:2}),
  respond:(r,h)=>{where.push(new URL(r.request().url()).searchParams.get('where'));return r.fulfill({json:{results:h.rows}})}});
 expect(where.length).toBe(2);for(const clause of where)expect(clause).toContain('3.5 km');
 await grid(page).click();await coverage(page).click();await page.locator('#fuelGridEdit').press('Enter');
 await expect(field(page,'radius')).toBeFocused();
 await expect(grid(page)).toContainText('Rayon 3,5 km');
 await expect(page.locator('#fuelGridHint')).toContainText('plafond');
 await capture(page,page.locator('#fuelGrid'),info,'reglage-zone');
 await checkAccessibility(page,info,'reglage-zone');await checkOverflow(page);
 await intact(h);
});
test('zone en pause • une station à la fois, sans redemander les prix ni la position',async({page})=>{
 const h=await setup(page,{configure:p=>enter(p,{group:1})});
 expect(await ids(page)).toEqual(['A']);
 await expect(coverage(page)).toContainText('2 à examiner');
 for(const id of ['B','C']){
  await expect(more(page)).toHaveText('Comparer la station suivante');
  await more(page).click();await expect(card(page,id)).toBeVisible();
 }
 await expect(more(page)).toBeHidden();
 expect(await h.snapshot()).toEqual({...h.initial,calls:h.initial.calls+2});expect(h.errors).toEqual([]);
});
test('zone en pause • groupes, dernier reliquat et priorités de comparaison',async({page})=>{
 const h=await setup(page,{configure:p=>enter(p,{group:2})});
 expect(await ids(page)).toEqual(['A','B']);
 await expect(more(page)).toHaveText('Comparer la station suivante');
 await more(page).click();await expect(card(page,'C')).toBeVisible();
 await expect(coverage(page)).not.toContainText('à examiner');expect(h.count).toBe(h.initial.fuel);
 await expect(page.locator('#guidanceFuelCoverage')).toContainText('3 candidates examinées');
 expect(h.errors).toEqual([]);
});
test('zone en pause • remise à zéro locale, critères stricts et profil intacts',async({page})=>{
 const h=await setup(page,{strict:true,configure:p=>enter(p,{radius:8,spacing:10,maxPoints:4,group:1})});
 await card(page,'A').click();await expect(page.locator('#guidanceFuelApply')).toBeVisible();
 await reset(page).click();
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 for(const [k,v] of Object.entries({radius:12,spacing:30,maxPoints:24,group:20}))await expect(field(page,k)).toHaveValue(String(v));
 await expect(page.locator('#guidanceFuelOpening')).toHaveValue('compatible');
 await expect(more(page)).toBeHidden();await expect(coverage(page)).toBeHidden();await intact(h);
 await search(page);await expect(card(page,'C')).toBeVisible();expect(h.errors).toEqual([]);
});
test('zone en pause • erreur sur champ replié sans appel GPS ou réseau',async({page})=>{
 const h=await setup(page);
 await grid(page).click();
 for(const [k,v] of Object.entries({radius:'31',spacing:'4',maxPoints:'2.5',group:'21'})){
  await field(page,k).fill(v);await grid(page).click();await search(page);
  await expect(field(page,k)).toBeFocused();await expect(grid(page)).toContainText('à vérifier');
  await reset(page).click();
 }
 await expect(coverage(page)).toBeHidden();await intact(h);
});
test('zone en pause • divulguer une réponse manquante et une réponse tronquée',async({page})=>{
 const h=await setup(page,{respond:(r,h)=>r.fulfill({json:h.count===1?{total_count:101,results:normal()}:{error:'indisponible'}})});
 await expect(coverage(page)).toContainText('Collecte partielle');await coverage(page).click();
 await expect(report(page)).toContainText('1 sur 2 points');
 await expect(report(page)).toContainText('Sans réponse exploitable · 1');
 await expect(report(page)).toContainText('tronquées · 1');
 await expect(card(page,'A')).toBeVisible();await intact(h);
});
test('zone en pause • ignorer les réponses tardives après modification',async({page})=>{
 const h=await setup(page);let release;const delay=new Promise(done=>release=done);
 await page.route('https://data.economie.gouv.fr/**',async r=>{await delay;await r.fulfill({json:{results:normal()}}).catch(()=>{})});
 const request=page.waitForRequest('https://data.economie.gouv.fr/**');
 await search(page);await request;await enter(page,{radius:4});release();
 await expect(status(page)).toContainText('Critères modifiés');await expect(submit(page)).toBeEnabled();
 await expect(coverage(page)).toBeHidden();expect(await ids(page)).toEqual([]);
 const now=await h.snapshot();expect(now.gets).toBe(h.initial.gets+1);expect(now.calls).toBe(h.initial.calls+1);
 expect(now.route).toEqual(h.initial.route);expect(h.errors).toEqual([]);
});
test('zone en pause • conserver l’arrêt tant que le remplacement n’est pas confirmé',async({page})=>{
 const h=await setup(page,{replacement:true,configure:p=>enter(p,{group:1})});
 await expect(field(page,'group')).toHaveValue('20');
 await enter(page,{radius:2,group:1});await intact(h);
 await search(page);await expect(card(page,'B')).toBeVisible();expect(await ids(page)).toEqual(['B']);
 await card(page,'B').click();await expect(page.locator('#guidanceFuelApply')).toContainText('Remplacer');
 const current=await h.snapshot();await page.locator('#guidanceFuelClose').click();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire A');
 await expect(page.locator('#guidanceStart')).toBeVisible();expect(await h.snapshot()).toEqual(current);expect(h.errors).toEqual([]);
});
test('zone en pause • lisible en paysage et texte double',async({page},info)=>{
 const h=await setup(page);await page.setViewportSize(readingSizes[info.project.name]);
 await enlargeText(page);await grid(page).click();await readingOverflow(page);
 for(const el of [grid(page),field(page,'radius'),field(page,'spacing'),field(page,'maxPoints'),field(page,'group'),reset(page)]){
  await target44(el);await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await reachable(el,{scroll:false});
 }
 await capture(page,field(page,'group'),info,'grands-reglages');await intact(h);
});
