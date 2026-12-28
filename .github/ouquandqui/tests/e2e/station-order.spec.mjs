import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,watches,reply} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const key=page=>page.locator('#fuelOrderKey');
const reverse=page=>page.locator('#fuelOrderReverse');
const reset=page=>page.locator('#fuelOrderReset');
const ids=page=>page.locator('[data-guidance-station]').evaluateAll(els=>els.map(e=>e.dataset.guidanceStation));
const card=(page,id)=>page.locator('[data-guidance-station="'+id+'"]');
const search=page=>page.locator('#guidanceFuelSearch').click();
const snapshot=page=>page.locator('#guidanceFuelCards article').evaluateAll(cards=>Object.fromEntries(cards.map(c=>[
 c.querySelector('button').dataset.guidanceStation,[c.querySelector('strong').innerText,c.querySelector('.badges').textContent]
])));
function row(id,lon,price){
 return {id,adresse:'Aire '+id,ville:'Test',cp:'38000',geom:[45,lon],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']};
}
const normal=()=>[row('A',5.001,1.65),row('B',5.002,1.42),row('C',5.004,1.54)];
async function setup(page,{leaflet=false,mode='soon',replacement=false,rows=normal(),strict=false}={}){
 const h=await fixture(page,{leaflet,routeReply:url=>{
  const data=reply(url),rt=data.routes[0];
  if(rt.legs.length===2){
   const seconds=rt.legs[0].end==='5.001,45'?120:rt.legs[0].end==='5.002,45'?240:60;
   rt.duration+=seconds;rt.legs[1].duration+=seconds;rt.legs[1].steps[0].duration+=seconds;
  }
  return data;
 }});
 h.count=0;h.rows=rows;
 await page.route('https://data.economie.gouv.fr/**',r=>{h.count++;return r.fulfill({json:{total_count:h.rows.length,results:h.rows}})});
 await page.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 await begin(page);await fix(page,start);
 await page.locator('#guidanceFuelOpen').click();
 await page.locator('#guidanceFuelMode').selectOption(mode);
 if(strict){
  await page.locator('#guidanceFuelFilters summary').click();
  await page.locator('#guidanceFuelOpening').selectOption('compatible');
 }
 await search(page);
 await expect(page.locator('#guidanceFuelSearch')).toBeEnabled({timeout:26000});
 if(replacement){
  await card(page,'A').click();await page.locator('#guidanceFuelApply').click();
  await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
  await fix(page,start,{seconds:2});await page.locator('#guidancePause').click();
  await page.locator('#guidanceFuelOpen').click();
  await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');await search(page);
  await expect(page.locator('#guidanceFuelSearch')).toBeEnabled();
 }
 h.snapshot=async()=>({calls:h.calls.length,fuel:h.count,...await page.evaluate(()=>({gets:gpsTest.gets,watch:gpsTest.watches.length,storage:JSON.stringify({...localStorage}),route:navTest.route()}))});
 h.initial=await h.snapshot();
 return h;
}
async function intact(h){
 expect(await h.snapshot()).toEqual(h.initial);expect(h.errors).toEqual([]);
}
test('tri • prix, distance, coût et minutes, retour au conseil et maintien des détails',async({page},info)=>{
 const h=await setup(page);
 await page.locator('#guidanceFuelResultsLink').click();
 await expect(key(page)).toHaveValue('distanceFromStart');
 expect(await ids(page)).toEqual(['A','B','C']);
 const before=await snapshot(page);
 await page.locator('#guidanceFuelCards [data-guidance-info=A] summary').click();
 await key(page).selectOption('price');
 expect(await ids(page)).toEqual(['B','C','A']);
 await reverse(page).click();await expect(reverse(page)).toContainText('Décroissant');
 expect(await ids(page)).toEqual(['A','C','B']);
 await key(page).selectOption('extraMin');
 expect(await ids(page)).toEqual(['C','A','B']);
 await key(page).selectOption('real');
 expect(await ids(page)).toEqual(['B','C','A']);
 await expect(page.locator('#guidanceFuelCards [data-guidance-info=A]')).toHaveAttribute('open','');
 expect(await snapshot(page)).toEqual(before);
 await page.locator('#guidanceFuelResultsLink').click();
 await info.attach('tri-prix',{body:await page.screenshot(),contentType:'image/png'});
 await checkOverflow(page);await checkAccessibility(page,info,'tri-stations');
 await reset(page).click();await expect(key(page)).toBeFocused();
 await expect(key(page)).toHaveValue('distanceFromStart');await expect(reset(page)).toBeHidden();
 expect(await ids(page)).toEqual(['A','B','C']);await intact(h);
});
test('tri • le groupe et le zoom restent stables, retour à la même fiche par numéro',async({page})=>{
 const h=await setup(page,{leaflet:true,rows:[row('A',5.003,1.72),row('B',5.00301,1.53)]});
 const group=page.locator('#guidanceFuelMap .fuel-pin-group:not(.fuel-pin-hidden)');
 await expect(group).toHaveText('×2');
 await page.locator('#guidanceFuelMap .leaflet-control-zoom-in').click();
 await expect(page.locator('#guidanceFuelMap .leaflet-zoom-anim')).toHaveCount(0);
 const pin=await group.elementHandle();
 await key(page).selectOption('price');
 expect(await ids(page)).toEqual(['B','A']);
 expect(await pin.evaluate(el=>el.isConnected)).toBe(true);
 await group.press('Enter');await page.locator('[data-fuel-point=B]').click();
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire B');
 await page.locator('#guidanceFuelBack').click();
 await expect(page.locator('[data-fuel-point=B]')).toBeFocused();
 await page.keyboard.press('Escape');
 await card(page,'B').click();await page.locator('#guidanceFuelBack').click();
 await expect(card(page,'B')).toBeFocused();await intact(h);
});
test('tri • remplacer la prochaine station sans perdre le choix après inversion',async({page},info)=>{
 const h=await setup(page,{replacement:true});
 expect(await ids(page)).toEqual(['B','C']);
 await card(page,'B').click();
 await reverse(page).click();
 expect(await ids(page)).toEqual(['C','B']);
 await expect(page.locator('#fuelOrderChoice')).toContainText('station 1');
 await page.locator('#guidanceFuelResultsLink').click();
 await info.attach('tri-choix',{body:await page.screenshot(),contentType:'image/png'});
 await page.locator('#fuelOrderChoice').click();
 await expect(page.locator('#guidanceFuelChoiceTitle')).toBeFocused();
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire B');
 await intact(h);await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire B');
 expect(await watches(page)).toBe(3);expect(h.errors).toEqual([]);
});
test('tri • conseils sans doublons, stations ex æquo et lien vers la bonne fiche',async({page},info)=>{
 const h=await setup(page,{mode:'near',rows:[...normal(),row('D',5.0042,1.42)]});
 await expect(key(page)).toHaveValue('real');
 expect(await ids(page)).toEqual(['B','D','C','A']);
 await reverse(page).click();expect(await ids(page)).toEqual(['A','C','B','D']);
 await page.locator('#fuelOrderLeaders summary').click();
 const shortcut=page.locator('[data-order-station=D]');
 await expect(shortcut).toHaveCount(1);
 await expect(shortcut).toContainText('Compromis');await expect(shortcut).toContainText('Pompe');await expect(shortcut).toContainText('Rapide');
 await expect(page.locator('[data-order-station=A]')).toHaveCount(0);
 await expect(page.locator('#guidanceFuelCards article')).toHaveCount(4);
 await checkAccessibility(page,info,'tri-ex-aequo');
 await shortcut.press('Enter');
 await expect(page.locator('#guidanceFuelCards article:focus')).toContainText('Aire D');
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await page.locator('#fuelOrderBack').click();
 await expect(page.locator('#guidanceFuelResultsTitle')).toBeFocused();
 await reset(page).click();expect(await ids(page)).toEqual(['B','D','C','A']);await intact(h);
});
test('tri • les stations suivantes entrent dans le même classement, le choix reste valable',async({page})=>{
 const rows=Array.from({length:22},(_,i)=>row('S'+i,5.0001+i*.0002,1.90-i*.01));
 const h=await setup(page,{rows});
 await expect(page.locator('[data-guidance-station]')).toHaveCount(20);
 await key(page).selectOption('price');
 expect((await ids(page))[0]).toBe('S19');
 await card(page,'S10').click();
 const before=await snapshot(page);
 await page.locator('#guidanceFuelMore').click();
 await expect(page.locator('[data-guidance-station]')).toHaveCount(22);
 expect(await ids(page)).toEqual(rows.map(s=>s.id).reverse());
 const after=await snapshot(page);
 for(const id of Object.keys(before))expect(after[id][0]).toBe(before[id][0]);
 expect(after.S21[1]).toContain('Pompe');expect(after.S19[1]).not.toContain('Pompe');
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire S10');
 await expect(page.locator('#guidanceFuelApply')).toBeEnabled();
 expect((await h.snapshot()).gets).toBe(h.initial.gets);
 expect(h.count).toBe(h.initial.fuel);expect(h.errors).toEqual([]);
 await reverse(page).click();expect(await ids(page)).toEqual(rows.map(s=>s.id));
 await page.locator('#guidanceFuelApply').click();
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire S10');
});
test('tri • les filtres stricts et la limite de cinq minutes priment sur le classement',async({page})=>{
 const rows=normal();rows[1].horaires_automate_24_24='Non';
 const h=await setup(page,{rows,strict:true});
 await key(page).selectOption('price');expect(await ids(page)).toEqual(['C','A']);
 await card(page,'C').click();
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(page.locator('#fuelOrder')).toBeHidden();await expect(page.locator('#fuelOrderBack')).toBeHidden();
 await expect(page.locator('#guidanceFuelCards')).toBeEmpty();
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await intact(h);
 await page.locator('#fuelReviewRefresh').click();
 await expect(key(page)).toBeVisible();await expect(key(page)).toHaveValue('price');
 expect(await ids(page)).toEqual(['C','A']);
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();expect(h.errors).toEqual([]);
});
test('tri • modifier les critères, fermer puis rouvrir sans mémoriser le tri ponctuel',async({page})=>{
 const h=await setup(page);
 await key(page).selectOption('price');await reverse(page).click();
 await page.locator('#guidanceFuelMode').selectOption('near');
 await expect(page.locator('#fuelOrder')).toBeHidden();await intact(h);
 h.rows=[normal()[0]];await search(page);await expect(card(page,'A')).toBeVisible();
 await expect(page.locator('#fuelOrder')).toBeHidden();
 h.rows=normal();await search(page);await expect(key(page)).toHaveValue('real');
 await expect(reset(page)).toBeHidden();
 await reverse(page).click();await page.locator('#guidanceFuelClose').click();
 await page.locator('#guidanceFuelOpen').click();await search(page);
 await expect(key(page)).toHaveValue('distanceFromStart');await expect(reset(page)).toBeHidden();
 expect((await h.snapshot()).storage).toBe(h.initial.storage);expect(h.errors).toEqual([]);
});
test('tri • navigation au clavier et texte agrandi, sans carte',async({page},info)=>{
 const h=await setup(page);
 await enlargeText(page);
 await page.locator('#guidanceFuelResultsLink').click();
 await key(page).selectOption('extraMin');await reverse(page).press('Space');
 await expect(reverse(page)).toContainText('Décroissant');
 await page.locator('#fuelOrderLeaders summary').press('Enter');
 for(const el of [key(page),reverse(page),reset(page),page.locator('[data-order-station]').first()]){
  await target44(el);await reachable(el);
 }
 await readingOverflow(page);await checkOverflow(page);
 await key(page).evaluate(el=>el.scrollIntoView({block:'center'}));
 await info.attach('tri-lecture',{body:await page.screenshot(),contentType:'image/png'});await intact(h);
});
