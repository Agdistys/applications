import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.match(/^function guidanceMeters\(.*$/m)[0],m);
vm.runInContext(source.split('// BEGIN REROUTE RANGE MODEL')[1].split('// END REROUTE RANGE MODEL')[0],m);

vm.runInContext(source.slice(source.indexOf('function guidanceStationKey('),source.indexOf('function guidanceStationDecision(')),m);
vm.runInContext(source.split('// BEGIN STATION CRITERIA MODEL')[1].split('// END STATION CRITERIA MODEL')[0],m);
const start={kind:'start'},a={kind:'station',stationId:'42',point:[45,5]};
const b={kind:'station',stationId:'17',point:[46,4]},meeting={kind:'pickup'},end={kind:'end'};
const strict={id:'42',strictRange:true,limits:{km:0,min:null}};
const rule=value=>({source:'added',options:{onlyRange:value,range:null}});
const key=m.guidanceStationKey;
const choose=(nodes,rules)=>m.reroutedStation(nodes,strict,null,rules);
const initial=()=>({fuel:'E85',liters:'45',cons:'6.4',reserve:'20',range:54,services:['Toilettes']});
test('les préférences retenues ne contiennent ni mesure ancienne, ni prix, ni trajet',()=>{
 const fields=initial(),c=m.confirmedStationCriteria({mode:'near',near:12},strict,fields);
 fields.services.length=0;fields.reserve=8;
 assert.deepEqual([...c.services],['Toilettes']);assert.equal(c.reserve,'20');
 assert.equal(c.fuel,'E85');assert.equal(c.liters,'45');assert.equal(c.cons,'6.4');
 assert.equal(c.onlyRange,true);assert.equal(c.near,12);
 for(const field of ['range','useful','position','price','route'])assert.ok(!(field in c));
});
test('zéro, filtre vide, cible et tolérance restent distincts',()=>{
 const c=m.confirmedStationCriteria({mode:'around',target:100,tolerance:20},strict,initial());
 assert.equal(c.maxKm,0);assert.equal(c.maxMin,null);assert.equal(c.target,100);assert.equal(c.tolerance,20);
});
test('un filtre désactivé explicitement remplace la portée initiale, même au même endroit',()=>{
 const rules=new Map([[key(a),rule(false)]]);
 assert.equal(choose([start,a,end],rules),null);
 assert.equal(choose([start,a,end],new Map()).node,a);
});
test('la contrainte est celle de la station adoptée et ne voyage pas avec son ancien identifiant',()=>{
 const rules=new Map([[key(b),rule(true)]]);
 assert.equal(choose([start,b,end],rules).node,b);
 assert.equal(choose([start,{...b,point:[45,5]},end],rules),null);
 assert.equal(choose([start,meeting,end],rules),null);
});
test('un rendez-vous ou un arrêt sans contrainte peut précéder la station concernée',()=>{
 const rules=new Map([[key(a),rule(false)],[key(b),rule(true)]]),nodes=[start,a,meeting,b,end];
 const g={model:{},state:{leg:0,status:'active'},nodes,reach:choose(nodes,rules)};
 assert.equal(g.reach.node,b);
 for(const leg of [0,1,2,3]){
  g.state.leg=leg;assert.equal(m.stationRangePending(g),leg===2);
 }
});
test('deux stations successives, chacune sur sa propre portion',()=>{
 const nodes=[start,a,b,end],rules=new Map([[key(a),rule(true)],[key(b),rule(true)]]);
 const g={nodes,model:{},state:{leg:0,status:'active'},reach:choose(nodes,rules)};
 assert.equal(m.stationRangePending(g),true);g.state.status='stop';assert.equal(m.stationRangePending(g),false);
 g.state={leg:1,status:'active'};assert.equal(m.stationRangePending(g),true);
 g.range={status:'current'};assert.equal(m.stationRangePending(g),false);
});
test('un retrait conserve les critères des stations restantes sans modifier la préparation',()=>{
 const rules=new Map([[key(a),rule(false)],[key(b),rule(true)]]);
 const filtered=m.remainingStationRules([start,meeting,structuredClone(b),end],rules);
 assert.equal(filtered.size,1);assert.equal(filtered.get(key(b)).options.onlyRange,true);
 assert.equal(rules.size,2);assert.equal(m.remainingStationRules([start,end],rules).size,0);
});
test('une nouvelle géométrie oublie la preuve d’arrêt précédente',()=>{
 const newB=structuredClone(b),previous={node:a,later:[b],rest:{stopped:true}};
 const pending=m.remainingStationReach([start,meeting,newB,end],previous);
 assert.equal(pending.node,newB);assert.equal(pending.rest,null);
 assert.equal(m.remainingStationReach([start,end],previous),null);
 assert.equal(m.remainingStationReach([start,b,end],{node:a,rest:null}),null);
 assert.equal(previous.rest.stopped,true);
});
test('une déclaration du guidage conserve la priorité même sans restriction de recherche',()=>{
 const rules=new Map([[key(a),rule(false)]]);
 assert.equal(m.reroutedStation([start,a,end],null,{status:'stale'},rules).node,a);
 assert.equal(m.reroutedStation([start,a,end],null,{status:'pending'},rules),null);
});
