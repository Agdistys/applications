import {test,expect} from '@playwright/test';
import {fix,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {prepare,enter,sample,unchanged,access,address} from '../helpers/recessed-station.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const pump=p=>p.locator('#guidancePumpOpen'),next=p=>p.locator('#guidanceContinue');
const range=(p,key)=>p.locator('#guidanceRange'+key);
const read=p=>p.evaluate(()=>gpsTest.reads.length);
const shot=async(p,i,name)=>i.attach('pompe-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function stopped(p,opts={}){
 const h=await prepare(p,opts);await enter(p);
 await expect(pump(p)).toBeHidden();
 await sample(p,20,90,0);await sample(p,22,89,0);
 await expect(next(p)).toBeVisible();await expect(pump(p)).toBeVisible();
 await p.evaluate(()=>{
  gpsTest.reads=[];
  navigator.geolocation.getCurrentPosition=(ok,fail)=>gpsTest.reads.push({ok,fail});
 });
 return h;
}
async function note(p,mode='liters',amount='5',reserve='30'){
 await pump(p).click();
 await expect(range(p,'Amount')).toHaveValue('');
 await range(p,'Mode').selectOption(mode);await range(p,'Amount').fill(amount);
 await range(p,'Cons').fill('5');await range(p,'Reserve').fill(reserve);
 await expect(range(p,'Save')).toHaveText('Noter sans repartir');await range(p,'Save').click();
 await expect(pump(p)).toBeFocused();await expect(next(p)).toBeVisible();
 expect(await read(p)).toBe(0);expect(await watches(p)).toBe(1);
}
async function rejoin(p){
 await next(p).click();
 for(const [t,x] of [[120,90],[124,66],[128,47],[132,23]])await sample(p,t,x);
 await expect(pump(p)).toBeHidden();
 await expect(range(p,'Alert')).toContainText('en attente');
 await sample(p,136,0,0);await expect(pump(p)).toContainText('Vérifier à l’arrêt');
 await expect(range(p,'Status')).not.toContainText('portée estimée');
 expect(await watches(p)).toBe(2);expect(await read(p)).toBe(0);
}
async function once(p,{where=access,age=0,speed=0,accuracy=4}={}){
 await p.evaluate(({where:[longitude,latitude],speed,age,accuracy})=>{
  gpsTest.reads.at(-1).ok({coords:{longitude,latitude,speed,accuracy},timestamp:Date.now()-age});
 },{where,age,speed,accuracy});
}
for(const ign of [true,false]){
 test((ign?'IGN':'OSRM')+' • note à la pompe, retour, correction et première progression',async({page},info)=>{
  const h=await stopped(page,{ign,leaflet:ign});
  if(!ign)await page.context().setOffline(true);
  await note(page);await target44(pump(page));await shot(page,info,'note-'+ign);
  await unchanged(page,h);await rejoin(page);
  await shot(page,info,'retour-'+ign);
  await pump(page).click();await expect(range(page,'Title')).toBeFocused();
  await expect(range(page,'Mode')).toHaveValue('liters');
  await expect(range(page,'Cons')).toHaveValue('5');await expect(range(page,'Amount')).toHaveValue('5');
  await expect(range(page,'Reserve')).toHaveValue('30');
  await expect(range(page,'Note')).toContainText('Distance hors tracé inconnue');
  await shot(page,info,'confirmation-'+ign);
  if(ign)await checkAccessibility(page,info,'confirmation-pompe');
  if(ign)await range(page,'Amount').fill('4.5');
  await range(page,'Save').click();await once(page);
  await expect(range(page,'Dialog')).toBeHidden();
  expect(await watches(page)).toBe(3);expect(await read(page)).toBe(1);
  await expect(pump(page)).toBeHidden();
  await expect(range(page,'Status')).toContainText('portée estimée '+(ign?'60,0':'70,0')+' km');
  await expect(range(page,'Evidence')).toContainText('0,00 km');
  await fix(page,point(340,260),{seconds:146});
  await expect(range(page,'Status')).toContainText((ign?'89,9':'99,9')+' km');
  await expect(range(page,'Evidence')).toContainText('0,10 km');
  await unchanged(page,h);
 });
}
test('km et réserve à zéro • modification, annulation et seuil à la reprise',async({page})=>{
 const h=await stopped(page);await note(page,'km','0','0');
 await pump(page).click();await expect(range(page,'Amount')).toHaveValue('0');
 await range(page,'Mode').selectOption('liters');await expect(range(page,'Amount')).toHaveValue('');
 await range(page,'Save').click();await expect(range(page,'Dialog')).toBeVisible();
 await page.keyboard.press('Escape');await rejoin(page);
 await pump(page).click();await expect(range(page,'Mode')).toHaveValue('km');
 await expect(range(page,'Reserve')).toHaveValue('0');await expect(range(page,'Amount')).toHaveValue('0');
 await range(page,'Save').click();await once(page);
 await expect(range(page,'Alert')).toHaveText('Réserve atteinte selon l’estimation.');
 await unchanged(page,h);
});
test('alerte et filtre strict • pas de réutilisation de la note en attente',async({page})=>{
 const h=await stopped(page);await note(page,'km','150');await rejoin(page);
 await page.locator('#guidanceFuelOpen').click();
 const f=k=>page.locator('#guidanceFuel'+k);
 await expect(f('RangeReuse')).toBeHidden();
 await expect(f('RangeSnapshot')).toContainText('Portée inconnue');
 await page.locator('#guidanceFuelSettings > summary').click();
 await page.locator('#guidanceFuelFilters > summary').click();
 await expect(f('Range')).toHaveValue('');await f('OnlyRange').check();
 await expect(f('Range')).toHaveJSProperty('willValidate',true);
 expect(await f('Range').evaluate(e=>e.checkValidity())).toBe(false);
 await f('Close').click();await expect(pump(page)).toBeVisible();await unchanged(page,h);
});
test('position hors tracé, ancienne, imprécise ou en mouvement • note conservée',async({page})=>{
 const h=await stopped(page);await note(page);await rejoin(page);await pump(page).click();
 for(const bad of [{where:address},{age:500},{age:-50},{accuracy:26},{speed:4}]){
  await range(page,'Save').click();await once(page,bad);
  await expect(range(page,'Note')).toContainText('Aucune nouvelle estimation');
  await expect(range(page,'Dialog')).toBeVisible();expect(await watches(page)).toBe(2);
  await expect(range(page,'Evidence')).toContainText('Distance hors tracé inconnue');
 }
 await range(page,'Close').click();await expect(pump(page)).toBeFocused();
 await pump(page).click();await expect(range(page,'Amount')).toHaveValue('5');await unchanged(page,h);
});
test('correction puis effacement pendant une demande • aucune reprise tardive',async({page})=>{
 const h=await stopped(page);await note(page);await rejoin(page);await pump(page).click();
 await range(page,'Save').click();await range(page,'Amount').fill('8');await once(page);
 await expect(range(page,'Note')).toContainText('modifiée');
 await range(page,'Save').click();await range(page,'Clear').click();await once(page);
 await expect(pump(page)).toBeHidden();await expect(range(page,'Status')).toHaveText('Autonomie inconnue.');
 await expect(page.locator('#guidanceStart')).toBeVisible();expect(await watches(page)).toBe(2);
 await unchanged(page,h);
});
test('à la pompe • effacement avant de repartir, réouverture et modification',async({page})=>{
 const h=await stopped(page);await note(page);await pump(page).click();
 await range(page,'Clear').click();await note(page,'km','411.5','22');
 await pump(page).click();await range(page,'Amount').fill('321');await range(page,'Save').click();
 await rejoin(page);await pump(page).click();
 await expect(range(page,'Amount')).toHaveValue('321');await expect(range(page,'Reserve')).toHaveValue('22');
 await unchanged(page,h);
});
test('lecture à 200 % et paysage • clavier et commandes à la pompe',async({page},info)=>{
 const h=await stopped(page);await page.setViewportSize({width:844,height:390});
 await pump(page).press('Enter');await expect(range(page,'Title')).toBeFocused();
 await checkOverflow(page);await reachable(range(page,'Save'));await shot(page,info,'paysage');
 await page.setViewportSize({width:360,height:800});await enlargeText(page);
 await readingOverflow(page);await reachable(range(page,'Amount'));await shot(page,info,'lecture');
 await range(page,'Amount').fill('155');await reachable(range(page,'Save'));
 await range(page,'Save').press('Enter');await readingOverflow(page);
 await reachable(pump(page));await reachable(next(page));await shot(page,info,'depart');
 await unchanged(page,h);
});
test('retour en mouvement • vérification disponible seulement après ralentissement',async({page})=>{
 const h=await stopped(page);await note(page);
 await next(page).click();
 for(const [t,x] of [[120,90],[124,66],[128,47],[132,23],[136,0]])await sample(page,t,x);
 await expect(pump(page)).toBeDisabled();expect(await read(page)).toBe(0);
 await fix(page,point(260,260),{seconds:140,speed:0});
 await expect(pump(page)).toBeEnabled();await pump(page).click();
 await range(page,'Save').click();await range(page,'Close').click();
 await once(page,{where:point(260,260)});
 await expect(range(page,'Status')).not.toContainText('portée estimée');
 expect(await watches(page)).toBe(2);await unchanged(page,h);
});
