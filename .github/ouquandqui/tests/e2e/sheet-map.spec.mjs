import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,watches,fix,start,end} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {meetings} from '../helpers/guided-meetings.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const map=p=>p.locator('#sheetMap'),picture=p=>p.locator('#sheetMapPicture');
const list=p=>p.locator('#itineraryRows li'),buttons=p=>p.locator('#itineraryRows .sheet-locate');
const details=p=>p.locator('#sheetMapNear'),whole=p=>p.locator('#sheetMapFull'),back=p=>p.locator('#sheetMapClose');
const sheet=p=>p.locator('#itineraryDialog'),trigger=p=>p.locator('#previewItinerary'),scroll=p=>p.locator('#itineraryContent').evaluate(e=>e.scrollTop);
const capture=(p,t,n)=>p.screenshot().then(body=>t.attach('situer-'+n,{body,contentType:'image/png'}));
const instruction=p=>p.locator('#sheetMapCue'),extra=p=>p.locator('#sheetMapNote');
const hooks=`
 navTest.change=()=>{trip.base.duration+=2};
 navTest.forget=()=>sheetDiagrams.delete(preparedDirections.get(trip.base.geometry).rows);
 navTest.replace=()=>{selectedStop.station.address='Station remplacée'};
 navTest.snapshot=()=>JSON.stringify([trip,multiActive,selectedStop,localStorage]);
 gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>gpsTest.gets++;
`;
async function view(p,{ign=false,path,stations,request=false,offset=false,forget=false}={}){
 const h=await fixture(p,{ign,hooks,routeReply:url=>{
  const r=reply(url);if(path)r.routes=[path];
  return r;
 }});
 if(stations){
  const coords=[start,...stations,end],route=road(coords,ign?'ign':'osrm');
  if(request)for(const leg of route.legs)leg.steps=[];
  const station=offset?point(100,100):stations[0];
  await p.evaluate(({route,coords,station})=>coords.length>3?navTest.multi(route,coords):navTest.station(route,station),{route,coords,station});
 }
 if(forget)await p.evaluate(()=>navTest.forget());
 h.saved=await p.evaluate(()=>navTest.snapshot());
 await open(p,{settings:false});await trigger(p).press('Enter');await expect(list(p).first()).toBeVisible();
 expect(h.calls).toHaveLength(request?2:1);return h;
}
async function intact(p,h,count=1){
 expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>[gpsTest.gets||0,gpsTest.wakes.length,gpsTest.spoken.length])).toEqual([0,0,0]);
 if(h.saved)expect(await p.evaluate(()=>navTest.snapshot())).toBe(h.saved);
 expect(h.calls).toHaveLength(count);expect(h.errors).toEqual([]);
}
async function locate(p,i){
 const b=buttons(p).nth(i);
 await reachable(b);await target44(b);
 const pos=await scroll(p);
 await b.press('Enter');await expect(map(p)).toHaveAccessibleName('Sur le tracé');
 await expect(p.locator('#sheetMapBody')).toBeFocused();
 await expect(picture(p)).toHaveAccessibleName(/Détail.*nord en haut/i);
 await expect(picture(p).locator('[data-mark]')).toHaveCount(1);
 await expect(picture(p).locator('[data-line]')).toHaveCount(1);
 await expect(picture(p)).toContainText('Nord');await expect(picture(p)).toContainText('≈');
 await expect(details(p)).toHaveAttribute('aria-pressed','true');await target44(back(p));
 return pos;
}
async function exit(p,i,pos){
 await p.keyboard.press('Escape');await expect(map(p)).toBeHidden();
 await expect(buttons(p).nth(i)).toBeFocused();
 if(pos!==undefined)expect(await scroll(p)).toBe(pos);
 await expect(picture(p)).toBeEmpty();await expect(instruction(p)).toBeEmpty();
 await expect(picture(p)).not.toHaveAttribute('aria-label',/.+/);
}
const station=point(100,50),second=point(240,260);
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • clavier et deux cadrages dans un trajet direct, aucun suivi',async({page:p},t)=>{
  const h=await view(p,{ign});await expect(buttons(p)).toHaveCount(3);
  if(!ign)await capture(p,t,'feuille');
  const pos=await locate(p,1);await expect(instruction(p)).toContainText('Tourner');
  await expect(whole(p)).toHaveText('Trajet entier');await target44(details(p));await target44(whole(p));
  const line=picture(p).locator('[data-line]'),detail=await line.getAttribute('points');
  if(!ign){await capture(p,t,'detail');await checkOverflow(p);await checkAccessibility(p,t,'situer')}
  await whole(p).press('Enter');await expect(whole(p)).toHaveAttribute('aria-pressed','true');
  await expect(picture(p)).toHaveAccessibleName(/Trajet entier/);await expect(line).not.toHaveAttribute('points',detail);
  if(!ign)await capture(p,t,'trajet');
  await details(p).click();await expect(line).toHaveAttribute('points',detail);
  await exit(p,1,pos);await intact(p,h);
  await p.keyboard.press('Escape');await expect(trigger(p)).toBeFocused();
  await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(1);
  await fix(p,start);expect(h.errors).toEqual([]);await expect(buttons(p)).toHaveCount(0);
 });
 test(provider+' • une station sur demande, arrivée et départ restent deux étapes',async({page:p},t)=>{
  const h=await view(p,{ign,stations:[station],request:true});
  await expect(buttons(p)).toHaveCount(6);
  await p.context().setOffline(true);
  await locate(p,2);await expect(extra(p)).toContainText('Accès aux pompes à vérifier');
  await expect(whole(p)).toHaveText('Étape entière');await whole(p).click();
  const line=picture(p).locator('[data-line]'),before=await line.getAttribute('points');
  await expect(p.locator('#sheetMapDistance')).toContainText('Étape 1/2');await exit(p,2);
  await locate(p,3);await expect(extra(p)).toContainText('Départ sur la route');await whole(p).click();
  await expect(line).not.toHaveAttribute('points',before);await expect(p.locator('#sheetMapDistance')).toContainText('Étape 2/2 · 0 m');
  if(ign)await capture(p,t,'station');
  await exit(p,3);await intact(p,h,2);
 });
 test(provider+' • accès distinct de la pompe, repère routier seul',async({page:p},t)=>{
  const h=await view(p,{ign,stations:[station],offset:true});
  await locate(p,2);await expect(extra(p)).toContainText('50 m à vol d’oiseau');
  await expect(extra(p)).toContainText('pompes');await expect(instruction(p)).toContainText('Accès à la station');
  if(ign)await capture(p,t,'acces');await exit(p,2);await intact(p,h);
 });
 test(provider+' • deux stations, repère de la seule étape demandée',async({page:p})=>{
  const h=await view(p,{ign,stations:[station,second]});
  await expect(buttons(p)).toHaveCount(9);
  for(const [i,n] of [[2,1],[5,2],[8,3]]){
   await locate(p,i);await whole(p).click();await expect(picture(p).locator('[data-mark]')).toHaveAttribute('data-mark',String(i+1));
   await expect(p.locator('#sheetMapDistance')).toContainText('Étape '+n+'/3');
   await expect(instruction(p)).toContainText(n<3?'Point public '+n:'Arrivée');
   await exit(p,i);
  }
  await intact(p,h);
 });
 test(provider+' • point de rencontre à distance de la chaussée',async({page:p})=>{
  const h=await meetings(p,{ign,offset:true,preview:true}),count=h.calls.length;
  await trigger(p).click();await locate(p,2);
  await expect(instruction(p)).toContainText('prise en charge');await expect(extra(p)).toContainText('50 m à vol d’oiseau');
  await exit(p,2);await intact(p,h,count);
 });
}
test('repère indisponible • la feuille reste lisible et sans bouton inactif',async({page:p})=>{
 const h=await view(p,{forget:true});await expect(list(p)).toHaveCount(3);
 await expect(buttons(p)).toHaveCount(0);await expect(map(p)).toBeHidden();await intact(p,h);
});
test('les deux passages sur un carrefour gardent leur sens de sortie',async({page:p})=>{
 const h=await view(p,{path:trace([[0,0],[100,0],[100,100],[0,100],[0,0],[0,-80]])});
 for(const [i,a] of [[0,0],[4,90]]){
  await locate(p,i);await expect(picture(p).locator('path[transform]')).toHaveAttribute('transform',new RegExp('rotate\\('+a+'\\)'));
  await exit(p,i);
 }
 await intact(p,h);
});
const longRoute=()=>trace(Array.from({length:29},(_,i)=>[Math.floor((i+1)/2)*25,Math.floor(i/2)*25]));
test('deuxième page • retrouver la ligne et le défilement au retour',async({page:p})=>{
 const h=await view(p,{path:longRoute()});
 await p.locator('#itineraryNext').click();await expect(list(p).first()).toContainText('Repère 12');
 const pos=await locate(p,10);await expect(instruction(p)).toContainText('Repère 22');
 await exit(p,10,pos);await expect(p.locator('#itineraryCounter')).toHaveText('Page 2 / 3');
 await intact(p,h);
});
test('texte agrandi, rotation et nom très long, commandes toujours accessibles',async({page:p},t)=>{
 const path=longRoute();path.legs[0].steps[1].name='Rue <publique> '+'É'.repeat(140);
 const h=await view(p,{path});await enlargeText(p);await locate(p,1);
 await expect(map(p).locator('publique')).toHaveCount(0);await readingOverflow(p);
 await reachable(whole(p));await whole(p).press('Enter');await reachable(back(p));
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);
 await reachable(details(p));await details(p).press('Enter');await reachable(back(p));
 await expect(picture(p)).toBeInViewport({ratio:.97});
 await capture(p,t,'paysage');await exit(p,1);await intact(p,h);
});
test('mise en arrière-plan • fermer les deux lectures et effacer le schéma',async({page:p})=>{
 const h=await view(p);await locate(p,1);
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await expect(map(p)).toBeHidden();await expect(sheet(p)).toBeHidden();await expect(picture(p)).toBeEmpty();await intact(p,h);
});
test('station remplacée • un ancien repère ne peut rester au premier plan',async({page:p})=>{
 const h=await view(p,{stations:[station]});await locate(p,2);// Exercise a stale click in the same task, before the next guidance timer.
 await whole(p).evaluate(b=>{navTest.replace();b.click()});
 await expect(map(p)).toBeHidden();await expect(sheet(p)).toBeHidden();await expect(picture(p)).toBeEmpty();
 expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
});
async function compare(p){
 const a=trace([[0,0],[100,0],[100,50],[100,130]]),b=trace([[0,0],[100,0],[100,50],[220,50]]);
 a.legs[0].steps[2].name='Rue Nestor Cornier';b.legs[0].steps[2].name='Boulevard Maréchal Foch';
 Object.assign(b.legs[0].steps[2],{ref:'D1090',destinations:'Gap, Lyon, Valence'});
 const h=await fixture(p,{hooks,routeReply:url=>({...reply(url),routes:[a,b]})});
 await p.locator('[data-route-choice="1"]').click();return h;
}
test('comparaison • situer les variantes et lire le panneau avant tout choix',async({page:p},t)=>{
 const h=await compare(p);
 for(const n of [1,2]){
  const open=p.locator('[data-choice-sheet="'+n+'"]');await open.click();await locate(p,2);
  await expect(p.locator('#sheetMapDistance')).toContainText('Trajet T'+n);
  await expect(instruction(p)).toContainText(n===1?'Nestor Cornier':'Maréchal Foch');
  if(n===2){await expect(p.locator('#sheetMapPanel')).toContainText('Gap');await capture(p,t,'variante')}
  await back(p).click();await expect(buttons(p).nth(2)).toBeFocused();
  await p.keyboard.press('Escape');await expect(open).toBeFocused();
 }
 await expect(p.locator('[data-route-choice="0"]')).toHaveAttribute('aria-pressed','true');await intact(p,h);
});
test('comparaison modifiée • ignorer le plan devenu caduc',async({page:p})=>{
 const h=await compare(p);await p.locator('[data-choice-sheet="2"]').click();await locate(p,1);
 await p.evaluate(()=>navTest.change());await whole(p).click();
 await expect(map(p)).toBeHidden();await expect(p.locator('#routeChoiceDialog')).toBeHidden();
 await expect(picture(p)).toBeEmpty();await intact(p,h);
});
test('le bouton de la feuille reste inactif pendant le détail',async({page:p})=>{
 const h=await view(p,{path:longRoute()});await locate(p,1);
 await p.locator('#itineraryNext').evaluate(b=>b.click());
 await expect(p.locator('#itineraryCounter')).toHaveText('Page 1 / 3');
 await exit(p,1);await intact(p,h);
});
test('aperçu ouvert puis refermé • aucun repère dans les favoris ou le journal',async({page:p})=>{
 const h=await view(p,{stations:[station]});await locate(p,2);await back(p).click();
 await p.locator('#itineraryClose').click();await expect(map(p)).toBeHidden();
 await expect(buttons(p)).toHaveCount(0);await expect(picture(p)).toBeEmpty();await intact(p,h);
});
