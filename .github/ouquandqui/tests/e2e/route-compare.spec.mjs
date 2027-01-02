import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,watches,start,end} from '../helpers/navigation.mjs';
import {trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const choice=(p,n)=>p.locator('[data-route-choice="'+(n-1)+'"]');
const sheet=(p,n)=>p.locator('[data-choice-sheet="'+n+'"]');
const main=p=>p.locator('#routeChoiceDialog'),detail=p=>p.locator('#itineraryDialog');
const cards=p=>p.locator('#routeChoiceMetrics section'),clue=p=>p.locator('#routeChoiceClue');
const selected=p=>p.locator('#itineraryRows .choice-highlight');
const cancel=p=>p.locator('#routeChoiceCancel'),confirm=p=>p.locator('#routeChoiceConfirm');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('comparer-'+n,{body,contentType:'image/png'}));
const longRoute=(shift=0)=>trace(Array.from({length:28},(_,i)=>[Math.floor((i+1)/2)*25+(i===23?shift:0),Math.floor(i/2)*25]));
function variants(){
 const a=trace([[0,0],[100,0],[100,50],[100,130]]),b=trace([[0,0],[100,0],[100,50],[220,50]]);
 const x=a.legs[0].steps,y=b.legs[0].steps;
 x[2].name='Rue Nestor Cornier';y[2].name='Boulevard Maréchal Foch';y[2].maneuver.modifier='straight';
 Object.assign(y[2],{ref:'D1090',destinations:'Gap, Lyon, Valence'});
 return [a,b];
}
async function prepare(p,{routes=variants(),leaflet=false}={}){
 return fixture(p,{leaflet,hooks:'navTest.change=()=>{trip.choices[1].duration+=10};navTest.stop=()=>selectedStop?.station?.id||null;',
  routeReply:url=>({...reply(url),routes})});
}
async function view(p,options={}){
 const h=await prepare(p,options);await choice(p,2).click();await expect(main(p)).toBeVisible();return h;
}
async function intact(p,h){
 expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>[gpsTest.wakes.length,gpsTest.spoken.length])).toEqual([0,0]);
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(1);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 await expect(choice(p,1)).toHaveAttribute('aria-pressed','true');
}
test('première consigne différente • lecture des deux trajets puis retour sans changement',async({page:p},t)=>{
 const h=await view(p);await expect(clue(p)).toContainText('Première consigne différente');
 await expect(p.locator('.choice-instruction strong')).toHaveText(['150 m','150 m']);
 await expect(cards(p).first()).toContainText('Tourner à gauche · Rue Nestor Cornier');
 await expect(cards(p).last()).toContainText('Continuer tout droit · Boulevard Maréchal Foch');
 await expect(cards(p).last()).toContainText('D 1090 · Vers Gap, Lyon, Valence');
 await expect(p.locator('#routeChoiceEffects')).toContainText('péages');
 await checkOverflow(p);await shot(p,t,'trajets');await checkAccessibility(p,t,'comparaison');
 for(const n of [1,2]){
  await target44(sheet(p,n));await sheet(p,n).press('Enter');
  await expect(detail(p)).toHaveAccessibleName('Feuille de route T'+n);
  await expect(selected(p)).toHaveCount(1);await expect(selected(p)).toContainText(n===1?'Nestor Cornier':'Maréchal Foch');
  await expect(selected(p)).toContainText('Indication comparée');await expect(selected(p)).toBeInViewport();
  if(n===2){await shot(p,t,'indication');await checkAccessibility(p,t,'indication-comparée')}
  await p.keyboard.press('Escape');await expect(main(p)).toBeVisible();await expect(sheet(p,n)).toBeFocused();
  await expect(p.locator('#itineraryRows')).toBeEmpty();await intact(p,h);
 }
 await cancel(p).click();await expect(main(p)).toBeHidden();await expect(choice(p,2)).toBeFocused();await intact(p,h);
});
test('confirmation explicite seulement puis feuille normale et comparaison inverse',async({page:p})=>{
 const h=await view(p);await sheet(p,2).click();
 await p.evaluate(()=>document.querySelector('#routeChoiceConfirm').click());await intact(p,h);
 await p.locator('#itineraryClose').click();await expect(sheet(p,2)).toBeFocused();
 await confirm(p).click();await expect(choice(p,2)).toHaveAttribute('aria-pressed','true');
 await open(p,{settings:false});await p.locator('#previewItinerary').click();
 await expect(p.locator('#itineraryContent')).toContainText('Boulevard Maréchal Foch');
 await expect(selected(p)).toHaveCount(0);await p.keyboard.press('Escape');await p.keyboard.press('Escape');
 await choice(p,1).click();await expect(cards(p).first()).toContainText('Trajet actuel · T2');
 await expect(cards(p).last()).toContainText('Proposition T1');
 await sheet(p,1).click();await expect(selected(p)).toContainText('Nestor Cornier');
 expect(h.calls).toHaveLength(1);expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
for(const leaflet of [false,true])test((leaflet?'carte':'schéma')+' • le clavier revient au bon repère après les deux fermetures',async({page:p})=>{
 const h=await prepare(p,{leaflet});
 const marker=p.locator((leaflet?'.route-variant-marker':'.svg-route-variant')+'[data-route-index="1"]').first();
 await marker.focus();await marker.press('Enter');await sheet(p,2).click();
 await p.keyboard.press('Escape');await expect(sheet(p,2)).toBeFocused();
 await p.keyboard.press('Escape');await expect(marker).toBeFocused();await intact(p,h);
});
test('trois itinéraires • seules les deux feuilles concernées sont proposées',async({page:p})=>{
 const routes=variants();routes.push(trace());const h=await prepare(p,{routes});
 await choice(p,3).click();await expect(sheet(p,2)).toHaveCount(0);await sheet(p,3).click();
 await expect(detail(p)).toHaveAccessibleName('Feuille de route T3');
 await p.keyboard.press('Escape');await cancel(p).click();
 await choice(p,2).click();await expect(sheet(p,3)).toHaveCount(0);await intact(p,h);
});
for(const missing of [0,1,2])test(['actuel','proposé','les deux'][missing]+' • sans feuille exploitable, aucune comparaison fictive',async({page:p})=>{
 const routes=variants();
 if(missing!==1)routes[0].legs[0].steps=[];
 if(missing!==0)routes[1].legs[0].steps[1].duration+=45;
 const h=await view(p,{routes});await expect(clue(p)).toBeHidden();
 await expect(p.locator('.choice-instruction')).toHaveCount(0);
 await expect(p.locator('[data-choice-sheet]')).toHaveCount(missing===2?0:1);
 if(missing!==2){
  await sheet(p,missing===0?2:1).click();await expect(selected(p)).toHaveCount(0);
  await p.keyboard.press('Escape');
 }
 await expect(confirm(p)).toBeEnabled();await cancel(p).click();await intact(p,h);
});
for(const kind of ['station','multi'])test(kind+' • ne jamais présenter la feuille directe comme trajet avec étapes',async({page:p})=>{
 const h=await prepare(p),coords=[start,[5.003,45.002],end];
 await p.evaluate(([r,points,mode])=>mode==='multi'?navTest.multi(r,points):navTest.station(r,points[1]),[road(coords),coords,kind]);
 await choice(p,2).click();await expect(sheet(p,1)).toHaveCount(0);
 await expect(clue(p)).toBeHidden();await expect(cards(p).first()).toContainText('écartée');
 if(kind==='station')await expect(p.locator('#routeChoiceEffects')).toContainText('arrêt choisi');
 await sheet(p,2).click();await expect(selected(p)).toHaveCount(0);await p.keyboard.press('Escape');
 await cancel(p).click();await intact(p,h);
 if(kind==='station')expect(await p.evaluate(()=>navTest.stop())).toBe('public');
});
for(const mode of ['distance','panneau','mêmes indications'])test(mode+' • deux tracés distincts ne garantissent pas deux consignes différentes',async({page:p})=>{
 const routes=variants(),a=routes[0],b=routes[1];
 const same=structuredClone(a);same.geometry.coordinates[3][0]+=.000001;
 same.legs[0].steps[2].geometry.coordinates[1][0]=same.geometry.coordinates[3][0];
 same.legs[0].steps[3].geometry.coordinates[0][0]=same.geometry.coordinates[3][0];
 same.legs[0].steps[3].maneuver.location[0]=same.geometry.coordinates[3][0];
 if(mode==='panneau')same.legs[0].steps[2].destinations='Grenoble';
 if(mode==='distance'){b.legs[0].steps[2]=Object.assign(b.legs[0].steps[2],{ref:'',destinations:'',name:a.legs[0].steps[2].name});b.legs[0].steps[2].maneuver.modifier='left'}
 const h=await view(p,{routes:[a,mode==='distance'?b:same]});
 await expect(clue(p)).toContainText(mode==='distance'?'distances différentes':mode==='panneau'?'panneaux renseignés différemment':'Mêmes indications');
 await expect(p.locator('.choice-instruction')).toHaveCount(mode==='mêmes indications'?0:2);
 await sheet(p,1).click();await expect(selected(p)).toHaveCount(mode==='mêmes indications'?0:1);await intact(p,h);
});
test('une différence tardive ouvre la bonne page, accessible dans les deux sens',async({page:p},t)=>{
 const a=longRoute(),b=longRoute(4);b.legs[0].steps[22].name='Rue des Chênes';
 const h=await view(p,{routes:[a,b]});
 await sheet(p,2).click();await expect(p.locator('#itineraryCounter')).toHaveText('Page 2 / 3');
 await expect(selected(p)).toBeInViewport();await expect(selected(p)).toContainText('Rue des Chênes');
 await shot(p,t,'loin');await p.locator('#itineraryNext').click();await expect(selected(p)).toHaveCount(0);
 await p.locator('#itineraryPrev').click();await expect(selected(p)).toBeInViewport();
 await p.keyboard.press('Escape');await sheet(p,1).click();await expect(selected(p)).toContainText('Repère 22');await intact(p,h);
});
for(const phase of ['ouverture','lecture','confirmation'])test('trajet périmé pendant '+phase+' • fermer sans appliquer une ancienne proposition',async({page:p})=>{
 const a=longRoute(),b=longRoute(3);b.legs[0].steps[2].name='Rue du Lac';
 const h=await view(p,{routes:[a,b]});
 if(phase==='lecture')await sheet(p,2).click();
 await p.evaluate(()=>navTest.change());
 if(phase==='ouverture')await sheet(p,2).click();
 if(phase==='lecture')await p.locator('#itineraryNext').click();
 if(phase==='confirmation')await confirm(p).click();
 await expect(main(p)).toBeHidden();await expect(detail(p)).toBeHidden();
 await expect(p.locator('#itineraryRows')).toBeEmpty();await expect(p.locator('#routeChoiceMetrics')).toBeEmpty();
 await expect(choice(p,1)).toHaveAttribute('aria-pressed','true');
 await expect(p.locator('#status')).toContainText('périmé');expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(1);
});
test('passage en arrière-plan • aucune confirmation ou réouverture spontanée',async({page:p})=>{
 const h=await view(p);await sheet(p,1).click();
 await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await expect(detail(p)).toBeHidden();await expect(main(p)).toBeVisible();
 await expect(p.locator('#itineraryRows')).toBeEmpty();await intact(p,h);
});
test('200 % et paysage • noms et indications longs sans commande masquée',async({page:p},t)=>{
 const a=variants();a[1].legs[0].steps[2].name='Avenue '+'É'.repeat(145);
 const h=await view(p,{routes:a});await enlargeText(p);await readingOverflow(p);
 await reachable(sheet(p,1));await reachable(sheet(p,2));await shot(p,t,'lecture');
 await sheet(p,2).press('Enter');await readingOverflow(p);await expect(selected(p)).toBeInViewport();
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);await reachable(p.locator('#itineraryClose'));
 await p.keyboard.press('Escape');await expect(sheet(p,2)).toBeFocused();await readingOverflow(p);
 await reachable(cancel(p));await reachable(confirm(p));await shot(p,t,'paysage');await cancel(p).click();await intact(p,h);
});
test('les noms sont du texte et les panneaux absents restent absents',async({page:p})=>{
 const routes=variants();Object.assign(routes[1].legs[0].steps[2],{name:'Rue <ancienne>',ref:'?',destinations:'<inconnue>'});
 const h=await view(p,{routes});
 await expect(cards(p).last()).toContainText('Rue <ancienne>');await expect(cards(p).last().locator('ancienne,small')).toHaveCount(0);
 await expect(cards(p).last()).not.toContainText('inconnue');await intact(p,h);
});
