import {test,expect} from '@playwright/test';
import {fixture,open,reply,road,watches,fix,start,end} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const play=p=>p.locator('#guidanceRouteTest'),phrase=p=>p.locator('#guidanceRouteText');
const note=p=>p.locator('#guidanceVoiceNote'),voice=p=>p.locator('#guidanceVoice');
const heard=p=>p.evaluate(()=>gpsTest.spoken);
const shot=async(p,t,n)=>t.attach('ecoute-'+n,{body:await p.screenshot(),contentType:'image/png'});
const fire=(p,event,i=0)=>p.evaluate(([name,index])=>gpsTest.jobs[index]['on'+name](),[event,i]);
const sample='Exemple du trajet. Tournez à gauche, rue Gabriel Didier.';
async function prepare(p,{ign=false,modify=()=>{},clock=false}={}){
 if(clock)await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{ign,freeze:!clock,hooks:'navTest.change=()=>{trip.base.duration+=1};',routeReply:url=>{
  const data=reply(url),s=(ign?data.portions:data.routes[0].legs)[0].steps;
  (ign?s[1].attributes:s[1]).name=ign?'AV DU 8 MAI 1945':'R GABRIEL DIDIER';
  modify(data,s);return data;
 }});
 await p.evaluate(()=>{
  gpsTest.jobs=[];
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{gpsTest.jobs.push(u);speak(u)};
 });
 return h;
}
async function intact(p,h){
 expect(await watches(p)).toBe(0);
 expect(await p.evaluate(()=>gpsTest.wakes.length)).toBe(0);
 expect(h.calls).toHaveLength(1);
 expect(h.errors).toEqual([]);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • le trajet fournit sa phrase à la demande sans autre appel, position ou mémorisation',async({page:p},t)=>{
 const h=await prepare(p,{ign}),text=ign?'Exemple du trajet. Tournez à gauche, avenue du 8 mai 1945.':sample;
 expect(new URL(h.calls[0]).searchParams.get(ign?'getSteps':'steps')).toBe('true');
 expect(h.before.route).not.toMatch(/GABRIEL DIDIER|8 MAI 1945/);
 await open(p);await expect(phrase(p)).toHaveText(text);
 await expect(play(p)).toHaveAccessibleDescription(text);
 await expect(voice(p)).not.toBeChecked();expect(await heard(p)).toEqual([]);
 await p.locator('#guidanceVoiceRate').selectOption('0.9');
 await reachable(play(p));await target44(play(p));
 if(ign)await shot(p,t,'avant');
 await play(p).press('Enter');await fire(p,'start');
 expect(await p.evaluate(()=>gpsTest.jobs[0].rate)).toBe(.9);
 expect(await heard(p)).toEqual([{text,local:true}]);await expect(play(p)).toContainText('Arrêter');
 await fire(p,'end');await expect(play(p)).toContainText('Écouter');
 await expect(note(p)).toContainText('Son à confirmer');await expect(voice(p)).not.toBeChecked();
 await checkOverflow(p);await intact(p,h);
 if(!ign)await checkAccessibility(p,t,'exemple-trajet');
});
for(const what of ['accès distant','instructions absentes','total inexact','aucun virage','action inconnue'])test(what+' • seuls les essais fixes restent disponibles',async({page:p})=>{
 const h=await prepare(p,{modify:(data,s)=>{
  if(what==='accès distant')data.waypoints[0].location=[1,43];
  if(what==='instructions absentes')delete data.routes[0].legs[0].steps;
  if(what==='total inexact')s[1].duration+=30;
  if(what==='aucun virage')s[1].maneuver.modifier='straight';
  if(what==='action inconnue')s[1].maneuver.type='mystère';
 }});
 await open(p);await expect(play(p)).toBeHidden();await expect(phrase(p)).toHaveText('');
 await p.locator('#guidanceVoiceTest').click();expect((await heard(p))[0].text).toContain('deux cents mètres');
 await fire(p,'end');await intact(p,h);
});
test('la variante confirmée détermine la phrase, sans emprunt au premier trajet',async({page:p})=>{
 const h=await prepare(p,{modify:d=>{
  const other=road(),mid=[start[0],end[1]],s=other.legs[0].steps;
  other.geometry.coordinates[1]=s[0].geometry.coordinates[1]=s[1].geometry.coordinates[0]=s[1].maneuver.location=mid;
  [s[0].distance,s[1].distance]=[s[1].distance,s[0].distance];
  s[1].maneuver.modifier='right';s[1].name='AV DE VERDUN';d.routes.push(other);
 }});
 await p.locator('[data-route-choice="1"]').first().click();await p.locator('#routeChoiceConfirm').click();
 await open(p);await play(p).click();
 expect(await heard(p)).toEqual([{text:'Exemple du trajet. Tournez à droite, avenue de Verdun.',local:true}]);
 expect(h.calls).toHaveLength(1);expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
test('un arrêt en station ne reprend jamais l’exemple du trajet direct',async({page:p})=>{
 await prepare(p);
 const via=[5.003,45.002];await p.evaluate(([r,v])=>navTest.station(r,v),[road([start,via,end]),via]);
 await open(p);await expect(play(p)).toBeHidden();await expect(phrase(p)).toHaveText('');
 expect(await heard(p)).toEqual([]);
});
test('une voix distante seule ne suffit pas, la phrase reste lisible',async({page:p},t)=>{
 const h=await prepare(p);
 await p.evaluate(()=>{speechSynthesis.getVoices=()=>[{lang:'fr-FR',name:'Distante',localService:false}];gpsTest.voicesChanged()});
 await open(p);await expect(play(p)).toBeDisabled();await expect(phrase(p)).toHaveText(sample);
 await expect(note(p)).toContainText('indisponible');await play(p).scrollIntoViewIfNeeded();
 await shot(p,t,'indisponible');expect(await heard(p)).toEqual([]);await intact(p,h);
});
for(const action of ['arrêt volontaire','réglages repliés','débit modifié','masquage','fermeture','voix retirée'])test(action+' • une fin tardive ne relance rien',async({page:p})=>{
 const h=await prepare(p);await open(p);await play(p).click();await fire(p,'start');
 const n=await p.evaluate(()=>gpsTest.cancelled);
 if(action==='arrêt volontaire')await play(p).click();
 if(action==='réglages repliés')await p.locator('#guidanceSettings > summary').click();
 if(action==='débit modifié')await p.locator('#guidanceVoiceRate').selectOption('1.1');
 if(action==='masquage')await p.evaluate(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
 if(action==='fermeture')await p.locator('#guidanceClose').click();
 if(action==='voix retirée')await p.evaluate(()=>{speechSynthesis.getVoices=()=>[];gpsTest.voicesChanged()});
 await expect.poll(()=>p.evaluate(()=>gpsTest.cancelled)).toBeGreaterThan(n);
 await fire(p,'end');await fire(p,'error');
 await expect(note(p)).not.toContainText('Fin signalée');await expect(play(p)).not.toContainText('Arrêter');
 if(action==='fermeture')await expect(phrase(p)).toHaveText('');
 expect(await heard(p)).toHaveLength(1);await intact(p,h);
});
test('un changement de trajet invalide immédiatement un clic tardif',async({page:p})=>{
 await prepare(p);await open(p);
 await p.evaluate(()=>{navTest.change();document.querySelector('#guidanceRouteTest').click()});
 await expect(p.locator('#guidanceReturn')).toBeVisible();await expect(phrase(p)).toHaveText('');
 expect(await heard(p)).toEqual([]);expect(await watches(p)).toBe(0);
});
test('échec de synthèse • le choix Son reste indépendant, nouvel essai explicite',async({page:p})=>{
 const h=await prepare(p);await open(p);await voice(p).check();await play(p).click();await fire(p,'error');
 await expect(voice(p)).toBeChecked();await expect(note(p)).toContainText('non confirmé');
 await play(p).click();await fire(p,'end',0);await expect(play(p)).toContainText('Arrêter');await fire(p,'end',1);
 expect(await heard(p)).toHaveLength(2);await intact(p,h);
});
test('début non confirmé • arrêt sans lecture tardive',async({page:p})=>{
 const h=await prepare(p,{clock:true});await open(p);await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 await play(p).click();await p.clock.fastForward(15000);await fire(p,'start');
 await expect(note(p)).toContainText('non confirmé');await expect(play(p)).toContainText('Écouter');
 expect(await heard(p)).toHaveLength(1);await intact(p,h);
});
test('départ • fin de l’essai, instructions actualisées et voie originale à l’écran',async({page:p})=>{
 const h=await prepare(p);await open(p);await play(p).click();
 const n=await p.evaluate(()=>gpsTest.cancelled);
 await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(1);
 expect(await p.evaluate(()=>gpsTest.cancelled)).toBeGreaterThan(n);await fire(p,'error');
 expect(h.calls).toHaveLength(2);expect(new URL(h.calls[1]).searchParams.get('steps')).toBe('true');
 await fix(p,start);await expect(p.locator('#guidanceInstruction')).toContainText('R GABRIEL DIDIER');
 await p.locator('#guidanceMoreButton').click();await p.locator('#guidanceSettings > summary').click();
 await expect(play(p)).toBeHidden();await expect(phrase(p)).toHaveText('');expect(await heard(p)).toHaveLength(1);
 expect(h.errors).toEqual([]);
});
test('lecture à 200 % • texte et bouton atteignables au clavier',async({page:p},t)=>{
 const h=await prepare(p);await open(p);await enlargeText(p);await readingOverflow(p);
 await reachable(play(p));await target44(play(p));await play(p).press('Space');
 await expect(play(p)).toContainText('Arrêter');await readingOverflow(p);
 await shot(p,t,'lecture');await play(p).press('Enter');await intact(p,h);
});
