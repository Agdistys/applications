import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const model=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const name of ['STATION HOURS MODEL','DEPARTURE CLOCK MODEL','TIMING MODEL']){
 vm.runInContext(source.split('// BEGIN '+name+'\n')[1].split('// END '+name)[0],model);
}
const at=Date.parse('2026-09-17T10:35:59Z'),value='2026-09-17T12:35';
test('un départ immédiat garde les secondes du calcul pour les limites',()=>{
 const clock=model.departureClock(value,at,at);
 assert.equal(clock.instant,at);
 assert.equal(model.timingEstimate(2,{departure:clock.instant,arriveBy:at+1000}).state,'late');
 assert.equal(model.departureClock(value,null,at).instant,at-59000);
 assert.equal(model.departureClock(value,at,at+59999).stale,false);
 assert.equal(model.departureClock(value,at,at+60000).stale,true);
});
test('les choix et les heures manquantes ne basculent pas vers maintenant',()=>{
 const future=model.departureClock('2026-09-17T13:00',at,at);
 assert.equal(future.automatic,false);
 assert.equal(future.instant,Date.parse('2026-09-17T11:00Z'));
 for(const v of ['','date','2026-03-29T02:25','2026-10-25T02:25']){
  const clock=model.departureClock(v,null,at);
  assert.equal(clock.instant,null);
  assert.equal(model.timingEstimate(30,{departure:clock.instant,arriveBy:at+3600000}).admissible,false);
 }
});
test('retour en arrière de l’horloge et changement de date en France',()=>{
 assert.equal(model.departureClock(value,at,at-90000).stale,true);
 assert.equal(model.departureClock(value,null,at-90000).stale,false);
 assert.equal(model.departureTimeText(at,at),'12:35');
 assert.equal(model.departureTimeText(Date.parse('2026-09-17T22:04Z'),at),'00:04 · 18/09');
 assert.equal(model.departureTimeText(Date.parse('2026-12-31T23:04Z'),at),'00:04 · 01/01/2027');
});
test('la pause de durée inconnue empêche de donner une arrivée complète',()=>{
 assert.equal(model.stopDuration(600,true,5).totalSeconds,900);
 assert.equal(model.stopDuration(600,true,null).totalSeconds,null);
 assert.equal(model.timingEstimate(null,{departure:at,arriveBy:at+100000}).admissible,false);
 const t={departure:value,arriveBy:'2026-09-17T13:00',onlyBefore:true};
 assert.equal(model.resumeTiming(t,at+90000).departure,null);
 assert.equal(t.departure,value);
});
