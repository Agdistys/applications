import {test,expect} from '@playwright/test';
import {fixture,reply,road,watches,start,end} from '../helpers/navigation.mjs';
import {trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const choice=(p,n)=>p.locator('[data-route-choice="'+(n-1)+'"]');
const sheet=(p,n)=>p.locator('[data-choice-sheet="'+n+'"]');
const main=p=>p.locator('#routeChoiceDialog'),detail=p=>p.locator('#itineraryDialog');
const cards=p=>p.locator('#routeChoiceMetrics section'),clue=p=>p.locator('#routeChoiceClue');
const cancel=p=>p.locator('#routeChoiceCancel'),confirm=p=>p.locator('#routeChoiceConfirm');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('plan-'+n,{body,contentType:'image/png'}));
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

const launch=p=>p.locator('#routePlanAccess button'),plan=p=>p.locator('#routePlanDialog');
const picture=p=>p.locator('#routePlanPicture'),note=p=>p.locator('#routePlanNote');
const key=p=>p.locator('#routePlanKey li'),button=(p,n)=>p.locator('#routePlanViews [data-view="'+n+'"]');
const marks=p=>picture(p).locator('circle').evaluateAll(nodes=>nodes.map(e=>[e.dataset.mark,+e.getAttribute('cx'),+e.getAttribute('cy')]));
async function map(p,options={}){
 const h=await view(p,options);
 await expect(launch(p)).toBeVisible();await launch(p).press('Enter');
 await expect(plan(p)).toBeVisible();await expect(p.locator('#routePlanTitle')).toBeFocused();
 return h;
}
async function closed(p){
 await expect(plan(p)).toBeHidden();await expect(picture(p)).toBeEmpty();
 await expect(picture(p)).not.toHaveAttribute('aria-label',/.+/);
 await expect(key(p)).toHaveCount(0);await expect(launch(p)).toBeFocused();
}
test('consignes au même point • vue commune, deux détails, ensemble et retour',async({page:p},t)=>{
 const h=await map(p);
 const legend=()=>p.locator('#routePlanKey strong').evaluateAll(nodes=>nodes.map(e=>{
  const style=getComputedStyle(e,'::before');return [style.borderTopColor,style.borderTopStyle];
 }));
 expect(await legend()).toEqual([['rgb(72, 140, 255)','solid'],['rgb(158, 227, 255)','dashed']]);
 await expect(button(p,'both')).toHaveAttribute('aria-pressed','true');
 expect(await marks(p)).toEqual([['1',180,105],['2',180,105]]);
 await expect(note(p)).toContainText('Même position');
 await expect(picture(p)).toHaveAccessibleName(/Nord.*T1.*Cornier.*T2.*Maréchal/);
 await expect(key(p).first()).toContainText('T1 · Actuel · 150 m');
 await expect(key(p).last()).toContainText('T2 · Proposition · 150 m');
 await expect(picture(p).locator('[data-line="2"]')).toHaveAttribute('stroke-dasharray','8 8');
 await checkOverflow(p);await shot(p,t,'ensemble');await checkAccessibility(p,t,'plan-ouvert');
 for(const n of [0,1]){
  await target44(button(p,n));await button(p,n).click();
  expect(await legend()).toEqual([['rgb(72, 140, 255)','solid'],['rgb(158, 227, 255)','solid']]);
  expect(await marks(p)).toEqual([[String(n+1),180,105]]);
  await expect(note(p)).toContainText('Détail T'+(n+1));
  await expect(picture(p).locator('[data-line]')).toHaveCount(1);
  await expect(picture(p).locator('path[transform]')).toHaveCount(1);
  await expect(plan(p).locator('[aria-pressed=true]')).toHaveCount(1);
  if(n)await shot(p,t,'detail');
 }
 await button(p,'all').click();await expect(note(p)).toContainText('Trajets entiers');
 expect(await marks(p)).toHaveLength(2);await shot(p,t,'entiers');
 await p.keyboard.press('Escape');await closed(p);await intact(p,h);
 await sheet(p,2).click();await expect(detail(p)).toBeVisible();await p.keyboard.press('Escape');
 await cancel(p).click();await expect(choice(p,2)).toBeFocused();await intact(p,h);
});
for(const leaflet of [false,true])test((leaflet?'carte':'schéma')+' • le clavier revient au bon repère après les deux fermetures',async({page:p})=>{
 const h=await prepare(p,{leaflet});
 const marker=p.locator((leaflet?'.route-variant-marker':'.svg-route-variant')+'[data-route-index="1"]').first();
 await marker.focus();await marker.press('Enter');await launch(p).press('Enter');
 await button(p,'all').press('Enter');await p.locator('#routePlanInfo summary').click();
 await p.locator('#routePlanClose').click();await closed(p);
 await launch(p).click();await expect(p.locator('#routePlanInfo')).not.toHaveAttribute('open','');
 await expect(button(p,'both')).toHaveAttribute('aria-pressed','true');
 await p.keyboard.press('Escape');await closed(p);
 await p.keyboard.press('Escape');await expect(marker).toBeFocused();await intact(p,h);
});
test('T2 face à T1 • ordre des trajets et limites de la confirmation',async({page:p})=>{
 const h=await map(p);
 await p.evaluate(()=>{document.querySelector('#routeChoiceConfirm').click();document.querySelector('[data-choice-sheet]').click()});
 await expect(detail(p)).toBeHidden();await intact(p,h);
 await p.keyboard.press('Escape');await confirm(p).click();
 await choice(p,1).click();await launch(p).click();
 await expect(key(p).first()).toContainText('T2 · Actuel');
 await expect(key(p).last()).toContainText('T1 · Proposition');
 await expect(button(p,0)).toHaveText('T2');
 await button(p,1).click();expect(await marks(p)).toEqual([['1',180,105]]);
 await p.keyboard.press('Escape');await cancel(p).click();await expect(choice(p,2)).toHaveAttribute('aria-pressed','true');
 expect(h.calls).toHaveLength(1);expect(h.errors).toEqual([]);expect(await watches(p)).toBe(0);
});
test('T3 • le numéro vient de la proposition, aucun vestige de T2',async({page:p})=>{
 const routes=variants();routes.push(trace());const h=await map(p,{routes});
 await p.keyboard.press('Escape');await cancel(p).click();
 await choice(p,3).click();await launch(p).click();
 expect((await marks(p)).map(r=>r[0])).toEqual(['1','3']);
 await expect(key(p).last()).toContainText('T3 · Proposition');
 await expect(button(p,1)).toHaveText('T3');await intact(p,h);
});
test('repères éloignés • cadrage commun et détails indépendants',async({page:p},t)=>{
 const a=variants()[0],b=trace([[0,0],[100,0],[7400,10000],[7600,10200]]);
 const h=await map(p,{routes:[a,b]});
 const [x,y]=await marks(p);expect(x[1]).toBeLessThan(y[1]);expect(x[2]).toBeGreaterThan(y[2]);
 await expect(note(p)).toContainText('Position de chaque');await shot(p,t,'distance');
 await button(p,1).click();expect(await marks(p)).toEqual([['2',180,105]]);
 await button(p,'both').click();expect(await marks(p)).toEqual([x,y]);await intact(p,h);
});
test('repères voisins • conserver deux points et préciser la limite du zoom',async({page:p})=>{
 const a=variants()[0],b=trace([[0,0],[100,0],[103,49],[300,90]]);
 const h=await map(p,{routes:[a,b]});const [x,y]=await marks(p);
 expect(x[1]).toBeLessThan(y[1]);expect(y[1]-x[1]).toBeLessThan(5);
 const labels=await picture(p).locator('rect[rx]').evaluateAll(nodes=>nodes.map(r=>r.getBoundingClientRect()));
 expect(labels[0].right).toBeLessThan(labels[1].left);
 await expect(note(p)).toContainText('proches');await intact(p,h);
});
test('boucle • flèche du deuxième passage et repère avant le bon départ',async({page:p})=>{
 const base=[[0,0],[100,0],[100,100],[0,100],[0,0]];
 const a=trace([...base,[0,-80]]),b=trace([...base,[-80,0]]);
 b.legs[0].steps[4].name='Retour';
 const h=await map(p,{routes:[a,b]});await expect(key(p).first()).toContainText('400 m');
 for(const [n,angle] of [[0,90],[1,180]]){
  await button(p,n).click();
  const rotate=await picture(p).locator('path[transform]').getAttribute('transform');
  expect(Math.abs(parseFloat(rotate.split('rotate(')[1]))).toBeCloseTo(angle,2);
 }
 await intact(p,h);
});
for(const phase of ['ouverture','cadrage','fermeture'])test('trajet périmé pendant '+phase+' • fermer sans agir sur le choix',async({page:p})=>{
 const h=phase==='ouverture'?await view(p):await map(p);
 await p.evaluate(()=>navTest.change());
 if(phase==='ouverture')await launch(p).click();
 else if(phase==='cadrage')await button(p,1).click();
 else await p.keyboard.press('Escape');
 await expect(main(p)).toBeHidden();await expect(plan(p)).toBeHidden();await expect(picture(p)).toBeEmpty();
 await expect(launch(p)).toHaveCount(0);await expect(choice(p,1)).toHaveAttribute('aria-pressed','true');
 await expect(p.locator('#status')).toContainText('périmé');expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(1);
});
test('onglet masqué • refermer le plan, neutraliser les anciennes commandes',async({page:p})=>{
 const h=await map(p);await p.evaluate(()=>{
  window.stale=document.querySelector('#routePlanViews [data-view="1"]');
  Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));
  delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
 });
 await closed(p);await launch(p).click();await p.evaluate(()=>window.stale.click());
 expect(await marks(p)).toHaveLength(2);await intact(p,h);
});
for(const missing of [0,1,2])test(['actuel','proposé','les deux'][missing]+' • sans feuille exploitable, aucun repère supposé',async({page:p})=>{
 const routes=variants();
 if(missing!==1)routes[0].legs[0].steps=[];
 if(missing!==0)routes[1].legs[0].steps[1].duration+=45;
 const h=await view(p,{routes});await expect(clue(p)).toBeHidden();
 await expect(launch(p)).toHaveCount(0);await expect(picture(p)).toBeEmpty();
 await expect(p.locator('[data-choice-sheet]')).toHaveCount(missing===2?0:1);
 await expect(confirm(p)).toBeEnabled();await cancel(p).click();await intact(p,h);
});
for(const kind of ['station','multi'])test(kind+' • ne jamais situer une manœuvre directe sur le trajet avec étapes',async({page:p})=>{
 const h=await prepare(p),coords=[start,[5.003,45.002],end];
 await p.evaluate(([r,points,mode])=>mode==='multi'?navTest.multi(r,points):navTest.station(r,points[1]),[road(coords),coords,kind]);
 await choice(p,2).click();await expect(launch(p)).toHaveCount(0);
 await expect(sheet(p,2)).toBeEnabled();await cancel(p).click();await intact(p,h);
 if(kind==='station')expect(await p.evaluate(()=>navTest.stop())).toBe('public');
});
test('indications identiques • pas de différence à placer',async({page:p})=>{
 const a=variants()[0],b=structuredClone(a);b.geometry.coordinates[3][0]+=.000001;
 const h=await view(p,{routes:[a,b]});
 await expect(clue(p)).toContainText('Mêmes indications');await expect(launch(p)).toHaveCount(0);await intact(p,h);
});
test('indiquer une route reste du texte, y compris dans le nom accessible',async({page:p})=>{
 const routes=variants();routes[1].legs[0].steps[2].name='Rue <ancienne>';
 const h=await map(p,{routes});
 await expect(key(p).last()).toContainText('Rue <ancienne>');await expect(plan(p).locator('ancienne')).toHaveCount(0);
 await expect(picture(p)).toHaveAccessibleName(/Rue <ancienne>/);await intact(p,h);
});
test('200 % et paysage • longs libellés, commandes et fermeture atteignables',async({page:p},t)=>{
 const routes=variants();routes[0].legs[0].steps[2].name='Avenue '+'É'.repeat(145);
 const h=await map(p,{routes});await enlargeText(p);await readingOverflow(p);
 await shot(p,t,'lecture');
 for(const n of ['both','all',0,1])await reachable(button(p,n));
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);
 await reachable(button(p,'both'));await button(p,'both').press('Enter');
 await shot(p,t,'paysage');await reachable(p.locator('#routePlanClose'));
 await p.keyboard.press('Escape');await closed(p);await readingOverflow(p);await cancel(p).click();await intact(p,h);
});
