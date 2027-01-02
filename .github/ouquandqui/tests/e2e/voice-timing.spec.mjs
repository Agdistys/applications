import {test,expect} from '@playwright/test';
import {fixture,open,fix,start,watches} from '../helpers/navigation.mjs';
import {point} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText,readingOverflow,reachable,target44} from '../helpers/reading-layout.mjs';

const voice=p=>p.locator('#guidanceVoice'),sample=p=>p.locator('#guidanceVoiceTest');
const notice=p=>p.locator('#guidanceAudioAlert'),note=p=>p.locator('#guidanceVoiceNote');
const help=p=>p.locator('#guidanceAudioHelp'),instruction=p=>p.locator('#guidanceInstruction');
const advance=(p,ms)=>p.clock.fastForward(ms);
const count=p=>p.evaluate(()=>gpsTest.jobs.length);
const cancels=p=>p.evaluate(()=>gpsTest.cancelled);
const signal=(p,event,i=-1)=>p.evaluate(([name,index])=>gpsTest.jobs.at(index)['on'+name](),[event,i]);
const shot=async(p,i,name)=>i.attach('delai-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function startCase(p,{ign=false,drive=true}={}){
 await p.clock.install({time:new Date('2026-09-17T09:59:00Z')});
 const h=await fixture(p,{ign,freeze:false});
 const stopClock=()=>p.clock.pauseAt(new Date('2026-09-17T10:00:00Z'));
 await p.evaluate(()=>{
  gpsTest.jobs=[];
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{gpsTest.jobs.push(u);speak(u)};
 });
 if(drive){
  // Freeze before requesting GPS. Jumping a minute with no fix pauses navigation.
  await open(p,{settings:false});await stopClock();
  await p.locator('#guidanceStart').click();
  if(ign)await advance(p,1);
  await expect.poll(()=>watches(p)).toBe(1);
  await voice(p).check();await fix(p,start);
  await expect(instruction(p)).toContainText('Tourner à gauche');
 }else{
  await open(p);await stopClock();await sample(p).click();
 }
 expect(await count(p)).toBe(1);
 return {...h,initial:h.calls.length};
}
async function intact(p,h){
 expect(await p.evaluate(()=>gpsTest.spoken.every(s=>s.local))).toBe(true);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.calls).toHaveLength(h.initial);expect(h.errors).toEqual([]);
}
for(const ign of [false,true]){
 test((ign?'IGN':'OSRM')+' • début tardif, aucune répétition, priorité au rappel suivant',async({page},info)=>{
  const h=await startCase(page,{ign}),n=await cancels(page);
  await advance(page,1999);await expect(notice(page)).toBeHidden();
  await advance(page,1);await expect(notice(page)).toContainText('Début de lecture non confirmé');
  expect(await cancels(page)).toBe(n+1);await expect(voice(page)).toBeChecked();
  await expect(instruction(page)).toContainText('Tourner à gauche');
  await shot(page,info,'retard-'+ign);await checkOverflow(page);await target44(help(page));
  for(const event of ['start','error','end'])await signal(page,event);
  await expect(notice(page)).toBeVisible();
  await fix(page,start);expect(await count(page)).toBe(1);
  await advance(page,5000);await fix(page,point(290,0));
  expect(await count(page)).toBe(2);await signal(page,'start');
  await signal(page,'error',0);await signal(page,'end',0);
  await expect(notice(page)).toBeHidden();await expect(voice(page)).toBeChecked();
  await advance(page,2500);await signal(page,'end');await advance(page,13000);
  await expect(notice(page)).toBeHidden();expect(await watches(page)).toBe(1);
  await intact(page,h);
 });
}
test('aucun début deux fois • essai volontaire à l’arrêt et reprise sans démarrage automatique',async({page},info)=>{
 const h=await startCase(page);
 await advance(page,6000);await fix(page,point(283,0));await advance(page,2000);
 await expect(notice(page)).toContainText('guidage visuel');await expect(voice(page)).not.toBeChecked();
 await expect(page.locator('#guidancePause')).toBeVisible();
 await help(page).click();await expect(sample(page)).toBeFocused();
 await expect(instruction(page)).toHaveText('Guidage en pause');
 expect(await count(page)).toBe(2);
 await sample(page).click();await advance(page,820);await signal(page,'start');
 await expect(note(page)).toContainText('Début de lecture signalé');
 await advance(page,3000);await signal(page,'end');
 await expect(note(page)).toContainText('820 ms');await expect(note(page)).toContainText('confirmer à l’écoute');
 await expect(notice(page)).toBeHidden();await expect(voice(page)).not.toBeChecked();
 await shot(page,info,'essai');expect(await watches(page)).toBe(1);
 await page.locator('#guidanceStart').click();expect(await watches(page)).toBe(2);
 await fix(page,point(283,0));expect(await count(page)).toBe(3);await intact(page,h);
});
test('lecture bloquée • les mots et doubles débuts ne repoussent pas indéfiniment la limite',async({page},info)=>{
 const h=await startCase(page);await advance(page,300);await signal(page,'start');
 await advance(page,5000);await fix(page,start);await signal(page,'boundary');await signal(page,'start');
 await advance(page,6999);await expect(notice(page)).toBeHidden();
 await advance(page,1);await expect(notice(page)).toContainText('Fin de lecture non confirmée');
 await expect(voice(page)).not.toBeChecked();await expect(instruction(page)).toContainText('Tourner à gauche');
 await signal(page,'end');await expect(notice(page)).toBeVisible();
 await shot(page,info,'blocage');await page.clock.resume();await checkAccessibility(page,info,'voix-bloquee');
 expect(await watches(page)).toBe(1);await intact(page,h);
});
test('essai à l’arrêt • attente plus longue et absence de début distinguée d’un son entendu',async({page})=>{
 const h=await startCase(page,{drive:false});
 await advance(page,4000);await expect(notice(page)).toBeHidden();await signal(page,'boundary');
 await advance(page,3500);await signal(page,'end');await expect(note(page)).toContainText('4000 ms');
 await sample(page).click();await advance(page,5000);
 await expect(notice(page)).toContainText('Début de lecture non confirmé');
 await signal(page,'end');await expect(note(page)).toContainText('Vérifier la voix');
 await sample(page).click();await advance(page,600);await signal(page,'end');
 await expect(note(page)).toContainText('Début non mesuré');await expect(note(page)).toContainText('à l’écoute');
 await signal(page,'error');await expect(notice(page)).toBeHidden();
 expect(await watches(page)).toBe(0);await intact(page,h);
});
test('changement de distance • retirer la consigne encore en attente, préserver celle déjà commencée',async({page})=>{
 const h=await startCase(page),initial=await cancels(page);
 await advance(page,1500);await fix(page,point(60,0),{speed:40});
 expect(await cancels(page)).toBeGreaterThan(initial);
 await signal(page,'start');await signal(page,'error');await advance(page,4200);
 await expect(notice(page)).toBeHidden();expect(await count(page)).toBe(1);
 await fix(page,point(280,0));await signal(page,'start');const n=await cancels(page);
 await advance(page,1800);await fix(page,point(311,0));
 expect(await cancels(page)).toBe(n);await signal(page,'end');
 await expect(voice(page)).toBeChecked();await intact(page,h);
});
test('départ reçu avant le réveil de la minuterie • contrôler aussi le temps écoulé au rappel',async({page})=>{
 const h=await startCase(page,{drive:false});
 await page.evaluate(()=>{
  const now=performance.now.bind(performance);
  Object.defineProperty(performance,'now',{configurable:true,value:()=>now()+5100});
  gpsTest.jobs[0].onstart();
  delete performance.now;
 });
 await expect(notice(page)).toContainText('Début de lecture non confirmé');
 await signal(page,'end');await expect(notice(page)).toBeVisible();
 expect(await watches(page)).toBe(0);await intact(page,h);
});
test('pause, masquage, son coupé • ni avertissement fantôme ni ancienne phrase au retour',async({page})=>{
 const h=await startCase(page);await voice(page).uncheck();await advance(page,2300);
 await signal(page,'start');await signal(page,'error');await expect(notice(page)).toBeHidden();
 await voice(page).check();await fix(page,start);await signal(page,'start');
 await page.locator('#guidancePause').click();await advance(page,13000);
 await signal(page,'end');await expect(notice(page)).toBeHidden();
 await page.locator('#guidanceStart').click();await fix(page,start);
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:true});
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await advance(page,14000);await signal(page,'error');
 await page.evaluate(()=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:false});
  document.dispatchEvent(new Event('visibilitychange'));
 });
 await expect(notice(page)).toBeHidden();await expect(voice(page)).toBeChecked();
 await expect(instruction(page)).toHaveText('Guidage en pause');expect(await watches(page)).toBe(2);
 await intact(page,h);
});
test('perte GPS et nouvelle session • éliminer les signaux de l’ancien essai',async({page})=>{
 const h=await startCase(page);await page.evaluate(()=>gpsTest.callbacks[0].fail({code:2}));
 await advance(page,3000);await signal(page,'start');await expect(notice(page)).toBeHidden();
 await page.locator('#guidanceClose').click();await open(page);await sample(page).click();
 await signal(page,'error',0);await advance(page,500);await signal(page,'start');
 await signal(page,'end');await expect(note(page)).toContainText('500 ms');
 await expect(notice(page)).toBeHidden();expect(await watches(page)).toBe(1);await intact(page,h);
});
test('paysage, texte agrandi et clavier • joindre les réglages sans lancer un son',async({page},info)=>{
 const h=await startCase(page);await advance(page,2100);
 await page.setViewportSize({width:844,height:390});await reachable(help(page));
 await shot(page,info,'paysage');await checkOverflow(page);
 await page.setViewportSize({width:360,height:800});await enlargeText(page);
 await readingOverflow(page);await reachable(help(page));await shot(page,info,'lecture');
 await help(page).press('Enter');await expect(sample(page)).toBeFocused();await reachable(sample(page));
 await readingOverflow(page);expect(await count(page)).toBe(1);await intact(page,h);
});
