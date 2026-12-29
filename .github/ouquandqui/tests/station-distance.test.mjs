import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {road} from './helpers/navigation.mjs';

const m=vm.createContext({structuredClone}),source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['GUIDANCE MODEL','STATION SAMPLING MODEL','STATION WINDOW MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const same=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' ≠ '+b);
const options={mode:'around',target:100,tolerance:20};
function example(provider='osrm'){
 const lat=km=>45+km*1000/(6371000*Math.PI/180);
 const points=[0,100,200].map(k=>[5,lat(k)]);
 const nodes=points.map(([lon,lat],i)=>({kind:['start','pickup','end'][i],point:[lat,lon]}));
 const route=road(points,provider);
 for(const [index,leg] of route.legs.entries()){
  leg.distance=index?95000:105000;
  leg.steps[1].distance=leg.distance;
 }
 route.distance=200000;
 const model=m.guidanceModel(route,provider,nodes);
 return {model,route,nodes,lat};
}
function at(km){
 const {lat}=example();
 return {id:String(km),price:1.75,lat:lat(km<=105?km/1.05:100+(km-105)/.95),lon:5};
}
for(const provider of ['osrm','ign'])test('T12 · '+provider+' · 100 ± 20 km, accès et repère distincts',()=>{
 const b=example(provider),w=m.guidanceFuelWindow(options,b,false);
 same(w.min,80);same(w.max,120);
 const entries=[79.999,80,100,110,120,120.001,150].map(at);
 const r=m.guidanceFuelCandidates(entries,b.model,b.nodes,w);
 assert.equal(r.excluded,3);assert.equal(r.rows.length,4);
 for(const s of r.rows){
  same(s.progress,Number(s.id));
  assert.equal(s.insertion,Number(s.id)<105?1:2);
 }
 const score=m.guidanceFuelScore(r.rows[0],{distance:205000,duration:21000,legs:[{distance:104000,duration:10400}]},b.route,{liters:40,cons:6});
 same(score.progress,100);same(score.distanceFromStart,104);same(score.extraKm,5);
 assert.equal(m.guidanceFuelMargin(score.distanceFromStart,{range:103,reserve:0}).inside,false);
});
test('les points de collecte sont situés dans les bonnes manœuvres, même après un arrêt',()=>{
 const b=example(),scale=m.guidanceFuelScale(b.model,200),w=m.guidanceFuelWindow(options,b,false);
 const section=m.guidanceFuelSection(b.model,w,scale);
 same(section.coords[0][0],b.lat(80/1.05));same(section.coords.at(-1)[0],b.lat(100+15/.95));
 same(section.coords[1][0],b.lat(100));
 const plan={...m.stationSampling(section.coords,10,24),section};
 const {gaps}=m.guidanceFuelFootprint({answered:[0],plan,settings:{radius:10}});
 assert.equal(gaps.length,1);same(gaps[0][0],90.5);same(gaps[0][1],120);
});
test('avant une étape, le remplacement s’arrête à sa borne routière et conserve sa place',()=>{
 const b=example(),w=m.guidanceFuelWindow(options,b,true);
 same(w.max,105);
 const r=m.guidanceFuelCandidates([at(102),at(111)],b.model,b.nodes,w,{id:'old'});
 assert.equal(r.rows.length,1);assert.equal(r.rows[0].insertion,1);
 assert.equal(m.guidanceFuelWindow({...options,target:106},b,true).valid,false);
 assert.equal(m.guidanceFuelWindow({...options,target:105},b,true).valid,true);
 assert.equal(m.guidanceFuelWindow({mode:'near',near:110},b,true).max,105);
});
test('manœuvres déformées à l’intérieur d’une même portion et arrondis du fournisseur',()=>{
 const model={meters:2000,ends:[{at:2000,roadMeters:2000}],steps:[
  {at:0,end:1000,leg:0,roadMeters:1050},{at:1000,end:2000,leg:0,roadMeters:950.2}
 ]};
 const scale=m.guidanceFuelScale(model,2);
 same(m.guidanceFuelMeasure(scale,1000),2*1050/2000.2);
 for(const n of [0,100,999.9,1000,1000.001,1999,2000])same(m.guidanceFuelMeasure(scale,m.guidanceFuelMeasure(scale,n),1),n);
 assert.ok(Number.isNaN(m.guidanceFuelMeasure(scale,2001)));
});
test('aucune distance absente ou contradictoire ne devient une mesure géométrique',()=>{
 for(const bad of [null,undefined,NaN,Infinity,-1,0,105030]){
  const b=example();b.model.ends[0].roadMeters=bad;
  assert.throws(()=>m.guidanceFuelScale(b.model,200),/Distances routières/);
  if(!Number.isFinite(bad)||bad<=0)assert.equal(m.guidanceFuelWindow(options,b,true).valid,false);
  const a=example();a.model.steps[1].roadMeters=bad;
  assert.throws(()=>m.guidanceFuelScale(a.model,200),/Distances routières/);
 }
});
test('impossible de sauter une manœuvre ou une coupure dans le tronçon demandé',()=>{
 const b=example(),scale=m.guidanceFuelScale(b.model,200);
 b.model.segments.shift();
 assert.throws(()=>m.guidanceFuelSection(b.model,m.guidanceFuelWindow(options,b,false),scale),/discontinue/);
 b.model.steps.shift();b.model.steps.shift();
 assert.throws(()=>m.guidanceFuelScale(b.model,200));
});
test('sans élargissement automatique quand la fenêtre couvre déjà la portion avant l’étape',()=>{
 const baseline=example(),opts={mode:'near',near:105},window=m.guidanceFuelWindow(opts,baseline,true);
 assert.equal(m.guidanceFuelExpansion({window,baseline,replacing:true,options:opts}),null);
 same(m.guidanceFuelWindow({mode:'soon'},baseline,false).max,200);
});
test('un même lieu visité dans les deux sens reste ambigu malgré la distance souhaitée',()=>{
 const points=[[5,45],[5,46],[5,45]],nodes=points.map(([lon,lat])=>({point:[lat,lon]})),route=road(points);
 const model=m.guidanceModel(route,'osrm',nodes),w=m.guidanceFuelWindow({mode:'near',near:60},{route,model},false);
 const r=m.guidanceFuelCandidates([{id:'A',price:1.7,lon:5,lat:45.5}],model,nodes,w);
 assert.equal(r.rows.length,0);assert.equal(r.reasons.ambiguous,1);
});
