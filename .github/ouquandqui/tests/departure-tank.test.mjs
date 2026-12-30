import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const k of ['GUIDANCE RANGE','DEPARTURE RANGE','STATION REVIEW'])
 vm.runInContext(source.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],m);
const range=(patch={})=>m.departureRangeEstimate({mode:'liters',amount:'7',cons:'6.25',reserve:'30',capacity:'42.25',...patch});
const stop=(patch={})=>m.departureStopWarning({km:83,useful:112},range(patch),true);
test('AUT-01 • sans saisie et sans unité, aucun niveau déduit',()=>{
 assert.equal(range({mode:'none'}),null);
 for(const amount of [null,undefined,'',' ',false,'oops',-1,Infinity,2001])assert.equal(range({amount}).valid,false);
});
test('AUT-01 • zéro explicite',()=>{
 const r=range({amount:'0'});assert.equal(r.valid,true);assert.equal(r.total,0);assert.equal(r.useful,0);
});
test('AUT-02 • capacité exacte et dépassement au millième',()=>{
 assert.equal(range({amount:'42.25'}).total,676);
 assert.match(range({amount:'42.251'}).message,/42,25 L/);
});
test('AUT-02 • capacité facultative et saisie invalide',()=>{
 for(const capacity of [null,undefined,''])assert.equal(range({capacity}).capacity,null);
 for(const capacity of [' ',0,0.5,-1,true,2001,Infinity,NaN])assert.equal(range({capacity}).field,'rangeCapacity');
});
test('AUT-03 • réserve décimale, bornée et obligatoire',()=>{
 assert.equal(range({reserve:'11.5'}).useful,100.5);
 for(const reserve of [null,undefined,'',false,501,-1,NaN])assert.equal(range({reserve}).field,'reserveKm');
});
test('AUT-02 • une consommation manquante ou aberrante interdit le calcul depuis les litres',()=>{
 for(const cons of [null,undefined,'','0',101,NaN])assert.equal(range({cons}).field,'cons');
 assert.equal(range({cons:1,amount:51,capacity:60}).field,'rangeValue');
});
test('AUT-01 • kilomètres sans conversion et sans contrainte de réservoir',()=>{
 const r=range({mode:'km',amount:501,capacity:0,cons:''});assert.equal(r.total,501);assert.equal(r.capacity,null);
 assert.equal(range({mode:'km',amount:5001}).valid,false);
});
test('VEH-02 • la quantité à acheter ne change aucun résultat',()=>{
 assert.deepEqual(range({liters:500}),range({liters:20}));assert.equal(range({amount:'',liters:40}).valid,false);
});
test('AUT-05 • un niveau mémorisé attend une nouvelle confirmation',()=>{
 assert.equal(range({pending:true}).field,'rangeReconfirm');assert.equal(range({pending:true,amount:50}).field,'rangeValue');
});
test('STA-05 • accès strict, absent ou supérieur à la portée',()=>{
 const rules={priceView:'recent',limits:{},services:[],hoursFilter:'all',onlyRange:true,range:range()};
 for(const distanceFromStart of [null,NaN,83,82.001,-1])assert.equal(m.stationFilterDecision({distanceFromStart},rules,{eligible:true},'unknown').exclude,'range');
 assert.equal(m.stationFilterDecision({distanceFromStart:82},rules,{eligible:true},'unknown').exclude,undefined);
 assert.equal(m.stationFilterDecision({distanceFromStart:0,accessUnverified:true},rules,{eligible:true},'unknown').exclude,'range');
});
test('ARR-04 • la portée modifiée remet en cause l’arrêt sans le supprimer',()=>{
 assert.match(stop(),/hors de la nouvelle portée/);assert.equal(stop({reserve:29}),'');
});
test('ARR-04 • la réserve acceptée précédemment reste distincte d’un nouveau filtre strict',()=>{
 const terms={km:83,useful:82};assert.equal(m.departureStopWarning(terms,range(),false),'');
 assert.match(m.departureStopWarning(terms,range(),true),/Revoir/);
});
test('ARR-04 • accès inconnu et filtre strict',()=>{
 assert.match(m.departureStopWarning({km:null},range(),true),/inconnu/);
 assert.equal(m.departureStopWarning(null,range(),true),'');
});
test('AUT-02 • même capacité, même calcul en préparation et en guidage',()=>{
 for(const amount of [0,1.5,35,42.25]){
  const r=range({amount}),input=m.guidanceFillInput({mode:'liters',amount,cons:'6.25',reserve:30},42.25);
  assert.equal(r.total,input.km);assert.equal(r.useful,Math.max(0,input.km-input.reserve));
 }
});
