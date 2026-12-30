import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
const m=vm.createContext({structuredClone});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
import {trace,point} from './helpers/close-roads.mjs';
const now=1800000000000;
const nodes=coords=>coords.map(([x,y],i)=>({point:[y,x],kind:i===0?'start':i===coords.length-1?'end':'station'}));
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<.00001,a+' / '+b);
const location={mode:'route'};
const cut=(model,at,leg=0)=>m.guidanceTraceCut(model,{status:'active',projectedAt:at,leg},location);
const samePoint=(a,b)=>{close((a[0]-b[0])*78627,0);close((a[1]-b[1])*111195,0)};
function modelFor(provider='osrm',shape=[[0,0],[100,0],[100,80],[290,80]]){
 const route=trace(shape,provider);
 if(provider==='ors-selected')Object.assign(route,{provider:'openrouteservice',qualification:'INSTRUCTIONS_JOINED_NOT_PHYSICAL_VALIDATION'});
 return m.guidanceModel(route,provider,nodes([start,end]));
}
for(const provider of ['osrm','ign','ors-selected']){
 test(provider+' • la séparation suit chaque tronçon, y compris au sommet et à la fin',()=>{
  const model=modelFor(provider);
  assert.equal(model.traceOffsets.length,model.points.length);
  for(const [i,s] of model.segments.entries()){
   for(const t of [0,.001,.57,.99]){
    const v=cut(model,s.at+t*s.length);
    assert.equal(v.index,i);
    samePoint(v.point,s.a.map((a,j)=>a+t*(s.b[j]-a)));
   }
   assert.equal(cut(model,s.at+s.length).index,i+1);
  }
  samePoint(cut(model,model.meters).point,end);
 });
 test(provider+' • une position à côté de la chaussée ne déforme pas le tracé',()=>{
  const model=modelFor(provider),[longitude,latitude]=point(60,6);
  const raw={timestamp:now,coords:{longitude,latitude,accuracy:8,speed:5}};
  const s=m.guidanceTrack(model,null,raw,now);
  const v=m.guidanceTraceCut(model,s,m.guidanceLocation(s,raw,now));
  samePoint(v.point,point(60,0));assert.notEqual(s.last.point[1],v.point[1]);
  assert.equal(m.guidanceTraceCut(model,s,m.guidanceLocation(s,raw,now+16000)),null);
 });
 test(provider+' • une boucle conserve le dernier passage dans l’ordre du trajet',()=>{
  const model=modelFor(provider,[[0,0],[100,0],[100,80],[0,80],[0,0],[100,0],[200,100]]);
  const first=cut(model,model.segments[0].length/2);
  const again=cut(model,model.segments[4].at+model.segments[4].length/2);
  samePoint(first.point,again.point);assert.equal(first.index,0);assert.equal(again.index,4);
 });
}
test('les sommets dupliqués et raccords courts se retrouvent dans le tracé cartographique',()=>{
 const r=trace([[0,0],[100,0],[100,80],[250,80]]);
 const [a,b]=r.legs[0].steps;
 a.geometry.coordinates.unshift(start);
 r.geometry.coordinates.splice(1,0,start);
 const join=point(100,.65);
 b.geometry.coordinates[0]=join;b.maneuver.location=join;
 r.geometry.coordinates.splice(3,0,join,join);
 const model=m.guidanceModel(r,'osrm',nodes([start,end]));
 const turn=model.steps[1].at;
 assert.equal(cut(model,0).index,1);assert.equal(cut(model,turn).index,4);
 samePoint(cut(model,turn).point,join);
 samePoint(cut(model,turn+model.segments[1].length/2).point,point(100,40.325));
});
test('le repère suit le tracé affiché malgré une petite différence avec les instructions',()=>{
 const r=trace([[0,0],[100,0],[100,80]]);
 r.geometry.coordinates[1]=point(100,1);
 const model=m.guidanceModel(r,'osrm',nodes([start,end]));
 samePoint(cut(model,model.steps[1].at/2).point,point(50,.5));
});
test('mètres projetés, indépendants du prix et de la distance routière annoncée',()=>{
 const r=trace([[0,0],[100,0],[100,80]]);
 r.legs[0].steps[0].distance+=7;r.legs[0].steps[1].distance-=7;
 const model=m.guidanceModel(r,'osrm',nodes([start,end]));
 const v=m.guidanceTraceCut(model,{status:'active',leg:0,progress:85,projectedAt:model.steps[1].at*.75},location);
 samePoint(v.point,point(75,0));
});
test('pause, imprécision, sortie de route et position GPS seule ne qualifient pas de progression',()=>{
 const model=modelFor(),s={leg:0,projectedAt:10,status:'active'};
 for(const patch of [{fork:{}},{offUnstable:true},{status:'waiting'},{status:'uncertain'},{status:'paused'},
  {status:'offroute'},{status:'recalculation-error'},{leg:1},{leg:-1},{leg:null},{status:'stop'}])
  assert.equal(m.guidanceTraceCut(model,{...s,...patch},location),null);
 for(const l of [null,undefined,{mode:'gps'}])assert.equal(m.guidanceTraceCut(model,s,l),null);
 for(const d of [null,NaN,undefined,-.01,Infinity,model.meters+.1])assert.equal(cut(model,d),null);
});
test('un arrêt confirmé marque sa limite sans traverser l’étape suivante',()=>{
 const points=[start,point(270,130),end];
 const model=m.guidanceModel(road(points),'osrm',nodes(points));
 const v=m.guidanceTraceCut(model,{status:'stop',leg:0},null);
 samePoint(v.point,points[1]);
 const at=model.ends[0].at;
 assert.equal(cut(model,at+.1),null);assert.equal(cut(model,at-.1,1),null);
 assert.equal(cut(model,at,1).index,v.index);
 assert.equal(m.guidanceTraceCut(model,{status:'arrived',leg:0},null),null);
 assert.equal(m.guidanceTraceCut(model,{status:'arrived',leg:1},null).index,model.points.length-1);
});
test('seul le bloc en cours change sur une grande géométrie stable',()=>{
 const points=Array.from({length:149999},(_,i)=>i);
 const calls=[],view=m.guidanceTraceBlocks(points,chunk=>next=>calls.push(next));
 for(let n=1;n<80;n++)m.guidanceTraceAdvance(view,{at:n,index:n,point:n},x=>x);
 assert.equal(calls.length,79);assert.ok(calls.every(v=>v.length<=385));
 m.guidanceTraceAdvance(view,{at:79,index:79,point:79},x=>x);
 m.guidanceTraceAdvance(view,null,x=>x);assert.equal(calls.length,79);
});
test('les segments restants se rejoignent dans les deux sens sans raccourci',()=>{
 const points=Array.from({length:1600},(_,i)=>i),shown=[];
 const view=m.guidanceTraceBlocks(points,chunk=>{
  const id=shown.push(chunk)-1;return next=>{shown[id]=Array.from(next)};
 });
 for(const at of [0,23.5,383.5,384,1000,1599,1596,760.2,0,1100,383,384.25]){
  m.guidanceTraceAdvance(view,{at,index:Math.floor(at),point:at},x=>x);
  const visible=shown.filter(a=>a.length);
  for(let i=1;i<visible.length;i++)assert.equal(visible[i-1].at(-1),visible[i][0]);
  const rest=visible.flatMap((v,i)=>i?v.slice(1):v);
  assert.deepEqual(rest,at===1599?[]:[at,...points.slice(Math.floor(at)+1)]);
 }
});
test('un seul point répété en fin de branche ne crée pas de voie vers la destination',()=>{
 const points=[start,[5.003,45],end],model=m.guidanceModel(road(points),'osrm',nodes(points));
 assert.equal(model.traceOffsets[1],model.traceOffsets[2]);
 assert.equal(cut(model,model.ends[0].at).index,2);
});
