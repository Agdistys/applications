import {test,expect} from '@playwright/test';
import {fixture,begin,open,fix,start,end,road,reply,watches} from '../helpers/navigation.mjs';
import {point,trace} from '../helpers/close-roads.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';

const voice=p=>p.locator('#guidanceVoice');
const alert=p=>p.locator('#guidanceRangeAlert');
const phrases=p=>p.evaluate(()=>gpsTest.spoken.map(s=>s.text));
const notices=async p=>(await phrases(p)).filter(t=>t.startsWith('Carburant.'));
const finish=p=>p.evaluate(()=>gpsTest.lastSpeech.onend());
const cancelled=p=>p.evaluate(()=>gpsTest.cancelled);
const clock=(p,t)=>p.clock.setFixedTime(new Date(Date.parse('2026-09-17T10:00:00Z')+t*1000));
const shot=async(p,i,name)=>i.attach('annonce-'+name,{body:await p.screenshot(),contentType:'image/png'});
const caution='Carburant. Risque d’entamer la réserve avant la destination.';
const shortage='Carburant. Autonomie estimée insuffisante pour atteindre la station.';
async function declare(p,amount){
 if(await p.locator('#guidanceMore').isHidden())await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceRangeOpen').click();
 await p.locator('#guidanceRangeMode').selectOption('km');
 await p.locator('#guidanceRangeAmount').fill(amount);
 await p.locator('#guidanceRangeReserve').fill(amount.startsWith('0.')?'0':'30');
 await p.locator('#guidanceRangeSave').click();
 await expect(p.locator('#guidanceRangeDialog')).toBeHidden();
 if(await p.locator('#guidanceMore').isVisible())await p.locator('#guidanceMoreButton').click();
}
async function prepare(p,{ign=false,via=false,amount=via?'0.2':'30.5',enabled=true,offset=false,long=false}={}){
 const station=point(380,140),path=road([start,station,end],ign?'ign':'osrm');
 const h=await fixture(p,{ign,routeReply:url=>{
  const data=reply(url);
  if(long)return {...data,routes:[trace([[0,0],[1100,0],[1100,500]])]};
  if(!via||(ign?data.portions:data.routes[0].legs).length<2)return data;
  return ign?{...data,...path,portions:path.legs}:{...data,routes:[path]};
 }});
 if(via)await p.evaluate(({path,address})=>navTest.station(path,address),{path,address:offset?point(305,140):station});
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{
   gpsTest.gets++;
   ok({coords:{longitude,latitude,speed:0,accuracy:4},timestamp:Date.now()});
  };
  const speak=speechSynthesis.speak;
  speechSynthesis.speak=u=>{gpsTest.lastSpeech=u;speak(u)};
 },start);
 await begin(p);await fix(p,start);
 await declare(p,amount);
 if(enabled)await voice(p).check();
 await fix(p,start,{seconds:1,speed:0});
 return {...h,initial:h.calls.length};
}
async function stable(p,h,gets=1){
 expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(await p.evaluate(()=>gpsTest.spoken.every(s=>s.local))).toBe(true);
 expect(await p.evaluate(()=>gpsTest.gets)).toBe(gets);
 expect(await p.evaluate(()=>({storage:JSON.stringify({...localStorage}),route:navTest.route()}))).toEqual(h.before);
}
for(const ign of [false,true]){
 test((ign?'IGN':'OSRM')+' • le virage passe avant la réserve, une seule annonce puis un rappel prioritaire',async({page},info)=>{
  const h=await prepare(page,{ign});
  await expect(alert(page)).toContainText('Risque d’entamer');
  expect(await phrases(page)).toHaveLength(1);
  expect((await phrases(page))[0]).toContain('tournez à gauche');
  const before=await cancelled(page);
  await fix(page,start,{seconds:7,speed:0});
  expect(await notices(page)).toHaveLength(0);
  await finish(page);await fix(page,start,{seconds:8});
  expect(await notices(page)).toHaveLength(0);
  await clock(page,10);expect(await notices(page)).toHaveLength(0);
  await fix(page,start,{seconds:11});
  expect(await notices(page)).toEqual([caution]);expect(await cancelled(page)).toBe(before);
  await shot(page,info,'reserve-'+ign);
  await page.evaluate(()=>gpsTest.prior=gpsTest.lastSpeech);
  for(const [x,seconds] of [[100,16],[200,21],[280,25]])await fix(page,point(x,0),{seconds,speed:20});
  const all=await phrases(page);
  expect(all.at(-1)).toContain('tournez à gauche');expect(await cancelled(page)).toBeGreaterThan(before);
  await page.evaluate(()=>gpsTest.prior.onerror());await expect(voice(page)).toBeChecked();
  expect(await notices(page)).toEqual([caution]);await stable(page,h);
 });
 test((ign?'IGN':'OSRM')+' • manque avant la station, annonces locales hors ligne et silence après coupure du son',async({page},info)=>{
  const h=await prepare(page,{via:true,ign});
  await finish(page);await page.context().setOffline(true);
  await fix(page,start,{seconds:4,speed:0});expect(await notices(page)).toHaveLength(0);
  await fix(page,start,{seconds:7,speed:0});expect(await notices(page)).toEqual([shortage]);
  await expect(alert(page)).toContainText('insuffisante avant la station');
  await shot(page,info,'station-'+ign);
  const old=await cancelled(page);
  await voice(page).uncheck();expect(await cancelled(page)).toBeGreaterThan(old);
  await fix(page,start,{seconds:9});await voice(page).check();await fix(page,start,{seconds:10});
  await finish(page);await fix(page,start,{seconds:17});expect(await notices(page)).toEqual([shortage]);
  await page.context().setOffline(false);await stable(page,h);
 });
}
test('son coupé ou marge suffisante • aucun avertissement vocal',async({page})=>{
 const h=await prepare(page,{enabled:false});
 await fix(page,start,{seconds:8});expect(await phrases(page)).toEqual([]);
 await declare(page,'120');await voice(page).check();
 await fix(page,start,{seconds:10});await finish(page);await fix(page,start,{seconds:17});
 await expect(alert(page)).toBeHidden();expect(await notices(page)).toEqual([]);await stable(page,h,2);
});
test('accès à la pompe incomplet • garder le repère visuel sans prédire un manque',async({page})=>{
 const h=await prepare(page,{via:true,offset:true});
 await finish(page);await fix(page,start,{seconds:8});
 await expect(alert(page)).toContainText('à vérifier');expect(await notices(page)).toEqual([]);await stable(page,h);
});
test('nouvelle déclaration • une aggravation reste audible, jamais le même niveau en boucle',async({page})=>{
 const h=await prepare(page);
 await finish(page);await fix(page,start,{seconds:8});await finish(page);
 for(const seconds of [13,20,27])await fix(page,start,{seconds,speed:0});
 expect(await notices(page)).toEqual([caution]);
 await declare(page,'0.5');await fix(page,start,{seconds:28});await finish(page);
 await fix(page,start,{seconds:35});await finish(page);await fix(page,start,{seconds:43});
 expect(await notices(page)).toEqual([caution,'Carburant. Autonomie estimée insuffisante pour atteindre la destination.']);
 await stable(page,h,2);
});
test('perte de signal, pause et reprise • une annonce en cours est coupée, aucune reprise de la prévision',async({page})=>{
 const h=await prepare(page);await finish(page);await fix(page,start,{seconds:8});
 expect(await notices(page)).toEqual([caution]);const n=await cancelled(page);
 await page.evaluate(()=>gpsTest.callbacks.at(-1).fail({code:2}));
 expect(await cancelled(page)).toBeGreaterThan(n);
 await expect(alert(page)).toHaveText('Autonomie à réactualiser.');
 await fix(page,start,{seconds:10});await page.locator('#guidancePause').click();
 await page.locator('#guidanceStart').click();await expect.poll(()=>watches(page)).toBe(3);
 await fix(page,start,{seconds:12});await fix(page,start,{seconds:14});await finish(page);
 await fix(page,start,{seconds:22});expect(await notices(page)).toEqual([caution]);
 await stable(page,h);
});
test('la file vocale et les positions trop anciennes ne déclenchent pas de message différé',async({page})=>{
 const h=await prepare(page);await finish(page);
 for(const [i,flag] of ['pending','speaking','paused'].entries()){
  await page.evaluate(k=>{speechSynthesis[k]=true},flag);await fix(page,start,{seconds:7+i});
  await page.evaluate(k=>{speechSynthesis[k]=false},flag);
 }
 expect(await notices(page)).toEqual([]);
 await clock(page,14);await fix(page,start,{timestamp:Date.parse('2026-09-17T10:00:11Z')});
 expect(await notices(page)).toEqual([]);
 await clock(page,28);await expect(alert(page)).toHaveText('Autonomie à réactualiser.');
 await fix(page,start,{seconds:30});expect(await notices(page)).toEqual([]);await stable(page,h);
});
test('échec de la voix locale • l’alerte visuelle reste disponible',async({page})=>{
 const h=await prepare(page);await finish(page);await fix(page,start,{seconds:8});
 await page.evaluate(()=>gpsTest.lastSpeech.onerror());
 await expect(voice(page)).not.toBeChecked();await expect(alert(page)).toContainText('Risque');
 await expect(page.locator('#guidanceAudioAlert')).toContainText('interrompue');
 await fix(page,start,{seconds:15});expect(await notices(page)).toEqual([caution]);await stable(page,h);
});
test('essayer les deux alertes sans trajet actif, sans mesure GPS et sans changer le son',async({page},info)=>{
 const h=await fixture(page);await open(page);
 const count=h.calls.length;
 for(const [key,text] of [['reserve',caution],['shortage',shortage]]){
  await page.locator('#guidanceVoiceSample').selectOption(key);
  await page.locator('#guidanceVoiceTest').click();
  expect((await phrases(page)).at(-1)).toBe(text);
 }
 await shot(page,info,'essai');await expect(voice(page)).not.toBeChecked();
 expect(await watches(page)).toBe(0);expect(h.calls).toHaveLength(count);expect(h.errors).toEqual([]);
 await checkOverflow(page);await checkAccessibility(page,info,'essai-autonomie');
});
test('longue ligne droite • alerte avant la première consigne, arrêt immédiat au masquage',async({page})=>{
 const h=await prepare(page,{long:true});
 expect(await phrases(page)).toEqual([caution]);const n=await cancelled(page);
 const visible=active=>page.evaluate(active=>{
  Object.defineProperty(document,'hidden',{configurable:true,value:!active});
  document.dispatchEvent(new Event('visibilitychange'));
 },active);
 await visible(false);expect(await cancelled(page)).toBeGreaterThan(n);
 await finish(page);await fix(page,start,{seconds:5,speed:0});await visible(true);
 await expect(page.locator('#guidanceInstruction')).toHaveText('Guidage en pause');
 await expect(alert(page)).toHaveText('Autonomie à réactualiser.');
 expect(await watches(page)).toBe(2);expect(await phrases(page)).toEqual([caution]);
 await stable(page,h);
});
