import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
const m=vm.createContext({});
vm.runInContext(source.split('\n').find(line=>line.startsWith('function multiNear(')),m);
for(const key of ['PAUSED STATION MODEL','SAVED STATION MODEL','PRICE FRESHNESS MODEL','STATION FUELS MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const anchor=Object.freeze({id:'202',address:'Rue du test',lat:45,lon:5,city:'A'});
const row=Object.freeze({id:202,geom:{lat:45,lon:5},e10_prix:1.55,e10_maj:'2026-09-17T09:00:00Z'});
const look=(r=row,s=anchor)=>m.savedStationLookup({results:[r],total_count:1},s);
const read=data=>m.savedStationLookup(data,anchor).state;
const book={stations:[anchor],addresses:[{id:'one',stationId:'202',value:'Place',name:'Ma pause',place:{source:'dgccrf',lat:46,lon:5}}]};
test('FIC-05 • un favori se lit sans reprendre le prix ou la fiche antérieure',()=>{
 const s=m.savedStationAnchor({...book,stations:[{...anchor,price:8,quotes:[1],receivedAt:1}]},'202');
 assert.deepEqual({...s},anchor);assert.equal(m.savedStationAnchor(book,'303'),null);
});
test('FIC-05 • le carnet conserve son propre lieu même si le favori est homonyme',()=>{
 const a=m.savedStationAnchor(book,'202','one');assert.equal(a.address,'Place');assert.equal(a.lat,46);
 assert.equal(look(row,a).state,'moved');assert.equal(m.savedStationAnchor(book,'303','one'),null);
});
test('FIC-06 • seules les références publiques sont interrogées',()=>{
 for(const id of ['','0','-1','1.1','001','202 ','202 ou 203','4,85','0123456789012345','22\n'])
  assert.equal(m.savedStationKey({...anchor,id}),null);
 assert.equal(m.savedStationKey(anchor),'202');
});
test('FIC-06 • lieu absent, saisi ou issu du géocodage conservé localement',()=>{
 for(const place of [null,{lat:45,lon:5,source:'ign'},{source:'osm',lat:45,lon:5}]){
  const a=m.savedStationAnchor({addresses:[{...book.addresses[0],place}]},'202','one');
  assert.equal(m.savedStationKey(a),null);assert.equal(look(row,a).state,'local');
 }
});
test('FIC-08 • une réponse vide se distingue d’une réponse incomplète',()=>{
 for(const total_count of [undefined,0,'0'])assert.equal(read({results:[],total_count}),'absent');
 for(const d of [null,{},[],{results:{}},{results:[],total_count:1},{results:[null]}])assert.equal(read(d),'ambiguous');
});
test('FIC-08 • même une ligne unique exige un identifiant unique',()=>{
 for(const d of [{results:[row,row]},{results:[row],total_count:2},{results:[row],total_count:0},{results:[{...row,id:'203'}]}])
  assert.equal(read(d),'ambiguous');
 assert.equal(read({results:[row],total_count:'1'}),'verified');
});
test('FIC-05 • formats de coordonnées DGCCRF, ordre et décimales',()=>{
 for(const geom of [[45,5],{lat:45,lon:5},{coordinates:[5,45]},{lat:'45.000',lon:'5.0'}])
  assert.equal(look({...row,geom}).state,'verified');
 assert.equal(look({...row,geom:[5,45]}).state,'moved');
});
test('FIC-05 • rejet des conversions permissives et des positions non finies',()=>{
 for(const geom of [false,null,{},[],[null,5],[45,true],['',5],[' 45',5],[45,NaN],[Infinity,0],[90.1,4],[32,-181],{coordinates:[5]}])
  assert.equal(look({...row,geom}).state,'unlocated');
});
test('FIC-05 • tolérance métrique commune au guidage sans changement de lieu',()=>{
 assert.equal(look({...row,geom:[45.000008,5]}).state,'verified');
 const other=look({...row,geom:[45.00001,5]});assert.equal(other.state,'moved');assert.equal(other.row,undefined);
 assert.equal(anchor.lat,45);
});
test('STA-09 • une rupture prévaut sur le montant encore présent',()=>{
 for(const fields of [{e10_rupture_type:'temporaire'},{e10_rupture_debut:row.e10_maj},{carburants_indisponibles:['E10']}]){
  const q=m.stationQuotes(look({...row,...fields}).row).find(q=>q.fuel==='E10');
  assert.ok(q.outage);assert.equal(q.price,null);
 }
});
test('FIC-07 • l’heure de consultation ne remplace pas celle du prix',()=>{
 const q=m.stationQuotes(look().row).find(q=>q.fuel==='E10');
 for(const [day,state] of [[17,'recent'],[20,'warning'],[25,'old']]){
  const t='2026-09-'+day+'T10:00:00Z';assert.equal(m.stationQuoteStatus(q,t,Date.parse(t)),state);
 }
});
test('STA-09 • tarif manquant, nul, illisible ou sans date',()=>{
 for(const [price,state] of [[null,'missing'],[0,'invalid'],['1.6 €','invalid'],[1.65,'undated']]){
  const q=m.stationQuotes({...row,e10_prix:price,e10_maj:null}).find(q=>q.fuel==='E10');
  assert.equal(m.stationQuoteStatus(q,null),state);
 }
});
