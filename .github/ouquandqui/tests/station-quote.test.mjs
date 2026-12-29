import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const part of ['STATION QUOTE','STATION PAGINATION']){
 vm.runInContext(source.split('// BEGIN '+part+' MODEL')[1].split('// END '+part+' MODEL')[0],m);
}
const base={distance:104000,duration:3900};
const via={distance:110000,duration:4380};
const s={price:1.75,extraKm:2,extraMin:5,real:70.217,distanceFromStart:20,accessSeconds:1200};
const access={source:'route',km:26,seconds:1500};
const quote=(v=via,st=s,a=access)=>m.stationFinalQuote(base,v,st,a,40,6.2);
const window={mode:'soon',valid:true,min:0,max:104};
const blocked=(q,limits={},w=window,range)=>Array.from(m.stationQuoteLimits(q,w,limits,range!==undefined,range));
test('le sous-total suit le trajet complet, séparé du carburant du trajet de référence',()=>{
 const q=quote();
 assert.equal(q.meters,6000);assert.equal(q.seconds,480);
 assert.equal(q.purchase,70);assert.ok(Math.abs(q.detourFuelCost-.651)<1e-10);
 assert.equal(q.real.toFixed(2),'70.65');assert.equal(q.updated,true);
 assert.equal(q.km,26);assert.equal(q.arrival,1500);assert.equal(s.real,70.217);
});
test('les seuils portent sur les chiffres non arrondis, limites comprises',()=>{
 assert.deepEqual(blocked(quote(),{km:6,min:8}),[]);
 assert.deepEqual(blocked(quote({distance:110000.1,duration:4380.01}),{km:6,min:8}),['km','min']);
 assert.deepEqual(blocked(quote(base),{km:0,min:0}),[]);
});
test('gain de distance ou de temps, sans prix de détour nul ni limite réputée tenue',()=>{
 for(const r of [{...via,distance:103999.999},{...via,duration:3899.99}]){
  const q=quote(r);assert.equal(q.different,true);
  assert.equal(q.detourFuelCost,null);assert.equal(q.real,null);
  assert.deepEqual(blocked(q,{min:99}),['incomparable']);
 }
 const noise=quote({distance:104000-1e-7,duration:3900-1e-7});
 assert.equal(noise.different,false);assert.equal(noise.real,70);
});
test('un autre tracé de même distance reste hors classement',()=>{
 const q=quote(base,{...s,variant:{state:'changed'}});
 assert.equal(q.different,true);assert.equal(q.real,null);
 assert.deepEqual(blocked(q,{km:0}),['incomparable']);
});
test('accès manquant, comparatif ou invalide, aucun substitut pour un filtre strict',()=>{
 for(const a of [null,{...access,source:'comparison'},{...access,km:NaN},{...access,seconds:null}]){
  const q=quote(via,s,a);
  assert.equal(q.known,false);assert.equal(q.km,null);assert.equal(q.arrival,null);
  assert.deepEqual(blocked(q),[]);
  assert.deepEqual(blocked(q,{km:7}),['access']);
  assert.deepEqual(blocked(q,{},window,{valid:true,useful:32}),['access']);
  assert.deepEqual(blocked(q,{},{...window,mode:'near'}),['access']);
 }
});
test('la réserve reste applicable avec ou sans tranche kilométrique',()=>{
 const q=quote();
 assert.deepEqual(blocked(q,{},window,null),['range']);
 assert.deepEqual(blocked(q,{},window,{valid:true,useful:26}),[]);
 assert.deepEqual(blocked(q,{},{...window,mode:'around',min:27},{valid:true,useful:25}),['window','range']);
 assert.deepEqual(blocked(q,{},null),['incomplete']);
});
test('le calcul refuse les données non numériques ou les prix absents',()=>{
 for(const n of [null,'',NaN,Infinity,-1]){
  assert.equal(quote({...via,distance:n}),null);assert.equal(quote(via,{...s,price:n}),null);
 }
 assert.equal(quote(via,{...s,price:0}),null);
 assert.deepEqual(blocked(null),['incomplete']);
});
test('aucune divergence artificielle sur un calcul identique',()=>{
 const q=quote({distance:106000,duration:4200},s,{source:'route',km:20,seconds:1200});
 assert.equal(q.updated,false);assert.equal(q.different,false);
});
test('numéros uniques après la sortie du classement et la comparaison suivante',()=>{
 const queue=[{id:'A'},{id:'B'},{id:'C'}];
 const state={queue,cursor:2,results:[{id:'B',number:2}],outside:0,rejected:1,reclassified:1,window};
 const next=m.commitStationPage(state,[queue[2]],[{...s,id:'C',purchase:70,detourFuelCost:.217}]);
 assert.deepEqual(Array.from(next.results,x=>x.number),[2,3]);assert.equal(next.cursor,3);
});
