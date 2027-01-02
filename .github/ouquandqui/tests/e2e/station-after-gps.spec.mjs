import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,end,watches,fix} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const original={id:'101',adresse:'Aire du test',ville:'Commune',cp:'38000',geom:[45,5.003],e10_prix:1.75,
 e10_maj:'2026-09-17T08:30:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes','Eau']};
const fresh=(patch={})=>({...original,adresse:'Aire publique',e10_prix:1.693,e10_maj:'2026-09-17T09:30:00Z',...patch});
const response=(...results)=>({results,total_count:results.length});
const ui=(p,id)=>p.locator('#'+id),click=(p,id)=>ui(p,id).click();
const photo=(p,t,n)=>p.screenshot().then(body=>t.attach('rappel-'+n,{body,contentType:'image/png'}));
const snapshot=p=>p.evaluate(()=>JSON.stringify([navTest.route(),localStorage,document.querySelector('#tripKm').textContent,gpsTest.gets]));
const review=p=>click(p,'gpsStopReview'),confirm=p=>click(p,'stationPreviewConfirm');
const status=p=>ui(p,'stationPreviewStatus');
async function setup(p,{ign=false,variant=false,service=false,priorRange=false}={}){
 const ctx=await fixture(p,{prepare:false,routeReply:url=>{
  const data=reply(url);
  if(variant&&data.waypoints.length===2&&url.includes('5.001,45;'))data.routes.push(road([[5.001,45],[5.002,45.002],end]));
  return data;
 }});
 Object.assign(ctx,{queries:[],list:0,table:0,body:response(fresh())});
 await p.evaluate(()=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>ok({coords:{longitude:gpsTest.gets++?5.001:5,latitude:45,accuracy:6},timestamp:Date.now()});
 });
 await p.route('https://data.economie.gouv.fr/**',r=>{
  const params=new URL(r.request().url()).searchParams;
  if(params.get('where')?.includes('within_distance')){
   ctx.list++;return r.fulfill({json:response(original)});
  }
  ctx.queries.push(Object.fromEntries(params));
  if(ctx.handle)return ctx.handle(r);
  return ctx.body===null?r.abort():r.fulfill({json:ctx.body});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  ctx.table++;const distances=[[0,220,950],[220,0,730],[950,730,0]];
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(a=>a.map(v=>v/10))}});
 });
 if(ign)await ui(p,'avoidHighways').check();
 await click(p,'gpsBtn');await click(p,'gpsConfirm');
 await click(p,'goBtn');await expect(ui(p,'status')).toContainText('Trajet prêt');
 if(priorRange){
  await ui(p,'rangeOptions').evaluate(e=>e.open=true);
  await setRange(p,'liters','5','15',true);
  await ui(p,'rangeCapacity').fill('40');
 }
 await click(p,'stationsBtn');await expect(p.locator('[data-select="101"]')).toBeEnabled();
 if(service){
  await ui(p,'stationFilters').evaluate(e=>e.open=true);
  await p.locator('#serviceChoices [value="Eau"]').check();
 }
 await p.locator('[data-select="101"]').click();await confirm(p);
 await expect(ui(p,'selectedStop')).toBeVisible();
 await open(p,{settings:false});await click(p,'previewOriginCheck');
 await expect(ui(p,'gpsResetLabel')).toContainText('revérifier la station');
 await ui(p,'gpsResetConfirmed').check();await click(p,'gpsConfirm');
 await expect(ui(p,'status')).toContainText('Départ GPS actualisé');
 await expect(ui(p,'gpsStopRecall')).toBeVisible();
 await expect(ui(p,'gpsStopAddress')).toContainText('Aire du test');
 await expect(ui(p,'selectedStop')).toBeHidden();
 expect(ctx.queries).toHaveLength(0);
 ctx.initial=await snapshot(p);ctx.count=ctx.calls.length;
 ctx.baseline=[ctx.list,ctx.table];
 return ctx;
}
async function intact(p,ctx){
 expect(await snapshot(p)).toBe(ctx.initial);
 expect(await watches(p)).toBe(0);
 await expect(ui(p,'selectedStop')).toBeHidden();
 await expect(ui(p,'gpsStopReview')).toBeFocused();
 expect(ctx.errors).toEqual([]);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • à la demande, réévaluer cette station, puis la confirmer sur le nouveau trajet',async({page:p},t)=>{
 const ctx=await setup(p,{ign});
 await expect(ui(p,'gpsStopReview')).toBeInViewport();
 await target44(ui(p,'gpsStopReview'));await target44(ui(p,'gpsStopDismiss'));
 if(!ign)await photo(p,t,'depart');
 await review(p);await expect(ui(p,'stationPreviewBody')).toBeVisible();
 expect(ctx.queries).toHaveLength(1);
 expect(Object.keys(ctx.queries[0]).sort()).toEqual(['limit','select','where']);
 expect(ctx.queries[0].where).toBe('id=101');expect(ctx.queries[0].limit).toBe('1');
 expect(ctx.calls).toHaveLength(ctx.count+1);
 const url=new URL(ctx.calls.at(-1)),pts='5.001,45;5.003,45;5.005,45.005';
 if(ign){
  const q=url.searchParams;
  expect([q.get('start'),q.get('intermediates'),q.get('end')].join(';')).toBe(pts);
  expect(q.get('constraints')).toBeTruthy();
 }else expect(url.pathname.endsWith('/'+pts)).toBe(true);
 await expect(ui(p,'stationPreviewContext')).toContainText('Aire publique');
 await expect(ui(p,'stationPreviewContext')).toContainText('1,693 €/L');
 await expect(ui(p,'stationPreviewPrice')).toContainText('11:30');
 await expect(ui(p,'stationQuoteRoute')).toContainText('157');
 await expect(ui(p,'stationPreviewOpening')).toContainText('Paris');
 await expect(ui(p,'selectedStop')).toBeHidden();
 await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 if(!ign){await photo(p,t,'offre');await checkAccessibility(p,t,'retour-station')}
 await confirm(p);
 await expect(ui(p,'selectedStop')).toContainText('Aire publique');
 await expect(ui(p,'gpsStopRecall')).toBeHidden();
 await expect(ui(p,'stationCards')).not.toContainText('OPTIMAL');
 await expect(ui(p,'stationCards')).toContainText('1,693');
 await checkOverflow(p);
 await expect(ui(p,'gpsStopGuide')).toBeFocused();
 await target44(ui(p,'gpsStopGuide'));await click(p,'gpsStopGuide');
 await expect(ui(p,'previewPlaces')).toContainText('Aire publique');
 await expect(ui(p,'previewOriginFix')).toContainText('±6');
 expect(await watches(p)).toBe(0);expect(await p.evaluate(()=>gpsTest.gets)).toBe(2);
 expect(ctx.errors).toEqual([]);
});
test('refuser la proposition laisse le nouveau départ et le trajet sans arrêt',async({page:p})=>{
 const ctx=await setup(p);await review(p);await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 await p.keyboard.press('Escape');await intact(p,ctx);
 await click(p,'gpsStopDismiss');await expect(ui(p,'gpsStopRecall')).toBeHidden();
 await expect(ui(p,'guidanceOpen')).toBeFocused();
 await open(p,{settings:false});await expect(ui(p,'previewPlaces')).not.toContainText('Station');
 expect(ctx.queries).toHaveLength(1);
});

