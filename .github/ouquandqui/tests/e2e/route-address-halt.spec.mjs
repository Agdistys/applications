import {test,expect} from '@playwright/test';
import {watches} from '../helpers/navigation.mjs';
import {placesResponse,addressFeature} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {readingOverflow,enlargeText,reachable,target44} from '../helpers/reading-layout.mjs';
import {data,key,one,setup,show,snapshot,local,confirm,panel,back,search,results,unchanged} from '../helpers/guided-search.mjs';

const book={...data,folders:[{id:'one',name:'Dossier privé'}],addresses:[
 ...data.addresses,{id:'2',folderId:'one',name:'Ma répétition',value:'Saint-Martin'}]};
const edit=p=>p.locator('#routeBookEdit'),locate=p=>p.locator('#haltLocateOpen');
const field=p=>p.locator('#haltFindInput'),choices=p=>p.locator('#haltFindResults button');
const go=p=>p.locator('#haltFindGo'),status=p=>p.locator('#haltFindStatus');
const calc=p=>p.locator('#haltCalculate'),add=p=>p.locator('#haltConfirm');
const via=h=>new URL(h.calls.at(-1)).pathname.split('/').at(-1);
async function start(p,options={}){
 const h=await setup(p,{book,...options});
 if(options.direct){
  await back(p);await p.locator('#guidanceBook').click();await expect(panel(p)).toBeVisible();
 }
 return h;
}
async function textOnly(p,options={}){
 const h=await start(p,options);
 await local(p).filter({hasText:'Ma répétition'}).click();
 await expect(calc(p)).toBeHidden();await expect(confirm(p)).toBeEnabled();
 await locate(p).click();await expect(field(p)).toBeFocused();
 await expect(confirm(p)).toBeHidden();
 await expect(field(p)).toHaveValue('Saint-Martin');
 expect(h.requests).toEqual([]);return h;
}
async function compare(p){
 await calc(p).click();await expect(add(p)).toBeVisible();
 await expect(confirm(p)).toBeHidden();expect(await watches(p)).toBe(1);
}
async function resume(p,h,name,previews=1){
 await add(p).click();await expect(panel(p)).toBeHidden();
 await expect(p.locator('#guidanceTargetName')).toContainText(name);
 expect(await snapshot(p)).toMatchObject({route:h.beforeSearch.route,profile:h.beforeSearch.profile,
  fields:h.beforeSearch.fields,watches:2,gets:previews+1});
 expect(h.calls.length).toBe(h.callsBefore+2*(previews+1));
 expect(h.calls.slice(-2)).toEqual(h.calls.slice(-4,-2));
 expect(h.errors).toEqual([]);
}
test('halte adresse • carnet direct, ordre après la station et aucune recherche externe du nom',async({page},info)=>{
 const h=await start(page,{direct:true,station:true});
 await local(page).filter({hasText:'École de musique'}).click();
 await expect(locate(page)).toBeHidden();
 await page.locator('#haltBefore').selectOption('2');
 await compare(page);
 await expect(page.locator('#haltOrder li')).toHaveText(['Station · Aire du Nord','Halte · École de musique',/Destination/]);
 expect(via(h)).toBe('5,45;5.002,45.002;5.003,45.006;5.005,45.005');
 await page.screenshot({path:info.outputPath('ordre.png'),animations:'disabled'});
 await resume(page,h,'Aire du Nord');expect(h.requests).toEqual([]);
});
test('halte adresse • une adresse récente garde son point et son historique',async({page})=>{
 const h=await start(page);
 await page.locator('#routeBookFolder').selectOption('recent');
 await local(page).click();await compare(page);
 await expect(page.locator('#routeSaveOpen')).toBeHidden();
 expect(via(h)).toBe('5,45;5.003,45.003;5.005,45.005');
 await resume(page,h,'Cinéma');expect(h.requests).toEqual([]);
});
test('halte adresse • point de la station favorite, passage distinct du plein',async({page})=>{
 const h=await start(page,{direct:true});
 await page.locator('#routeBookFolder').selectOption('stars');await local(page).click();
 await expect(page.locator('#haltStationHint')).toContainText('sans plein');
 await compare(page);
 await expect(page.locator('#haltStationHint')).toBeVisible();
 await expect(page.locator('#haltOrder li').first()).toHaveText(/Halte · Station/);
 expect(via(h)).toBe('5,45;5.002,45.002;5.005,45.005');
 await resume(page,h,'Station');expect(h.requests).toEqual([]);
});
test('halte adresse • recherche ordinaire puis halte sans changement d’arrivée',async({page})=>{
 const h=await start(page);
 await search(page);await expect(results(page)).toHaveCount(2);
 await results(page).first().click();await compare(page);
 await page.locator('#haltCancel').click();await expect(confirm(page)).toBeEnabled();
 await edit(page).click();await expect(results(page).first()).toBeFocused();
 await results(page).last().click();await compare(page);
 expect(via(h)).toBe('5,45;5.007,45.007;5.005,45.005');
 await resume(page,h,'02002',2);expect(h.requests).toHaveLength(1);
});
test('halte adresse • texte seul, homonymes, point sur la carte et choix confirmé',async({page},info)=>{
 const h=await textOnly(page,{direct:true,leaflet:true});
 await field(page).fill('  Saint-Martin    France  ');expect(h.requests).toEqual([]);
 await field(page).press('Enter');await expect(choices(page)).toHaveCount(2);
 await expect(choices(page).first()).toContainText('01001');
 await expect(choices(page).last()).toContainText('02002');
 expect(h.requests).toEqual([{q:'Saint-Martin France',index:'address,poi',limit:'5',autocomplete:'false'}]);
 await expect(calc(page)).toBeHidden();await unchanged(page,h);
 await checkOverflow(page);await checkAccessibility(page,info,'localiser-halte');
 await page.screenshot({path:info.outputPath('localiser.png'),animations:'disabled'});
 await choices(page).first().click();
 await expect(page.locator('#routeBookPoint')).toContainText('45.00600');
 await page.keyboard.press('Escape');await expect(choices(page).first()).toBeFocused();
 await choices(page).last().press('Enter');
 await expect(page.locator('#routeBookPoint')).toContainText('45.00700');
 await expect(page.locator('#routeBookName')).toContainText('02002');
 await page.locator('#routePointOpen').click();
 await expect(page.locator('#routePointCoords')).toContainText('5.00700');
 await expect(page.locator('#routePointMap .point-pin')).toHaveCount(1);
 await page.locator('#routePointBack').click();await unchanged(page,h);
 await compare(page);await page.locator('#haltCancel').click();
 await expect(confirm(page)).toBeHidden();
 await compare(page);expect(via(h)).toBe('5,45;5.007,45.007;5.005,45.005');
 await resume(page,h,'02002',2);
 expect(h.requests).toHaveLength(1);
});
test('halte adresse • une proposition reste à choisir, retour à la fiche texte et aux résultats initiaux',async({page})=>{
 const h=await start(page);
 await search(page,'répétition');await expect(results(page)).toHaveCount(2);
 h.respond=r=>r.fulfill({json:placesResponse(one)});
 await local(page).filter({hasText:'Ma répétition'}).click();
 await locate(page).click();await go(page).click();
 await expect(choices(page)).toHaveCount(1);await expect(calc(page)).toBeHidden();
 await choices(page).click();await edit(page).click();await edit(page).click();
 await expect(locate(page)).toBeFocused();await expect(confirm(page)).toBeEnabled();
 await expect(page.locator('#routeBookSource')).toContainText('Texte seul');
 await expect(page.locator('#routePointOpen')).toBeHidden();await expect(field(page)).toHaveValue('');
 await edit(page).click();await expect(results(page)).toHaveCount(2);
 await unchanged(page,h);
});
test('halte adresse • réponse tardive, correction de saisie et abandon sans reprise tardive',async({page})=>{
 const h=await textOnly(page);
 await field(page).fill('Ma position');await go(page).click();
 await expect(status(page)).toContainText('lieu fixe');expect(h.requests).toEqual([]);
 let release;const gate=new Promise(resolve=>release=resolve);
 h.respond=async r=>{await gate;await r.fulfill({json:placesResponse(one)}).catch(()=>{})};
 await field(page).fill('Ancienne saisie');await go(page).click();await expect.poll(()=>h.requests.length).toBe(1);
 await field(page).fill('Autre commune');release();
 await expect(go(page)).toBeEnabled();await expect(choices(page)).toHaveCount(0);
 h.respond=r=>r.fulfill({json:placesResponse()});
 await go(page).click();await expect(status(page)).toContainText('Aucun résultat');
 await expect(field(page)).toHaveValue('Autre commune');
 await back(page);await show(page);await expect(field(page)).toHaveValue('');
 await unchanged(page,h);
});
test('halte adresse • refus si le profil ou les récents changent pendant la comparaison',async({page})=>{
 const h=await start(page);
 await local(page).first().click();await compare(page);
 // A periodic freshness check can hide the button before a separate pointer click.
 // Exercise the guard inside confirmation itself, in a single event loop turn.
 await add(page).evaluate((button,k)=>{localStorage.removeItem(k);button.click()},key);
 await expect(page.locator('#routeBookAlert')).toContainText('historique');
 await expect(add(page)).toBeHidden();expect(await watches(page)).toBe(1);
 expect(h.calls.length).toBe(h.callsBefore+2);
 await back(page);await show(page);await local(page).filter({hasText:'Ma répétition'}).click();
 await locate(page).click();await go(page).click();await expect(choices(page)).toHaveCount(2);
 await page.evaluate(()=>localStorage.removeItem('dragonroute.profile.v4.public'));
 await choices(page).first().click();await expect(page.locator('#routeBookAlert')).toContainText('Profil');
 await expect(choices(page)).toHaveCount(0);await expect(field(page)).toHaveValue('');
 expect(h.errors).toEqual([]);
});
test('halte adresse • clavier, grands caractères, étiquette longue et mode paysage',async({page})=>{
 const h=await textOnly(page);
 const label='<img src=x>'+'X'.repeat(260);
 h.respond=r=>r.fulfill({json:placesResponse(addressFeature(5.003,45.003,label))});
 await enlargeText(page);await readingOverflow(page);await reachable(go(page));
 await go(page).press('Enter');await expect(choices(page)).toHaveCount(1);await target44(choices(page));
 await expect(choices(page)).toContainText(label);await expect(panel(page).locator('img')).toHaveCount(0);
 await readingOverflow(page);await choices(page).press('Enter');
 await page.setViewportSize({width:740,height:360});await readingOverflow(page);
 await reachable(calc(page));await compare(page);await readingOverflow(page);
 await reachable(add(page));await back(page);expect(h.errors).toEqual([]);
});
test('halte adresse • annuler la localisation et fermer sans conserver de suggestion tardive',async({page})=>{
 const h=await textOnly(page,{direct:true});
 let release;const gate=new Promise(resolve=>release=resolve);
 h.respond=async r=>{await gate;await r.fulfill({json:placesResponse(one)}).catch(()=>{})};
 await go(page).click();await expect.poll(()=>h.requests.length).toBe(1);
 await page.locator('#haltFindCancel').click();await expect(field(page)).toBeFocused();
 await expect(status(page)).toContainText('annulée');
 await field(page).fill('Seconde adresse');await go(page).click();await expect.poll(()=>h.requests.length).toBe(2);
 await back(page);release();await show(page);await expect(choices(page)).toHaveCount(0);
 await expect(field(page)).toHaveValue('');await expect(panel(page)).not.toContainText('Seconde adresse');
 await unchanged(page,h);
});
test('halte adresse • avant le départ la préparation reste sans halte GPS',async({page})=>{
 const h=await start(page,{preview:true});
 await local(page).filter({hasText:'Ma répétition'}).click();
 await expect(locate(page)).toBeHidden();await expect(page.locator('#routeHalt')).toBeHidden();
 await edit(page).click();await local(page).first().click();await expect(calc(page)).toBeHidden();
 await expect(confirm(page)).toHaveText('Préparer cette arrivée');
 await back(page);expect(h.requests).toEqual([]);await unchanged(page,h,true);
});

test('halte adresse • historique modifié avant le clic, retrait automatique de la proposition',async({page})=>{
 const h=await start(page);
 await local(page).first().click();await compare(page);
 await page.evaluate(k=>localStorage.removeItem(k),key);
 await expect(page.locator('#routeBookAlert')).toContainText('historique');
 await expect(add(page)).toBeHidden();await expect(confirm(page)).toBeHidden();
 await back(page);await expect(page.locator('#guidanceStart')).toBeVisible();
 expect(await watches(page)).toBe(1);expect(h.calls.length).toBe(h.callsBefore+2);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);
 expect((await snapshot(page)).route).toBe(h.beforeSearch.route);
 expect(h.errors).toEqual([]);
});
