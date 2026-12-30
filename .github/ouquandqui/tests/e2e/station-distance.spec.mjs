import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable} from '../helpers/reading-layout.mjs';

const station=[5.00494,44.9995],next=[5.002,45.002],old=[5.001,45];
const field=(p,k)=>p.locator('#guidanceFuel'+k);
const nav=(p,k)=>p.locator('#guidance'+k);
const card=p=>p.locator('[data-guidance-station=A]');
const shot=(p,info,name)=>p.screenshot().then(body=>info.attach('distance-'+name,{body,contentType:'image/png'}));
async function setup(p,{multi=false,ign=false}={}){
 const run={offset:21,points:[],rows:[{id:'A',adresse:'Station A',ville:'Test',cp:'38000',geom:[station[1],station[0]],e10_prix:1.75,e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui'}]};
 const routeReply=url=>{
  const data=reply(url),rt=ign?data:data.routes[0],legs=ign?rt.portions:rt.legs;
  if(run.ready&&legs.length===(multi?2:1)){
   // Both manoeuvres agree with their geometry to within 6%, but not
   // with a single scale for the whole trace. The total stays unchanged.
   const a=legs[0],b=legs.at(-1);
   if(multi){
    for(const [leg,d] of [[a,1.055],[b,1-a.distance*.055/b.distance]]){
     for(const s of leg.steps)s.distance*=d;
     leg.distance*=d;
    }
   }else{
    a.steps[0].distance+=run.offset;a.steps[1].distance-=run.offset;
   }
  }
  return data;
 };
 const h=await fixture(p,{leaflet:true,ign,routeReply});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  const where=new URL(r.request().url()).searchParams.get('where');
  run.points.push(where.match(/POINT\(([^)]+)\)/)[1].split(' ').map(Number));
  return r.fulfill({json:{total_count:run.rows.length,results:run.rows}});
 });
 if(multi){
  const points=[start,old,next,end];
  await p.evaluate(({r,points})=>navTest.multi(r,points),{r:road(points,ign?'ign':'osrm'),points});
  run.rows=[];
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
async function search(p,target='0.5',tolerance='0.1'){
 await field(p,'Mode').selectOption('around');
 await field(p,'Target').fill(target);await field(p,'Tolerance').fill(tolerance);
 await field(p,'Search').click();await expect(field(p,'Search')).toBeEnabled();
}
async function intact(p,r){
 expect(r.h.errors).toEqual([]);expect(await watches(p)).toBe(1);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(r.h.before.storage);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • même repère pour les points interrogés et la station, accès distinct',async({page:p},info)=>{
 const r=await setup(p,{ign});await search(p);
 await shot(p,info,'zone-'+(ign?'ign':'osrm'));
 expect(r.points).toHaveLength(2);
 expect(Math.min(...r.points.map(a=>a[0]))).toBeCloseTo(5.00483,5);
 expect(Math.min(...r.points.map(a=>a[1]))).toBeCloseTo(45,6);
 await expect(card(p)).toBeVisible();
 const cards=field(p,'Cards');
 await expect(cards).toContainText('Repère sur le trajet');
 await expect(cards).toContainText('409 m');
 await expect(cards).toContainText('444 m');
 await reachable(card(p));await checkOverflow(p);await checkAccessibility(p,info,'repere');
 await shot(p,info,'repere-'+(ign?'ign':'osrm'));await intact(p,r);
});
test('hors fenêtre • la proximité du point de collecte ne suffit pas',async({page:p})=>{
 const r=await setup(p);await search(p,'0.3');
 await expect(card(p)).toHaveCount(0);expect(r.points).toHaveLength(2);
 await expect(p.locator('#fuelEmpty')).toBeVisible();await intact(p,r);
});
test('nouveau GPS • la projection quitte la zone avant la confirmation',async({page:p},info)=>{
 const r=await setup(p);await search(p);
 await card(p).click();r.offset=0;
 await field(p,'Apply').click();await expect(field(p,'Dialog')).toBeVisible();
 await expect(field(p,'Status')).toContainText('portion choisie');
 await shot(p,info,'revue');await intact(p,r);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(2);
});
test('remplacement • la borne supérieure est la prochaine étape conservée',async({page:p},info)=>{
 const r=await setup(p,{multi:true});
 // A route without its own fuel plan must still allow a station search.
 await expect(field(p,'Cons')).toHaveValue('6.2');
 await expect(field(p,'Reserve')).toHaveValue('30');
 await expect(field(p,'Range')).toHaveValue('');
 await search(p,'0.4');
 expect(r.points).toHaveLength(2);
 expect(r.points.some(a=>a.every((n,i)=>Math.abs(n-next[i])<1e-8))).toBeTruthy();
 await expect(field(p,'Origin')).toContainText('avant la prochaine étape');
 await shot(p,info,'limite');await intact(p,r);
});
test('cible au-delà de la prochaine étape • correction volontaire même si la tolérance chevauche la zone',async({page:p},info)=>{
 const r=await setup(p,{multi:true});await search(p,'0.5','0.2');
 expect(r.points).toHaveLength(0);
 await expect(field(p,'Status')).toContainText('prochaine étape');
 await expect(field(p,'Status')).toContainText('401 m');
 await expect(field(p,'Status')).toContainText('Choisir au plus 0,4 km');
 await shot(p,info,'cible');
 await p.locator('[data-fuel-edit=target]').click();
 await expect(field(p,'Target')).toBeFocused();
 expect(r.points).toHaveLength(0);await intact(p,r);
});
test('détour • la limite de portée porte sur les 444 m réels d’accès simulés',async({page:p})=>{
 const r=await setup(p);await field(p,'Filters').evaluate(e=>e.open=true);
 await field(p,'Range').fill('0.4');await field(p,'Reserve').fill('0');await field(p,'OnlyRange').check();
 await search(p,'0.4');
 await expect(card(p)).toHaveCount(0);
 await expect(p.locator('#fuelEmpty')).toHaveAttribute('data-reason','excluded');
 await expect(p.locator('[data-fuel-edit=range]')).toBeVisible();await intact(p,r);
});
test('vers 400 m • agrandissement et adoption avec un accès vérifié',async({page:p},info)=>{
 const r=await setup(p);await search(p,'0.4');await enlargeText(p);
 await reachable(card(p));await readingOverflow(p);await shot(p,info,'agrandi');
 await card(p).click();await field(p,'Apply').click();
 await expect(field(p,'Dialog')).toBeHidden();
 await expect(nav(p,'TargetName')).toContainText('Station A');expect(await watches(p)).toBe(2);
 expect(r.h.errors).toEqual([]);
});
