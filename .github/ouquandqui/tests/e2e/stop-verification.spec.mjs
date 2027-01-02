import {test,expect} from '@playwright/test';
import {fixture,watches,reply,start,end,road} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const base={id:'101',adresse:'Aire du test',ville:'Commune',cp:'38000',geom:[45,5.003],e10_prix:1.75,
 e10_maj:'2026-09-17T08:30:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes','Eau']};
const fresh=(patch={})=>({...base,e10_prix:1.693,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
const check=p=>p.locator('#verifyStop'),notice=p=>p.locator('#stopCheckStatus'),budget=p=>p.locator('#budgetPrice');
const use=p=>p.locator('#useStationPrice'),apply=p=>p.locator('#useVerifiedPrice');
const details=p=>p.locator('#stopCheckDetails'),go=p=>p.locator('#guidanceStart');
const route=p=>p.evaluate(()=>[navTest.route(),JSON.stringify({...localStorage}),document.getElementById('selectedStop').textContent]);
const snap=async(p,t,name)=>{
 await p.locator('#selectedStop').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
 await t.attach('arret-verifie-'+name,{body:await p.screenshot(),contentType:'image/png'});
};
async function choose(p,id='101'){
 await p.locator('[data-select="'+id+'"]').click();await p.locator('#stationPreviewConfirm').click();
 await expect(p.locator('#selectedStop')).toBeVisible();
}
async function setup(p,config={}){
 const row=config.alt?{...base,geom:[45.002,5.002]}:base;
 const h=await fixture(p,{ign:!!config.ign,routeReply:url=>{
  const data=reply(url);
  if(config.alt&&data.waypoints.length===2)data.routes.push(road([start,[5.002,45.002],end]));
  return data;
 }});
 Object.assign(h,{list:0,table:0,queries:[],body:replyFor(fresh({geom:row.geom})),...config});
 await p.evaluate(()=>{gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>{gpsTest.gets++}});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  const params=new URL(r.request().url()).searchParams;
  if(params.get('where')?.includes('within_distance')){
   h.list++;return r.fulfill({json:replyFor(row)});
  }
  h.queries.push(params);
  if(h.handle)return h.handle(r);
  if(h.body===null)return r.abort();
  return r.fulfill({json:h.body});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  h.table++;const distances=[[0,220,950],[220,0,730],[950,730,0]];
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(a=>a.map(v=>v/10))}});
 });
 if(config.alt){
  await p.locator('#routeChoices [data-route-choice="1"]').click();await p.locator('#routeChoiceConfirm').click();
 }
 await p.locator('#stationsBtn').click();await expect(p.locator('[data-select="101"]')).toBeEnabled();
 if(config.strict||config.service)await p.locator('#stationFilters').evaluate(e=>e.open=true);
 if(config.strict)await p.locator('#stationOpeningFilter').selectOption('compatible');
 if(config.service)await p.locator('#serviceChoices [value="Eau"]').check();
 await choose(p);await expect(check(p)).toBeVisible();h.original=await route(p);h.requests=[h.calls.length,h.list,h.table];
 h.beforeList=await p.locator('#stationCards').innerText();return h;
}
async function intact(p,h){
 expect(await route(p)).toEqual(h.original);
 expect([h.calls.length,h.list,h.table]).toEqual(h.requests);expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(0);expect(h.errors).toEqual([]);
}
async function verify(p,text){
 await check(p).click();await expect(notice(p)).toContainText(text);
 await expect(check(p)).toContainText('Revérifier');
}
test('CAL-06 • baisse du prix, reprise volontaire sans changer le classement',async({page:p},t)=>{
 const h=await setup(p);expect(h.queries).toHaveLength(0);
 await verify(p,'−0,057 €/L');await expect(notice(p)).toContainText('1,693 €/L');
 await expect(budget(p)).toHaveValue('');expect(await p.locator('#stationCards').innerText()).toBe(h.beforeList);
 await details(p).locator('summary').click();await expect(details(p)).toContainText('1,750');
 await expect(details(p)).toContainText('Données reçues le');await snap(p,t,'prix');
 await checkOverflow(p);await checkAccessibility(p,t,'arret-prix');
 await apply(p).click();await expect(budget(p)).toHaveValue('1.693');await expect(apply(p)).toBeDisabled();
 await expect(p.locator('#budgetSource')).toContainText('1,693');await intact(p,h);
 expect(h.queries).toHaveLength(1);const q=h.queries[0];expect(q.get('where')).toBe('id=101');expect(q.get('limit')).toBe('1');
 expect([...q.keys()].sort()).toEqual(['limit','select','where']);expect(q.get('select')).toContain('e10_rupture_type');
});
test('CAL-06 • hausse et retrait explicite de la référence issue de la station',async({page:p})=>{
 const h=await setup(p,{body:replyFor(fresh({e10_prix:1.8}))});await use(p).click();
 await expect(budget(p)).toHaveValue('1.75');await verify(p,'+0,050');
 await expect(notice(p)).toContainText('Ancien prix retiré');await expect(budget(p)).toHaveValue('');
 await use(p).click();await expect(budget(p)).toHaveValue('1.8');await intact(p,h);
});
test('CAL-06 • conservation du prix manuel jusqu’à un choix explicite',async({page:p})=>{
 const h=await setup(p);await budget(p).fill('1.61');await verify(p,'1,693');
 await expect(budget(p)).toHaveValue('1.61');await expect(apply(p)).toContainText('Remplacer');
 await apply(p).click();await expect(budget(p)).toHaveValue('1.693');await intact(p,h);
});
test('STA-09 • rupture et retour à la station avant toute lecture GPS',async({page:p},t)=>{
 const h=await setup(p,{body:replyFor(fresh({e10_rupture_type:'temporaire'}))});
 await use(p).click();await verify(p,'signalé indisponible');await expect(apply(p)).toBeHidden();
 await expect(budget(p)).toHaveValue('');await expect(use(p)).toBeDisabled();
 await p.locator('#guidanceOpen').click();await expect(go(p)).toBeDisabled();
 await expect(p.locator('#guidanceStationOpening')).toContainText('indisponible');await snapGuide(p,t);
 await p.locator('#guidanceStationReview').click();await expect(check(p)).toBeFocused();await intact(p,h);
 h.body=replyFor(fresh());await verify(p,'1,693');await p.locator('#guidanceOpen').click();
 await expect(go(p)).toBeEnabled();await intact(p,h);
});
async function snapGuide(p,t){
 await t.attach('arret-verifie-guidage',{body:await p.screenshot(),contentType:'image/png'});
}
test('STA-09 • aucune remise en circulation d’une rupture après une panne',async({page:p})=>{
 const h=await setup(p,{body:replyFor(fresh({e10_rupture_type:'définitive'}))});await verify(p,'indisponible');
 h.body=replyFor(fresh({e10_prix:null}));await verify(p,'Fin de rupture à confirmer');
 await expect(apply(p)).toBeHidden();
 h.body=null;await verify(p,'Informations indisponibles');await expect(notice(p)).toContainText('E10 signalé indisponible');
 await expect(use(p)).toBeDisabled();await p.locator('#guidanceOpen').click();await expect(go(p)).toBeDisabled();await intact(p,h);
});
test('STA-10 • un service requis absent reste éliminatoire',async({page:p},t)=>{
 const h=await setup(p,{service:true,body:replyFor(fresh({services_service:['Lavage']}))});
 await verify(p,'Service à confirmer · Eau');await expect(use(p)).toBeDisabled();
 await expect(p.locator('#serviceChoices [value="Eau"]')).toBeChecked();
 await snap(p,t,'service');await p.locator('#guidanceOpen').click();await expect(go(p)).toBeDisabled();
 await expect(p.locator('#guidanceStationOpening')).toContainText('Eau');await intact(p,h);
});
test('FIC-03 • arrivée incertaine sous filtre strict, contrôle repris au départ',async({page:p})=>{
 const h=await setup(p,{strict:true,body:replyFor(fresh({horaires_automate_24_24:null}))});
 await verify(p,'Horaires ou automate modifiés');await expect(p.locator('#selectedOpening')).toHaveAttribute('data-state','blocked');
 await expect(use(p)).toBeDisabled();await p.locator('#guidanceOpen').click();await expect(go(p)).toBeDisabled();
 await expect(p.locator('#guidanceStationOpening')).toContainText('Filtre strict');await intact(p,h);
});
test('T22 • automate sans garantie de boutique, lecture des horaires et services',async({page:p})=>{
 const h=await setup(p,{strict:true});await verify(p,'1,693');await details(p).locator('summary').click();
 await expect(details(p)).toContainText('Automate 24 h/24');await expect(details(p)).toContainText('Boutique · horaires non renseignés');
 await expect(details(p)).toContainText('Toilettes');await expect(use(p)).toBeEnabled();await intact(p,h);
});
test('T14 • prix sans date, invalide et absent restent exclus',async({page:p})=>{
 const h=await setup(p);
 for(const [patch,label] of [[{e10_maj:null},'non vérifiable'],[{e10_prix:0},'non vérifiable'],[{e10_prix:null},'non renseigné']]){
  h.body=replyFor(fresh(patch));await verify(p,label);await expect(use(p)).toBeDisabled();await expect(apply(p)).toBeHidden();
 }
 await intact(p,h);
});
test('FIC-07 • une réponse antérieure ou contradictoire ne rétablit pas un tarif',async({page:p})=>{
 const h=await setup(p);await verify(p,'1,693');await apply(p).click();
 h.body=replyFor(base);await verify(p,'antérieur ou contradictoire');await expect(budget(p)).toHaveValue('');
 h.body=replyFor(fresh({e10_prix:1.54}));await verify(p,'antérieur ou contradictoire');
 await expect(use(p)).toBeDisabled();await intact(p,h);
});
test('FIC-07 • péremption de la déclaration pendant la consultation',async({page:p})=>{
 const h=await setup(p);await verify(p,'1,693');await apply(p).click();
 await p.clock.setFixedTime(new Date('2026-09-24T11:00:00Z'));await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(use(p)).toBeDisabled();await expect(budget(p)).toHaveValue('');await expect(notice(p)).toContainText('ancien');
 expect(h.queries).toHaveLength(1);expect(h.errors).toEqual([]);
});
test('FIC-08 • mauvaise référence, doublon puis point déplacé sans remplacement',async({page:p})=>{
 const h=await setup(p,{body:replyFor(fresh({id:'202'}))});await verify(p,'incohérente');
 h.body=replyFor(fresh(),fresh());await verify(p,'incohérente');
 h.body=replyFor(fresh({geom:[45.5,4.87]}));await verify(p,'Position officielle différente');
 await expect(use(p)).toBeDisabled();await p.locator('#guidanceOpen').click();await expect(go(p)).toBeDisabled();await intact(p,h);
});
test('FIC-06 • échec du réseau, nouvelle lecture, hypothèse personnelle intacte',async({page:p})=>{
 const h=await setup(p,{body:null});await budget(p).fill('1.5');await verify(p,'indisponibles');
 await expect(use(p)).toBeDisabled();await expect(budget(p)).toHaveValue('1.5');
 h.body=replyFor(base);await verify(p,'prix inchangé');await expect(budget(p)).toHaveValue('1.5');await intact(p,h);
});
test('STA-04 • limitation de la source, reprise manuelle bornée',async({page:p})=>{
 const h=await setup(p,{handle:r=>r.fulfill({status:429,headers:{'Retry-After':'60'},json:{}})});
 await verify(p,'Limite du service carburants');await verify(p,'Limite du service carburants');
 expect(h.queries).toHaveLength(1);await intact(p,h);
});
function pending(){
 let release;const wait=new Promise(resolve=>release=resolve);
 return {release,async handle(r){await wait;return r.fulfill({json:replyFor(fresh())})}};
}
test('T21 • annuler la lecture puis ignorer le retour tardif',async({page:p})=>{
 const gate=pending(),h=await setup(p,gate);await check(p).click();await expect.poll(()=>h.queries.length).toBe(1);
 await expect(use(p)).toBeDisabled();await check(p).click();gate.release();
 await expect(check(p)).toContainText('Vérifier la station');await expect(notice(p)).toHaveText('');
 await expect(use(p)).toBeEnabled();await intact(p,h);
});
test('ARR-05 • retirer pendant le contrôle rétablit le trajet direct',async({page:p})=>{
 const gate=pending(),h=await setup(p,gate);await use(p).click();await check(p).click();
 await expect.poll(()=>h.queries.length).toBe(1);await p.locator('#removeStopBtn').click();gate.release();
 await expect(p.locator('#selectedStop')).toBeHidden();await expect(check(p)).toBeHidden();
 await expect(budget(p)).toHaveValue('');expect((await route(p))[0]).toBe(h.original[0]);expect(h.errors).toEqual([]);
});
test('FIC-09 • changement de carburant, aucune réponse recyclée',async({page:p})=>{
 const gate=pending(),h=await setup(p,gate);await check(p).click();await expect.poll(()=>h.queries.length).toBe(1);
 await p.locator('#fuel').evaluate(el=>{el.value='E85';el.dispatchEvent(new Event('input',{bubbles:true}))});gate.release();
 await expect(p.locator('#selectedStop')).toBeHidden();await expect(check(p)).toBeHidden();
 await expect(budget(p)).toHaveValue('');await expect(use(p)).toBeDisabled();expect(h.errors).toEqual([]);
});
test('ARR-04 • conserver la variante choisie, sans nouveau calcul',async({page:p})=>{
 const h=await setup(p,{alt:true});await verify(p,'1,693');await intact(p,h);
});
test('ARR-04 • les contraintes IGN restent attachées au détour',async({page:p})=>{
 const h=await setup(p,{ign:true});await verify(p,'1,693');await intact(p,h);
});
test('STA-12 • agrandissement du texte, orientation et commandes au clavier',async({page:p},t)=>{
 const h=await setup(p);await p.setViewportSize(readingSizes[t.project.name]);await verify(p,'1,693');await enlargeText(p);
 for(const b of [check(p),apply(p),details(p).locator('summary')]){await target44(b);await reachable(b)}
 await readingOverflow(p);await checkOverflow(p);await intact(p,h);
});
