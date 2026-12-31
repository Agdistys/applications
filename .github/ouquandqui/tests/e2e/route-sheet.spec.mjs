import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,watches,fix,start,end} from '../helpers/navigation.mjs';
import {trace,folds} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const trigger=p=>p.locator('#previewItinerary'),dialog=p=>p.locator('#itineraryDialog');
const rows=p=>p.locator('#itineraryRows li'),content=p=>p.locator('#itineraryContent');
const next=p=>p.locator('#itineraryNext'),prev=p=>p.locator('#itineraryPrev');
const close=p=>p.locator('#itineraryClose'),startButton=p=>p.locator('#guidanceStart');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('feuille-'+n,{body,contentType:'image/png'}));
const longRoute=n=>trace(Array.from({length:n-1},(_,i)=>[Math.floor((i+1)/2)*25,Math.floor(i/2)*25]));
async function prepare(p,{ign=false,modify=()=>{}}={}){
 return fixture(p,{ign,hooks:'navTest.change=()=>{trip.base.duration+=2};',routeReply:url=>{
  const d=reply(url),s=(ign?d.portions:d.routes[0].legs)[0].steps;
  (ign?s[1].attributes:s[1]).name='R GABRIEL DIDIER';modify(d,s);return d;
 }});
}
async function view(p,options={}){
 const h=await prepare(p,options);
 await open(p,{settings:false});await trigger(p).click();
 await expect(dialog(p)).toBeVisible();return h;
}
async function intact(p,h){
 expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>[gpsTest.wakes.length,gpsTest.spoken.length])).toEqual([0,0]);
 expect(h.calls).toHaveLength(1);expect(h.errors).toEqual([]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • feuille repliée, lecture locale au clavier, retour et départ distincts',async({page:p},t)=>{
 const h=await prepare(p,{ign});await open(p,{settings:false});
 await expect(dialog(p)).not.toBeVisible();await expect(rows(p)).toHaveCount(0);
 await expect(startButton(p)).toBeFocused();await target44(trigger(p));
 if(!ign)await shot(p,t,'depart');
 await trigger(p).press('Enter');await expect(content(p)).toBeFocused();
 await expect(dialog(p)).toHaveAccessibleName('Feuille de route');
 await expect(content(p)).toHaveAccessibleName('Distances depuis le départ routier');
 await expect(rows(p)).toHaveCount(3);
 await expect(rows(p).first()).toContainText('Départ · Rue publique A');
 await expect(rows(p).nth(1)).toContainText('Tourner à gauche · R GABRIEL DIDIER');
 await expect(rows(p).last()).toContainText('Arrivée prévue');
 await expect(p.locator('#itineraryRows strong')).toHaveText(['0 m','393 m','949 m']);
 await expect(next(p)).toBeHidden();await checkOverflow(p);await intact(p,h);
 if(!ign){await shot(p,t,'trajet');await checkAccessibility(p,t,'feuille-de-route')}
 await p.keyboard.press('Escape');await expect(trigger(p)).toBeFocused();await expect(rows(p)).toHaveCount(0);
 await expect(p.locator('#guidanceDialog')).toBeVisible();await intact(p,h);
 await startButton(p).click();await expect.poll(()=>watches(p)).toBe(1);
 expect(h.calls).toHaveLength(2);await expect(trigger(p)).toBeHidden();await fix(p,start);
 await expect(p.locator('#guidanceInstruction')).toContainText('R GABRIEL DIDIER');
 expect(h.errors).toEqual([]);
});
test('les distances additionnent les longueurs routières et incluent les détours',async({page:p})=>{
 const h=await view(p,{modify:d=>{
  const r=trace([[0,0],[100,0],[100,50],[250,50]]),s=r.legs[0].steps;
  s[0].distance+=7;s[1].distance+=7;s[2].distance-=7;s[3].distance-=7;d.routes=[r];
 }});
 await expect(rows(p).nth(1).locator('strong')).toHaveText('107 m');
 await expect(rows(p).nth(2).locator('strong')).toHaveText('164 m');
 await intact(p,h);
});
test('numéro de sortie, référence et directions disponibles sur le panneau',async({page:p},t)=>{
 const h=await view(p,{modify:(d,s)=>{
  Object.assign(s[1],{ref:'D1090',destinations:'Grenoble, Victor Hugo, Caserne de Bonne',exits:'12a'});
  s[1].maneuver.type='off ramp';
 }});
 await expect(rows(p).nth(1)).toContainText('Sortie 12a · D 1090 · Vers Grenoble, Victor Hugo, Caserne de Bonne');
 await shot(p,t,'panneau');await intact(p,h);
});
test('la variante confirmée seule alimente la feuille',async({page:p})=>{
 const h=await prepare(p,{modify:d=>d.routes.push(trace(folds))});
 await p.locator('[data-route-choice="1"]').first().click();await p.locator('#routeChoiceConfirm').click();
 await open(p,{settings:false});await trigger(p).click();
 await expect(content(p)).toHaveAccessibleName(/Trajet T2/);
 await expect(rows(p)).toHaveCount(folds.length+1);await expect(content(p)).toContainText('Repère 2');
 await expect(content(p)).not.toContainText('GABRIEL');expect(h.calls).toHaveLength(1);expect(await watches(p)).toBe(0);
});
for(const issue of ['instructions absentes','total inexact','accès distant','virage hors tracé','variante incomplète'])test(issue+' • pas de feuille empruntée ou partielle',async({page:p})=>{
 const h=await prepare(p,{modify:(d,s)=>{
  if(issue==='instructions absentes')delete d.routes[0].legs[0].steps;
  if(issue==='total inexact')s[1].duration+=30;
  if(issue==='accès distant')d.waypoints[0].location=[1,43];
  if(issue==='virage hors tracé')s[1].maneuver.location=[4,44];
  if(issue==='variante incomplète'){const r=trace();r.legs[0].steps=[];d.routes.push(r)}
 }});
 if(issue==='variante incomplète'){
  await p.locator('[data-route-choice="1"]').first().click();await p.locator('#routeChoiceConfirm').click();
 }
 await open(p,{settings:false});await expect(trigger(p)).toBeHidden();await expect(startButton(p)).toBeEnabled();
 await expect(rows(p)).toHaveCount(0);expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
for(const kind of ['station','multi'])test(kind+' • l’ajout d’une étape écarte les manœuvres du trajet direct',async({page:p})=>{
 const h=await prepare(p),coords=[start,[5.003,45.002],end];
 await p.evaluate(([r,points,mode])=>mode==='multi'?navTest.multi(r,points):navTest.station(r,points[1]),[road(coords),coords,kind]);
 await open(p,{settings:false});await trigger(p).click();
 await expect(rows(p)).toHaveCount(6);
 await expect(rows(p).nth(3)).toContainText('Étape 2/2 · 0 m');
 await expect(dialog(p)).not.toContainText('R GABRIEL DIDIER');
 await close(p).click();
 await expect(p.locator('#previewPlaces li')).toHaveCount(3);await intact(p,h);
});
for(const n of [12,13,26])test(n+' indications • aucune perte ou répétition entre pages',async({page:p},t)=>{
 const h=await view(p,{modify:d=>d.routes=[longRoute(n)]}),pages=Math.ceil(n/12);
 for(let i=0;i<pages;i++){
  const first=i*12;
  await expect(rows(p)).toHaveCount(Math.min(12,n-first));
  await expect(rows(p).first()).toContainText(first===n-1?'Arrivée prévue':'Repère '+first);
  await expect(content(p)).toBeFocused();expect(await content(p).evaluate(x=>x.scrollTop)).toBe(0);
  if(pages===1)await expect(next(p)).toBeHidden();
  else{
   await expect(p.locator('#itineraryCounter')).toHaveText('Page '+(i+1)+' / '+pages);
   if(i===0)await expect(prev(p)).toBeDisabled();else await expect(prev(p)).toBeEnabled();
   if(i===pages-1)await expect(next(p)).toBeDisabled();else await expect(next(p)).toBeEnabled();
   await target44(next(p));await target44(prev(p));
  }
  if(n===26&&i===1)await shot(p,t,'liste');
  if(i<pages-1){await content(p).evaluate(el=>el.scrollTop=el.scrollHeight);await next(p).click()}
 }
 await expect(rows(p).last()).toContainText('Arrivée prévue');
 if(pages>1){await prev(p).press('Enter');await expect(rows(p).first()).toContainText('Repère '+(pages-2)*12)}
 await close(p).click();await expect(trigger(p)).toBeFocused();await expect(rows(p)).toHaveCount(0);
 await trigger(p).click();await expect(rows(p).first()).toContainText('Repère 0');await intact(p,h);
});
test('changement de trajet pendant la lecture • fermeture et suppression des anciennes lignes',async({page:p})=>{
 const h=await view(p,{modify:d=>d.routes=[longRoute(14)]});
 await p.evaluate(()=>{navTest.change();document.querySelector('#itineraryNext').click()});
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);await expect(trigger(p)).toBeHidden();
 await expect(p.locator('#guidanceReturn')).toBeVisible();expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
});
test('aucun démarrage derrière la feuille et aucun redémarrage au retour de visibilité',async({page:p})=>{
 const h=await view(p);
 await p.evaluate(()=>{document.querySelector('#guidanceStart').click();Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);await expect(trigger(p)).toBeVisible();await intact(p,h);
});
test('une nouvelle lecture interrompt l’essai vocal et ne le répète pas',async({page:p})=>{
 const h=await prepare(p);await open(p);await p.locator('#guidanceRouteTest').click();
 const n=await p.evaluate(()=>gpsTest.cancelled);await trigger(p).click();
 expect(await p.evaluate(()=>gpsTest.cancelled)).toBeGreaterThan(n);
 await close(p).click();await expect(p.locator('#guidanceRouteTest')).toContainText('Écouter');
 expect(await p.evaluate(()=>gpsTest.spoken.length)).toBe(1);expect(await watches(p)).toBe(0);expect(h.calls).toHaveLength(1);
});
test('à 200 % et après rotation, texte long lisible et commandes accessibles',async({page:p},t)=>{
 const h=await view(p,{modify:d=>{
  const r=longRoute(17);r.legs[0].steps[1].name='Voie '+('É'.repeat(145));d.routes=[r];
 }});
 await enlargeText(p);await readingOverflow(p);await reachable(close(p));await target44(close(p));
 await reachable(next(p));await shot(p,t,'lecture');
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);await next(p).press('Enter');
 await expect(rows(p).first()).toContainText('Repère 12');await reachable(prev(p));await reachable(close(p));
 await shot(p,t,'paysage');await p.keyboard.press('Escape');await expect(trigger(p)).toBeFocused();await intact(p,h);
});
test('le libellé reçu reste du texte, la feuille ne fabrique aucune direction',async({page:p})=>{
 const h=await view(p,{modify:(d,s)=>{s[1].name='Rue <du Pont>';s[1].ref='?';s[1].destinations='<Gare>'}});
 await expect(rows(p).nth(1)).toContainText('Rue <du Pont>');await expect(content(p)).not.toContainText('Gare');
 await expect(content(p).locator('du')).toHaveCount(0);await intact(p,h);
});
test('long parcours • liste bornée, pas de vue GPS ou de sauvegarde au changement de page',async({page:p})=>{
 const h=await view(p,{modify:d=>d.routes=[longRoute(302)]});
 await expect(p.locator('#itineraryCounter')).toHaveText('Page 1 / 26');
 for(let i=0;i<4;i++)await next(p).click();
 await expect(rows(p)).toHaveCount(12);await expect(rows(p).first()).toContainText('Repère 48');
 await expect(rows(p).first().locator('strong')).toHaveText('1,2 km');
 await expect(p.locator('#guidanceSteps')).toBeEmpty();await intact(p,h);
});
test('une nouvelle réponse routière est nécessaire au départ même après lecture',async({page:p})=>{
 const h=await view(p);
 await expect(rows(p).nth(1)).toContainText('GABRIEL DIDIER');
 await close(p).click();
 h.control.reply=r=>{
  const d=reply(r.request().url());d.routes[0].legs[0].steps[1].name='Avenue des Alpes';
  return r.fulfill({json:d});
 };
 await startButton(p).click();await expect.poll(()=>watches(p)).toBe(1);await fix(p,start);
 await expect(p.locator('#guidanceInstruction')).toContainText('Avenue des Alpes');
 await expect(trigger(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
 expect(h.calls).toHaveLength(2);expect(h.errors).toEqual([]);
});
