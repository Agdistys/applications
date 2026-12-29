import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const t=1_800_000_000_000;
const accepted=(age=0)=>m.guidanceReception(t-age,t,40250);
const after=(elapsed,lag=0,shift=0)=>m.guidanceSignalAge(accepted(lag),t+elapsed+shift,40250+elapsed);
for(const [age,stale,canRetry] of [[0,false,false],[15000,false,false],[15001,true,false],[29999,true,false],[30000,true,true],[65000,true,true]]){
 test('âge du dernier relevé '+age+' ms',()=>{
  const value=after(age);
  assert.equal(value.ms,age);assert.equal(value.stale,stale);assert.equal(value.canRetry,canRetry);
 });
}
test('ancienneté initiale déjà comprise dans la coupure',()=>{
 assert.equal(after(13001,2000).stale,true);
 assert.equal(after(28000,2000).canRetry,true);
});
test('horloge avancée pendant le sommeil de la page',()=>{
 assert.equal(after(1000,0,35000).ms,36000);
 assert.equal(after(1000,0,35000).stale,true);
});
test('horloge reculée • ne jamais prolonger la vie du signal',()=>{
 assert.equal(after(1900,0,-5000).stale,true);
 assert.equal(after(30000,0,-20000).canRetry,true);
 assert.equal(after(15001,0,-3000).stale,true);
});
test('légère avance du GPS tolérée, âge jamais négatif',()=>{
 assert.equal(after(0,-3000).stale,false);assert.equal(after(0,-3000).ms,0);
 assert.equal(after(15001,-3000).stale,true);
});
for(const [ms,expected] of [[999,'0 s'],[59999,'59 s'],[60000,'1 min 00 s'],[185500,'3 min 05 s'],[3599999,'59 min 59 s'],[3661000,'1 h 01 min']]){
 test('âge affiché • '+expected,()=>assert.equal(m.guidanceSignalTime(ms),expected));
}
