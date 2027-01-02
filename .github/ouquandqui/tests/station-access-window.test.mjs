import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['STATION WINDOW MODEL','PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);

const stamp=Date.parse('2026-09-17T10:00:00Z');
const base={route:{distance:200000},model:{ends:[{roadMeters:105000},{roadMeters:95000}]}};
const around=m.guidanceFuelOptions({fuel:'E10',liters:40,cons:6.2,range:'',reserve:30,mode:'around',target:100,tolerance:20});
const near={...around,mode:'near',near:50};
const soon={...around,mode:'soon'};
const zone=(o,b=base,replacing=false)=>m.guidanceFuelWindow(o,b,replacing);
const row=(distanceFromStart,price=1.6)=>({id:String(distanceFromStart),distanceFromStart,progress:100,real:price*40,price,extraMin:10,extraKm:5,updated:'2026-09-17T09:00:00Z',services:[]});
const filter=(rows,options=around,window=zone(options))=>m.guidanceFuelFilter(rows,options,stamp,stamp,window);
const ids=r=>Array.from(r.rows,s=>s.id);
test('T11 et T12 • repère à 100 km, pompe à 130 ou 150 km, bornes inclusives avant arrondi',()=>{
 const r=filter([row(79.9999),row(80),row(120),row(120.0001),row(130,1.1),row(150,1.2)]);
 assert.deepEqual(ids(r),['80','120']);assert.equal(r.excluded.early,1);assert.equal(r.excluded.late,3);
 for(const s of r.rows)assert.deepEqual(Array.from(s.badges),['Compromis','Pompe','Rapide']);
});
test('les centièmes affichés ne décident pas des seuils, y compris en fractions décimales',()=>{
 const opts={...around,target:.8,tolerance:.1};
 assert.deepEqual(ids(filter([row(.7),row(.6999999),row(.9000001),row(.9)],opts)),['0.7','0.9']);
 assert.deepEqual(ids(filter([row(.3),row(.3000001)],{...around,target:.2,tolerance:.1})),['0.3']);
});
test('limite proche, portées et détour restent indépendants',()=>{
 const rows=[row(50),row(50.001),row(40),{...row(45),extraKm:9}];
 const r=filter(rows,{...near,maxKm:6,range:69,reserve:20,onlyRange:true});
 assert.deepEqual(ids(r),['40']);assert.equal(r.excluded.range,1);assert.equal(r.excluded.late,1);assert.equal(r.excluded.detour,1);
 assert.equal(filter([{...row(40),extraKm:null}],{...near,maxKm:2}).excluded.detour,1);
});
test('les étapes en amont font partie de la distance jusqu’à la pompe',()=>{
 const s={...row(0),insertion:2},a={distance:190000,duration:9000};
 const access=m.guidanceFuelScore(s,{distance:201000,duration:9700,legs:[{distance:75000,duration:3000},{distance:48000,duration:2300}]},a,around);
 assert.equal(access.distanceFromStart,123);assert.equal(filter([access]).excluded.late,1);
});
test('une limite d’étape plus courte au nouveau relevé est appliquée même si la position projetée reste valide',()=>{
 const s=row(111);
 assert.equal(filter([s]).rows.length,1);
 const w=zone(around,base,true);assert.equal(w.max,105);
 assert.equal(filter([s],around,w).excluded.late,1);
 const f={options:near,replacing:true,baseline:base,window:zone(near,base,true),rows:[row(55)]};
 assert.equal(m.guidanceFuelExpansion(f).max,55);
});
test('distance absente, négative, texte et borne indisponible ne satisfont aucun filtre strict',()=>{
 for(const bad of [NaN,Infinity,-1,null,undefined,'80']){
  assert.equal(filter([row(bad)]).excluded.unverified,1);
  assert.equal(filter([row(85)],around,{...zone(around),max:bad}).rows.length,0);
 }
 for(const w of [null,{valid:false},zone(near),{...zone(around),limit:104}])
  assert.equal(filter([row(100)],around,w).rows.length,0);
});
test('au plus tôt ne reçoit pas de plafond implicite et reste classé par accès',()=>{
 const r=filter([row(156,1.1),row(13,1.5),row(206,1.4),row(0,1.7)],soon);
 assert.deepEqual(ids(r),['0','13','156','206']);
});
test('une zone datée reste attachée aux anciens résultats et un accès retiré ne réapparaît pas',()=>{
 const f={origin:{at:stamp},options:around,window:zone(around),rows:[row(100),row(150),{...row(90),accessRevoked:true}]};
 const before=structuredClone(f);
 assert.deepEqual(ids(m.guidanceFuelResultsFor(f,f.rows,stamp)),['100']);
 assert.equal(m.guidanceFuelResultsFor(f,f.rows,stamp+300001).rows.length,0);
 assert.deepEqual(structuredClone(f),before);
});
test('l’extension suggérée respecte le pas du champ, la limite de l’étape et ne lance aucune recherche',()=>{
 const f={options:around,baseline:base,window:zone(around),rows:[row(120.001),row(58),row(148)]};
 const before=structuredClone(f);
 const a=m.guidanceFuelExpansion(f);assert.equal(a.value,20.1);assert.equal(a.max,120.1);assert.deepEqual(structuredClone(f),before);
 const b={...near,near:110};
 assert.equal(m.guidanceFuelExpansion({...f,options:b,replacing:true,window:zone(b,base,true)}),null);
});
