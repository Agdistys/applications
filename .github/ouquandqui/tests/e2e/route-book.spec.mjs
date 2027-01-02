import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,watches,open} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const key='dragonroute.profile.v4.public';
const home={lat:45.004,lon:5.004,label:'Bibliothèque de test',resolvedAt:'2026-09-10T09:00:00Z',source:'ign'};
const north={id:'123',lat:45.002,lon:5.002,address:'Place du Nord',city:'Ville Test'};
const data={version:4,activeVehicleId:null,vehicles:[],stations:[north,{...north,id:'456',address:'Rue du Sud',lon:5.003}],
 folders:[{id:'one',name:'Équipe'},{id:'two',name:'Stations'}],
 addresses:[
  {id:'1',name:'École de musique',value:'Place des Arts',place:home,folderId:'one'},
  {id:'2',name:'Halte du retour',value:north.address,stationId:'123',folderId:'two',place:{...home,label:north.address,lat:north.lat,lon:north.lon,source:'dgccrf'}},
  {id:'3',name:'Ancienne place',value:'Place sans coordonnées'},
  {id:'4',name:'<img src=x onerror=alert(1)>',value:'Ma position'}
 ]};
const panel=p=>p.locator('#routeBookDialog');
const rows=p=>p.locator('#routeBookList button');
const row=(p,name)=>rows(p).filter({hasText:name});
const search=p=>p.locator('#routeBookSearch');
const folder=p=>p.locator('#routeBookFolder');
const confirm=p=>p.locator('#routeBookConfirm');
const back=p=>p.locator('#routeBookReturn').click();
const snapshot=p=>p.evaluate(()=>({profile:JSON.stringify({...localStorage}),route:navTest.route(),
 watches:gpsTest.watches.length,cleared:gpsTest.cleared,spoken:gpsTest.spoken,gets:gpsTest.gets||0,
 fields:['start','end','routeVehicle','fuel','cons','liters'].map(id=>document.getElementById(id)?.value),
 station:document.getElementById('guidanceTargetName').textContent}));
