import {test,expect} from '@playwright/test';
import {setup,normal,ids,card,intact} from '../helpers/compared-stations.mjs';
import {checkOverflow} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable,readingSizes} from '../helpers/reading-layout.mjs';

const [A,B,C]=normal(),ok=(total_count,...results)=>({total_count,results});
const full=()=>[A,...Array.from({length:99},(_,i)=>({...B,id:'D'+i,geom:[44,3]}))];
const button=p=>p.locator('#fuelPageMore'),point=p=>p.locator('#fuelPagePoint');
const report=p=>p.locator('#fuelGridReport'),status=p=>p.locator('#guidanceFuelStatus');
const title=p=>p.locator('#fuelCoverageTitle'),submit=p=>p.locator('#guidanceFuelSearch');
const gap=p=>p.locator('#fuelCollectMore');
const ready=p=>expect(submit(p)).toBeEnabled();
async function run(p,{first=ok(102,...full()),second=ok(0),next=ok(102,B,C),configure,leaflet}={}){
 const x={urls:[],next};
 const h=await setup(p,{leaflet,configure,respond:async(r,h)=>{
  const u=new URL(r.request().url());x.urls.push(Object.fromEntries(u.searchParams));
  const result=h.count===1?first:h.count===2?second:x.next;
  if(typeof result==='function')return result(r);
  return r.fulfill({json:result});
 }});
 return Object.assign(h,{x});
}
async function same(h,calls=0,fuel=1){
 expect(await h.snapshot()).toEqual({...h.initial,calls:h.initial.calls+calls,fuel:h.initial.fuel+fuel});
 expect(h.errors).toEqual([]);
}
async function read(p){await button(p).click();await ready(p)}
async function shot(p,info,name){
 await status(p).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
 if(['desktop-1440','mobile-390'].includes(info.project.name))
  await info.attach('pages-'+name,{body:await p.screenshot(),contentType:'image/png'});
}
test('STA-07 • 102 fiches dont 99 hors zone, une seule requête ciblée et deux nouveaux accès',async({page:p},info)=>{
 const h=await run(p,{leaflet:true});await expect(point(p)).toBeHidden();
 await expect(p.locator('#fuelPageHint')).toContainText('100 sur 102');await expect(gap(p)).toBeHidden();
 await expect(title(p)).toContainText('Collecte partielle');await shot(p,info,'suite');
 expect(await ids(p)).toEqual(['A']);await card(p,'A').click();await read(p);
 const [first,other,page]=h.x.urls;expect(page).toEqual({...first,offset:'100'});
 expect(page.where).not.toBe(other.where);expect(first).toMatchObject({offset:'0',order_by:'id asc',limit:'100'});
 expect(await ids(p)).toEqual(['A','B','C']);await expect(status(p)).toContainText('2 nouvelles stations');
 await expect(p.locator('#guidanceFuelChoiceBody')).toContainText('Aire A');await expect(p.locator('#guidanceFuelMap')).toBeVisible();
 await expect(title(p)).not.toContainText('partielle');await expect(button(p)).toBeHidden();
 await same(h,2);await checkOverflow(p);await shot(p,info,'resultats');
});
test('STA-07 • choisir le second point puis le premier, sans les recharger ensemble',async({page:p},info)=>{
 const h=await run(p,{first:ok(2,A),second:ok(2,B),next:ok(2,C)});
 await expect(point(p)).toBeVisible();await point(p).selectOption({index:1});await shot(p,info,'zones');
 const chosen=Number(await point(p).inputValue());
 const lon=Number(h.x.urls[0].where.match(/POINT\(([-.0-9]+)/)[1]);
 const other=lon===5?1:0;
 expect(chosen).toBe(1);await read(p);
 expect(h.x.urls[2]).toEqual({...h.x.urls[other],offset:'1'});
 await expect(point(p)).toBeHidden();await expect(button(p)).toBeEnabled();await expect(report(p)).toContainText('tronquées · 1');
 await read(p);expect(h.x.urls[3]).toEqual({...h.x.urls[1-other],offset:'1'});
 await expect(button(p)).toBeHidden();await same(h,1,2);
});
test('STA-07 • 100 exactement annoncées ou moins de 100 sans total, pas de requête de plus',async({page:p})=>{
 const h=await run(p,{first:ok(100,...full()),second:{results:[B]}});
 await expect(button(p)).toBeHidden();await expect(title(p)).not.toContainText('partielle');await intact(h);
});
test('STA-07 • page pleine sans total et suite courte, compteur fondé sur les lignes brutes',async({page:p})=>{
 const h=await run(p,{first:{results:full()},next:{results:[B]}});
 await expect(p.locator('#fuelPageHint')).toContainText('100 fiches reçues');await read(p);
 expect(h.x.urls[2].offset).toBe('100');await expect(button(p)).toBeHidden();await same(h,1);
});
for(const [reason,response] of [['Page vide',ok(102)],['déjà reçus',ok(102,...full())],['Identifiants absents',ok(102,{},null)]]){
 test('STA-07 • arrêt sans boucle, '+reason,async({page:p})=>{
  const h=await run(p,{next:response});await read(p);
  await expect(report(p)).toContainText(reason);await expect(title(p)).toContainText('partielle');
  await expect(button(p)).toBeHidden();await expect(card(p,'A')).toBeEnabled();await same(h);
 });
}
test('STA-04 • recouvrement, prix révisé et rupture, le total variable reste signalé',async({page:p})=>{
 const revised={...A,e10_prix:1.28,e10_maj:'2026-09-17T09:30:00Z'};
 const h=await run(p,{first:ok(4,A,B),next:ok(5,revised,{...B,e10_rupture_type:'temporaire'},C)});
 await card(p,'A').click();await read(p);await expect(p.locator('#guidanceFuelChoice')).toBeHidden();
 await expect(report(p)).toContainText('Liste modifiée');expect(await ids(p)).toEqual(['A','C']);
 await expect(card(p,'A').locator('..')).toContainText('1,280');await expect(button(p)).toBeHidden();await same(h,1);
});
test('ERR-04 • page inutilisable, même décalage après reprise et anciens résultats intacts',async({page:p})=>{
 const h=await run(p,{next:{incomplete:true}});await read(p);
 await expect(status(p)).toContainText('Suite indisponible');await expect(button(p)).toBeEnabled();await same(h);
 h.x.next=ok(102,B,C);await read(p);expect(h.x.urls[2]).toEqual(h.x.urls[3]);await same(h,2,2);
});
test('ERR-05 • délai, bouton en attente, aucun nouvel appel automatique',async({page:p})=>{
 const h=await run(p,{next:r=>r.fulfill({status:429,headers:{'Retry-After':'5','Access-Control-Expose-Headers':'Retry-After'},json:{}})});
 await read(p);await expect(button(p)).toBeDisabled();await expect(p.locator('#fuelCollectWait')).toContainText('Limite');
 await expect(button(p)).toBeEnabled({timeout:9500});await same(h);
 h.x.next=ok(102,B,C);await read(p);await same(h,2,2);
});
test('STA-06 • point sans réponse et liste tronquée, deux actions indépendantes',async({page:p})=>{
 const h=await run(p,{second:{failed:true}});await expect(button(p)).toBeVisible();await expect(gap(p)).toBeVisible();
 await read(p);await expect(title(p)).toContainText('partielle');await expect(button(p)).toBeHidden();
 await expect(gap(p)).toBeVisible();h.x.next=ok(0);await gap(p).click();await ready(p);
 expect(h.x.urls[3]).toEqual(h.x.urls[1]);await expect(title(p)).not.toContainText('partielle');await same(h,2,2);
});
for(const action of ['annuler','modifier','expirer'])test('ERR-01 • ignorer la réponse tardive, '+action,async({page:p})=>{
 let release;const delay=new Promise(done=>release=done);
 const h=await run(p,{next:async r=>{await delay;await r.fulfill({json:ok(102,B,C)}).catch(()=>{})}});
 const pending=p.waitForRequest('https://data.economie.gouv.fr/**');await button(p).click();await pending;
 if(action==='modifier')await p.locator('#guidanceFuelMode').selectOption('near');
 if(action==='annuler')await p.locator('#guidanceFuelCancel').click();
 if(action==='expirer')await p.clock.setFixedTime(new Date('2026-09-17T10:06:00Z'));
 release();await ready(p);await same(h);await expect(card(p,'B')).toHaveCount(0);
 if(action==='annuler'){await expect(button(p)).toBeEnabled();await expect(card(p,'A')).toBeVisible()}
 else await expect(button(p)).toBeHidden();
 if(action==='expirer')await expect(p.locator('#guidanceFuelMore')).toContainText('Actualiser ma position');
});
test('STA-07 • groupe routier en attente, aucune relance automatique des accès',async({page:p})=>{
 const h=await run(p,{first:ok(3,A,B),next:ok(3,C),configure:async p=>{
  await p.locator('#fuelGrid summary').click();await p.locator('#fuelGrid-group').fill('1');await p.locator('#fuelGrid summary').click();
 }});
 await read(p);await expect(title(p)).toContainText('2 à examiner');await same(h);
 await p.locator('#guidanceFuelMore').click();await expect(card(p,'B')).toBeVisible();await same(h,1);
});
test('STA-07 • grandes lettres, choix au clavier et cible tactile',async({page:p},info)=>{
 const h=await run(p,{first:ok(2,A),second:ok(2,B),next:ok(2,C)});
 await p.setViewportSize(readingSizes[info.project.name]);await enlargeText(p);
 await readingOverflow(p);await target44(point(p));await target44(button(p));await reachable(button(p));
 await button(p).press('Enter');await expect(card(p,'C')).toBeEnabled();await same(h,1);
});
