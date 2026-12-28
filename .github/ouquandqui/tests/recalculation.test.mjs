import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
import {point,trace,crossing} from './helpers/close-roads.mjs';
const engine={structuredClone};
vm.createContext(engine);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],engine);
const started=1800000000000;
const job={started,origin:{point:start,accuracy:5,at:started}};
const nodes=points=>points.map(([lon,lat])=>({point:[lat,lon]}));
const model=engine.guidanceModel(road(),'osrm',nodes([start,end]));
function apply(x,y,dt=4000,options={}){
 const [longitude,latitude]=point(x,y);
 const raw={timestamp:started+dt,coords:{longitude,latitude,accuracy:options.accuracy??5}};
 return engine.guidanceRecalculationState(options.model||model,job,raw,started+(options.elapsed??dt));
}
test('nouveau guidage • progression courante, prochain virage et temps mis à jour ensemble',()=>{
 const first=apply(0,0,0),later=apply(90,4);
 assert.equal(later.status,'active');
 assert.ok(Math.abs((first.next.distance-later.next.distance)-90)<1);
 assert.ok(Math.abs((first.remaining-later.remaining)-90)<1);
 assert.ok(Math.abs((first.seconds-later.seconds)-9)<.1);
 assert.equal(later.last.at,started+4000);
});
test('délai de réponse borné même avec un signal récent et rejet des horloges incohérentes',()=>{
 assert.equal(apply(100,0,15000).status,'active');
 assert.throws(()=>apply(100,0,15001),/tardive/);
 assert.throws(()=>apply(0,0,-1),/tardive/);
 assert.throws(()=>apply(0,0,-1,{elapsed:100}),/confirmer/);
 assert.throws(()=>apply(0,0,5000,{elapsed:1000}),/incohérente/);
 assert.throws(()=>apply(0,0,4000,{accuracy:51}),/imprécise/);
});
test('décalage latéral et bond impossible, même sur une voie proche',()=>{
 assert.throws(()=>apply(80,24),/tracé/);
 assert.throws(()=>apply(80,37,4000,{accuracy:48}),/tracé/);
 assert.throws(()=>apply(210,0,1000),/confirmer/);
});
test('une boucle ou un embranchement ambigu ne valide pas le nouveau guidage',()=>{
 for(const offsets of [crossing,[[0,0],[0,105],[90,105],[90,-60],[150,-60]]]){
  const curved=engine.guidanceModel(trace(offsets),'osrm',nodes([start,end]));
  assert.throws(()=>apply(offsets===crossing?65:90,0,8000,{model:curved}),/tracé/);
 }
});
test('impossible de se projeter après une station qui reste à desservir',()=>{
 const points=[start,point(80,80),end];
 const via=engine.guidanceModel(road(points),'osrm',nodes(points));
 assert.equal(apply(50,0,4000,{model:via}).leg,0);
 assert.throws(()=>apply(165,80,6000,{model:via}),/tracé/);
});

const detachedNetwork={state:{status:'offroute'},model:{},auto:true,paused:false,loading:false,recalculateFailed:false,lastRecalculate:1000};
test('réseau • aucune relance sans connexion, ni avec une position antérieure',()=>{
 for(const patch of [{offline:true},{reconnectedAt:0},{reconnectedAt:started},{paused:true},{auto:false},{loading:true},{recalculateFailed:true}]){
  assert.equal(engine.guidanceAutoRouteDue({...detachedNetwork,...patch},32000),false);
 }
});
test('réseau • trente secondes après le dernier départ, sous réserve d’un écart confirmé',()=>{
 assert.equal(engine.guidanceAutoRouteDue(detachedNetwork,30999),false);
 assert.equal(engine.guidanceAutoRouteDue(detachedNetwork,31000),true);
 for(const status of ['waiting','uncertain','active','stop','arrived','recalculation-error'])
  assert.equal(engine.guidanceAutoRouteDue({...detachedNetwork,state:{status}},31000),false);
});
test('réseau • le retour du signal ne vaut pas confirmation de la position',()=>{
 const state=engine.guidanceNetworkState({...detachedNetwork,reconnectedAt:started});
 assert.equal(state.ready,false);assert.equal(state.away,true);assert.match(state.text,/GPS/);
 assert.equal(engine.guidanceNetworkState({...detachedNetwork,reconnectedAt:null}).text,'');
});
test('réseau • démarrage, pause, chargement et sortie de route restent distincts',()=>{
 const offline=patch=>engine.guidanceNetworkState({...detachedNetwork,offline:true,...patch}).text;
 assert.match(offline({model:null}),/démarrer/);assert.match(offline({paused:true}),/conservé/);
 assert.match(offline({state:{status:'active'}}),/chargé/);assert.match(offline({}),/recalcul suspendu/);
});
