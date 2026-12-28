import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const model=vm.createContext({});
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE FUEL MODEL\n')[1].split('// END GUIDANCE FUEL MODEL')[0],model);
const validate=model.guidanceConfirmationTime;
test('la position ponctuelle expire après quinze secondes, borne comprise',()=>{
 assert.equal(validate(0,2000,3000,17000,14000),null);
 assert.equal(validate(0,2000,3000,17001,14001),'position');
});
test('une position fraîche ne prolonge pas les cinq minutes de la comparaison',()=>{
 assert.equal(validate(0,299000,299000,300000,1000),null);
 assert.equal(validate(0,299000,299000,300001,1001),'comparison');
});
test('durée réelle excessive malgré une horloge figée',()=>{
 assert.equal(validate(0,900,1000,1000,15001),'position');
});
test('horloge en recul, position future ou durée impossible',()=>{
 assert.equal(validate(0,100,500,450,350),'clock');
 assert.equal(validate(0,101,100,100,0),'clock');
 assert.equal(validate(0,100,100,100,-1),'clock');
});
test('aucune date manquante ou non finie ne valide un départ',()=>{
 for(const bad of [NaN,Infinity,null,undefined])for(let i=0;i<5;i++){
  const args=[0,0,0,0,0];args[i]=bad;
  assert.ok(validate(...args));
 }
});
const station={accessSeconds:30,distanceFromStart:1,extraKm:0,extraMin:0,real:20};
const known={state:'compatible',kind:'counter'};
test('temps d’accès distinct du détour, seuil strict d’une minute dans les deux sens',()=>{
 for(const delta of [-61,-60,60,61]){
  const msg=model.guidanceFuelRevision({...station,accessSeconds:120},{...station,accessSeconds:120+delta},known,known);
  assert.equal(!!msg,Math.abs(delta)>60);
 }
});
test('le passage à des horaires inconnus ou incompatibles demande une relecture',()=>{
 assert.match(model.guidanceFuelRevision(station,station,known,{state:'unknown',kind:'unknown'}),/incertains/);
 assert.match(model.guidanceFuelRevision(station,station,known,{state:'outside',kind:'counter'}),/hors horaires/);
 assert.equal(model.guidanceFuelRevision(station,station,known,known),'');
});
test('une pause non quantifiée ne fournit ni heure ni compatibilité',()=>{
 const result=model.guidanceFuelArrival({pausesUnknown:true},Date.now());
 assert.equal(result.arrival,null);
 assert.equal(result.state,'unknown');
});

test('remplacement • même identifiant ou même point, sans confondre deux stations distantes',()=>{
 const node={kind:'station',id:'station:72',point:[45,5]};
 assert.equal(model.sameFuelStop({id:'72',lat:46,lon:6},node),true);
 assert.equal(model.sameFuelStop({id:'B',lat:45.000001,lon:5},node),true);
 assert.equal(model.sameFuelStop({id:'B',lat:45,lon:5.004},node),false);
 assert.equal(model.sameFuelStop({id:'B',lat:45,lon:5},null),false);
});
test('remplacement • limiter la recherche à la portion avant la prochaine étape conservée',()=>{
 const c=vm.createContext({});
 const src=fs.readFileSync('../../ouquandqui/app.js','utf8');
 vm.runInContext(src.slice(src.indexOf('function stationDistance('),src.indexOf('function widerStationWindow(')),c);
 vm.runInContext(src.split('// BEGIN GUIDANCE FUEL MODEL\n')[1].split('// END GUIDANCE FUEL MODEL')[0],c);
 const b={route:{distance:100000},model:{meters:80000,ends:[{at:24000},{at:80000}]}};
 const w=(mode,replacing=true)=>c.guidanceFuelWindow({mode,target:50,tolerance:10,near:12},b,replacing);
 assert.equal(w('soon').max,30);assert.equal(w('near').max,12);
 assert.equal(w('around').valid,false);assert.equal(w('around',false).valid,true);
 assert.equal(w('soon',false).max,100);
});
