import {test, expect} from '@playwright/test';
import {fixture, begin, fix, offroute, reply, road, start, end, watches} from '../helpers/navigation.mjs';
import {checkOverflow, checkAccessibility} from '../helpers/inspection.mjs';

const away=[5.02,45.02], forward=[5.019,45.02], back=[5.001,45];
async function pending(page,{ign=false,station=null}={}){
 const h=await fixture(page,{ign,leaflet:true});
 if(station)await page.evaluate(({via,station})=>navTest.station(via,station),{via:road([start,station,end],ign?'ign':'osrm'),station});
 await begin(page);
 await page.locator('#guidanceVoice').check();
 await fix(page,start);
 const initial=h.calls.length;
 let release,done;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=r=>done=(async()=>{
  const status=await wait;
  await r.fulfill({status,json:status===200?reply(r.request().url()):{}}).catch(()=>{});
 })();
 await offroute(page);
 await expect.poll(()=>!!done).toBe(true);
 expect(h.calls).toHaveLength(initial+1);
 await expect(page.locator('#guidanceInstruction')).toHaveText('Recalcul en cours…');
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 return {...h,initial,finish:async(status=200)=>{
  release(status);await done;
  await expect(page.locator('#guidanceArrow')).not.toHaveText('…');
  expect(h.errors).toEqual([]);
  expect(await page.evaluate(()=>navTest.route())).toBe(h.before.route);
 }};
}

for(const status of [200,503])test('retour sur le tracé pendant le calcul, réponse '+status,async({page})=>{
 const h=await pending(page);
 await fix(page,back,{seconds:8});
 const immediate=await page.locator('#guidanceTripStats').isVisible();
 await h.finish(status);
 expect(immediate).toBe(true);
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await expect(page.locator('#guidanceStatus')).toContainText('Position suivie');
 await fix(page,[5.002,45],{seconds:12});
 await expect(page.locator('#guidanceKilometers')).toHaveText('0,8 km');
 expect(h.calls).toHaveLength(h.initial+1);
 expect(await watches(page)).toBe(1);
});

test('la position la plus récente commande la distance et la consigne dès réception',async({page},info)=>{
 const h=await pending(page);
 await fix(page,forward,{seconds:11});
 await fix(page,[5.02,45.021],{timestamp:Date.parse('2026-09-17T10:00:09Z')});
 await h.finish();
 await expect(page.locator('#guidanceSummary')).toContainText('budgets initiaux conservés');
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 await expect(page.locator('#guidanceDistance')).toHaveText('Dans 1,1 km');
 await expect(page.locator('#guidanceKilometers')).toHaveText('2,8 km');
 await checkOverflow(page);await page.screenshot({path:info.outputPath('recalcul-position-actuelle.png')});
 expect(h.calls).toHaveLength(h.initial+1);
});
test('position hors du nouveau tracé, aucune instruction et reprise volontaire',async({page},info)=>{
 const h=await pending(page);
 const count=await page.evaluate(()=>gpsTest.spoken.length);
 await fix(page,[5.02,45.021],{seconds:11});
 await h.finish();
 await expect(page.locator('#guidanceStatus')).toContainText('Recalcul impossible');
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(page.locator('#guidanceRecalculate')).toBeEnabled();
 // The action becomes available after failure and its word fits on one line.
 await expect(page.locator('#guidanceRecalculate')).toBeVisible();
 const lines=await page.locator('#guidanceRecalculate').evaluate(button=>{
  const label=button.firstChild,text=label.textContent,from=text.indexOf('Recalculer');
  const range=new Range();range.setStart(label,from);range.setEnd(label,from+'Recalculer'.length);
  return range.getClientRects().length;
 });
 expect(lines).toBe(1);
 expect(await page.evaluate(()=>gpsTest.spoken.length)).toBe(count);
 await checkOverflow(page);await checkAccessibility(page,info,'recalcul-ecarte');
 await expect(page.locator('#guidanceInstruction')).toHaveText('Trajet à recalculer');
 await page.screenshot({path:info.outputPath('recalcul-ecarte.png')});
 await fix(page,[5.02,45.021],{seconds:12});
 expect(h.calls).toHaveLength(h.initial+1);
 h.control.reply=null;await page.locator('#guidanceRecalculate').click();
 await expect(page.locator('#guidanceSummary')).toContainText('recalculé');
 expect(h.calls.at(-1)).toContain('5.02,45.021;');
 expect(h.calls).toHaveLength(h.initial+2);
});
for(const event of ['perte','imprécision'])test('GPS • '+event+' pendant le calcul, une ancienne réponse reste sans effet',async({page})=>{
 const h=await pending(page);
 if(event==='perte')await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:2}));
 else await fix(page,away,{seconds:8,accuracy:120});
 const message=await page.locator('#guidanceStatus').textContent();
 await fix(page,away,{seconds:10});
 await h.finish();
 expect(message).toMatch(/indisponible|imprécise/);
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await fix(page,back,{seconds:12});
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 expect(h.calls).toHaveLength(h.initial+1);
});
test('réponse périmée même si le GPS continue à transmettre',async({page})=>{
 const h=await pending(page);
 for(const seconds of [13,20,24])await fix(page,away,{seconds});
 await h.finish();
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(page.locator('#guidanceRecalculate')).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);
});
test('panne réseau avec arrêt et exclusion IGN, reprise explicite sans perdre les choix',async({page})=>{
 const h=await pending(page,{ign:true,station:[5.002,45.002]});
 await h.finish(503);
 await expect(page.locator('#guidanceStatus')).toContainText('Recalcul impossible');
 for(const seconds of [50,53,56])await fix(page,forward,{seconds});
 expect(h.calls).toHaveLength(h.initial+1);
 h.control.reply=null;await page.locator('#guidanceRecalculate').click();
 await expect(page.locator('#guidanceSummary')).toContainText('recalculé');
 expect(h.calls).toHaveLength(h.initial+2);
 for(const url of h.calls.slice(-2)){
  const query=new URL(url).searchParams;
  expect(query.get('constraints')).toContain('autoroute');
  expect(query.get('intermediates')).toBe('5.002,45.002');
 }
 expect(new URL(h.calls.at(-1)).searchParams.get('start')).toBe('5.019,45.02');
 expect(await watches(page)).toBe(1);
});
test('pause pendant un recalcul, reprise sans hériter de la réponse',async({page})=>{
 const h=await pending(page);
 await page.locator('#guidancePause').click();
 await h.finish();
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await page.locator('#guidanceStart').click();
 await fix(page,back,{seconds:9});
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 expect(await watches(page)).toBe(2);
 expect(h.calls).toHaveLength(h.initial+1);
});
test('absence prolongée de GPS, aucune réutilisation de la position précédente',async({page})=>{
 const h=await pending(page);
 await page.clock.setFixedTime(new Date('2026-09-17T10:00:24Z'));
 await expect(page.locator('#guidanceStatus')).toContainText('trop ancienne');
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await h.finish();
 await expect(page.locator('#guidanceSummary')).not.toContainText('recalculé');
 await fix(page,forward,{seconds:26});
 await expect(page.locator('#guidanceRecalculate')).toBeVisible();
 await fix(page,back,{seconds:27});
 await expect(page.locator('#guidanceRecalculate')).toBeHidden();
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 expect(h.calls).toHaveLength(h.initial+1);
});
