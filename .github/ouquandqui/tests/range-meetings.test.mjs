import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
import {point} from './helpers/close-roads.mjs';
const m=vm.createContext({structuredClone});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const part of ['GUIDANCE','GUIDANCE RANGE','GUIDANCE FUEL']){
 vm.runInContext(source.split('// BEGIN '+part+' MODEL\n')[1].split('// END '+part+' MODEL')[0],m);
}
const now=1800000000000;
const points={start,end,pickup:point(120,130),dropoff:point(270,320),during:point(220,230),after:point(330,420)};
function setup(order='start pickup dropoff after end',provider='osrm',leg=0){
 const keys=order.split(' '),coords=keys.map(k=>points[k]);
 const nodes=keys.map((k,i)=>({kind:['during','after'].includes(k)?'station':k,name:'Lieu '+i,point:[...coords[i]].reverse()}));
 const model=m.guidanceModel(road(coords,provider),provider,nodes);
 const s={leg,projectedAt:leg?model.ends[leg-1].at:0,status:'active',confirmedAt:now,
  last:{at:now,accuracy:4,speed:5},next:{index:3*leg+1,distance:880}};
 s.progress=s.projectedAt;
 const r=m.guidanceRangeDeclare({mode:'km',amount:30.5,km:30.5,reserve:30,cons:5},s,1,now);
 return {model,s,r};
}
const view=({model,s,r},t=now,revision=1)=>m.guidanceRangeOutlook(model,s,r,revision,t);
const voice=({model,s,r},heard=new Map())=>m.guidanceRangeCue(model,s,r,1,null,heard,now);
const unknown=h=>{
 const v=view(h);
 assert.equal(v.state,'unknown');assert.ok(!('access' in v));assert.ok(!('margin' in v));assert.equal(voice(h),null);
};
for(const provider of ['ign','osrm']){
 test(provider+' • marge jusqu’à la station après la dépose',()=>{
  const h=setup(undefined,provider),v=view(h);
  assert.equal(v.kind,'station');assert.equal(v.targetLeg,2);assert.equal(v.state,'reserve');
  assert.equal(v.meetings.join(','),'pickup,dropoff');
  assert.equal(Math.round(v.access*1000),750);assert.equal(Math.round(v.margin*1000),-250);
 });
 test(provider+' • premier arrêt carburant, aucune hypothèse de plein',()=>{
  const h=setup('start pickup during dropoff after end',provider);
  const v=view(h);assert.equal(v.targetLeg,1);assert.equal(v.meetings.join(','),'pickup');
  assert.equal(Math.round(v.access*1000),450);assert.equal(v.state,'margin');
  h.model.ends[3].roadMeters=NaN;
  assert.equal(view(h).access,v.access);
 });
 test(provider+' • sans station, destination après deux rencontres',()=>{
  const h=setup('start pickup dropoff end',provider);
  assert.equal(view(h).kind,'end');assert.equal(Math.round(view(h).access*1000),949);
  h.r.remaining=.7;assert.equal(view(h).state,'short');
 });
}
test('AUT-04 • fraction routière restante et portions suivantes une seule fois',()=>{
 const h=setup(),{steps,ends}=h.model;
 steps[0].roadMeters=120;steps[1].roadMeters=130;ends[0].roadMeters=250;
 for(let leg=1;leg<=2;leg++){
  const [a,b]=steps.filter(s=>s.leg===leg);a.roadMeters=110;b.roadMeters=140;ends[leg].roadMeters=250;
 }
 h.s.projectedAt=steps[0].end/2;
 assert.equal(view(h).access,.69);
 h.s.projectedAt=ends[0].at;
 assert.equal(view(h).access,.5);
 for(const [km,level] of [[.49,'short'],[.5,'empty'],[30.4,'reserve'],[30.5,'limit'],[30.51,'margin']]){
  h.r.remaining=km;assert.equal(view(h).state,level);
 }
});
test('ARR-06 • après confirmation à la prise en charge, seule la dépose reste',()=>{
 const h=setup(undefined,'ign',1),v=view(h);
 assert.equal(v.meetings.join(','),'dropoff');assert.equal(Math.round(v.access*1000),500);
 h.s.leg++;assert.equal(view(h),null);
});
test('AUT-05 • révision, pause et GPS périmé retirent la prévision',()=>{
 const h=setup();assert.equal(view(h,now,2),null);assert.equal(view(h,now+15001),null);
 for(const patch of [{status:'stop'},{status:'uncertain'},{status:'paused'},{entry:{}},{fork:{}},{reacquiring:true},{confirmedAt:now-1}]){
  const next={...h,s:{...h.s,...patch}};assert.equal(view(next),null);assert.equal(voice(next),null);
 }
 h.r.status='pending';assert.equal(view(h),null);
});
test('T11 • vérifier tous les accès, y compris le départ de la portion suivante',()=>{
 for(let leg=0;leg<3;leg++){
  const h=setup();h.model.ends[leg].point[0]+=.001;unknown(h);
 }
 const h=setup();h.model.steps[3].point[0]+=.0001;unknown(h);
 const k=setup();k.model.steps[3].point[1]+=1.9/111195;
 k.model.nodes[1].point[0]-=24/111195;k.model.ends[0].node.point[0]-=24/111195;
 unknown(k);
});
test('T11 • pas de projection à travers une portion sans justificatif routier',()=>{
 for(const damage of [
  h=>h.model.ends[1].roadMeters=null,h=>h.model.ends[2].roadMeters=0,h=>h.model.ends[1].roadMeters+=3,
  h=>h.model.steps[4].roadMeters=NaN,h=>h.model.steps.splice(5,1),h=>h.model.steps.splice(3,1),
  h=>h.model.steps[6].point=null,h=>h.model.steps[3].at+=1,h=>h.model.ends[2].node.point=null
 ]){const h=setup();damage(h);unknown(h)}
});
test('ARR-06 • pas de projection si les rendez-vous sont incomplets ou changés',()=>{
 for(const k of ['start pickup end','start dropoff end','start dropoff pickup end'])unknown(setup(k));
 const h=setup();h.model.nodes[2].point[1]+=.00001;unknown(h);
});
test('AUT-06 • une alerte par objectif, sans citer les lieux des passagers',()=>{
 const h=setup(),a=voice(h);assert.equal(a.level,1);
 assert.equal(a.text,'Carburant. Risque d’entamer la réserve avant la station.');
 assert.equal(a.key,'station:'+points.after.slice().reverse().join(','));
 const heard=new Map([[a.key,1]]);assert.equal(voice(h,heard),null);
 const b=setup(undefined,'osrm',1);b.r.remaining=30.1;
 assert.equal(voice(b,heard),null);
 b.r.remaining=.2;assert.equal(voice(b,heard).level,2);
 assert.equal(voice(b,heard).key,a.key);
});
test('AUT-06 • silence à proximité du virage ou sans position qualifiée',()=>{
 const h=setup();h.s.next.distance=300;assert.equal(voice(h),null);
 h.s.next.distance=880;h.s.last.accuracy=25;assert.equal(voice(h),null);
});
