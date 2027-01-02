import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,watches,reply,road} from '../helpers/navigation.mjs';
import {enlargeText,readingSizes,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const station=[5.002,45.002],first=[5.001,45.001],last=[5.004,45.004];
const stamp=(page,t)=>page.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
async function prepared(page,{ign=false,multi=false}={}){
 const h=await fixture(page,{ign});
 const points=multi?[start,first,station,last,end]:[start,station,end];
 await page.evaluate(({points,route,multi})=>{
  if(multi)navTest.multi(route,points);
  else navTest.station(route,points[1],'Aire de repos des deux vallées');
  window.position={point:points[0],gets:0};
  navigator.geolocation.getCurrentPosition=(ok,fail)=>{
   const [longitude,latitude]=position.point;position.gets++;
   if(position.denied)return fail({code:1});
   ok({coords:{longitude,latitude,accuracy:position.accuracy??5},timestamp:Date.now()-(position.age||0)});
  };
 },{points,route:road(points,ign?'ign':'osrm'),multi});
 await begin(page);await fix(page,start);
 if(multi){
  await fix(page,first,{speed:0,seconds:6});await fix(page,first,{speed:0,seconds:9});
  await expect(page.locator('#guidanceContinue')).toBeVisible();
  await expect(page.locator('#guidanceSkip')).toBeHidden();
  await page.locator('#guidanceContinue').click();await fix(page,first,{seconds:11});
  await page.evaluate(point=>position.point=point,first);
 }
 await page.locator('#guidancePause').click();
 await expect(page.locator('#guidanceSkip')).toBeVisible();
 h.initial=h.calls.length;h.watches=await watches(page);
 return h;
}
async function calculate(page){
 await page.locator('#guidanceSkip').click();
 await page.locator('#skipCalculate').click();
}
async function unchanged(page,h){
 await expect(page.locator('#skipDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Aire de repos des deux vallées');
 await expect(page.locator('#guidanceStart')).toBeVisible();
 expect(await watches(page)).toBe(h.watches);
 await expect(page.locator('#guidanceSourceChange')).toHaveText('Trajet de départ');
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
test('retrait GPS • garder les étapes suivantes sans réinjecter un arrêt déjà atteint',async({page},info)=>{
 const h=await prepared(page,{multi:true});
 await calculate(page);
 await expect(page.locator('#skipConfirm')).toBeVisible();
 await expect(page.locator('#skipName')).toHaveText('Point public 2');
 await expect(page.locator('#skipRemaining li')).toHaveText(['Station · Point public 3','Destination · Point public 4']);
 expect(new URL(h.calls.at(-1)).pathname.split('/').at(-1)).toBe('5.001,45.001;5.004,45.004;5.005,45.005');
 expect(await watches(page)).toBe(h.watches);
 await stamp(page,12);
 await page.locator('#skipConfirm').click();
 await expect(page.locator('#guidanceTargetName')).toHaveText('Point public 3');
 await expect(page.locator('#guidanceSourceChange')).toHaveText('Station retirée');
 await expect(page.locator('#guidanceSourceStamp')).toContainText('12:00:11');
 await expect(page.locator('#guidanceTargetUpcoming li')).toHaveText(['Destination · Point public 4']);
 await fix(page,first,{seconds:13});
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 await info.attach('retrait-etapes',{body:await page.screenshot(),contentType:'image/png'});
 expect(await watches(page)).toBe(h.watches+1);
 expect(h.errors).toEqual([]);
});
test('retrait GPS • l’exclusion IGN reste active, même après une panne',async({page})=>{
 const h=await prepared(page,{ign:true});
 h.control.reply=r=>r.fulfill({status:503,body:''});
 await calculate(page);
 await expect(page.locator('#skipStatus')).toContainText('Arrêt conservé');
 await expect(page.locator('#skipConfirm')).toBeHidden();
 await page.locator('#skipClose').click();await unchanged(page,h);
 h.control.reply=null;await calculate(page);
 await expect(page.locator('#skipConfirm')).toBeVisible();
 for(const url of h.calls.slice(h.initial)){
  const query=new URL(url).searchParams;
  expect(query.get('constraints')).toContain('autoroute');
  expect(query.has('intermediates')).toBe(false);
 }
 expect(h.calls.length).toBe(h.initial+2);
 await page.locator('#skipConfirm').click();
 await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
 await page.locator('#guidanceClose').click();
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#previewPlaces')).toContainText('Aire de repos des deux vallées');
 expect(h.errors).toEqual([]);
});
test('retrait GPS • réponse tardive après annulation ou sortie du premier plan',async({page})=>{
 const h=await prepared(page);
 for(const cause of ['cancel','hidden']){
  let done,waiting;
  const started=new Promise(resolve=>waiting=resolve),gate=new Promise(resolve=>done=resolve);
  h.control.reply=async r=>{waiting();await gate;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
  await calculate(page);await started;
  if(cause==='cancel')await page.locator('#skipCancel').click();
  else await page.evaluate(()=>{
   for(const value of [true,false]){
    Object.defineProperty(document,'hidden',{value,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
   }
  });
  done();await unchanged(page,h);
 }
 h.control.reply=null;
 await calculate(page);await expect(page.locator('#skipConfirm')).toBeVisible();
 await page.keyboard.press('Escape');await unchanged(page,h);
 await expect(page.locator('#guidanceSkip')).toBeFocused();
});
test('retrait GPS • refuser position ancienne, imprécise ou déplacée et proposition périmée',async({page})=>{
 const h=await prepared(page);
 await page.locator('#guidanceSkip').click();
 for(const patch of [{age:1000},{accuracy:80},{denied:true}]){
  await page.evaluate(p=>Object.assign(position,{age:0,accuracy:5,denied:false},p),patch);
  await page.locator('#skipCalculate').click();
  await expect(page.locator('#skipStatus')).toContainText('Arrêt conservé');
 }
 expect(h.calls).toHaveLength(h.initial);
 await page.evaluate(()=>position.denied=false);
 await page.locator('#skipCalculate').click();await expect(page.locator('#skipConfirm')).toBeVisible();
 await stamp(page,301);await expect(page.locator('#skipStatus')).toContainText('expirée');
 await page.locator('#skipCalculate').click();await expect(page.locator('#skipConfirm')).toBeVisible();
 await page.evaluate(point=>position.point=point,station);
 await page.locator('#skipConfirm').click();
 await expect(page.locator('#skipStatus')).toContainText('déplacée');
 await page.locator('#skipCancel').click();await unchanged(page,h);
});
test('retrait GPS • calcul trop long et refus de la nouvelle surveillance conservent le trajet',async({page})=>{
 const h=await prepared(page);
 h.control.reply=async r=>{await stamp(page,16);await r.fulfill({json:reply(r.request().url())})};
 await calculate(page);await expect(page.locator('#skipStatus')).toContainText('Arrêt conservé');
 h.control.reply=null;
 await page.locator('#skipCalculate').click();await expect(page.locator('#skipConfirm')).toBeVisible();
 await page.evaluate(()=>navigator.geolocation.watchPosition=()=>{throw Error('refus simulé')});
 await page.locator('#skipConfirm').click();
 await expect(page.locator('#skipStatus')).toContainText('indisponible');
 await expect(page.locator('#guidanceSourceChange')).toHaveText('Trajet de départ');
 await expect(page.locator('#guidanceSourceStamp')).toContainText('12:00:00');
 await page.locator('#skipClose').click();await unchanged(page,h);
});
test('retrait GPS • clavier, paysage et texte agrandi, aucun appel avant le calcul',async({page},info)=>{
 const h=await prepared(page);
 await page.setViewportSize(readingSizes[info.project.name]);await enlargeText(page);
 await reachable(page.locator('#guidanceSkip'));await page.keyboard.press('Enter');
 await expect(page.locator('#skipTitle')).toBeFocused();await readingOverflow(page);
 expect(await page.evaluate(()=>position.gets)).toBe(0);
 await reachable(page.locator('#skipCalculate'));await page.keyboard.press('Enter');
 await expect(page.locator('#skipConfirm')).toBeVisible();await readingOverflow(page);
 await reachable(page.locator('#skipCancel'));await page.keyboard.press('Enter');await unchanged(page,h);
});
