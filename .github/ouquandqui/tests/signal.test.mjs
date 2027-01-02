import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const start=1_800_000_000_000;
const pos=(time,lat=45,accuracy=10)=>({timestamp:start+time,coords:{latitude:lat,longitude:5,accuracy}});
const read=(prior,raw,elapsed)=>m.gpsSignalSample(prior,raw,start,start+elapsed);
const first=read([],pos(0),0),pair=read(first.points,pos(2000),2000);
test('trois relevés concordants aux limites de temps et de précision',()=>{
 const second=read(first.points,pos(5000,45,20),5000);
 const last=read(second.points,pos(7000,45,20),7000);
 assert.equal(last.phase,'stable');assert.equal(last.points.length,3);assert.equal(first.points.length,1);
});
test('les rafales ne comptent pas comme des mesures espacées',()=>{
 let sample=first;
 for(const t of [10,100,1700,1999,2000,2100,2300,3999]){
  sample=read(sample.points,pos(t),t);assert.equal(sample.points.length,t<2000?1:2);
 }
 assert.equal(read(sample.points,pos(4000),4000).phase,'stable');
});
test('un écart cumulé écarte trois mesures dont les extrêmes sont éloignés',()=>{
 const mid=read(first.points,pos(2000,45.00012),2000);
 const drift=read(mid.points,pos(4000,45.00024),4000);
 assert.equal(drift.phase,'drift');assert.equal(drift.points.length,1);
});
test('un saut même bref écarte la série précédente',()=>{
 assert.equal(read(pair.points,pos(2500,45.0008),2500).phase,'drift');
});
test('après cinq secondes sans nouvelle mesure, recommencer au premier point',()=>{
 const restart=read(pair.points,pos(7001),7001);
 assert.equal(restart.phase,'gap');assert.equal(restart.points.length,1);
});
for(const [title,raw,now,phase] of [
 ['antérieure au geste',pos(-1),1,'old'],['reçue trop tard',pos(4100),9101,'old'],
 ['datée du futur',pos(4001),4000,'clock'],['sans date',{coords:pos(1).coords},4100,'clock'],
 ['date répétée',pos(2000),4000,'repeat'],['désordonnée',pos(1999),4000,'repeat'],
 ['précision absente',pos(4100,45,null),4100,'invalid'],['précision nulle',pos(4100,45,0),4100,'invalid'],
 ['précision non finie',pos(4100,45,Infinity),4100,'invalid'],['hors seuil',pos(4100,45,20.01),4100,'blur'],
 ['latitude invalide',pos(4100,91),4100,'invalid'],['coordonnées absentes',{timestamp:start+4100},4100,'invalid']
])test('aucune confirmation si la position est '+title,()=>{
 const r=read(pair.points,raw,now);assert.equal(r.phase,phase);assert.equal(r.points.length,0);
});
test('une nouvelle série est possible après une réception imprécise',()=>{
 const bad=read(pair.points,pos(4100,45,300),4100);
 let next=bad;
 for(const time of [4200,6200,8200])next=read(next.points,pos(time),time);
 assert.equal(next.phase,'stable');assert.equal(bad.accuracy,300);
});
