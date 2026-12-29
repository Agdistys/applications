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
const session=(queue=[A,B,C,D])=>({...initial(queue),deferred:new Set(),blocked:null});
const order=s=>s.queue.map(row=>row.id).join('');
const plan=(s,limit=20)=>m.plannedAccessSlice(s,limit);
const begin=(s,limit=20,pass=false)=>m.beginPlannedAccess(s,limit,pass);
const stop=(s,size=1)=>s.blocked={reason:'network',size};
const done=(s,rows)=>m.acceptPlannedStations(s,rows,rows.map(ok),{});
const matrix=()=>({distances:[[0,1,1,1],[0,0,1,1],[0,1,0,1]],durations:[[0,1,1,1],[0,0,1,1],[0,1,0,1]]});
test('STA-07 • taille réglable dans la limite de vingt et des contraintes de route',()=>{
 for(let n=1;n<=20;n++){
  assert.equal(m.plannedGroupLimit(n,20,false),n);
  assert.equal(m.plannedGroupLimit(n,20,true),1);
 }
 for(const v of [0,null,'2',-5,1.1,NaN])assert.equal(m.plannedGroupLimit(v,20,false),1);
 assert.equal(m.plannedGroupLimit(30,40,false),20);
 assert.equal(m.plannedGroupLimit(20,5,false),5);
});
test('STA-06 • groupe incomplet, diminuer sa taille conserve le rang et les accès acquis',()=>{
 const s=done(session(),[A]);stop(s,3);
 assert.equal(plan(s).size,3);
 assert.equal(begin(s,1)[0].id,'B');
 assert.equal(order(s),'ABCD');assert.equal(s.results[0].number,1);
});
test('ERR-04 • ne pas sauter une candidate si aucune vérification ne bloque',()=>{
 const s=session();assert.equal(begin(s,2,true).length,0);assert.equal(order(s),'ABCD');
 assert.equal(plan(s).canPass,false);
});
test('STA-06 • report manuel, pas de réintégration automatique en fin de groupe',()=>{
 let s=done(session(),[A]);stop(s,3);
 const rows=begin(s,20,true);assert.equal(rows.length,1);assert.equal(rows[0].id,'C');
 s=done(s,rows);assert.equal(order(s),'ACDB');assert.equal(plan(s).size,1);
 s=done(s,begin(s));assert.equal(plan(s).fresh,0);assert.equal(plan(s).paused,true);
 assert.equal(plan(s).canPass,false);assert.equal(s.cursor,3);
 s=done(s,begin(s));assert.equal(plan(s).remaining,0);assert.equal(s.deferred.size,0);
 assert.equal(s.results[3].id,'B');assert.equal(s.results[3].number,4);
});
test('STA-06 • plusieurs incidents, rotation des seules stations reportées',()=>{
 let s=session([A,B,C]);stop(s);begin(s,1,true);stop(s);
 const rows=begin(s,20,true);s=done(s,rows);
 assert.equal(order(s),'CAB');assert.equal(s.deferred.size,2);
 assert.equal(begin(s,20,true)[0].id,'B');assert.equal(order(s),'CBA');
 assert.equal(s.deferred.size,2);assert.equal(s.cursor,1);
});
test('ERR-04 • accès impossible explicite, valeurs partielles et zéro valide distincts',()=>{
 const d=matrix();d.distances[0][1]=null;
 assert.equal(m.plannedMatrixState(d,1,3),'incomplete');
 d.durations[0][1]=null;assert.equal(m.plannedMatrixState(d,1,3),'absent');
 d.distances[0][1]=d.durations[0][1]=0;assert.equal(m.plannedMatrixState(d,1,3),'valid');
 for(const v of [undefined,NaN,-1,'1',false,Infinity]){d.durations[1][3]=v;assert.equal(m.plannedMatrixState(d,1,3),'incomplete')}
});
test('STA-05 • réponse partielle, seuls les résultats contrôlés avancent et sont numérotés',()=>{
 const s=session(),d=matrix();delete d.distances[1][3];
 const next=m.commitPlannedMatrix(s,[A,B],d,[ok(B)],{unavailable:1},new Map([['A','unavailable']]));
 assert.equal(order(next),'BCDA');assert.equal(next.cursor,1);assert.equal(next.counts.unavailable,0);
 assert.equal(next.results[0].number,1);assert.equal(next.results[0].id,'B');assert.equal(next.deferred.size,1);
 assert.equal(next.partialAccess,true);assert.equal(next.rejected,0);
 assert.equal(order(s),'ABCD');assert.equal(s.deferred.size,0);
});
test('ERR-01 • réponse sans mesure ou obsolète, ne pas déplacer la progression',()=>{
 const s=session(),d=matrix();d.durations=[];
 assert.throws(()=>m.partitionPlannedMatrix(s,[A,B],d),/incomplète/);
 assert.throws(()=>m.partitionPlannedMatrix(s,[C],matrix()),/périmé/);
 assert.equal(s.cursor,0);assert.equal(order(s),'ABCD');
});
test('STA-04 • après une nouvelle page les reports restent en fin de liste à position égale',()=>{
 const s=session([A,B,C]);stop(s);begin(s,1,true);stop(s);
 const r=m.plannedCollection(s,{},[D,B,A,C]).session;
 assert.equal(order(r),'BDCA');assert.equal(r.deferred.size,1);assert.equal(plan(r).size,1);assert.ok(r.blocked);
 const moved=m.plannedCollection(s,{},[D,{...B,lon:9},{...A,lat:42},C]).session;
 assert.equal(moved.deferred.size,0);assert.equal(moved.blocked,null);
});
test('STA-09 • une station retirée ne conserve ni bouton de reprise ni résultat',()=>{
 const s=session([A,B,C]);stop(s);begin(s,1,true);stop(s);
 const r=m.plannedCollection(s,{},[C]).session;
 assert.equal(plan(r).paused,false);assert.equal(plan(r).deferred,0);assert.equal(order(r),'C');
});
