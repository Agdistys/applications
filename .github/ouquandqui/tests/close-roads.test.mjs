import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end} from './helpers/navigation.mjs';
import {point,trace,folds,crossing} from './helpers/close-roads.mjs';
const engine={structuredClone};
vm.createContext(engine);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],engine);
const model=(path=folds,provider='osrm')=>engine.guidanceModel(trace(path,provider),provider,[start,end].map(([x,y])=>({point:[y,x]})));
const now=1800000000000;
function sample(m,s,seconds,x,y,accuracy=4){
 const timestamp=now+seconds*1000,[longitude,latitude]=point(x,y);
 return engine.guidanceTrack(m,s,{coords:{longitude,latitude,accuracy},timestamp},timestamp);
}
for(const provider of ['osrm','ign']){
 test(provider+' • branches parallèles sur une boucle de moins de 100 m, sans saut de manœuvre',()=>{
  const m=model(folds,provider),initial=sample(m,null,0,0,0);
  assert.equal(initial.status,'active');
  const fork=sample(m,initial,5,60,4);
  assert.equal(fork.status,'uncertain');
  assert.equal(fork.next,null);
  assert.equal(fork.progress,initial.progress);
  assert.equal(fork.nearSince,null);
  const still=sample(m,fork,6,63,3);
  assert.equal(still.status,'uncertain');
  assert.equal(still.offCount,0);
 });
 test(provider+' • croisement après interruption, deux observations nécessaires',()=>{
  const m=model(crossing,provider);
  const first=sample(m,null,0,0,0);
  const fork=sample(m,first,10,65,0);
  assert.equal(fork.status,'uncertain');
  const alone=sample(m,fork,11,82,0);
  assert.equal(alone.status,'uncertain');
  assert.equal(alone.next,null);
  assert.equal(alone.last.at,first.last.at);
  const clear=sample(m,alone,12,95,0);
  assert.equal(clear.status,'active');
  assert.equal(clear.next.index,1);
  assert.ok(clear.progress>94&&clear.progress<96);
 });
}
test('nouveau doute, mesure dupliquée ou ancienne ne confirment pas une branche',()=>{
 const m=model(crossing),amb=sample(m,null,0,65,0),candidate=sample(m,amb,2,85,0);
 for(const seconds of [0,1,2])assert.equal(sample(m,candidate,seconds,104,0).ignored,true);
 const doubt=sample(m,candidate,3,65,0);
 assert.equal(sample(m,doubt,4,91,0).status,'uncertain');
 const bad=sample(m,candidate,3,95,0,80);
 assert.equal(sample(m,bad,4,100,0).status,'uncertain');
 const later=sample(m,candidate,22,101,0);
 assert.equal(later.status,'uncertain');
 assert.equal(sample(m,later,23,105,0).status,'active');
});
test('deux sorties différentes du croisement ne permettent pas une reprise prématurée',()=>{
 const m=model(crossing),amb=sample(m,null,0,65,0),first=sample(m,amb,2,81,0);
 const jump=sample(m,first,4,65,-20);
 assert.equal(jump.status,'uncertain');
 assert.equal(jump.next,null);
 assert.equal(sample(m,jump,5,65,-30).status,'active');
});
test('un point isolé en fin de parcours ne débute pas une confirmation d’arrivée',()=>{
 const m=model(crossing),amb=sample(m,null,0,65,0);
 const read=(s,t)=>engine.guidanceTrack(m,s,{coords:{longitude:end[0],latitude:end[1],accuracy:4},timestamp:now+t},now+t);
 const one=read(amb,2000);
 assert.equal(one.status,'uncertain');assert.equal(one.nearSince,null);
 const two=read(one,4100);
 assert.equal(two.status,'active');
 assert.equal(read(two,6200).status,'arrived');
});
test('une courbe ordinaire et ses petits segments consécutifs restent utilisables',()=>{
 const m=model([[0,0],[15,0],[30,0],[45,0],[60,0],[75,0],[75,15],[75,30],[75,45]]);
 let state=null;
 for(const [t,x,y] of [[0,12,0],[1,24,0],[2,40,0],[3,61,1],[4,74,1],[5,75,15]]){
  state=sample(m,state,t,x,y,15);assert.equal(state.status,'active');
 }
});
test('hors trajet confirmé après un doute, jamais par un seul relevé',()=>{
 const m=model(crossing),s=sample(m,null,0,65,0);
 const a=sample(m,s,1,-200,-200),b=sample(m,a,4,-202,-200),c=sample(m,b,7,-205,-200);
 assert.equal(a.status,'uncertain');assert.equal(b.status,'uncertain');assert.equal(c.status,'offroute');
});
test('après une pause, une ancienne portion derrière la progression ne peut valider une reprise',()=>{
 const m=model(crossing);
 const previous=sample(m,null,0,65,21);
 // At this second pass, the known progression excludes the earlier branch.
 const known=sample(m,previous,3,65,0);
 assert.equal(known.status,'active');
 const resumed={...known,last:null,status:'waiting'};
 const first=sample(m,resumed,4,85,0);
 assert.equal(first.status,'uncertain');
 assert.equal(first.next,null);
 const second=sample(m,first,5,96,0);
 assert.equal(second.status,'uncertain');
 assert.equal(second.next,null);
 assert.equal(second.progress,known.progress);
});
test('mesures très rapprochées et point immobile au croisement',()=>{
 const m=model(crossing);
 let s=sample(m,null,0,65,0);
 for(const t of [1,2,3]){s=sample(m,s,t,65,0);assert.equal(s.status,'uncertain')}
 s=sample(m,s,4,87,0);
 s=sample(m,s,4.1,88,0);
 assert.equal(s.status,'uncertain');
 s=sample(m,s,5,90,0);
 assert.equal(s.status,'active');
});
