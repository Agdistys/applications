import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.match(/^function guidanceMeters\(.*$/m)[0],m);
vm.runInContext(source.split('// BEGIN REROUTE RANGE MODEL')[1].split('// END REROUTE RANGE MODEL')[0],m);

const origin={kind:'start'},station={kind:'station',stationId:'42'},end={kind:'end'};
const strict={id:'42',strictRange:true},nodes=[origin,station,end];
const make=()=>({
 nodes:nodes.slice(),reach:m.reroutedStation(nodes,strict,null),model:{},
 state:{status:'active',leg:0,confirmedAt:10000,snapped:[5,45],
  last:{point:[5,45],at:10000,accuracy:4,speed:0}}
});
test('seule une station restante avec portée imposée ou renseignée est concernée',()=>{
 assert.equal(m.reroutedStation([origin,end],strict,{status:'stale'}),null);
 assert.equal(m.reroutedStation(nodes,{id:'43',strictRange:true},null),null);
 assert.equal(m.reroutedStation(nodes,{...strict,strictRange:false},null),null);
 assert.equal(m.reroutedStation(nodes,null,{status:'pending'}),null);
 assert.equal(m.reroutedStation(nodes,strict,null).node,station);
});
test('la référence de la station ne transporte aucune estimation de carburant',()=>{
 for(const status of ['current','stale']){
  const r=m.reroutedStation(nodes,null,{status,remaining:999,reserve:30});
  assert.equal(r.node,station);assert.equal(r.rest,null);assert.deepEqual(Object.keys(r).sort(),['node','rest']);
 }
});
test('une étape préalable ne donne pas une portée jusqu’à la station',()=>{
 const g=make();g.nodes.splice(1,0,{kind:'pickup'});
 g.reach=m.reroutedStation(g.nodes,strict,null);
 assert.equal(m.stationRangePending(g),false);
 g.state.leg=1;assert.equal(m.stationRangePending(g),true);
 g.state.leg=2;assert.equal(m.stationRangePending(g),false);
});
test('la fin de portion, un remplacement ou un arrêt à la pompe retire le rappel',()=>{
 for(const status of ['stop','arrived']){
  const g=make();g.state.status=status;assert.equal(m.stationRangePending(g),false);
 }
 const g=make();g.nodes[1]={...station};assert.equal(m.stationRangePending(g),false);
 g.nodes[1]=station;
 for(const status of ['pending','current']){
  g.range={status};assert.equal(m.stationRangePending(g),false);
 }
});
test('aucune action en cas de vérification incompatible, d’attente ou de calcul',()=>{
 for(const k of ['loading','stationHold','rangeJob','fuel','skip','invalid']){
  const g=make();g.paused=true;g.state.status='paused';g[k]=true;
  assert.equal(m.stationRangeReady(g,10000),false);
 }
});
test('en suivi, arrêt confirmé, position récente et précise concordante',()=>{
 const g=make();assert.equal(m.stationRangeReady(g,10000),false);
 g.reach.rest={stopped:true,lastAt:10000};
 assert.equal(m.stationRangeReady(g,12000),true);
 for(const now of [9999,12001])assert.equal(m.stationRangeReady(g,now),false);
 g.reach.rest.lastAt--;assert.equal(m.stationRangeReady(g,10000),false);
});
test('une position incertaine ne donne aucun raccourci',()=>{
 for(const k of ['fork','stationVisit','reacquiring','entry']){
  const g=make();g.state[k]=true;assert.ok(!m.stationRangeFix(g.state,10000));
 }
 const g=make();g.state.last.accuracy=21;assert.ok(!m.stationRangeFix(g.state,10000));
 g.state.last.accuracy=20;g.state.snapped=[5.0003,45];assert.ok(!m.stationRangeFix(g.state,10000));
});
test('en pause, la saisie seule ne valide aucune estimation',()=>{
 const g=make();g.paused=true;g.state.status='paused';g.state.last=null;
 assert.equal(m.stationRangeReady(g,10000),true);
 assert.throws(()=>m.stationRangeCheck(g.state,10000,10000),/précis/);
});
test('après saisie, contrôle de date et de mouvement au moment de la demande',()=>{
 const {state:s}=make();
 assert.doesNotThrow(()=>m.stationRangeCheck(s,10000,12000));
 assert.throws(()=>m.stationRangeCheck(s,10001,10001),/Nouveau/);
 s.last.speed=3;assert.throws(()=>m.stationRangeCheck(s,9999,10000),/mouvement/);
});
