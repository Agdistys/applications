import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const k of ['GUIDANCE RANGE','DEPARTURE RANGE','MULTI STOP','MULTI DEPARTURE'])
 vm.runInContext(source.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],m);
const seed=(patch={})=>m.multiDepartureSeed({mode:'liters',amount:'12.75',capacity:'42.25',reserve:'12.5',cons:'6.25',...patch});
const review=(patch={})=>m.multiDepartureCheck({...seed().inputs,...patch});
const blank=x=>{assert.equal(x.inputs.initial,null);assert.equal(x.inputs.capacity,null)};
test('VEH-02 • les achats ne remplacent jamais le niveau',()=>{
 blank(seed({mode:'none',liters:40}));blank(seed({amount:'',liters:40}));
});
test('AUT-01 • kilomètres sans conversion implicite',()=>{
 const x=seed({mode:'km',amount:125});blank(x);assert.equal(x.inputs.reserve,12.5);assert.match(x.note,/kilomètres/);
});
test('AUT-01 • saisie vérifiée et précision de la réserve',()=>{
 const x=seed();assert.deepEqual({...x.inputs},{initial:12.75,capacity:42.25,cons:6.25,reserve:12.5});assert.equal(x.note,'');
});
test('AUT-01 • déclaration sans capacité, portée inconnue',()=>{
 const x=seed({capacity:''});assert.equal(x.inputs.initial,12.75);assert.equal(x.inputs.capacity,null);
 assert.equal(m.multiDepartureCheck(x.inputs).usable,null);
});
test('AUT-02 • aucun niveau de préparation en attente',()=>{
 const x=seed({pending:true});blank(x);assert.equal(x.field,'rangeReconfirm');
});
test('AUT-02 • pas de transfert partiel en cas de dépassement',()=>{
 const x=seed({amount:'42.25001'});blank(x);assert.equal(x.field,'rangeValue');
});
test('AUT-03 • les zéros restent explicites',()=>{
 const x=seed({amount:'0',reserve:'0'});assert.equal(x.inputs.initial,0);assert.equal(x.inputs.reserve,0);assert.equal(m.multiDepartureCheck(x.inputs).usable,0);
});
test('AUT-03 • aucune valeur implicite pour une réserve absente',()=>{
 for(const reserve of [null,'','   ',NaN,-1,501,Infinity,false]){
  const x=seed({reserve});blank(x);assert.equal(x.inputs.reserve,null);assert.equal(review({reserve}).id,'multiReserve');
 }
});
test('AUT-03 • consommation manquante ou erronée',()=>{
 for(const cons of [null,'',0,101,-1,true,Infinity,'   ']){
  const x=seed({cons});blank(x);assert.equal(x.inputs.cons,null);assert.equal(review({cons}).id,'multiCons');
 }
});
test('AUT-04 • limite du parcours à 1 000 litres',()=>{
 const x=seed({amount:1000,capacity:1000,cons:25});assert.equal(x.inputs.initial,1000);assert.equal(x.inputs.capacity,1000);
 blank(seed({capacity:1001}));blank(seed({amount:1200,capacity:1300,cons:50}));
});
test('AUT-04 • portée nette de réserve et plancher nul',()=>{
 assert.equal(review().usable,191.5);assert.equal(review({reserve:204}).usable,0);assert.equal(review({reserve:500}).usable,0);
});
test('AUT-04 • un champ facultatif en erreur ne redevient pas inconnu',()=>{
 for(const initial of ['  ',NaN,'a',false,-1,1001])assert.equal(review({initial}).id,'multiInitial');
 for(const capacity of ['  ',NaN,'a',false,0,1001])assert.equal(review({capacity}).id,'multiCapacity');
});
test('AUT-04 • correction du brouillon indépendante',()=>{
 const a=seed(),b=m.multiDepartureCheck({...a.inputs,initial:43});assert.equal(b.id,'multiInitial');
 assert.equal(a.inputs.initial,12.75);assert.equal(review({initial:42.25}).inputs.initial,42.25);
});
test('ARR-06 • deux achats cumulés et trois portions',()=>{
 const v=m.multiReview({nodes:[{kind:'start'},{kind:'station',liters:4,price:2},{kind:'station',liters:3,price:2},{kind:'end'}],
  inputs:seed().inputs,route:{distance:300000,legs:[100,100,100].map(k=>({distance:k*1000,duration:1}))}});
 assert.equal(v.legs[0].arrival,6.5);assert.equal(v.legs[1].arrival,4.25);assert.equal(v.legs[2].arrival,1);assert.equal(v.legs[2].status,'within');
});
test('ARR-06 • un achat excessif rompt le calcul des étapes suivantes',()=>{
 const v=m.multiReview({nodes:[{kind:'start'},{kind:'station',liters:40},{kind:'end'}],
  inputs:seed().inputs,route:{distance:2000,legs:[{distance:1000},{distance:1000}]}});
 assert.equal(v.legs[0].refill,'overflow');assert.equal(v.legs[1].status,'unknown');
});
test('ARR-06 • aucune promesse après la première quantité inconnue',()=>{
 const v=m.multiReview({nodes:[{kind:'start'},{kind:'station',liters:null},{kind:'end'}],
  inputs:seed().inputs,route:{distance:2000,legs:[{distance:1000},{distance:1000}]}});
 assert.equal(v.legs[0].refill,'unknown');assert.equal(v.legs[1].arrival,null);
});
