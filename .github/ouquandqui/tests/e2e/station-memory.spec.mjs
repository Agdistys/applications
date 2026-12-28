import {test,expect} from '@playwright/test';
import {key,reverse,ids,card,snapshot,row,normal,setup,intact} from '../helpers/compared-stations.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const profileKey='dragonroute.profile.v4.public';
const favorite=id=>({id,lat:45,lon:5.002,address:'Ancienne adresse',city:'Ville Test'});
const entry=(id,name)=>({id:'local-'+id,stationId:id,folderId:'f',name,value:'Ancienne adresse',
 place:{source:'dgccrf',label:'Ancienne adresse',resolvedAt:'2026-09-10T09:00:00Z',lat:45,lon:5.002}});
const book=()=>({version:4,activeVehicleId:null,vehicles:[],folders:[{id:'f',name:'Routes'}],
 stations:['A','C','Hors zone'].map(favorite),addresses:[entry('B','Pause café'),entry('C','Le retour')]});
const scope=(p,k)=>p.locator('[data-fuel-scope="'+k+'"]');
const list=p=>p.locator('#guidanceFuelCards');
const report=p=>p.locator('#fuelMemoryNotice');
const pins=p=>p.locator('#guidanceFuelMap .station-marker:not(.fuel-pin-hidden)');
async function prepare(page,profile=book(),options={}){
 await page.addInitScript(({key,profile})=>localStorage.setItem(key,JSON.stringify(profile)),{key:profileKey,profile});
 const h=await setup(page,options);
 await expect(scope(page,'all')).toHaveAttribute('aria-pressed','true');
 return h;
}
async function shot(p,info,name){
 await p.locator('#fuelMemory').evaluate(el=>el.scrollIntoView({block:'start'}));
 await info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
}
test('habitudes • repères, ordre et badges restent ceux de la comparaison entière',async({page},info)=>{
 const h=await prepare(page);
 await expect(scope(page,'stars')).toContainText('Favoris 2');await expect(scope(page,'book')).toContainText('Carnet 2');
 await expect(list(page).locator('.fuel-memory-tag')).toHaveText(['★ Favori','📓 Pause café · Routes','★ Favori · 📓 Le retour · Routes']);
 const before=await snapshot(page);
 await key(page).selectOption('price');await reverse(page).click();
 await scope(page,'stars').click();expect(await ids(page)).toEqual(['A','C']);
 expect(await snapshot(page)).toEqual({A:before.A,C:before.C});
 await expect(list(page)).not.toContainText('Pompe');await expect(report(page)).toContainText('2 sur 3');
 await expect(page.locator('#fuelOrderShortcuts')).not.toContainText('Pompe');
 await page.locator('#fuelCoverageTitle').click();await expect(page.locator('#guidanceFuelCoverage')).toContainText('3 comparées · 2 affichées');await page.locator('#fuelCoverageTitle').click();
 await shot(page,info,'favoris');await checkOverflow(page);await checkAccessibility(page,info,'stations-habituelles');
 await scope(page,'book').click();expect(await ids(page)).toEqual(['C','B']);
 await scope(page,'all').click();expect(await ids(page)).toEqual(['A','C','B']);expect(await snapshot(page)).toEqual(before);
 await expect(key(page)).toHaveValue('price');await intact(h);
});
test('habitudes • groupe de points, carte et liste, retour clavier sans accès réseau',async({page},info)=>{
 const profile=book();profile.stations=[favorite('A')];
 const h=await prepare(page,profile,{leaflet:true,rows:[row('A',5.003,1.64),row('B',5.00301,1.53)]});
 await expect(page.locator('#fuelMapNotice')).toHaveAttribute('data-state','missing');
 const requests=[];page.on('request',r=>requests.push(r.url()));
 await expect(pins(page)).toHaveCount(1);await expect(pins(page)).toHaveText('×2');
 await expect(pins(page)).toHaveAccessibleName(/avec favori/);await pins(page).click();
 await expect(page.locator('[data-fuel-point="B"]')).toContainText('Pause café · Routes');
 await page.keyboard.press('Escape');await scope(page,'book').click();
 await expect(pins(page)).toHaveAttribute('data-fuel-pin','B');await expect(pins(page)).toHaveAccessibleName(/Pause café/);
 await expect(pins(page)).toHaveText('2');expect(await ids(page)).toEqual(['B']);
 await shot(page,info,'carte-carnet');
 await pins(page).press('Enter');await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire B');
 await page.locator('#guidanceFuelBack').click();await expect(pins(page)).toBeFocused();
 await scope(page,'stars').click();await expect(pins(page)).toHaveText('1');await expect(pins(page)).toHaveAccessibleName(/Favori/);
 await scope(page,'all').click();await expect(pins(page)).toHaveText('×2');
 expect(requests).toEqual([]);await intact(h);
});
test('habitudes • profil sans favori et favori absent de la sélection, retour à toutes',async({page},info)=>{
 const profile=book();profile.stations=[favorite('Hors zone')];profile.addresses=[];
 const h=await prepare(page,profile,{leaflet:true});
 await scope(page,'book').click();await expect(report(page)).toContainText('Aucune station classée');
 await scope(page,'stars').click();await expect(report(page)).toContainText('Aucun favori parmi les stations comparées');
 await expect(page.locator('#fuelCoverageTitle')).toContainText('non exhaustive');
 await expect(list(page)).toBeEmpty();await expect(pins(page)).toHaveCount(0);await expect(page.locator('#fuelOrder')).toBeHidden();
 await shot(page,info,'absentes');await scope(page,'all').click();
 expect(await ids(page)).toEqual(['A','B','C']);await expect(pins(page).first()).toBeVisible();await intact(h);
});
test('habitudes • une étoile retirée conserve le carnet et la proposition, retour explicite',async({page})=>{
 const profile=book();profile.stations=[favorite('C')];const h=await prepare(page,profile);
 await scope(page,'stars').click();await card(page,'C').click();await page.locator('#fuelFavorite').click();
 await expect(page.locator('#fuelFavorite')).toHaveAttribute('aria-pressed','false');
 await expect(report(page)).toContainText('Aucune station favorite dans ce profil');await expect(list(page)).toBeEmpty();
 await expect(page.locator('#fuelMemoryChoice')).toContainText('hors de cette vue');
 await page.locator('#fuelMemoryChoice').click();await expect(page.locator('#guidanceFuelChoiceTitle')).toBeFocused();
 await page.locator('#guidanceFuelBack').click();await expect(scope(page,'stars')).toBeFocused();
 await scope(page,'book').click();expect(await ids(page)).toEqual(['B','C']);
 await expect(list(page)).toContainText('Le retour');await expect(list(page)).not.toContainText('★');
 const after=await h.snapshot();expect({...after,storage:h.initial.storage}).toEqual(h.initial);
 const saved=JSON.parse(JSON.parse(after.storage)[profileKey]);expect(saved.stations).toEqual([]);expect(saved.addresses).toEqual(profile.addresses);
 expect(h.errors).toEqual([]);
});
test('habitudes • classement et renommage depuis le résultat, libellé interprété comme texte',async({page})=>{
 const h=await prepare(page);await card(page,'A').click();
 for(const label of ['<img src=x>','Aire de repos']){
  await page.locator('#fuelBookOpen').click();await page.locator('#fuelBookName').fill(label);
  await page.locator('#fuelBookFolders').selectOption('f');await page.locator('#fuelBookSave').click();
  await expect(list(page)).toContainText(label+' · Routes');await expect(list(page).locator('img')).toHaveCount(0);
  await expect(scope(page,'book')).toContainText('Carnet 3');
 }
 await scope(page,'book').click();expect(await ids(page)).toEqual(['A','B','C']);
 const after=await h.snapshot();expect({...after,storage:h.initial.storage}).toEqual(h.initial);
 expect(JSON.parse(JSON.parse(after.storage)[profileKey]).addresses).toHaveLength(3);expect(h.errors).toEqual([]);
});
test('habitudes • horaires inconnus, prix ancien et comparaison expirée restent exclus',async({page})=>{
 const rows=normal();rows[1].horaires_automate_24_24='Non';rows[2].e10_maj='2025-01-05T00:00:00Z';
 const h=await prepare(page,book(),{rows,strict:true});
 await scope(page,'book').click();await expect(list(page)).toBeEmpty();await expect(report(page)).toContainText('parmi');
 await scope(page,'stars').click();expect(await ids(page)).toEqual(['A']);await card(page,'A').click();
 await page.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(list(page)).toBeEmpty();await expect(page.locator('#guidanceFuelApply')).toBeHidden();
 await expect(page.locator('#fuelReviewRefresh')).toBeVisible();await expect(report(page)).toContainText('Aucune station comparable');
 await scope(page,'all').click();await expect(list(page)).toBeEmpty();await intact(h);
});
test('habitudes • changement de profil dans un autre onglet et retrait des libellés périmés',async({page})=>{
 const h=await prepare(page);await scope(page,'book').click();
 await page.evaluate(key=>{localStorage.removeItem(key);window.dispatchEvent(new StorageEvent('storage',{key}))},profileKey);
 await expect(report(page)).toContainText('Profil modifié');await expect(page.locator('#fuelMemoryFilters')).toBeHidden();
 expect(await ids(page)).toEqual(['A','B','C']);await expect(list(page).locator('.fuel-memory-tag')).toHaveCount(0);
 const after=await h.snapshot();expect({...after,storage:h.initial.storage}).toEqual(h.initial);expect(JSON.parse(after.storage)[profileKey]).toBeUndefined();
 expect(h.errors).toEqual([]);
});
test('habitudes • remplacement et tri, pas de réintroduction de la station actuelle',async({page})=>{
 const h=await prepare(page,book(),{replacement:true});
 await scope(page,'stars').click();expect(await ids(page)).toEqual(['C']);await card(page,'C').click();
 await scope(page,'all').click();await expect(page.locator('#guidanceFuelChoiceBody')).toContainText('Aire C');
 await expect(page.locator('#guidanceFuelApply')).toBeEnabled();await intact(h);
 await page.locator('#guidanceFuelApply').click();await expect(page.locator('#guidanceTargetName')).toContainText('Aire C');
 expect(h.errors).toEqual([]);
});
test('habitudes • comparaison suivante sur demande, la vue et les numéros restent stables',async({page})=>{
 const profile=book();profile.stations=[favorite('S1'),favorite('S21')];
 const rows=Array.from({length:22},(_,i)=>row('S'+i,5.0001+i*.0002,1.90-i*.01));
 const h=await prepare(page,profile,{rows});await scope(page,'stars').click();
 await expect(page.locator('#fuelCoverageTitle')).toContainText('2 à examiner');expect(await ids(page)).toEqual(['S1']);const before=await snapshot(page);await intact(h);
 await page.locator('#guidanceFuelMore').click();await expect(card(page,'S21')).toBeEnabled();
 expect(await ids(page)).toEqual(['S1','S21']);expect((await snapshot(page)).S1[0]).toBe(before.S1[0]);
 await expect(scope(page,'stars')).toHaveAttribute('aria-pressed','true');await expect(page.locator('#guidanceFuelResultsTitle')).toContainText('2 sur 22');
 expect((await h.snapshot()).gets).toBe(h.initial.gets);expect(h.count).toBe(h.initial.fuel);expect(h.errors).toEqual([]);
});
test('habitudes • grands caractères, tactile, clavier et recherche suivante',async({page},info)=>{
 const profile=book();profile.addresses[0].name='Été '+('X'.repeat(70));
 const h=await prepare(page,profile);await enlargeText(page);
 for(const k of ['stars','book','all']){
  const b=scope(page,k);await target44(b);await reachable(b);
  await b.press('Enter');await expect(b).toHaveAttribute('aria-pressed','true');await readingOverflow(page);
 }
 await shot(page,info,'grands-favoris');await scope(page,'book').click();await intact(h);
 await page.locator('#guidanceFuelMode').selectOption('near');await expect(page.locator('#fuelMemory')).toBeHidden();
 await page.locator('#guidanceFuelSearch').click();await expect(scope(page,'all')).toHaveAttribute('aria-pressed','true');
 await expect(scope(page,'all')).toBeVisible();expect(h.errors).toEqual([]);
});
