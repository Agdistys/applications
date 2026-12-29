import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const field=(p,k)=>p.locator('#guidanceFuel'+k);
const nav=(p,k)=>p.locator('#guidance'+k);
const card=(p,id='A')=>p.locator('[data-guidance-station='+id+']');
const edit=(p,k)=>p.locator('[data-fuel-edit='+k+']');
const shot=async(p,info,name)=>{
 if(['mobile-390','desktop-1440'].includes(info.project.name))
  await info.attach('pompe-'+name,{body:await p.screenshot(),contentType:'image/png'});
};
const far=[5.003,44.998],close=[5.004,45],border=[5.005,45],short=[5.00494,45];
function station(id,point,price=1.5){
 return {id,adresse:'Aire '+id,ville:'Test',cp:'38000',geom:[point[1],point[0]],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']};
}
async function setup(p,{multi=false,ign=false,rows=[station('A',far)]}={}){
 const run={rows,lookups:0,offset:0,access:0};
 const routeReply=url=>{
  const data=reply(url),rt=ign?data:data.routes[0],legs=ign?rt.portions:rt.legs;
  if(run.ready&&legs.length===1&&run.offset){
   legs[0].steps[0].distance+=run.offset;legs[0].steps[1].distance-=run.offset;
  }
  if(run.ready&&legs.length===2&&run.access){
   legs[0].steps[0].distance+=run.access;
   legs[0].distance+=run.access;rt.distance+=run.access;
  }
  return data;
 };
 const h=await fixture(p,{leaflet:true,ign,routeReply});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  run.lookups++;return r.fulfill({json:{total_count:run.rows.length,results:run.rows}});
 });
 if(multi){
  const points=[start,[5.0005,45],[5.002,45.002],end];
  await p.evaluate(({r,points})=>navTest.multi(r,points),{r:road(points),points});
 }
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:4,speed:0},timestamp:Date.now()})};
 },start);
 await begin(p);await fix(p,start,{speed:0});
 if(multi)await nav(p,'Pause').click();
 await field(p,'Open').click();run.ready=true;
 return Object.assign(run,{h});
}
async function find(p,mode='around',value='0.3'){
 await field(p,'Mode').selectOption(mode);
 if(mode==='around'){
  await field(p,'Target').fill(value);await field(p,'Tolerance').fill('0.1');
 }else if(mode==='near')await field(p,'Near').fill(value);
 await search(p);
}
async function search(p){
 await field(p,'Search').click();await expect(field(p,'Search')).toBeEnabled();
}
async function intact(p,r,count=1){
 expect(r.h.errors).toEqual([]);expect(await watches(p)).toBe(1);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(count);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(r.h.before.storage);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le détour sort de la zone, élargissement volontaire et nouvelle position',async({page:p},info)=>{
 const r=await setup(p,{ign});await find(p);
 await field(p,'Status').evaluate(el=>el.scrollIntoView({block:'center'}));
 if(!ign)await shot(p,info,'zone');
 await expect(card(p)).toHaveCount(0);await expect(field(p,'Map')).toBeHidden();
 await expect(p.locator('#fuelEmptyNote')).toContainText('au-delà de la zone');
 await expect(edit(p,'widen')).toContainText('0,50 km');
 const calls=r.h.calls.length,lookups=r.lookups;
 await checkOverflow(p);await checkAccessibility(p,info,'zone');
 await edit(p,'widen').press('Enter');
 await expect(field(p,'Tolerance')).toHaveValue('0.2');
 await expect(field(p,'Tolerance')).toBeFocused();
 expect(r.h.calls).toHaveLength(calls);expect(r.lookups).toBe(lookups);
 await intact(p,r);await search(p);
 await expect(card(p)).toBeVisible();
 await expect(field(p,'Cards')).toContainText('458 m');
 await intact(p,r,2);
});
test('proche • seule la station accessible est classée, cartographiée et mémorisable',async({page:p},info)=>{
 const r=await setup(p,{rows:[station('A',far,1.1),station('B',close,1.9)]});
 await find(p,'near','0.4');
 await expect(card(p)).toHaveCount(0);await expect(card(p,'B')).toBeVisible();
 await expect(field(p,'Cards').locator('.badge')).toHaveCount(3);
 await expect(field(p,'Coverage')).toContainText('1 · accès trop loin');
 await expect(p.locator('#guidanceFuelMap [data-fuel-pin=A]')).toHaveCount(0);
 await expect(field(p,'ResultsTitle')).toHaveText('1 station comparée');
 await reachable(card(p,'B'));await shot(p,info,'classement');await intact(p,r);
});
test('accès avant la borne basse malgré un repère dans la zone',async({page:p})=>{
 const r=await setup(p,{rows:[station('A',short)]});r.offset=21;
 await find(p,'around','0.5');await expect(card(p)).toHaveCount(0);
 await expect(p.locator('#fuelEmptyNote')).toContainText('avant la zone');
 await expect(field(p,'Coverage')).toContainText('1 · accès trop tôt');
 await intact(p,r);
});
test('confirmation • le nouvel accès franchit la borne malgré le même repère',async({page:p},info)=>{
 const r=await setup(p,{rows:[station('A',border)]});await find(p);
 await card(p).click();r.access=20;
 await field(p,'Apply').click();await expect(p.locator('#fuelReviewStatus')).toContainText('hors de la zone');
 await expect(field(p,'Apply')).toBeHidden();await expect(p.locator('#fuelReviewRefresh')).toBeVisible();
 await expect(card(p)).toHaveCount(0);await intact(p,r,2);
 await expect(field(p,'ChoiceBody')).not.toContainText('393 m');
 await expect(field(p,'ChoiceTitle')).toHaveText('Station hors zone');await expect(field(p,'Status')).toBeEmpty();
 await expect(p.locator('#fuelReviewStatus')).toContainText('413 m');
 await shot(p,info,'revision');
 await field(p,'Back').click();await expect(card(p)).toHaveCount(0);
 await expect(field(p,'Map')).toBeHidden();
 r.access=0;await search(p);await expect(card(p)).toBeVisible();await intact(p,r,3);
});
test('remplacement • la route vers la pompe dépasse la prochaine étape conservée',async({page:p})=>{
 const r=await setup(p,{multi:true,rows:[station('A',[5.0014,44.997])]});
 await find(p,'near','0.7');await expect(card(p)).toHaveCount(0);
 await expect(p.locator('#fuelEmptyNote')).toContainText('prochaine étape');
 await expect(edit(p,'widen')).toBeHidden();
 await p.locator('#fuelEmptyClose').click();await expect(nav(p,'Start')).toBeVisible();
 await intact(p,r);
});
test('mémoire • une fiche hors zone ne revient pas à la réouverture des résultats précédents',async({page:p})=>{
 const r=await setup(p,{rows:[station('A',far),station('B',close)]});
 await find(p,'near','0.4');await expect(card(p,'B')).toBeVisible();
 r.rows=[];await search(p);
 await expect(field(p,'PreviousCards')).toContainText('Aire B');
 await expect(field(p,'PreviousCards')).not.toContainText('Aire A');
 await intact(p,r,2);
});
test('texte agrandi • retour aux critères puis accès au plus tôt sans plafond implicite',async({page:p},info)=>{
 const r=await setup(p);await find(p,'near','0.4');await enlargeText(p);
 await reachable(edit(p,'zone'));await target44(edit(p,'zone'));await readingOverflow(p);
 await edit(p,'zone').click();await expect(field(p,'Mode')).toBeFocused();await intact(p,r);
 await find(p,'soon');await expect(card(p)).toBeVisible();await intact(p,r,2);
});
