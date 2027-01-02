import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['STATION PAGINATION MODEL','PLANNED COLLECTION MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const row=(id,lon)=>({id,lat:45,lon,price:2,updated:1,receivedAt:1,services:['Eau']});
const A=row('A',1),B=row('B',2),C=row('C',3),D=row('D',4);
const initial=(queue=[A,B,C])=>({queue,results:[],cursor:0,other:[],outcomes:new Map(),outside:0,rejected:0,
 window:{min:0,max:10},lastNumber:0,liters:30,cons:5,counts:{unavailable:0,incomparable:0,overLimit:0,variantOutside:0}});
const ok=s=>({...s,extraKm:2,extraMin:3,purchase:60,detourFuelCost:.2,real:60.2,distanceFromStart:1,accessSeconds:30});
const begin=()=>m.acceptPlannedStations(initial(),[A,B],[ok(A),ok(B)],{});
const merge=(s,...queue)=>m.plannedCollection(s,{stations:queue},queue);
const ids=rows=>rows.map(r=>r.id).join('');
test('STA-06 • nouveaux candidats en tête, comptabiliser les accès par identifiant',()=>{
 const s=begin(),r=merge(s,C,B,D,A).session;
 assert.equal(r.cursor,2);assert.equal(ids(r.queue),'BACD');assert.equal(ids(r.results),'BA');
 assert.equal(ids(s.queue),'ABC');assert.equal(r.results[1],s.results[0]);
 assert.equal(r.results[0].number,2);
});
test('STA-05 • un déplacement de pompe révoque sa mesure sans modifier sa voisine',()=>{
 const r=merge(begin(),{...A,lat:44},B,C);
 assert.equal(r.session.cursor,1);assert.equal(ids(r.session.results),'B');assert.equal(ids(r.session.queue),'BAC');
 assert.ok(!r.unchanged.has('A'));assert.ok(r.unchanged.has('B'));
});
test('STA-09 • nouveau prix, révision des coûts sur le détour déjà connu',()=>{
 const s=begin(),r=merge(s,{...A,price:1,updated:2},B);
 const [a]=r.session.results;
 assert.equal(a.purchase,30);assert.equal(a.detourFuelCost,.1);assert.equal(a.real,30.1);
 assert.ok(!r.unchanged.has('A'));assert.equal(s.results[0].real,60.2);
});
test('STA-04 • date de collecte seule ignorée, services révisés signalés',()=>{
 const r=merge(begin(),{...A,receivedAt:2},{...B,services:[]});
 assert.ok(r.unchanged.has('A'));assert.ok(!r.unchanged.has('B'));
 assert.equal(r.session.results[1].services.length,0);
});
test('STA-09 • pas de réutilisation des numéros des stations retirées',()=>{
 const s=merge(begin(),C).session;
 const r=m.acceptPlannedStations(s,[C],[ok(C)],{});
 assert.equal(r.results[0].number,3);assert.equal(r.cursor,1);
});
test('STA-06 • conserver les motifs de refus par pompe après réduction de la liste',()=>{
 const s=m.acceptPlannedStations(initial(),[A,B,C],[{...ok(C),distanceFromStart:12}],
  {unavailable:1,incomparable:1},new Map([['A','unavailable'],['B','incomparable']]));
 const r=merge(s,B,C,D).session;
 assert.equal(r.counts.unavailable,0);assert.equal(r.counts.incomparable,1);assert.equal(r.rejected,1);
 assert.equal(r.outside,1);assert.equal(r.cursor,2);assert.equal(r.queue[r.cursor].id,'D');
});
test('STA-06 • conserver le tracé alternatif hors classement et sans inventer un coût',()=>{
 const s=begin();s.results.pop();s.other.push({...B,variant:{state:'different'},number:'V1'});
 const r=merge(s,{...B,price:1},C).session;
 assert.equal(r.other.length,1);assert.equal(r.results.length,0);assert.equal(r.other[0].price,1);
 assert.equal(r.other[0].real,undefined);assert.equal(r.rejected,1);
});
test('STA-06 • retrait des refus antérieurs pour une pompe à vérifier à nouveau',()=>{
 const s=m.acceptPlannedStations(initial(),[A],[],{overLimit:1});
 const r=merge(s,{...A,lon:9},B).session;
 assert.equal(r.cursor,0);assert.equal(r.counts.overLimit,0);assert.equal(r.outcomes.size,0);
});
test('ERR-01 • un groupe obsolète ne peut pas écraser le nouveau classement',()=>{
 const s=merge(begin(),D,B,C).session;
 assert.throws(()=>m.acceptPlannedStations(s,[C],[ok(C)],{}));
 assert.equal(s.cursor,1);assert.equal(s.lastNumber,2);assert.equal(ids(s.results),'B');
});
test('STA-07 • chaque accès conservé est unique après plusieurs ajouts',()=>{
 let s=merge(begin(),D,B,C,A).session;
 s=m.acceptPlannedStations(s,[D],[ok(D)],{});
 const r=merge(s,C,D,A,B).session;
 assert.equal(r.cursor,3);assert.equal(ids(r.results),'DAB');assert.equal(r.queue[3].id,'C');
});
