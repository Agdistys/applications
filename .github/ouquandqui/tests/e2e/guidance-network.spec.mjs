import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,offroute,reply,road,start,end,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const link=p=>p.locator('#guidanceNetwork');
const status=p=>p.locator('#guidanceStatus');
const instruction=p=>p.locator('#guidanceInstruction');
const retry=p=>p.locator('#guidanceRecalculate');
const stats=p=>p.locator('#guidanceTripStats');
const run=p=>p.locator('#guidanceStart');
const pause=p=>p.locator('#guidancePause');
const summary=p=>p.locator('#guidanceSummary');
const voice=p=>p.evaluate(()=>gpsTest.spoken.length);
const away=[5.02,45.02],forward=[5.019,45.02];
const stamp=s=>Date.parse('2026-09-17T10:00:00Z')+s*1000;
const clock=(p,s)=>p.clock.setFixedTime(new Date(stamp(s)));
const network=async(p,on)=>{
 await p.context().setOffline(!on);
 await expect.poll(()=>p.evaluate(()=>navigator.onLine)).toBe(on);
 if(!on)await expect(link(p)).toContainText('Sans réseau');
};
async function capture(p,info,name){
 await info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
}
async function live(p,{ign=false,station=false,leaflet=false}={}){
 const h=await fixture(p,{ign,leaflet});
 h.tiles=0;
 if(leaflet)await p.route('https://tile.openstreetmap.org/**',r=>{
  h.tiles++;
  return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/></svg>'}).catch(()=>{});
 });
 if(station){
  const at=[5.002,45.002];
  await p.evaluate(({via,at})=>navTest.station(via,at),{via:road([start,at,end],ign?'ign':'osrm'),at});
 }
 await begin(p);await p.locator('#guidanceVoice').check();await fix(p,start);
 h.initial=h.calls.length;return h;
}
async function preserved(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
function suspend(h){
 let release,done;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=r=>done=(async()=>{
  await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{});
 })();
 return async()=>{release();await done;h.control.reply=null};
}

