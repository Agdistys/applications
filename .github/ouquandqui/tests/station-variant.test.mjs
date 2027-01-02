import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
const part=(a,b)=>source.split(a)[1].split(b)[0];
vm.runInContext(source.match(/function guidanceMeters[^\n]+/)[0]+'\nfunction meetingLegs'+part('function meetingLegs','function meetingDetour')+
 part('// BEGIN STATION VARIANT MODEL','// END STATION VARIANT MODEL')+'\nfunction scoreCandidates'+part('function scoreCandidates','async function scoreConstrainedCandidates'),m);
const p=(x,y=0)=>[x/1000,y/1000];
const reference={geometry:{coordinates:[p(0),p(10)]},distance:1112,duration:100};
const station={lon:.005,lat:0,progress:.556};
function check({points=[p(0),p(5),p(10)],meters=0,seconds=0,stop=station,access,edit}={}){
 const distance=1112+meters,duration=100+seconds,first=access??distance/2;
 const via={geometry:{coordinates:points},distance,duration,legs:[{distance:first,duration:50},{distance:distance-first,duration:duration-50}]};
 if(edit)edit(via);
 return m.stationVariantCheck(reference,via,stop);
}
test('T2 • segments redécoupés et sommets répétés',()=>{
 const r=check({points:[p(0),p(0),p(2),p(5),p(7),p(10),p(10)]});
 assert.equal(r.state,'comparable');assert.equal(r.distanceFromStart,.556);assert.equal(r.accessSeconds,50);
});
test('T2 • une boucle locale autour de la station préserve les deux portions restantes',()=>{
 const r=check({points:[p(0),p(5),p(5,1),p(5),p(10)],meters:222,seconds:22,stop:{...station,lat:.001}});
 assert.equal(r.state,'comparable');assert.equal(r.meters,222);assert.equal(r.seconds,22);
});
test('T2 • un changement avant ou après la station reste hors classement même plus lent',()=>{
 for(const x of [1,9])assert.equal(check({points:[p(0),p(x,x===1?1:-1),p(10)],meters:90,seconds:9}).state,'changed');
});
test('T2 • comparer dans le sens du trajet, y compris les retours sur le même axe',()=>{
 assert.equal(check({points:[p(0),p(3),p(1),p(5),p(9),p(7),p(10)],meters:890}).state,'changed');
});
test('T2 • conserver un gain réel de temps ou de distance, neutraliser uniquement le bruit numérique',()=>{
 const r=check({meters:-1e-8,seconds:-1e-8});assert.equal(r.state,'comparable');assert.equal(r.seconds,0);assert.equal(r.meters,0);
 assert.equal(check({meters:-.2}).state,'shorter');assert.equal(check({seconds:-2}).seconds,-2);
});
test('T2 • des étapes absentes, non finies ou incohérentes ne donnent aucun score',()=>{
 for(const edit of [v=>delete v.legs,v=>v.legs[0].duration=null,v=>v.legs[1].distance+=30,v=>v.geometry.coordinates=[],v=>v.distance=Infinity]){
  assert.equal(check({edit}).state,'unavailable');
 }
});
test('T2 • la fin de la première étape doit correspondre à la station',()=>{
 assert.equal(check({access:10}).state,'unavailable');
 assert.equal(check({stop:{...station,lat:.01}}).state,'unavailable');
});
test('T2 • début et fin du trajet, aucun point artificiel hors de la route',()=>{
 for(const x of [0,10])assert.equal(check({stop:{lon:x/1000,lat:0,progress:x?1.112:0},access:x?1112:0}).state,'comparable');
});
test('T1 • séparer les accès indisponibles des propositions non comparables',()=>{
 const counts={},rows=[1,2,3].map(id=>({id,price:1.9}));
 const matrix={distances:[[0,512,500,null],[0,0,0,0,600],[0,0,0,0,600],[0,0,0,0,600]],durations:[[0,50,50,50],...[1,2,3].map(()=>[0,0,0,0,50])]};
 const scored=m.scoreCandidates(rows,reference,matrix,10,5,counts);
 assert.equal(scored.length,1);assert.equal(scored[0].real,19);assert.deepEqual(counts,{incomparable:1,unavailable:1});
});
