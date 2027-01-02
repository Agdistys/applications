import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['STATION HOURS MODEL','PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const at=Date.parse('2026-09-17T10:00:00Z');
const options=m.guidanceFuelOptions({fuel:'E10',liters:40,cons:6.2,range:'',reserve:30,mode:'soon',opening:'compatible',services:['Eau']});
const A=Object.freeze({id:'A',lat:45,lon:5,postalCode:'38000',price:1.75,updated:'2026-09-17T09:00:00Z',
 distanceFromStart:5,accessSeconds:300,extraKm:1,extraMin:5,real:70,automate:'Oui',services:Object.freeze(['Eau'])});
const B=Object.freeze({...A,id:'B',automate:null,services:Object.freeze([]),price:1.12,real:45});
const C=Object.freeze({...B,id:'C',automate:'Oui',services:Object.freeze(['Air'])});
const result=(rows,opts={},time=at,zone=null)=>m.guidanceFuelFilter(rows,{...options,...opts},at,time,zone);
const pending=r=>Array.from(r.review,v=>v.station.id);
const ranked=r=>Array.from(r.rows,s=>s.id);
function neither(r){assert.deepEqual(pending(r),[]);assert.deepEqual(ranked(r),[])}
test('STA-10 • une seule fiche par station, aucun badge ni changement de rang',()=>{
 const r=result([A,B,C]);
 assert.deepEqual(ranked(r),['A']);assert.deepEqual(pending(r),['B','C']);
 assert.equal(r.rows[0].badges.length,3);assert.equal(r.excluded.services,2);
 assert.equal(r.review[0].checkHours,true);assert.equal(r.review[0].serviceReason,'unknown');
 assert.equal(r.review[1].serviceReason,'undeclared');assert.deepEqual(Array.from(r.review[1].missing),['Eau']);
 assert.ok(r.review.every(row=>!row.station.badges&&row.originAt===at&&row.fuel==='E10'));
});
test('STA-10 • une pause inconnue ne donne aucune heure certaine',()=>{
 const s={...A,pausesUnknown:true};
 assert.equal(result([s]).review[0].checkHours,true);
 assert.deepEqual(ranked(result([s],{opening:'all'})),['A']);
});
test('STA-10 • une fermeture connue reste hors des deux listes',()=>{
 const s={...B,automate:'Non',hours:{jour:[{'@id':'3','@ferme':'1'},{'@id':'4','@ferme':'1'}]}};
 neither(result([s]));neither(result([s],{opening:'unknown'}));neither(result([B],{opening:'outside'}));
 assert.deepEqual(pending(result([s],{opening:'outside'})),['B']);
});
test('STA-05 • un accès révoqué ou non mesuré reste exclu',()=>{
 neither(result([{...B,accessRevoked:true}]));
 for(const n of [null,NaN,'5',-1,Infinity])neither(result([{...B,distanceFromStart:n}]));
});
test('STA-10 • une prestation manquante ne contourne jamais la limite de détour',()=>{
 for(const v of [0,.9])neither(result([B],{maxKm:v}));
 for(const v of [null,-1,NaN,Infinity,'0'])neither(result([{...B,extraMin:v}],{maxMin:5}));
 assert.deepEqual(pending(result([B],{maxMin:5,maxKm:1})),['B']);
});
test('STA-10 • portée stricte malgré un service inconnu',()=>{
 const opts={range:15,reserve:10,onlyRange:true};
 assert.deepEqual(pending(result([B],opts)),['B']);
 for(const range of [14.999,null,0])neither(result([B],{...opts,range}));
});
test('STA-09 • date absente, future ou trop ancienne, aucune fiche',()=>{
 for(const updated of ['2026-09-10T09:59:59Z','2026-09-17T10:00:01Z',null,'','2026'])neither(result([{...C,updated}]));
});
test('STA-06 • relevé périmé, horloge incohérente et limite exacte',()=>{
 for(const t of [NaN,at-1,at+300001])neither(result([A,B],{},t));
 assert.deepEqual(pending(result([B],{},at+300000)),['B']);
});
test('STA-02 • conserver la zone et la borne de remplacement',()=>{
 const z={valid:true,mode:'near',min:0,max:5,length:10,limit:5};
 assert.deepEqual(pending(result([B],{mode:'near'},at,z)),['B']);
 for(const window of [{...z,limit:4},{...z,max:4.999},{...z,valid:false},null])neither(result([B],{mode:'near'},at,window));
});
test('STA-10 • autre trajet ou retour en arrière sans classement caché',()=>{
 const s={...C,variant:{},approach:'uturn'};
 neither(result([s],{maxMin:200}));
 const r=result([s]);assert.deepEqual(pending(r),['C']);assert.deepEqual(ranked(r),[]);
 assert.equal(r.review[0].station.approach,'uturn');
});