test('réseau • GPS et voix locale continuent sur le tracé chargé, fond sur demande',async({page},info)=>{
 const h=await live(page,{leaflet:true});
 await expect.poll(()=>h.tiles).toBeGreaterThan(0);
 await expect(page.locator('#guidanceMap')).toHaveAttribute('data-base','ready');
 const n=await voice(page);expect(n).toBeGreaterThan(0);
 await network(page,false);await expect(link(page)).toContainText('tracé chargé');
 const tiles=h.tiles;
 await expect(stats(page)).toBeVisible();await expect(page.locator('#guidanceArrow')).toHaveText('↰');
 expect(await voice(page)).toBe(n);
 await fix(page,[5.002,45],{seconds:9});await expect(page.locator('#guidanceDistance')).toContainText('240 m');
 await fix(page,[5.004,45],{seconds:18});await expect(page.locator('#guidanceDistance')).toContainText('80 m');
 expect(await voice(page)).toBeGreaterThan(n);
 await capture(page,info,'reseau-route');await checkOverflow(page);await checkAccessibility(page,info,'reseau-route');
 const spoken=await voice(page);await network(page,true);
 await expect(link(page)).toBeHidden();await expect(page.locator('#guidanceRetryMap')).toBeEnabled();
 expect(h.tiles).toBe(tiles);expect(await voice(page)).toBe(spoken);
 const map=page.locator('#guidanceMap'),images=map.locator('img.leaflet-tile');
 await expect(map).toHaveAttribute('data-base','missing');
 await expect(images).toHaveCount(0);
 await page.locator('#guidanceRetryMap').click();
 // A browser may reuse decoded images. Check that the layer was rebuilt
 // and that a real tile has loaded inside the current viewport.
 await expect(map).toHaveAttribute('data-base','ready');
 await expect(page.locator('#guidanceMapNotice')).toBeHidden();
 await expect.poll(()=>images.evaluateAll(nodes=>nodes.some(img=>{
  const view=img.closest('#guidanceMap').getBoundingClientRect(),r=img.getBoundingClientRect();
  return img.complete&&img.naturalWidth===256&&img.naturalHeight===256&&
   img.classList.contains('leaflet-tile-loaded')&&r.right>view.left&&r.left<view.right&&r.bottom>view.top&&r.top<view.bottom;
 }))).toBe(true);
 await info.attach('fond-apres-reprise',{body:JSON.stringify({before:tiles,after:h.tiles}),contentType:'application/json'});
 expect(await voice(page)).toBe(spoken);
 expect(await watches(page)).toBe(1);expect(h.calls).toHaveLength(h.initial);await preserved(page,h);
});
test('réseau • sortie confirmée pendant la coupure, nouveau relevé requis au retour',async({page},info)=>{
 const h=await live(page,{ign:true,station:true});
 await network(page,false);await offroute(page);
 await expect(instruction(page)).toHaveText('Hors trajet');await expect(stats(page)).toBeHidden();
 await expect(link(page)).toContainText('recalcul suspendu');await expect(retry(page)).toBeHidden();
 await capture(page,info,'reseau-ecart');await checkOverflow(page);
 await clock(page,10);await network(page,true);await expect(link(page)).toContainText('prochain relevé GPS');
 await fix(page,away,{timestamp:stamp(9)});await expect(retry(page)).toBeHidden();expect(h.calls).toHaveLength(h.initial);
 await capture(page,info,'reseau-attente');
 await fix(page,forward,{seconds:11});
 await expect(summary(page)).toContainText('recalculé');await expect(link(page)).toBeHidden();
 const q=new URL(h.calls.at(-1)).searchParams;
 expect(q.get('constraints')).toContain('autoroute');expect(q.get('start')).toBe('5.019,45.02');
 expect(q.get('intermediates')).toBe('5.002,45.002');expect(h.calls).toHaveLength(h.initial+1);
 expect(await watches(page)).toBe(1);await preserved(page,h);
});
test('réseau • reconnexion sur le trajet retrouvé, sans détour demandé',async({page})=>{
 const h=await live(page);
 await network(page,false);await offroute(page);await fix(page,[5.001,45],{seconds:8});
 await expect(stats(page)).toBeVisible();await network(page,true);await expect(link(page)).toBeHidden();
 await fix(page,[5.002,45],{seconds:12});await expect(stats(page)).toBeVisible();
 await expect(retry(page)).toBeHidden();expect(h.calls).toHaveLength(h.initial);await preserved(page,h);
});
test('réseau • interruption en plein recalcul, réponse tardive écartée, reprise manuelle',async({page})=>{
 const h=await live(page),resolve= suspend(h);
 await offroute(page);await expect(instruction(page)).toHaveText('Recalcul en cours…');
 await expect.poll(()=>h.calls.length).toBe(h.initial+1);
 await network(page,false);await expect(instruction(page)).toHaveText('Hors trajet');
 await resolve();await expect(summary(page)).not.toContainText('recalculé');
 await clock(page,9);await network(page,true);await expect(link(page)).toContainText('prochain relevé');
 await fix(page,forward,{seconds:10});await expect(retry(page)).toBeVisible();
 await network(page,false);await network(page,true);await fix(page,forward,{seconds:11});
 await expect(retry(page)).toBeEnabled();expect(h.calls).toHaveLength(h.initial+1);
 await retry(page).click();await expect(summary(page)).toContainText('recalculé');
 expect(h.calls).toHaveLength(h.initial+2);await preserved(page,h);
});
test('réseau • pas de démarrage involontaire après interruption des premières instructions',async({page})=>{
 const h=await fixture(page),resolve=suspend(h);await open(page,{settings:false});const count=h.calls.length;
 await run(page).click();await expect.poll(()=>h.calls.length).toBe(count+1);
 await network(page,false);await expect(run(page)).toBeDisabled();await expect(status(page)).toContainText('interrompue');
 await network(page,true);await resolve();await expect(run(page)).toBeEnabled();
 expect(await watches(page)).toBe(0);expect(h.calls).toHaveLength(count+1);
 await run(page).click();await expect.poll(()=>watches(page)).toBe(1);await preserved(page,h);
});
test('réseau • pause et refus du GPS prioritaires, retour du réseau sans redémarrage',async({page})=>{
 const h=await live(page);await network(page,false);await offroute(page);await pause(page).click();
 await expect(link(page)).toContainText('conservé');await network(page,true);
 await fix(page,away,{seconds:9,watch:0});expect(await watches(page)).toBe(1);
 await network(page,false);await run(page).click();await expect.poll(()=>watches(page)).toBe(2);
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:1}));
 await expect(status(page)).toContainText('refusé');await expect(run(page)).toBeVisible();
 await network(page,true);await expect(status(page)).toContainText('refusé');
 expect(await watches(page)).toBe(2);expect(h.calls).toHaveLength(h.initial);await preserved(page,h);
});
test('réseau • une perte GPS suspend les indications, même après reconnexion',async({page})=>{
 const h=await live(page);await network(page,false);const n=await voice(page);
 await clock(page,17);await expect(status(page)).toContainText('trop ancienne');
 await expect(stats(page)).toBeHidden();await network(page,true);
 await expect(stats(page)).toBeHidden();await expect(status(page)).toContainText('trop ancienne');
 expect(await voice(page)).toBe(n);await fix(page,[5.001,45],{seconds:19});
 await expect(stats(page)).toBeVisible();expect(h.calls).toHaveLength(h.initial);await preserved(page,h);
});
test('réseau • service routier en panne, aucune relance automatique après changement de connexion',async({page})=>{
 const h=await live(page);
 h.control.reply=r=>r.fulfill({status:503,json:{}});
 await offroute(page);await expect(status(page)).toContainText('Recalcul impossible');
 await expect(link(page)).toBeHidden();await network(page,false);await network(page,true);
 // A failed request broke the sequence. Require three consistent fixes
 // spanning five seconds before presenting the manual action again.
 await fix(page,away,{seconds:10});await expect(retry(page)).toBeHidden();
 await fix(page,away,{seconds:13});await expect(retry(page)).toBeHidden();
 await fix(page,away,{seconds:15});await expect(retry(page)).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);await preserved(page,h);
});
test('réseau • premier départ hors connexion et fermeture sans envoi',async({page})=>{
 const h=await fixture(page);const count=h.calls.length;
 await page.context().setOffline(true);await open(page,{settings:false});
 await expect(link(page)).toContainText('connexion requise');await expect(run(page)).toBeDisabled();
 await page.locator('#guidanceClose').click();await page.context().setOffline(false);
 await expect(page.locator('#guidanceDialog')).toBeHidden();expect(await watches(page)).toBe(0);
 expect(h.calls).toHaveLength(count);await preserved(page,h);
});
test('réseau • schéma, affichage compact en paysage et texte agrandi',async({page},info)=>{
 const h=await live(page);await network(page,false);
 await page.setViewportSize({width:844,height:390});await expect(link(page)).toBeVisible();
 await capture(page,info,'reseau-paysage');await checkOverflow(page);await target44(pause(page));
 await reachable(pause(page),{scroll:false,focus:false});
 await expect(page.locator('#guidanceFallback')).toBeInViewport({ratio:.95});
 await enlargeText(page);await readingOverflow(page);await pause(page).click();await expect(run(page)).toBeVisible();
 expect(h.calls).toHaveLength(h.initial);await preserved(page,h);
});
