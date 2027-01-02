import {test,expect} from '@playwright/test';
import {key,reverse,ids,card,snapshot,normal,row,setup,intact} from '../helpers/compared-stations.mjs';
import {profileKey,book,prepare,scope,list,pins} from '../helpers/known-stations.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const field=p=>p.locator('#fuelFindText');
const service=p=>p.locator('#fuelFindService');
const reset=p=>p.locator('#fuelFindReset');
const status=p=>p.locator('#fuelFindStatus');
function roads(){
 const [a,b,c]=normal();
 return [
  {...a,adresse:'4 rue de la Gare',ville:'Crèvecœur-sur-Drôme',cp:'26120',services_service:['Gonflage','Toilettes']},
  {...b,adresse:'Place du Lavage',ville:'Valence',cp:'26000',services_service:null},
  {...c,adresse:'Route de la Gare',ville:'Valence',cp:'26000',services_service:['Lavage','Gonflage']}
 ];
}
async function shot(page,info,name){
 await page.locator('#fuelFind').evaluate(el=>el.scrollIntoView({block:'start'}));
 await info.attach(name,{body:await page.screenshot(),contentType:'image/png'});
}
test('chercher • numéro exact, ville et adresse sans accents, sans nouveau calcul',async({page},info)=>{
 const h=await setup(page,{rows:roads()});
 const before=await snapshot(page);
 await expect(page.locator('#fuelMemory')).toBeHidden();
 await key(page).selectOption('price');await reverse(page).click();
 await field(page).fill('drome 26120 crévecoeur');
 expect(await ids(page)).toEqual(['A']);
 await field(page).fill('gare');expect(await ids(page)).toEqual(['A','C']);
 expect(await snapshot(page)).toEqual({A:before.A,C:before.C});
 await expect(list(page)).not.toContainText('Pompe');
 await expect(status(page)).toContainText('2 stations affichées sur 3');
 await field(page).fill('#3 valence');expect(await ids(page)).toEqual(['C']);
 await field(page).press('Enter');await expect(page.locator('#guidanceFuelResultsTitle')).toBeFocused();
 await expect(page.locator('#guidanceFuelChoice')).toBeHidden();
 await page.locator('#fuelFindJump').click();await expect(field(page)).toBeFocused();
 await field(page).fill('Gare');await reset(page).click();
 await expect(field(page)).toBeFocused();expect(await ids(page)).toEqual(['A','C','B']);
 expect(await snapshot(page)).toEqual(before);await intact(h);
});
test('chercher • service déclaré distinct du nom de rue et des informations manquantes',async({page},info)=>{
 const h=await setup(page,{rows:roads()});
 await field(page).fill('lavage');expect(await ids(page)).toEqual(['B','C']);
 await expect(list(page).locator('.fuel-find-hint')).toHaveText(['Service déclaré · Lavage']);
 await service(page).selectOption('Lavage');
 expect(await ids(page)).toEqual(['C']);await expect(status(page)).toContainText('Services non renseignés pour 1 station');
 await expect(list(page)).not.toContainText('Pompe');await expect(page.locator('#fuelCoverageInfo')).toBeVisible();
 await field(page).fill('valence');await shot(page,info,'service-local');await checkOverflow(page);
 await checkAccessibility(page,info,'filtrage-local');
 await field(page).fill('crevecoeur');await expect(list(page)).toBeEmpty();
 await expect(status(page)).toContainText('Aucun résultat');await expect(page.locator('#guidanceFuelResultsLink')).toBeHidden();
 await field(page).press('Escape');await expect(field(page)).toHaveValue('');await expect(service(page)).toHaveValue('');
 await expect(page.locator('#guidanceFuelDialog')).toBeVisible();expect(await ids(page)).toEqual(['A','B','C']);
 await intact(h);
});
test('chercher • carnet et favoris, groupe de repères puis retour au clavier sans requête',async({page},info)=>{
 const rows=roads();rows[1].geom=[45,5.00101];rows[2].geom=[45,5.00102];
 const h=await prepare(page,book(),{rows,leaflet:true});
 await expect(page.locator('#fuelMapNotice')).toHaveAttribute('data-state','missing');
 const sent=[];page.on('request',r=>sent.push(r.url()));
 await field(page).fill('routes');await expect(pins(page)).toHaveText('×2');
 expect(await ids(page)).toEqual(['B','C']);
 await expect(scope(page,'book')).toContainText('Carnet 2');await expect(scope(page,'stars')).toContainText('Favoris 1');
 await pins(page).click();await expect(page.locator('[data-fuel-point]')).toHaveCount(2);
 await page.keyboard.press('Escape');
 await field(page).fill('routes cafe');await expect(pins(page)).toHaveAttribute('data-fuel-pin','B');
 await scope(page,'stars').click();await expect(pins(page)).toHaveCount(0);await expect(list(page)).toBeEmpty();
 await expect(status(page)).toContainText('Voir « Toutes »');
 await scope(page,'book').click();await expect(pins(page)).toHaveText('2');
 await shot(page,info,'recherche-carte');
 await pins(page).press('Enter');await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Place du Lavage');
 await page.locator('#guidanceFuelBack').click();await expect(pins(page)).toBeFocused();
 await reset(page).click();await expect(scope(page,'book')).toHaveAttribute('aria-pressed','true');
 expect(await ids(page)).toEqual(['B','C']);await scope(page,'all').click();
 await expect(pins(page)).toHaveText('×3');await intact(h);expect(sent).toEqual([]);
});
test('chercher • proposition hors vue sans profil, retour puis effacement',async({page})=>{
 const h=await setup(page,{rows:roads()});
 await card(page,'A').click();await service(page).selectOption('Lavage');expect(await ids(page)).toEqual(['C']);
 await expect(page.locator('#fuelMemoryChoice')).toContainText('station 1');
 await page.locator('#fuelMemoryChoice').click();await expect(page.locator('#guidanceFuelChoiceTitle')).toBeFocused();
 await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Crèvecœur');
 await expect(page.locator('#guidanceFuelChoiceBody .fuel-find-hint')).toHaveCount(0);
 await page.locator('#guidanceFuelBack').click();await expect(field(page)).toBeFocused();
 await expect(service(page)).toHaveValue('Lavage');await reset(page).click();
 expect(await ids(page)).toEqual(['A','B','C']);await intact(h);
});
test('chercher • correspondance dans le groupe suivant uniquement après demande explicite',async({page})=>{
 const rows=Array.from({length:22},(_,i)=>row('S'+i,5.0001+i*.0002,1.90-i*.01));
 rows[21].ville='Étape Finale';
 const h=await setup(page,{rows});await field(page).fill('finale');
 await expect(list(page)).toBeEmpty();await expect(status(page)).toContainText('Aucun résultat');
 await expect(page.locator('#fuelCoverageTitle')).toContainText('2 à examiner');await intact(h);
 await page.locator('#guidanceFuelMore').click();
 await expect(card(page,'S21')).toBeEnabled();await expect(field(page)).toHaveValue('finale');
 await expect(list(page)).toContainText('Station 22');await expect(status(page)).toContainText('1 station affichée sur 22');
 expect((await h.snapshot()).gets).toBe(h.initial.gets);expect(h.count).toBe(h.initial.fuel);
 await reset(page).click();expect(await ids(page)).toHaveLength(22);expect(h.errors).toEqual([]);
});
test('chercher • les exclusions et la péremption de la comparaison restent prioritaires',async({page})=>{
 const rows=roads();rows[1].horaires_automate_24_24='Non';rows[2].e10_maj='2025-01-05T00:00:00Z';
 const h=await prepare(page,book(),{rows,strict:true});
 await field(page).fill('valence');await expect(list(page)).toBeEmpty();
 await expect(service(page).locator('option[value=Lavage]')).toHaveCount(0);
 await field(page).fill('toilettes');expect(await ids(page)).toEqual(['A']);
 await card(page,'A').click();await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(page.locator('#fuelFind')).toBeHidden();await expect(field(page)).toHaveValue('');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();await expect(page.locator('#fuelReviewRefresh')).toBeVisible();
 await intact(h);
});
test('chercher • conflit de profil, fin de dialogue et nouvelle recherche sans trace',async({page})=>{
 const h=await prepare(page,book(),{rows:roads()});
 await field(page).fill('pause cafe');expect(await ids(page)).toEqual(['B']);
 await page.evaluate(key=>{localStorage.removeItem(key);window.dispatchEvent(new StorageEvent('storage',{key}))},profileKey);
 await expect(field(page)).toHaveValue('');await expect(list(page)).not.toContainText('Pause café');
 await field(page).fill('valence');expect(await ids(page)).toEqual(['B','C']);
 await page.locator('#guidanceFuelClose').click();await expect(field(page)).toHaveValue('');
 await page.locator('#guidanceFuelOpen').click();await expect(page.locator('#fuelFind')).toBeHidden();
 await page.locator('#guidanceFuelSearch').click();await expect(field(page)).toBeEnabled();await expect(field(page)).toHaveValue('');
 expect(await ids(page)).toEqual(['A','B','C']);expect(h.errors).toEqual([]);
});
test('chercher • service absent, caractère spécial et réinitialisation aux nouveaux critères',async({page})=>{
 const rows=roads();for(const r of rows)r.services_service=null;
 const h=await setup(page,{rows});
 await expect(service(page)).toBeDisabled();await expect(service(page)).toContainText('Services non renseignés');
 await field(page).fill('<img src=x>');await expect(list(page)).toBeEmpty();await expect(status(page).locator('img')).toHaveCount(0);
 await field(page).fill('valence');expect(await ids(page)).toEqual(['B','C']);await intact(h);
 await page.locator('#guidanceFuelMode').selectOption('near');await expect(field(page)).toBeHidden();await expect(field(page)).toHaveValue('');
 await expect(list(page)).toBeEmpty();
});
test('chercher • remplacement explicite, filtres locaux sans changement du calcul',async({page})=>{
 const h=await prepare(page,book(),{rows:roads(),replacement:true});
 await field(page).fill('valence');await service(page).selectOption('Gonflage');expect(await ids(page)).toEqual(['C']);
 await card(page,'C').click();await expect(page.locator('#guidanceFuelApply')).toBeEnabled();await intact(h);
 await page.locator('#guidanceFuelApply').click();await expect(page.locator('#guidanceTargetName')).toContainText('Route de la Gare');
 await expect(field(page)).toHaveValue('');expect(h.errors).toEqual([]);
});
test('chercher • lisibilité doublée, commande tactile, long service et clavier',async({page},info)=>{
 const rows=roads(),name='Réparation <img src=x> '+('X'.repeat(60));rows[0].services_service.push(name);
 const h=await prepare(page,book(),{rows});await enlargeText(page);
 await field(page).fill('gare');await service(page).selectOption(name);
 await expect(list(page).locator('.fuel-find-hint')).toContainText(name);
 await expect(page.locator('#fuelFind img,#guidanceFuelCards img')).toHaveCount(0);
 for(const el of [page.locator('#fuelFindJump'),field(page),service(page),reset(page)]){await target44(el);await reachable(el)}
 await readingOverflow(page);await shot(page,info,'grande-recherche');
 if(page.viewportSize().width<500)await reset(page).tap();else await reset(page).press('Enter');
 await expect(field(page)).toBeFocused();await expect(field(page)).toHaveValue('');await intact(h);
});
