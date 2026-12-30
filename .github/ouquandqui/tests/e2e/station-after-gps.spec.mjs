import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,end,watches} from '../helpers/navigation.mjs';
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
async function setup(p,{ign=false,variant=false,service=false}={}){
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
