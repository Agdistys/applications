import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';
const m={structuredClone};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const now=1800000000000;
const model=m.guidanceModel(road(),'osrm',[start,end].map(([lon,lat])=>({point:[lat,lon]})));
const raw=(position=start,at=now,accuracy=4)=>({coords:{longitude:position[0],latitude:position[1],accuracy},timestamp:at});
const active=m.guidanceTrack(model,null,raw(),now);
test('la position doit provenir du dernier relevé accepté et rester fraîche',()=>{
 assert.equal(m.guidanceLocation(active,raw(),now).mode,'route');
 assert.equal(m.guidanceLocation(active,raw(),now+15000).mode,'route');
 for(const [fix,time] of [[null,now],[raw(end),now],[raw(start,now-1),now],[raw(start,now,55),now],[raw(),now+15001],[raw(),now-3001]]){
  assert.equal(m.guidanceLocation(active,fix,time),null);
 }
});
test('un état incertain ne récupère pas le point conservé pour contrôler les sauts',()=>{
 for(const status of ['waiting','stop','arrived','paused','uncertain','error']){
  assert.equal(m.guidanceLocation({...active,status},raw(),now),null);
 }
 assert.equal(m.guidanceLocation({...active,status:'offroute',fork:{observedAt:now}},raw(),now),null);
});
for(const provider of ['ign','osrm'])test(provider+' • GPS seul distinct de la projection et sans instruction pendant un écart',()=>{
 const route=m.guidanceModel(road([start,end],provider),provider,[start,end].map(([lon,lat])=>({point:[lat,lon]})));
 let state=active;
 for(const t of [2,5,8]){
  const at=now+t*1000,fix=raw([5.001,45.001],at);
  state=m.guidanceTrack(route,state,fix,at);
  const position=m.guidanceLocation(state,fix,at);
  assert.equal(position.mode,'gps');assert.equal(position.point[1],45.001);assert.equal(position.reference[1],45);
  assert.equal(state.next,null);assert.equal(state.progress,0);
 }
 assert.equal(state.status,'offroute');
 const fix=raw([5.001,45],now+9000);
 state=m.guidanceTrack(route,state,fix,now+9000);
 assert.equal(m.guidanceLocation(state,fix,now+9000).mode,'route');
 assert.equal(state.offReference,null);
});
test('schéma de secours • coordonnées extrêmes cadrées, orientations et géométrie conservées',()=>{
 for(const point of [[4.8,45.3],[5.3,44.91],[5,45],[4.9,44.9]]){
  const line=structuredClone(model.points),project=m.guidanceSketchProjection(line,{point});
  for(const p of [...line,point]){
   const [x,y]=project(p);
   assert.ok(x>=29.9&&x<=570.1&&y>=31.9&&y<=268.1);
  }
  assert.ok(project(start)[0]<project(end)[0]&&project(start)[1]>project(end)[1]);
  assert.equal(JSON.stringify(line),JSON.stringify(model.points));
 }
});

// The map marks the accepted instruction, never a turn guessed from the line.
for(const provider of ['ign','osrm'])test(provider+' • ancrage exact sur la manœuvre active sans déplacer la position',()=>{
 const route=m.guidanceModel(road([start,end],provider),provider,[start,end].map(([lon,lat])=>({point:[lat,lon]})));
 const state=m.guidanceTrack(route,null,raw(),now),before=JSON.stringify([route,state]);
 const point=m.guidanceTurnPoint(route,state);
 assert.equal(JSON.stringify(point),JSON.stringify([end[0],start[1]]));
 assert.equal(JSON.stringify([route,state]),before);
 assert.equal(m.guidanceTurnPoint(route,{...state,progress:route.steps[1].at+.1}),null);
 assert.equal(m.guidanceTurnPoint(route,{...state,leg:1}),null);
});
test('le repère attend une seule direction en cours de validité',()=>{
 for(const patch of [{status:'paused'},{status:'uncertain'},{status:'offroute'},{status:'stop'},{status:'arrived'},{status:'waiting'},{status:'recalculation-error'},{next:null},{fork:{}},{last:null},{offUnstable:true},{progress:NaN}]){
  assert.equal(m.guidanceTurnPoint(model,{...active,...patch}),null);
 }
 for(const change of [{index:999},{index:0},{index:2},{distance:NaN},{distance:0},{distance:-1}]){
  assert.equal(m.guidanceTurnPoint(model,{...active,next:{...active.next,...change}}),null);
 }
});
test('aucune anticipation cartographique sur un simple changement de nom ou une manœuvre invalide',()=>{
 for(const change of [{type:'new name'},{type:'notification'},{type:'depart'},{type:'arrive'},{type:'turn',modifier:'straight'},{point:null},{point:[5,NaN]},{at:NaN},{at:model.ends[0].at}]){
  const copy=structuredClone(model);
  Object.assign(copy.steps[active.next.index],change);
  assert.equal(m.guidanceTurnPoint(copy,active),null);
 }
});
test('une bifurcation, une bretelle et un rond-point gardent le point de la consigne',()=>{
 for(const type of ['fork','off ramp','on ramp','roundabout','exit roundabout','rotary','exit rotary']){
  const copy=structuredClone(model);
  Object.assign(copy.steps[active.next.index],{type,exit:2});
  assert.equal(m.guidanceTurnPoint(copy,active),copy.steps[active.next.index].point);
 }
});
test('aucun décalage du repère sur les bords et sous les commandes ou les autres points',()=>{
 const fits=(x,y,obstacles=[])=>m.guidancePointFits(x,y,{left:10,top:90,right:410,bottom:390},obstacles);
 assert.ok(fits(54,125));
 for(const [x,y] of [[15,200],[60,100],[300,389],[408,110],[-50,109],[NaN,120]])assert.equal(fits(x,y),false);
 const neighbors=[{left:60,right:85,top:190,bottom:215},{left:200,right:395,top:320,bottom:380}];
 assert.equal(fits(100,200,neighbors),false);
 assert.equal(fits(205,330,neighbors),false);
 assert.ok(fits(110,200,neighbors));
 assert.ok(fits(110,200,[{left:0,top:0,right:0,bottom:0}]));
});
