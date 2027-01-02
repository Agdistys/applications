import {test,expect} from '@playwright/test';
import {reply} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';
import {key,reverse,ids,card,row,setup,intact} from '../helpers/compared-stations.mjs';

const first=row('A',5.003,1.52),next=row('B',5.00301,1.69);
const article=(p,id='A')=>p.locator('#guidanceFuelCards article').filter({has:card(p,id)});
const consent=p=>p.locator('#fuelVariantConsent'),apply=p=>p.locator('#guidanceFuelApply');
const coverage=p=>p.locator('#guidanceFuelCoverage');
const dialog=p=>p.locator('#guidanceFuelDialog');
const back=p=>p.locator('#guidanceFuelBack');
async function shot(p,info,anchor,name){
 if(!['mobile-390','desktop-1440'].includes(info.project.name))return;
 await anchor.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await info.attach('autre-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
// An alternative saves 15 seconds but adds 20 m. The two routes share
// endpoints. Include the same deltas in totals, legs and steps.
function change(data,decide){
 const r=data.routes[0];if(r.legs.length!==2)return data;
 const id=r.legs[0].end.split(',')[0];
 const kind=decide(id);
 if(kind==='none'||kind==='unsnapped')return {code:kind==='none'?'NoRoute':'NoSegment'};
 const leg=r.legs.at(-1),step=leg.steps[1];
 const [distance,duration]=kind==='faster'?[20,-15]:kind==='shorter'?[-20,9]:[12,10];
 for(const part of [r,leg,step]){part.distance+=distance;part.duration+=duration}
 return data;
}
async function run(p,{rows=[first],decide=id=>id==='5.003'?'faster':'normal',limit,leaflet=false,replacement=false}={}){
 const record={count:0};
 const h=await setup(p,{rows,leaflet,replacement,configure:async page=>{
  await page.route('https://router.project-osrm.org/route/v1/driving/**',async request=>{
   record.count++;
   const json=change(reply(request.request().url()),decide);
   await request.fulfill({status:json.code==='NoSegment'?400:200,json});
  });
  if(limit){
   await page.locator('#guidanceFuelFilters summary').click();
   await page.locator('#guidanceFuelMax'+limit).fill('100');
  }
 }});
 h.record=record;h.lookups=record.count;return h;
}
async function unchanged(h){
 await intact(h);expect(h.record.count).toBe(h.lookups);
}
test('T19 • temps gagné et distance ajoutée, achat seul et comparaison explicite',async({page:p},info)=>{
 const h=await run(p);
 await expect(article(p)).toContainText('Hors classement');
 await expect(article(p)).toContainText('+20 m · −15 s');
 await expect(article(p)).toContainText('60,80 €');
 await expect(article(p)).not.toContainText('Achat + détour');
 await expect(article(p).locator('.badge')).toHaveCount(0);
 await expect(coverage(p)).toContainText('0 comparée');
 await expect(p.locator('#fuelEmpty')).toBeHidden();
 await article(p).locator('summary').first().click();await expect(article(p)).toContainText('ne peut pas être isolé');
 await article(p).locator('summary').first().click();
 await shot(p,info,article(p),'fiche');await card(p,'A').click();
 await expect(p.locator('#fuelRouteView')).toBeVisible();
 await expect(p.locator('#fuelRouteWith')).not.toBeEmpty();
 await expect(p.locator('#fuelRouteWithout')).not.toBeEmpty();
 await shot(p,info,p.locator('#fuelRouteView'),'traces');
 await expect(p.locator('#fuelAddAmount')).toContainText('Achat seul · 60,80 €');
 await expect(p.locator('#fuelAddDetour')).toContainText('Autre trajet · +20 m · −15 s');
 await expect(consent(p)).not.toBeChecked();await expect(apply(p)).toBeDisabled();
 await consent(p).check();await expect(apply(p)).toBeEnabled();
 await back(p).click();await card(p,'A').click();await expect(apply(p)).toBeDisabled();
 await checkOverflow(p);await unchanged(h);
});
test('T19 • plus court et plus lent, adoption explicite après nouveau calcul',async({page:p},info)=>{
 const h=await run(p,{decide:()=> 'shorter'});
 await expect(article(p)).toContainText('−20 m · +9 s');await card(p,'A').click();
 await consent(p).check();await shot(p,info,consent(p),'accord');await unchanged(h);
 await apply(p).click();await expect(dialog(p)).toBeHidden();
 await expect(p.locator('#guidanceTargetName')).toContainText('Aire A');
 expect(h.record.count).toBe(h.lookups+2);expect((await h.snapshot()).gets).toBe(2);expect(h.errors).toEqual([]);
});
test('CAL-04 • les limites en kilomètres et minutes ne valident pas un autre trajet',async({page:p})=>{
 const h=await run(p,{limit:'Km'});
 await expect(p.locator('#fuelEmptyNote')).toContainText('limite de détour');
 await expect(coverage(p)).toContainText('1 · autre trajet');
 await expect(article(p)).toHaveCount(0);await unchanged(h);
 await p.locator('#guidanceFuelMaxKm').fill('');await p.locator('#guidanceFuelMaxMin').fill('50');
 await p.locator('#guidanceFuelSearch').click();await expect(coverage(p)).toContainText('1 · autre trajet');
 await expect(article(p)).toHaveCount(0);expect(h.errors).toEqual([]);
});
test('T19 • hors classement même en tête par prix, carte et accès clavier',async({page:p},info)=>{
 const h=await run(p,{rows:[first,next],leaflet:true});
 expect(await ids(p)).toEqual(['B','A']);await expect(article(p,'B').locator('.badge')).toHaveCount(3);
 await key(p).selectOption('price');expect(await ids(p)).toEqual(['B','A']);
 await reverse(p).click();expect(await ids(p)).toEqual(['B','A']);
 await p.locator('#fuelVariantJump').press('Enter');await expect(article(p)).toBeFocused();
 await expect(p.locator('#guidanceFuelResultsTitle')).toContainText('1 station comparée · 1 hors classement');
 await checkAccessibility(p,info,'alternatives');
 const group=p.locator('#guidanceFuelMap .fuel-pin-group:not(.fuel-pin-hidden)');
 await group.press('Enter');const b=p.locator('[data-fuel-point=A]');
 await expect(b).toContainText('Autre trajet · +20 m · −15 s');await expect(b).not.toContainText('achat + détour');
 await b.click();await expect(consent(p)).toBeVisible();await unchanged(h);
});
test('CAL-04 • accès introuvable et autre trajet sont comptés séparément',async({page:p})=>{
 const h=await run(p,{rows:[first,next],decide:id=>id==='5.003'?'none':'faster'});
 await expect(coverage(p)).toContainText('1 · trajet introuvable');
 await expect(coverage(p)).toContainText('1 hors classement');
 expect(await ids(p)).toEqual(['B']);await unchanged(h);
});
test('CAL-04 • un détour devient un autre trajet à la confirmation',async({page:p})=>{
 let kind='normal';const h=await run(p,{decide:()=>kind});
 await card(p,'A').click();await expect(consent(p)).toBeHidden();kind='faster';
 await apply(p).click();await expect(p.locator('#fuelReviewStatus')).toContainText('Autre trajet proposé');
 await expect(consent(p)).not.toBeChecked();await expect(apply(p)).toBeDisabled();
 await expect(article(p).locator('.badge')).toHaveCount(0);
 expect((await h.snapshot()).watch).toBe(1);await consent(p).check();await apply(p).click();
 await expect(dialog(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('CAL-04 • limite stricte, changement détecté au dernier calcul',async({page:p})=>{
 let kind='normal';const h=await run(p,{limit:'Min',decide:()=>kind});
 await card(p,'A').click();kind='shorter';await apply(p).click();
 await expect(p.locator('#fuelReviewStatus')).toContainText('Limite de détour non vérifiable');
 await expect(p.locator('#fuelReviewRefresh')).toBeVisible();await expect(apply(p)).toBeHidden();
 await expect(article(p)).toHaveCount(0);await expect(p.locator('#fuelRouteView')).toBeHidden();
 expect((await h.snapshot()).watch).toBe(1);expect(h.errors).toEqual([]);
});
test('T19 • écarts modifiés, nouvel accord et expiration sans reprise',async({page:p})=>{
 let kind='shorter';const h=await run(p,{decide:()=>kind});
 await card(p,'A').click();await consent(p).check();kind='faster';await apply(p).click();
 await expect(p.locator('#fuelReviewStatus')).toContainText('Écart avec le trajet');
 await expect(consent(p)).not.toBeChecked();await expect(apply(p)).toBeDisabled();
 await p.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(p.locator('#guidanceFuelCards')).toBeEmpty();await expect(p.locator('#fuelReviewRefresh')).toBeVisible();
 await expect(consent(p)).toBeHidden();await expect(apply(p)).toBeHidden();
 expect((await h.snapshot()).watch).toBe(1);expect(h.errors).toEqual([]);
});
test('T19 • groupe suivant, sélection conservée et filtre local par adresse',async({page:p})=>{
 const rows=Array.from({length:22},(_,i)=>row('S'+i,5.0001+i*.0002,1.5));
 const h=await run(p,{rows,decide:id=>Number(id)<5.0002?'faster':'normal'});
 await card(p,'S0').click();await consent(p).check();await p.locator('#guidanceFuelMore').click();
 await expect(card(p,'S21')).toBeVisible();expect((await ids(p)).at(-1)).toBe('S0');
 await expect(consent(p)).toBeChecked();
 await p.locator('#fuelFindText').fill('Aire S0');expect(await ids(p)).toEqual(['S0']);
 await expect(p.locator('#fuelVariantJump')).toBeHidden();await expect(article(p,'S0')).toContainText('Hors classement');
 expect((await h.snapshot()).gets).toBe(1);expect(h.errors).toEqual([]);
});
test('lecture agrandie • deux propositions et consentement au clavier',async({page:p})=>{
 const h=await run(p,{rows:[first,next]});await enlargeText(p);await readingOverflow(p);
 await reachable(p.locator('#fuelVariantJump'));await p.locator('#fuelVariantJump').press('Enter');
 await card(p,'A').press('Enter');await readingOverflow(p);await reachable(consent(p));
 await consent(p).press('Space');await expect(apply(p)).toBeEnabled();await unchanged(h);
});
test('STA • un accès perdu à la confirmation ne conserve ni tracé ni badge',async({page:p})=>{
 let kind='faster';const h=await run(p,{decide:()=>kind});
 await card(p,'A').click();await consent(p).check();kind='unsnapped';await apply(p).click();
 await expect(p.locator('#fuelReviewStatus')).toContainText('Aucun trajet trouvé vers la station.');
 await expect(p.locator('#fuelReviewRefresh')).toBeVisible();await expect(consent(p)).toBeHidden();
 await expect(article(p)).toHaveCount(0);await expect(p.locator('#fuelRouteView')).toBeHidden();
 expect((await h.snapshot()).watch).toBe(1);expect(h.errors).toEqual([]);
});
test('STA • réponse NoSegment, station suivante et retour sans changer le guidage',async({page:p})=>{
 const h=await run(p,{rows:[first,next],decide:id=>id==='5.003'?'unsnapped':'normal'});
 await expect(coverage(p)).toContainText('1 · trajet introuvable');
 expect(await ids(p)).toEqual(['B']);await expect(article(p,'B').locator('.badge')).toHaveCount(3);
 await card(p,'B').click();await expect(consent(p)).toBeHidden();await expect(apply(p)).toBeEnabled();
 await back(p).click();await unchanged(h);
});
