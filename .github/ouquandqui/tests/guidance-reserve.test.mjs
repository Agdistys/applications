import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const k of ['GUIDANCE RANGE','GUIDANCE FUEL','DEPARTURE RANGE','GUIDANCE RESERVE'])
 vm.runInContext(source.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],m);
const raw={mode:'liters',cons:'6.25',amount:'12.75',capacity:'42.25',reserve:'12.5',pending:false};
const snapshot=(patch={},strict=false)=>m.guidanceDepartureSettings({...raw,...patch},strict);
test('VEH-02 • réglages seuls, aucun niveau ou achat implicite',()=>{
 const s=snapshot({liters:40,fuel:'E10'},true);
 assert.deepEqual({...s},{source:'departure',cons:6.25,reserve:12.5,onlyRange:true});
});
test('AUT-01 • kilomètres et litres donnent les mêmes réglages',()=>{
 assert.deepEqual(snapshot({mode:'km',amount:110}),snapshot());
});
test('AUT-01 • réserve nulle et filtre strict',()=>{
 const s=snapshot({amount:'0',reserve:'0'},true);
 assert.equal(s.reserve,0);assert.equal(s.onlyRange,true);
});
test('AUT-01 • sans estimation, ignorer une ancienne réserve masquée',()=>{
 assert.deepEqual({...snapshot({mode:'none'},true)},{source:'default',cons:6.25,reserve:30,onlyRange:false});
});
test('AUT-02 • préparation à reconfirmer, aucune reprise de chiffres',()=>{
 assert.deepEqual({...snapshot({pending:true},true)},{source:'review',cons:'',reserve:'',onlyRange:true});
});
test('AUT-02 • déclaration erronée, aucune réserve déduite',()=>{
 for(const patch of [{amount:'43'},{amount:''},{capacity:'x'},{reserve:''},{reserve:-1},{reserve:501},{mode:'other'}]){
  const s=snapshot(patch,true);
  assert.equal(s.source,'review');assert.equal(s.reserve,'');assert.equal(s.onlyRange,true);
 }
});
test('AUT-02 • consommation absente ou invalide',()=>{
 for(const cons of [true,'',null,' ',NaN,Infinity,-2,101]){
  const s=snapshot({mode:'km',cons});assert.equal(s.cons,'');assert.equal(s.source,'review');
 }
});
test('AUT-03 • déclaration de session prioritaire même après une pause',()=>{
 const session={status:'stale',cons:7.236,reserve:0};
 assert.deepEqual({...m.guidanceFillDefaults(session,snapshot(),8)},{cons:7.236,reserve:0});
 assert.equal(m.guidanceFuelDefaults(snapshot(),null,session,null,0,null).reserve,0);
});
test('AUT-03 • un parcours à plusieurs arrêts garde ses valeurs',()=>{
 const plan={inputs:{cons:8.5,reserve:22.75},fuel:'Gazole'};
 const d=m.guidanceFuelDefaults(snapshot(),plan,null,null,0,null);
 assert.equal(d.reserve,22.75);assert.equal(d.cons,8.5);assert.equal(d.fuel,'Gazole');assert.equal(d.range,null);
});
test('ARR-04 • les critères propres au remplacement priment',()=>{
 const options={cons:9,reserve:17.125,onlyRange:false};
 const d=m.guidanceFuelDefaults(snapshot({},true),null,{status:'stale',cons:8,reserve:0},{},0,{options});
 assert.equal(d.reserve,17.125);assert.equal(d.cons,9);assert.equal(d.onlyRange,false);assert.equal(d.range,null);
});
test('AUT-03 • portée nette avant la première position',()=>{
 const s=snapshot();assert.equal(m.guidanceUsefulText(100*12.75/s.cons,s.reserve),'191,5');
});
test('AUT-03 • ne pas arrondir en faveur de la portée',()=>{
 assert.equal(m.guidanceUsefulText(30.199,30),'0,1');
 assert.equal(m.guidanceUsefulText(30.2,30),'0,2');
 assert.equal(m.guidanceUsefulText(2.999,0),'2,9');
});
test('AUT-03 • une petite marge et zéro sont différents',()=>{
 assert.equal(m.guidanceUsefulText(15.001,15),'moins de 0,1');
 assert.equal(m.guidanceUsefulText(15,15),'0,0');
 assert.equal(m.guidanceUsefulText(8,15),'0,0');
});
test('AUT-03 • une distance inconnue ne donne aucune indication chiffrée',()=>{
 for(const v of [null,undefined,'',NaN,Infinity,-1]){
  assert.equal(m.guidanceUsefulText(v,15),'');assert.equal(m.guidanceUsefulText(15,v),'');
 }
});
test('STA-05 • seuil routier après déduction de la réserve',()=>{
 const d={range:12.7,reserve:snapshot().reserve};
 assert.equal(m.guidanceFuelMargin(.2,d).inside,true);
 assert.equal(m.guidanceFuelMargin(.201,d).inside,false);
});
test('STA-05 • aucun résultat strict sur la seule déclaration du départ',()=>{
 const s=snapshot({},true);
 assert.equal(m.guidanceFuelMargin(.01,s).inside,false);
 assert.equal(m.guidanceFuelTransfer(s),null);
});
