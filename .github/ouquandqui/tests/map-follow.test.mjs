import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const size={x:390,y:300};
for(const [x,y,mode] of [
 [0,0,'inside'],[195,150,'inside'],[389.5,299.5,'inside'],[390,15,'outside'],
 [39,300,'outside'],[-1,25,'outside'],[100,-1,'outside'],[NaN,33,'overview']
])test('cadre '+x+' / '+y+' · '+mode,()=>assert.equal(m.guidanceCameraMode({x,y},size),mode));
test('absence de position ou de projection',()=>{
 assert.equal(m.guidanceCameraMode(null,size),'overview');
 assert.equal(m.guidanceCameraMode({x:0,y:0},{x:0,y:300}),'overview');
});
const now=1_800_000_000_000;
const g={state:{status:'active',last:{point:[5,45],at:now}},lastRaw:{coords:{latitude:45,longitude:5,accuracy:6},timestamp:now}};
const locate=(patch,at=now,hidden=false)=>m.guidanceCameraLocation({...g,...patch},at,hidden);
test('position récente confirmée uniquement',()=>{
 assert.equal(locate({},now+15000).mode,'route');assert.equal(locate({},now+15001),null);
 assert.equal(locate({lastRaw:null}),null);
 assert.equal(locate({lastRaw:{...g.lastRaw,timestamp:now-50}}),null);
});
test('le losange GPS seul reste recentrable durant un calcul',()=>{
 assert.equal(locate({state:{...g.state,status:'offroute'},loading:true}).mode,'gps');
 assert.equal(locate({state:{...g.state,status:'recalculation-error'}}).mode,'gps');
});
for(const key of ['paused','invalid'])test('position écartée · '+key,()=>assert.equal(locate({[key]:true}),null));
test('second plan, position instable, branche incertaine, arrêt et arrivée',()=>{
 assert.equal(locate({},now,true),null);
 for(const patch of [{fork:true},{offUnstable:true},{status:'stop'},{status:'arrived'},{status:'uncertain'}])
  assert.equal(locate({state:{...g.state,...patch}}),null);
});
