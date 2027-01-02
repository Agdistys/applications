import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
import {point} from './helpers/close-roads.mjs';
const m=vm.createContext({structuredClone});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const now=1800000000000;
const points={start,end,pickup:point(120,130),dropoff:point(270,320),station:point(220,230)};
function setup(provider='osrm',order='start pickup station dropoff end',gap=0){
 const keys=order.split(' '),coords=keys.map(k=>points[k]);
 const nodes=keys.map((kind,i)=>({kind,name:'Lieu confidentiel '+i,point:[...coords[i]].reverse()}));
 if(gap)nodes[1].point[0]+=gap/111195;
 return m.guidanceModel(road(coords,provider),provider,nodes);
}
const arrivals=model=>Array.from(model.steps.filter(s=>s.type==='arrive'),s=>s.text);
const departures=model=>Array.from(model.steps.filter(s=>s.type==='depart'),s=>s.text);
function cue(model,leg=0,distance=90,patch={},previous=null,time=now){
 const index=model.steps.findIndex(s=>s.type==='arrive'&&s.leg===leg);
 return m.guidanceCue(model,{status:'active',leg,next:{index,distance},last:{at:now,speed:5},...patch},previous,time);
}
for(const provider of ['osrm','ign']){
 test(provider+' • consignes distinctes pour tous les arrêts',()=>{
  const model=setup(provider);
  assert.deepEqual(arrivals(model),['Prise en charge à proximité','Station à proximité','Dépose à proximité','Destination à proximité']);
  assert.deepEqual(departures(model),['Rejoindre le départ puis suivre la route','Repartir du point de prise en charge','Repartir de la station','Repartir du point de dépose'].map(x=>x+' · Rue publique A'));
 });
 test(provider+' • seule la nature du point est annoncée',()=>{
  const model=setup(provider);
  for(const [leg,far,close] of [[0,'Prise en charge','Prise en charge'],[1,'Station-service','Station'],[2,'Dépose','Dépose'],[3,'Destination','Destination']]){
   const step=model.steps.find(s=>s.type==='arrive'&&s.leg===leg);
   step.road='Adresse confidentielle';
   assert.equal(cue(model,leg).text,far+' dans 90 mètres.');
   assert.equal(cue(model,leg,4).text,close+' à proximité.');
  }
 });
 test(provider+' • reprises vers la bonne étape, sans citer les lieux',()=>{
  const model=setup(provider);
  assert.deepEqual([0,1,2,3].map(leg=>m.guidanceRestart(model,leg)),['Repartir vers la station','Repartir vers le point de dépose','Repartir vers la destination','']);
  const station=setup(provider,'start station pickup dropoff end');
  assert.equal(m.guidanceRestart(station,0),'Repartir vers le point de prise en charge');
 });
 test(provider+' • lieu décalé, annoncer uniquement le point routier',()=>{
  for(const [key,name] of [['pickup','prise en charge'],['dropoff','dépose']]){
   const model=setup(provider,'start '+key+' end',60);
   assert.equal(cue(model).text,'Accès au point de '+name+' dans 90 mètres.');
   assert.equal(cue(model,0,9).text,'Accès au point de '+name+' à proximité.');
   assert.equal(arrivals(model)[0],'Accès au point de '+name+' à proximité');
   assert.equal(m.guidanceTarget(model,0).kind,'stop');
  }
 });
}
test('aucune répétition dans la même plage de distance',()=>{
 const model=setup();const first=cue(model,0,92);
 assert.equal(cue(model,0,85,{},first),null);
 assert.ok(cue(model,2,85,{},first));
});
test('position trop ancienne, pause ou changement de portion',()=>{
 const model=setup();
 for(const patch of [{status:'paused'},{status:'stop'},{status:'offroute'},{fork:{}},{leg:2},{last:null}])assert.equal(cue(model,0,90,patch),null);
 assert.equal(cue(model,0,90,{},null,now+2001),null);
});
test('un arrêt ordinaire garde un libellé générique',()=>{
 const model=setup();model.ends[0].node.kind='constructor';
 assert.equal(cue(model).text,'Étape dans 90 mètres.');
 assert.equal(m.guidanceTarget(model,0).label,'Étape');
 assert.equal(m.guidanceLegStart({kind:'constructor'},null),'Repartir de l’étape');
});
test('dépose sans station restante après un recalcul',()=>{
 const model=setup('osrm','start dropoff end');
 assert.equal(cue(model).text,'Dépose dans 90 mètres.');
 assert.equal(m.guidanceRestart(model,0),'Repartir vers la destination');
 assert.equal(cue(model,1).text,'Destination dans 90 mètres.');
});
test('les manœuvres routières restent prioritaires et inchangées',()=>{
 const model=setup();
 for(const step of model.steps.filter(s=>s.type==='turn')){
  assert.equal(step.text,'Tourner à gauche · Rue publique B');
  assert.equal(m.guidanceSymbol(step),'↰');
 }
});
test('la reprise exige un arrêt confirmé et ne vaut pas position GPS',()=>{
 const model=setup();
 assert.throws(()=>m.guidanceNextLeg(model,{leg:0,status:'active'}));
 const s=m.guidanceNextLeg(model,{leg:0,status:'stop',last:{at:now}});
 assert.equal(s.status,'waiting');assert.equal(s.leg,1);assert.equal(s.last,null);
 assert.equal(m.guidanceCue(model,s,null,now),null);
});
