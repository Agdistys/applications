import {test,expect} from '@playwright/test';
import {fixture,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const button=p=>p.locator('#signalToggle'),entry=p=>p.locator('#settingsSignal'),panel=p=>p.locator('#signalDialog');
const message=p=>p.locator('#signalStatus'),count=p=>p.locator('#signalCount');
const clear=p=>p.evaluate(()=>gpsTest.cleared);
const tick=(p,n)=>p.clock.fastForward(n);
const shot=(p,i,name)=>p.screenshot().then(body=>i.attach('signal-'+name,{body,contentType:'image/png'}));
const emit=(p,{lat=45.12781,accuracy=8,age=0,id=0}={})=>p.evaluate(({lat,accuracy,age,id})=>{
 gpsTest.callbacks[id].ok({coords:{latitude:lat,longitude:5.27819,accuracy},timestamp:Date.now()-age});
},{lat,accuracy,age,id});
const error=(p,code,id=0)=>p.evaluate(({code,id})=>gpsTest.callbacks[id].fail({code,message:'Position 45.12781'}),{code,id});
const snapshot=(p,prepared)=>p.evaluate(prepared=>({
 route:prepared?navTest.route():null,storage:JSON.stringify({...localStorage}),session:JSON.stringify({...sessionStorage}),
 fields:['start','end'].map(key=>document.getElementById(key).value),gets:gpsTest.gets,spoken:gpsTest.spoken.length,awake:gpsTest.wakes.length
}),prepared);
async function setup(p,prepared=false){
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{prepare:prepared,freeze:false});
 await p.evaluate(()=>{gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>gpsTest.gets++});
 h.before=await snapshot(p,prepared);h.prepared=prepared;h.requests=[];h.initial=h.calls.length;
 p.on('request',r=>{
  if(r.url()!=='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css')h.requests.push(r.url());
 });
 await p.locator('#sourcesBtn').click();await entry(p).click();
 await expect(panel(p)).toBeVisible();await expect(p.locator('#signalTitle')).toBeFocused();
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 return h;
}
async function intact(p,h){
 expect(await snapshot(p,h.prepared)).toEqual(h.before);
 expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);expect(h.requests).toEqual([]);
 expect(await p.locator('body').textContent()).not.toMatch(/45[.,]12781|5[.,]27819/);
}
async function stable(p,id=0){
 await emit(p,{id});await tick(p,2000);await emit(p,{id,lat:45.12784});await tick(p,2000);await emit(p,{id});
}
test('aucune localisation à l’ouverture • trois positions puis arrêt automatique',async({page:p},info)=>{
 const h=await setup(p);expect(await watches(p)).toBe(0);
 await target44(button(p));await target44(p.locator('#signalClose'));await shot(p,info,'entree');
 await button(p).press('Enter');
 expect(await p.evaluate(()=>gpsTest.watches)).toEqual([{id:0,options:{enableHighAccuracy:true,maximumAge:0,timeout:30000}}]);
 await emit(p);await tick(p,2000);await emit(p);await expect(count(p)).toHaveText('2 / 3');
 await shot(p,info,'mesure');await tick(p,2000);await emit(p);
 await expect(count(p)).toHaveText('3 / 3');await expect(message(p)).toHaveText('Trois positions concordantes');
 await expect(p.locator('#signalAccuracy')).toHaveText('8 m');expect(await clear(p)).toEqual([0]);
 await error(p,1);await tick(p,33000);await expect(count(p)).toHaveText('3 / 3');
 await expect(p.locator('#signalClock')).toContainText('Fin du test à');
 await shot(p,info,'fin');await checkOverflow(p);await p.clock.resume();await checkAccessibility(p,info,'signal-termine');
 await intact(p,h);
});
test('relevé ancien, daté du futur, incomplet et imprécis • aucun feu vert',async({page:p},info)=>{
 const h=await setup(p);await button(p).click();await emit(p,{age:9000});
 await expect(message(p)).toContainText('ancienne');await expect(p.locator('#signalAge')).toHaveText('9 s');
 await emit(p,{age:-1});await expect(message(p)).toContainText('incohérente');
 await emit(p,{accuracy:null});await expect(message(p)).toContainText('incomplète');await expect(p.locator('#signalAccuracy')).toHaveText('—');
 await emit(p,{accuracy:20.1});await expect(message(p)).toContainText('insuffisante');
 await expect(p.locator('#signalAccuracy')).toHaveText('21 m');await expect(count(p)).toHaveText('0 / 3');
 await shot(p,info,'precision');await tick(p,30000);expect(await clear(p)).toEqual([0]);await intact(p,h);
});
test('perte et saut GPS • recommencer la série sans accumuler les points',async({page:p})=>{
 const h=await setup(p);await button(p).click();await emit(p);await tick(p,2000);await emit(p);
 await tick(p,5500);await expect(message(p)).toContainText('interrompue');await expect(count(p)).toHaveText('0 / 3');
 await emit(p);await tick(p,2000);await emit(p,{lat:45.129});
 await expect(message(p)).toContainText('varient');await expect(count(p)).toHaveText('1 / 3');
 await tick(p,2000);await stable(p);await expect(count(p)).toHaveText('3 / 3');
 expect(await clear(p)).toEqual([0]);await intact(p,h);
});
test('aucune réponse • butée à trente secondes et reprise volontaire',async({page:p})=>{
 const h=await setup(p);await button(p).click();await tick(p,29999);expect(await clear(p)).toEqual([]);
 await tick(p,1);expect(await clear(p)).toEqual([0]);await expect(message(p)).toContainText('non confirmée');
 await button(p).click();await emit(p);await error(p,1);await expect(count(p)).toHaveText('0 / 3');
 await stable(p,1);expect(await clear(p)).toEqual([0,1]);await intact(p,h);
});
test('permission refusée, délai et indisponibilité • retour sans divulgation',async({page:p},info)=>{
 const h=await setup(p);
 for(const [id,code,text] of [[0,1,'refusé'],[1,2,'introuvable'],[2,3,'non confirmée']]){
  await button(p).click();await error(p,code,id);await expect(message(p)).toContainText(text);
  if(id===0)await shot(p,info,'refus');
 }
 expect(await clear(p)).toEqual([0,1,2]);await intact(p,h);
 await p.keyboard.press('Escape');await expect(entry(p)).toBeFocused();await p.locator('#sourcesClose').click();
 await p.locator('#start').fill('Place publique');await expect(p.locator('#start')).toHaveValue('Place publique');
});
test('capteur absent, blocage à l’appel et erreur synchrone • libérer même le premier identifiant',async({page:p})=>{
 const h=await setup(p);
 await p.evaluate(()=>{gpsTest.geo=navigator.geolocation;Object.defineProperty(navigator,'geolocation',{configurable:true,value:null})});
 await button(p).click();await expect(message(p)).toContainText('indisponible');
 await p.evaluate(()=>{
  Object.defineProperty(navigator,'geolocation',{configurable:true,value:gpsTest.geo});
  gpsTest.geo.watchPosition=()=>{throw new DOMException('refus','SecurityError')};
 });
 await button(p).click();await expect(message(p)).toContainText('refusé');
 await p.evaluate(()=>{gpsTest.geo.watchPosition=(ok,fail)=>{fail({code:2});return 0}});
 await button(p).click();await expect(message(p)).toContainText('introuvable');
 expect(await clear(p)).toEqual([0]);await intact(p,h);
});
test('arrêt, fermeture, Échap et retour • aucun suivi caché',async({page:p})=>{
 const h=await setup(p);await button(p).click();await emit(p);await button(p).click();
 await expect(message(p)).toContainText('arrêté');await expect(count(p)).toHaveText('0 / 3');
 await button(p).click();await p.keyboard.press('Escape');await expect(entry(p)).toBeFocused();
 await entry(p).click();await button(p).click();await p.locator('#signalClose').click();
 await expect(entry(p)).toBeFocused();await error(p,1,1);await emit(p,{id:2});
 expect(await clear(p)).toEqual([0,1,2]);await expect(panel(p)).toBeHidden();await intact(p,h);
});
test('masquage et sortie de page • les anciennes réponses restent sans effet',async({page:p})=>{
 const h=await setup(p);await button(p).click();await emit(p);
 await p.evaluate(()=>{
  for(const value of [true,false]){
   Object.defineProperty(document,'hidden',{configurable:true,value});
   document.dispatchEvent(new Event('visibilitychange'));
  }
 });
 await emit(p);await expect(message(p)).toContainText('arrêté');expect(await watches(p)).toBe(1);
 await button(p).click();await p.evaluate(()=>dispatchEvent(new Event('pagehide')));await emit(p,{id:1});
 await expect(panel(p)).toBeHidden();expect(await clear(p)).toEqual([0,1]);await intact(p,h);
});
test('un trajet déjà prêt garde son point de départ • le guidage demande sa propre position',async({page:p})=>{
 const h=await setup(p,true);await button(p).click();await stable(p);await intact(p,h);
 await p.locator('#signalClose').click();await p.locator('#sourcesClose').click();await p.clock.resume();
 await p.locator('#guidanceOpen').click();expect(await watches(p)).toBe(1);
 await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(2);
 await error(p,1);await emit(p);await fix(p,start,{watch:1});
 await expect(p.locator('#guidanceInstruction')).toContainText('Tourner à gauche');
 await p.locator('#guidanceClose').click();expect(await clear(p)).toEqual([0,1]);expect(h.errors).toEqual([]);
});
test('paysage, texte doublé et clavier • toutes les commandes restent accessibles',async({page:p},info)=>{
 const h=await setup(p);await p.setViewportSize({width:844,height:390});await reachable(button(p));
 await shot(p,info,'paysage');await checkOverflow(p);
 await p.setViewportSize({width:360,height:800});await enlargeText(p);await readingOverflow(p);
 await reachable(button(p));await button(p).press('Enter');await emit(p);await reachable(button(p));
 await shot(p,info,'lecture');await readingOverflow(p);await p.keyboard.press('Escape');await expect(entry(p)).toBeFocused();
 await intact(p,h);
});
test('voix et phrase complètes à 200 % • le menu natif reste au clavier',async({page:p},info)=>{
 const h=await setup(p);await p.keyboard.press('Escape');await p.locator('#settingsVoice').click();
 await p.setViewportSize({width:360,height:800});await enlargeText(p);
 const voice=p.locator('#guidanceVoiceSelect'),sample=p.locator('#guidanceVoiceSample');
 await reachable(voice);await shot(p,info,'voix');
 await expect(voice.locator('+ span')).toHaveText('Voix locale recommandée');
 await voice.selectOption('fr-FR|Locale');await sample.selectOption('reserve');await reachable(sample);
 for(const el of [voice,sample]){
  await target44(el);expect(await el.evaluate(e=>{
   const value=e.nextElementSibling;
   return value.textContent===e.selectedOptions[0].textContent&&value.scrollWidth<=value.clientWidth+1&&value.scrollHeight<=value.clientHeight+1;
  })).toBe(true);
 }
 await shot(p,info,'phrase');await readingOverflow(p);await intact(p,h);
});
