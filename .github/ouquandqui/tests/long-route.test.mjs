import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={structuredClone};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const route=(n,point,leg=()=>0)=>Array.from({length:n},(_,i)=>{
 const a=point(i),b=point(i+1);
 return {a,b,leg:leg(i),length:m.guidanceMeters(a,b),at:i*100};
});
function compare(segments,leg,point,cutoff=40){
 const all=segments.filter(s=>s.leg===leg).map(s=>m.guidanceProjection(point,s)).sort((a,b)=>a.offset-b.offset);
 const expected=all.filter(p=>p.offset<=cutoff);
 if(!expected.length&&all.length)expected.push(all[0]);
 assert.deepEqual(Array.from(m.guidanceCandidates(segments,leg,point,cutoff)),expected);
}
for(const lat of [45,0,-52,89.999,-89.999])test('recherche exacte aux croisements et hors trajet · latitude '+lat,()=>{
 const segments=route(1250,i=>[4+Math.sin(i*.005)*.03,lat+Math.sin(i*.01)*.0004]);
 for(const x of [3.9,3.98,4,4.005,4.03,6]){
  for(const y of [0,.0001,.0005,-.0003])compare(segments,0,[x,lat+y],x<4?100:40);
 }
});
test('les égalités gardent l’ordre du tracé, même à distance',()=>{
 const segments=route(350,i=>[5+(i%2)*.002,45]);
 for(const y of [45,45.2])compare(segments,0,[5.001,y]);
});
test('l’étape active exclut les autres passages et un recalcul remplace le tracé',()=>{
 const segments=route(400,i=>[5+i*.0001,45],i=>Math.floor(i/100)%2);
 const other=route(400,i=>[5+i*.0001,44]);
 for(const leg of [0,1,2])for(const world of [segments,other,segments])compare(world,leg,[5.015,45]);
 compare([],0,[5,45]);
});
test('limites inclusives de 40 et 100 mètres et points très proches',()=>{
 const segments=route(600,i=>[i*.000001,0]);
 for(const r of [40,100])for(const d of [r-1e-8,r,r+1e-8])compare(segments,0,[.0002,d/111195],r);
});
test('les extrémités éloignées ne masquent jamais un segment traversant la zone',()=>{
 const segments=route(400,i=>[i===260?-170:170,10+i/10000]);
 compare(segments,0,[0,10.026]);
 compare(segments,0,[175,2]);
});
test('le suivi d’un tracé de 100 000 segments évite une nouvelle projection exhaustive',()=>{
 const segments=route(100000,i=>[2+i*.000045,45]);
 const project=m.guidanceProjection;
 let calls=0;
 m.guidanceProjection=(...args)=>{calls++;return project(...args)};
 try{
  for(const x of [2.002,4.12,6.45,3.07]){
   calls=0;
   const hits=m.guidanceCandidates(segments,0,[x,45],40);
   assert.ok(hits.length>10&&hits[0].offset<.01);
   assert.ok(calls<400,'projections effectuées '+calls);
  }
 }finally{m.guidanceProjection=project}
});
test('une nouvelle branche ajoutée au tracé est bien prise en compte',()=>{
 const segments=route(120,i=>[4+i*.0001,45]);
 const p=segments[0].a;
 compare(segments,0,p);
 segments.push({...segments[0],at:9000});
 compare(segments,0,p);
 segments.pop();
 compare(segments,0,p);
});
