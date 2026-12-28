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
