import {test,expect} from '@playwright/test';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {fixture,begin,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
const app='/applications/ouquandqui/';
async function setup(page){
 await mockDragonRoute(page);
 await page.addInitScript(()=>{
  window.trialProbe={gps:0,sends:0};
  for(const name of ['watchPosition','getCurrentPosition'])Object.defineProperty(navigator.geolocation,name,{value:()=>{trialProbe.gps++;throw Error('GPS inattendu')}});
  Object.defineProperty(navigator,'sendBeacon',{value:()=>{trialProbe.sends++;return false}});
 });
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(app);
 await page.locator('#roadInfoBtn').click();
 await expect(page.locator('#roadInfoDialog')).toBeVisible();
 return errors;
}
async function choose(page,type='animal',point='bridge',direction='forward'){
 await page.locator('#roadTrialTypes input[value="'+type+'"]').check();
 await page.locator('#roadTrialPositions input[value="'+point+'"]').check();
 await page.locator('#roadTrialDirection').selectOption(direction);
}
async function noScroll(page){
 await checkOverflow(page);
 expect(await page.locator('#roadInfoDialog').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
}
test('essai privé, formulaire explicite, lecture par sens et retrait',async({page},info)=>{
 const errors=await setup(page);
 const calls=[];
 page.on('request',r=>calls.push(r.url()));
 const saved=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));
 await page.locator('#roadTrialOpen').click();
 await expect(page.locator('#roadInfoMain')).toBeHidden();
 await expect(page.locator('#roadTrial')).toContainText('Aucun envoi');
 await page.locator('#roadTrialSubmit').click();
 await expect(page.locator('#roadTrialForm')).toBeVisible();
 await choose(page);
 await expect(page.locator('#roadTrialReview')).toContainText('Animal · Pont · Entrée → Sortie · 1 min');
 await noScroll(page);

 await page.screenshot({path:info.outputPath('essai.png')});
 await page.locator('#roadTrialSubmit').click();
 const list=page.locator('#roadTrialList');
 await expect(list.locator('article')).toHaveCount(1);
 await expect(list.locator('time')).toHaveCount(2);
 await expect(list).toContainText('Simulation');
 await page.locator('#roadTrialFilter').selectOption('reverse');
 await expect(list).toContainText('Aucun essai dans ce sens');
 await page.locator('#roadTrialFilter').selectOption('forward');
 await expect(list).toContainText('Animal');
 await expect(list.locator('button')).toHaveCount(0);
 await page.locator('#roadTrialFilter').selectOption('all');

 await noScroll(page);
 await page.screenshot({path:info.outputPath('liste.png')});
 await page.locator('#roadTrialBack').click();
 await expect(page.locator('#roadInfoDialog nav a')).toHaveCount(2);
 await expect(page.locator('#roadTrialOpen')).toContainText('(1)');
 await page.keyboard.press('Escape');
 await expect(page.locator('#roadInfoBtn')).toBeFocused();
 await page.locator('#roadInfoBtn').click();
 await page.locator('#roadTrialOpen').click();
 await list.locator('button').click();
 await expect(list).toContainText('Aucun essai en cours');
 expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).toEqual(saved);
 expect(await page.evaluate(()=>trialProbe)).toEqual({gps:0,sends:0});
 expect(calls).toEqual([]);expect(errors).toEqual([]);
});
test('les essais expirent, les doublons et les brouillons ne créent rien',async({page})=>{
 await setup(page);
 await page.locator('#roadTrialOpen').click();
 await choose(page,'animal','entry','both');
 await page.locator('#roadTrialSubmit').click();
 const list=page.locator('#roadTrialList');
 await page.locator('#roadTrialNew').click();
 await choose(page,'animal','entry','reverse');
 await page.locator('#roadTrialSubmit').click();
 await expect(page.locator('#roadTrialStatus')).toContainText('déjà signalé');
 await page.locator('#roadTrialCancel').click();
 await expect(list.locator('article')).toHaveCount(1);
 await page.locator('#roadTrialNew').click();
 await choose(page,'works','exit','both');
 await page.locator('#roadTrialSubmit').click();
 await expect(list.locator('article')).toHaveCount(2);
 await page.clock.setFixedTime(new Date('2026-09-17T10:01:00Z'));
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(list.locator('article')).toHaveCount(1);
 await expect(list).toContainText('Travaux');
 await expect(page.locator('#roadTrialStatus')).toContainText('expiré');
 await page.reload();
 await page.locator('#roadInfoBtn').click();
 await expect(page.locator('#roadTrialOpen')).toHaveText('Essayer un signalement');
});
test('abandon au clavier, réouverture et lecture avec texte agrandi',async({page})=>{
 await setup(page);
 await page.locator('#roadTrialOpen').click();
 await choose(page,'surface','bridge','both');
 await page.keyboard.press('Escape');
 await page.locator('#roadInfoBtn').click();
 await page.locator('#roadTrialOpen').click();
 await expect(page.locator('#roadTrialForm input:checked')).toHaveCount(0);
 await expect(page.locator('#roadTrialDirection')).toHaveValue('');
 await page.addStyleTag({content:'html {font-size:200%!important}'});
 await noScroll(page);
 await page.locator('#roadTrialBack').click();
 await expect(page.locator('#roadTrialOpen')).toBeFocused();
});
test('aucun essai fictif dans le guidage, aucune interruption du GPS',async({page})=>{
 const h=await fixture(page);
 await page.locator('#roadInfoBtn').click();
 await page.locator('#roadTrialOpen').click();
 await choose(page);
 await page.locator('#roadTrialSubmit').click();
 await page.keyboard.press('Escape');
 await begin(page);await fix(page,start);
 const calls=h.calls.length;
 await page.locator('#guidanceMoreButton').click();
 await page.locator('#guidanceRoadInfo').click();
 await expect(page.locator('#roadTrialOpen')).toBeHidden();
 await expect(page.locator('#roadTrialUnavailable')).toBeVisible();
 await expect(page.locator('#roadTrial')).toBeHidden();
 await expect(page.locator('#roadInfoDialog nav a')).toHaveCount(2);
 await page.keyboard.press('Escape');
 await expect(page.locator('#guidanceRoadInfo')).toBeFocused();
 await expect(page.locator('#guidanceDialog')).toBeVisible();
 expect(h.calls).toHaveLength(calls);
 expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>gpsTest.cleared)).toEqual([]);
 expect(h.errors).toEqual([]);
});

// Keep the accessibility scanner's own stylesheet requests out of the network audit.
test('accessibilité du formulaire et de la liste des essais',async({page},info)=>{
 await setup(page);
 await page.locator('#roadTrialOpen').click();
 await choose(page,'collision','exit','both');
 await checkAccessibility(page,info,'signalement-formulaire');
 await page.locator('#roadTrialSubmit').click();
 await checkAccessibility(page,info,'signalement-liste');
});
test('expiration automatique au premier plan, sans action ni réouverture',async({page})=>{
 await page.clock.install({time:new Date('2026-09-17T10:00:00Z')});
 await mockDragonRoute(page,{freeze:false});
 await page.goto(app);
 await page.locator('#roadInfoBtn').click();
 await page.locator('#roadTrialOpen').click();
 await choose(page);
 await page.locator('#roadTrialSubmit').click();
 await expect(page.locator('#roadTrialList article')).toHaveCount(1);
 await page.clock.fastForward(61000);
 await expect(page.locator('#roadTrialList article')).toHaveCount(0);
 await expect(page.locator('#roadTrialStatus')).toContainText('expiré');
});