async function show(p){
 if(await p.locator('#guidanceMore').isHidden())await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceBook').click();await expect(panel(p)).toBeVisible();
}
async function shot(p,info,id){await info.attach(id,{body:await p.screenshot(),contentType:'image/png'})}
async function setup(p,{empty=false,preview=false,station=false,gps=false,leaflet=false}={}){
 if(!empty)await p.addInitScript(({key,data})=>localStorage.setItem(key,JSON.stringify(data)),{key,data});
 const h=await fixture(p,{leaflet});
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 if(station){
  const pt=[5.002,45.002];await p.evaluate(({r,pt})=>navTest.station(r,pt,'Aire du Nord'),{r:road([start,pt,end]),pt});
 }
 if(gps){
  await p.locator('#gpsBtn').click();await p.locator('#gpsConfirm').click();
  await expect(p.locator('#start')).toHaveValue('Ma position');
  await p.locator('#goBtn').click();await expect(p.locator('#status')).toContainText('Trajet prêt');
 }
 if(preview)await open(p,{settings:false});
 else{await begin(p);await p.locator('#guidanceVoice').check();await fix(p,start)}
 h.callsBefore=h.calls.length;h.beforeBook=await snapshot(p);h.requests=[];
 p.on('request',r=>{if(/(geocodage|overpass|economie\.gouv|route\/v1|itineraire|nominatim)/.test(r.url()))h.requests.push(r.url())});
 await show(p);
 return h;
}
async function unchanged(p,h,preview=false){
 expect(await snapshot(p)).toEqual({...h.beforeBook,cleared:preview?[]:[0]});
 expect(h.requests).toEqual([]);expect(h.errors).toEqual([]);expect(h.calls.length).toBe(h.callsBefore);
}
test('adresses en pause • navigation locale, choix réversible et reprise volontaire',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 await expect(page.locator('#routeBookTitle')).toBeFocused();
 await expect(rows(page)).toHaveCount(5);await expect(panel(page).locator('img')).toHaveCount(0);
 await expect(row(page,'Ma position')).toBeDisabled();await expect(confirm(page)).toBeHidden();
 await checkOverflow(page);await checkAccessibility(page,info,'adresses-en-pause');await shot(page,info,'liste');
 await folder(page).selectOption('stars');await expect(rows(page)).toHaveCount(2);
 await search(page).fill('retour');await expect(rows(page)).toHaveCount(1);await rows(page).click();
 await expect(page.locator('#routeBookPoint')).toContainText('45.00200');
 await expect(page.locator('#routeBookSource')).toContainText('DGCCRF');
 await page.keyboard.press('Escape');await expect(search(page)).toHaveValue('retour');
 await expect(folder(page)).toHaveValue('stars');await expect(rows(page)).toBeFocused();
 await back(page);await expect(page.locator('#guidanceBook')).toBeFocused();
 await fix(page,end,{seconds:6,watch:0});await unchanged(page,h);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:7});
 expect(await watches(page)).toBe(2);await expect(page.locator('#guidancePause')).toBeVisible();
});
test('adresses en pause • un point mémorisé et sa source avant le transfert, aucun calcul implicite',async({page},info)=>{
 const h=await setup(page);
 await search(page).fill('equipe');await expect(rows(page)).toHaveCount(1);
 await folder(page).selectOption('folder:two');await expect(rows(page)).toHaveCount(0);
 await expect(page.locator('#routeBookCount')).toContainText('Aucun lieu');
 await folder(page).selectOption('folder:one');await search(page).fill('ecole');
 await shot(page,info,'filtre');await rows(page).click();
 await expect(page.locator('#routeBookName')).toBeFocused();await expect(page.locator('#routeBookPoint')).toContainText('45.00400');
 await expect(page.locator('#routeBookSource')).toContainText('IGN');await expect(page.locator('#routeBookOrigin')).toContainText('Lyon');
 await checkAccessibility(page,info,'lieu-en-pause');await checkOverflow(page);await shot(page,info,'point');
 await unchanged(page,h);await confirm(page).click();
 await expect(panel(page)).toBeHidden();await expect(page.locator('#guidanceDialog')).toBeHidden();
 await expect(page.locator('#start')).toHaveValue('Lyon');await expect(page.locator('#end')).toHaveValue('Place des Arts');
 await expect(page.locator('#end')).toBeFocused();await expect(page.locator('#endPlaceNote')).toContainText('Bibliothèque de test');
 await expect(page.locator('#summary')).toBeHidden();
 expect(h.requests).toEqual([]);expect(await watches(page)).toBe(1);
 expect(await page.evaluate(()=>JSON.stringify({...localStorage}))).toEqual(h.beforeBook.profile);expect(h.errors).toEqual([]);
});
test('adresses en pause • la station favorite seule conserve son point officiel',async({page})=>{
 const h=await setup(page);await folder(page).selectOption('none');await row(page,'Rue du Sud').click();
 await expect(page.locator('#routeBookSource')).toContainText('DGCCRF');await expect(page.locator('#routeBookPoint')).toContainText('5.00300');
 await confirm(page).click();await expect(page.locator('#end')).toHaveValue('Rue du Sud');
 await expect(page.locator('#endPlaceNote')).toContainText('DGCCRF');expect(h.requests).toEqual([]);
 expect(h.calls.length).toBe(h.callsBefore);expect(await watches(page)).toBe(1);expect(h.errors).toEqual([]);
});
test('adresses en pause • texte seul, aucun ancien point et départ temporaire à réactualiser',async({page},info)=>{
 const h=await setup(page,{gps:true});
 await row(page,'Ancienne place').click();await expect(page.locator('#routeBookSource')).toContainText('Texte seul');
 await expect(page.locator('#routeBookOrigin')).toContainText('à actualiser');await shot(page,info,'texte');
 await page.locator('#routeBookEdit').click();await back(page);await unchanged(page,h);
 await show(page);await row(page,'Ancienne place').click();await confirm(page).click();
 await expect(page.locator('#start')).toHaveValue('');await expect(page.locator('#start')).toBeFocused();
 await expect(page.locator('#end')).toHaveValue('Place sans coordonnées');await expect(page.locator('#endPlaceNote')).toBeHidden();
 await expect(page.locator('#gpsOriginNote')).toBeHidden();expect(h.requests).toEqual([]);
 expect(await page.evaluate(()=>gpsTest.gets)).toBe(1);expect(h.errors).toEqual([]);
});
test('adresses en pause • retour à la même étape puis consultation à l’arrivée en station',async({page})=>{
 const h=await setup(page,{station:true});
 await row(page,'École').click();await expect(page.locator('#routeBookLoss')).toContainText('étapes');
 await back(page);await unchanged(page,h);await expect(page.locator('#guidanceTargetName')).toContainText('Aire du Nord');
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:3});
 await fix(page,[5.002,45.002],{speed:0,seconds:9});await fix(page,[5.002,45.002],{speed:0,seconds:12});
 await expect(page.locator('#guidanceContinue')).toBeVisible();const before=await snapshot(page);
 await show(page);await row(page,'Rue du Sud').click();await page.locator('#routeBookClose').click();
 expect(await snapshot(page)).toEqual(before);await expect(page.locator('#guidanceContinue')).toBeVisible();
 expect(h.errors).toEqual([]);
});
test('adresses en pause • carnet vide en préparation, aucune demande GPS',async({page})=>{
 const h=await setup(page,{empty:true,preview:true});
 await expect(page.locator('#routeBookCount')).toContainText('Aucune adresse');await page.keyboard.press('Escape');
 await expect(page.locator('#guidanceStart')).toHaveText(/Démarrer/);await unchanged(page,h,true);
});
test('adresses en pause • changement de profil pendant la relecture, choix refusé',async({page},info)=>{
 const h=await setup(page);await row(page,'Halte').click();
 await page.evaluate(k=>localStorage.removeItem(k),key);
 await confirm(page).click();await expect(page.locator('#routeBookAlert')).toContainText('Profil modifié');
 await expect(rows(page)).toHaveCount(0);await expect(confirm(page)).toBeHidden();await shot(page,info,'alerte');
 await back(page);await expect(page.locator('#guidanceStart')).toBeVisible();
 const a=await snapshot(page);expect(a.route).toBe(h.beforeBook.route);expect(a.fields).toEqual(h.beforeBook.fields);
 expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBeNull();expect(h.requests).toEqual([]);
});
test('adresses en pause • perte de visibilité, aucune sélection tardive',async({page})=>{
 const h=await setup(page);await row(page,'École').click();
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;
  document.dispatchEvent(new Event('visibilitychange'));document.getElementById('routeBookConfirm').click();
 });
 await expect(panel(page)).toBeHidden();await expect(rows(page)).toHaveCount(0);await unchanged(page,h);
 await expect(page.locator('#guidanceStart')).toHaveText(/Reprendre/);
});
test('adresses en pause • commandes au clavier, paysage, texte agrandi et noms longs',async({page},info)=>{
 const h=await setup(page);await enlargeText(page);await readingOverflow(page);
 await target44(page.locator('#routeBookClose'));await reachable(folder(page));await row(page,'Ancienne place').click();
 await readingOverflow(page);await reachable(page.locator('#routeBookEdit'));await reachable(confirm(page));
 await page.setViewportSize({width:740,height:360});await readingOverflow(page);
 await reachable(page.locator('#routeBookReturn'));await shot(page,info,'grands');
 await page.keyboard.press('Escape');await readingOverflow(page);
 await page.keyboard.press('Escape');await unchanged(page,h);
});

test('adresses en pause • confirmer avant le départ garde les options sans ouvrir le GPS',async({page})=>{
 const h=await setup(page,{preview:true});
 await row(page,'École').click();
 await expect(confirm(page)).toHaveText('Préparer cette arrivée');
 await expect(page.locator('#routeBookLoss')).not.toContainText('guidage prendra fin');
 await unchanged(page,h,true);await confirm(page).click();
 const state=await page.evaluate(()=>({gets:gpsTest.gets,watches:gpsTest.watches.length,
  fields:['start','routeVehicle','fuel','cons','liters'].map(id=>document.getElementById(id)?.value)}));
 const [origin,,...settings]=h.beforeBook.fields;
 expect(state).toEqual({gets:0,watches:0,fields:[origin,...settings]});
 await expect(page.locator('#end')).toHaveValue('Place des Arts');expect(h.requests).toEqual([]);
 expect(h.calls.length).toBe(h.callsBefore);expect(h.errors).toEqual([]);
});
