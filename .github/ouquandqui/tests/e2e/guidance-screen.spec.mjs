import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,offroute,reply,road,start,end,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {target44,reachable,enlargeText,readingOverflow} from '../helpers/reading-layout.mjs';

const note=p=>p.locator('#guidanceScreenNote');
const alert=p=>p.locator('#guidanceScreenAlert');
const retry=p=>p.locator('#guidanceScreenRetry');
const toggle=p=>p.locator('#guidanceAwake');
const run=p=>p.locator('#guidanceStart');
const status=p=>p.locator('#guidanceStatus');
const stats=p=>p.locator('#guidanceTripStats');
const stamp=s=>Date.parse('2026-09-17T10:00:00Z')+s*1000;
const clock=(p,s)=>p.clock.setFixedTime(new Date(stamp(s)));
const capture=async(p,info,name)=>info.attach(name,{body:await p.screenshot(),contentType:'image/png'});
async function visibility(p,hidden){
 await p.evaluate(hidden=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
  document.dispatchEvent(new Event('visibilitychange'));
 },hidden);
}
async function device(p,mode='active',options={}){
 const h=await fixture(p,options);
 await p.evaluate(mode=>{
  const d=window.screenTest={mode,requests:[],locks:[],releases:[],deferred:[],speech:[]};
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{d.speech.push(u);speak(u)};
  Object.defineProperty(navigator,'wakeLock',{configurable:true,value:mode==='missing'?undefined:{
   request:async type=>{
    const id=d.requests.push(type)-1;
    const lock=new EventTarget();
    d.locks[id]=lock;lock.released=false;
    lock.interrupt=()=>{lock.released=true;lock.dispatchEvent(new Event('release'))};
    lock.release=async()=>{d.releases.push(id);lock.interrupt()};
    if(d.mode==='delayed')return new Promise((ok,no)=>d.deferred[id]={ok:()=>ok(lock),no:()=>no(Error('tardif'))});
    if(d.mode==='denied')throw new DOMException('Refus','NotAllowedError');
    if(d.mode==='error')throw Error('Échec');
    if(d.mode==='lost')lock.interrupt();
    return lock;
   }
  }});
 },mode);
 return h;
}
async function state(p){
 return p.evaluate(()=>({
  requests:screenTest.requests,releases:screenTest.releases,cleared:gpsTest.cleared,
  watches:gpsTest.watches.length,speech:gpsTest.spoken.length
 }));
}
async function stable(p,h){
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
 expect(h.errors).toEqual([]);
}
async function drive(p){
 await begin(p);await p.locator('#guidanceVoice').check();await fix(p,start);
 await expect(stats(p)).toBeVisible();
}
test('écran • interruption signalée, reprise explicite sans toucher au GPS ni répéter la voix',async({page},info)=>{
 const h=await device(page);
 await open(page);await expect(note(page)).toContainText('au départ');
 expect((await state(page)).requests).toEqual([]);
 await run(page).click();await page.locator('#guidanceVoice').check();await fix(page,start);
 await expect(note(page)).toContainText('Écran maintenu');await expect(alert(page)).toBeHidden();
 const before=await state(page),calls=h.calls.length;
 await page.evaluate(()=>screenTest.locks[0].interrupt());
 await expect(note(page)).toContainText('interrompu');await expect(alert(page)).toBeVisible();
 await target44(alert(page));await reachable(alert(page));await checkOverflow(page);
 await capture(page,info,'ecran-alerte');await checkAccessibility(page,info,'veille');
 await alert(page).click();await expect(retry(page)).toBeFocused();
 await reachable(retry(page));await target44(retry(page));
 expect(await toggle(page).evaluate(e=>e.closest('label').getBoundingClientRect().height)).toBeLessThan(80);await capture(page,info,'ecran-options');
 expect(await state(page)).toEqual(before);
 await retry(page).click();await expect(alert(page)).toBeHidden();
 await expect(note(page)).toContainText('Écran maintenu');await expect(toggle(page)).toBeFocused();
 await page.locator('#guidanceScreenBack').click();
 await expect(page.locator('#guidanceMore')).toBeHidden();await expect(page.locator('#guidanceMoreButton')).toBeFocused();
 await expect(stats(page)).toBeInViewport();
 await page.evaluate(()=>screenTest.locks[0].interrupt());
 expect(await state(page)).toEqual({...before,requests:['screen','screen']});
 expect(h.calls).toHaveLength(calls);
 await page.locator('#guidanceClose').click();
 expect(await state(page)).toMatchObject({cleared:[0],releases:[1]});await stable(page,h);
});
test('écran • demande refusée puis désactivation volontaire, une seule nouvelle demande au choix',async({page})=>{
 const h=await device(page,'denied');await drive(page);
 await expect(note(page)).toContainText('refusée');await alert(page).click();
 await toggle(page).uncheck();await expect(alert(page)).toBeHidden();
 await expect(note(page)).toContainText('désactivé');
 await page.locator('#guidancePause').click();await run(page).click();
 await fix(page,start,{seconds:2});await expect(stats(page)).toBeVisible();
 expect((await state(page)).requests).toEqual(['screen']);
 await page.evaluate(()=>screenTest.mode='active');await toggle(page).check();
 await expect(note(page)).toContainText('Écran maintenu');await toggle(page).uncheck();
 expect(await state(page)).toMatchObject({requests:['screen','screen'],releases:[1],watches:2,cleared:[0]});
 await stable(page,h);
});
test('écran • navigateur incompatible, aucun bouton de relance inutile, guidage utilisable',async({page})=>{
 const h=await device(page,'missing');await drive(page);
 await alert(page).click();await expect(note(page)).toContainText('indisponible');
 await expect(toggle(page)).toBeFocused();await expect(retry(page)).toBeHidden();
 await toggle(page).uncheck();await expect(alert(page)).toBeHidden();
 await expect(note(page)).toContainText('désactivé');
 await fix(page,[5.002,45],{seconds:8});await expect(page.locator('#guidanceDistance')).toContainText('240 m');
 expect((await state(page)).requests).toEqual([]);await stable(page,h);
});
test('écran • demande tardive après pause, nouvelle session protégée des anciennes réponses',async({page})=>{
 const h=await device(page,'delayed');await drive(page);await expect(note(page)).toContainText('en cours');
 await page.locator('#guidancePause').click();await expect(note(page)).toContainText('à la reprise');
 await run(page).click();await page.locator('#guidanceClose').click();
 await page.evaluate(()=>screenTest.mode='active');await open(page,{settings:false});await run(page).click();
 await expect(note(page)).toContainText('Écran maintenu');
 await page.evaluate(()=>{screenTest.deferred[1].no();screenTest.deferred[0].ok()});
 await expect(note(page)).toContainText('Écran maintenu');
 expect(await state(page)).toMatchObject({requests:['screen','screen','screen'],cleared:[0,1],watches:3,releases:[0]});
 await stable(page,h);
});
test('écran • position et son suspendus en arrière-plan, reprise unique et relevé neuf',async({page},info)=>{
 const h=await device(page);await drive(page);
 const before=await state(page);expect(before.speech).toBeGreaterThan(0);
 const cancel=await page.evaluate(()=>gpsTest.cancelled);
 await visibility(page,true);await visibility(page,true);
 await expect(status(page)).toContainText('arrière-plan');
 expect(await page.evaluate(()=>gpsTest.cancelled)).toBeGreaterThan(cancel);
 await fix(page,[5.003,45],{seconds:5,watch:0});
 await page.evaluate(()=>{screenTest.speech[0].onerror();document.querySelector('#guidanceStart').click()});
 await clock(page,8);await visibility(page,false);await visibility(page,false);
 await expect(status(page)).toContainText('GPS arrêté');await expect(stats(page)).toBeHidden();
 await expect(page.locator('#guidanceVoice')).toBeChecked();
 await expect(page.locator('#guidanceAudioAlert')).toBeHidden();
 expect(await state(page)).toEqual({...before,releases:[0],cleared:[0]});
 await capture(page,info,'ecran-retour');
 await page.evaluate(()=>{const b=document.querySelector('#guidanceStart');b.click();b.click()});
 await fix(page,start,{watch:0});await fix(page,start,{timestamp:stamp(7)});
 await expect(stats(page)).toBeHidden();await expect(status(page)).toContainText('Recherche');
 expect((await state(page)).speech).toBe(before.speech);
 await fix(page,start,{seconds:9});await expect(stats(page)).toBeVisible();expect(await watches(page)).toBe(2);
 await page.evaluate(()=>gpsTest.callbacks[0].fail({code:1}));await expect(stats(page)).toBeVisible();
 await page.evaluate(()=>gpsTest.callbacks[1].ok({coords:{longitude:5,latitude:45,accuracy:5}}));
 await expect(stats(page)).toBeHidden();await expect(status(page)).toContainText('Position GPS');
 await fix(page,start,{seconds:11});await expect(stats(page)).toBeVisible();
 await page.locator('#guidanceClose').click();
 expect(await state(page)).toMatchObject({requests:['screen','screen'],releases:[0,1],cleared:[0,1]});await stable(page,h);
});
test('écran • étape conservée et nouvelle position après interruption même sans réseau',async({page})=>{
 const h=await device(page);const at=[5.002,45.002];
 await page.evaluate(({via,at})=>navTest.station(via,at),{via:road([start,at,end]),at});
 await drive(page);const calls=h.calls.length;
 const target=page.locator('#guidanceTargetName');await expect(target).toContainText('Station publique');
 await page.context().setOffline(true);await expect(page.locator('#guidanceNetwork')).toContainText('Sans réseau');
 await visibility(page,true);await clock(page,4);await visibility(page,false);
 await expect(target).toContainText('Station publique');await run(page).click();
 await fix(page,start,{timestamp:stamp(3)});await expect(stats(page)).toBeHidden();
 await fix(page,start,{seconds:5});await expect(stats(page)).toBeVisible();await expect(target).toContainText('Station publique');
 expect(h.calls).toHaveLength(calls);await page.context().setOffline(false);await stable(page,h);
});
test('écran • perte d’autorisation GPS puis masquage, conserver le motif et attendre la reprise',async({page})=>{
 const h=await device(page);await drive(page);
 await page.evaluate(()=>gpsTest.callbacks[0].fail({code:1}));
 await visibility(page,true);await visibility(page,false);
 await expect(status(page)).toContainText('GPS refusé');await expect(alert(page)).toBeHidden();
 expect(await state(page)).toMatchObject({releases:[0],watches:1,cleared:[0]});
 await run(page).click();await fix(page,start,{seconds:5});await expect(stats(page)).toBeVisible();await stable(page,h);
});
test('écran • verrou déjà libéré, demande en attente puis fermeture de la page',async({page})=>{
 const h=await device(page,'lost');await drive(page);await alert(page).click();
 await expect(note(page)).toContainText('interrompu');await page.evaluate(()=>screenTest.mode='delayed');
 await page.evaluate(()=>{const b=document.querySelector('#guidanceScreenRetry');b.click();b.click()});
 await expect(note(page)).toContainText('en cours');await expect(retry(page)).toBeHidden();
 await page.evaluate(()=>{window.dispatchEvent(new Event('pagehide'));screenTest.deferred[1].ok()});
 await expect(page.locator('#guidanceDialog')).not.toBeVisible();
 expect(await state(page)).toMatchObject({requests:['screen','screen'],cleared:[0],watches:1,releases:[1]});await stable(page,h);
});
test('écran • interruption du premier chargement, aucune activation au retour',async({page})=>{
 const h=await device(page);await open(page,{settings:false});
 let done;const wait=new Promise(ok=>done=ok);
 h.control.reply=async r=>{await wait;return r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 const count=h.calls.length;await run(page).click();await expect.poll(()=>h.calls.length).toBe(count+1);
 await visibility(page,true);done();h.control.reply=null;await visibility(page,false);
 await expect(status(page)).toContainText('Préparation interrompue');await expect(run(page)).toContainText('Démarrer');
 expect(await state(page)).toMatchObject({requests:[],watches:0});
 await run(page).click();
 // After cancellation the route loads again before the first GPS subscription.
 await expect.poll(()=>watches(page)).toBe(1);
 await fix(page,start);await expect(stats(page)).toBeVisible();await stable(page,h);
});
test('écran • écart en cours de calcul, retour sans consigne ni redémarrage automatique',async({page})=>{
 const h=await device(page);await drive(page);const count=h.calls.length;
 let done;const wait=new Promise(ok=>done=ok);
 h.control.reply=async r=>{await wait;return r.fulfill({json:reply(r.request().url())}).catch(()=>{})};
 await offroute(page);await expect.poll(()=>h.calls.length).toBe(count+1);
 await visibility(page,true);await visibility(page,false);done();h.control.reply=null;
 await expect(status(page)).toContainText('GPS arrêté');await expect(stats(page)).toBeHidden();
 await run(page).click();await fix(page,start,{seconds:10});
 await expect(stats(page)).toBeVisible();expect(h.calls).toHaveLength(count+1);
 expect((await state(page)).requests).toEqual(['screen','screen']);await stable(page,h);
});
test('écran • message lisible en paysage et accès au réglage avec texte agrandi',async({page},info)=>{
 const h=await device(page,'error');await drive(page);
 await page.setViewportSize({width:844,height:390});await expect(note(page)).toContainText('non confirmé');
 await readingOverflow(page);await reachable(alert(page));
 await capture(page,info,'ecran-paysage');
 await page.setViewportSize({width:360,height:800});await enlargeText(page);
 await readingOverflow(page);await reachable(alert(page));
 expect(await page.locator('#guidanceTargetTitle').evaluate(e=>e.getBoundingClientRect().height)).toBeLessThan(90);
 await alert(page).click();
 await target44(retry(page));await readingOverflow(page);await reachable(retry(page));
 await capture(page,info,'ecran-lecture');await stable(page,h);
});
test('écran • étape déjà atteinte et arrivée finale, libération sans reprise au retour',async({page})=>{
 const h=await device(page),at=[5.002,45.002];
 await page.evaluate(({via,at})=>navTest.station(via,at),{via:road([start,at,end]),at});
 await drive(page);
 await fix(page,at,{speed:0,seconds:10});await fix(page,at,{speed:0,seconds:13});
 const next=page.locator('#guidanceContinue');
 await expect(next).toBeVisible();await visibility(page,true);await visibility(page,false);
 await expect(next).toBeVisible();await expect(run(page)).toBeHidden();
 expect(await state(page)).toMatchObject({requests:['screen'],releases:[0],watches:1,cleared:[0]});
 await clock(page,15);await next.click();await fix(page,at,{seconds:16});
 await expect(stats(page)).toBeVisible();
 await fix(page,end,{speed:0,seconds:28});await fix(page,end,{speed:0,seconds:31});
 await expect(page.locator('#guidanceInstruction')).toHaveText('Arrivée');
 await visibility(page,true);await visibility(page,false);
 await expect(page.locator('#guidanceInstruction')).toHaveText('Arrivée');
 await expect(note(page)).toContainText('terminé');await expect(run(page)).toBeHidden();
 await page.locator('#guidanceClose').click();
 expect(await state(page)).toMatchObject({requests:['screen','screen'],releases:[0,1],watches:2,cleared:[0,1]});
 await stable(page,h);
});
test.describe('Maintien en guidage',()=>{
 const meter=p=>p.locator('#guidanceScreenWait');
 const snap=(p,t,n)=>capture(p,t,'veille-'+n);
 const tick=(p,n)=>p.clock.fastForward(n);
 const settle=(p,id,ok=true)=>p.evaluate(({id,ok})=>screenTest.deferred[id][ok?'ok':'no'](),{id,ok});
 const setMode=(p,m)=>p.evaluate(m=>screenTest.mode=m,m);
 const read=p=>p.evaluate(()=>({watches:gpsTest.watches.length,cleared:gpsTest.cleared,spoken:gpsTest.spoken.length,
  cancelled:gpsTest.cancelled,route:navTest.route(),storage:JSON.stringify({...localStorage}),destination:document.querySelector('#guidanceTargetName').textContent}));
 async function launch(p,mode='delayed',{station=false}={}){
  await p.clock.install({time:new Date(stamp(-60))});
  const h=await device(p,mode,{freeze:false});
  if(station){
   const at=[5.002,45.002];
   await p.evaluate(({via,at})=>navTest.station(via,at),{via:road([start,at,end]),at});
  }
  await open(p,{settings:false});await p.clock.pauseAt(new Date(stamp(0)));
  await run(p).click();await expect.poll(()=>watches(p)).toBe(1);
  await p.locator('#guidanceVoice').check();await fix(p,start);
  await expect(stats(p)).toBeVisible();
  await p.evaluate(()=>screenTest.speech[0].onstart());
  h.initial=h.calls.length;h.trip=await read(p);
  return h;
 }
 async function same(p,h){
  expect(await read(p)).toEqual(h.trip);expect(h.calls).toHaveLength(h.initial);await stable(p,h);
 }
 test('délai de huit secondes et relance • même étape et même suivi',async({page:p},info)=>{
  const h=await launch(p,'delayed',{station:true});
  await tick(p,7999);await expect(note(p)).toContainText('en cours');await expect(alert(p)).toBeHidden();
  await tick(p,1);await expect(note(p)).toContainText('8 s');
  await snap(p,info,'alerte');await expect(alert(p)).toBeVisible({timeout:1200});
  await expect(p.locator('#guidanceTargetName')).toContainText('Station publique');
  await alert(p).click();await expect(retry(p)).toBeFocused();
  await target44(retry(p));await reachable(retry(p));await snap(p,info,'delai');
  await setMode(p,'active');await retry(p).click();await expect(note(p)).toContainText('Écran maintenu');
  await settle(p,0);await expect(note(p)).toContainText('Écran maintenu');
  await expect(alert(p)).toBeHidden();await expect(meter(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen','screen'],releases:[0]});
  await p.locator('#guidanceScreenBack').click();await same(p,h);
 });

 test('barre de demande puis attente expirée • vérifier au clavier à 200 %',async({page:p},info)=>{
  const h=await launch(p,'denied');await alert(p).click();await setMode(p,'delayed');
  await retry(p).press('Enter');await expect(meter(p)).toBeVisible();await expect(retry(p)).toBeHidden();
  await expect(toggle(p)).toBeFocused();
  await tick(p,4000);await expect(meter(p)).toHaveJSProperty('value',4000);
  await snap(p,info,'attente');await tick(p,4000);await expect(meter(p)).toBeHidden();
  await expect(note(p)).toContainText('8 s');await expect(retry(p)).toBeVisible();
  await enlargeText(p);await readingOverflow(p);await target44(retry(p));await reachable(retry(p));
  await snap(p,info,'agrandi');await same(p,h);
 });
 test('réponse au dernier instant • conserver le maintien au-delà de la butée',async({page:p})=>{
  const h=await launch(p);await tick(p,7999);await settle(p,0);await tick(p,1001);
  await expect(note(p)).toContainText('Écran maintenu');await expect(alert(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen'],releases:[]});await same(p,h);
 });
 test('retard du minuteur • une acceptation hors délai doit être libérée avant le prochain tic',async({page:p})=>{
  const h=await launch(p);
  await p.evaluate(async()=>{
   const value=performance.now()+8001;
   Object.defineProperty(performance,'now',{configurable:true,value:()=>value});
   screenTest.deferred[0].ok();await Promise.resolve();await Promise.resolve();await Promise.resolve();
  });
  await expect(note(p)).toContainText('8 s');await p.evaluate(()=>{delete performance.now});
  expect(await state(p)).toMatchObject({requests:['screen'],releases:[0]});await same(p,h);
 });
 test('retard de l’horloge civile • la durée écoulée borne aussi un refus tardif',async({page:p})=>{
  const h=await launch(p);
  await p.evaluate(()=>{screenTest.now=Date.now;Date.now=()=>screenTest.now()+9000;screenTest.deferred[0].no()});
  await expect(note(p)).toContainText('8 s');await p.evaluate(()=>{Date.now=screenTest.now});
  await expect(alert(p)).toBeVisible();await same(p,h);
 });
 test('une libération silencieuse rend la relance accessible, un ancien événement ne la défait pas',async({page:p},info)=>{
  const h=await launch(p,'active');await expect(note(p)).toContainText('Écran maintenu');
  await p.evaluate(()=>screenTest.locks[0].released=true);await tick(p,1000);
  await expect(note(p)).toContainText('interrompu');await expect(alert(p)).toBeVisible();await alert(p).click();
  await snap(p,info,'perte');await retry(p).click();await expect(note(p)).toContainText('Écran maintenu');
  await p.evaluate(()=>screenTest.locks[0].interrupt());await tick(p,1000);await expect(alert(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen','screen'],releases:[]});await same(p,h);
 });
 test('réponses incomplètes ou illisibles • signaler la veille et poursuivre le suivi',async({page:p})=>{
  const h=await launch(p,'denied');await alert(p).click();
  await p.evaluate(()=>{
   const api=navigator.wakeLock;screenTest.saved=api.request;
   api.request=async()=>({addEventListener(){},release(){screenTest.releases.push('incomplet')}});
  });
  await retry(p).click();await expect(note(p)).toContainText('non confirmé');
  await p.evaluate(()=>{navigator.wakeLock.request=screenTest.saved;screenTest.mode='active'});
  await retry(p).click();await expect(note(p)).toContainText('Écran maintenu');
  await p.evaluate(()=>{Object.defineProperty(screenTest.locks[1],'released',{configurable:true,get(){throw Error('interne')}})});
  await tick(p,1000);await expect(note(p)).toContainText('non confirmé');
  expect(await state(p)).toMatchObject({requests:['screen','screen'],releases:['incomplet',1]});
  await same(p,h);
 });
 test('deux essais en attente • isoler expiration, refus tardif et clic répété',async({page:p})=>{
  const h=await launch(p);await tick(p,8000);await alert(p).click();
  await p.evaluate(()=>{const b=document.querySelector('#guidanceScreenRetry');b.click();b.click()});
  await settle(p,0,false);await expect(note(p)).toContainText('en cours');await settle(p,1);
  await expect(note(p)).toContainText('Écran maintenu');await expect(alert(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen','screen'],releases:[]});await same(p,h);
 });
 test('désactivation durant l’attente • aucun signal après expiration ni réactivation implicite',async({page:p})=>{
  const h=await launch(p,'denied');await alert(p).click();await setMode(p,'delayed');await retry(p).click();
  await toggle(p).uncheck();await tick(p,8100);await settle(p,1);await expect(note(p)).toContainText('désactivé');
  await expect(meter(p)).toBeHidden();await expect(alert(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen','screen'],releases:[1]});await same(p,h);
 });
 test('passage en arrière-plan pendant la demande • retour en pause et réponse tardive isolée',async({page:p})=>{
  const h=await launch(p);await tick(p,2000);await visibility(p,true);await tick(p,20000);
  await visibility(p,false);await expect(alert(p)).toBeHidden();await expect(run(p)).toContainText('Reprendre');
  await expect(note(p)).toContainText('à la reprise');expect(await watches(p)).toBe(1);
  await setMode(p,'active');await run(p).click();await settle(p,0);await tick(p,1000);
  await expect(note(p)).toContainText('Écran maintenu');await expect(alert(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen','screen'],releases:[0],watches:2,cleared:[0]});
  await expect(stats(p)).toBeHidden();await fix(p,start);await expect(stats(p)).toBeVisible();await stable(p,h);
 });
 test('perte du GPS avant expiration • préserver le motif et exiger une reprise volontaire',async({page:p})=>{
  const h=await launch(p);await tick(p,3200);await p.evaluate(()=>gpsTest.callbacks[0].fail({code:1}));
  await tick(p,8500);await settle(p,0);await expect(status(p)).toContainText('GPS refusé');
  await expect(alert(p)).toBeHidden();await expect(meter(p)).toBeHidden();
  expect(await state(p)).toMatchObject({requests:['screen'],releases:[0],watches:1,cleared:[0]});await stable(p,h);
 });
 test('hors connexion • reprendre uniquement l’écran sans relancer le calcul ni la voix',async({page:p},info)=>{
  const h=await launch(p);await p.context().setOffline(true);await tick(p,8000);
  await expect(p.locator('#guidanceNetwork')).toContainText('Sans réseau');await alert(p).click();
  await setMode(p,'active');await retry(p).click();await expect(note(p)).toContainText('Écran maintenu');
  await p.locator('#guidanceScreenBack').click();await expect(alert(p)).toBeHidden();
  await same(p,h);await snap(p,info,'reprise');await p.context().setOffline(false);
 });
 test('accès au réglage en paysage • pas de requête sans action',async({page:p},info)=>{
  const h=await launch(p);await tick(p,8000);await p.setViewportSize({width:844,height:390});
  await reachable(alert(p));await alert(p).click();await readingOverflow(p);await reachable(retry(p));
  await snap(p,info,'paysage');await same(p,h);
  await p.clock.resume();await checkAccessibility(p,info,'veille-delai');
 });
});
