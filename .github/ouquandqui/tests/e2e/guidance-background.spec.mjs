import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,road,start,end,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {target44} from '../helpers/reading-layout.mjs';

const tileSvg='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#dde2d8"/></svg>';
const status=page=>page.locator('#guidanceMapNotice');
const retry=page=>page.locator('#guidanceRetryMap');
const pin=page=>page.locator('#guidanceDialog .guidance-location');
const voice=page=>page.evaluate(()=>gpsTest.spoken.length);
async function setup(page,mode='failure',{station=false,leaflet=true}={}){
 const h=await fixture(page,{leaflet});
 const bg={mode,hits:0,pending:[]};
 await page.route('https://tile.openstreetmap.org/**',async request=>{
  bg.hits++;
  const [x,y]=new URL(request.request().url()).pathname.split('/').slice(-2).map(s=>parseInt(s));
  const ok=bg.mode==='success'||bg.mode==='partial'&&(x+y)%2===0;
  if(bg.mode==='slow')await new Promise(resolve=>bg.pending.push(resolve));
  await request.fulfill(ok?{contentType:'image/svg+xml',body:tileSvg}:{status:503,body:''}).catch(()=>{});
 });
 if(station){
  const at=[5.002,45.003];
  await page.evaluate(({route,at})=>navTest.station(route,at),{route:road([start,at,end]),at});
 }
 await begin(page);await page.locator('#guidanceVoice').check();await fix(page,start);
 return {bg,h,count:h.calls.length};
}
async function stable(page,{h,count}){
 expect(await watches(page)).toBe(1);
 expect(h.calls).toHaveLength(count);expect(h.errors).toEqual([]);
 expect(await page.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
test('fond absent • suivi sans relances, schéma puis retour explicite, station conservée',async({page},info)=>{
 const ctx=await setup(page,'failure',{station:true});
 await expect(status(page)).toHaveAttribute('data-state','missing');
 await expect(status(page)).toContainText('Sans fond de carte');
 await expect(page.locator('#guidanceMap .leaflet-tile')).toHaveCount(0);
 await expect(pin(page)).toHaveAttribute('data-mode','route');
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 const n=ctx.bg.hits,spoken=await voice(page);expect(n).toBeGreaterThan(0);
 await checkOverflow(page);await checkAccessibility(page,info,'fond-absent');
 await target44(retry(page));await target44(page.locator('#guidanceSketch'));
 await page.screenshot({path:info.outputPath('fond-absent.png')});
 await page.locator('#guidanceSketch').click();
 await expect(page.locator('#guidanceMap')).toBeHidden();
 await expect(page.locator('#guidanceFallback .guidance-waypoint')).toHaveCount(2);
 await expect(page.locator('#guidanceFallback svg')).toHaveAttribute('aria-label',/Position sur le trajet/);
 await expect(status(page)).toContainText('Schéma sans fond de carte');
 await page.screenshot({path:info.outputPath('schema.png')});
 expect(await voice(page)).toBe(spoken);
 await fix(page,[5.00025,45],{seconds:3});
 expect(ctx.bg.hits).toBe(n);
 ctx.bg.mode='success';await retry(page).click();
 await expect(status(page)).toBeHidden();
 await expect(page.locator('#guidanceMap .leaflet-tile-loaded').first()).toBeVisible();
 await expect(page.locator('#guidanceFallback svg')).toHaveCount(0);
 await expect(page.locator('#guidanceMap .guidance-waypoint')).toHaveCount(2);
 await expect(pin(page)).toHaveCount(1);expect(ctx.bg.hits).toBeGreaterThan(n);
 await stable(page,ctx);
});

test('fond partiel • un nouvel essai charge la carte sans bouger le cadrage manuel',async({page},info)=>{
 const ctx=await setup(page,'partial');
 await expect(status(page)).toHaveAttribute('data-state','partial');
 await expect(page.locator('#guidanceMap .leaflet-tile-loaded').first()).toBeVisible();
 const zoom=await page.evaluate(()=>navTest.camera()[2]);
 await page.locator('#guidanceMap .leaflet-control-zoom-out').click();
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>navTest.camera()[2])).toBe(zoom-1);
 await expect(status(page)).toHaveAttribute('data-state','partial');
 await page.screenshot({path:info.outputPath('partiel.png')});
 const before=await page.evaluate(()=>navTest.camera());
 ctx.bg.mode='success';await retry(page).click();
 await expect(status(page)).toBeHidden();
 await fix(page,[5.001,45],{seconds:7});
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 const after=await page.evaluate(()=>navTest.camera());
 expect(after[0]).toBeCloseTo(before[0],4);expect(after[1]).toBeCloseTo(before[1],4);expect(after[2]).toBe(before[2]);
 await stable(page,ctx);
});

