import {test,expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,reply,offroute,open,watches} from '../helpers/navigation.mjs';
import {checkOverflow,checkAccessibility} from '../helpers/inspection.mjs';
import {enlargeText} from '../helpers/reading-layout.mjs';

const hooks=`
 window.sessionTest={
   base:()=>trip.base,via:()=>selectedStop.via,station:()=>selectedStop.station,
   plan:()=>multiActive.plan,options:()=>trip.routing,
   copy:()=>{trip.base=structuredClone(trip.base)},
   active:()=>guidanceCurrent(guidance)
 };`;
const station=[5.003,45.002];
const shot=async(p,i,name)=>i.attach('session-'+name,{body:await p.screenshot(),contentType:'image/png'});
async function drive(p,{mode='direct',leaflet=false,ign=false}={}){
 const h=await fixture(p,{hooks,leaflet,ign});
 const via=road([start,station,end],ign?'ign':'osrm');
 if(mode==='multi')await p.evaluate(({via,points})=>navTest.multi(via,points),{via,points:[start,station,end]});
 if(mode==='station')await p.evaluate(({via,station})=>navTest.station(via,station),{via,station});
 await begin(p);await fix(p,start);
 await expect(p.locator('#guidanceTripStats')).toBeVisible();
 return {...h,initial:h.calls.length};
}
async function stopped(p,h,count=h.initial){
 await expect(p.locator('#guidanceReturn')).toBeVisible();
 await expect(p.locator('#guidanceStatus')).toContainText('trajet');
 await expect(p.locator('#guidanceStart')).toBeDisabled();
 for(const id of ['guidanceMap','guidanceFallback','guidanceTripStats','guidancePreview','guidanceTarget','guidanceContinue','guidanceFuelOpen'])
  await expect(p.locator('#'+id)).toBeHidden();
 await expect(p.locator('#guidanceDistance')).toBeEmpty();
 await expect(p.locator('#guidanceDialog .guidance-location')).toHaveCount(0);
 await fix(p,[5.002,45],{seconds:12,watch:0});
 await expect(p.locator('#guidanceReturn')).toBeVisible();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);
 expect(await watches(p)).toBe(1);expect(h.errors).toEqual([]);expect(h.calls).toHaveLength(count);
 expect(await p.evaluate(()=>JSON.stringify({...localStorage}))).toBe(h.before.storage);
 await checkOverflow(p);
}

test('la modification en place du tracé arrête la voix et le suivi, puis retour au trajet',async({page:p},info)=>{
 const h=await drive(p,{leaflet:true});
 await p.locator('#guidanceVoice').check();await fix(p,[5.0004,45],{seconds:2});
 const before=await p.evaluate(()=>[gpsTest.cancelled,gpsTest.spoken.length]);
 await p.evaluate(()=>{sessionTest.base().geometry.coordinates[1][0]+=.001});
 await fix(p,[5.001,45],{seconds:5});
 await stopped(p,h);
 expect(await p.evaluate(()=>gpsTest.cancelled)).toBeGreaterThan(before[0]);
 expect(await p.evaluate(()=>gpsTest.spoken.length)).toBe(before[1]);
 await expect(p.locator('#guidanceReturn')).toBeFocused();
 await checkAccessibility(p,info,'trajet-modifie');
 await shot(p,info,'retour');
 await p.keyboard.press('Enter');await expect(p.locator('#guidanceDialog')).toBeHidden();
 await expect(p.locator('#guidanceOpen')).toBeFocused();
 await p.locator('#goBtn').click();await expect(p.locator('#status')).toContainText('Trajet prêt');
 await open(p,{settings:false});await expect(p.locator('#guidanceStart')).toBeEnabled();
 await expect(p.locator('#guidanceReturn')).toBeHidden();expect(await watches(p)).toBe(1);
});

