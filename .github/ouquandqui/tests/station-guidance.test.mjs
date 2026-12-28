import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
import {point} from './helpers/close-roads.mjs';
const engine={structuredClone};
vm.createContext(engine);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],engine);
const first=point(120,130),second=point(250,220),now=1800000000000;
function plan(provider='osrm',kind='station'){
 const pts=[start,first,second,end];
 const nodes=pts.map(([x,y],i)=>({kind:['start',kind,'station','end'][i],point:[y,x],name:['Départ','Halte A','Halte B','Centre'][i]}));
 return engine.guidanceModel(road(pts,provider),provider,nodes);
}
function tick(m,s,[longitude,latitude],delta){
 const timestamp=now+delta;
 return engine.guidanceTrack(m,s,{coords:{longitude,latitude,accuracy:4},timestamp},timestamp);
}
for(const provider of ['ign','osrm']){
 test(provider+' • seule la prochaine halte est mise en avant avec la destination',()=>{
  const model=plan(provider);
  assert.deepEqual(Array.from(engine.guidanceTargets(model,0),x=>x.name),['Halte A','Centre']);
  assert.deepEqual(Array.from(engine.guidanceTargets(model,1),x=>x.name),['Halte B','Centre']);
  assert.deepEqual(Array.from(engine.guidanceTargets(model,2),x=>x.name),['Centre']);
  assert.deepEqual(Array.from(model.steps.filter(s=>s.type==='arrive'),s=>s.text),['Station à proximité','Station à proximité','Destination à proximité']);
 });
 test(provider+' • une position reçue en retard ne valide pas le départ après la pause',()=>{
  const m=plan(provider);
  const approach=tick(m,null,first,0),stopped=tick(m,approach,first,3000);
  assert.equal(stopped.status,'stop');
  const restart=engine.guidanceNextLeg(m,stopped);
  for(const time of [1500,3000]){
   const [longitude,latitude]=second;
   const late=engine.guidanceTrack(m,restart,{coords:{longitude,latitude,accuracy:5},timestamp:now+time},now+4000);
   assert.equal(late.ignored,true);assert.equal(late.progress,m.ends[0].at);
  }
  const poor=tick(m,restart,point(-300,-100),5000);
  assert.equal(poor.status,'uncertain');
  const valid=tick(m,poor,first,8000);
  assert.equal(valid.status,'active');
  assert.equal(valid.progress,m.ends[0].at);
  assert.equal(valid.leg,1);
  assert.equal(valid.entry,null);
 });
}
test('les rendez-vous et les accès routiers restent distincts des pompes',()=>{
 const m=plan('osrm','pickup');
 const access=m.ends[0].point;
 m.ends[0].node.point=point(120,195).reverse();
 const t=engine.guidanceTarget(m,0);
 assert.equal(t.kind,'stop');assert.equal(t.label,'Prise en charge');
 assert.equal(Math.round(t.offset),65);
 assert.deepEqual(t.point,access);
 assert.equal(m.steps.find(s=>s.type==='arrive').text,'Étape à proximité');
 assert.equal(engine.guidanceTargets(m,80).length,0);
});
test('le relevé ponctuel du plein ne peut confirmer la même seconde qu’au point atteint',()=>{
 const m=plan(),stop=tick(m,tick(m,null,first,0),first,3000);
 const resume=engine.guidanceNextLeg(m,stop);
 function snapshot([longitude,latitude],delta){
  return engine.guidanceTrack(m,resume,{coords:{longitude,latitude,accuracy:4},timestamp:now+delta},now+3100,true);
 }
 assert.equal(snapshot(first,3000).status,'active');
 assert.equal(snapshot(second,3000).ignored,true);
 assert.equal(snapshot(first,2999).ignored,true);
});
for(const provider of ['ign','osrm'])test(provider+' • un virage de longueur nulle à la station ne remplace jamais l’arrivée',()=>{
 const stop=point(240,0),pts=[start,stop,end];
 const nodes=pts.map(([x,y],i)=>({kind:['start','station','end'][i],point:[y,x]}));
 const m=engine.guidanceModel(road(pts,provider),provider,nodes);
 const approach=tick(m,null,point(140,0),0);
 assert.equal(approach.next.text,'Station à proximité');
 assert.equal(Math.round(approach.next.distance),100);
 const near=tick(m,approach,stop,10000);
 assert.equal(near.next.text,'Station à proximité');
 assert.equal(tick(m,near,stop,13000).status,'stop');
 const visible=m.steps.filter(step=>engine.guidanceStepVisible(m,step));
 assert.deepEqual(Array.from(visible,x=>x.type),['depart','arrive','depart','turn','arrive']);
});
