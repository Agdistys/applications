import {test,expect} from '@playwright/test';
import {fixture,begin} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,target44,reachable} from '../helpers/reading-layout.mjs';

const ui=(p,id)=>p.locator('#'+id),click=(p,id)=>ui(p,id).click();
const toggle=p=>click(p,'screenToggle');
const phase=(p,value)=>expect(ui(p,'screenStatus')).toHaveAttribute('data-phase',value);
const photo=(p,i,n)=>p.screenshot().then(body=>i.attach('ecran-'+n,{body,contentType:'image/png'}));
const events=p=>p.evaluate(()=>trial.log);
const mode=(p,name)=>p.evaluate(name=>trial.mode=name,name);
const visible=(p,value)=>p.evaluate(value=>{
 Object.defineProperty(document,'hidden',{configurable:true,value:!value});
 document.dispatchEvent(new Event('visibilitychange'));
},value);
const snapshot=p=>p.evaluate(()=>({
 route:window.navTest&&document.querySelector('#guidanceOpen').hidden===false?navTest.route():null,
 local:JSON.stringify({...localStorage}),session:JSON.stringify({...sessionStorage}),
 fields:['start','end'].map(k=>document.getElementById(k).value),
 gps:[gpsTest.gets,gpsTest.watches.length,gpsTest.cleared.length],speech:gpsTest.spoken.length
}));
async function setup(p,{prepare=false,device='ok',skip=false}={}){
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{prepare,freeze:false});
 await p.evaluate(device=>{
  gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>gpsTest.gets++;
  const d=window.trial={mode:device,log:[],locks:[],later:[]};
  const api={request(type){
   const id=d.locks.length,lock=new EventTarget(),mode=d.mode;
   d.log.push(type+id);d.locks.push(lock);lock.released=false;
   lock.interrupt=()=>{lock.released=true;lock.dispatchEvent(new Event('release'))};
   lock.release=async()=>{
    d.log.push('release'+id);
    if(mode==='release-error')throw Error('erreur interne');
    lock.interrupt();
   };
   if(mode==='denied')throw new DOMException('secret','NotAllowedError');
   if(mode==='error')return Promise.reject(Error('secret'));
   if(mode==='delayed')return new Promise((ok,no)=>d.later[id]={ok:()=>ok(lock),no:()=>no(Error('secret'))});
   if(mode==='released')lock.interrupt();
   if(mode==='invalid')return {};
   return Promise.resolve(lock);
  }};
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:device==='missing'?undefined:api});
 },device);
 h.initial=h.calls.length;h.state=await snapshot(p);h.requests=[];
 p.on('request',r=>{if(!r.url().endsWith('leaflet.css'))h.requests.push(r.url())});
 await click(p,'sourcesBtn');
 if(!skip){await click(p,'settingsScreen');await expect(ui(p,'screenTitle')).toBeFocused()}
 await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 return h;
}
async function intact(p,h){
 expect(await snapshot(p)).toEqual(h.state);
 expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);expect(h.requests).toEqual([]);
 await expect(ui(p,'screenDialog')).not.toContainText('secret');
}
test('à l’arrêt • ouverture locale, compte à rebours, minute écoulée et libération',async({page:p},info)=>{
 const h=await setup(p,{skip:true});
 await photo(p,info,'reglages');await target44(ui(p,'settingsScreen'));
 await ui(p,'settingsScreen').press('Enter');await phase(p,'ready');
 expect(await events(p)).toEqual([]);await photo(p,info,'pret');
 await ui(p,'screenToggle').press('Enter');await phase(p,'active');await expect(ui(p,'screenClock')).toHaveText('60 s');
 await p.clock.fastForward(14500);await expect(ui(p,'screenClock')).toHaveText('46 s');
 await photo(p,info,'actif');await expect(ui(p,'screenToggle')).toBeInViewport({ratio:0.98});
 await p.clock.fastForward(45499);await phase(p,'active');expect(await events(p)).toEqual(['screen0']);
 await p.clock.fastForward(1);await phase(p,'finished');await expect(ui(p,'screenRelease')).toHaveText('Écran libéré.');
 await expect(ui(p,'screenMeter')).toBeHidden();await checkOverflow(p);await p.clock.resume();
 await checkAccessibility(p,info,'ecran-fin');await intact(p,h);
 expect(await events(p)).toEqual(['screen0','release0']);
});
test('changer d’application • interrompre, retrouver et relancer explicitement, même avec trajet',async({page:p},info)=>{
 const h=await setup(p,{prepare:true});await toggle(p);await phase(p,'active');
 await visible(p,false);await phase(p,'hidden');await visible(p,true);await phase(p,'back');
 await photo(p,info,'retour');await p.clock.fastForward(61000);await phase(p,'back');
 expect(await events(p)).toEqual(['screen0','release0']);
 await toggle(p);await phase(p,'active');await toggle(p);await phase(p,'stopped');
 await p.keyboard.press('Escape');await expect(ui(p,'settingsScreen')).toBeFocused();
 expect(await events(p)).toEqual(['screen0','release0','screen1','release1']);await intact(p,h);
});
test('fonction absente • conserver les autres essais, sans déclenchement implicite',async({page:p},info)=>{
 const h=await setup(p,{device:'missing'});await phase(p,'missing');
 await expect(ui(p,'screenToggle')).toBeHidden();await photo(p,info,'absent');
 await click(p,'screenSignal');await expect(ui(p,'signalDialog')).toBeVisible();
 await click(p,'signalClose');await click(p,'settingsScreen');await click(p,'screenVoice');
 await expect(ui(p,'voiceSetupTitle')).toBeFocused();await click(p,'voiceSetupClose');
 expect(await events(p)).toEqual([]);await intact(p,h);
});
test('refus, résultat invalide, défaillance et interruption, puis nouvel essai',async({page:p},info)=>{
 const h=await setup(p);
 for(const [name,value] of [['denied','denied'],['error','failed'],['invalid','failed'],['released','lost'],['ok','active']]){
  await mode(p,name);await toggle(p);await phase(p,value);
  if(name==='denied')await photo(p,info,'refus');
 }
 await p.evaluate(()=>trial.locks[4].interrupt());await phase(p,'lost');
 await p.clock.fastForward(64000);await phase(p,'lost');
 expect(await events(p)).toEqual(['screen0','screen1','screen2','screen3','screen4']);await intact(p,h);
});
test('demande sans réponse • huit secondes puis libérer une réponse tardive sans effet sur la suivante',async({page:p})=>{
 const h=await setup(p,{device:'delayed'});await toggle(p);await phase(p,'waiting');
 await p.clock.fastForward(7999);await phase(p,'waiting');await p.clock.fastForward(1);await phase(p,'timeout');
 await mode(p,'ok');await toggle(p);await phase(p,'active');
 await p.evaluate(()=>trial.later[0].ok());await phase(p,'active');await expect(ui(p,'screenRelease')).toHaveText('');
 await toggle(p);expect(await events(p)).toEqual(['screen0','screen1','release0','release1']);await intact(p,h);
});
test('fermer pendant une demande • ignorer le refus tardif et libérer après le retour',async({page:p})=>{
 const h=await setup(p,{device:'delayed'});await toggle(p);await click(p,'screenClose');await click(p,'settingsScreen');
 await p.evaluate(()=>trial.later[0].no());await phase(p,'ready');
 await toggle(p);await visible(p,false);await visible(p,true);await phase(p,'back');
 await p.evaluate(()=>trial.later[1].ok());await phase(p,'back');
 expect(await events(p)).toEqual(['screen0','screen1','release1']);await intact(p,h);
});
test('fermeture du panneau, des réglages et de la page • arrêter chaque essai',async({page:p})=>{
 const h=await setup(p);await toggle(p);await click(p,'screenClose');await expect(ui(p,'settingsScreen')).toBeFocused();
 await click(p,'settingsScreen');await toggle(p);await p.evaluate(()=>document.querySelector('#sourcesDialog').close());
 await expect(ui(p,'screenDialog')).toBeHidden();
 await click(p,'sourcesBtn');await click(p,'settingsScreen');await toggle(p);
 await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await expect(ui(p,'screenDialog')).toBeHidden();
 expect(await events(p)).toEqual(['screen0','release0','screen1','release1','screen2','release2']);await intact(p,h);
});
test('arrêt sans confirmation de libération • aucun faux succès',async({page:p})=>{
 const h=await setup(p,{device:'release-error'});await toggle(p);await toggle(p);await phase(p,'stopped');
 await expect(ui(p,'screenRelease')).toHaveText('Libération non confirmée.');await intact(p,h);
});
test('voix et signal • arrêter le maintien avant de proposer chaque essai, préserver le trajet',async({page:p})=>{
 const h=await setup(p,{prepare:true});await toggle(p);await click(p,'screenVoice');
 await expect(ui(p,'voiceSetupDialog')).toBeVisible();await expect(ui(p,'guidanceDialog')).toBeHidden();
 await click(p,'voiceSetupClose');await click(p,'settingsScreen');await toggle(p);await click(p,'screenSignal');
 await expect(ui(p,'signalTitle')).toBeFocused();await click(p,'signalClose');
 expect(await events(p)).toEqual(['screen0','release0','screen1','release1']);await intact(p,h);
});
test('une demande tardive ne libère jamais le maintien du guidage actif',async({page:p})=>{
 const h=await setup(p,{prepare:true,device:'delayed'});
 await toggle(p);await p.keyboard.press('Escape');await click(p,'sourcesClose');await mode(p,'ok');
 await p.clock.resume();await begin(p);
 await expect(ui(p,'guidanceScreenNote')).toContainText('Écran maintenu');
 await p.evaluate(()=>trial.later[0].ok());expect(await events(p)).toEqual(['screen0','screen1','release0']);
 await expect(ui(p,'guidanceScreenNote')).toContainText('Écran maintenu');
 await click(p,'guidanceClose');expect(await events(p)).toEqual(['screen0','screen1','release0','release1']);
 expect(h.errors).toEqual([]);
});
test('paysage, texte doublé et clavier • joindre les commandes et revenir aux réglages',async({page:p},info)=>{
 const h=await setup(p);await p.clock.resume();
 await p.setViewportSize({width:844,height:390});await readingOverflow(p);await reachable(ui(p,'screenToggle'));
 await photo(p,info,'paysage');await p.setViewportSize({width:360,height:800});await enlargeText(p);
 await ui(p,'screenInfo').locator('summary').click();await readingOverflow(p);
 for(const id of ['screenClose','screenToggle','screenSignal','screenVoice']){
  await target44(ui(p,id));await reachable(ui(p,id));
 }
 await reachable(ui(p,'screenToggle'));await ui(p,'screenToggle').press('Enter');await phase(p,'active');
 await photo(p,info,'agrandi');await readingOverflow(p);
 await p.keyboard.press('Escape');await expect(ui(p,'settingsScreen')).toBeFocused();await intact(p,h);
});

