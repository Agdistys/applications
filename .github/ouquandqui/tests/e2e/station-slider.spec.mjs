import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const field=(p,k)=>p.locator('#guidanceFuel'+k);
const nav=(p,k)=>p.locator('#guidance'+k);
const card=(p,id='A')=>p.locator('[data-guidance-station='+id+']');
const part=(p,k)=>p.locator('#fuelTarget'+k);
const slider=p=>part(p,'Slider');
const shot=async(p,info,name)=>{
 if(['mobile-390','desktop-1440'].includes(info.project.name))
  await info.attach('curseur-'+name,{body:await p.screenshot(),contentType:'image/png'});
};
const far=[5.005,45];
function station(id,point,price=1.5){
 return {id,adresse:'Aire '+id,ville:'Test',cp:'38000',geom:[point[1],point[0]],e10_prix:price,
  e10_maj:'2026-09-17T09:00:00Z',horaires_automate_24_24:'Oui',services_service:['Toilettes']};
}
async function setup(p,{multi=false,long=false,ign=false,at=start,rows=[station('A',far)]}={}){
 const run={rows,lookups:0};
 const h=await fixture(p,{leaflet:true,ign,routeReply:reply});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  run.lookups++;return r.fulfill({json:{total_count:run.rows.length,results:run.rows}});
 });
 if(multi||long){
  const points=long?[start,[7,45.1]]:[start,[5.003,45],[5.002,45.002],end];
  await p.evaluate(({r,points})=>navTest.multi(r,points),{r:road(points),points});
 }
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:4,speed:0},timestamp:Date.now()})};
 },start);
 await begin(p);await fix(p,at,{speed:0});
 if(multi)await nav(p,'Pause').click();
 await field(p,'Open').click();
 await field(p,'Mode').selectOption('around');run.calls=h.calls.length;
 return Object.assign(run,{h});
}
async function intact(p,r,count=0){
 expect(r.h.errors).toEqual([]);expect(await watches(p)).toBe(1);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(count);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(r.h.before.storage);
 if(count===0){expect(r.h.calls).toHaveLength(r.calls);expect(r.lookups).toBe(0)}
}
async function setTarget(p){
 await field(p,'Target').fill('0.4');await field(p,'Tolerance').fill('0.1');
}
async function search(p){
 await field(p,'Search').click();await expect(field(p,'Search')).toBeEnabled();
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le clavier, la cible et la marge se répondent sans demande GPS',async({page:p},info)=>{
 const r=await setup(p,{ign});
 await expect(part(p,'Limit')).toContainText('Estimation à la pause');
 await expect(field(p,'Target')).toHaveValue('100');
 await expect(slider(p)).toHaveValue('100');
 await expect(part(p,'Zone')).toContainText('au-delà');
 await expect(part(p,'Fit')).toContainText('900 m');
 await target44(part(p,'Fit'));await part(p,'Fit').press('Enter');
 await expect(field(p,'Target')).toBeFocused();await expect(field(p,'Target')).toHaveValue('0.9');
 await expect(slider(p)).toHaveAttribute('max','0.9');
 await setTarget(p);await expect(slider(p)).toHaveValue('0.4');
 await expect(slider(p)).toHaveAccessibleName('Distance cible');
 await slider(p).press('ArrowRight');await expect(field(p,'Target')).toHaveValue('0.5');
 await expect(part(p,'Zone')).toHaveText('Zone · 400 m à 600 m');
 await slider(p).press('Home');await expect(field(p,'Target')).toHaveValue('0.1');
 await slider(p).press('End');await expect(field(p,'Target')).toHaveValue('0.9');
 await expect(part(p,'Zone')).toContainText('949 m');
 await slider(p).press('ArrowLeft');await expect(slider(p)).toHaveAttribute('aria-valuetext','800 m');
 await reachable(slider(p));await target44(slider(p));
 if(!ign){await shot(p,info,'clavier');await checkAccessibility(p,info,'curseur')}
 await checkOverflow(p);await intact(p,r);
});
test('toucher ou clic • changer la cible sans effacer les filtres',async({page:p},info)=>{
 const r=await setup(p);await setTarget(p);
 await field(p,'Filters').evaluate(e=>e.open=true);await field(p,'MaxKm').fill('1.5');
 await reachable(slider(p));const box=await slider(p).boundingBox();
 const tap={position:{x:box.width*.72,y:box.height/2}};
 if(info.project.use.hasTouch)await slider(p).tap(tap);else await slider(p).click(tap);
 const t=Number(await slider(p).inputValue());expect(t).toBeGreaterThan(.5);expect(t).toBeLessThan(.9);
 await expect(field(p,'Target')).toHaveValue(String(t));await expect(field(p,'MaxKm')).toHaveValue('1.5');
 await field(p,'Mode').selectOption('soon');await expect(slider(p)).toBeHidden();await expect(slider(p)).toBeDisabled();
 await field(p,'Mode').selectOption('near');await expect(part(p,'Panel')).toBeHidden();
 await field(p,'Mode').selectOption('around');await expect(slider(p)).toHaveValue(String(t));
 await intact(p,r);
});
test('remplacement • distinguer la pause avec la station du calcul sans elle',async({page:p},info)=>{
 const r=await setup(p,{multi:true});await field(p,'Target').fill('0.5');await field(p,'Tolerance').fill('0.2');
 await expect(part(p,'Limit')).toContainText('avec l’arrêt actuel');await expect(part(p,'Limit')).toContainText('étape');
 await expect(part(p,'Fit')).toBeHidden();await expect(part(p,'Zone')).toContainText('537 m');
 await intact(p,r);await search(p);await intact(p,r,1);
 await expect(part(p,'Limit')).toContainText('Dernier calcul');await expect(part(p,'Limit')).toContainText('380 m');
 await expect(part(p,'Fit')).toContainText('300 m');await expect(field(p,'Target')).toHaveValue('0.5');
 await reachable(part(p,'Fit'));await shot(p,info,'etape');await part(p,'Fit').click();
 await expect(field(p,'Target')).toHaveValue('0.3');await expect(part(p,'Zone')).toContainText('380 m');
 await expect(slider(p)).toHaveValue('0.3');await intact(p,r,1);expect(r.lookups).toBe(0);
 await p.locator('#fuelAddMode').click();await expect(part(p,'Panel')).toBeHidden();
 await field(p,'Mode').selectOption('around');await expect(part(p,'Limit')).toContainText('à la pause');
 await expect(part(p,'Limit')).not.toContainText('étape');await intact(p,r,1);
});
test('arrêt choisi • une modification retire l’ancienne offre, confirmation après nouvelle recherche',async({page:p})=>{
 const r=await setup(p);await setTarget(p);await search(p);await expect(card(p)).toBeVisible();
 await expect(part(p,'Limit')).toContainText('Dernier calcul');
 await card(p).click();await expect(field(p,'Choice')).toBeVisible();
 const calls=r.h.calls.length,lookups=r.lookups;
 await slider(p).press('ArrowRight');await expect(card(p)).toHaveCount(0);await expect(field(p,'Choice')).toBeHidden();
 await expect(field(p,'Status')).toContainText('Critères modifiés');
 await expect(part(p,'Limit')).toContainText('Dernier calcul');
 expect(r.h.calls).toHaveLength(calls);expect(r.lookups).toBe(lookups);await intact(p,r,1);
 await slider(p).press('ArrowLeft');await search(p);await card(p).click();await field(p,'Apply').click();
 await expect(field(p,'Dialog')).toBeHidden();await expect(nav(p,'TargetName')).toContainText('Aire A');
 expect(await watches(p)).toBe(2);expect(r.h.errors).toEqual([]);
});
test('position ancienne • plage demandée sans borne GPS périmée',async({page:p})=>{
 const r=await setup(p);await setTarget(p);await search(p);await expect(card(p)).toBeVisible();
 await slider(p).press('ArrowRight');
 await p.clock.setFixedTime(new Date('2026-09-17T10:05:01Z'));
 await expect(part(p,'Limit')).toContainText('à vérifier');await expect(part(p,'Zone')).toContainText('Zone demandée');
 await field(p,'Target').fill('100');await field(p,'Tolerance').fill('20');
 await expect(part(p,'Zone')).toHaveText('Zone demandée · 80 km à 120 km');
 await expect(part(p,'Fit')).toBeHidden();await expect(slider(p)).toHaveValue('100');await intact(p,r,1);
});
test('position avancée et saisie incomplète • aucune correction silencieuse',async({page:p})=>{
 const r=await setup(p,{at:[5.001,45]});await expect(part(p,'Fit')).toContainText('800 m');
 await setTarget(p);await field(p,'Tolerance').fill('');await expect(part(p,'Zone')).toContainText('Tolérance à saisir');
 await field(p,'Target').fill('0.31');await expect(slider(p)).toBeDisabled();await expect(slider(p)).toBeHidden();
 await expect(part(p,'Zone')).toContainText('Distance à saisir');await field(p,'Search').click();
 await expect(field(p,'Target')).toBeFocused();await intact(p,r);
 await field(p,'Mode').selectOption('soon');await search(p);await expect(card(p)).toBeVisible();await intact(p,r,1);
});
test('texte agrandi • limite annoncée et retour au guidage en pause',async({page:p},info)=>{
 const r=await setup(p);await enlargeText(p);await reachable(part(p,'Fit'));await readingOverflow(p);
 await part(p,'Fit').click();await reachable(slider(p));await target44(slider(p));await shot(p,info,'agrandi');
 await readingOverflow(p);await field(p,'Close').click();await expect(nav(p,'Start')).toBeVisible();await intact(p,r);
});
test('T12 • 100 km avec une marge de 20 km, la zone reste lisible en ajustant la cible',async({page:p},info)=>{
 const r=await setup(p,{long:true});
 await expect(part(p,'Zone')).toHaveText('Zone · 80 km à 120 km');
 await expect(part(p,'Fit')).toBeHidden();
 await expect(part(p,'Value')).toContainText('100 km');
 await reachable(slider(p));await shot(p,info,'distance');
 await slider(p).press('ArrowLeft');await expect(field(p,'Target')).toHaveValue('99.9');
 await expect(part(p,'Zone')).toHaveText('Zone · 79,9 km à 119,9 km');
 await field(p,'Tolerance').fill('10');await expect(part(p,'Zone')).toHaveText('Zone · 89,9 km à 109,9 km');
 await intact(p,r);
});
test('réponse tardive • un changement au curseur annule la recherche en cours',async({page:p})=>{
 const r=await setup(p);await setTarget(p);
 let release;const delay=new Promise(resolve=>{release=resolve});
 await p.route('https://data.economie.gouv.fr/**',async request=>{
  r.lookups++;await delay;await request.fulfill({json:{total_count:1,results:r.rows}}).catch(()=>{});
 });
 try{
  await field(p,'Search').click();await expect.poll(()=>r.lookups).toBeGreaterThan(0);
  await slider(p).press('ArrowRight');await expect(field(p,'Search')).toBeEnabled();
  await expect(field(p,'Status')).toContainText('Critères modifiés');
 }finally{release()}
 await expect(part(p,'Zone')).toHaveText('Zone · 400 m à 600 m');
 await expect(card(p)).toHaveCount(0);await expect(field(p,'Map')).toBeHidden();
 await expect(field(p,'Target')).toHaveValue('0.5');await intact(p,r,1);
});
