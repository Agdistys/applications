import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN STATION RANKING MODEL\n')[1].split('// END STATION RANKING MODEL')[0],m);
vm.runInContext(source.split('// BEGIN PREPARATION ORDER MODEL\n')[1].split('// END PREPARATION ORDER MODEL')[0],m);
const rows=[
 {id:'B',number:2,distanceFromStart:2,price:1.55,real:41.01,extraMin:6,extraKm:2},
 {id:'A',number:1,distanceFromStart:2,price:1.55,real:41.011,extraMin:6,extraKm:2},
 {id:'D',number:4,distanceFromStart:12,price:1.40,real:44,extraMin:6,extraKm:1},
 {id:'E',number:5,distanceFromStart:15,price:1.68,real:50,extraMin:5,extraKm:3},
 {id:'C',number:3,distanceFromStart:3,price:1.60,real:40,extraMin:2,extraKm:4}
].map(s=>Object.freeze(s));
Object.freeze(rows);
const wins=[['POMPE',s=>s.id==='D'],['RAPIDE',s=>s.id==='C'],['OPTIMAL',s=>s.id==='C']];
function ids(key,reverse=false,archive=false,mode='soon'){
 return Array.from(m.stationListOrder(rows,mode,key,reverse,archive,wins),s=>s.id).join('');
}
for(const [key,asc,desc] of [
 ['all','ABCDE','EDCAB'],['cost','CABDE','EDABC'],['price','DABCE','ECABD'],['detour','CEDAB','DABEC']
])test('ordre réversible et égalités stables · '+key,()=>{
 assert.equal(ids(key),asc);
 assert.equal(ids(key,true),desc);
 assert.equal(ids(key),asc);
 assert.equal(rows.map(s=>s.id).join(''),'BADEC');
});
test('les recommandations regroupent les badges et gardent les trois premières en mode urgent',()=>{
 assert.equal(ids('recommended'),'ABCD');
 assert.equal(ids('recommended',true),'ABCD');
 assert.equal(ids('recommended',false,false,'around'),'DC');
 assert.equal(ids('recommended',false,false,'near'),'DC');
});
test('archives hors classement, toujours dans le sens du trajet',()=>{
 for(const mode of ['recommended','all','price','cost','detour'])assert.equal(ids(mode,true,true),'ABCDE');
});
test('égalité complète, pages et numéros stables dans les deux sens',()=>{
 const ties=Array.from({length:61},(_,i)=>({...rows[0],number:61-i,id:String(61-i)}));
 for(const key of ['price','all','cost','detour'])for(const reverse of [true,false]){
  const list=m.stationListOrder(ties,'soon',key,reverse,false,[]);
  assert.deepEqual(Array.from(list,s=>s.number),Array.from({length:61},(_,i)=>i+1));
 }
});
test('distance courte et petit détour restent distincts de zéro',()=>{
 for(const [km,label] of [[0,'0 m'],[.0001,'moins de 1 m'],[.01,'10 m'],[.253,'253 m'],[1.13,'1,1 km']])assert.equal(m.stationListDistance(km),label);
 for(const [minutes,label] of [[0,'0 min'],[.001,'moins de 1 s'],[.2,'12 s'],[1.8,'2 min']])assert.equal(m.stationListDelay(minutes),label);
});