test('accès interdit à la lecture, puis fonction disponible sans reprise automatique',async({page:p})=>{
 const h=await setup(p);await click(p,'screenClose');
 await p.evaluate(()=>{
  const api=navigator.wakeLock;
  trial.restore=()=>Object.defineProperty(navigator,'wakeLock',{configurable:true,value:api});
  Object.defineProperty(navigator,'wakeLock',{configurable:true,get(){throw new DOMException('secret','SecurityError')}});
 });
 await click(p,'settingsScreen');await phase(p,'denied');
 await p.evaluate(()=>{trial.restore()});await p.clock.fastForward(9000);
 expect(await events(p)).toEqual([]);await toggle(p);await phase(p,'active');
 await p.evaluate(()=>{trial.locks[0].released=true});
 await p.clock.fastForward(550);await phase(p,'lost');await intact(p,h);
});
test('accès à l’écran interdit • le guidage peut démarrer et récupérer le maintien séparément',async({page:p})=>{
 const h=await setup(p,{prepare:true});await click(p,'screenClose');await click(p,'sourcesClose');
 await p.evaluate(()=>{
  const api=navigator.wakeLock;
  trial.restore=()=>Object.defineProperty(navigator,'wakeLock',{configurable:true,value:api});
  Object.defineProperty(navigator,'wakeLock',{configurable:true,get(){throw new DOMException('secret','SecurityError')}});
 });
 await p.clock.resume();await begin(p);
 await expect(ui(p,'guidanceScreenNote')).toContainText('refusée');expect(await events(p)).toEqual([]);
 await click(p,'guidanceScreenAlert');await p.evaluate(()=>{trial.restore()});await click(p,'guidanceScreenRetry');
 await expect(ui(p,'guidanceScreenNote')).toContainText('Écran maintenu');expect(await events(p)).toEqual(['screen0']);
 expect(await p.evaluate(()=>gpsTest.watches.length)).toBe(1);expect(h.errors).toEqual([]);
 await click(p,'guidanceClose');expect(await events(p)).toEqual(['screen0','release0']);
});
