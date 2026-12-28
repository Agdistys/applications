import {test,expect} from '@playwright/test';
import {fixture,reply,fix,watches} from '../helpers/navigation.mjs';
import {checkAccessibility,checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const time=(page,hhmmss)=>page.clock.setFixedTime(new Date('2026-09-17T'+hhmmss+'Z'));
async function route(page){
 await page.locator('#goBtn').click();
 await expect(page.locator('#status')).toContainText('Trajet prêt');
}
async function schedule(page){
 if(!await page.locator('#stationDeparture').isVisible())await page.locator('#routeSchedule summary').first().click();
}
const restore=page=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));

test('départ immédiat après attente, aperçu et guidage concordent au premier plan',async({page},info)=>{
 const {calls,errors}=await fixture(page);
 await time(page,'10:35:59');
 await route(page);
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-17T12:35');
 await expect(page.locator('#mapClock')).toHaveText('12:35');
 await expect(page.locator('#mapArrival')).toHaveText('Arrivée ≈ 12:37');
 await expect(page.locator('#tripTiming')).toContainText('12:37');
 const n=calls.length;
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#previewClock')).toContainText('12:37');
 await expect(page.locator('#guidanceStart')).toBeInViewport();
 expect(await watches(page)).toBe(0);
 await time(page,'10:40:00');await restore(page);
 await expect(page.locator('#previewClock')).toContainText('Départ à actualiser');
 await expect(page.locator('#previewClock')).toContainText('12:41');
 expect(calls).toHaveLength(n);
 await page.locator('#guidanceStart').click();
 await expect.poll(()=>watches(page)).toBe(1);
 await fix(page);
 await expect(page.locator('#guidanceArrival')).toHaveText('Arrivée 12:41');
 await checkOverflow(page);expect(errors).toEqual([]);
});

test('retour à la page, départ passé visible et actualisation sans nouveau calcul GPS',async({page},info)=>{
 const {calls,errors}=await fixture(page);
 const n=calls.length;
 await time(page,'10:35:00');await restore(page);
 await expect(page.locator('#mapArrival')).toHaveText('Départ à actualiser');
 await expect(page.locator('#departureNotice')).toBeVisible();
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-17T12:00');
 await page.locator('#departureNow').evaluate(e=>e.scrollIntoView({block:'center'}));
 await info.attach('depart-passe',{body:await page.screenshot(),contentType:'image/png'});
 await checkAccessibility(page,info,'depart-passe');
 await page.locator('#departureNow').click();
 await expect(page.locator('#summary')).toBeFocused();
 await expect(page.locator('#mapArrival')).toHaveText('Arrivée ≈ 12:36');
 await expect(page.locator('#departureNotice')).toBeHidden();
 await expect(page.locator('#tripTiming')).toContainText('12:36');
 expect(calls).toHaveLength(n);expect(await watches(page)).toBe(0);
 await time(page,'21:59:30');await route(page);
 await expect(page.locator('#mapArrival')).toHaveText('Arrivée ≈ 00:01 · 18/09');
 await enlargeText(page);await readingOverflow(page);
 expect(errors).toEqual([]);
});

test('départ manuel, heure limite et départ inconnu restent distincts',async({page})=>{
 const {errors,calls}=await fixture(page);
 await schedule(page);
 await page.locator('#stationDeparture').fill('2026-09-17T15:00');
 await page.locator('#routeArriveBy').fill('2026-09-17T15:03');
 await page.locator('#routeOnlyBefore').check();
 await time(page,'11:00:00');await route(page);
 await expect(page.locator('#stationDeparture')).toHaveValue('2026-09-17T15:00');
 await expect(page.locator('#mapArrival')).toHaveText('Arrivée ≈ 15:01');
 await page.locator('#guidanceOpen').click();
 await expect(page.locator('#previewClock')).toContainText('Départ prévu à 15:00');
 await expect(page.locator('#previewClock')).toContainText('13:01');
 await page.keyboard.press('Escape');
 await time(page,'13:05:00');await restore(page);
 await expect(page.locator('#departureNoticeText')).toHaveText('Départ prévu passé.');
 const n=calls.length;
 await page.locator('#departureNow').click();
 await expect(page.locator('#tripValidation')).toContainText('L’heure limite doit suivre le départ');
 await expect(page.locator('#routeArriveBy')).toHaveValue('2026-09-17T15:03');
 await expect(page.locator('#routeOnlyBefore')).toBeChecked();
 await expect(page.locator('#mapArrival')).toHaveText('Horaire à vérifier');
 expect(calls).toHaveLength(n);
 await page.locator('#stationDeparture').fill('');
 await route(page);
 await expect(page.locator('#stationDeparture')).toHaveValue('');
 await expect(page.locator('#mapArrival')).toHaveText('Arrivée inconnue');
 await expect(page.locator('#tripTiming')).toHaveAttribute('data-timing-state','unknown');
 expect(await watches(page)).toBe(0);expect(errors).toEqual([]);
});

test('une limite franchie pendant la réponse ne laisse pas un résultat utilisable',async({page})=>{
 const {control,errors}=await fixture(page);
 await schedule(page);
 await page.locator('#routeArriveBy').fill('2026-09-17T12:01');
 await page.locator('#routeOnlyBefore').check();
 control.reply=async r=>{await time(page,'10:01:01');await r.fulfill({json:reply(r.request().url())})};
 await page.locator('#goBtn').click();
 await expect(page.locator('#tripValidation')).toContainText('L’heure limite doit suivre le départ');
 await expect(page.locator('#guidanceOpen')).toBeHidden();
 await expect(page.locator('#summary')).toBeHidden();
 await expect(page.locator('#cancelTripBtn')).toBeHidden();
 await expect(page.locator('#goBtn')).toBeEnabled();
 expect(await watches(page)).toBe(0);expect(errors).toEqual([]);
});
