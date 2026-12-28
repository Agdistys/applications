import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const when='2026-09-17T09:00:00Z';
const point=[5.003,45];
const station=(id='101',lon=point[0])=>({id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[45,lon],
 e10_prix:1.75,e10_maj:when,e85_prix:.876,e85_maj:when,horaires_automate_24_24:'Oui',services_service:['Toilettes']});
const sheet=p=>p.locator('#stopSheet');
const show=p=>p.locator('#stopSheetOpen').click();
const reload=p=>p.locator('#stopSheetRefresh').click();
const back=p=>p.locator('#stopSheetBack').click();
const status=p=>p.locator('#stopSheetStatus');
const apply=p=>p.locator('#guidanceFuelApply').click();
const select=(p,id)=>p.locator('[data-guidance-station="'+id+'"]').click();
const name=p=>p.locator('#guidanceTargetName');
async function setup(p,{strict=false,leaflet=false,missing=false}={}){
 const h=await fixture(p,{leaflet});
 h.queries=[];h.loads=[];h.fresh=station();
 await p.route('https://data.economie.gouv.fr/**',async request=>{
  const q=new URL(request.request().url()).searchParams;
  if(q.get('where')?.startsWith('id=')){
   h.queries.push(q);
   if(h.reply)return h.reply(request);
   return request.fulfill({json:{total_count:1,results:[h.fresh]}});
  }
  h.loads.push(q.get('where'));
  return request.fulfill({json:{total_count:2,results:[station(),station('202',5.002)]}});
 });
 await p.evaluate(({start,missing,route,point})=>{
  if(missing)navTest.station(route,point,'Station sans numéro');
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;
   ok({coords:{longitude:start[0],latitude:start[1],accuracy:5,speed:0},timestamp:Date.now()});
  };
 },{start,missing,point,route:road([start,point,end])});
 await begin(p);await p.locator('#guidanceVoice').check();await fix(p,start);
 if(!missing){
  await p.locator('#guidanceFuelOpen').click();
  if(strict){
   await p.locator('#guidanceFuelFilters > summary').click();
   await p.locator('#guidanceFuelOpening').selectOption('compatible');
  }
  await p.locator('#guidanceFuelSearch').click();await select(p,'101');await apply(p);
  await expect(p.locator('#guidanceFuelDialog')).toBeHidden();
  await fix(p,start,{seconds:2});
 }
 await expect(p.locator('#stopSheetOpen')).toBeHidden();
 await p.locator('#guidancePause').click();await expect(p.locator('#stopSheetOpen')).toBeVisible();
 h.snapshot=async()=>({requests:h.calls.length,scans:h.loads.length,...await p.evaluate(()=>({
  spoken:gpsTest.spoken,gets:gpsTest.gets,watches:gpsTest.watches.length,cleared:gpsTest.cleared,
  profile:JSON.stringify({...localStorage}),route:navTest.route()}))});
 h.paused=await h.snapshot();
 return h;
}
async function still(p,h){
 expect(await h.snapshot()).toEqual(h.paused);expect(h.errors).toEqual([]);
 await expect(p.locator('#guidanceStart')).toBeVisible();await expect(name(p)).toContainText('Aire 101');
}
async function photo(p,info,key){
 await info.attach(key,{body:await p.screenshot(),contentType:'image/png'});
}
test('station en pause • fiche datée, lecture locale, clavier et retour sans redémarrage',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 await show(page);await expect(page.locator('#stopSheetTitle')).toBeFocused();
 await expect(sheet(page)).toContainText('0,876 €/L');await expect(status(page)).toContainText('Relevé');
 await photo(page,info,'fiche');await checkAccessibility(page,info,'fiche-station');
 await page.locator('#stopSheetHours summary').click();
 await expect(sheet(page)).toContainText('Toilettes');
 await checkOverflow(page);
 await page.keyboard.press('Escape');
 await expect(page.locator('#stopSheetOpen')).toBeFocused();
 await show(page);await back(page);
 expect(h.queries).toHaveLength(0);await still(page,h);
});
test('station en pause • seule la station demandée, rupture et nouvel horaire, guidage conservé',async({page},info)=>{
 const h=await setup(page);await show(page);
 h.fresh={...station(),id:101,e85_prix:.823,e10_rupture_type:'temporaire',horaires_automate_24_24:'Non'};
 await reload(page);await expect(status(page)).toContainText('E10 signalé indisponible');
 await expect(status(page)).toContainText('Horaires ou automate modifiés');
 await expect(sheet(page)).toContainText('0,823 €/L');await expect(sheet(page)).not.toContainText('1,750');
 expect(h.queries).toHaveLength(1);
 const q=h.queries[0];expect([...q.keys()].sort()).toEqual(['limit','select','where']);
 expect(q.get('where')).toBe('id=101');expect(q.get('limit')).toBe('1');
 await photo(page,info,'rupture');await back(page);await still(page,h);
 await expect(page.locator('#stopSheetNotice')).toContainText('E10 signalé indisponible');
 await expect(page.locator('#guidanceStart')).toHaveText('Garder l’arrêt');
 await show(page);await expect(sheet(page)).toContainText('0,823 €/L');
 expect(h.queries).toHaveLength(1);
 await page.locator('#stopSheetChange').click();await expect(sheet(page)).toBeHidden();
 await expect(page.locator('#fuelReplaceMode')).toHaveAttribute('aria-pressed','true');
 await page.locator('#guidanceFuelClose').click();await still(page,h);
});
test('station en pause • réponse partielle et filtre horaire strict avant toute annonce',async({page},info)=>{
 const h=await setup(page,{strict:true});await show(page);
 h.fresh={...station(),horaires_automate_24_24:null};
 await reload(page);await expect(status(page)).toContainText('Horaires ou automate modifiés');
 await back(page);await still(page,h);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:4});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 expect((await h.snapshot()).spoken).toEqual(h.paused.spoken);
 await photo(page,info,'reprise');
 await show(page);h.fresh=station();await reload(page);await expect(status(page)).toContainText('Dernier relevé');
 await back(page);await page.locator('#guidanceStart').click();await fix(page,start,{seconds:6});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','compatible');
 expect((await h.snapshot()).spoken.length).toBeGreaterThan(h.paused.spoken.length);
});
test('station en pause • refus et mauvaise identité, ancien relevé explicite et nouvelle tentative',async({page})=>{
 const h=await setup(page);await show(page);
 h.reply=r=>r.abort();await reload(page);await expect(status(page)).toContainText('Actualisation indisponible');
 await expect(status(page)).toContainText('Dernier relevé conservé');
 h.reply=null;h.fresh={...station('404'),e85_prix:.481};await reload(page);
 await expect(page.locator('#stopSheetRefresh')).toBeEnabled();await expect(status(page)).toContainText('indisponible');
 await expect(sheet(page)).not.toContainText('0,481');await expect(sheet(page)).toContainText('0,876');
 h.fresh={...station(),e85_prix:.975};await reload(page);
 await expect(sheet(page)).toContainText('0,975');await expect(sheet(page)).not.toContainText('0,876');
 await back(page);await still(page,h);expect(h.queries).toHaveLength(3);
});
test('station en pause • réponse tardive ignorée à la réouverture et au retour au guidage',async({page})=>{
 const h=await setup(page);await show(page);
 let release,seen,done;
 const gate=new Promise(r=>release=r),pending=new Promise(r=>seen=r),finish=new Promise(r=>done=r);
 h.reply=async r=>{seen();await gate;await r.fulfill({json:{results:[{...station(),e85_prix:.441}]}}).catch(()=>{});done()};
 await reload(page);await pending;
 await expect(page.locator('#stopSheetRefresh')).toBeDisabled();
 await expect(page.locator('#fuelFavorite')).toBeDisabled();
 await expect(page.locator('#fuelBookOpen')).toBeDisabled();
 await page.locator('#stopSheetClose').click();await expect(sheet(page)).toBeHidden();
 h.reply=null;h.fresh={...station(),e85_prix:.956};
 await show(page);await reload(page);await expect(sheet(page)).toContainText('0,956');
 release();await finish;await expect(sheet(page)).not.toContainText('0,441');
 await back(page);await still(page,h);await page.locator('#guidanceStart').click();
 await fix(page,start,{seconds:5});await expect(page.locator('#stopSheetOpen')).toBeHidden();
 expect(await watches(page)).toBe(h.paused.watches+1);
});
test('station en pause • identifiant manquant, aucun envoi de l’adresse',async({page})=>{
 const h=await setup(page,{missing:true});await show(page);
 await expect(sheet(page)).toContainText('Station sans numéro');
 await expect(status(page)).toContainText('Numéro de station non vérifiable');
 await expect(page.locator('#stopSheetRefresh')).toBeHidden();
 await expect(page.locator('#stopSheetBody')).toBeEmpty();
 await expect(page.locator('#fuelFavorite')).toBeHidden();
 await expect(page.locator('#fuelBookOpen')).toBeHidden();
 await expect(page.locator('#stopSheetNoPlace')).toContainText('sans numéro');
 await back(page);expect(await h.snapshot()).toEqual(h.paused);expect(h.queries).toHaveLength(0);
});
test('station en pause • position proche de la pompe, fiche consultable sans relancer le GPS',async({page})=>{
 const h=await setup(page);
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:3});
 await fix(page,point,{speed:0,seconds:11});await fix(page,point,{speed:0,seconds:14});
 await expect(page.locator('#guidanceContinue')).toBeVisible();const before=await h.snapshot();
 await show(page);await expect(page.locator('#stopSheetChange')).toBeHidden();
 await expect(sheet(page)).toContainText('Aire 101');await back(page);
 expect(await h.snapshot()).toEqual(before);await page.locator('#guidanceContinue').click();
 await fix(page,point,{seconds:16});await page.locator('#guidancePause').click();
 await expect(page.locator('#stopSheetOpen')).toBeHidden();
});
test('station en pause • schéma, libellé complet et commandes accessibles, portrait et paysage',async({page},info)=>{
 const h=await setup(page);
 const startButton=page.locator('#guidanceStart');
 await startButton.evaluate(b=>b.scrollIntoView({block:'center',behavior:'instant'}));
 const size=await page.evaluate(()=>{
  const map=document.querySelector('#guidanceFallback').getBoundingClientRect();
  const r=document.createRange();r.selectNodeContents(document.querySelector('#guidanceMapMessage'));
  const gap=r.getBoundingClientRect().top-map.bottom;
  const txt=document.querySelector('#guidanceStart').firstChild,i=txt.textContent.indexOf('Reprendre');
  r.setStart(txt,i);r.setEnd(txt,i+9);
  return {gap,lines:r.getClientRects().length};
 });
 expect(size.gap).toBeGreaterThanOrEqual(0);expect(size.lines).toBe(1);
 await photo(page,info,'pause');
 for(const id of ['stopSheetOpen','guidanceSkip','guidanceStart','guidanceFuelOpen','guidanceMoreButton']){
  const b=page.locator('#'+id);await target44(b);await reachable(b);
 }
 await show(page);await enlargeText(page);await readingOverflow(page);
 await photo(page,info,'lecture');await page.setViewportSize({width:740,height:360});
 await readingOverflow(page);await reachable(page.locator('#stopSheetRefresh'));
 await photo(page,info,'paysage');await reachable(page.locator('#stopSheetBack'));
 await back(page);await readingOverflow(page);await still(page,h);
});

