import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const part of ['STATION SAMPLING MODEL','GUIDANCE MODEL','GUIDANCE FUEL MODEL']){
 vm.runInContext(source.split('// BEGIN '+part+'\n')[1].split('// END '+part)[0],m);
}
function route(n,point,leg=()=>0){
 let meters=0;
 const segments=Array.from({length:n},(_,i)=>{
  const a=point(i),b=point(i+1),length=m.guidanceMeters(a,b),at=meters;
  meters+=length;
  return {a,b,length,at,leg:leg(i)};
 });
 return {segments,meters};
}
// Independent reference from the exhaustive V187 scan.
function exhaustive(p,model){
 const hits=model.segments.map(segment=>m.guidanceProjection(p,segment));
 const best=hits.reduce((a,b)=>!a||a.offset>b.offset?b:a,null);
 if(!best||!Number.isFinite(best.at)||!Number.isFinite(best.offset))return {reason:'ambiguous'};
 const close=best.offset+20;
 let low=Infinity,high=-Infinity;
 for(let i=0;i<hits.length;i++){
  const hit=hits[i];
  if(hit.offset>close)continue;
  if(hit.leg!==best.leg&&Math.abs(hit.at-best.at)>100)return {reason:'ambiguous'};
  if(hit.leg===best.leg){low=Math.min(low,i);high=Math.max(high,i)}
 }
 // A contiguous interval inside the tolerance is not a second passage.
 if(high>low&&hits[high].at-hits[low].at>100){
  for(let i=low;i<high;i++){
   if(m.guidanceMeters(model.segments[i].b,p)>close)return {reason:'ambiguous'};
  }
 }
 const first=model.segments[0];
 const behind=best.at<1&&((p[0]-first.a[0])*(first.b[0]-first.a[0])*Math.cos(p[1]*Math.PI/180)**2+
  (p[1]-first.a[1])*(first.b[1]-first.a[1]))<0;
 return behind?{reason:'behind'}:{best};
}
function check(p,model){
 const result=m.guidanceFuelLocation(p,model);
 assert.deepEqual({...result},exhaustive(p,model));
 return result;
}
for(const lat of [45,0,-52,89.999,-89.999])test('tous les passages station sur une boucle · latitude '+lat,()=>{
 const model=route(1200,i=>[4+.02*Math.sin(i/130),lat+.0005*Math.sin(i/65)],i=>Math.floor(i/400));
 for(const x of [3.7,3.98,3.986,4,4.004,4.02,4.1]){
  for(const d of [0,.0001,.0005,-.0003])check([x,lat+d],model);
 }
});
test('la marge inclusive de 20 m détecte un retour sur la même étape ou la suivante',()=>{
 for(const next of [0,1])for(const offset of [20-1e-7,20,20+1e-7]){
  const model=route(201,i=>i<=100?[i/10000,0]:[(201-i)/10000,offset/111195],i=>i>100?next:0);
  const r=check([.002,0],model);
  assert.equal(r.reason,offset>20?undefined:'ambiguous');
 }
});
test('départ dépassé, égalités, proximité continue et changement de tracé',()=>{
 const model=route(600,i=>[i/100000,0]);
 assert.equal(check([-.0001,0],model).reason,'behind');
 assert.ok(check([.003,.01],model).best);
 assert.equal(check([.003,0],route(600,i=>[.006-i/100000,0],i=>i<300?0:1)).best.leg,0);
 assert.equal(check([.003,0],route(600,i=>[i%2?.006:0,0])).reason,'ambiguous');
 assert.equal(check([0,0],{segments:[]}).reason,'ambiguous');
});
test('distance au corridor identique aux segments seuls, y compris au rayon exact',()=>{
 const c=Array.from({length:900},(_,i)=>[45+Math.cos(i/49),4+Math.sin(i/65)]);
 c[30]=c[29];c[511]=[45,-1];c[512]=[45,9];
 const points=[[45,1],[45,3],[46,4],[45.34,4],[46.9,5.6],[45,9.01],[44,4],[89,13]];
 for(const p of points){
  const min=Math.min(...c.slice(1).map((b,i)=>m.distSeg(p,c[i],b)));
  for(const radius of [min,min-1e-9,min+1e-9,1,3,10]){
   assert.equal(m.stationCorridor(c,radius)({lat:p[0],lon:p[1]}),min<=radius);
  }
 }
});
test('100 000 segments, les zones lointaines ne sont pas projetées station par station',()=>{
 const model=route(100000,i=>[i/25000,45]);
 const project=m.guidanceProjection,dist=m.distSeg;
 let projections=0,distances=0;
 m.guidanceProjection=(...args)=>{projections++;return project(...args)};
 m.distSeg=(...args)=>{distances++;return dist(...args)};
 try{
  const c=model.segments.map(s=>s.a.slice().reverse()).concat([[45,4]]);
  const near=m.stationCorridor(c,1);
  for(let i=0;i<50;i++){
   const lon=.01+i*.08;
   assert.ok(m.guidanceFuelLocation([lon,45.001],model).best);
   assert.ok(near({lat:45.001,lon}));
   assert.ok(!near({lat:45.02,lon}));
  }
  assert.ok(projections<10000,projections);
  assert.ok(distances<10000,distances);
 }finally{m.guidanceProjection=project;m.distSeg=dist}
});
