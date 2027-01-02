import {test,expect} from '@playwright/test';
import {reply} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';
import {ids,card,normal,setup,search,intact} from '../helpers/compared-stations.mjs';

const panel=p=>p.locator('#fuelResume'),retry=p=>p.locator('#fuelResumeRetry'),pass=p=>p.locator('#fuelResumePass');
const status=p=>p.locator('#guidanceFuelStatus'),coverage=p=>p.locator('#guidanceFuelCoverage');
const more=p=>p.locator('#guidanceFuelMore'),title=p=>p.locator('#fuelCoverageTitle');
const apply=p=>p.locator('#guidanceFuelApply'),submit=p=>p.locator('#guidanceFuelSearch');
async function shot(p,info,name){
 if(!['mobile-390','desktop-1440'].includes(info.project.name))return;
 await panel(p).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach('reprendre-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function run(p,{problem='invalid',group,rows=normal(),leaflet=false}={}){
 const log={calls:[],problem};
 const h=await setup(p,{rows,leaflet,configure:async page=>{
  if(group){
   await page.locator('#fuelGrid summary').click();await page.locator('#fuelGrid-group').fill(String(group));
   await page.locator('#fuelGrid summary').click();
  }
  await page.route('https://router.project-osrm.org/route/v1/driving/**',async request=>{
   const data=reply(request.request().url()),route=data.routes[0],via=route.legs.length===2;
   const id=via?({ '5.001,45':'A','5.002,45':'B','5.004,45':'C'})[route.legs[0].end]:'direct';
   log.calls.push(id);
   if(id==='B'||log.problem==='both'&&id==='C'){
    if(log.gate)await log.gate;
    if(log.problem==='invalid'||log.problem==='both')route.legs[1].distance+=200;
    if(log.problem==='network')return request.abort();
    if(log.problem==='unknown')return request.fulfill({status:429,json:{}});
    if(log.problem==='quota')return request.fulfill({status:429,headers:{'Access-Control-Expose-Headers':'Retry-After','Retry-After':'5'},json:{}});
    if(log.problem==='503')return request.fulfill({status:503,headers:{'Access-Control-Expose-Headers':'Retry-After','Retry-After':'120'},json:{}});
    if(log.problem==='noRoute')return request.fulfill({json:{code:'NoRoute'}});
   }
   await request.fulfill({json:data});
  });
 }});
 return Object.assign(h,{log});
}
async function finish(p){await expect(submit(p)).toBeEnabled()}
async function move(p,button){await button(p).click();await finish(p)}
async function delay(p,h){
 let release;
 h.log.gate=new Promise(r=>release=r);h.log.problem=null;
 const count=h.log.calls.length;
 await retry(p).click();await expect.poll(()=>h.log.calls.length).toBe(count+1);
 return release;
}
test('T20 • station défaillante entre A et C, poursuivre puis réexaminer B sans nouvelle collecte',async({page:p},info)=>{
 const h=await run(p,{leaflet:true});
 expect(h.log.calls).toEqual(['direct','A','B']);expect(await ids(p)).toEqual(['A']);
 await expect(panel(p)).toContainText('Aire B');await expect(coverage(p)).toContainText('1 candidate examinée');
 await expect(title(p)).toContainText('Comparaison partielle');await expect(more(p)).toBeHidden();
 await expect(p.locator('#fuelEmpty')).toBeHidden();
 await shot(p,info,'interruption');await checkAccessibility(p,info,'interruption');
 await move(p,pass);expect(await ids(p)).toEqual(['A','C']);
 expect(h.log.calls.at(-1)).toBe('C');await expect(coverage(p)).toContainText('2 candidates examinées');
 await expect(coverage(p)).toContainText('1 à vérifier dont 1 de côté');
 await expect(panel(p)).toContainText('Aire B');await expect(pass(p)).toBeHidden();
 await shot(p,info,'suite');await checkOverflow(p);
 h.log.problem=null;await move(p,retry);expect(await ids(p)).toEqual(['A','B','C']);
 expect(h.log.calls).toEqual(['direct','A','B','C','B']);await expect(panel(p)).toBeHidden();
 await expect(title(p)).not.toContainText('partielle');await expect(coverage(p)).toContainText('3 candidates examinées');
 await intact(h);
});
test('STA-06 • réessayer une seule fois sans enchaîner les autres stations',async({page:p})=>{
 const h=await run(p,{problem:'network'});
 await expect(panel(p)).toContainText('Service indisponible');await move(p,retry);
 expect(h.log.calls).toEqual(['direct','A','B','B']);expect(await ids(p)).toEqual(['A']);
 h.log.problem=null;await move(p,retry);await expect(panel(p)).toBeHidden();
 await expect(more(p)).toHaveText('Comparer la station suivante');expect(await ids(p)).toEqual(['A','B']);
 await move(p,more);expect(await ids(p)).toEqual(['A','B','C']);await intact(h);
});
test('STA-06 • conserver la sélection, la carte et les accès vérifiés en changeant de groupe',async({page:p})=>{
 const h=await run(p,{group:1,leaflet:true});
 await card(p,'A').click();await move(p,more);await expect(panel(p)).toBeVisible();
 await move(p,pass);await expect(card(p,'C')).toBeEnabled();
 await expect(p.locator('#guidanceFuelChoiceBody')).toContainText('Aire A');await expect(p.locator('#guidanceFuelMap')).toBeVisible();
 expect(h.log.calls).toEqual(['direct','A','B','C']);await intact(h);
 await apply(p).click();await expect(p.locator('#guidanceFuelDialog')).toBeHidden();
 expect(h.log.calls.slice(-2)).toEqual(['direct','A']);await expect(p.locator('#guidanceTargetName')).toContainText('Aire A');
 expect((await h.snapshot()).gets).toBe(2);expect(h.errors).toEqual([]);
});
test('ERR-05 • un quota bloque aussi le passage et aucune demande ne repart seule',async({page:p},info)=>{
 const h=await run(p,{problem:'quota'});
 await expect(retry(p)).toBeDisabled();await expect(pass(p)).toBeDisabled();await expect(panel(p)).toContainText('Limite');
 await shot(p,info,'attente');await search(p);await expect(card(p,'A')).toBeVisible();await intact(h);
 h.log.problem=null;
 await expect(retry(p)).toBeEnabled({timeout:9500});expect(h.log.calls).toEqual(['direct','A','B']);
 await move(p,retry);expect(await ids(p)).toEqual(['A','B']);await intact(h);
});
test('ERR-05 • attente du serveur conservée en changeant les critères',async({page:p})=>{
 const h=await run(p,{problem:'503'});await expect(pass(p)).toBeDisabled();
 await expect(panel(p)).toContainText('indisponible');await expect(panel(p)).not.toContainText('introuvable');
 await p.locator('#guidanceFuelMode').selectOption('near');await expect(panel(p)).toBeHidden();
 await search(p);await expect(status(p)).toContainText('Réessayer dans');
 await expect(coverage(p)).toBeEmpty();expect(h.log.calls).toHaveLength(3);await intact(h);
});
test('ERR-01 • interrompre une reprise puis ignorer la réponse tardive',async({page:p})=>{
 const h=await run(p);const release=await delay(p,h);
 await p.locator('#guidanceFuelCancel').click();await finish(p);release();
 await expect(panel(p)).toContainText('interrompue');await expect(status(p)).toContainText('interrompue');
 expect(await ids(p)).toEqual(['A']);await move(p,pass);
 expect(await ids(p)).toEqual(['A','C']);await expect(panel(p)).toContainText('Aire B');await intact(h);
});
test('ERR-01 • changer de critères pendant la reprise retire les accès de la session précédente',async({page:p})=>{
 const h=await run(p);const release=await delay(p,h);
 await p.locator('#guidanceFuelMode').selectOption('near');release();
 await expect(status(p)).toContainText('Critères modifiés');await expect(panel(p)).toBeHidden();
 await expect(coverage(p)).toBeEmpty();expect(await ids(p)).toEqual([]);await intact(h);
});
test('T20 • position périmée après report, actualisation volontaire uniquement',async({page:p})=>{
 const h=await run(p);await move(p,pass);
 await p.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(panel(p)).toBeHidden();await expect(more(p)).toContainText('Actualiser ma position');
 await expect(p.locator('#guidanceFuelCards')).toBeEmpty();await intact(h);
 h.log.problem=null;await move(p,more);expect(await ids(p)).toEqual(['A','B','C']);
 expect((await h.snapshot()).gets).toBe(2);await expect(coverage(p)).not.toContainText('de côté');
});
test('ERR-04 • la dernière station en échec ne vaut ni absence ni accès refusé',async({page:p})=>{
 const h=await run(p,{rows:[normal()[1]]});await expect(panel(p)).toBeVisible();await expect(pass(p)).toBeHidden();
 await expect(coverage(p)).toContainText('0 candidates examinées');await expect(coverage(p)).not.toContainText('introuvable');
 await expect(p.locator('#fuelEmpty')).toBeHidden();h.log.problem='noRoute';await move(p,retry);
 await expect(p.locator('#fuelEmpty')).toBeVisible();await expect(coverage(p)).toContainText('1 · trajet introuvable');
 await expect(panel(p)).toBeHidden();await intact(h);
});
test('ERR-02 • perte de connexion, confirmation des résultats déjà reçus après reconnexion',async({page:p})=>{
 const h=await run(p);await p.context().setOffline(true);
 await expect(pass(p)).toBeDisabled();await expect(panel(p)).toContainText('Sans réseau');
 await expect(card(p,'A')).toBeVisible();await p.context().setOffline(false);
 await expect(pass(p)).toBeEnabled();expect(h.log.calls).toHaveLength(3);await intact(h);
 await card(p,'A').click();await apply(p).click();await expect(p.locator('#guidanceFuelDialog')).toBeHidden();
 expect(h.log.calls.slice(-2)).toEqual(['direct','A']);expect(h.errors).toEqual([]);
});
test('STA-06 • plusieurs groupes, ne pas relancer la station écartée avec le groupe suivant',async({page:p})=>{
 const rows=[...normal(),{...normal()[2],id:'D',adresse:'Aire D',geom:[45,5.0045]}];
 const h=await run(p,{rows,group:2});await move(p,pass);
 await expect(more(p)).toHaveText('Comparer la station suivante');await expect(panel(p)).toBeHidden();
 await move(p,more);expect(await ids(p)).toEqual(['A','C','D']);
 await expect(retry(p)).toBeVisible();await expect(panel(p)).toContainText('Aire B');
 expect(h.log.calls.filter(id=>id==='B')).toHaveLength(1);
 await expect(coverage(p)).toContainText('3 candidates examinées');await intact(h);
});
test('lecture agrandie • les deux choix restent accessibles au clavier',async({page:p})=>{
 const h=await run(p);await enlargeText(p);await readingOverflow(p);
 for(const b of [retry(p),pass(p)]){await reachable(b);await target44(b)}
 await pass(p).press('Enter');await finish(p);await expect(panel(p)).toContainText('de côté');
 await readingOverflow(p);await intact(h);
});
test('STA-06 • deux échecs successifs, rotation explicite puis récupération sans double comptage',async({page:p})=>{
 const h=await run(p,{problem:'both'});await move(p,pass);
 await expect(panel(p)).toContainText('Aire C');expect(await ids(p)).toEqual(['A']);
 await expect(coverage(p)).toContainText('2 à vérifier dont 1 de côté');
 await move(p,pass);await expect(panel(p)).toContainText('Aire B');
 await expect(coverage(p)).toContainText('2 à vérifier dont 2 de côté');
 h.log.problem=null;await move(p,retry);await expect(panel(p)).toContainText('Aire C');
 await expect(pass(p)).toBeHidden();await move(p,retry);
 expect(await ids(p)).toEqual(['A','B','C']);await expect(coverage(p)).toContainText('3 candidates examinées');
 expect(h.log.calls).toEqual(['direct','A','B','C','B','B','C']);await intact(h);
});
test('ERR-05 • en l’absence de délai lisible, une limite de service conserve une attente locale',async({page:p})=>{
 const h=await run(p,{problem:'unknown'});
 await expect(p.locator('#fuelResumeWait')).toContainText(/Réessayer dans (60|5[0-9]) s/);
 await expect(retry(p)).toBeDisabled();await expect(pass(p)).toBeDisabled();
 await search(p);await expect(card(p,'A')).toBeVisible();
 expect(h.log.calls).toEqual(['direct','A','B']);await intact(h);
});
