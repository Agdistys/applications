import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const part of ['SAMPLING','WINDOW','PREPARATION']){
 const name='STATION '+part+' MODEL';
 vm.runInContext(source.split('// BEGIN '+name+'\n')[1].split('// END '+name)[0],m);
}
// V188 reference. Deliberately keep the full scan independent of the index.
function exhaustive(station,coords,totalKm){
  let length=0,best=Infinity,at=0;
  const p=[station.lat,station.lon];
  for(let i=1;i<coords.length;i++){
    const a=coords[i-1],b=coords[i],segment=m.hav(a,b);
    const k=Math.cos(p[0]*Math.PI/180),vx=(b[1]-a[1])*k,vy=b[0]-a[0];
    const denominator=vx*vx+vy*vy;
    const t=denominator?Math.max(0,Math.min(1,(((p[1]-a[1])*k)*vx+(p[0]-a[0])*vy)/denominator)):0;
    const distance=m.distSeg(p,a,b);
    if(distance<best){best=distance;at=length+segment*t}
    length+=segment;
  }
  return length?at/length*totalKm:0;
}

const route=(lat,n)=>Array.from({length:n},(_,i)=>[lat+.015*Math.sin(i/50),2+.025*Math.sin(i/100)]);
for(const lat of [0,45,-52,89.98,-89.98])test('ordre exact sur les croisements et les segments nuls · latitude '+lat,()=>{
 const c=route(lat,1100);
 for(let i=32;i<c.length;i+=32)c[i]=c[i-1];
 const at=m.stationProgress(c,165.375);
 for(const lon of [1.9,1.975,1.99,2,2.025,2.07])for(const offset of [0,.001,-.003,.015]){
  const station={lat:lat+offset,lon};
  assert.equal(at(station),exhaustive(station,c,165.375));
 }
});
test('la première approche gagne une égalité même si son groupe est exploré ensuite',()=>{
 // A later block straddles the query yet its closest approach ties
 // the first segment. The two sides of the square are equally distant.
 const c=Array.from({length:65},(_,i)=>i<=32?[0,i/32]:i<=48?[(i-32)/16,1]:[1,1-(i-48)/16]);
 const station={lat:.5,lon:.5};
 const at=m.stationProgress(c,200);
 assert.equal(at(station),exhaustive(station,c,200));
 const loop=Array.from({length:101},(_,i)=>[0,i<=50?i/100:1-i/100]);
 const progress=m.stationProgress(loop,100)({lat:0,lon:.25});
 assert.ok(Math.abs(progress-25)<1e-8);
 assert.equal(m.stationProgress([[0,1],[0,1]],100)(station),0);
});
test('la fenêtre de présélection inclut ses bornes et conserve les ex æquo',async()=>{
 const c=[[0,0],[0,1]],stations=[.800001,.8,.2,.199999,.2].map((lon,id)=>({lat:0,lon,id}));
 const w=m.stationWindow({mode:'around',target:50,tolerance:10},100);
 const rows=await m.chooseCandidates(stations,c,w);
 assert.deepEqual(Array.from(rows,r=>r.id),[1,2,4]);
 assert.deepEqual(Array.from(rows,r=>r.progress),[80,20,20]);
 assert.equal(stations.some(s=>'progress' in s),false);
});
test('interruption avant le groupe suivant et relance sur un tracé différent',async()=>{
 const c=[[0,0],[0,1]],w=m.stationWindow({mode:'soon'},100);
 const stations=Array.from({length:65},(_,i)=>({id:i,lat:0,lon:i/100}));
 const events=[];
 await assert.rejects(m.chooseCandidates(stations,c,w,(n,total)=>{events.push([n,total]);throw Error('interrompu')}),/interrompu/);
 const rows=await m.chooseCandidates(stations,c.slice().reverse(),w,(n,total)=>events.push([n,total]));
 assert.deepEqual(events,[[32,65],[32,65],[64,65]]);
 assert.equal(rows[0].id,64);assert.equal(rows.at(-1).id,0);
 assert.equal((await m.chooseCandidates([],c,w)).length,0);
});
test('100 000 segments, les longueurs sont calculées une seule fois',async()=>{
 const c=Array.from({length:100001},(_,i)=>[45,i/25000]);
 const stations=Array.from({length:50},(_,i)=>({id:i,lat:45.001,lon:.01+i*.08}));
 const hav=m.hav,dist=m.distSeg;
 let distances=0,lengths=0;
 m.hav=(...args)=>{lengths++;return hav(...args)};
 m.distSeg=(...args)=>{distances++;return dist(...args)};
 try{
  const rows=await m.chooseCandidates(stations,c,m.stationWindow({mode:'soon'},315),()=>{});
  assert.equal(rows.length,50);
  assert.equal(lengths,100000);
  assert.ok(distances<10000,distances);
 }finally{m.hav=hav;m.distSeg=dist}
});
