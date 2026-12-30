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
function route(provider='osrm'){
 const r=trace([[0,0],[100,0],[100,50],[250,50]],provider),s=r.legs[0].steps;
 // Equal totals on the map and road, different per-instruction distances.
 s[0].distance+=7;s[1].distance+=7;s[2].distance-=7;s[3].distance-=7;
 (s[2].maneuver||s[2].instruction).modifier='right';
 if(provider==='ors-selected')Object.assign(r,{provider:'openrouteservice',qualification:'INSTRUCTIONS_JOINED_NOT_PHYSICAL_VALIDATION'});
 return m.guidanceModel(r,provider,nodes([start,end]));
}
function tick(model,prior,x,y,t=0,accuracy=4){
 const [longitude,latitude]=point(x,y),timestamp=now+t*1000;
 return m.guidanceTrack(model,prior,{timestamp,coords:{longitude,latitude,accuracy,speed:10}},timestamp);
}
for(const provider of ['osrm','ign','ors-selected']){
 test(provider+' • la distance vocale et les deux virages utilisent la route',()=>{
  const model=route(provider),s=tick(model,null,0,0);
  close(s.next.distance,model.steps[0].roadMeters);
  close(s.remaining,model.ends[0].roadMeters);
  assert.equal(m.guidanceTurnPair(model,s).meters,60);
  assert.equal(m.guidanceCue(model,s,null).text,'Dans 110 mètres, tournez à gauche, puis à droite 60 mètres plus loin.');
 });
 test(provider+' • fractions d’instructions entre deux points intérieurs',()=>{
  const model=route(provider),[a,b,c]=model.steps;
  const mid=s=>(s.at+s.end)/2;
  const v=m.guidanceLegMeasure(model,0,mid(a),mid(c));
  close(v.turnMeters,a.roadMeters/2+b.roadMeters+c.roadMeters/2);
  close(v.legMeters,model.ends[0].roadMeters-a.roadMeters/2);
  close(m.guidanceLegMeasure(model,0,mid(a),mid(a)).turnMeters,0);
  close(m.guidanceLegMeasure(model,0,mid(c),mid(a)).turnMeters,0);
 });
 test(provider+' • progression, faible recul du GPS et franchissement sans répétition',()=>{
  const model=route(provider),[a,b]=model.steps;
  const x=tick(model,null,50,0),y=tick(model,x,47,0,1);
  close(x.next.distance,a.roadMeters/2);close(y.progress,x.progress);
  close(y.next.distance,a.roadMeters*.53);
  const passed=tick(model,y,100,4,7);
  assert.equal(passed.next.distance,0);
  assert.equal(m.guidanceCue(model,passed,null),null);
  assert.equal(m.guidanceTurnPair(model,passed),null);
  const next=tick(model,passed,100,14,8);
  assert.equal(next.next.index,2);close(next.next.distance,b.roadMeters*.72);
 });
 test(provider+' • fin d’instruction et fin de parcours concordent avec le total arrondi',()=>{
  const model=route(provider),leg=model.ends[0],scale=(leg.roadMeters+1.5)/leg.roadMeters;
  leg.roadMeters+=1.5;
  const f=m.guidanceForecast(model,0,0,model.steps[1].at);
  close(f.turnMeters,model.steps[0].roadMeters*scale);close(f.legMeters,leg.roadMeters);
  const z=m.guidanceForecast(model,0,leg.at,leg.at);
  close(z.turnMeters,0);close(z.remaining,0);
 });
}
test('les distances non vérifiées ne donnent ni zéro ni annonce',()=>{
 for(const patch of [r=>delete r.steps[0].roadMeters,r=>r.steps[2].at++,r=>r.steps[0].roadMeters=-1,r=>r.ends[0].roadMeters+=3]){
  const model=route();patch(model);
  const s=tick(model,null,0,0);
  assert.equal(s.next.distance,null);assert.equal(s.remaining,null);
  assert.equal(m.guidanceTurnPair(model,s),null);assert.equal(m.guidanceCue(model,s,null),null);
 }
});
test('les intervalles restent dans leur étape même après la station',()=>{
 const points=[start,point(100,50),end],model=m.guidanceModel(road(points),'osrm',nodes(points));
 const [a,b]=model.ends;
 for(const d of [NaN,Infinity,-1,a.at-.1,b.at+.1])assert.equal(m.guidanceLegMeasure(model,1,a.at,d),null);
 assert.equal(m.guidanceLegMeasure(model,0,0,a.at+.1),null);
 close(m.guidanceLegMeasure(model,1,a.at,b.at).turnMeters,b.roadMeters);
 close(m.guidanceLegMeasure(model,1,a.at,model.steps[4].at).turnMeters,model.steps[3].roadMeters);
});
test('aucune prévision jumelée hors intervalle ou à un raccord discontinu',()=>{
 for(const d of [14.9,80.1,NaN,null]){
  const model=route(),s=tick(model,null,0,0);model.steps[1].roadMeters=d;
  assert.equal(m.guidanceTurnPair(model,s),null);
 }
 const model=route(),s=tick(model,null,0,0);model.steps[1].end-=.1;
 assert.equal(m.guidanceTurnPair(model,s),null);
});
test('un virage sans longueur au bout de la route laisse la place à l’arrivée',()=>{
 const points=[start,[5.003,45],end],model=m.guidanceModel(road(points),'osrm',nodes(points));
 assert.equal(m.guidanceStepVisible(model,model.steps[1]),false);
 const s=tick(model,null,0,0);
 assert.equal(s.next.index,2);close(s.next.distance,model.ends[0].roadMeters);
});
test('une position trop imprécise suspend les indications',()=>{
 const model=route(),s=tick(model,null,0,0),bad=tick(model,s,55,0,5,90);
 assert.equal(bad.next,null);assert.equal(m.guidanceCue(model,bad,null),null);
});
