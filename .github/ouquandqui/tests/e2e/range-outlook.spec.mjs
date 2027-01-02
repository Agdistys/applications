import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const station=point(120,130);
const alert=p=>p.locator('#guidanceRangeAlert'),details=p=>p.locator('#guidanceRangeForecast');
const fuel=p=>p.locator('#guidanceFuelOpen'),pause=p=>p.locator('#guidancePause');
const shot=async(p,i,name)=>i.attach('prevision-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function drive(p,{amount='30.5',via=false,offset=false,ign=false,mode='km',reserve='30'}={}){
 const path=road([start,station,end],ign?'ign':'osrm');
 const h=await fixture(p,{ign,leaflet:ign,routeReply:url=>{
  const data=reply(url);
  if(!via||(ign?data.portions:data.routes[0].legs).length<2)return data;
  return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
 }});
 if(via)await p.evaluate(({path,address})=>navTest.station(path,address),{path,address:offset?point(30,130):station});
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;
   ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
  };
 },start);
 await begin(p);await fix(p,start);
 await expect(details(p)).toBeHidden();await expect(alert(p)).toBeHidden();
 await p.locator('#guidanceMoreButton').click();await p.locator('#guidanceRangeOpen').click();
 await p.locator('#guidanceRangeMode').selectOption(mode);
 await p.locator('#guidanceRangeAmount').fill(amount);
 await p.locator('#guidanceRangeCons').fill('5');
 await p.locator('#guidanceRangeReserve').fill(reserve);
 await p.locator('#guidanceRangeSave').click();
 await expect(p.locator('#guidanceRangeDialog')).toBeHidden();
 await p.locator('#guidanceMoreButton').click();
 await fix(p,start,{seconds:1,speed:0});
 return {...h,initial:h.calls.length};
}
async function stable(p,h){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(1);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
async function stopped(p){
 await fix(p,start,{seconds:2,speed:0});
 await expect(fuel(p)).toHaveAttribute('data-range-action','');
 await fix(p,start,{seconds:3,speed:0});
}
for(const ign of [true,false]){
 test((ign?'IGN':'OSRM')+' • réserve avant la destination, recherche à l’arrêt et fermeture sans ajout',async({page},info)=>{
  const h=await drive(page,{ign});
  await expect(alert(page)).toHaveText('Risque d’entamer la réserve avant la destination.');
  await expect(details(page)).toContainText('Destination à environ 949 m');
  await expect(details(page)).toContainText('réserve entamée de 449 m');
  await stopped(page);await expect(fuel(page)).toHaveAttribute('data-range-action','search');
  await target44(fuel(page));await checkOverflow(page);await shot(page,info,'reserve-'+ign);
  if(ign)await checkAccessibility(page,info,'prev-destination');
  await fuel(page).click();await expect(page.locator('#guidanceFuelTitle')).toContainText('Une station');
  await expect(page.locator('#guidanceFuelRange')).toHaveValue('');
  await expect(page.locator('#guidanceFuelOnlyRange')).not.toBeChecked();
  const reuse=page.locator('#guidanceFuelRangeReuse');
  await expect(reuse).toBeVisible();await expect(reuse).toContainText('30,5 km · réserve 30 km');
  await shot(page,info,'recherche-'+ign);
  await reuse.click();await expect(page.locator('#guidanceFuelRange')).toBeFocused();
  await expect(page.locator('#guidanceFuelRange')).toHaveValue('30.5');
  await expect(page.locator('#guidanceFuelReserve')).toHaveValue('30');
  await expect(page.locator('#guidanceFuelCons')).toHaveValue('5');
  await expect(page.locator('#guidanceFuelOnlyRange')).not.toBeChecked();
  await page.locator('#guidanceFuelClose').click();
  await expect(alert(page)).toHaveText('Autonomie à réactualiser.');
  await expect(details(page)).toBeEmpty();expect(await watches(page)).toBe(2);await stable(page,h);
 });
 test((ign?'IGN':'OSRM')+' • autonomie insuffisante avant la station, remplacement volontaire',async({page},info)=>{
  const h=await drive(page,{via:true,amount:'0.2',reserve:'0',ign});
  await expect(alert(page)).toContainText('insuffisante avant la station');
  await expect(details(page)).toContainText('manque estimé de 50 m');
  await stopped(page);await expect(fuel(page)).toHaveText('⛽ Changer');
  await expect(fuel(page)).toHaveAttribute('data-range-action','replace');
  await shot(page,info,'station-'+ign);await checkOverflow(page);
  await fuel(page).click();await expect(page.locator('#guidanceFuelTitle')).toHaveText('Remplacer la station');
  await expect(page.locator('#fuelCurrentStop')).toContainText('Station publique');
  await expect(page.locator('#fuelCurrentStop')).toBeInViewport({ratio:1});
  await expect(page.locator('#guidanceFuelRangeReuse')).toHaveAttribute('data-review','true');
  await page.locator('#fuelAddMode').click();
  await expect(page.locator('#guidanceFuelRangeReuse')).not.toHaveAttribute('data-review','true');
  await expect(page.locator('#guidanceFuelRange')).toHaveValue('');
  await page.locator('#guidanceFuelClose').click();
  await expect(page.locator('#guidanceTargetTitle')).toContainText('Station');await stable(page,h);
 });
}
test('la première station prime sur la destination • litres et progression après la déclaration',async({page},info)=>{
 const h=await drive(page,{amount:'0.1',mode:'liters',reserve:'1',via:true});
 await expect(alert(page)).toBeHidden();await expect(details(page)).toContainText('Station à environ 250 m');
 await expect(details(page)).toContainText('marge avant réserve de 750 m');
 await fix(page,point(100,0),{seconds:8});
 await expect(details(page)).toContainText('Station à environ 150 m');
 await expect(details(page)).toContainText('marge avant réserve de 750 m');
 await page.locator('#guidanceMoreButton').click();await page.locator('#guidanceInfo > summary').click();
 await details(page).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
 await shot(page,info,'marge');await stable(page,h);
});
test('accès en retrait • distance jusqu’à la pompe inconnue, aucune marge déduite',async({page})=>{
 const h=await drive(page,{via:true,offset:true,amount:'31'});
 await stopped(page);await expect(alert(page)).toHaveText('Accès à la station à vérifier.');
 await expect(details(page)).toContainText('Marge inconnue');
 await expect(details(page)).not.toContainText('250 m');
 await expect(fuel(page)).toHaveAttribute('data-range-action','');await stable(page,h);
});
test('perte GPS • ni prévision ni raccourci résiduel, même après un bon relevé',async({page})=>{
 const h=await drive(page,{via:true,amount:'30.1'});await stopped(page);
 await expect(fuel(page)).toHaveAttribute('data-range-action','replace');
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:2}));
 await expect(alert(page)).toHaveText('Autonomie à réactualiser.');await expect(details(page)).toBeEmpty();
 await fix(page,start,{seconds:5,speed:0});await fix(page,start,{seconds:7,speed:0});
 await expect(fuel(page)).toHaveAttribute('data-range-action','');
 await expect(details(page)).toBeEmpty();await stable(page,h);
});
test('mouvement et coupure réseau • conserver la prévision sans proposer de recherche automatique',async({page})=>{
 const h=await drive(page,{amount:'0.6',reserve:'0'});await stopped(page);
 await expect(fuel(page)).toHaveAttribute('data-range-action','search');
 await fix(page,point(40,0),{seconds:7,speed:10});
 await expect(fuel(page)).toHaveAttribute('data-range-action','');
 await page.context().setOffline(true);
 await fix(page,point(60,0),{seconds:9,speed:0});await fix(page,point(60,0),{seconds:12,speed:0});
 await expect(alert(page)).toContainText('insuffisante');await expect(fuel(page)).toHaveAttribute('data-range-action','');
 await page.context().setOffline(false);await expect(fuel(page)).toHaveAttribute('data-range-action','');
 await fix(page,point(60,0),{seconds:13,speed:0});
 await expect(fuel(page)).toHaveAttribute('data-range-action','search');await stable(page,h);
});
test('péremption • position devenue ancienne, alerte et estimation retirées',async({page})=>{
 const h=await drive(page,{via:true,amount:'30.1'});await stopped(page);
 await page.clock.setFixedTime(new Date('2026-09-17T10:00:06Z'));
 await expect(fuel(page)).toHaveAttribute('data-range-action','');
 await expect(alert(page)).toContainText('Risque d’entamer');
 await page.clock.setFixedTime(new Date('2026-09-17T10:00:19Z'));
 await expect(alert(page)).toHaveText('Autonomie à réactualiser.');await expect(details(page)).toBeEmpty();
 await stable(page,h);
});
test('paysage, texte agrandi et clavier • alerte visible, pause et action accessibles',async({page},info)=>{
 await page.setViewportSize({width:844,height:390});
 const h=await drive(page,{via:true,amount:'30.1'});await stopped(page);
 await readingOverflow(page);await expect(alert(page)).toBeInViewport({ratio:1});
 await expect(pause(page)).toBeInViewport({ratio:1});await shot(page,info,'paysage');
 await page.setViewportSize({width:360,height:800});await enlargeText(page);
 await readingOverflow(page);await reachable(pause(page));await reachable(fuel(page));
 const box=await fuel(page).boundingBox(),other=await pause(page).boundingBox();
 expect(box.y).toBeGreaterThan(other.y);
 await shot(page,info,'lecture');await fuel(page).press('Enter');
 await expect(page.locator('#guidanceFuelTitle')).toBeFocused();
 await page.keyboard.press('Escape');await expect(fuel(page)).toBeFocused();await stable(page,h);
});
