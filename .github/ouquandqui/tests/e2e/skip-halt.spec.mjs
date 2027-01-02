import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,readingSizes,reachable,target44} from '../helpers/reading-layout.mjs';

const first=[5.001,45.001],pump=[5.002,45.002],courses=[5.003,45.001],water=[5.004,45.004];
const steps=[['station','Aire du Nord',pump],['halt','Marché',courses],['halt','Fontaine',water]];
const hooks=`
 window.prepareStops=(route,nodes)=>{multiActive={plan:{route,routing:structuredClone(trip.routing),nodes,name:'Parcours public'}}};
 window.liveStops=()=>guidance.nodes.slice(1).map(n=>n.name);
 window.reserveSection=()=>{guidance.owner={...guidance.owner,toll:{}}};
`;
async function prepare(page,{visits=steps,ign=false,passed=false}={}){
 const h=await fixture(page,{ign,hooks});
 const all=[['start','Parking',start],...visits,['end','Musée',end]];
 const nodes=all.map(([kind,name,[lon,lat]])=>({kind,name,point:[lat,lon]}));
 await page.evaluate(({route,nodes})=>{
  prepareStops(route,nodes);
  window.pos={point:[5,45],gets:0};
  navigator.geolocation.getCurrentPosition=(ok,fail)=>{
   const [longitude,latitude]=pos.point;pos.gets++;
   if(pos.denied)return fail({code:1});
   ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()});
  };
 },{route:road(all.map(x=>x[2]),ign?'ign':'osrm'),nodes});
 await begin(page);await fix(page,start);
 await expect(page.locator('#guidanceHalts')).toBeHidden();
 if(passed){
  for(const seconds of [6,9])await fix(page,first,{seconds,speed:0});
  await page.locator('#guidanceContinue').click();await fix(page,first,{seconds:11});
  await page.evaluate(point=>pos.point=point,first);
 }
 await page.locator('#guidancePause').click();
 h.n=h.calls.length;h.w=await watches(page);h.original=await page.evaluate(()=>liveStops());
 await page.locator('#guidanceHalts').click();
 await expect(page.locator('#skipTitle')).toBeFocused();
 return h;
}
const choices=page=>page.locator('#skipChoices button');
const select=(page,i=0)=>choices(page).nth(i).click();
const calculate=page=>page.locator('#skipCalculate').click();
const confirm=page=>page.locator('#skipConfirm').click();
const status=page=>page.locator('#skipStatus');
const points=url=>new URL(url).pathname.split('/').at(-1);
async function compare(page,i=0){
 await select(page,i);await calculate(page);
 await expect(page.locator('#skipComparison')).toBeVisible();
 await expect(page.locator('#skipConfirm')).toBeVisible();
}
async function intact(page,h){
 expect(await page.evaluate(()=>liveStops())).toEqual(h.original);
 expect(await watches(page)).toBe(h.w);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
test('retrait de halte • conserver le plein et l’autre halte, comparer deux fois avant reprise',async({page},info)=>{
 const h=await prepare(page);
 await expect(page.locator('#guidanceSkip')).toHaveText('Retirer la station…');
 await expect(page.locator('#skipChoices li')).toHaveText(['Station · Aire du Nord',/Marché/,/Fontaine/,'Destination · Musée']);
 await expect(choices(page)).toHaveCount(2);
 await target44(choices(page).first());await checkOverflow(page);
 await page.screenshot({path:info.outputPath('ordre.png'),animations:'disabled'});
 await compare(page);
 await expect(page.locator('#skipRemaining li')).toHaveText(['Station · Aire du Nord','Halte · Fontaine','Destination · Musée']);
 await expect(page.locator('#skipDelta')).toContainText('−');
 await expect(page.locator('#skipDrawing path')).not.toHaveCount(0);
 await expect(page.locator('#skipWithout')).not.toBeEmpty();
 await expect(page.locator('#skipWith')).not.toBeEmpty();
 const pair=['5,45;5.002,45.002;5.003,45.001;5.004,45.004;5.005,45.005','5,45;5.002,45.002;5.004,45.004;5.005,45.005'];
 expect(h.calls.slice(h.n).map(points)).toEqual(pair);await intact(page,h);
 await checkOverflow(page);await target44(page.locator('#skipConfirm'));
 await page.screenshot({path:info.outputPath('retrait.png'),animations:'disabled'});
 await checkAccessibility(page,info,'retrait-halte');
 await confirm(page);await expect(page.locator('#skipDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Aire du Nord');
 await expect(page.locator('#guidanceSourceChange')).toHaveText('Halte retirée');
 expect(await page.evaluate(()=>liveStops())).toEqual(['Aire du Nord','Fontaine','Musée']);
 expect(h.calls.slice(h.n).map(points)).toEqual([...pair,...pair]);
 expect(await page.evaluate(()=>[pos.gets,navTest.route()])).toEqual([2,h.before.route]);
 expect(await watches(page)).toBe(h.w+1);
 await fix(page,start,{seconds:3});await page.locator('#guidancePause').click();
 await page.locator('#guidanceSkip').click();await expect(page.locator('#skipName')).toHaveText('Aire du Nord');
 await expect(page.locator('#skipComparison')).toBeHidden();expect(h.errors).toEqual([]);
});
test('retrait de halte • conserver les rendez-vous, retirer seulement le deuxième homonyme',async({page})=>{
 const h=await prepare(page,{visits:[['pickup','Gare',first],['halt','Parc',pump],['halt','Parc',courses],['dropoff','Mairie',water]]});
 await expect(page.locator('#guidanceSkip')).toBeHidden();await expect(choices(page)).toHaveCount(2);
 await compare(page,1);await expect(page.locator('#skipName')).toContainText('Étape 3');
 await expect(page.locator('#skipRemaining li')).toHaveText(['Prise en charge · Gare','Halte · Parc','Dépose · Mairie','Destination · Musée']);
 await confirm(page);await expect(page.locator('#skipDialog')).toBeHidden();
 expect(points(h.calls.at(-1))).toBe('5,45;5.001,45.001;5.002,45.002;5.004,45.004;5.005,45.005');
 expect(await page.evaluate(()=>liveStops())).toEqual(['Gare','Parc','Mairie','Musée']);expect(h.errors).toEqual([]);
});
test('retrait de halte • partir après une étape franchie et ne jamais la réinsérer',async({page})=>{
 const h=await prepare(page,{visits:[['halt','Passée',first],...steps],passed:true});
 await expect(page.locator('#skipChoices')).not.toContainText('Passée');
 await compare(page,1);await confirm(page);await expect(page.locator('#skipDialog')).toBeHidden();
 expect(points(h.calls.at(-1))).toBe('5.001,45.001;5.002,45.002;5.003,45.001;5.005,45.005');
 expect(await page.evaluate(()=>liveStops())).toEqual(['Aire du Nord','Marché','Musée']);expect(h.errors).toEqual([]);
});
test('retrait de halte • IGN applique les mêmes exclusions aux quatre calculs',async({page})=>{
 const h=await prepare(page,{ign:true});
 await compare(page);await confirm(page);await expect(page.locator('#skipDialog')).toBeHidden();
 expect(h.calls.slice(h.n)).toHaveLength(4);
 for(const url of h.calls.slice(h.n)){
  const u=new URL(url);expect(u.hostname).toBe('data.geopf.fr');expect(u.searchParams.get('constraints')).toContain('autoroute');
 }
 expect(h.errors).toEqual([]);
});
test('retrait de halte • un autre tracé exige une nouvelle lecture avant toute adoption',async({page})=>{
 const h=await prepare(page);await compare(page);
 h.control.reply=r=>r.fulfill({json:reply(r.request().url().replace('5.003,45.001','5.003,45.0014'))});
 await confirm(page);await expect(status(page)).toContainText('Revoir la comparaison');await intact(page,h);
 await confirm(page);await expect(page.locator('#skipDialog')).toBeHidden();
 expect(h.calls.length).toBe(h.n+6);expect(await watches(page)).toBe(h.w+1);expect(h.errors).toEqual([]);
});
test('retrait de halte • aucun changement d’accès à la station ni reprise sur un calcul incomplet',async({page})=>{
 const h=await prepare(page);await select(page);
 h.control.reply=r=>r.fulfill({json:reply(r.request().url().replace('5.002,45.002','5.002,45.0024'))});
 await calculate(page);await expect(status(page)).toContainText('Accès déplacé pour Station');
 h.control.reply=r=>r.request().url().includes('5.003,45.001')?r.fulfill({json:reply(r.request().url())}):r.fulfill({status:400,json:{code:'NoRoute'}});
 await calculate(page);await expect(status(page)).toContainText('Aucun accès');
 await expect(page.locator('#skipConfirm')).toBeHidden();await intact(page,h);
});
test('retrait de halte • GPS refusé, déplacement et impossibilité de relancer le suivi',async({page})=>{
 const h=await prepare(page);await select(page);await page.evaluate(()=>pos.denied=true);
 await calculate(page);await expect(status(page)).toContainText('Arrêt conservé');expect(h.calls.length).toBe(h.n);
 await page.evaluate(()=>pos.denied=false);await calculate(page);await page.evaluate(()=>pos.point=[5,45.001]);
 await confirm(page);await expect(status(page)).toContainText('déplacée');await intact(page,h);
 await page.evaluate(()=>{pos.point=[5,45];navigator.geolocation.watchPosition=()=>{throw Error('refus simulé')}});
 await calculate(page);await confirm(page);await expect(status(page)).toContainText('Suivi GPS indisponible');
 await expect(page.locator('#skipComparison')).toBeHidden();await intact(page,h);
});
test('retrait de halte • ignorer une confirmation tardive après changement de cible',async({page})=>{
 const h=await prepare(page);await compare(page);
 let release;const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 await confirm(page);await expect.poll(()=>h.calls.length).toBe(h.n+3);
 await page.locator('#skipOther').click();await expect(choices(page).first()).toBeFocused();
 h.control.reply=null;await select(page,1);release();await expect(page.locator('#skipConfirm')).toBeHidden();
 await calculate(page);await expect(page.locator('#skipConfirm')).toBeVisible();
 expect(points(h.calls.at(-1))).toBe('5,45;5.002,45.002;5.003,45.001;5.005,45.005');
 await page.keyboard.press('Escape');await expect(page.locator('#guidanceHalts')).toBeFocused();await intact(page,h);
});
test('retrait de halte • une portion payante choisie interdit le retrait sans calcul ni appel GPS',async({page})=>{
 const h=await prepare(page);await page.evaluate(()=>reserveSection());await select(page);
 await expect(status(page)).toContainText('portion payante choisie');
 await expect(page.locator('#skipCalculate')).toBeHidden();expect(h.calls.length).toBe(h.n);
 expect(await page.evaluate(()=>pos.gets)).toBe(0);await intact(page,h);
});
test('retrait de halte • choix unique pour deux haltes consécutives, clavier et texte agrandi',async({page},info)=>{
 const h=await prepare(page,{visits:steps.slice(1)});await expect(page.locator('#guidanceSkip')).toBeHidden();
 await page.setViewportSize(readingSizes[info.project.name]);await enlargeText(page);await readingOverflow(page);
 await reachable(choices(page).first());await page.keyboard.press('Enter');
 await expect(page.locator('#skipName')).toContainText('Marché');await readingOverflow(page);
 expect(await page.evaluate(()=>pos.gets)).toBe(0);
 await calculate(page);await expect(page.locator('#skipConfirm')).toBeVisible();await readingOverflow(page);
 await reachable(page.locator('#skipCancel'));await page.keyboard.press('Enter');await intact(page,h);
});
test('retrait de halte • une proposition expirée ne peut plus être reprise',async({page})=>{
 const h=await prepare(page);await compare(page);
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(status(page)).toContainText('expirée');await expect(page.locator('#skipConfirm')).toBeHidden();
 await expect(page.locator('#skipComparison')).toBeHidden();await expect(page.locator('#skipCalculate')).toBeVisible();
 expect(h.calls.length).toBe(h.n+2);await intact(page,h);
});
