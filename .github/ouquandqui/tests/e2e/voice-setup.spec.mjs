import {test,expect} from '@playwright/test';
import {fixture,fix,start,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const editor=p=>p.locator('#voiceSetupDialog'),entry=p=>p.locator('#settingsVoice');
const play=p=>p.locator('#guidanceVoiceTest'),note=p=>p.locator('#guidanceVoiceNote');
const voice=p=>p.locator('#guidanceVoiceSelect'),rate=p=>p.locator('#guidanceVoiceRate');
const sample=p=>p.locator('#guidanceVoiceSample'),son=p=>p.locator('#guidanceVoice');
const shot=async(p,i,name)=>i.attach('reglage-'+name,{body:await p.screenshot(),contentType:'image/png'});
const count=p=>p.evaluate(()=>gpsTest.jobs.length);
const signal=(p,event,i=-1)=>p.evaluate(([name,index])=>gpsTest.jobs.at(index)['on'+name](),[event,i]);
async function visit(p,{clock=false,available=true}={}){
 if(clock)await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{prepare:false,freeze:false});
 h.requests=[];p.on('request',r=>{
  // The accessibility scan may reload the existing Leaflet stylesheet.
  if(r.url()!=='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css')h.requests.push(r.url());
 });
 await p.evaluate(available=>{
  gpsTest.jobs=[];gpsTest.locates=0;
  navigator.geolocation.getCurrentPosition=()=>gpsTest.locates++;
  gpsTest.local=[{name:'Paris',voiceURI:'fr1',localService:true,lang:'fr-FR'},
   {name:'Québec',voiceURI:'fr2',localService:true,lang:'fr-CA'}];
  gpsTest.other=[{name:'Réseau',lang:'fr-FR',localService:false},{name:'Local',lang:'it-IT',localService:true}];
  gpsTest.setVoices=n=>{
   speechSynthesis.getVoices=()=>[...gpsTest.local.slice(0,n),...gpsTest.other];
   gpsTest.voicesChanged();
  };
  gpsTest.setVoices(available?2:0);
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{gpsTest.jobs.push(u);speak(u)};
 },available);
 await p.locator('#sourcesBtn').click();await entry(p).click();
 await expect(editor(p)).toBeVisible();await expect(p.locator('#guidanceDialog')).toBeHidden();
 if(clock)await p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 return h;
}
async function quiet(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),locates:gpsTest.locates,
  watches:gpsTest.watches.length,wakes:gpsTest.wakes.length,remote:gpsTest.spoken.some(s=>!s.local)})))
  .toEqual({...h.before,locates:0,watches:0,wakes:0,remote:false});
 await expect(son(p)).not.toBeChecked();
 expect(h.calls).toEqual([]);expect(h.errors).toEqual([]);expect(h.requests).toEqual([]);
}
async function personalise(p){
 await voice(p).selectOption('fr2');await rate(p).selectOption('0.9');await sample(p).selectOption('pair');
}
test('Réglages • choisir sans adresse, GPS, stockage ou réseau',async({page:p},info)=>{
 const h=await visit(p);
 await expect(p.locator('#voiceSetupTitle')).toBeFocused();
 await expect(voice(p).locator('option')).toHaveCount(3);
 await expect(sample(p).locator('option')).toHaveCount(9);
 await expect(sample(p).locator('option[value="pickup"]')).toHaveText('Une prise en charge');
 await expect(sample(p).locator('option[value="dropoff"]')).toHaveText('Une dépose');
 for(const el of [voice(p),rate(p),sample(p),play(p),p.locator('#voiceSetupClose')])await target44(el);
 await personalise(p);expect(await count(p)).toBe(0);
 await shot(p,info,'choix');await checkOverflow(p);await checkAccessibility(p,info,'voix-reglages');
 await play(p).press('Enter');await expect(play(p)).toContainText('Arrêter');
 await signal(p,'start');await signal(p,'end');await expect(note(p)).toContainText('Son à confirmer');
 expect(await p.evaluate(()=>gpsTest.jobs.map(u=>[u.voice.name,u.lang,u.rate,u.text]))).toEqual([
  ['Québec','fr-CA',.9,'Dans 100 mètres, tournez à gauche, puis à droite 50 mètres plus loin.']]);
 await quiet(p,h);
});
for(const ign of [false,true])test((ign?'IGN':'OSRM')+' • conserver les choix et attendre Son au départ',async({page:p})=>{
 const h=await visit(p);await personalise(p);await play(p).click();
 await p.locator('#voiceSetupClose').click();await expect(entry(p)).toBeFocused();await quiet(p,h);
 await p.locator('#sourcesClose').click();
 if(ign)await p.locator('#avoidHighways').check();
 await p.locator('#goBtn').click();await expect(p.locator('#status')).toContainText('Trajet prêt');
 await p.locator('#sourcesBtn').click();await entry(p).click();
 await expect(p.locator('#guidanceDialog')).toBeVisible();await expect(editor(p)).toBeHidden();
 await expect(voice(p)).toHaveValue('fr2');await expect(rate(p)).toHaveValue('0.9');await expect(sample(p)).toHaveValue('pair');
 await signal(p,'error');await expect(son(p)).not.toBeChecked();expect(await watches(p)).toBe(0);
 await p.locator('#guidanceStart').click();await expect.poll(()=>watches(p)).toBe(1);
 await fix(p,start,{seconds:1});expect(await count(p)).toBe(1);
 await son(p).check();await fix(p,start,{seconds:3});
 expect(await count(p)).toBe(2);
 expect(await p.evaluate(()=>gpsTest.jobs[1].voice.name)).toBe('Québec');
 expect(await p.evaluate(()=>gpsTest.jobs[1].rate)).toBe(.9);
 expect(await p.evaluate(()=>gpsTest.jobs[1].text)).toMatch(/gauche/);expect(h.errors).toEqual([]);
});
test('hors ligne • arrêter volontairement et ignorer les signaux tardifs',async({page:p},info)=>{
 const h=await visit(p);await p.context().setOffline(true);
 await play(p).click();await signal(p,'start');await shot(p,info,'arret');
 const n=await p.evaluate(()=>gpsTest.cancelled);
 await play(p).click();await signal(p,'end');await signal(p,'error');
 await expect(note(p)).toContainText('interrompu');expect(await count(p)).toBe(1);
 expect(await p.evaluate(()=>gpsTest.cancelled)).toBe(n+1);await quiet(p,h);
});
test('absence et disparition de la voix locale • aucune substitution',async({page:p},info)=>{
 const h=await visit(p,{available:false});
 await expect(play(p)).toBeDisabled();await expect(voice(p)).toBeDisabled();
 await expect(note(p)).toContainText('Aucune voix française');await shot(p,info,'absente');
 await p.evaluate(()=>gpsTest.setVoices(2));await personalise(p);await play(p).click();
 await p.evaluate(()=>gpsTest.setVoices(1));await signal(p,'end');
 await expect(play(p)).toBeDisabled();await expect(voice(p)).toHaveValue('fr2');
 await expect(note(p)).toContainText('autre voix');
 await p.evaluate(()=>gpsTest.setVoices(2));await expect(play(p)).toBeEnabled();
 expect(await count(p)).toBe(1);await quiet(p,h);
});
test('délai de départ et fin bloquée • nouvel essai manuel',async({page:p},info)=>{
 const h=await visit(p,{clock:true});await play(p).click();
 await p.clock.fastForward(5000);await signal(p,'start');
 await expect(note(p)).toContainText('Début de lecture non confirmé');
 await play(p).click();await signal(p,'boundary');await p.clock.fastForward(12000);
 await expect(note(p)).toContainText('Fin de lecture non confirmée');await shot(p,info,'retard');
 await play(p).click();await p.clock.fastForward(300);await signal(p,'start');await signal(p,'end');
 await expect(note(p)).toContainText('300 ms');expect(await count(p)).toBe(3);await quiet(p,h);
});
test('changement de voix, de débit ou de phrase • annuler sans rejouer',async({page:p})=>{
 const h=await visit(p);
 for(const [field,value] of [[voice,'fr2'],[rate,'1.1'],[sample,'reserve']]){
  await play(p).click();await field(p).selectOption(value);await signal(p,'error');
  await expect(play(p)).toContainText('Tester');await expect(note(p)).not.toContainText('interrompue');
 }
 expect(await count(p)).toBe(3);await quiet(p,h);
});
test('Échap et réouverture • garder les choix sans ressusciter une ancienne demande',async({page:p})=>{
 const h=await visit(p);await personalise(p);await play(p).click();
 await p.keyboard.press('Escape');await expect(entry(p)).toBeFocused();await entry(p).press('Enter');
 await expect(voice(p)).toHaveValue('fr2');await expect(sample(p)).toHaveValue('pair');
 await play(p).click();await signal(p,'end',0);await signal(p,'error',0);await expect(play(p)).toContainText('Arrêter');
 await signal(p,'error');await expect(note(p)).toContainText('Voix interrompue');
 await expect(play(p)).toContainText('Tester');await quiet(p,h);
});
test('masquage et sortie de page • couper le son et rendre les commandes',async({page:p})=>{
 const h=await visit(p);await play(p).click();
 await p.evaluate(()=>{
  for(const value of [true,false]){
   Object.defineProperty(document,'hidden',{configurable:true,value});
   document.dispatchEvent(new Event('visibilitychange'));
  }
 });
 await signal(p,'end');await expect(note(p)).toContainText('interrompu');
 await play(p).click();await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
 await signal(p,'start');await expect(editor(p)).toBeHidden();
 await expect(p.locator('#guidanceSettings #voiceEditor')).toHaveCount(1);expect(await count(p)).toBe(2);
 await quiet(p,h);
});
test('paysage, texte agrandi, clavier • atteindre la lecture et le retour',async({page:p},info)=>{
 const h=await visit(p);await p.setViewportSize({width:844,height:390});
 await reachable(play(p));await checkOverflow(p);await shot(p,info,'paysage');
 await p.setViewportSize({width:360,height:800});await enlargeText(p);
 await readingOverflow(p);await reachable(play(p));await play(p).press('Enter');await shot(p,info,'lecture');
 await reachable(p.locator('#voiceSetupClose'));await p.keyboard.press('Escape');
 await expect(entry(p)).toBeFocused();await quiet(p,h);
});
