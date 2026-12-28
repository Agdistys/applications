import {test,expect} from '@playwright/test';
import {fixture,open,fix,start,watches,reply} from '../helpers/navigation.mjs';
import {point,trace,folds,crossing} from '../helpers/close-roads.mjs';
import {checkAccessibility,checkOverflow} from '../helpers/inspection.mjs';
async function session(page,offsets){
 const h=await fixture(page,{leaflet:true,routeReply:url=>({...reply(url),routes:[trace(offsets)]})});
 await open(page,{settings:false});
 await page.locator('#guidanceVoice').check();
 await page.locator('#guidanceStart').click();
 await expect.poll(()=>watches(page)).toBe(1);
 await fix(page,start);
 await expect(page.locator('#guidanceInstruction')).toContainText('Repère 1');
 return h;
}
async function silent(page){
 await expect(page.locator('#guidanceTripStats')).toBeHidden();
 await expect(page.locator('#guidanceArrow')).toHaveText('⌖');
 await expect(page.locator('#guidanceDistance')).toBeEmpty();
 await expect(page.locator('#guidanceArrival')).toBeEmpty();
 await expect(page.locator('#guidanceInstruction')).not.toContainText('Repère');
}
const audio=page=>page.evaluate(()=>gpsTest.spoken.map(v=>v.text));
test('croisement • silence au doute puis une seule reprise de la bonne consigne',async({page},info)=>{
 const h=await session(page,crossing);
 const calls=h.calls.length,initial=await audio(page),cancelled=await page.evaluate(()=>gpsTest.cancelled);
 expect(initial).toHaveLength(1);
 await fix(page,point(65,0),{seconds:10});
 await silent(page);
 await expect(page.locator('#guidanceStatus')).toContainText('Routes proches');
 expect(await page.evaluate(()=>gpsTest.cancelled)).toBeGreaterThan(cancelled);
 await checkAccessibility(page,info,'guidage-croisement');
 await checkOverflow(page);
 await page.screenshot({path:info.outputPath('croisement.png')});
 await fix(page,point(82,0),{seconds:11});
 await silent(page);
 await expect(page.locator('#guidanceStatus')).toContainText('Confirmation');
 await fix(page,point(102,0),{seconds:11});
 await silent(page);
 expect(await audio(page)).toEqual(initial);
 await fix(page,point(90,0),{seconds:12});
 await expect(page.locator('#guidanceInstruction')).toContainText('Repère 1');
 await expect(page.locator('#guidanceArrow')).toHaveText('↰');
 await expect(page.locator('#guidanceTripStats')).toBeVisible();
 await fix(page,point(91,0),{seconds:13});
 const spoken=await audio(page);
 expect(spoken).toHaveLength(2);expect(spoken[1]).toContain('Repère 1');
 expect(await watches(page)).toBe(1);
 expect(h.calls).toHaveLength(calls);
 expect(h.errors).toEqual([]);
 await page.screenshot({path:info.outputPath('reprise.png')});
});
test('branches proches • aucune annonce anticipée sur la voie de retour',async({page})=>{
 const h=await session(page,folds);
 const count=h.calls.length;
 for(const [t,x,y] of [[5,60,4],[6,64,5],[7,62,3]]){
  await fix(page,point(x,y),{seconds:t});
  await silent(page);
  await expect(page.locator('#guidanceStatus')).toContainText('Routes proches');
 }
 expect(await audio(page)).toHaveLength(1);
 expect(h.calls).toHaveLength(count);
 expect(h.errors).toEqual([]);
});
test('croisement • perte GPS ou pause invalide la première confirmation',async({page})=>{
 const h=await session(page,crossing);
 await fix(page,point(65,0),{seconds:10});
 await fix(page,point(82,0),{seconds:11});
 await fix(page,point(85,0),{seconds:12,accuracy:90});
 await fix(page,point(87,0),{seconds:13});
 await silent(page);
 await page.locator('#guidancePause').click();
 await page.locator('#guidanceStart').click();
 await expect.poll(()=>watches(page)).toBe(2);
 await fix(page,point(89,0),{seconds:14});
 await silent(page);
 await fix(page,point(91,0),{seconds:15});
 await expect(page.locator('#guidanceInstruction')).toContainText('Repère 1');
 expect(await audio(page)).toHaveLength(2);
 expect(h.errors).toEqual([]);
});
