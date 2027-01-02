import {test,expect} from '@playwright/test';
import {setup,intact,search,row,normal,ids,card} from '../helpers/compared-stations.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const panel=p=>p.locator('#fuelEmpty');
const edit=(p,k)=>p.locator('[data-fuel-edit="'+k+'"]');
const status=p=>p.locator('#guidanceFuelStatus');
const coverage=p=>p.locator('#guidanceFuelCoverage');
const more=p=>p.locator('#guidanceFuelMore');
const filters=p=>p.locator('#guidanceFuelFilters summary');
const openZone=p=>p.locator('#guidanceFuelNear').fill('0.1');
async function shot(page,info,name){
 await status(page).evaluate(el=>el.scrollIntoView({block:'center'}));
 await info.attach(name,{body:await page.screenshot(),contentType:'image/png'});
}
test('sans arrêt • élargir explicitement, conserver les filtres et attendre une nouvelle recherche',async({page},info)=>{
 const h=await setup(page,{rows:[],mode:'near',strict:true,configure:openZone});
 await expect(status(page)).toContainText('Aucune station trouvée dans cette zone avec ces critères');
 await expect(panel(page)).toHaveAttribute('data-reason','empty');
 await expect(edit(page,'widen')).toContainText('0,95 km');await expect(more(page)).toBeHidden();
 await shot(page,info,'zone-vide');await checkOverflow(page);await checkAccessibility(page,info,'zone-vide');
 for(const [key,id] of [['fuel','Type'],['zone','Mode']]){
  await edit(page,key).click();await expect(page.locator('#guidanceFuel'+id)).toBeFocused();
 }
 await expect(page.locator('#guidanceFuelNear')).toHaveValue('0.1');await intact(h);
 await edit(page,'widen').press('Enter');
 await expect(page.locator('#guidanceFuelNear')).toBeFocused();await expect(page.locator('#guidanceFuelNear')).toHaveValue('1');
 await expect(page.locator('#guidanceFuelOpening')).toHaveValue('compatible');
 await expect(panel(page)).toBeHidden();await expect(status(page)).toContainText('Relancer');await intact(h);
 h.rows=normal();await search(page);await expect(card(page,'A')).toBeVisible();
 expect((await h.snapshot()).gets).toBe(h.initial.gets+1);expect(h.errors).toEqual([]);
});
test('sans arrêt • annuler la correction de distance hors trajet sans modifier le guidage',async({page})=>{
 const h=await setup(page,{mode:'around'});
 expect(h.count).toBe(0);
 await expect(status(page)).toContainText('cible dépasse');await expect(panel(page)).toHaveAttribute('data-reason','zone');
 await expect(edit(page,'widen')).toBeHidden();await edit(page,'target').click();
 await expect(page.locator('#guidanceFuelTarget')).toBeFocused();await expect(page.locator('#guidanceFuelTarget')).toHaveValue('100');
 await page.locator('#fuelEmptyClose').click();await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await expect(page.locator('#guidanceStart')).toBeVisible();await intact(h);
});
test('sans arrêt • horaires inconnus, retour au bon réglage et aucun assouplissement implicite',async({page},info)=>{
 const rows=normal().map(r=>({...r,horaires_automate_24_24:'Non'}));
 const h=await setup(page,{rows,strict:true});
 await filters(page).click();await expect(panel(page)).toHaveAttribute('data-reason','excluded');
 await expect(edit(page,'widen')).toBeHidden();await expect(edit(page,'opening')).toBeVisible();
 await expect(panel(page)).toContainText('horaires');await expect(coverage(page)).toContainText('3 · horaires');
 await shot(page,info,'filtre-horaires');
 await edit(page,'opening').click();await expect(page.locator('#guidanceFuelOpening')).toBeFocused();
 await expect(page.locator('#guidanceFuelOpening')).toHaveValue('compatible');await intact(h);
 await page.locator('#guidanceFuelOpening').selectOption('all');await expect(panel(page)).toBeHidden();await intact(h);
 await search(page);await expect(card(page,'A')).toBeEnabled();await expect(panel(page)).toBeHidden();
 expect(h.errors).toEqual([]);
});
test('sans arrêt • distinguer rupture, prix manquant et prix ancien des accès routiers',async({page})=>{
 const h=await setup(page,{rows:[{...row('A',5.002,1.5),e10_rupture_type:'temporaire'},row('B',5.003,null)]});
 await expect(panel(page)).toContainText('Rupture');await expect(panel(page)).toContainText('Prix absent');
 await expect(status(page)).not.toContainText('trouvée');expect(await ids(page)).toEqual([]);await intact(h);
 h.rows=[{...row('B',5.003,1.8),e10_maj:'2025-01-05T00:00:00Z'}];await search(page);
 await expect(panel(page)).toContainText('Prix trop ancien');
 await expect(coverage(page)).toContainText('1 · prix ancien');await expect(coverage(page)).not.toContainText('accès non comparable');
 await expect(panel(page)).not.toContainText('Rupture');expect(await ids(page)).toEqual([]);expect(h.errors).toEqual([]);
});
test('sans arrêt • accès restants sur demande, sans nouvelle collecte ni position',async({page},info)=>{
 const rows=Array.from({length:21},(_,i)=>({...row('S'+i,5.0001+i*.0002,1.9),horaires_automate_24_24:i===20?'Oui':'Non'}));
 const h=await setup(page,{rows,strict:true});
 await expect(panel(page)).toHaveAttribute('data-reason','pending');
 await expect(status(page)).toContainText('1 station reste');expect(await ids(page)).toEqual([]);
 await expect(panel(page).locator('#guidanceFuelMore')).toHaveText('Comparer la station suivante');await intact(h);
 await shot(page,info,'suite-stations');await more(page).click();await expect(card(page,'S20')).toBeEnabled();
 await expect(panel(page)).toBeHidden();await expect(more(page)).toBeHidden();
 await expect(page.locator('#guidanceFuelCards')).toContainText('Station 21');
 const after=await h.snapshot();expect(after.calls).toBe(h.initial.calls+1);
 expect({...after,calls:h.initial.calls}).toEqual(h.initial);expect(h.errors).toEqual([]);
});
test('sans arrêt • couverture partielle, erreur complète et interruption explicite sans faux résultat',async({page})=>{
 const h=await setup(page,{respond:(r,h)=>r.fulfill({json:h.count===1?{results:[],total_count:0}:{response:'incomplète'}})});
 await expect(panel(page)).toHaveAttribute('data-reason','partial');await expect(status(page)).toContainText('incomplète');
 await expect(status(page)).not.toContainText('trouvée');await expect(page.locator('#fuelCoverageTitle')).toContainText('Collecte partielle');await intact(h);
 await search(page);await expect(status(page)).toContainText('indisponible');await expect(panel(page)).toBeHidden();
 let release;const delay=new Promise(done=>release=done);
 await page.route('https://data.economie.gouv.fr/**',async r=>{await delay;await r.fulfill({json:{results:normal()}}).catch(()=>{})});
 const request=page.waitForRequest('https://data.economie.gouv.fr/**');await search(page);await request;
 await page.locator('#guidanceFuelCancel').click();release();
 await expect(status(page)).toContainText('interrompue');await expect(panel(page)).toBeHidden();await expect(more(page)).toBeHidden();
 expect(await ids(page)).toEqual([]);expect(h.errors).toEqual([]);
});
test('sans arrêt • réexaminer autonomie et durée sans lever les seuils',async({page})=>{
 const h=await setup(page,{configure:async p=>{
  await filters(p).click();await p.locator('#guidanceFuelMaxMin').fill('2');
  await p.locator('#guidanceFuelRange').fill('30');await p.locator('#guidanceFuelOnlyRange').check();
  await filters(p).click();
 }});
 await expect(panel(page)).toContainText('Portée');await expect(panel(page)).toContainText('Détour maximal');
 await edit(page,'detour').click();await expect(page.locator('#guidanceFuelMaxMin')).toBeFocused();
 await edit(page,'range').click();await expect(page.locator('#guidanceFuelRange')).toBeFocused();
 await expect(page.locator('#guidanceFuelOnlyRange')).toBeChecked();
 await expect(page.locator('#guidanceFuelMaxMin')).toHaveValue('2');await intact(h);
});
test('sans arrêt • services inconnus, grands caractères, tactile et retour au clavier',async({page},info)=>{
 const h=await setup(page);
 await filters(page).click();const required=page.locator('[data-guidance-service][value="Toilettes"]');
 await required.check();await filters(page).click();h.rows=normal().map(r=>({...r,services_service:null}));await search(page);
 await expect(panel(page)).toContainText('service demandé');await expect(coverage(page)).toContainText('3 · services');
 const fixed=await h.snapshot();await enlargeText(page);
 for(const button of [edit(page,'zone'),edit(page,'fuel'),edit(page,'services'),page.locator('#fuelEmptyClose')]){
  await target44(button);await reachable(button);
 }
 await readingOverflow(page);await shot(page,info,'grande-zone');
 if(page.viewportSize().width<500)await edit(page,'services').tap();else await edit(page,'services').press('Enter');
 await expect(required).toBeFocused();await expect(required).toBeChecked();
 await expect(page.locator('#guidanceFuelCards')).toBeEmpty();expect(await h.snapshot()).toEqual(fixed);expect(h.errors).toEqual([]);
});
test('sans arrêt • ne jamais proposer un remplacement par le même arrêt',async({page})=>{
 const h=await setup(page,{rows:[row('A',5.001,1.8)],replacement:true});
 await expect(panel(page)).toContainText('Aucun nouvel arrêt');await expect(page.locator('#fuelEmptyClose')).toHaveText('Garder mon arrêt');
 await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await page.locator('#fuelEmptyClose').click();await expect(page.locator('#guidanceTargetName')).toContainText('Aire A');
 await expect(page.locator('#guidanceStart')).toBeVisible();await intact(h);
});
test('sans arrêt • distinguer liste filtrée, position expirée et réponses plafonnées',async({page})=>{
 const h=await setup(page);
 await page.locator('#fuelFindText').fill('aucune-correspondance');
 await expect(panel(page)).toBeHidden();await expect(page.locator('#fuelFindReset')).toBeVisible();await intact(h);
 await page.route('https://data.economie.gouv.fr/**',r=>r.fulfill({json:{total_count:110,results:[]}}));
 await search(page);await expect(panel(page)).toHaveAttribute('data-reason','partial');
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(panel(page)).toBeHidden();await expect(more(page)).toHaveAttribute('data-action','refresh');
 await expect(status(page)).toContainText('cinq minutes');expect(h.errors).toEqual([]);
});
