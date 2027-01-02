import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const s=fs.readFileSync('../../ouquandqui/app.js','utf8');
const c=vm.createContext({URL,fmt:(n,d)=>n.toFixed(d)});
for(const k of ['STATION HOURS','PRICE FRESHNESS','STATION FUELS','STOP VERIFICATION','MULTI STOP'])
 vm.runInContext(s.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],c);
vm.runInContext('function geomPoint'+s.split('function geomPoint')[1].split('function stationFrom')[0],c);
vm.runInContext('function stopProblem'+s.split('function stopProblem')[1].split('function renderStopVerification')[0].split('function updateStopPriceControls')[0],c);
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
const time='2026-09-17T10:00:00.000Z',now=Date.parse(time);
function plan(count=2){
 const nodes=[{id:'start',kind:'start',name:'A',point:[45,5]}];
 for(let i=101;i<101+count;i++){
  const r=row(i);nodes.push({id:'station:'+i,kind:'station',name:r.adresse,point:r.geom,price:r.e10_prix,
   liters:10,pause:5,updated:r.e10_maj,receivedAt:'2026-09-17T09:00:00Z'});
 }
 nodes.push({id:'end',kind:'end',name:'B',point:[45.005,5.005]});
 const n=nodes.length-1;
 return c.multiValidatePlan({version:1,id:'test',name:'Essai',calculatedAt:'2026-09-17T09:00:00Z',savedAt:null,fuel:'E10',nodes,
  inputs:{cons:6.2,initial:20,capacity:60,reserve:30,referencePrice:1.55},routing:{provider:'osrm',vehicle:{type:'car'},optimization:'fastest',avoid:[]},
  reference:{distance:800,duration:80},meeting:null,route:{distance:n*320,duration:n*32,
   legs:Array.from({length:n},()=>({distance:320,duration:32})),geometry:{type:'LineString',coordinates:nodes.map(n=>[...n.point].reverse())},resourceVersion:null}});
}
function propose(p=plan(),patches=[],required=[]){
 const rows=p.nodes.slice(1,-1).map((n,i)=>{
  const raw=patches[i]===null?null:fresh(101+i,patches[i]);
  const r=raw?c.multiOpeningRecord(replyFor(raw),n,time):{id:n.id,checkedAt:time,status:'unavailable',details:null,reason:'Inconnu'};
  return c.multiPumpRecord(p,n,r,raw,patches[i]===null&&i===1);
 });
 return c.multiOpeningProposal(p,rows,time,required);
}
const view=(p,t=now,history=false)=>c.multiPumpSummary(p,t,history);
const inspect=p=>c.multiRangeReview(p);
function path(km=[100,120,60],inputs={},buy=[6,4]){
 const p=plan(km.length-1);
 p.inputs={...p.inputs,initial:9,cons:6,capacity:45,...inputs};
 p.nodes.slice(1,-1).forEach((n,i)=>n.liters=buy[i]??null);
 p.route.legs=km.map(d=>({distance:d*1000,duration:d*30}));
 p.route.distance=km.reduce((s,d)=>s+d*1000,0);p.route.duration=km.reduce((s,d)=>s+d*30,0);
 return c.multiValidatePlan(p);
}
const adjust=(p,buy,patch={})=>c.multiRangeChange(p,{initial:p.inputs.initial,capacity:p.inputs.capacity,reserve:p.inputs.reserve,...patch},buy,'nouveau');
test('AUT-02 • 9 L à 6 L/100 km, portée 150 km et marge de 30 km',()=>{
 const p=path(),v=inspect(p);assert.equal(v.rangeKm,150);assert.equal(v.usable,120);
 assert.equal(v.stops[0].arrival,3);assert.equal(v.stops[0].suggestion,6);
 assert.equal(v.blocked,false);assert.equal(v.attention.kind,'limit');assert.equal(v.attention.index,2);
});
test('AUT-04 • 110 km routiers et seulement 100 km avant réserve',()=>{
 const v=inspect(path([110,20,20],{initial:7.8}));assert.equal(v.usable,100);
 assert.equal(v.attention.index,1);assert.equal(v.attention.kind,'reserve');assert.equal(v.blocked,false);
});
test('ARR-06 • impossibilité avant le premier achat, même si 40 L sont prévus',()=>{
 const v=inspect(path([100,40,50],{initial:4},[40,0]));assert.ok(v.blocked);
 assert.equal(v.attention.previous,0);assert.equal(v.stops[0].arrival,null);assert.equal(v.stops[0].suggestion,null);
});
test('T27 • niveau inconnu, capacité inconnue et quantité inconnue',()=>{
 for(const patch of [{initial:null},{capacity:null}]){
  const v=inspect(path(undefined,patch));assert.equal(v.usable,null);assert.equal(v.stops[0].suggestion,null);
  assert.equal(v.attention.kind,'unknown');assert.equal(v.blocked,false);
 }
 const blank=inspect(path(undefined,{},[null,1]));assert.equal(blank.attention.kind,'purchase');
 assert.equal(blank.stops[0].suggestion,6);assert.equal(blank.stops[1].suggestion,null);
 assert.equal(inspect(path(undefined,{},[0,1])).attention.kind,'unreachable');
});
test('AUT-03 • les volumes ne peuvent pas dépasser le réservoir',()=>{
 const v=inspect(path(undefined,{},[43,0]));assert.equal(v.stops[0].space,42);assert.equal(v.stops[0].overflow,true);
 assert.equal(v.attention.kind,'overflow');assert.equal(v.stops[1].suggestion,null);
 assert.equal(inspect(path(undefined,{initial:null},[47,1])).blocked,true);
});
test('ARR-06 • arrondi supérieur et achat nul si le niveau suffit',()=>{
 const v=inspect(path([90,122,5],{initial:9.55}));assert.equal(v.stops[0].suggestion,5);
 assert.equal(v.stops[1].suggestion,0);
 assert.equal(inspect(path([90,122,5],{initial:9.52})).stops[0].suggestion,5);
 assert.equal(inspect(path([90,122,5],{initial:9.51})).stops[0].suggestion,5.1);
});
test('AUT-03 • ne pas arrondir au-delà de la place disponible',()=>{
 const v=inspect(path([90,120,5],{initial:8.43,capacity:9}));assert.equal(v.stops[0].suggestion,null);
 assert.equal(v.stops[0].tooFar,false);assert.equal(inspect(path([90,121,5],{initial:8.43,capacity:9})).stops[0].tooFar,true);
});
test('ARR-06 • une rencontre intermédiaire ne permet pas de faire le plein',()=>{
 const p=path();p.nodes.splice(2,0,{kind:'pickup',name:'A'},{kind:'dropoff',name:'B'});
 p.route.legs.splice(1,1,{distance:50000,duration:1},{distance:50000,duration:1},{distance:20000,duration:1});
 const v=inspect(p);assert.equal(v.stops.length,2);assert.equal(v.stops[0].end,4);assert.equal(v.stops[0].km,120);
 assert.equal(v.stops[0].suggestion,6);assert.equal(v.stops[1].end,5);
});
test('ARR-06 • trois arrêts, correction locale sans modifier la référence',()=>{
 const p=path([100,120,60,90],{},[3,3,6]),copy=JSON.stringify(p),v=inspect(p);
 assert.ok(v.blocked);assert.equal(v.attention.previous,1);assert.equal(v.attention.index,2);
 const next=adjust(p,[7,4,6]);assert.equal(inspect(next).blocked,false);assert.equal(JSON.stringify(p),copy);
 assert.deepEqual(next.route,p.route);assert.equal(next.calculatedAt,p.calculatedAt);assert.equal(next.budget,null);assert.equal(next.sharing,null);
});
test('STA-09 • les informations datées et la rupture restent liées aux points',()=>{
 const p=propose(plan(),[{e10_rupture_type:'temporaire'},{}],['Eau']),next=adjust(p,[0,3.8]);
 assert.deepEqual(next.stationChecks,p.stationChecks);assert.equal(view(next).blocked.length,1);
 assert.equal(next.nodes[2].pause,p.nodes[2].pause);assert.equal(next.inputs.referencePrice,p.inputs.referencePrice);
});
test('T18 • contrôle des distances de toutes les étapes à la demande du GPS',()=>{
 const p=path(),r=structuredClone(p.route);assert.equal(c.multiRangeConsistent(p,r),true);
 r.legs[0].distance+=.2;r.legs[1].distance-=.2;assert.equal(c.multiRangeConsistent(p,r),true);
 r.legs[0].distance+=1;assert.equal(c.multiRangeConsistent(p,r),false);
 assert.equal(c.multiRangeConsistent(p,{legs:[]}),false);r.legs[1].distance=NaN;assert.equal(c.multiRangeConsistent(p,r),false);
});
test('AUT-01 • interdire les hypothèses invalides et la modification des copies historiques',()=>{
 const p=plan();for(const invalid of [{initial:70},{reserve:-1},{capacity:0},{cons:8},{reserve:Infinity}])
  assert.throws(()=>adjust(p,[1,2],invalid));
 assert.throws(()=>adjust(p,[1]));assert.throws(()=>adjust(p,[1,-1]));p.savedAt=time;assert.throws(()=>adjust(p,[1,2]));
});
