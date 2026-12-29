import {test,expect} from '@playwright/test';
import {setup,normal,ids,card,search,intact} from '../helpers/compared-stations.mjs';
import {reply} from '../helpers/navigation.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const collect=p=>p.locator('#fuelCollectMore'),box=p=>p.locator('#fuelCollect'),report=p=>p.locator('#fuelGridReport');
const title=p=>p.locator('#fuelCoverageTitle'),status=p=>p.locator('#guidanceFuelStatus');
const submit=p=>p.locator('#guidanceFuelSearch'),more=p=>p.locator('#guidanceFuelMore');
const [A,B,C]=normal(),bad={response:'incomplète'},ok=(...results)=>({results});
const later={...A,e10_prix:1.35,e10_maj:'2026-09-17T09:30:00Z'};
async function run(p,{first=ok(A),failed=bad,extra=ok(A,B),configure,leaflet}={}){
 const x={urls:[],extra};
 const h=await setup(p,{configure,leaflet,respond:async(r,h)=>{
  x.urls.push(r.request().url());
  const data=h.count===1?first:h.count===2?failed:x.extra;
  if(typeof data==='function')return data(r);
  return r.fulfill({json:data});
 }});
 return Object.assign(h,{x});
}
async function refill(p){
 await collect(p).click();await expect(submit(p)).toBeEnabled();
}
async function same(h,calls=0,fuel=1){
 expect(await h.snapshot()).toEqual({...h.initial,calls:h.initial.calls+calls,fuel:h.initial.fuel+fuel});
 expect(h.errors).toEqual([]);
}
async function shot(p,info,name){
 await status(p).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 if(['desktop-1440','mobile-390'].includes(info.project.name))
  await info.attach('collecte-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
test('STA-06 • seul le point manquant, même sélection et une seule nouvelle route',async({page:p},info)=>{
 const h=await run(p,{leaflet:true});
 await expect(box(p)).toContainText('1 sur 2 points');await expect(collect(p)).toBeEnabled();
 await expect(title(p)).toContainText('Collecte partielle');await shot(p,info,'partielle');
 await card(p,'A').click();await refill(p);
 expect(h.x.urls).toHaveLength(3);expect(h.x.urls[2]).toBe(h.x.urls[1]);expect(h.x.urls[0]).not.toBe(h.x.urls[1]);
 await expect(report(p)).toContainText('2 sur 2 points');await expect(box(p)).toBeHidden();
 await expect(title(p)).not.toContainText('partielle');await expect(status(p)).toContainText('1 point récupéré');
 await expect(p.locator('#guidanceFuelChoiceBody')).toContainText('Aire A');
 await expect(p.locator('#guidanceFuelMap')).toBeVisible();expect(await ids(p)).toEqual(['A','B']);
 await same(h,1);await shot(p,info,'complete');await checkOverflow(p);
});
test('STA-07 • une réponse tronquée reste distincte même après la reprise',async({page:p})=>{
 const h=await run(p,{first:{...ok(A),total_count:102},extra:ok()});
 await refill(p);await expect(collect(p)).toBeHidden();await expect(report(p)).toContainText('tronquées · 1');
 await expect(report(p)).not.toContainText('Sans réponse');await expect(title(p)).toContainText('Collecte partielle');await same(h);
});
test('STA-04 • prix plus ancien ignoré, tarif plus récent et sélection à revoir',async({page:p})=>{
 const older={...B,e10_prix:1.02,e10_maj:'2026-09-16T08:30:00Z'};
 const h=await run(p,{first:ok(A,B),extra:ok(later,older)});
 await card(p,'A').click();await refill(p);await expect(status(p)).toContainText('Sélection à revoir');
 await expect(p.locator('#guidanceFuelChoice')).toBeHidden();
 await expect(card(p,'A').locator('..')).toContainText('1,350');await expect(card(p,'B').locator('..')).toContainText('1,420');
 await same(h);
});
test('STA-09 • une rupture retire la station et son accord, sans retirer le reste',async({page:p})=>{
 const h=await run(p,{first:ok(A,C),extra:ok({...A,e10_rupture_type:'temporaire'},B)});
 await card(p,'A').click();await refill(p);expect(await ids(p)).toEqual(['B','C']);
 await expect(report(p)).toContainText('Rupture');await expect(p.locator('#guidanceFuelChoice')).toBeHidden();await same(h,1);
});
test('STA-05 • un déplacement de la pompe exige une autre vérification',async({page:p})=>{
 const h=await run(p,{extra:ok({...later,geom:B.geom})});
 await card(p,'A').click();await refill(p);await expect(p.locator('#guidanceFuelChoice')).toBeHidden();
 await expect(card(p,'A')).toBeVisible();expect(decodeURIComponent(h.calls.at(-1))).toContain('5.002,45');await same(h,1);
});
test('ERR-04 • aucune réponse au départ, reprise des deux points sans nouvelle position',async({page:p})=>{
 const h=await run(p,{first:bad,extra:ok(C)});
 await expect(status(p)).toContainText('indisponible');await expect(collect(p)).toContainText('2 points');
 await refill(p);expect(h.x.urls.slice(2).sort()).toEqual(h.x.urls.slice(0,2).sort());expect(await ids(p)).toEqual(['C']);
 await expect(collect(p)).toBeHidden();await same(h,1,2);
});
test('ERR-04 • un second échec conserve les résultats, sans relance spontanée',async({page:p})=>{
 const h=await run(p,{extra:bad});
 await refill(p);await expect(status(p)).toContainText('Aucune nouvelle réponse');await expect(collect(p)).toBeEnabled();
 await expect(report(p)).toContainText('Sans réponse exploitable · 1');expect(await ids(p)).toEqual(['A']);await same(h);
 h.x.extra=ok(B);await refill(p);await same(h,1,2);
});
test('ERR-05 • attente du service carburants et reprise manuelle',async({page:p},info)=>{
 const h=await run(p,{failed:r=>r.fulfill({status:429,headers:{'Retry-After':'5','Access-Control-Expose-Headers':'Retry-After'},json:{}})});
 await expect(collect(p)).toBeDisabled();await expect(box(p)).toContainText('Limite');await shot(p,info,'attente');
 await expect(collect(p)).toBeEnabled({timeout:9500});await intact(h);
 await refill(p);await same(h,1);
});
test('ERR-02 • la perte du réseau bloque la reprise et laisse la liste accessible',async({page:p})=>{
 const h=await run(p);await p.context().setOffline(true);
 await expect(collect(p)).toBeDisabled();await expect(box(p)).toContainText('Sans réseau');await expect(card(p,'A')).toBeVisible();
 await p.context().setOffline(false);await expect(collect(p)).toBeEnabled();await intact(h);
 await refill(p);await same(h,1);
});
for(const edit of [false,true])test('ERR-01 • réponse tardive après '+(edit?'modification':'annulation'),async({page:p})=>{
 let release;const delay=new Promise(done=>release=done);
 const h=await run(p,{extra:async r=>{await delay;await r.fulfill({json:ok(B)}).catch(()=>{})}});
 const pending=p.waitForRequest('https://data.economie.gouv.fr/**');await collect(p).click();await pending;
 if(edit){await p.locator('#guidanceFuelSettings summary').click();await p.locator('#guidanceFuelType').selectOption('E85')}
 else await p.locator('#guidanceFuelCancel').click();
 release();await expect(submit(p)).toBeEnabled();await expect(status(p)).toContainText(edit?'Critères modifiés':'interrompue');
 expect(await ids(p)).toEqual(edit?[]:['A']);await same(h);
 if(edit)await expect(box(p)).toBeHidden();
 else{h.x.extra=ok(C);await refill(p);expect(await ids(p)).toEqual(['A','C']);await same(h,1,2)}
});
test('STA-06 • collecte et vérification routière bloquée sont indépendantes',async({page:p})=>{
 let blocked=true;
 const h=await run(p,{first:ok(A,B),extra:ok(C),configure:async p=>{
  await p.route('https://router.project-osrm.org/route/v1/driving/**',async request=>{
   const data=reply(request.request().url()),route=data.routes[0];
   if(blocked&&route.legs.length===2&&route.legs[0].end==='5.002,45')route.legs[1].distance+=200;
   await request.fulfill({json:data});
  });
 }});
 await expect(p.locator('#fuelResume')).toContainText('Aire B');await refill(p);
 await expect(p.locator('#fuelResume')).toContainText('Aire B');await expect(collect(p)).toBeHidden();await same(h);
 await p.locator('#fuelResumePass').click();await expect(card(p,'C')).toBeVisible();blocked=false;
 await p.locator('#fuelResumeRetry').click();await expect(card(p,'B')).toBeVisible();expect(await ids(p)).toEqual(['A','B','C']);
 expect(h.errors).toEqual([]);
});
test('STA-06 • position expirée pendant la collecte, actualisation obligatoire',async({page:p})=>{
 let release;const delay=new Promise(done=>release=done);
 const h=await run(p,{extra:async r=>{await delay;await r.fulfill({json:ok(B)}).catch(()=>{})}});
 const pending=p.waitForRequest('https://data.economie.gouv.fr/**');await collect(p).click();await pending;
 await p.clock.setFixedTime(new Date('2026-09-17T10:06:00Z'));release();
 await expect(collect(p)).toBeHidden();await expect(more(p)).toContainText('Actualiser ma position');
 await expect(card(p,'B')).toHaveCount(0);await same(h);
});
test('STA-07 • bouton accessible au clavier à 200 %',async({page:p},info)=>{
 const h=await run(p);await p.setViewportSize(readingSizes[info.project.name]);await enlargeText(p);
 await readingOverflow(p);await target44(box(p));await reachable(collect(p));await collect(p).press('Enter');
 await expect(card(p,'B')).toBeEnabled();await same(h,1);
});
test('STA-06 • les groupes restent manuels quand des accès sont déjà en attente',async({page:p})=>{
 const h=await run(p,{first:ok(A,B),extra:ok(C),configure:async p=>{
  await p.locator('#fuelGrid summary').click();await p.locator('#fuelGrid-group').fill('1');await p.locator('#fuelGrid summary').click();
 }});
 expect(await ids(p)).toEqual(['A']);await refill(p);await same(h);
 await expect(title(p)).toContainText('2 à examiner');await more(p).click();
 await expect(card(p,'B')).toBeVisible();await expect(card(p,'C')).toHaveCount(0);await same(h,1);
 await more(p).click();await expect(card(p,'C')).toBeVisible();await same(h,2);
});
test('STA-06 • les horaires inconnus ne satisfont pas le filtre strict après reprise',async({page:p})=>{
 const h=await run(p,{extra:ok({...later,horaires_automate_24_24:null},{...B,horaires_automate_24_24:null},C),
  configure:async p=>{
   await p.locator('#guidanceFuelFilters summary').click();await p.locator('#guidanceFuelOpening').selectOption('compatible');
  }});
 await expect(card(p,'A')).toBeVisible();await refill(p);expect(await ids(p)).toEqual(['C']);
 await expect(p.locator('#guidanceFuelCoverage')).toContainText('2 · horaires');await same(h,2);
});
