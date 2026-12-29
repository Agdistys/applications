import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['STATION WINDOW MODEL','PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);

const state={leg:0,progress:0,last:{at:200},confirmedAt:200};
const shape={
 steps:[{leg:0,at:0,end:50000,roadMeters:51000},{leg:0,at:50000,end:100000,roadMeters:49000},
 {leg:1,at:100000,end:120000,roadMeters:19500},{leg:2,at:120000,end:200000,roadMeters:80500}],
 ends:[{at:100000,roadMeters:100000},{at:120000,roadMeters:19500},{at:200000,roadMeters:80500}],meters:200000
};
const estimate=(progress=0,replace=false,changes={},model=shape)=>m.fuelPausedHint(model,200000,{...state,progress,...changes},replace);
const preview=(target=100,tolerance=20,hint=estimate())=>m.fuelTargetPreview({target,tolerance},hint);
test('T12 • 100 ± 20 et bornes de la route restante',()=>{
 const v=preview();assert.equal(v.min,80);assert.equal(v.max,120);assert.equal(v.scale,200);
 assert.equal(preview(10).min,0);assert.equal(preview(190).max,200);
 assert.equal(preview(.3,.1).min,.2);assert.equal(preview(.3,.1).max,.4);
});
test('les manœuvres routières déterminent la distance restante',()=>{
 assert.equal(estimate(50000).km,149);assert.equal(estimate(25000).km,174.5);
 assert.equal(estimate(120000,false,{leg:2}).km,80.5);
});
test('remplacement avant étape, dernière station et passage sur une autre portion',()=>{
 assert.equal(estimate(50000,true).km,68.5);assert.equal(estimate(50000,true).step,true);
 assert.equal(estimate(100000,true,{leg:1}).km,100);assert.equal(estimate(100000,true,{leg:1}).step,false);
 assert.equal(estimate(120000,true,{leg:2}),null);
});
test('position ou géométrie incertaine, aucune estimation',()=>{
 for(const change of [{fork:{}},{entry:{}},{reacquiring:true},{offCount:1},{offUnstable:true},{leg:3},{confirmedAt:201},{last:null}]){
  assert.equal(estimate(0,false,change),null);
 }
 const model=structuredClone(shape);model.steps[0].roadMeters=NaN;
 assert.equal(estimate(0,false,{},model),null);assert.equal(estimate(110000),null);
});
test('recalcul de remplacement plus court, conserver la borne après erreur de cible',()=>{
 const w=m.guidanceFuelWindow({mode:'around',target:100,tolerance:20},
  {route:{distance:175000},model:{ends:[{roadMeters:90299},{}]}},true);
 const checked=m.fuelSearchHint(w,500);assert.equal(checked.estimated,false);assert.equal(checked.step,true);
 const v=preview(100,20,checked);assert.ok(v.beyond);assert.equal(v.target,100);assert.equal(v.fit,90.2);
 assert.equal(preview(90.2,20,checked).max,90.299);
});
test('au-dessous de 100 mètres, aucune suggestion numérique positive',()=>{
 const v=preview(.1,.1,{km:.099999});assert.equal(v.fit,0);assert.ok(v.beyond);
 assert.equal(preview(.1,.1,{km:.1}).max,.1);
});
test('sans distance récente, distinguer la zone demandée de la zone disponible',()=>{
 const v=preview(400,20,null);assert.equal(v.min,380);assert.equal(v.max,420);assert.equal(v.fit,null);assert.equal(v.scale,400);
 for(const length of [NaN,0,-1,Infinity,40001])assert.equal(m.fuelSearchHint({length,valid:true},200),null);
 assert.equal(m.fuelSearchHint({length:15,valid:false,field:null},200),null);
});
test('aucune zone ancienne pour une saisie vide ou hors pas',()=>{
 for(const t of ['',' ',0,-1,.31,40001,Infinity]){
  assert.equal(preview(t).error,'target');assert.equal(preview(10,t).error,'tolerance');assert.equal(preview(t).max,undefined);
 }
});
test('la suggestion ajuste par défaut à la baisse sans changer le critère',()=>{
 for(const km of [.29,.3,.49,1.9,18.99999,980.1234]){
  const v=preview(1000,.1,{km});assert.equal(v.target,1000);assert.ok(v.fit<=km);assert.ok(km-v.fit<.1000001);
 }
});
