import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['STATION WINDOW MODEL','PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const at=Date.parse('2026-09-17T10:00:00Z');
const options=m.guidanceFuelOptions({fuel:'E10',liters:40,cons:6.2,range:'',reserve:30,mode:'soon'});
const base={distance:24000,duration:1234,legs:[{distance:24000,duration:1234}]};
const original={id:'A',insertion:1,price:1.55,services:['Eau'],updated:'2026-09-17T09:00:00Z'};
const score=(d,t,s=original)=>m.guidanceFuelScore(s,{distance:base.distance+d,duration:base.duration+t,legs:[{distance:1200,duration:42},{distance:22800+d,duration:1192+t}]},base,options);
const filter=(rows,opts={})=>m.guidanceFuelFilter(rows,{...options,...opts},at,at);
const ids=rows=>Array.from(rows,s=>s.id);
const other=score(-500,45),normal=score(600,60,{...original,id:'B',price:1.7});
test('CAL-04 • la tolérance est bornée à 2 mètres et 2 secondes',()=>{
 const r=score(-2,-2);assert.equal(r.variant,undefined);assert.equal(r.real,r.purchase);
 for(const [d,t] of [[-2.001,0],[10,-2.001],[-3,-4]]){
  const row=score(d,t);
  assert.ok(Math.abs(row.variant.meters-d)<1e-8&&Math.abs(row.variant.seconds-t)<1e-8);
  assert.equal(row.purchase,62);
  for(const key of ['real','detourFuelCost','extraKm','extraMin'])assert.equal(row[key],null);
 }
});
test('T19 • temps gagné et distance ajoutée, deux écarts distincts',()=>{
 assert.equal(m.guidanceVariantDelta(score(1230,-70).variant),'+1,23 km · −1 min 10 s');
 assert.equal(m.guidanceVariantDelta(other.variant),'−500 m · +45 s');
 assert.equal(m.guidanceVariantDelta(score(0,-15).variant),'0 m · −15 s');
});
test('T19 • une route différente reste après les stations classées dans les deux sens',()=>{
 const r=filter([other,normal]);assert.deepEqual(ids(r.rows),['B','A']);
 assert.equal(r.rows[1].badges.length,0);assert.equal(r.rows[0].badges.length,3);
 for(const key of ['price','extraMin','real','distanceFromStart'])for(const descending of [false,true])
  assert.deepEqual(ids(m.guidanceFuelOrder([other,normal],{key,descending})),['B','A']);
});
test('T19 • même une seule alternative reste hors palmarès',()=>{
 const r=filter([other]);assert.equal(r.rows.length,1);assert.equal(r.rows[0].badges.length,0);
 assert.equal(r.rows[0].tieText,'');
});
test('CAL-04 • chaque limite facultative exclut un trajet non comparable',()=>{
 for(const key of ['maxKm','maxMin'])for(const value of [0,99]){
  const r=filter([other],{[key]:value});assert.equal(r.rows.length,0);assert.equal(r.excluded.variant,1);
 }
});
test('STA • les critères et la validité des prix restent obligatoires',()=>{
 assert.equal(filter([other],{services:['Café']}).excluded.services,1);
 assert.equal(filter([other],{range:1,onlyRange:true,reserve:0}).excluded.range,1);
 assert.equal(filter([{...other,updated:null}]).excluded.price,1);
 assert.equal(m.guidanceFuelFilter([other],options,at,at+300001).rows.length,0);
});
test('T19 • une nouvelle vérification retire les anciens montants et badges',()=>{
 const b=score(50,-30,{...normal,badges:['Pompe'],tieText:'ex æquo'});
 assert.equal(b.real,null);assert.equal(b.badges,undefined);assert.equal(b.tieText,undefined);
 const c=score(50,5,b);assert.equal(c.variant,undefined);assert.ok(c.real>c.purchase);
 assert.match(m.guidanceFuelRevision(normal,b,{},{}),/Autre trajet/);
 assert.match(m.guidanceFuelRevision(b,c,{},{}),/de nouveau comparable/);
 assert.match(m.guidanceFuelRevision(b,score(50,-40,b),{},{}),/Écart/);
 assert.equal(m.guidanceFuelRevision(b,b,{},{}),'');
});
test('CAL-03 • même contrôle des centimes dans le classement et à la confirmation',()=>{
 assert.match(m.guidanceFuelRevision({...normal,real:1.004},{...normal,real:1.005},{},{}),/coût/);
 assert.equal(m.guidanceFuelRevision({...normal,real:1.005},{...normal,real:1.006},{},{}),'');
});
test('CAL-04 • une durée ou distance de référence manquante ne devient jamais un gain',()=>{
 for(const value of [null,NaN,-1,'1500'])for(const key of ['distance','duration'])
  assert.throws(()=>m.guidanceFuelScore(original,{...base,legs:[]},{...base,[key]:value},options),/non vérifiable/);
});
test('CAL-04 • les tronçons doivent confirmer les deux totaux avant toute proposition',()=>{
 const via={distance:23000,duration:1200,legs:[{distance:1000,duration:100},{distance:22000,duration:1100}]};
 const compare=(v,b=base)=>m.guidanceFuelScore(original,v,b,options);
 assert.ok(compare(via).variant);
 for(const legs of [via.legs.slice(0,1),[via.legs[0],{distance:23000,duration:1100}],
  [via.legs[0],{distance:22000,duration:1150}],[via.legs[0],{distance:22000,duration:null}]])
  assert.equal(compare({...via,legs}),null);
 assert.equal(compare(via,{...base,legs:[]}),null);
 assert.equal(compare(via,{...base,duration:1400}),null);
});
