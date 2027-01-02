import {test,expect} from '@playwright/test';
import {fixture,reply,road,start,end} from '../helpers/navigation.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const make=(id,n,extra={})=>({id,adresse:'Aire '+id,cp:'38000',ville:'Test',geom:[45,5+n/10000],e10_prix:1.75,
 e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...extra});
const absent={horaires_automate_24_24:null};
const A=make('A',1),B=make('B',2,{...absent,services_service:[],e10_prix:1.12});
const C=make('C',3,{services_service:['Eau']});
const D=make('D',4,{horaires_automate_24_24:'Non',services_service:[],horaires:JSON.stringify({jour:[
 {'@id':'3','@nom':'Mercredi','@ferme':'1'},
 {'@id':'4','@nom':'Jeudi','@ferme':'',horaire:{'@ouverture':'08.00','@fermeture':'09.00'}}]})});
const review=p=>p.locator('#stationReview'),title=p=>p.locator('#stationReviewTitle');
const entry=(p,id)=>p.locator('[data-review-entry="'+id+'"]');
const list=p=>p.locator('#stationCards [data-station]');
const checked=p=>p.locator('[data-service][value="Toilettes"]');
const hours=p=>p.locator('#stationOpeningFilter');
const chooseHours=(p,mode='compatible')=>hours(p).selectOption(mode);
async function snap(p,info,name){
 await review(p).evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
 await info.attach('verification-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
async function run(p,rows=[A,B,C,D],{size,ign=false,alternative=false}={}){
 const h=await fixture(p,{ign,leaflet:true,routeReply:url=>{
  const data=reply(url);
  if(alternative&&data.waypoints.length===2)data.routes.push(road([start,[5.002,45.002],end]));
  return data;
 }});
 if(alternative){
  await p.locator('#routeChoices [data-route-choice="1"]').click();
  await p.locator('#routeChoiceConfirm').click();
 }
 await p.evaluate(()=>{gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>{gpsTest.gets++}});
 if(size){
  await p.locator('#samplingOptions > summary').click();await p.locator('#plannedGroup').selectOption(String(size));
  await p.locator('#samplingOptions > summary').click();
 }
 h.prices=0;h.tables=0;
 await p.route('https://data.economie.gouv.fr/**',r=>{h.prices++;return r.fulfill({json:{total_count:rows.length,results:rows}})});
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  h.tables++;
  const nodes=new URL(r.request().url()).pathname.split('/').at(-1).split(';');
  const distances=nodes.map((_,i)=>nodes.map((_,j)=>i===j?0:i===0&&j<nodes.length-1?50*j:950));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(row=>row.map(d=>d/10))}});
 });
 await p.locator('#stationsBtn').click();await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await expect(p.locator('#stationSummary')).toBeVisible();
 await p.locator('#stationFilters > summary').click();
 h.state=async()=>({tables:h.tables,prices:h.prices,routes:h.calls.length,...await p.evaluate(()=>({
  profile:JSON.stringify({...localStorage}),route:navTest.route(),budget:document.querySelector('#budgetPrice').value
 }))});
 h.initial=await h.state();
 h.intact=async()=>{
  expect(await h.state()).toEqual(h.initial);expect(h.errors).toEqual([]);
  expect(await p.evaluate(()=>[gpsTest.gets,gpsTest.watches.length])).toEqual([0,0]);
 };
 return h;
}
async function open(p){
 await expect(title(p)).toBeVisible();await title(p).click();
 await expect(p.locator('#stationReviewRows > details').first()).toBeVisible();
}
test('STA-10 • consulter une fiche incertaine sans relâcher les filtres',async({page:p},info)=>{
 const h=await run(p);
 await chooseHours(p);await checked(p).check();
 await expect(title(p)).toHaveText('2 stations à vérifier');await expect(review(p)).not.toHaveAttribute('open','');
 await expect(p.locator('#eligibleCount')).toHaveText('1');await expect(list(p)).toHaveCount(1);
 await open(p);await entry(p,'B').locator('summary').click();
 await expect(entry(p,'B')).toContainText('Horaires incertains · Services non renseignés');
 await expect(entry(p,'B')).toContainText('DGCCRF · Fiche B');await expect(entry(p,'B')).toContainText('17/09/2026');
 await expect(entry(p,'B')).toContainText('Consultée le');await expect(entry(p,'B')).toContainText('Toilettes');
 await expect(entry(p,'D')).toHaveCount(0);await expect(entry(p,'C')).toContainText('Service non déclaré');
 await expect(review(p).locator('[data-select],[data-station],[data-details],.result-badge,.price')).toHaveCount(0);
 await expect(p.locator('#map [data-station-point="B"]')).toHaveCount(0);
 await expect(p.locator('#stationCards [data-station="A"]')).toContainText('OPTIMAL');
 await expect(checked(p)).toBeChecked();await expect(hours(p)).toHaveValue('compatible');
 await snap(p,info,'raisons');await h.intact();await checkOverflow(p);
});
test('STA-03 • aucun résultat admissible, consulter sans élargir ni choisir',async({page:p},info)=>{
 const partial=make('P',5,{...D,id:'P',adresse:'Aire P',geom:[45,5.0005],horaires:JSON.stringify({jour:JSON.parse(D.horaires).jour.slice(1)})});
 const h=await run(p,[B,D,partial]);await chooseHours(p);
 await expect(list(p)).toHaveCount(0);await expect(title(p)).toHaveText('2 stations à vérifier');
 await open(p);await expect(entry(p,'B')).toBeVisible();await expect(entry(p,'P')).toContainText('Horaires incertains');await expect(entry(p,'D')).toHaveCount(0);
 await expect(p.locator('#eligibleCount')).toHaveText('0');await expect(p.locator('#selectedStop')).toBeHidden();
 await snap(p,info,'vide');await h.intact();
});
test('STA-06 • bilan singulier, détail replié et retour au filtre initial',async({page:p})=>{
 const h=await run(p,[B]);await expect(p.locator('#stationFilterCount')).toHaveText('La station comparée respecte les filtres.');
 await chooseHours(p);await expect(p.locator('#stationFilterCount')).toHaveText('La station comparée est hors filtre.');
 await expect(p.locator('#stationExclusions')).toBeHidden();await p.locator('#stationFilterBreakdown summary').click();
 await expect(p.locator('#stationExclusions')).toContainText('1 aux horaires inconnus');await open(p);
 await p.locator('#resetStationFilters').click();await expect(review(p)).toBeHidden();await expect(entry(p,'B')).toHaveCount(0);
 await expect(list(p)).toHaveCount(1);await h.intact();
});
test('STA-04 • deux services manquants et aucune déduction sur les autres',async({page:p})=>{
 const h=await run(p,[A,B,C]);await checked(p).check();await p.locator('[data-service][value="Eau"]').check();
 await open(p);await entry(p,'C').locator('summary').click();
 await expect(entry(p,'C')).toContainText('À confirmer auprès de la station — Toilettes.');
 await expect(entry(p,'C')).toContainText('Services déclarés — Eau.');
 await entry(p,'B').locator('summary').click();await expect(entry(p,'B')).toContainText('Eau, Toilettes');await h.intact();
});
test('STA-10 • un détour exclut aussi une station à vérifier, limite invalide comprise',async({page:p})=>{
 const h=await run(p,[A,B]);await chooseHours(p);await open(p);
 const input=p.locator('#maxDetourKm');await input.fill('0');await expect(review(p)).toBeHidden();
 await input.fill('-1');await expect(review(p)).toBeHidden();await expect(p.locator('#stationFilterCount')).toContainText('Détour maximal');
 await input.fill('1');await expect(title(p)).toBeVisible();await expect(review(p)).not.toHaveAttribute('open','');await h.intact();
});
test('STA-10 • la réserve reste prioritaire',async({page:p})=>{
 const h=await run(p,[A,B]);await chooseHours(p);await open(p);await p.locator('#rangeOptions summary').first().click();
 await p.locator('#rangeMode').selectOption('km');await p.locator('#rangeValue').fill('2');
 await p.locator('#reserveKm').fill('2');await p.locator('#rangeOnly').check();await expect(review(p)).toBeHidden();
 await p.locator('#reserveKm').fill('1');await expect(title(p)).toBeVisible();await h.intact();
});
test('STA-09 • respecter le groupe de prix et mentionner les dates inconnues',async({page:p})=>{
 const h=await run(p,[A,{...B,e10_maj:'2026-08-03T08:00:00Z'},{...C,...absent,e10_maj:null}]);
 await chooseHours(p);await expect(review(p)).toBeHidden();
 await p.locator('#stationPriceView').selectOption('old');await open(p);await entry(p,'B').locator('summary').click();
 await expect(entry(p,'B')).toContainText('Prix ancien');await expect(entry(p,'C')).toHaveCount(0);
 await p.locator('#stationPriceView').selectOption('unknown');await expect(entry(p,'B')).toHaveCount(0);
 await entry(p,'C').locator('summary').click();await expect(entry(p,'C')).toContainText('non vérifiable');await h.intact();
});
test('STA-09 • un prix qui expire disparaît du groupe actif',async({page:p})=>{
 const h=await run(p,[A,{...B,e10_maj:'2026-09-10T10:00:02Z'}]);await chooseHours(p);await open(p);
 await entry(p,'B').locator('summary').focus();
 await p.clock.setFixedTime(new Date('2026-09-17T10:00:03Z'));
 await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(review(p)).toBeHidden();await expect(entry(p,'B')).toHaveCount(0);
 await expect(p.locator('#stationFilterCount')).toBeFocused();await h.intact();
});
test('STA-10 • une autre vue des horaires ne conserve pas les anciens motifs',async({page:p})=>{
 const h=await run(p);await chooseHours(p);await open(p);await expect(entry(p,'B')).toBeVisible();
 await chooseHours(p,'outside');await expect(review(p)).toBeHidden();await expect(list(p)).toHaveAttribute('data-station','D');
 await chooseHours(p,'unknown');await expect(review(p)).toBeHidden();await expect(list(p)).toHaveAttribute('data-station','B');await h.intact();
});
test('STA-11 • conserver le point et la fiche ouverte lorsque la comparaison avance',async({page:p})=>{
 const h=await run(p,[A,B,C],{size:2});await checked(p).check();await open(p);await entry(p,'B').locator('summary').click();
 await expect(entry(p,'B')).toContainText('Point 2');
 await p.locator('#continueStationsBtn').click();await expect(title(p)).toHaveText('2 stations à vérifier');
 await expect(entry(p,'B')).toHaveAttribute('open','');await expect(entry(p,'B')).toContainText('Point 2');
 await expect(entry(p,'C')).toContainText('Point 3');expect(h.tables).toBe(2);expect(h.prices).toBe(2);expect(h.errors).toEqual([]);
});
test('STA-12 • pagination indépendante, liste principale et clavier',async({page:p},info)=>{
 const h=await run(p,[A,...Array.from({length:12},(_,i)=>make('N'+i,i+2,absent))]);await chooseHours(p);await open(p);
 await expect(p.locator('#stationReviewRows details')).toHaveCount(10);await expect(title(p)).toHaveText('12 stations à vérifier');
 await p.locator('#stationReviewNext').press('Enter');await expect(p.locator('#stationReviewRows details')).toHaveCount(2);
 await expect(p.locator('#stationReviewRows summary').first()).toBeFocused();await expect(p.locator('#stationReviewPage')).toHaveText('Page 2 sur 2');
 await snap(p,info,'suite');await expect(list(p)).toHaveCount(1);await p.locator('#stationReviewPrev').click();
 await expect(p.locator('#stationReviewPage')).toHaveText('Page 1 sur 2');await h.intact();
});
test('STA-04 • les libellés externes restent du texte',async({page:p})=>{
 const h=await run(p,[A,{...B,adresse:'<b>Point eau</b>',services_service:['<i>Air</i>']}]);await checked(p).check();await open(p);
 await entry(p,'B').locator('summary').click();await expect(entry(p,'B')).toContainText('<b>Point eau</b>');
 await expect(entry(p,'B')).toContainText('<i>Air</i>');await expect(entry(p,'B').locator('b,i')).toHaveCount(0);await h.intact();
});
test('STA-11 • arrêt déjà confirmé, aucune substitution en filtrant',async({page:p})=>{
 const h=await run(p,[A,B]);await p.locator('[data-select="B"]').click();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toContainText('Aire B');h.initial=await h.state();await chooseHours(p);await open(p);
 await entry(p,'B').locator('summary').click();await expect(entry(p,'B')).toContainText('Arrêt déjà choisi');
 await expect(p.locator('#selectedStop')).toContainText('Aire B');await h.intact();
});
test('STA-10 • accès IGN et vue repliée après changement de trajet',async({page:p})=>{
 const h=await run(p,[A,B],{ign:true});await chooseHours(p);await open(p);await expect(entry(p,'B')).toBeVisible();await h.intact();
 await p.locator('#end').fill('Autre destination');await expect(review(p)).toBeHidden();await expect(entry(p,'B')).toHaveCount(0);
});
test('STA-10 • une autre route à vérifier reste signalée hors classement',async({page:p})=>{
 const h=await run(p,[{...A,geom:[45.002,5.002]},{...B,geom:[45.004,5.004]}],{alternative:true});
 await p.locator('#continueStationsBtn').click();await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await chooseHours(p);await open(p);await expect(entry(p,'B')).toContainText('Autre tracé V');
 await expect(entry(p,'B').locator('button')).toHaveCount(0);await p.locator('#maxDetourMin').fill('20');
 await expect(review(p)).toBeHidden();expect(h.errors).toEqual([]);
});
test('STA-12 • clavier, agrandissement et texte long',async({page:p},info)=>{
 const h=await run(p,[A,{...B,adresse:'Route'.repeat(22)}]);await chooseHours(p);
 await p.setViewportSize(readingSizes[info.project.name]);await enlargeText(p);
 await target44(title(p));await reachable(title(p));await title(p).press('Enter');
 const summary=entry(p,'B').locator('summary');await expect(summary).toBeVisible();await target44(summary);await summary.press('Enter');
 await expect(entry(p,'B')).toHaveAttribute('open','');await readingOverflow(p);await h.intact();
});
