import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
const m=vm.createContext({});
for(const key of ['STATION HOURS MODEL','PRICE FRESHNESS MODEL','STATION FUELS MODEL','STOP VERIFICATION MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const now=Date.parse('2026-09-17T10:00:00Z');
const old='2026-09-17T08:30:00Z',recent='2026-09-17T09:30:00Z';
const station=Object.freeze({id:'101',fuel:'E10',price:1.75,updated:old,lat:45,lon:5.003,postalCode:'38000',
 accessSeconds:1,hours:null,automate:'Oui',services:['Eau'],receivedAt:new Date(now-3000).toISOString()});
const stop=Object.freeze({station,terms:{criteria:{services:['Eau']}},accessSeconds:1200});
const fresh=(price=1.692,updated=recent,extra={})=>({...station,receivedAt:new Date(now).toISOString(),
 quotes:m.stationQuotes({e10_prix:price,e10_maj:updated}),...extra});
const record=(s,prior=null,state='verified')=>m.stopVerificationRecord(station,prior,state,s);
const view=(r,strict=false,t=now,point=stop)=>m.stopVerificationResult(point,r,strict,t,t);
test('CAL-06 • comparer au millième et conserver la fiche initiale',()=>{
 for(const [price,delta] of [[1.75,0],[1.749,-1],[1.751,1],[1.692,-58]]){
  const v=view(record(fresh(price)));assert.equal(v.delta,delta);assert.ok(v.eligible);
  assert.equal(v.active.price,price);assert.equal(station.price,1.75);assert.equal(station.updated,old);
 }
});
test('ARR-04 • arrivée d’après la durée de la route confirmée',()=>{
 assert.equal(view(record(fresh())).opening.arrival,now+1200000);
 const v=view(record(fresh()),true,now,{...stop,accessSeconds:null});
 assert.equal(v.opening.state,'unknown');assert.equal(v.eligible,false);
});
test('FIC-03 • les horaires incomplets restent incompatibles avec une exigence stricte',()=>{
 const r=record(fresh(1.71,recent,{automate:null}));
 assert.equal(view(r).changedHours,true);assert.equal(view(r).eligible,true);
 assert.equal(view(r,true).eligible,false);assert.equal(view(r,true).opening.state,'unknown');
});
test('FIC-04 • un seul service absent suffit à suspendre la reprise du tarif',()=>{
 const r=record(fresh(1.66,recent,{services:['Eau','Lavage']}));
 const v=view(r,false,now,{...stop,terms:{criteria:{services:['Eau','Toilettes']}}});
 assert.deepEqual([...v.missing],['Toilettes']);assert.ok(v.blocked);assert.equal(v.eligible,false);
});
test('STA-09 • les ruptures prévalent sur une valeur de prix résiduelle',()=>{
 for(const type of ['temporaire','définitive','autre']){
  const s=fresh();s.quotes=m.stationQuotes({e10_prix:1.1,e10_maj:recent,e10_rupture_type:type});
  const v=view(record(s));assert.ok(v.outage&&v.blocked);assert.equal(v.eligible,false);
  assert.equal(v.active.price,null);assert.equal(v.delta,null);
 }
});
test('T14 • prix nul, illisible, daté dans le futur ou sans date',()=>{
 for(const s of [fresh(null),fresh(0),fresh(1.3,null),fresh('abc'),fresh(1.27,'2026-09-18T07:00:00Z')]){
  const v=view(record(s));assert.equal(v.eligible,false);assert.equal(v.delta,null);
 }
});
test('FIC-07 • une hausse antidatée ou contradictoire ne devient pas un prix de référence',()=>{
 for(const time of [old,'2026-09-16T08:30:00Z']){
  const v=view(record(fresh(1.92,time)));assert.ok(v.refused);assert.equal(v.eligible,false);
 }
 assert.equal(view(record(fresh(1.75,old))).eligible,true);
});
test('FIC-07 • la dernière déclaration fait foi après plusieurs contrôles',()=>{
 const v1=record(fresh());const v2=record(null,v1,'failed');
 assert.equal(view(record(fresh(1.77,recent),v2)).eligible,false);
 assert.equal(view(record(fresh(1.75,old),v2)).eligible,false);
 assert.equal(view(record(fresh(1.72,'2026-09-17T09:45:00Z'),v2)).eligible,true);
});
test('STA-09 • la date de réception ne rajeunit pas une déclaration',()=>{
 const r=record(fresh());const boundary=Date.parse(recent)+7*86400000;
 assert.ok(view(r,false,boundary).eligible);assert.equal(view(r,false,boundary+1).eligible,false);
});
test('FIC-08 • une réponse incomplète ne rétablit jamais les informations de départ',()=>{
 for(const state of ['failed','ambiguous','absent','unlocated','moved']){
  const v=view(record(null,null,state));assert.equal(v.active.price,null);assert.equal(v.eligible,false);
  assert.equal(v.active.automate,null);assert.equal(v.opening.state,'unknown');
 }
});
test('FIC-05 • un déplacement reste signalé après une panne',()=>{
 const r=record(null,null,'moved');const v=view(record(null,r,'failed'),false,now,{...stop,terms:{}});
 assert.ok(v.blocked);assert.equal(v.eligible,false);
 assert.equal(view(record(fresh(),r)).blocked,false);
});
test('STA-09 • une panne ne lève pas une rupture déclarée',()=>{
 const s=fresh();s.quotes=m.stationQuotes({carburants_indisponibles:['E10']});
 assert.ok(view(record(null,record(s),'failed')).outage);
 for(const x of [fresh(null),fresh(1.33,old),fresh(1.14,'2026-09-01T10:00:00Z'),fresh(1.31,null)]){
  const v=view(record(x,record(s)));assert.ok(v.outage&&v.blocked);assert.equal(v.eligible,false);
 }
 assert.equal(view(record(fresh(),record(s))).outage,false);
});
