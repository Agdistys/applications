import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE BINDING\n')[1].split('// END GUIDANCE BINDING')[0],m);
const fields={
 base:{geometry:{type:'LineString',coordinates:[[5,45],[5.01,45.01],[5.02,45.02]]},duration:600,distance:6300},
 plan:{nodes:[{name:'Départ',point:[45,5]},{name:'Pompe',point:[45.01,5.01]}],routing:{avoid:['tollways']}},
 via:{legs:[{distance:1200},{distance:5000}],alternatives:[]},
 station:['id',45,5,'Station'],
 toll:{id:15,selection:{paid:[[5,45],[5.01,45.01]]}}
};
test('une copie indépendante reste valable',()=>assert.equal(m.guidanceSameData(fields,structuredClone(fields)),true));
for(const [name,change] of [
 ['longitude intermédiaire',s=>s.base.geometry.coordinates[1][0]+=1e-10],
 ['latitude finale',s=>s.base.geometry.coordinates.at(-1)[1]+=.0001],
 ['sens de circulation',s=>s.base.geometry.coordinates.reverse()],
 ['distance',s=>s.base.distance+=1],['durée',s=>s.base.duration=null],
 ['option de route',s=>s.plan.routing.avoid[0]='highways'],
 ['étape ajoutée',s=>s.plan.nodes.push(s.plan.nodes[0])],
 ['suppression de la station',s=>s.station=null],
 ['position de station',s=>s.station[1]+=.001],
 ['dernier tronçon du détour',s=>s.via.legs[1].distance--],
 ['nouvelle variante',s=>s.via.alternatives.push(structuredClone(s.base))],
 ['échange de clés',s=>{delete s.plan.nodes[1].name;s.plan.nodes[1].title='Pompe'}],
 ['portion payante',s=>s.toll.selection.paid[0][1]+=.01],
 ['type de coordonnée',s=>s.base.geometry.coordinates[0][0]='5'],
 ['tracé invalide',s=>s.base.geometry.coordinates[0]=[5,45,0]],
 ['type de collection',s=>s.via.alternatives={}]
])test('écart détecté · '+name,()=>{
 const snapshot=structuredClone(fields),live=structuredClone(fields);
 change(live);
 assert.equal(m.guidanceSameData(snapshot,live),false);
 assert.deepEqual(fields,snapshot);
});
test('les points éloignés de la position courante restent tous vérifiés',()=>{
 const points=Array.from({length:100001},(_,i)=>[2+i*.000045,45]);
 const copy=structuredClone(points);
 assert.equal(m.guidanceSameData(points,copy),true);
 for(const i of [0,1,35783,66666,99999,100000]){
  copy[i][1]+=.0001;
  assert.equal(m.guidanceSameData(points,copy),false);
  copy[i][1]=45;
 }
 assert.equal(m.guidanceSameData(points,copy),true);
});
