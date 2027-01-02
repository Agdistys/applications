import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const model=vm.createContext({});
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN MAP POINTS MODEL\n')[1].split('// END MAP POINTS MODEL')[0],model);
const pin=(number,x=50,y=40,priority=0)=>({number,x,y,priority,w:44,h:44});
test('cent points coïncidents conservent leurs identités et numéros',()=>{
 const points=Array.from({length:100},(_,i)=>pin(100-i));
 const groups=model.stationMarkerGroups(points);
 assert.equal(groups.length,1);
 assert.equal(groups[0].members.length,100);
 groups[0].members.forEach((p,i)=>assert.equal(p.number,i+1));
 assert.equal(points[0].number,100);
});
test('les cibles jointives restent distinctes, les chevauchements ne forment pas une chaîne',()=>{
 const groups=model.stationMarkerGroups([pin(1,0),pin(2,30),pin(3,60),pin(4,104)]);
 assert.equal(groups.length,3);
 assert.equal(groups[0].members.length,2);
 assert.equal(groups[1].point.number,3);
});
test('priorité au point visible et au clavier, ordre du menu stable',()=>{
 const [group]=model.stationMarkerGroups([pin(1),pin(3,50,45,2),pin(2)]);
 assert.equal(group.point.number,3);
 assert.equal(group.members.map(p=>p.number).join(','),'1,2,3');
});
test('visibilité et accès uniques à cent stations de tailles variables',()=>{
 const points=Array.from({length:100},(_,i)=>({...pin(i,17*i%300,113*i%240,i%3),w:i%2?44:80,h:i%2?44:80}));
 const groups=model.stationMarkerGroups(points),seen=new Set();
 for(const group of groups){
  for(const other of groups)if(group!==other)assert.ok(!model.markersOverlap(group.point,other.point));
  for(const p of group.members){assert.ok(!seen.has(p));seen.add(p);assert.ok(model.markersOverlap(group.point,p))}
 }
 assert.equal(seen.size,100);
});
test('libellés de variantes déplacés dans la vue, aucun déplacement des stations',()=>{
 const view={w:320,h:240},box=pin(1,5,5),stations=[pin(1,7,9),pin(2,50,30)],before=JSON.stringify(stations);
 const d=model.routeLabelOffset(box,view,stations),result={...box,x:box.x+d.x,y:box.y+d.y};
 assert.equal(JSON.stringify(stations),before);
 assert.ok(result.x>=4&&result.y>=4&&result.x+44<=316&&result.y+44<=236);
 for(const p of stations)assert.ok(!model.markersOverlap(result,p,5));
 assert.equal(model.routeLabelOffset(result,view,stations).x,0);
 assert.equal(model.routeLabelOffset(pin(3,-80),view,stations).x,0);
});
