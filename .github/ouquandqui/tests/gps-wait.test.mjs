import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const t=1_800_000_000_000;
const pos=(at=t,accuracy=10)=>({timestamp:at,coords:{accuracy}});
const received={last:{at:t}};
const read=(raw,state=received,previous=-Infinity)=>m.guidanceFirstPosition(raw,state,t,previous);
test('limite monotone de 30 secondes, indépendante de la mise à jour visuelle',()=>{
 for(const [delta,left] of [[0,30],[999,30],[1000,29],[29999,1],[30000,0],[90000,0]])
  assert.equal(m.guidanceWaitSeconds(42,42+delta),left);
});
for(const [title,raw,state,expected] of [
 ['position suivie',pos(),received,'received'],['précision à la limite',pos(t,50),received,'received'],
 ['fourche à confirmer par le guidage',pos(),{fork:{observedAt:t}},'received'],
 ['écart en cours de vérification',pos(),{...received,offCount:1},'received'],
 ['absence de point',undefined,{},'old'],['trop ancienne',pos(t-15001),{},'old'],
 ['date future incohérente',pos(t+3001),{},'old'],['mesure ignorée',pos(),{...received,ignored:true},'old'],
 ['précision absente',pos(t,null),{},'invalid'],['précision dégradée',pos(t,50.1),{},'blur'],
 ['saut écarté par le modèle',pos(),{last:{at:t-1}},'invalid']
])test('première position • '+title,()=>assert.equal(read(raw,state),expected));
test('une valeur héritée ne termine pas le délai de reprise',()=>{
 assert.equal(read(pos(),{fork:{observedAt:t}},t),'invalid');
});
test('les motifs restent distincts et proposent une reprise volontaire',()=>{
 const labels=['old','unavailable','slow','blur','silent','invalid'].map(m.guidanceWaitMessage);
 assert.equal(new Set(labels).size,6);
 for(const label of labels)assert.match(label,/à l’arrêt.*reprendre/i);
});