for(const [mode,field] of [['station','coordonnée de la station'],['station','détour'],['multi','étape suivante']]){
 test('modification détectée · '+field,async({page:p})=>{
  const h=await drive(p,{mode});
  await p.evaluate(field=>{
   if(field==='détour')sessionTest.via().legs[1].distance++;
   else if(field==='étape suivante')sessionTest.plan().nodes[1].point[0]+=.001;
   else sessionTest.station().lat+=.001;
  },field);
  await fix(p,[5.00025,45],{seconds:2});
  await stopped(p,h);
 });
}
test('IGN · nouvelle option pendant la pause, reprise refusée même si elle est rétablie',async({page:p},info)=>{
 const h=await drive(p,{ign:true});
 await p.locator('#guidancePause').click();
 await p.evaluate(()=>{
  const options=sessionTest.options().avoid;
  options.push('tollways');document.querySelector('#guidanceStart').click();options.pop();
 });
 await stopped(p,h);
 await enlargeText(p);await checkOverflow(p);
 const title=await p.locator('#guidanceTitle').boundingBox(),close=await p.locator('#guidanceClose').boundingBox();
 expect(title.x+title.width).toBeLessThanOrEqual(close.x);
 expect(close.y).toBeLessThan(title.y+title.height);
 await shot(p,info,'agrandi');
});
test('recalcul tardif après changement de destination, aucune consigne obsolète',async({page:p})=>{
 const h=await drive(p,{leaflet:true});
 let finish,done;
 const wait=new Promise(resolve=>finish=resolve);
 h.control.reply=r=>done=(async()=>{await wait;await r.fulfill({json:reply(r.request().url())}).catch(()=>{})})();
 await offroute(p);await expect.poll(()=>!!done).toBe(true);
 await p.evaluate(()=>{document.querySelector('#end').value='Autre arrivée'});
 try{await fix(p,[5.02,45.02],{seconds:9})}finally{finish();await done}
 await stopped(p,h,h.initial+1);await expect(p.locator('#guidanceSummary')).not.toContainText('recalculé');
});
test('changement avant la première position sans démarrage GPS',async({page:p})=>{
 const h=await fixture(p,{hooks});await open(p,{settings:false});
 await p.evaluate(()=>{sessionTest.base().duration++;document.querySelector('#guidanceStart').click()});
 await expect(p.locator('#guidanceReturn')).toBeVisible();
 await expect(p.locator('#guidancePreview')).toBeHidden();
 expect(await watches(p)).toBe(0);expect(h.errors).toEqual([]);
});
test('relecture et copie identique sans conversion du tracé en texte',async({page:p})=>{
 const h=await drive(p);
 const checks=await p.evaluate(()=>{
  sessionTest.copy();
  const base=sessionTest.base(),stringify=JSON.stringify;
  let serialized=0;
  JSON.stringify=function(value,...args){
   if(value===base||Array.isArray(value)&&value.includes(base))serialized++;
   return stringify.call(this,value,...args);
  };
  try{return {current:Array.from({length:10},()=>sessionTest.active()).every(Boolean),serialized}}
  finally{JSON.stringify=stringify}
 });
 expect(checks).toEqual({current:true,serialized:0});
 await fix(p,[5.0006,45],{seconds:4});
 await expect(p.locator('#guidanceTripStats')).toBeVisible();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([]);expect(h.calls).toHaveLength(h.initial);
 expect(h.errors).toEqual([]);
});
test('sans nouvelle position, une option modifiée met fin au guidage et une nouvelle session reste indépendante',async({page:p})=>{
 const h=await drive(p);
 await p.evaluate(()=>{document.querySelector('#end').value='Autre arrivée'});
 await stopped(p,h);
 await p.locator('#guidanceReturn').click();
 await p.evaluate(()=>{document.querySelector('#end').value='Valence'});
 await open(p,{settings:false});await p.locator('#guidanceStart').click();
 await expect.poll(()=>watches(p)).toBe(2);
 await fix(p,start,{seconds:15,watch:1});
 await expect(p.locator('#guidanceTripStats')).toBeVisible();
 await fix(p,[5.02,45.02],{seconds:16,watch:0});
 await expect(p.locator('#guidanceTripStats')).toBeVisible();
 await expect(p.locator('#guidanceTitle')).toHaveText('Guidage');
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0]);
 await p.locator('#guidanceClose').click();
 expect(await p.evaluate(()=>gpsTest.cleared)).toEqual([0,1]);expect(h.errors).toEqual([]);
});
