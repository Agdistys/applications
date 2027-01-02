import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['PREPARATION ORDER MODEL','PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const row=(id,data={})=>Object.freeze({id,number:id,real:41.01,price:1.55,extraMin:6,extraKm:1,
 accessSeconds:60,distanceFromStart:2,...data});
const winners=rows=>m.stationWinners(rows,['OPTIMAL','POMPE','RAPIDE']);
const awards=(rows,r=rows[0])=>m.stationAwards(r,winners(rows));
const ids=rows=>Array.from(rows,s=>s.id);
const prep=(rows,key='recommended',reverse=false,mode='soon')=>ids(m.stationListOrder(rows,mode,key,reverse,false,winners(rows)));
const guide=(rows,key='distanceFromStart',descending=false)=>ids(m.guidanceFuelOrder(rows,{key,descending}));
test('T15 • une identité, trois badges et aucune mention d’égalité',()=>{
 const a=row(1),rows=[a,row(2,{price:1.6,real:55,extraMin:10})];
 assert.deepEqual(Array.from(awards(rows).badges),['OPTIMAL','POMPE','RAPIDE']);
 assert.equal(awards(rows).tieText,'');assert.deepEqual(prep(rows,'recommended',false,'near'),[1]);
});
test('T16 • chaque critère compte les stations distinctes sur toutes les pages',()=>{
 const rows=Array.from({length:43},(_,i)=>row(i+1));
 assert.equal(awards([...rows,rows[0]]).tieText,'43 ex æquo par critère');
 const mixed=[row(1),row(2,{extraMin:9}),row(3,{real:42}),row(4,{real:43,extraMin:9})];
 assert.equal(awards(mixed).tieText,'Ex æquo · OPTIMAL (2) · POMPE (4) · RAPIDE (2)');
 assert.equal(awards(mixed,mixed[3]).tieText,'4 ex æquo');
});
test('CAL-07 • mêmes centimes et millièmes que sur la fiche, notamment au demi-centime',()=>{
 for(const [key,d] of [['real',2],['price',3]]){
  for(const n of [1.005,1.0049999999999997,1.0045,1.0055,41.015,54.995,34.989,8.805,1.6114999999999997]){
   const shown=n.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});
   assert.equal(m.stationMetric({[key]:n},key),Number(shown.replace(',','')));
  }
 }
 const set=[row(1,{real:1.005}),row(2,{real:1.004})];
 assert.deepEqual(prep(set,'cost'),[2,1]);assert.deepEqual(guide(set,'real'),[2,1]);
 assert.ok(!awards(set).badges.includes('OPTIMAL'));
});
test('CAL-08 • une égalité de prix peut être indépendante du coût et du temps',()=>{
 const set=[row(1,{price:1.5001}),row(2,{price:1.5002,real:46,extraMin:7}),row(3,{price:1.5005})];
 assert.deepEqual(Array.from(awards(set,set[1]).badges),['POMPE']);
 assert.ok(!awards(set,set[2]).badges.includes('POMPE'));
});
test('CAL-09 • même durée, le détour plus court départage dans les deux sens',()=>{
 const rows=[row(1,{extraMin:1,extraKm:4}),row(2,{extraMin:1+1e-14}),row(3,{extraMin:1.001})];
 for(const d of [false,true]){
  const expected=d?[3,2,1]:[2,1,3];
  assert.deepEqual(prep(rows,'detour',d),expected);assert.deepEqual(guide(rows,'extraMin',d),expected);
 }
 assert.equal(winners(rows)[2][2],2);
});
test('CAL-11 • à même distance, accès le plus rapide puis numéro, sans inversion du départage',()=>{
 const rows=Object.freeze([row(1,{accessSeconds:90}),row(2,{accessSeconds:null}),row(3),row(4,{accessSeconds:50})]);
 assert.deepEqual(prep(rows).slice(0,3),[4,3,1]);
 for(const d of [true,false]){
  assert.deepEqual(prep(rows,'all',d),[4,3,1,2]);assert.deepEqual(guide(rows,'distanceFromStart',d),[4,3,1,2]);
 }
 assert.deepEqual(ids(rows),[1,2,3,4]);
});
test('accès à revoir, variante et accès en retrait, aucune récompense',()=>{
 const rows=[row(1),row(2,{accessUnverified:true}),row(3,{approach:'retour'}),row(4,{variant:{}})];
 for(const r of rows.slice(1))assert.equal(awards(rows,r).badges.length,0);
 assert.equal(awards(rows).tieText,'');
 for(const d of [true,false])assert.deepEqual(prep(rows.slice(0,2),'cost',d),[1,2]);
});
test('valeur absente ou invalide, aucun faux minimum et aucun zéro implicite',()=>{
 const rows=[row(1,{price:null}),row(2,{price:0}),row(3,{real:null,extraMin:NaN}),row(4)];
 assert.deepEqual(Array.from(winners(rows),x=>x[2]),[1,2,1]);
 assert.deepEqual(guide(rows,'price',true),[3,4,1,2]);
 assert.equal(m.stationMetric(row(5,{extraMin:0}),'extraMin'),0);
 assert.equal(m.stationMetric(row(6,{real:-1}),'real'),null);
});
test('prix périmé, filtrage et arrivée d’une concurrente recalculent les ex æquo',()=>{
 const stamp=Date.parse('2026-09-17T10:00:00Z');
 const dated=(id,changes={})=>row(id,{updated:'2026-09-17T09:00:00Z',services:[],...changes});
 const options=m.guidanceFuelOptions({fuel:'E10',liters:40,cons:6.2,range:'',reserve:30,mode:'soon'});
 const a=dated(1,{services:['Eau']}),b=dated(2),c=dated(3,{updated:'2026-08-15T10:00:00Z'});
 const view=(rows,services=[])=>m.guidanceFuelFilter(rows,{...options,services},stamp,stamp).rows;
 assert.equal(view([a,c])[0].tieText,'');assert.equal(view([a,b,c])[0].tieText,'2 ex æquo par critère');
 assert.equal(view([a,b,c],['Eau'])[0].tieText,'');
});
