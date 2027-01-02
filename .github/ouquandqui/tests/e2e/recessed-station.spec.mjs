import {test,expect} from '@playwright/test';
import {reply,watches} from '../helpers/navigation.mjs';
import {address,sample,prepare,enter,unchanged} from '../helpers/recessed-station.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const line=p=>p.locator('#guidanceInstruction'),note=p=>p.locator('#guidanceStatus');
const next=p=>p.locator('#guidanceContinue'),estimate=p=>p.locator('#guidanceTripStats');
const cleared=p=>p.evaluate(()=>gpsTest.cleared.length);
const shot=async(p,i,name)=>i.attach('retrait-'+name,{body:await p.screenshot(),contentType:'image/png'});
for(const ign of [false,true])for(const leaflet of [true,false]){
 const key=(ign?'ign':'osrm')+(leaflet?'-carte':'-schema');
 test(key+' • station en retrait, arrêt et retour volontaire sur la portion suivante',async({page},info)=>{
  const h=await prepare(page,{ign,leaflet});await enter(page);
  await checkOverflow(page);await shot(page,info,'approche-'+key);
  await sample(page,20,90,0);
  await expect(note(page)).toHaveText('Vérification de l’arrêt…');
  await sample(page,21.99,89,0);await expect(next(page)).toBeHidden();
  expect(await cleared(page)).toBe(0);
  await sample(page,22,91,0);await expect(line(page)).toHaveText('Arrêt à l’étape');
  await expect(note(page)).toContainText('Arrêt près de la station');
  await expect(note(page)).not.toContainText('plein');
  await expect(page.locator('#guidanceLocationKey')).toBeHidden();
  await expect(page.locator('#guidancePlaceOpen')).toBeVisible();
  expect(await cleared(page)).toBe(1);expect(await watches(page)).toBe(1);
  await expect(next(page)).toBeVisible();await shot(page,info,'arret-'+key);
  if(ign&&!leaflet)await checkAccessibility(page,info,'retrait-arret');
  await sample(page,23,125,14,{watch:0});await expect(next(page)).toBeVisible();
  await next(page).click();await expect(next(page)).toBeHidden();
  await expect(page.locator('#guidanceTargetTitle')).toContainText('Destination');
  await expect(page.locator('#guidancePlaceOpen')).toBeHidden();
  expect(await watches(page)).toBe(2);
  for(const [t,x] of [[120,90],[124,66],[128,47],[132,23]])await sample(page,t,x);
  await expect(line(page)).toHaveText('Retour au trajet');
  await expect(estimate(page)).toBeHidden();await expect(page.locator('#guidanceLocationKey')).toBeVisible();
  expect(await page.evaluate(()=>gpsTest.spoken.length)).toBe(h.spoken);
  await shot(page,info,'retour-'+key);await unchanged(page,h);
  await sample(page,136,0);await expect(estimate(page)).toBeVisible();
  await expect(page.locator('#guidanceLocationKey')).toBeHidden();
  await expect(line(page)).toContainText('Tourner à gauche');
  await expect(page.locator('.guidance-waypoint[data-kind="station"]')).toHaveCount(0);
  expect(await watches(page)).toBe(2);await unchanged(page,h);
 });
}
test('passage puis écart réel • trois premiers relevés cohérents hors zone relancent un seul calcul avec la station',async({page})=>{
 const h=await prepare(page);await enter(page);
 let release;const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 try{
  await sample(page,19,91);await expect(next(page)).toBeHidden();await unchanged(page,h);
  await sample(page,21,115,10);await sample(page,24,142,10);await unchanged(page,h);
  await sample(page,27,166,10);await expect.poll(()=>h.calls.length).toBe(h.count+1);
  await expect(line(page)).toHaveText('Recalcul en cours…');
  await expect(next(page)).toBeHidden();expect(await cleared(page)).toBe(0);
  const pts=reply(h.calls.at(-1)).routes[0].legs;
  expect(pts).toHaveLength(2);
  const stop=pts[0].end.split(',').map(Number);
  expect(stop[0]).toBeCloseTo(address[0],5);expect(stop[1]).toBeCloseTo(address[1],5);
 }finally{release()}
});
test('perte du signal près de la station • deux séquences incomplètes ne forment pas un arrêt',async({page})=>{
 const h=await prepare(page,{ign:true});await enter(page);
 await sample(page,19,90,0);
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:3}));
 await expect(page.locator('#guidanceLocationKey')).toBeHidden();
 await sample(page,22,90,0);await sample(page,24,90,0);
 await expect(next(page)).toBeHidden();expect(await cleared(page)).toBe(0);await unchanged(page,h);
});
test('pause manuelle • une position reçue avant le redémarrage ne confirme rien',async({page})=>{
 const h=await prepare(page);await enter(page);
 await sample(page,19,88,null);await page.locator('#guidancePause').click();
 await expect(line(page)).toHaveText('Guidage en pause');await expect(page.locator('#guidanceLocationKey')).toBeHidden();
 await page.locator('#guidanceStart').click();
 await sample(page,22,90,null,{watch:0});await sample(page,24,90,null);await expect(next(page)).toBeHidden();
 expect(await cleared(page)).toBe(1);expect(await watches(page)).toBe(2);await unchanged(page,h);
});
test('hors réseau • arrêt sans vitesse fournie, texte agrandi et paysage',async({page},info)=>{
 await page.setViewportSize({width:844,height:390});
 const h=await prepare(page,{leaflet:true});
 await page.context().setOffline(true);await expect(page.locator('#guidanceNetwork')).toContainText('Sans réseau');
 await enter(page);await checkOverflow(page);await shot(page,info,'paysage');
 await page.setViewportSize({width:360,height:800});await enlargeText(page);
 await sample(page,20,88,null);await sample(page,23,90,null);
 await expect(next(page)).toBeVisible();await readingOverflow(page);
 await reachable(page.locator('#guidancePlaceOpen'));await shot(page,info,'lecture');
 await reachable(next(page));await unchanged(page,h);
});
