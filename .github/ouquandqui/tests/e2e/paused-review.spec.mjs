import {test,expect} from '@playwright/test';
import {setup,intact,search,row,ids,card} from '../helpers/compared-stations.mjs';
import {prepare,book,scope} from '../helpers/known-stations.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const A=row('A',5.001,1.75);
const B={...row('B',5.002,1.12),horaires_automate_24_24:null,services_service:[]};
const C={...row('C',5.003,1.25),services_service:['Eau']};
const D={...row('D',5.004,1.4),services_service:[],horaires_automate_24_24:'Non',
 horaires:JSON.stringify({jour:[{'@id':'3','@ferme':'1'},{'@id':'4','@ferme':'1'}]})};
const panel=p=>p.locator('#fuelCheck'),title=p=>p.locator('#fuelCheckTitle');
const entry=(p,id)=>panel(p).locator('[data-review-entry="'+id+'"]');
const pending=p=>panel(p).locator('[data-review-entry]').evaluateAll(els=>els.map(e=>e.dataset.reviewEntry).sort());
const strict=p=>p.locator('#guidanceFuelOpening');
const filter=p=>p.locator('#guidanceFuelServices [value="Toilettes"]');
const more=p=>p.locator('#guidanceFuelMore');
const run=(p,opts={})=>setup(p,{rows:[A,B,C,D],strict:true,...opts});
async function open(p){
 await title(p).click();
 await expect(panel(p).locator('details').first()).toBeVisible();
}
async function shot(p,info,name){
 await panel(p).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
 await info.attach('pause-fiche-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function services(p,h){
 await filter(p).check();await search(p);
 await expect(p.locator('#guidanceFuelSearch')).toBeEnabled();h.initial=await h.snapshot();
}
test('STA-10 • consulter une fiche incertaine en pause conserve guidage, favoris et classement',async({page:p},info)=>{
 const h=await run(p,{leaflet:true});await services(p,h);
 await expect(title(p)).toHaveText('2 stations à vérifier');await expect(panel(p)).not.toHaveAttribute('open','');
 expect(await ids(p)).toEqual(['A']);await open(p);
 expect(await pending(p)).toEqual(['B','C']);await entry(p,'B').locator('summary').click();
 await expect(entry(p,'B')).toContainText('Horaires incertains · Services non renseignés');
 await expect(entry(p,'B')).toContainText('DGCCRF · Fiche B');await expect(entry(p,'B')).toContainText('17/09/2026');
 await expect(entry(p,'B')).toContainText('Toilettes');await expect(entry(p,'B')).toContainText('E10');
 await expect(entry(p,'C')).toContainText('Service non déclaré');await expect(p.locator('#fuelCheckOrigin')).toContainText('Position du');
 await expect(panel(p).locator('[data-guidance-station],.badges,.guidance-station-prices')).toHaveCount(0);
 await expect(p.locator('#guidanceFuelMap .station-marker')).toHaveCount(1);
 await expect(strict(p)).toHaveValue('compatible');await expect(filter(p)).toBeChecked();
 await expect(p.locator('#guidanceFuelChoice')).toBeHidden();await shot(p,info,'raisons');await checkOverflow(p);await intact(h);
});
test('STA-03 • aucun résultat admissible, une seule fiche à vérifier, retour volontaire au guidage',async({page:p},info)=>{
 const h=await run(p,{rows:[B,D]});await expect(title(p)).toHaveText('1 station à vérifier');
 await expect(p.locator('#fuelEmpty')).toBeVisible();await open(p);
 expect(await pending(p)).toEqual(['B']);expect(await ids(p)).toEqual([]);
 await shot(p,info,'vide');await intact(h);await p.locator('#fuelEmptyClose').click();
 await expect(p.locator('#guidanceFuelDialog')).toBeHidden();await expect(panel(p).locator('details')).toHaveCount(0);
 await expect(p.locator('#guidanceFuelOpen')).toBeVisible();await intact(h);
});
test('STA-10 • lire une fiche ne remplace jamais la station sélectionnée',async({page:p})=>{
 const h=await run(p);await card(p,'A').click();const body=p.locator('#guidanceFuelChoiceBody');
 await expect(body).toContainText('Aire A');const before=await body.innerText();
 await open(p);await entry(p,'B').locator('summary').click();await title(p).click();
 expect(await body.innerText()).toBe(before);await expect(p.locator('#guidanceFuelApply')).toBeEnabled();await intact(h);
});
test('STA-09 • une date de prix absente ou ancienne reste exclue des deux vues',async({page:p})=>{
 const h=await run(p,{rows:[A,{...B,e10_maj:'2025-01-01T10:00:00Z'},{...C,e10_maj:null,horaires_automate_24_24:null}]});
 await expect(panel(p)).toBeHidden();expect(await ids(p)).toEqual(['A']);await intact(h);
});
test('STA-06 • relevé de plus de cinq minutes, fermeture et suppression des détails',async({page:p})=>{
 const h=await run(p);await open(p);await entry(p,'B').locator('summary').click();
 await p.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));await expect(panel(p)).toBeHidden();
 await expect(entry(p,'B')).toHaveCount(0);await expect(more(p)).toContainText('Actualiser');await intact(h);
});
test('STA-06 • un retour en arrière de l’horloge ne rouvre pas les fiches',async({page:p})=>{
 const h=await run(p);await expect(title(p)).toBeVisible();
 await p.clock.setFixedTime(new Date('2026-09-17T09:59:59Z'));
 await title(p).dispatchEvent('click');await expect(panel(p)).toBeHidden();expect(await pending(p)).toEqual([]);await intact(h);
});
test('STA-09 • péremption d’un prix sans péremption de la position',async({page:p})=>{
 const h=await run(p,{rows:[A,{...B,e10_maj:'2026-09-10T10:00:05Z'}]});await open(p);
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:06Z'));await expect(panel(p)).toBeHidden();
 expect(await ids(p)).toEqual(['A']);await intact(h);
});
test('STA-10 • le détour maximal et la portée restent prioritaires',async({page:p})=>{
 const h=await run(p,{configure:async p=>{await p.locator('#guidanceFuelMaxMin').fill('1')}});
 await expect(panel(p)).toBeHidden();await intact(h);
 await p.locator('#guidanceFuelMaxMin').fill('');await p.locator('#guidanceFuelRange').fill('30');
 await p.locator('#guidanceFuelReserve').fill('30');await p.locator('#guidanceFuelOnlyRange').check();
 await search(p);await expect(p.locator('#guidanceFuelSearch')).toBeEnabled();await expect(panel(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('STA-02 • une pompe hors de la zone routière reste exclue',async({page:p})=>{
 const h=await run(p,{mode:'near',configure:async p=>{await p.locator('#guidanceFuelNear').fill('0.1')}});
 await expect(panel(p)).toBeHidden();expect(await ids(p)).not.toContain('B');await intact(h);
});
test('STA-10 • changement du filtre puis nouvelle recherche sans ancienne fiche',async({page:p})=>{
 const h=await run(p);await open(p);await entry(p,'B').locator('summary').click();
 await strict(p).selectOption('all');await expect(panel(p)).toBeHidden();expect(await pending(p)).toEqual([]);await intact(h);
 await search(p);await expect(card(p,'B')).toBeEnabled();await expect(panel(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('STA-11 • recherche locale, favoris et carnet restent indépendants des suggestions',async({page:p})=>{
 const h=await prepare(p,book(),{rows:[A,B,C,D],strict:true});await services(p,h);
 await scope(p,'stars').click();await open(p);expect(await pending(p)).toEqual(['C']);
 await scope(p,'book').click();expect(await pending(p)).toEqual(['B','C']);
 await p.locator('#fuelFindText').fill('pause cafe');expect(await pending(p)).toEqual(['B']);
 await p.locator('#fuelFindText').fill('introuvable');await expect(panel(p)).toBeHidden();
 await p.locator('#fuelFindReset').click();await expect(title(p)).toHaveText('2 stations à vérifier');await intact(h);
});
test('STA-11 • remplacement, puis retour au mode ajout sans changer les étapes',async({page:p},info)=>{
 const h=await run(p,{replacement:true});await open(p);await expect(p.locator('#fuelCheckOrigin')).toContainText('Arrêt conservé');
 await entry(p,'B').locator('summary').click();await shot(p,info,'remplacement');await intact(h);
 await p.locator('#fuelAddMode').click();await expect(panel(p)).toBeHidden();expect(await pending(p)).toEqual([]);
 await expect(p.locator('#fuelCurrentStop')).toContainText('Aire A');await intact(h);
});
test('STA-07 • plusieurs groupes, seules les stations déjà contrôlées sont consultables',async({page:p})=>{
 const h=await run(p,{rows:[A,B],configure:async p=>{
  await p.locator('#fuelGrid summary').click();await p.locator('#fuelGrid-group').fill('1');await p.locator('#fuelGrid summary').click();
 }});
 await expect(panel(p)).toBeHidden();await more(p).click();await open(p);expect(await pending(p)).toEqual(['B']);
 expect((await h.snapshot()).gets).toBe(h.initial.gets);expect(h.count).toBe(h.initial.fuel);expect(h.errors).toEqual([]);
});
test('STA-04 • les données externes restent du texte dans la fiche',async({page:p})=>{
 const h=await run(p,{rows:[A,{...B,adresse:'<b>Station</b>',services_service:['<i>Air</i>']}]});
 await open(p);await entry(p,'B').locator('summary').click();
 await expect(entry(p,'B')).toContainText('<b>Station</b>');await expect(entry(p,'B')).toContainText('<i>Air</i>');
 await expect(entry(p,'B').locator('b,i')).toHaveCount(0);await intact(h);
});
test('STA-12 • douze fiches, clavier et pagination locale indépendante',async({page:p})=>{
 const rows=[A,...Array.from({length:12},(_,i)=>({...row('N'+i,5.0012+i*.0002,1.5),horaires_automate_24_24:null}))];
 const h=await run(p,{rows});await expect(title(p)).toHaveText('12 stations à vérifier');
 await title(p).press('Enter');await expect(panel(p).locator('details')).toHaveCount(10);
 await p.locator('#fuelCheckNext').press('Enter');await expect(panel(p).locator('details')).toHaveCount(2);
 await expect(panel(p).locator('details summary').first()).toBeFocused();await expect(p.locator('#fuelCheckPage')).toHaveText('Page 2 sur 2');
 await p.locator('#fuelCheckPrev').click();await expect(p.locator('#fuelCheckPage')).toHaveText('Page 1 sur 2');
 expect(await ids(p)).toEqual(['A']);await intact(h);
});
test('STA-12 • écran étroit, texte agrandi et commandes accessibles',async({page:p},info)=>{
 const h=await run(p,{rows:[A,{...B,adresse:'Route'.repeat(22)}]});
 await p.setViewportSize(readingSizes[info.project.name]);await enlargeText(p);
 await target44(title(p));await reachable(title(p));await title(p).press('Enter');
 const summary=entry(p,'B').locator('summary');await expect(summary).toBeVisible();await target44(summary);await summary.press('Enter');
 await expect(entry(p,'B')).toHaveAttribute('open','');await readingOverflow(p);await intact(h);
});
