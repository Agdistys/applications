import {test,expect} from '@playwright/test';
import {fixture,open,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {meetings} from '../helpers/guided-meetings.mjs';
import {prepare,adopt} from '../helpers/fuel-plan.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const trigger=p=>p.locator('#previewItinerary'),dialog=p=>p.locator('#itineraryDialog');
const rows=p=>p.locator('#itineraryRows li'),content=p=>p.locator('#itineraryContent');
const go=p=>p.locator('#guidanceStart'),close=p=>p.locator('#itineraryClose');
const shot=(p,t,n)=>p.screenshot().then(body=>t.attach('etapes-'+n,{body,contentType:'image/png'}));
const station=point(100,50),second=point(240,260);
const hooks=`
 navTest.changed=()=>{selectedStop.station.address='Station remplacée'};
 navTest.snapshot=()=>JSON.stringify([trip,selectedStop,multiActive,localStorage]);
 gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>gpsTest.gets++;
`;
async function planned(p,{ign=false,multi=false,local=false,build,patch,hooksExtra=''}={}){
 const h=await fixture(p,{ign,hooks:hooks+hooksExtra,routeReply:url=>{
  const data=reply(url),r=ign?data:data.routes[0],legs=ign?r.portions:r.legs;
  if(legs.length>1)patch?.(r,legs);
  return data;
 }});
 const points=multi?[start,station,second,end]:[start,station,end],route=road(points,ign?'ign':'osrm');
 if(!local)for(const leg of route.legs)leg.steps=[];
 build?.(route);
 await p.evaluate(({points,route,multi})=>multi?navTest.multi(route,points):navTest.station(route,points[1]),{points,route,multi});
 h.saved=await p.evaluate(()=>navTest.snapshot());
 await open(p,{settings:false});await expect(go(p)).toBeFocused();
 expect(h.calls).toHaveLength(1);
 return h;
}
async function intact(p,h,n){
 expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>[gpsTest.gets||0,gpsTest.wakes.length,gpsTest.spoken.length])).toEqual([0,0,0]);
 if(h.saved)expect(await p.evaluate(()=>navTest.snapshot())).toBe(h.saved);
 expect(h.calls).toHaveLength(n);expect(h.errors).toEqual([]);
}
async function view(p,count){
 await trigger(p).press('Enter');await expect(dialog(p)).toHaveAccessibleName('Feuille de route');
 await expect(rows(p)).toHaveCount(count);await expect(content(p)).toBeFocused();
 await expect(p.locator('#itineraryCaption')).toContainText('début de chaque étape');
 await expect(dialog(p)).not.toContainText(/Trajet T|Repère avant la pause|Position actuelle|reste à parcourir/);
 await expect(dialog(p).locator('.choice-highlight')).toHaveCount(0);
}
async function exit(p){
 await p.keyboard.press('Escape');await expect(trigger(p)).toBeFocused();
 await expect(rows(p)).toHaveCount(0);await expect(dialog(p)).toBeHidden();
}
for(const ign of [false,true]){
 const provider=ign?'IGN':'OSRM';
 test(provider+' • blocage du GPS, préparation volontaire et réouverture locale',async({page:p},t)=>{
  const h=await planned(p,{ign});
  await expect(trigger(p)).toHaveAccessibleName('Charger la feuille de route');
  await target44(trigger(p));await intact(p,h,1);
  if(!ign)await shot(p,t,'avant');
  await view(p,6);
  await expect(rows(p).first()).toContainText('Étape 1/2 · 0 m');
  await expect(rows(p).nth(2)).toContainText('Station publique');
  await expect(rows(p).nth(3)).toContainText('Étape 2/2 · 0 m');
  await expect(rows(p).last()).toContainText('Arrivée prévue');
  const url=new URL(h.calls[1]);
  if(ign){
   expect(url.searchParams.get('intermediates')).toBe(station.join(','));
   expect(url.searchParams.get('constraints')).toContain('autoroute');
  }else{
   expect(url.searchParams.get('steps')).toBe('true');expect(url.searchParams.get('alternatives')).toBe('false');
   expect(url.pathname.split('/').at(-1)).toBe([start,station,end].join(';'));
  }
  await go(p).evaluate(e=>e.click());await expect(dialog(p)).toBeVisible();
  await checkOverflow(p);await intact(p,h,2);
  if(ign){await shot(p,t,'station');await checkAccessibility(p,t,'etapes')}
  await exit(p);await expect(trigger(p)).toHaveAccessibleName('Feuille de route');
  await p.context().setOffline(true);await view(p,6);await exit(p);await intact(p,h,2);
  await p.context().setOffline(false);await expect(go(p)).toBeEnabled();await go(p).click();
  await expect.poll(()=>watches(p)).toBe(1);expect(h.calls).toHaveLength(3);
  await expect(trigger(p)).toBeHidden();await fix(p,start);
  await expect(p.locator('#guidanceTargetTitle')).toContainText('Station');expect(h.errors).toEqual([]);
 });
 test(provider+' • deux stations déjà détaillées, lecture sans réseau ni calcul',async({page:p},t)=>{
  const h=await planned(p,{ign,multi:true,local:true});await p.context().setOffline(true);
  await view(p,9);await expect(rows(p).nth(2)).toContainText('Point public 1');
  await expect(rows(p).nth(5)).toContainText('Point public 2');await expect(rows(p).nth(6)).toContainText('Étape 3/3 · 0 m');
  if(!ign)await shot(p,t,'double');
  await close(p).click();await expect(trigger(p)).toBeFocused();await intact(p,h,1);
 });
 test(provider+' • rendez-vous et station dans l’ordre prévu',async({page:p},t)=>{
  const h=await meetings(p,{ign,station:'during',preview:true}),n=h.calls.length;
  await view(p,12);
  for(const [index,name] of [[2,'Prise en charge'],[5,'Station publique'],[8,'Dépose'],[11,'Arrivée prévue']])
   await expect(rows(p).nth(index)).toContainText(name);
  if(ign)await shot(p,t,'rencontres');await exit(p);await intact(p,h,n);
 });
 test(provider+' • accès distinct du rendez-vous, lieu conservé sur la feuille',async({page:p})=>{
  const h=await meetings(p,{ign,offset:true,preview:true}),n=h.calls.length;
  await view(p,9);await expect(rows(p).nth(2)).toContainText('Accès au point de prise en charge');
  await expect(rows(p).nth(3)).toContainText('Départ routier à environ 50 m');
  await exit(p);await intact(p,h,n);
 });
 test(provider+' • refus de la nouvelle géométrie à total identique',async({page:p})=>{
  const h=await planned(p,{ign,patch:r=>r.geometry.coordinates[1][0]+=.001});
  await trigger(p).click();await expect(dialog(p)).toContainText('Le tracé a changé');
  await expect(rows(p)).toHaveCount(0);await exit(p);await intact(p,h,2);
 });
 test(provider+' • la répartition des kilomètres par étape doit aussi correspondre',async({page:p})=>{
  const h=await planned(p,{ign,build:r=>{r.legs[0].distance+=7;r.legs[1].distance-=7}});
  await trigger(p).click();await expect(dialog(p)).toContainText('ne correspondent plus');
  await expect(rows(p)).toHaveCount(0);await exit(p);await intact(p,h,2);
 });
 test(provider+' • les instructions incomplètes ne remplacent pas la feuille',async({page:p})=>{
  const h=await planned(p,{ign,patch:(r,legs)=>legs[1].steps=[]});
  await trigger(p).click();await expect(dialog(p)).toContainText('indisponible');
  await expect(rows(p)).toHaveCount(0);await exit(p);await intact(p,h,2);
 });
}
async function waitForReply(p){
 const h=await planned(p);let release;
 const wait=new Promise(resolve=>release=resolve);
 h.control.reply=async r=>{await wait;await r.fulfill({json:reply(r.request().url())})};
 await trigger(p).click();await expect.poll(()=>h.calls.length).toBe(2);
 await expect(dialog(p)).toContainText('Vérification des étapes');
 return {h,release};
}
test('annulation • une réponse tardive ne rouvre pas la feuille',async({page:p})=>{
 const {h,release}=await waitForReply(p);
 try{await exit(p)}finally{release()}
 await view(p,6);await exit(p);await intact(p,h,3);
});
test('changement de station • fermeture de la feuille périmée sans la remplacer',async({page:p})=>{
 const {h,release}=await waitForReply(p);
 try{await p.evaluate(()=>navTest.changed())}finally{release()}
 await expect(dialog(p)).toBeHidden();await expect(p.locator('#guidanceReturn')).toBeVisible();
 await expect(rows(p)).toHaveCount(0);await expect(trigger(p)).toBeHidden();
 expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
test('perte de réseau • interrompre et attendre une nouvelle demande',async({page:p})=>{
 const {h,release}=await waitForReply(p);
 try{await p.context().setOffline(true);await expect(dialog(p)).toContainText('Connexion perdue')}finally{release()}
 await p.context().setOffline(false);await exit(p);await intact(p,h,2);
 await view(p,6);await exit(p);await intact(p,h,3);
});
test('sans réseau • aucun envoi si les étapes ne sont pas détaillées',async({page:p})=>{
 const h=await planned(p);await p.context().setOffline(true);await trigger(p).click();
 await expect(dialog(p)).toContainText('Sans réseau');await exit(p);await intact(p,h,1);
});
test('interruption • le retour au premier plan ne relance rien',async({page:p})=>{
 const {h,release}=await waitForReply(p);
 try{
  await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 }finally{release()}
 await expect(dialog(p)).toBeHidden();await expect(rows(p)).toHaveCount(0);
 await expect(trigger(p)).toBeVisible();await intact(p,h,2);
});
test('parcours adopté depuis les stations • autonomie et contrôles préservés',async({page:p},t)=>{
 const h=await fixture(p,{routeReply:url=>{
  const data=reply(url);
  if(!url.includes('steps=true'))for(const leg of data.routes[0].legs)leg.steps=[];
  return data;
 }});
 await prepare(p,h);await adopt(p);await p.locator('[data-multi-active="guidance"]').click();
 await expect(go(p)).toBeVisible();
 const n=h.calls.length,count=h.requests.length,before=await p.locator('#guidanceMultiRange').textContent();
 await view(p,9);await shot(p,t,'adopte');await exit(p);
 await expect(p.locator('#guidanceMultiRange')).toHaveText(before);expect(h.requests).toHaveLength(count);
 await intact(p,h,n+1);
});
test('étapes locales incohérentes • ne pas employer les indications du trajet direct',async({page:p})=>{
 const h=await planned(p,{local:true,build:r=>r.legs[0].steps[1].maneuver.location=[4,44]});
 await trigger(p).click();await expect(dialog(p)).toContainText('indisponible');
 await expect(rows(p)).toHaveCount(0);await exit(p);await intact(p,h,1);
});
test('long parcours • numérotation des étapes sur toutes les pages et texte agrandi',async({page:p},t)=>{
 const h=await planned(p,{local:true,build:path=>{
  const tail=trace(Array.from({length:28},(_,i)=>[100+Math.floor((i+1)/2)*15,50+Math.floor(i/2)*15]));
  tail.legs[0].start=station.join(',');tail.legs[0].steps[1].name='Rue <publique> '+'É'.repeat(140);
  path.legs[1]=tail.legs[0];path.geometry.coordinates.splice(3,2,...tail.geometry.coordinates.slice(1));
  path.distance=path.legs[0].distance+tail.distance;path.duration=path.distance/10;
 }});
 await enlargeText(p);await reachable(trigger(p));await view(p,12);
 await expect(dialog(p).locator('publique')).toHaveCount(0);
 await expect(rows(p).nth(4)).toContainText('Rue <publique>');await readingOverflow(p);await shot(p,t,'lecture');
 const next=p.locator('#itineraryNext');await reachable(next);await next.press('Enter');
 await expect(rows(p).first()).toContainText('Étape 2/2');
 await p.setViewportSize({width:800,height:360});await readingOverflow(p);await next.press('Enter');
 await expect(rows(p).last()).toContainText('Arrivée prévue');await shot(p,t,'paysage');
 await reachable(close(p));await exit(p);await intact(p,h,1);
});
test('panneau • numéro de sortie et direction du tronçon',async({page:p})=>{
 const h=await planned(p,{patch:(r,legs)=>{
  const s=legs[1].steps[1];s.maneuver.type='off ramp';Object.assign(s,{ref:'D1090',exits:'12a',destinations:'Grenoble'});
 }});
 await view(p,6);await expect(rows(p).nth(4)).toContainText('12a');await expect(rows(p).nth(4)).toContainText('Grenoble');
 await exit(p);await intact(p,h,2);
});
test('fermer le guidage • pas de feuille en cache pour la prochaine préparation',async({page:p})=>{
 const h=await planned(p);await view(p,6);await exit(p);await p.locator('#guidanceClose').click();
 await open(p,{settings:false});await expect(trigger(p)).toHaveAccessibleName('Charger la feuille de route');
 await view(p,6);await exit(p);await intact(p,h,3);
});