test('nouveau prix à la deuxième demande seulement • sans classement ni réemploi du budget',async({page:p},t)=>{
 const ctx=await setup(p);
 await review(p);await expect(ui(p,'stationPreviewBody')).toBeVisible();
 await click(p,'stationPreviewCancel');await intact(p,ctx);
 ctx.body=response(fresh({e10_prix:1.55}));
 await review(p);await expect(ui(p,'stationPreviewContext')).toContainText('1,550');
 expect(ctx.queries).toHaveLength(2);expect(ctx.calls).toHaveLength(ctx.count+2);
 await confirm(p);
 await expect(ui(p,'stationCards')).toContainText('1,550');
 await expect(ui(p,'stationCards')).not.toContainText('1,693');
 await expect(ui(p,'stationCards').locator('.result-badge')).toHaveCount(0);
 await expect(ui(p,'budgetPrice')).not.toHaveValue('1.55');
 await photo(p,t,'confirme');
 await p.locator('[data-select="101"]').click();
 await expect(ui(p,'stationPreviewStatus')).toContainText('déjà confirmé');
 await expect(ui(p,'stationPreviewConfirm')).toBeHidden();
 await click(p,'stationPreviewClose');
 await click(p,'removeStopBtn');
 await expect(ui(p,'selectedStop')).toBeHidden();
 await expect(ui(p,'gpsStopRecall')).toBeHidden();
 await expect(ui(p,'gpsStopGuide')).toBeHidden();
 await expect(ui(p,'stationCards')).toBeEmpty();
 await open(p,{settings:false});await expect(ui(p,'previewPlaces')).not.toContainText('Station');
 expect(ctx.errors).toEqual([]);
});
for(const [label,cases] of [
 ['référence et coordonnées',[
  [response(),'absente'],[response(fresh(),fresh()),'ambiguë'],
  [response(fresh({id:'202'})),'référence'],[response(fresh({geom:[45.002,5.003]})),'changé'],
  [response(fresh({geom:null})),'localisable']
 ]],
 ['prix et rupture',[
  [response(fresh({e10_rupture_type:'temporaire'})),'indisponible'],
  [response(fresh({e10_prix:null})),'sans prix'],
  [response(fresh({e10_maj:null})),'sans date'],
  [response(fresh({e10_maj:'2026-09-01T10:00:00Z'})),'ancien']
 ]]
])test(label+' • aucun accès demandé si la fiche ne convient pas',async({page:p})=>{
 const ctx=await setup(p);
 for(const [data,reason] of cases){
  ctx.body=data;
  await review(p);await expect(status(p)).toContainText(reason);
  await expect(ui(p,'stationPreviewBody')).toBeHidden();
  await expect(ui(p,'stationPreviewConfirm')).toBeDisabled();
  await click(p,'stationPreviewClose');await intact(p,ctx);
 }
 expect(ctx.calls).toHaveLength(ctx.count);
});
test('service manquant et horaires inconnus ne satisfont pas les filtres stricts',async({page:p})=>{
 const ctx=await setup(p,{service:true});
 ctx.body=response(fresh({services_service:[]}));
 await review(p);await expect(status(p)).toContainText('Service demandé');
 await click(p,'stationPreviewCancel');await intact(p,ctx);
 ctx.body=response(fresh({horaires_automate_24_24:null,horaires:null}));
 await ui(p,'stationOpeningFilter').selectOption('compatible');
 await review(p);await expect(status(p)).toContainText('Horaires incompatibles');
 await click(p,'stationPreviewCancel');await intact(p,ctx);
 await ui(p,'stationOpeningFilter').selectOption('all');
 await review(p);await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 await expect(ui(p,'stationPreviewOpening')).toContainText(/inconnu|non renseign|non vérifi|indisponible/i);
});
test('changement de variante • le nouveau tracé doit être accepté séparément',async({page:p})=>{
 const ctx=await setup(p,{variant:true});
 await p.locator('#routeChoices [data-route-choice="1"]').click();await click(p,'routeChoiceConfirm');
 const prior=await p.evaluate(()=>navTest.route());
 await review(p);
 await expect(ui(p,'variantWarning')).toBeVisible();
 await expect(ui(p,'stationPreviewConfirm')).toBeDisabled();
 await ui(p,'acceptVariant').check();await confirm(p);
 await expect(ui(p,'selectedStop')).toContainText('Aire publique');
 expect(await p.evaluate(()=>navTest.route())).toBe(prior);
 await click(p,'removeStopBtn');expect(await p.evaluate(()=>navTest.route())).toBe(prior);
 expect(ctx.errors).toEqual([]);
});
test('aucune distance héritée quand le calcul des étapes est incomplet',async({page:p})=>{
 const ctx=await setup(p);
 ctx.control.reply=r=>{
  const data=reply(r.request().url());data.routes[0].legs.pop();
  return r.fulfill({json:data});
 };
 await review(p);await expect(status(p)).toContainText('Accès routier');
 await expect(ui(p,'stationPreviewConfirm')).toBeDisabled();
 await click(p,'stationPreviewCancel');await intact(p,ctx);
});
for(const stage of ['fiche','route'])test('annuler pendant la demande '+stage+' et ignorer la réponse tardive',async({page:p})=>{
 const ctx=await setup(p);
 let release;
 const arrived=new Promise(resolve=>{
  const waitRoute=async r=>{
   await new Promise(done=>{release=done;resolve()});
   await r.fulfill({json:stage==='fiche'?ctx.body:reply(r.request().url())}).catch(()=>{});
  };
  if(stage==='fiche')ctx.handle=waitRoute;else ctx.control.reply=waitRoute;
 });
 await review(p);await arrived;await p.keyboard.press('Escape');
 await intact(p,ctx);await click(p,'gpsStopDismiss');release();
 await open(p,{settings:false});await expect(ui(p,'previewPlaces')).not.toContainText('Station');
 expect(ctx.calls).toHaveLength(ctx.count+(stage==='route'?1:0));
 expect(ctx.errors).toEqual([]);
});
test('recalcul de plus de cinq minutes • garder le nouveau trajet sans adopter un ancien devis',async({page:p})=>{
 const ctx=await setup(p);await review(p);
 await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 await p.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await ui(p,'stationPreviewConfirm').evaluate(e=>e.click());
 await expect(ui(p,'stationQuoteBlock')).toContainText('expirée');
 await expect(ui(p,'stationPreviewConfirm')).toBeDisabled();
 await click(p,'stationPreviewCancel');await intact(p,ctx);
});
test('modifier le carburant, puis changer de destination écarte les données précédentes',async({page:p})=>{
 const ctx=await setup(p);
 await ui(p,'fuel').selectOption('E85');
 await review(p);await expect(status(p)).toContainText('E85 indisponible');
 await click(p,'stationPreviewClose');
 await ui(p,'end').fill('Nouveau lieu');
 await expect(ui(p,'gpsStopRecall')).toBeHidden();
 await expect(ui(p,'gpsStopAddress')).toHaveText('');
 expect(ctx.calls).toHaveLength(ctx.count);expect(ctx.errors).toEqual([]);
});
test('deuxième calcul impossible, puis nouvelle tentative explicite',async({page:p})=>{
 const ctx=await setup(p);
 ctx.body=null;await review(p);await expect(status(p)).toContainText('Arrêt non confirmé');
 await click(p,'stationPreviewCancel');await intact(p,ctx);
 ctx.body=response(fresh());await review(p);await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 await click(p,'stationPreviewClose');await intact(p,ctx);
});
test('lecture à 200 % et clavier • offre de vérification et refus',async({page:p},t)=>{
 const ctx=await setup(p);await enlargeText(p);
 await readingOverflow(p);
 for(const id of ['gpsStopDismiss','gpsStopReview']){
  await target44(ui(p,id));await reachable(ui(p,id));
 }
 await photo(p,t,'lecture');
 await p.keyboard.press('Enter');await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 await p.keyboard.press('Escape');await intact(p,ctx);
});

