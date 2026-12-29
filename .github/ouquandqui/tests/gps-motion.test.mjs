import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const t=1_800_000_000_000;
const xy=(x,y)=>[5+x/78627,45+y/111195];
const fix=(x,sec,opts={})=>({status:'active',leg:0,projectedAt:x,last:{at:t+1000*sec,point:xy(x,0),speed:10,accuracy:5,...opts}});
const apply=(prev,state,delta=0,clock=state.last.at-t)=>m.guidanceMotionAdvance(prev,state,state.last.at+delta,clock);
const seed=()=>apply(apply(null,fix(0,0)),fix(25,2));
const result=()=>apply(seed(),fix(50,4));
for(const [x,y,angle,label] of [[0,30,0,'le nord'],[30,30,45,'le nord-est'],[30,0,90,'l’est'],[30,-30,135,'le sud-est'],[0,-30,180,'le sud'],[-30,-30,225,'le sud-ouest'],[-30,0,270,'l’ouest'],[-30,30,315,'le nord-ouest']]){
 test('orientation locale vers '+label,()=>{
  const bearing=m.guidanceMotionBearing(xy(0,0),xy(x,y));
  assert.ok(Math.abs(bearing-angle)<.1);
  assert.equal(m.guidanceMotionLabel(bearing),'Déplacement observé vers '+label);
 });
}
test('deux segments confirmés, même sans vitesse déclarée',()=>{
 assert.equal(seed().angle,null);assert.equal(apply(seed(),fix(50,4,{speed:null})).angle,90);
});
test('les petits pas cohérents se cumulent sur quelques secondes',()=>{
 let prev=null;
 for(let i=0;i<8;i++)prev=apply(prev,fix(6*i,i));
 assert.equal(prev.angle,90);
});
test('immobilité et bruit • pas de cap par défaut',()=>{
 for(const speed of [0,.9,1.59,65,NaN])assert.equal(apply(seed(),fix(50,4,{speed})),null);
 for(const x of [24,25,26])assert.equal(apply(seed(),fix(x,4)).angle,null);
});
test('marge trop large ou progression insuffisante',()=>{
 assert.equal(apply(seed(),fix(50,4,{accuracy:21})),null);
 assert.equal(apply(seed(),fix(43,4,{accuracy:16})).angle,null);
 assert.equal(apply(seed(),{...fix(50,4),projectedAt:27}).angle,null);
});
test('intervalle, saut incohérent et point dans le futur',()=>{
 assert.equal(apply(seed(),fix(50,8)).angle,null);
 assert.equal(apply(seed(),fix(100,2.6)).angle,null);
 assert.equal(apply(seed(),fix(50,4),-100),null);
 assert.equal(apply(seed(),fix(50,4),5000),null);
});
test('horloge figée ou retour ancien • aucune prolongation',()=>{
 assert.equal(apply(seed(),fix(50,4),0,8001).angle,null);
 const prev=result();
 assert.equal(apply(prev,fix(20,3)),prev);
 assert.equal(apply(prev,fix(55,4)),prev);
 assert.equal(apply(seed(),fix(50,4),1400,5400).deadline,9000);
});
test('pause, station, arrêt ou branche en attente • effacer la série',()=>{
 for(const status of ['stop','arrived','paused','uncertain','offroute','waiting','recalculation-error'])
  assert.equal(apply(seed(),{...fix(50,4),status}),null);
 assert.equal(apply(seed(),{...fix(50,4),fork:{}}),null);
 assert.equal(apply(seed(),{...fix(50,4),offUnstable:true}),null);
 assert.equal(apply(seed(),{...fix(50,4),leg:1}).angle,null);
});
test('virage serré • retirer le sens antérieur',()=>{
 assert.equal(apply(seed(),fix(50,4,{point:xy(25,25)})).angle,null);
 assert.equal(m.guidanceMotionDelta(358,2),4);
 assert.equal(m.guidanceMotionDelta(80,270),170);
});
test('aucune confiance dans la boussole ni dans une consigne à venir',()=>{
 const obs={...fix(50,4,{heading:335}),next:{text:'Faire demi-tour'}};
 assert.equal(apply(seed(),obs).angle,90);
});
test('la fenêtre de mesure reste bornée',()=>{
 let prev=null;
 for(let i=0;i<90;i++)prev=apply(prev,fix(i*2,i*.1));
 assert.ok(prev.samples.length<=24);assert.ok(prev.samples.at(-1).at-prev.samples[0].at<=8000);
});
