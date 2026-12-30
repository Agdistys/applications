import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN STATION REVIEW MODEL\n')[1].split('// END STATION REVIEW MODEL')[0],m);
const row=Object.freeze({distanceFromStart:5,extraKm:1,extraMin:4,services:Object.freeze(['Eau'])});
const rules=Object.freeze({priceView:'recent',limits:{km:Infinity,min:Infinity},onlyRange:false,range:null,services:Object.freeze(['Eau']),hoursFilter:'compatible'});
const recent={eligible:true,state:'recent'};
function decision(s={},r={},hours='compatible',price=recent){
 return JSON.parse(JSON.stringify(m.stationFilterDecision({...row,...s},{...rules,...r},price,hours)));
}
test('STA-10 • une station compatible ne passe jamais dans les deux listes',()=>{
 assert.deepEqual(decision(),{});assert.deepEqual(decision({},{hoursFilter:'all'},'unknown'),{});
 assert.deepEqual(decision({},{hoursFilter:'unknown'},'unknown'),{});
});
test('STA-10 • une fiche sans services et sans horaires regroupe les deux raisons',()=>{
 assert.deepEqual(decision({services:[]},{},'unknown'),{exclude:'unknown',review:{checkHours:true,missing:['Eau'],serviceReason:'unknown'}});
});
test('STA-04 • distinguer les prestations absentes de la liste non fournie',()=>{
 const d=decision({},{services:['Eau','Piste PL','Lavage']});
 assert.deepEqual(d,{exclude:'undeclared',review:{checkHours:false,missing:['Piste PL','Lavage'],serviceReason:'undeclared'}});
 assert.equal(decision({services:null}).exclude,'unknown');
});
test('STA-10 • hors horaires et sans services, une incompatibilité connue est déterminante',()=>{
 assert.deepEqual(decision({services:[]},{},'outside'),{exclude:'hoursOutside'});
 assert.deepEqual(decision({services:[]},{hoursFilter:'outside'},'unknown'),{exclude:'hoursUnknown'});
 assert.deepEqual(decision({services:[]},{hoursFilter:'unknown'}),{exclude:'hoursOther'});
});
test('STA-09 • conserver le groupe de fraîcheur sans réintégrer un prix ancien',()=>{
 for(const state of ['old','unknown']){
  const price={state,eligible:false};
  assert.deepEqual(decision({},{},'unknown',price),{exclude:'freshness'});
  assert.equal(decision({},{priceView:state},'unknown',price).review.checkHours,true);
  assert.deepEqual(decision({},{priceView:state},'unknown'),{exclude:'freshness'});
 }
});
test('STA-10 • détour obligatoire, valeur absente ou fausse et limites inclusives',()=>{
 const limits={km:1,min:4};
 assert.ok(decision({},{limits},'unknown').review);
 for(const field of ['extraKm','extraMin'])for(const x of [undefined,NaN,null,'0',-1,5,Infinity]){
  assert.deepEqual(decision({[field]:x},{limits},'unknown'),{exclude:'detour'});
 }
});
test('STA-05 • un accès non vérifié ne devient jamais une fiche à vérifier par les services',()=>{
 assert.deepEqual(decision({accessUnverified:true,services:[]}),{exclude:'unknown'});
 for(const x of [null,NaN,-1,'0'])assert.equal(decision({distanceFromStart:x},{},'unknown').review,undefined);
});
test('STA-11 • une variante ne franchit pas un détour maximal',()=>{
 assert.equal(decision({variant:true},{},'unknown').review.checkHours,true);
 assert.deepEqual(decision({variant:true},{limits:{km:999,min:Infinity}},'unknown'),{exclude:'detour'});
});
test('STA-10 • autonomie stricte, limite exacte et données incomplètes',()=>{
 const bound={onlyRange:true,range:{valid:true,useful:5}};
 assert.ok(decision({},bound,'unknown').review);
 for(const x of [5.001,null,NaN,Infinity,-1,'3'])assert.deepEqual(decision({distanceFromStart:x},bound,'unknown'),{exclude:'range'});
 for(const range of [null,{valid:false},{valid:true,useful:null}])assert.deepEqual(decision({},{onlyRange:true,range},'unknown'),{exclude:'range'});
});
test('STA-06 • les bilans utilisent le singulier et évitent les comptes vides',()=>{
 assert.match(m.stationFilterCount(0,0),/^Aucune station/);
 assert.equal(m.stationFilterCount(1,1),'La station comparée respecte les filtres.');
 assert.match(m.stationFilterCount(0,1),/est hors filtre/);
 assert.match(m.stationFilterCount(1,2),/1 station sur 2 respecte /);
 assert.match(m.stationFilterCount(2,3),/2 stations sur 3 respectent /);
});