test('un critère modifié après le calcul empêche l’adoption',async({page:p})=>{
 const ctx=await setup(p);
 await review(p);await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
 await ui(p,'maxDetourKm').evaluate(e=>e.value='2');
 await click(p,'stationPreviewConfirm');
 await expect(ui(p,'stationPreviewDialog')).toBeHidden();await intact(p,ctx);
});
test('une nouvelle recherche ordinaire efface le rappel et conserve la confirmation habituelle',async({page:p})=>{
 const ctx=await setup(p);await click(p,'stationsBtn');
 await expect(p.locator('[data-select="101"]')).toBeVisible();
 await expect(ui(p,'gpsStopRecall')).toBeHidden();
 expect(ctx.queries).toHaveLength(0);
 await p.locator('[data-select="101"]').click();await confirm(p);
 await expect(ui(p,'selectedStop')).toContainText('Aire du test');
 await expect(ui(p,'gpsStopGuide')).toBeHidden();
 expect(ctx.errors).toEqual([]);
});

const adjust=p=>click(p,'gpsRangeOpen'),apply=p=>click(p,'gpsRangeApply');
const summary=p=>ui(p,'gpsRangeSummary'),dialog=p=>ui(p,'gpsRangeDialog');
async function setRange(p,mode,value,reserve,strict=false){
 await ui(p,'rangeMode').selectOption(mode);
 await ui(p,'rangeValue').fill(value);
 await ui(p,'reserveKm').fill(reserve);
 if(strict)await ui(p,'rangeOnly').check();
}
async function noCheck(p,ctx){
 expect(ctx.queries).toHaveLength(0);expect(ctx.calls).toHaveLength(ctx.count);
 expect([ctx.list,ctx.table]).toEqual(ctx.baseline);expect(await snapshot(p)).toBe(ctx.initial);
 expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
}
test.describe('Portée GPS',()=>{
 for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le nouveau niveau est à saisir, retour puis consultation distincte',async({page:p},t)=>{
  const ctx=await setup(p,{ign,priorRange:true});
  await expect(summary(p)).toContainText('Autonomie inconnue · Sans filtre');
  await adjust(p);await expect(ui(p,'rangeMode')).toBeFocused();
  await expect(ui(p,'rangeMode')).toHaveValue('none');
  await expect(ui(p,'rangeOnly')).not.toBeChecked();
  await expect(ui(p,'rangeOnly')).toBeDisabled();
  await expect(ui(p,'rangeValue')).toHaveValue('');await expect(ui(p,'rangeCapacity')).toHaveValue('');
  await expect(ui(p,'reserveKm')).toHaveValue('15');
  await setRange(p,'km','62.5','10',true);
  await expect(ui(p,'rangeStatus')).toContainText('52,5 km utiles');
  await apply(p);await expect(dialog(p)).toBeHidden();
  await expect(summary(p)).toContainText('52,5 km utiles · réserve 10 km · Filtre actif');
  await expect(ui(p,'gpsStopReview')).toBeFocused();
  await expect(p.locator('#rangeOptions #rangeMode')).toHaveValue('km');
  await expect(p.locator('#rangeOptions + #rangeStatus')).toHaveCount(1);
  await noCheck(p,ctx);
  if(!ign)await photo(p,t,'portee');
  await review(p);await expect(ui(p,'gpsRangeMargin')).toContainText('52,3 km');
  expect(ctx.queries).toHaveLength(1);
  await confirm(p);await expect(ui(p,'gpsStopGuide')).toBeFocused();
  await expect(ui(p,'gpsStopRecall')).toBeHidden();
  await click(p,'gpsStopGuide');await expect(ui(p,'previewPlaces')).toContainText('Aire publique');
  expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('litres et capacité du profil • corriger le niveau sans changer le véhicule',async({page:p},t)=>{
  const car={id:'car',name:'Citadine',type:'car',fuel:'E10',cons:6.25,liters:40,capacity:42.25};
  await p.addInitScript(data=>localStorage.setItem('dragonroute.profile.v4.public',JSON.stringify(data)),
   {version:4,vehicles:[car],activeVehicleId:car.id,preferences:{defaultMode:'car',lastMode:null,theme:'day'},folders:[],addresses:[],stations:[]});
  const ctx=await setup(p);await adjust(p);
  await setRange(p,'liters','12.5','30',true);
  await expect(ui(p,'gpsRangeContext')).toContainText('6,25 L/100 km');
  await click(p,'rangeTankUse');await expect(ui(p,'rangeCapacity')).toHaveValue('42.25');
  await ui(p,'rangeValue').fill('50');await apply(p);
  await expect(ui(p,'rangeValue')).toBeFocused();await expect(ui(p,'rangeOnly')).toBeChecked();
  await expect(ui(p,'rangeStatus')).toContainText('42,25 L');
  await ui(p,'rangeValue').fill('12.5');await ui(p,'rangeCapacity').fill('35');
  await expect(ui(p,'rangeStatus')).toContainText('170,0 km utiles');
  await photo(p,t,'litres');await checkOverflow(p);await checkAccessibility(p,t,'autonomie-rappel');
  await apply(p);await expect(summary(p)).toContainText('170,0 km utiles');
  await noCheck(p,ctx);
  await review(p);await expect(ui(p,'gpsRangeMargin')).toContainText('169,8 km');
  await click(p,'stationPreviewCancel');await intact(p,ctx);
 });
 for(const action of ['Escape','gpsRangeCancel','gpsRangeClose'])test(action+' • une modification abandonnée restitue les champs et le filtre',async({page:p})=>{
  const ctx=await setup(p);
  await adjust(p);await setRange(p,'liters','6.2','10',true);
  await ui(p,'rangeCapacity').fill('28');await apply(p);
  const before=await ui(p,'rangeStatus').textContent();
  await p.clock.setFixedTime(new Date('2026-09-17T10:01:05Z'));
  await adjust(p);await ui(p,'rangeMode').selectOption('none');
  await setRange(p,'km','15','5');
  if(action==='Escape')await p.keyboard.press(action);else await click(p,action);
  await expect(dialog(p)).toBeHidden();await expect(ui(p,'gpsRangeOpen')).toBeFocused();
  await expect(ui(p,'rangeStatus')).toHaveText(before);
  await expect(ui(p,'rangeCapacity')).toHaveValue('28');
  await expect(ui(p,'rangeValue')).toHaveValue('6.2');
  await expect(ui(p,'rangeMode')).toHaveValue('liters');
  await expect(ui(p,'reserveKm')).toHaveValue('10');await expect(ui(p,'rangeOnly')).toBeChecked();
  await noCheck(p,ctx);
 });
 test('autonomie inconnue ou réserve invalide • aucune recherche silencieuse',async({page:p})=>{
  const ctx=await setup(p);await adjust(p);await setRange(p,'km','50','30',true);
  await ui(p,'reserveKm').fill('501');await apply(p);
  await expect(ui(p,'reserveKm')).toBeFocused();
  await ui(p,'reserveKm').fill('0');await ui(p,'rangeValue').fill('');await apply(p);
  await expect(ui(p,'rangeValue')).toBeFocused();await expect(ui(p,'rangeOnly')).toBeChecked();
  await expect(ui(p,'rangeStatus')).toContainText('Filtre de portée conservé');
  await ui(p,'rangeValue').fill('0');await apply(p);
  await expect(summary(p)).toContainText('0,0 km utiles');
  await noCheck(p,ctx);
  await review(p);await expect(status(p)).toContainText('Il manque environ');
  await expect(ui(p,'stationPreviewConfirm')).toBeDisabled();
  await click(p,'stationPreviewCancel');await intact(p,ctx);
  await adjust(p);await ui(p,'rangeValue').fill('1');await apply(p);
  expect(ctx.queries).toHaveLength(1);
  await review(p);await expect(ui(p,'gpsRangeMargin')).toContainText('842 m');
  await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();expect(ctx.queries).toHaveLength(2);
 });
 test('hors portée sans filtre • la marge et la confirmation supplémentaire restent visibles',async({page:p},t)=>{
  const ctx=await setup(p);await adjust(p);await setRange(p,'km','10','12');await apply(p);
  await noCheck(p,ctx);await review(p);
  await expect(ui(p,'gpsRangeMargin')).toContainText('Il manque environ 2,2 km');
  await expect(ui(p,'stationPreviewConfirm')).toBeDisabled();
  await photo(p,t,'marge');
  await ui(p,'stationPreviewAcceptRange').check();
  await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
  await click(p,'stationPreviewCancel');await intact(p,ctx);
  await adjust(p);await ui(p,'rangeMode').selectOption('none');await apply(p);await review(p);
  await expect(ui(p,'gpsRangeMargin')).toBeHidden();await expect(ui(p,'stationPreviewContext')).toContainText('Autonomie inconnue');
 });
 test('une modification depuis les stations reste visible dans le rappel et le filtre strict bloque la vérification',async({page:p})=>{
  const ctx=await setup(p);await ui(p,'rangeOptions').evaluate(e=>e.open=true);
  await setRange(p,'km','120','20',true);await expect(summary(p)).toContainText('100,0 km');
  await ui(p,'rangeValue').fill('');await review(p);
  await expect(dialog(p)).toBeVisible();await expect(ui(p,'rangeValue')).toBeFocused();
  await expect(ui(p,'rangeOnly')).toBeChecked();await noCheck(p,ctx);
  await ui(p,'rangeValue').fill('90');await apply(p);
  await expect(summary(p)).toContainText('70,0 km');await noCheck(p,ctx);
  await click(p,'gpsStopDismiss');await expect(summary(p)).toHaveText('');
  await expect(ui(p,'rangeValue')).toHaveValue('90');await expect(ui(p,'rangeOnly')).toBeChecked();
 });
 test('départ modifié pendant la saisie • aucun brouillon ne rejoint le prochain trajet',async({page:p})=>{
  const ctx=await setup(p);await adjust(p);
  await setRange(p,'km','120','20',true);
  await ui(p,'start').evaluate(e=>{e.value='Lyon';e.dispatchEvent(new Event('input',{bubbles:true}))});
  await expect(dialog(p)).toBeHidden();await expect(ui(p,'gpsStopRecall')).toBeHidden();
  await expect(p.locator('#rangeOptions #rangeMode')).toHaveValue('none');
  await expect(ui(p,'rangeValue')).toHaveValue('');await expect(ui(p,'rangeOnly')).not.toBeChecked();
  expect(ctx.queries).toHaveLength(0);expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('lecture agrandie et clavier • joindre les commandes et revenir à la station',async({page:p},t)=>{
  const ctx=await setup(p);await enlargeText(p);
  await target44(ui(p,'gpsRangeOpen'));await reachable(ui(p,'gpsRangeOpen'));await p.keyboard.press('Enter');
  await setRange(p,'liters','6.2','10',true);
  await checkOverflow(p);await readingOverflow(p);
  for(const id of ['gpsRangeClose','rangeMode','rangeValue','reserveKm','rangeCapacity','gpsRangeCancel','gpsRangeApply']){
   await target44(ui(p,id));await reachable(ui(p,id));
  }
  await photo(p,t,'reglage');await p.keyboard.press('Enter');
  await expect(ui(p,'gpsStopReview')).toBeFocused();await readingOverflow(p);await noCheck(p,ctx);
 });
 test('en guidage, reprendre la réserve choisie sans inventer un nouveau relevé du niveau',async({page:p})=>{
  const ctx=await setup(p,{priorRange:true});await adjust(p);
  await setRange(p,'liters','6.2','12.5',true);await apply(p);await noCheck(p,ctx);
  await review(p);await expect(ui(p,'gpsRangeMargin')).toContainText('87,3 km');await confirm(p);
  await click(p,'gpsStopGuide');expect(await watches(p)).toBe(0);
  await click(p,'guidanceStart');await expect.poll(()=>watches(p)).toBe(1);
  await fix(p,[5.001,45],{speed:0});
  if(!await ui(p,'guidanceRangeOpen').isVisible())await click(p,'guidanceMoreButton');
  await click(p,'guidanceRangeOpen');
  await expect(ui(p,'guidanceRangeOrigin')).toHaveText('Réglages du départ');
  await expect(ui(p,'guidanceRangeReserve')).toHaveValue('12.5');
  await expect(ui(p,'guidanceRangeAmount')).toHaveValue('');
  await expect(ui(p,'guidanceRangeUsable')).toBeHidden();
  expect(ctx.queries).toHaveLength(1);expect(ctx.errors).toEqual([]);
 });
});

const pending=p=>ui(p,'previewPendingStop');
async function pendingPreview(p){
 await open(p,{settings:false});await expect(pending(p)).toBeVisible();
 await expect(ui(p,'previewPendingAddress')).toContainText('Aire du test');
 await expect(ui(p,'previewPlaces')).not.toContainText('Aire du test');
 await expect(ui(p,'guidanceStart')).toHaveText('▶ Démarrer sans cet arrêt');
 await expect(ui(p,'previewPendingReturn')).toBeFocused();
}
async function point(p,lon=5.002){
 await p.evaluate(x=>{navigator.geolocation.getCurrentPosition=(ok,deny)=>{
  gpsTest.gets++;
  if(!x)return deny({code:1});
  ok({coords:{longitude:x,latitude:45,accuracy:4},timestamp:Date.now()});
 }},lon);
 await click(p,'previewOriginCheck');
}
async function refresh(p,lon=5.002){
 await point(p,lon);
 await expect(ui(p,'gpsRefreshEffect')).toContainText('station restera à revérifier');
 await expect(ui(p,'gpsResetChoice')).toBeHidden();
 await click(p,'gpsConfirm');
 await expect(ui(p,'guidanceDialog')).toBeHidden();
 await expect(ui(p,'gpsStopReview')).toBeVisible();
 await expect(summary(p)).toContainText('Autonomie inconnue');
}
test.describe('Station en attente',()=>{
 for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • deux nouveaux relevés successifs, prix et distance uniquement au dernier départ',async({page:p},t)=>{
  const ctx=await setup(p,{ign});
  await adjust(p);await setRange(p,'km','80','20',true);await apply(p);
  await pendingPreview(p);await noCheck(p,ctx);
  for(const id of ['previewPendingReturn','guidanceStart','guidanceMoreButton']){
   await expect(ui(p,id)).toBeInViewport({ratio:.97});
  }
  if(!ign){await photo(p,t,'attente');await checkAccessibility(p,t,'station-en-attente')}
  await refresh(p);await expect(ui(p,'rangeValue')).toHaveValue('');
  await expect(ui(p,'rangeOnly')).not.toBeChecked();
  await pendingPreview(p);await refresh(p,5.0025);
  await expect(ui(p,'gpsStopRecall')).not.toContainText('€/L');
  await pendingPreview(p);await click(p,'previewPendingReturn');
  await expect(ui(p,'gpsStopReview')).toBeFocused();await expect(ui(p,'guidanceDialog')).toBeHidden();
  expect(ctx.queries).toHaveLength(0);expect(ctx.calls).toHaveLength(ctx.count+2);
  expect(await watches(p)).toBe(0);
  ctx.body=response(fresh({e10_prix:1.824}));
  await review(p);await expect(ui(p,'stationPreviewConfirm')).toBeEnabled();
  await expect(ui(p,'stationQuoteRoute')).toContainText('39 m');
  await expect(ui(p,'stationPreviewContext')).toContainText('1,824');
  const url=new URL(ctx.calls.at(-1)),pa=url.searchParams;
  const points=ign?[pa.get('start'),pa.get('intermediates'),pa.get('end')].join(';'):url.pathname.split('/').at(-1);
  expect(points).toBe('5.0025,45;5.003,45;5.005,45.005');
  expect(ctx.queries).toHaveLength(1);
  if(!ign)await photo(p,t,'revue');
  await confirm(p);await click(p,'gpsStopGuide');
  await expect(pending(p)).toBeHidden();await expect(ui(p,'previewPendingAddress')).toHaveText('');
  await expect(ui(p,'previewPlaces')).toContainText('Aire publique');
  await expect(ui(p,'guidanceStart')).toHaveText('▶ Démarrer');
  expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('retour, Échap et refus explicite • ne pas faire revenir un arrêt écarté',async({page:p})=>{
  const ctx=await setup(p);await pendingPreview(p);await p.keyboard.press('Escape');
  await expect(ui(p,'previewPendingAddress')).toHaveText('');
  await pendingPreview(p);await click(p,'previewPendingReturn');await intact(p,ctx);
  await click(p,'gpsStopDismiss');await open(p,{settings:false});await point(p);await click(p,'gpsConfirm');
  await expect(ui(p,'guidanceDialog')).toBeHidden();
  await expect(ui(p,'gpsStopRecall')).toBeHidden();await expect(ui(p,'gpsStopAddress')).toHaveText('');
  await open(p,{settings:false});await expect(pending(p)).toBeHidden();
  await expect(ui(p,'guidanceStart')).toHaveText('▶ Démarrer');
  expect(ctx.queries).toHaveLength(0);expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('mesure refusée ou identique, la station et la portée restent disponibles',async({page:p})=>{
  const ctx=await setup(p);await adjust(p);await setRange(p,'km','40','15',true);await apply(p);
  await pendingPreview(p);await point(p,null);await expect(ui(p,'gpsConfirm')).toBeDisabled();await click(p,'gpsCancel');
  await point(p,5.001);await expect(ui(p,'gpsConfirm')).toBeHidden();await click(p,'gpsCancel');
  await click(p,'previewPendingReturn');await expect(summary(p)).toContainText('25,0 km utiles');
  await expect(ui(p,'rangeOnly')).toBeChecked();
  expect(ctx.queries).toHaveLength(0);expect(ctx.calls).toHaveLength(ctx.count);
  expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('recalcul incomplet puis nouvelle tentative • garder le trajet et le rappel jusqu’au succès',async({page:p})=>{
  const ctx=await setup(p);await pendingPreview(p);await point(p);
  ctx.control.reply=r=>r.fulfill({json:{code:'NoRoute',routes:[]}});
  await click(p,'gpsConfirm');await expect(ui(p,'gpsStatus')).toContainText('Trajet conservé');
  await click(p,'gpsCancel');await expect(pending(p)).toBeVisible();
  expect(await p.evaluate(()=>navTest.route())).toBe(JSON.parse(ctx.initial)[0]);
  ctx.control.reply=null;await refresh(p);await pendingPreview(p);
  expect(ctx.queries).toHaveLength(0);expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 for(const stage of ['remplacement','démarrage'])test('annulation pendant le '+stage+' • ignorer les réponses tardives',async({page:p})=>{
  const ctx=await setup(p);await pendingPreview(p);
  let release;
  const arrived=new Promise(resolve=>{
   ctx.control.reply=async r=>{
    await new Promise(done=>{release=done;resolve()});
    await r.fulfill({json:reply(r.request().url())}).catch(()=>{});
   };
  });
  if(stage==='remplacement'){await point(p);await click(p,'gpsConfirm');await arrived;await click(p,'gpsCancel')}
  else{await click(p,'guidanceStart');await arrived;await expect(pending(p)).toBeHidden()}
  await click(p,'guidanceClose');await expect(ui(p,'guidanceDialog')).toBeHidden();
  release();ctx.control.reply=null;await pendingPreview(p);
  await click(p,'previewPendingReturn');await expect(ui(p,'gpsStopReview')).toBeFocused();
  expect(ctx.queries).toHaveLength(0);expect(await watches(p)).toBe(0);
  expect(await p.evaluate(()=>navTest.route())).toBe(JSON.parse(ctx.initial)[0]);expect(ctx.errors).toEqual([]);
 });
 for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • partir directement efface le rappel sans solliciter la station',async({page:p})=>{
  const ctx=await setup(p,{ign});await pendingPreview(p);
  await click(p,'guidanceStart');await expect.poll(()=>watches(p)).toBe(1);
  await fix(p,[5.001,45]);await expect(pending(p)).toBeHidden();
  await expect(ui(p,'previewPendingAddress')).toHaveText('');
  const url=new URL(ctx.calls.at(-1)),pa=url.searchParams;
  if(ign){expect(pa.get('intermediates')).toBeFalsy();expect(pa.get('start')).toBe('5.001,45')}
  else expect(url.pathname.endsWith('5.001,45;5.005,45.005')).toBe(true);
  await click(p,'guidanceClose');await expect(ui(p,'gpsStopRecall')).toBeHidden();
  await open(p,{settings:false});await expect(ui(p,'guidanceStart')).toHaveText('▶ Démarrer');
  await expect(pending(p)).toBeHidden();expect(ctx.queries).toHaveLength(0);expect(ctx.errors).toEqual([]);
 });
 test('révision d’une variante • garder la confirmation propre à la variante',async({page:p})=>{
  const ctx=await setup(p,{variant:true});
  await p.locator('#routeChoices [data-route-choice="1"]').click();await click(p,'routeChoiceConfirm');
  await pendingPreview(p);await point(p);
  await expect(ui(p,'gpsConfirm')).toBeDisabled();
  await expect(ui(p,'gpsResetLabel')).toContainText('variante T2');
  await expect(ui(p,'gpsResetLabel')).not.toContainText('station choisie');
  await ui(p,'gpsResetConfirmed').check();await click(p,'gpsConfirm');
  await expect(ui(p,'guidanceDialog')).toBeHidden();await expect(ui(p,'gpsStopRecall')).toBeVisible();
  expect(ctx.queries).toHaveLength(0);expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('changement de destination • fermer le relevé et vider le rappel, même en cas de réponse tardive',async({page:p})=>{
  const ctx=await setup(p);await pendingPreview(p);
  await p.evaluate(()=>{navigator.geolocation.getCurrentPosition=ok=>gpsTest.finish=ok});
  await click(p,'previewOriginCheck');
  await ui(p,'end').evaluate(e=>{e.value='Paris';e.dispatchEvent(new Event('input',{bubbles:true}))});
  await p.evaluate(()=>gpsTest.finish({coords:{longitude:5.002,latitude:45,accuracy:5},timestamp:Date.now()}));
  await expect(ui(p,'gpsDialog')).toBeHidden();await expect(ui(p,'gpsStopRecall')).toBeHidden();
  await expect(ui(p,'previewPendingAddress')).toHaveText('');
  expect(ctx.queries).toHaveLength(0);expect(ctx.calls).toHaveLength(ctx.count);
  expect(await watches(p)).toBe(0);expect(ctx.errors).toEqual([]);
 });
 test('clavier et texte agrandi • retour au rappel sans interrogation de la station',async({page:p},t)=>{
  const ctx=await setup(p);await enlargeText(p);await pendingPreview(p);
  await readingOverflow(p);await checkOverflow(p);
  for(const id of ['guidanceStart','previewPendingReturn']){
   await target44(ui(p,id));await reachable(ui(p,id));
  }
  await photo(p,t,'choix');await p.keyboard.press('Enter');
  await expect(ui(p,'gpsStopReview')).toBeFocused();await noCheck(p,ctx);
 });
});