test('fond en panne • le recentrage manuel et les commandes GPS restent indépendants',async({page})=>{
 const ctx=await setup(page);
 await expect(status(page)).toHaveAttribute('data-state','missing');
 const sent=ctx.bg.hits;
 const zoom=await page.evaluate(()=>navTest.camera()[2]);
 await page.locator('#guidanceMap .leaflet-control-zoom-out').click();
 await expect.poll(()=>page.evaluate(()=>navTest.camera()[2])).toBe(zoom-1);
 await page.locator('#guidanceSketch').click();
 await fix(page,[5.001,45],{seconds:8});
 expect(ctx.bg.hits).toBe(sent);
 await retry(page).click();
 await expect(status(page)).toHaveAttribute('data-state','missing');
 expect(await page.evaluate(()=>navTest.camera()[2])).toBe(zoom-1);
 await expect(page.locator('#guidanceFollow')).toBeVisible();
 const attempts=ctx.bg.hits;
 await page.locator('#guidanceFollow').click();
 await expect(page.locator('#guidanceFollow')).toBeHidden();
 await fix(page,[5.002,45],{seconds:14});
 await expect(pin(page)).toHaveAttribute('data-mode','route');
 await fix(page,[5.002,45],{seconds:15,accuracy:85});
 await expect(pin(page)).toHaveCount(0);
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(status(page)).toHaveAttribute('data-state','missing');
 expect(ctx.bg.hits).toBe(attempts);
 await page.locator('#guidancePause').click();
 ctx.bg.mode='success';await retry(page).click();
 await expect(status(page)).toBeHidden();
 await expect(page.locator('#guidanceInstruction')).toHaveText('Guidage en pause');
 await expect(pin(page)).toHaveCount(0);await stable(page,ctx);
});

test('schéma sans bibliothèque cartographique • état nommé et signal perdu',async({page})=>{
 const ctx=await setup(page,'failure',{leaflet:false});
 await expect(status(page)).toContainText('Schéma sans fond de carte');
 await expect(retry(page)).toBeHidden();
 await expect(pin(page)).toHaveAttribute('data-mode','route');
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:2}));
 await expect(pin(page)).toHaveCount(0);
 await expect(page.locator('#guidanceFallback svg')).toBeVisible();
 await stable(page,ctx);
});

test('réponses tardives • fermeture en plein chargement puis nouveau guidage',async({page})=>{
 const {bg,h}=await setup(page,'slow');
 await expect.poll(()=>bg.pending.length).toBeGreaterThan(0);
 await page.locator('#guidanceClose').click();
 bg.mode='success';
 await open(page,{settings:false});await page.locator('#guidanceStart').click();
 await expect.poll(()=>watches(page)).toBe(2);await fix(page,start);
 await expect(page.locator('#guidanceMap .leaflet-tile-loaded').first()).toBeVisible();
 for(const resolve of bg.pending)resolve();
 await expect(status(page)).toHaveAttribute('data-state','ready');
 await expect(status(page)).toBeHidden();
 await expect(pin(page)).toHaveCount(1);expect(h.errors).toEqual([]);
});

test('panne après affichage • le trajet reste visible pendant une relance volontaire lente',async({page})=>{
 const ctx=await setup(page,'success');
 await expect(status(page)).toHaveAttribute('data-state','ready');
 ctx.bg.mode='failure';
 await page.locator('#guidanceMap .leaflet-control-zoom-out').click();
 await expect(status(page)).toHaveAttribute('data-state','missing');
 ctx.bg.mode='slow';
 await retry(page).click();
 await expect(retry(page)).toBeDisabled();
 await expect(page.locator('#guidanceMapMessage')).toContainText('Chargement');
 await fix(page,[5.001,45],{seconds:8});
 await expect(pin(page)).toHaveAttribute('data-mode','route');
 await expect(page.locator('#guidanceDistance')).toContainText('310 m');
 await expect(status(page)).toHaveAttribute('data-state','missing',{timeout:14000});
 await expect(retry(page)).toBeEnabled();
 ctx.bg.mode='success';
 for(const resolve of ctx.bg.pending)resolve();
 await retry(page).click();
 await expect(status(page)).toHaveAttribute('data-state','ready');
 await stable(page,ctx);
});
