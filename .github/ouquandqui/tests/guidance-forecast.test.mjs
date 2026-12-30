import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
const m=vm.createContext({structuredClone});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const stop=[5.002,45.002],more=[5.004,45.003],now=1800000000000;
const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001,a+' / '+b);
function route(provider='osrm',kind='station'){
 const coords=[start,stop,more,end],r=road(coords,provider);
 const nodes=coords.map(([x,y],i)=>({point:[y,x],kind:['start',kind,kind==='pickup'?'dropoff':'station','end'][i]}));
 const [a,b]=r.legs[0].steps;
 // Deliberately unequal speeds and opposite road/shape differences.
 a.distance+=8;b.distance-=8;
 r.duration=0;
 r.legs.forEach((leg,i)=>{
  leg.duration=0;
  leg.steps.forEach((s,j)=>{
   s.duration=[[120,60,8],[30,40,0],[7,10,0]][i][j];
   leg.duration+=s.duration;
  });
  r.duration+=leg.duration;
 });
 return m.guidanceModel(r,provider,nodes);
}
for(const provider of ['osrm','ign']){
 test(provider+' • départ, deux arrêts et destination',()=>{
  const model=route(provider),v=m.guidanceForecast(model,0,0);
  close(v.legMeters,model.ends[0].roadMeters);
  close(v.remaining,model.ends.reduce((sum,end)=>sum+end.roadMeters,0));
  close(v.legSeconds,188);close(v.seconds,275);
 });
 test(provider+' • la durée respecte chaque manœuvre et les secondes sans déplacement',()=>{
  const model=route(provider),[first,second]=model.steps;
  const half=m.guidanceForecast(model,0,first.end/2);
  close(half.legSeconds,128);close(half.seconds,215);
  close(half.legMeters,first.roadMeters/2+second.roadMeters);
  const mid=m.guidanceForecast(model,0,(second.at+second.end)/2);
  close(mid.legSeconds,38);close(mid.legMeters,second.roadMeters/2);
  close(mid.seconds,125);
  close(mid.legSeconds,m.guidanceStationSeconds(model,{status:'active',projectedAt:(second.at+second.end)/2,leg:0}));
 });
 test(provider+' • la prise en charge terminée ne compte plus dans la dépose',()=>{
  const model=route(provider,'pickup'),start=model.ends[0].at,v=m.guidanceForecast(model,1,start);
  close(v.legMeters,model.ends[1].roadMeters);
  close(v.remaining,model.ends[1].roadMeters+model.ends[2].roadMeters);
  close(v.legSeconds,70);close(v.seconds,87);
  assert.equal(m.guidanceStationSeconds(model,{status:'active',projectedAt:start,leg:1}),null);
 });
 test(provider+' • destination seule après la dernière étape',()=>{
  const model=route(provider),v=m.guidanceForecast(model,2,model.ends[1].at);
  close(v.legMeters,v.remaining);close(v.legSeconds,v.seconds);close(v.seconds,17);
 });
 test(provider+' • le point GPS retenu lie la fiche, le bandeau et les distances',()=>{
  const model=route(provider);
  const tick=(s,lat,dt)=>m.guidanceTrack(model,s,{timestamp:now+dt,coords:{longitude:stop[0],latitude:lat,accuracy:4}},now+dt);
  const s=tick(tick(null,45.001,0),45.00096,2000);
  assert.equal(s.status,'active');assert.ok(s.projectedAt<s.progress);
  const f=s.next.forecast;
  close(f.legSeconds,m.guidanceStationSeconds(model,s));close(f.legMeters,s.next.distance);
  close(f.seconds,s.seconds);close(f.remaining,s.remaining);
  close(f.legMeters,1000*m.guidanceLegAccess(model,0,s.projectedAt));
 });
}
test('aucune prévision en dehors de la portion',()=>{
 const model=route();
 for(const [leg,at] of [[0,NaN],[1,0],[0,-1],[0,model.ends[0].at+1],[null,0],[3,0],[-1,0],[1.5,50]])
  assert.equal(m.guidanceForecast(model,leg,at),null);
});
test('les temps ou longueurs manquants ne valent pas zéro',()=>{
 for(const patch of [m=>m.ends[1].roadSeconds=null,m=>m.ends[2].roadMeters=undefined,
  m=>m.steps[1].roadMeters=NaN,m=>m.steps[1].duration=-5,m=>m.steps[0].duration=undefined,
  m=>m.steps[0].at=10,m=>m.ends[0].roadMeters+=6]){
  const model=route();patch(model);assert.equal(m.guidanceForecast(model,0,0),null);
 }
});
test('les petits écarts de total du moteur sont répartis sur la portion',()=>{
 const model=route(),leg=model.ends[0];leg.roadMeters+=.8;
 close(m.guidanceForecast(model,0,0).legMeters,leg.roadMeters);
 close(m.guidanceForecast(model,0,leg.at).legMeters,0);
});
test('une position refusée ne conserve pas la prochaine estimation',()=>{
 const model=route(),raw={timestamp:now,coords:{longitude:5,latitude:45,accuracy:4}};
 const s=m.guidanceTrack(model,null,raw,now);
 assert.ok(s.next.forecast);
 const bad=m.guidanceTrack(model,s,{...raw,coords:{...raw.coords,accuracy:90},timestamp:now+1000},now+1000);
 assert.equal(bad.next,null);assert.equal(bad.remaining,null);assert.equal(bad.seconds,null);
});
