import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const plan={points:[0,1,2,3,4,5],distances:[0,4,8,12,16,20],length:20,section:{from:0,to:20}};
const settings={radius:2};
const now=Date.parse('2026-09-17T10:00:00Z');
const station=(id='A',price=1.5,updated='2026-09-17T09:00:00Z')=>({id,lat:45,lon:5,price,updated,insertion:1});
const point=(i,stations=[],opts={})=>[i,{stations,issues:[],unavailable:[],...opts}];
const merge=(prev,replies,attempted)=>m.fuelCollectionMerge(prev,replies,attempted,plan,settings,s=>s.lon>0,now);
const ids=rows=>rows.map(s=>s.id).join('');
const initial=()=>merge(null,[point(1,[station()]),point(3),point(0)],[0,1,2,3]);
test('STA-06 • les points ayant échoué ne sont pas confondus avec ceux encore à interroger',()=>{
 const a=initial();
 assert.equal(a.failed,1);assert.equal(a.unrequested,2);assert.equal(a.missing.join(), '2,4,5');
 const b=merge(a,[point(5),point(4)],[2,4,5]);
 assert.equal(b.failed,1);assert.equal(b.unrequested,0);assert.equal(b.missing.join(),'2');
 assert.equal(a.answered.join(),'0,1,3');
});
test('STA-07 • l’empreinte est recalculée suivant la distance et les réponses vides sont acquises',()=>{
 const a=initial(),b=merge(a,[point(5),point(4),point(2)],[2,4,5]);
 assert.ok(m.guidanceFuelFootprint(a).gaps.length);assert.equal(m.guidanceFuelFootprint(b).gaps.length,0);
 assert.equal(b.answered.join(),'0,1,2,3,4,5');assert.equal(b.partial,false);
});
test('STA-07 • une même réponse limitée ne compte jamais deux fois',()=>{
 const a=merge(null,[point(0,[],{limited:true})],[0]);
 const b=merge(a,[point(0,[],{limited:true}),point(1)],[1]);
 assert.equal(b.limited,1);assert.equal(b.answered.join(),'0,1');
});
test('STA-04 • préférer la déclaration datée la plus récente malgré l’ordre des retours',()=>{
 const recent=station('A',1.45,'2026-09-17T09:50:00Z'),old=station();
 for(const rows of [[recent,old],[old,recent]]){
  const a=merge(null,[point(0,rows)],[0]);assert.equal(a.stations.length,1);assert.equal(a.stations[0].price,1.45);
 }
 const b=merge(initial(),[point(2,[station('A',1,'2026-09-18T10:00:00Z')])],[2]);
 assert.equal(b.stations[0].price,1.5);
});
test('STA-09 • prix contradictoires simultanés, aucune recommandation',()=>{
 const b=merge(initial(),[point(2,[station('A',1.2)])],[2]);
 assert.ok(b.issues.includes('conflict'));assert.equal(b.stations.length,0);
});
test('STA-09 • une rupture reste bloquante même si un autre point renvoie le prix antérieur',()=>{
 const b=merge(initial(),[point(2,[],{issues:['outage'],unavailable:['A']})],[2]);
 const c=merge(b,[point(4,[station(),station('B'),{...station('C'),lon:-2}])],[4]);
 assert.equal(ids(c.stations),'B');assert.equal(c.issues.join(),'outage');
});
function queue(){
 const a=station(),b=station('B'),c=station('C');
 return {queue:[a,b,c],rows:[{...a,extraKm:5,number:8}],cursor:1,outcomes:new Map([['A','row']]),
  deferred:new Set(),blocked:null,selected:a,review:{},options:{liters:40,cons:6}};
}
const join=(f,rows)=>m.fuelCollectionQueue(f,{rows,excluded:0,reasons:{}});
test('STA-05 • le détour inchangé est valorisé au nouveau prix, avec retrait de la sélection',()=>{
 const f=queue(),b=join(f,[station('A',2)]);
 assert.equal(b.selected,null);assert.equal(b.review,null);assert.equal(b.rows[0].number,8);
 assert.equal(b.rows[0].purchase,80);assert.equal(b.rows[0].detourFuelCost,0.6);assert.equal(b.rows[0].real,80.6);
});
test('STA-05 • le changement de portion ou de coordonnées exige un nouvel accès',()=>{
 for(const patch of [{insertion:2},{lat:45.1},{lon:4}]){const b=join(queue(),[{...station(),...patch}]);
  assert.equal(b.cursor,0);assert.equal(b.selected,null);assert.equal(b.rows.length,0);assert.equal(b.outcomes.size,0)}
});
test('STA-06 • conserver la vérification bloquante, le report et la sélection inchangée',()=>{
 const f=queue();f.blocked='network';f.deferred.add('C');
 const b=join(f,[station('D'),...f.queue]);assert.equal(ids(b.queue),'ABDC');
 assert.equal(b.blocked,'network');assert.ok(b.deferred.has('C'));assert.equal(b.selected,f.selected);
 assert.equal(b.cursor,1);assert.equal(m.guidanceAccessContinue(b,null,20),0);
});
test('STA-06 • préserver les refus valides, retirer les compteurs sans candidate',()=>{
 const f=queue();f.cursor=3;f.outcomes.set('B','noRoute');f.outcomes.set('C','rejected');
 const b=join(f,[station('B'),station('D')]);assert.equal(b.noRoute,1);assert.equal(b.rejected,0);
 assert.equal(b.cursor,1);assert.equal(b.queue[b.cursor].id,'D');
});
