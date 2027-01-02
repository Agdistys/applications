import {test,expect} from '@playwright/test';
import {fix,start,watches} from '../helpers/navigation.mjs';
import {mockDragonRoute} from '../helpers/dragonroute.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';
import {key,input,panel,results,local,confirm,back,shot,show,setup,snapshot,unchanged,search} from '../helpers/guided-search.mjs';

const profileKey='dragonroute.profile.v4.public';
const profile=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),profileKey);
const open=p=>p.locator('#routeSaveOpen').click();
const editor=p=>p.locator('#fuelBookDialog'),name=p=>p.locator('#fuelBookName');
const save=p=>p.locator('#fuelBookSave').click(),newFolder=p=>p.locator('#fuelBookNewFolder').click();
const error=p=>p.locator('#fuelBookError'),status=p=>p.locator('#routeSaveStatus');
const folder=p=>p.locator('#fuelBookFolderName');
const submit=async(p,label,group)=>{
 await name(p).fill(label);
 if(group){await newFolder(p);await folder(p).fill(group)}
 await save(p);await expect(editor(p)).toBeHidden();await expect(status(p)).toContainText(label);
};
async function selected(p,options={}){
 const h=await setup(p,options);await search(p);await results(p).last().click();return h;
}
async function kept(p,h,preview=false){
 const a=await snapshot(p),before=h.beforeSearch;
 expect(a).toEqual({...before,profile:a.profile,cleared:preview?[]:[0]});
 const entries=raw=>Object.entries(JSON.parse(raw)).filter(([k])=>k!==profileKey);
 expect(entries(a.profile)).toEqual(entries(before.profile));
 const initial=JSON.parse(JSON.parse(before.profile)[profileKey]),current=await profile(p);
 expect(current.stations).toEqual(initial.stations);expect(current.addresses[0]).toEqual(initial.addresses[0]);
 expect(h.errors).toEqual([]);expect(h.calls.length).toBe(h.callsBefore);
}
test('classement • IGN, nouveau dossier, consultation après réouverture et reprise à la station',async({page},info)=>{
 const h=await selected(page,{station:true});
 await checkOverflow(page);await shot(page,info,'enregistrer');await target44(page.locator('#routeSaveOpen'));
 await open(page);await expect(name(page)).toHaveValue(/02002/);
 await expect(page.locator('#fuelBookAddress')).toContainText('Commune du Sud');
 await name(page).fill('Halte du retour');await newFolder(page);await folder(page).fill('Détours');
 await checkAccessibility(page,info,'classement-ign');await shot(page,info,'classement');
 await unchanged(page,h);await save(page);await expect(editor(page)).toBeHidden();
 await expect(status(page)).toContainText('Halte du retour · Détours');await shot(page,info,'enregistre');
 const saved=await profile(page);expect(saved.addresses).toHaveLength(2);expect(saved.folders).toHaveLength(1);
 expect(saved.addresses[1]).toMatchObject({name:'Halte du retour',folderId:saved.folders[0].id,place:{lat:45.007,lon:5.007,source:'ign'}});
 await page.locator('#routeBookEdit').click();await expect(results(page).last()).toBeFocused();
 await input(page).fill('');await page.locator('#routeBookFolder').selectOption({label:'Détours'});
 await expect(local(page)).toHaveCount(1);await expect(local(page)).toContainText('Halte du retour');
 await back(page);await kept(page,h);expect(h.requests).toHaveLength(1);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:7});
 await expect(page.locator('#guidanceTargetName')).toContainText('Aire du Nord');expect(await watches(page)).toBe(2);
 const second=await page.context().newPage();
 try{
  await mockDragonRoute(second);await second.goto('/applications/ouquandqui/');
  await second.locator('#homeSearch').click();await second.locator('#quickSearchInput').fill('detours');
  const match=second.locator('#quickFavoriteList button');await expect(match).toHaveCount(1);
  await match.click();await expect(second.locator('#end')).toHaveValue(/02002/);await expect(second.locator('#endPlaceNote')).toContainText('IGN');
  expect(await profile(second)).toEqual(saved);
 }finally{await second.close()}
});
test('classement • service de proximité dans un dossier existant sans requête supplémentaire',async({page})=>{
 const h=await selected(page);
 await open(page);await submit(page,'Marché','Sorties');await page.locator('#routeBookEdit').click();
 let requests=0;
 await page.route('https://overpass.private.coffee/api/interpreter',r=>{
  requests++;
  return r.fulfill({json:{elements:[{type:'node',id:55,lat:45.0042,lon:5.0034,tags:{name:'La fontaine',amenity:'drinking_water',opening_hours:'Mo-Fr',fee:'no'}}]}});
 });
 await page.locator('[data-near=water]').click();await page.locator('#routeNearGo').click();
 const row=page.locator('#routeNearList button');await row.click();await open(page);
 await page.locator('#fuelBookFolders').selectOption({label:'Sorties'});await submit(page,'Eau du parc');
 const saved=await profile(page),a=saved.addresses[2];
 // Un UUID peut contenir « fee ». Vérifier tous les champs conservés, y compris ceux du point.
 expect(a).toStrictEqual({
  id:expect.any(String),folderId:saved.folders[0].id,name:'Eau du parc',value:'La fontaine · 45.00420, 5.00340',
  place:{source:'osm',lat:45.0042,lon:5.0034,label:'La fontaine · point OpenStreetMap',resolvedAt:expect.any(String)}
 });
 await page.keyboard.press('Escape');await expect(row).toBeFocused();await row.click();
 await expect(status(page)).toContainText('Déjà dans le carnet');await page.keyboard.press('Escape');
 await page.locator('#routeNearBack').click();await expect(input(page)).toHaveValue('Saint-Martin');
 await back(page);await kept(page,h);expect(h.requests).toHaveLength(1);expect(requests).toBe(1);
});
test('classement • un récent peut être classé, renommé et déplacé sans doublon',async({page})=>{
 const h=await setup(page,{preview:true});
 await local(page).filter({hasText:'Cinéma'}).click();await open(page);await submit(page,'Art et essai','Loisirs');
 const before=await profile(page);await open(page);
 await expect(name(page)).toHaveValue('Art et essai');await expect(page.locator('#fuelBookFolders')).toHaveValue(before.folders[0].id);
 await page.locator('#fuelBookFolders').selectOption('');await submit(page,'Ciné du centre');
 const saved=await profile(page);expect(saved.addresses).toHaveLength(2);expect(saved.addresses[1].id).toBe(before.addresses[1].id);
 expect(saved.addresses[1].place).toEqual(before.addresses[1].place);expect(saved.addresses[1].folderId).toBeUndefined();
 await page.locator('#routeBookEdit').click();const match=local(page).filter({hasText:'Ciné du centre'});
 await expect(match).toHaveCount(1);await expect(match).toBeFocused();await expect(local(page).filter({hasText:'Cinéma'})).toHaveCount(0);
 await page.locator('#routeBookFolder').selectOption('recent');await expect(local(page)).toHaveCount(1);
 await back(page);await kept(page,h,true);expect(h.requests).toHaveLength(0);
});
test('classement • retour et croix annulent le brouillon, aucun GPS supplémentaire',async({page})=>{
 const h=await selected(page,{gps:true});await open(page);await newFolder(page);await folder(page).fill('Ne pas conserver');
 await page.keyboard.press('Escape');await expect(page.locator('#routeSaveOpen')).toBeFocused();
 await open(page);await expect(folder(page)).toBeHidden();await newFolder(page);await expect(folder(page)).toHaveValue('');
 await page.locator('#fuelBookCancel').click();await expect(page.locator('#routeBookPoint')).toContainText('45.00700');
 await back(page);await unchanged(page,h);expect(h.requests).toHaveLength(1);
});
test('classement • nom et dossier en double, correction sans écriture partielle',async({page})=>{
 const h=await selected(page);await open(page);
 await name(page).fill(' ecole DE musique ');await newFolder(page);await folder(page).fill('Été');await save(page);
 await expect(error(page)).toContainText('déjà enregistré');await unchanged(page,h);
 await name(page).fill('Pause');await save(page);await expect(status(page)).toContainText('Été');
 const saved=await profile(page);
 await open(page);await newFolder(page);await folder(page).fill('ete');await save(page);
 await expect(error(page)).toContainText('existe déjà');expect(await profile(page)).toEqual(saved);
 await page.keyboard.press('Escape');await back(page);await kept(page,h);
});
test('classement • stockage plein puis nouvel essai volontaire avec la même saisie',async({page})=>{
 const h=await selected(page);await open(page);await name(page).fill('Pause');await newFolder(page);await folder(page).fill('Balades');
 await page.evaluate(k=>{
  const original=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){if(key===k)throw new DOMException('quota','QuotaExceededError');return original.call(this,key,value)};
  window.restoreWriting=()=>{Storage.prototype.setItem=original};
 },profileKey);
 await save(page);await expect(error(page)).toContainText('Stockage indisponible');
 await expect(name(page)).toHaveValue('Pause');await expect(folder(page)).toHaveValue('Balades');await unchanged(page,h);
 await page.evaluate(()=>restoreWriting());await save(page);await expect(status(page)).toContainText('Pause · Balades');await back(page);await kept(page,h);
});
test('classement • modification concurrente du profil, le brouillon périmé ne peut remplacer les données',async({page},info)=>{
 const h=await selected(page);await open(page);await name(page).fill('Brouillon');
 const other=await profile(page);other.addresses[0].name='Autre onglet';
 await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[profileKey,other]);await save(page);
 await expect(editor(page)).toBeHidden();await expect(page.locator('#routeBookAlert')).toContainText('modifié');await shot(page,info,'conflit');
 await back(page);expect(await profile(page)).toEqual(other);expect(h.errors).toEqual([]);await expect(page.locator('#end')).toHaveValue('Valence');
});
test('classement • visibilité perdue et soumission tardive sans effet',async({page})=>{
 const h=await selected(page);await open(page);await name(page).fill('Ancien lieu');
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));document.getElementById('fuelBookSave').click();
 });
 await expect(editor(page)).toBeHidden();await expect(panel(page)).toBeHidden();await unchanged(page,h);
 await show(page);await expect(input(page)).toHaveValue('');await back(page);
});
test('classement • changement d’arrivée après classement, profil intact et départ GPS séparé',async({page})=>{
 const h=await selected(page,{gps:true});await open(page);await submit(page,'Fin de semaine');
 await kept(page,h);const saved=await profile(page);await confirm(page).click();
 await expect(page.locator('#end')).toHaveValue(/02002/);await expect(page.locator('#start')).toHaveValue('');
 expect(await profile(page)).toEqual(saved);expect(h.requests).toHaveLength(1);expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);
 const items=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 expect(items[0].place).toEqual(saved.addresses[1].place);expect(h.errors).toEqual([]);
});
test('classement • clavier, grands caractères, paysage et noms affichés comme texte',async({page},info)=>{
 const h=await selected(page);await enlargeText(page);await readingOverflow(page);await open(page);
 const label='<img src=x onerror=alert(1)>'+'X'.repeat(48);await name(page).fill(label);
 await newFolder(page);await folder(page).fill('Sortie');await page.setViewportSize({width:740,height:360});
 await readingOverflow(page);await reachable(page.locator('#fuelBookSave'));await shot(page,info,'saisie');await save(page);
 await expect(status(page)).toContainText(label);await expect(panel(page).locator('img')).toHaveCount(0);await readingOverflow(page);
 await reachable(page.locator('#routeBookReturn'));await back(page);await kept(page,h);
});
