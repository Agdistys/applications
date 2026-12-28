import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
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

// A route already in use must survive a bad first fix after a gap.
function resume(state){
 return {...state,last:null,status:'waiting',nearSince:null,next:null};
}
for(const provider of ['osrm','ign']){
 const line=()=>model([[0,0],[150,0],[350,0],[550,0]],provider);
 test(provider+' • pause puis bond isolé, retour immédiat au bon endroit',()=>{
  const m=line(),first=sample(m,null,0,20,0);
  const far=sample(m,resume(first),20,425,0);
  assert.equal(far.status,'uncertain');assert.equal(far.progress,first.progress);
  assert.equal(far.next,null);assert.equal(far.remaining,null);assert.equal(far.nearSince,null);
  assert.equal(far.last,null);assert.equal(far.offCount,0);
  const back=sample(m,far,21,29,0);
  assert.equal(back.status,'active');assert.equal(back.next.index,1);
  assert.ok(back.progress>28&&back.progress<30);
 });
 test(provider+' • tunnel, deux relevés compatibles et aucun avancement anticipé',()=>{
  const m=line(),first=sample(m,null,0,3,0);
  const far=sample(m,first,19,250,0);
  assert.equal(far.status,'uncertain');assert.equal(far.last,first.last);
  for(const t of [19,18.5])assert.equal(sample(m,far,t,251,0).ignored,true);
  const fast=sample(m,far,19.5,253,0);assert.equal(fast.status,'uncertain');
  const ok=sample(m,fast,20,257,0);assert.equal(ok.status,'active');
  assert.equal(ok.next.index,2);assert.ok(ok.progress>256&&ok.progress<258);
 });
 test(provider+' • écart de temps, saut intermédiaire ou perte de précision cassent la paire',()=>{
  const m=line(),first=sample(m,null,0,0,0),far=sample(m,first,20,225,0);
  for(const [seconds,x,precision] of [[29,230,4],[22,497,4],[22,145,4],[22,235,65]]){
   let s=sample(m,far,seconds,x,0,precision);assert.equal(s.status,'uncertain');
   assert.equal(s.progress,first.progress);assert.equal(s.next,null);
   if(precision>50){
    s=sample(m,s,23,241,0);assert.equal(s.status,'uncertain');
   }
   s=sample(m,s,seconds+2,x+10,0);assert.equal(s.status,'active');
  }
 });
 test(provider+' • premier départ, progression continue et reprise proche sans attente',()=>{
  const m=line();
  assert.equal(sample(m,null,0,355,0).status,'active');
  const first=sample(m,null,0,0,0);
  assert.equal(sample(m,first,15,320,0).status,'active');
  assert.equal(sample(m,resume(first),30,65,0).status,'active');
  assert.equal(sample(m,first,30,65,0).status,'active');
 });
 test(provider+' • retour très rapide, le temps écoulé reste contrôlé',()=>{
  const m=line(),s=resume(sample(m,null,0,0,0));
  const f=sample(m,s,1,440,0),again=sample(m,f,2,450,0);
  assert.equal(again.status,'uncertain');assert.ok(again.progress<1);
  assert.equal(sample(m,again,3,18,0).status,'active');
 });
 test(provider+' • l’arrivée attend sa propre confirmation après le bond',()=>{
  const m=line(),initial=sample(m,null,0,0,0);
  const destination=(s,sec)=>engine.guidanceTrack(m,s,{coords:{longitude:end[0],latitude:end[1],accuracy:4},timestamp:now+sec*1000},now+sec*1000);
  const first=destination(initial,20);
  assert.equal(first.status,'uncertain');assert.equal(first.nearSince,null);
  const second=destination(first,22);
  assert.equal(second.status,'active');assert.equal(second.nearSince,now+22000);
  assert.equal(destination(second,24).status,'arrived');
 });
}
test('interruption puis croisement, conserver le doute même en revenant près du départ',()=>{
 const m=model(crossing),s=sample(m,null,0,5,0);
 const jump=sample(m,s,20,118,92);
 assert.equal(jump.status,'uncertain');
 const fork=sample(m,jump,22,65,0);assert.equal(fork.status,'uncertain');
 const branch=sample(m,fork,24,85,0);assert.equal(branch.status,'uncertain');
 const ok=sample(m,branch,25,95,0);assert.equal(ok.status,'active');assert.equal(ok.next.index,1);
});
test('sortie après le bond, seuls trois relevés hors du tracé confirment l’écart',()=>{
 const m=model([[0,0],[350,0]]),start=sample(m,null,0,0,0);
 let s=sample(m,start,17,250,0);assert.equal(s.status,'uncertain');
 for(const t of [18,21]){s=sample(m,s,t,-250,70);assert.equal(s.status,'uncertain')}
 s=sample(m,s,23,-249,70);assert.equal(s.status,'offroute');assert.equal(s.progress,start.progress);
});
test('virage puis arrivée après deux silences • contrôle historique avec confirmation GPS',()=>{
 const nodes=[start,end].map(([x,y])=>({point:[y,x]}));
 const m=engine.guidanceModel(road(),'osrm',nodes),turn=[end[0],start[1]];
 let s={status:'waiting'};
 function at(p,t){
  const timestamp=now+t*1000;
  s=engine.guidanceTrack(m,s,{coords:{longitude:p[0],latitude:p[1],accuracy:5},timestamp},timestamp);
 }
 at(start,0);assert.equal(s.status,'active');assert.match(s.next.text,/gauche/);assert.ok(s.next.distance>390);
 at(turn,30);assert.equal(s.status,'uncertain');assert.equal(s.next,null);
 at(turn,31);assert.match(s.next.text,/gauche/);assert.ok(s.next.distance<1);
 at(end,90);assert.equal(s.status,'uncertain');assert.equal(s.nearSince,null);
 at(end,91);assert.equal(s.status,'active');assert.ok(s.next);
 at(end,93);assert.equal(s.status,'arrived');assert.equal(s.next,null);
});
test('trois points alternés à plusieurs kilomètres ne prouvent pas une sortie de route',()=>{
 const m=model([[0,0],[350,0]]);
 let s=sample(m,null,0,0,0);
 for(const [t,x] of [[1,-2000],[4,2000],[7,-2000]]){
  s=sample(m,s,t,x,-500);assert.equal(s.status,'uncertain');assert.equal(s.offCount,1);
 }
 assert.equal(s.offUnstable,true);assert.equal(s.offSince,now+7000);
 s=sample(m,s,10,-2003,-502);assert.equal(s.status,'uncertain');
 s=sample(m,s,12,-2005,-503);assert.equal(s.status,'offroute');assert.equal(s.offUnstable,false);
});
test('retour en arrière et éloignement latéral forment deux séquences différentes',()=>{
 const m=model([[0,0],[390,0]]);
 let s=sample(m,null,0,260,0);
 s=sample(m,s,3,179,0);s=sample(m,s,5,170,0);assert.equal(s.offCount,2);
 s=sample(m,s,8,170,72);assert.equal(s.offCount,1);assert.equal(s.status,'uncertain');
 s=sample(m,s,10,265,0);assert.equal(s.status,'active');
});