const profileKey='dragonroute.profile.v4.public';
const profile=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),profileKey);
const editor=p=>p.locator('#fuelBookDialog');
const star=p=>sheet(p).locator('#fuelFavorite');
const book=p=>sheet(p).locator('#fuelBookOpen');
const save=p=>editor(p).locator('#fuelBookSave').click();
const title=p=>editor(p).locator('#fuelBookName');
async function newFolder(p,label='Bons plans'){
 await p.locator('#fuelBookNewFolder').click();
 await p.locator('#fuelBookFolderName').fill(label);
}
async function onlyProfileChanged(p,h,before=h.paused){
 const snapshot=await h.snapshot();
 expect({...snapshot,profile:before.profile}).toEqual(before);
 expect(h.errors).toEqual([]);
}
test('carnet en pause • favori, dossier et réouverture depuis la carte sans recherche réseau',async({page},info)=>{
 const h=await setup(page,{leaflet:true});
 await show(page);await target44(star(page));await target44(book(page));
 await star(page).click();await expect(star(page)).toHaveAttribute('aria-pressed','true');
 expect((await profile(page)).stations).toEqual([{id:'101',lat:45,lon:5.003,address:'Aire 101, 38000, Test',city:'Test'}]);
 await book(page).click();await expect(page.locator('#fuelBookTitle')).toBeFocused();
 await title(page).fill('Halte du retour');await newFolder(page);
 await checkAccessibility(page,info,'carnet-station-prevue');await checkOverflow(page);await photo(page,info,'carnet');
 await save(page);await expect(editor(page)).toBeHidden();await expect(book(page)).toBeFocused();
 await expect(page.locator('#fuelBookSummary')).toHaveText('Halte du retour · Bons plans');
 await photo(page,info,'classee');
 const saved=await profile(page);
 expect(saved.addresses).toEqual([{id:expect.any(String),stationId:'101',name:'Halte du retour',folderId:saved.folders[0].id,
  value:'Aire 101, 38000, Test',place:{lat:45,lon:5.003,label:'Aire 101, 38000, Test',source:'dgccrf',resolvedAt:expect.any(String)}}]);
 await back(page);await onlyProfileChanged(page,h);expect(h.queries).toHaveLength(0);
 await page.locator('#guidanceClose').click();await page.reload();
 const calls=h.calls.length;let geocoding=0;
 page.on('request',r=>{if(r.url().includes('geocodage/search'))geocoding++});
 await page.locator('#homeSearch').click();await page.locator('#quickSearchInput').fill('bons plans');
 const rows=page.locator('#quickFavoriteList button');await expect(rows).toHaveCount(1);
 await expect(rows).toContainText('Halte du retour');await rows.click();
 await expect(page.locator('#end')).toHaveValue('Aire 101, 38000, Test');
 await expect(page.locator('#endPlaceNote')).toContainText('DGCCRF');
 expect(geocoding).toBe(0);expect(h.calls.length).toBe(calls);expect(await watches(page)).toBe(0);
 expect(await profile(page)).toEqual(saved);expect(h.errors).toEqual([]);
});
test('carnet en pause • reclasser, conserver la même adresse et retirer seulement le favori',async({page})=>{
 const h=await setup(page,{strict:true});await show(page);await star(page).click();
 await book(page).click();await title(page).fill('Pause A');await newFolder(page);await save(page);
 const first=await profile(page);await back(page);await show(page);
 await expect(star(page)).toHaveAttribute('aria-pressed','true');
 h.fresh={...station(),e10_prix:1.12,e10_rupture_type:'temporaire',horaires_automate_24_24:null};
 await reload(page);await expect(status(page)).toContainText('E10 signalé indisponible');
 expect(await profile(page)).toEqual(first);
 await book(page).click();await expect(title(page)).toHaveValue('Pause A');await title(page).fill('Relais');
 await newFolder(page,'bons plans');await save(page);
 await expect(page.locator('#fuelBookError')).toContainText('existe déjà');expect(await profile(page)).toEqual(first);
 await page.locator('#fuelBookNewFolder').click();await page.locator('#fuelBookFolders').selectOption('');await save(page);
 await star(page).click();await expect(star(page)).toHaveAttribute('aria-pressed','false');
 const saved=await profile(page),{folderId,...a}=first.addresses[0];
 expect(saved.stations).toEqual([]);expect(saved.addresses).toEqual([{...a,name:'Relais'}]);
 await back(page);await onlyProfileChanged(page,h);await expect(page.locator('#stopSheetNotice')).toContainText('E10');
 await page.locator('#guidanceStart').click();await fix(page,start,{seconds:6});
 await expect(page.locator('#guidanceStationOpening')).toHaveAttribute('data-state','blocked');
 expect((await h.snapshot()).spoken).toEqual(h.paused.spoken);
});
test('carnet en pause • remplacer 101 par 202 sans transférer l’étoile ou le brouillon',async({page})=>{
 const h=await setup(page);await show(page);await star(page).click();
 await book(page).click();await title(page).fill('Brouillon');await page.keyboard.press('Escape');
 await expect(book(page)).toBeFocused();await page.locator('#stopSheetChange').click();
 await page.locator('#guidanceFuelSearch').click();await select(page,'202');
 await expect(page.locator('#guidanceFuelChoice #fuelFavorite')).toHaveAttribute('aria-pressed','false');
 await apply(page);await expect(page.locator('#guidanceFuelDialog')).toBeHidden();
 await fix(page,start,{seconds:4});await page.locator('#guidancePause').click();await show(page);
 await expect(page.locator('#stopSheetName')).toContainText('Aire 202');
 await expect(star(page)).toHaveAttribute('aria-pressed','false');
 const before=await h.snapshot();await book(page).click();await expect(title(page)).toHaveValue(/Aire 202/);
 await title(page).fill('Deuxième station');await save(page);await back(page);await onlyProfileChanged(page,h,before);
 const data=await profile(page);
 expect(data.stations.map(s=>s.id)).toEqual(['101']);expect(data.addresses.map(a=>a.stationId)).toEqual(['202']);
 expect(data.addresses[0].place.lon).toBe(5.002);
});
test('carnet en pause • enregistrer à la pompe avant de poursuivre',async({page})=>{
 const h=await setup(page);await page.locator('#guidanceStart').click();await fix(page,start,{seconds:3});
 await fix(page,point,{speed:0,seconds:11});await fix(page,point,{speed:0,seconds:14});
 await expect(page.locator('#guidanceContinue')).toBeVisible();const before=await h.snapshot();
 await show(page);await book(page).click();await title(page).fill('Au retour');await save(page);
 await star(page).click();await back(page);await onlyProfileChanged(page,h,before);
 expect((await profile(page)).addresses[0].stationId).toBe('101');
 await page.locator('#guidanceContinue').click();await fix(page,point,{seconds:16});
 await page.locator('#guidancePause').click();await expect(page.locator('#stopSheetOpen')).toBeHidden();
 expect((await profile(page)).stations[0].id).toBe('101');
});
for(const incident of ['quota','conflit']){
 test('carnet en pause • conserver le brouillon lors d’un échec de stockage • '+incident,async({page})=>{
  const h=await setup(page);await show(page);await book(page).click();await title(page).fill('Ma pause');await newFolder(page);
  await page.evaluate(({key,incident})=>{
   if(incident==='quota')Storage.prototype.setItem=()=>{throw new DOMException('Stockage plein','QuotaExceededError')};
   else localStorage.setItem(key,JSON.stringify({version:4,folders:[{id:'p',name:'Autre onglet'}]}));
  },{key:profileKey,incident});
  const prior=await profile(page),warning=incident==='quota'?'Stockage indisponible':'autre onglet';
  await save(page);await expect(page.locator('#fuelBookError')).toContainText(warning);
  await expect(title(page)).toHaveValue('Ma pause');await expect(page.locator('#fuelBookFolderName')).toHaveValue('Bons plans');
  await page.locator('#fuelBookCancel').click();await star(page).click();
  await expect(page.locator('#fuelBookMessage')).toContainText(warning);await expect(star(page)).toHaveAttribute('aria-pressed','false');
  expect(await profile(page)).toEqual(prior);await back(page);await onlyProfileChanged(page,h);
 });
}
test('carnet en pause • annuler le brouillon à la perte de visibilité, revenir sans nouvelle écriture',async({page})=>{
 const h=await setup(page);await show(page);await book(page).click();await title(page).fill('Non enregistré');
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{value:true,configurable:true});
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
  document.getElementById('fuelBookForm').requestSubmit();
 });
 await expect(editor(page)).toBeHidden();await expect(sheet(page)).toBeHidden();await still(page,h);
 await show(page);await book(page).click();await expect(title(page)).toHaveValue(/Aire 101/);
 await page.keyboard.press('Escape');await back(page);await still(page,h);
});
test('carnet en pause • un même numéro avec une autre position ne déplace pas le point enregistré',async({page})=>{
 const h=await setup(page);await show(page);
 h.fresh={...station('101',5.005),adresse:'Autre lieu',e10_prix:0.71};
 await reload(page);await expect(status(page)).toContainText('Actualisation indisponible');
 await expect(sheet(page)).not.toContainText('0,710');await star(page).click();await book(page).click();await save(page);
 const saved=await profile(page);expect(saved.stations[0].lon).toBe(5.003);expect(saved.addresses[0].place.lon).toBe(5.003);
 expect(saved.addresses[0].value).toBe('Aire 101, 38000, Test');await back(page);await onlyProfileChanged(page,h);
});
test('carnet en pause • accès aux commandes en paysage et texte agrandi',async({page},info)=>{
 const h=await setup(page);await show(page);await enlargeText(page);await readingOverflow(page);
 await reachable(star(page));await reachable(book(page));await page.setViewportSize({width:740,height:360});
 await book(page).click();await readingOverflow(page);
 await reachable(title(page));await reachable(page.locator('#fuelBookSave'));
 await photo(page,info,'paysage-carnet');
 await page.keyboard.press('Escape');await expect(book(page)).toBeFocused();
 await reachable(page.locator('#stopSheetBack'));await back(page);await still(page,h);
});
