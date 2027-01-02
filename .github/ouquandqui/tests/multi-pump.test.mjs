import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const s=fs.readFileSync('../../ouquandqui/app.js','utf8');
const c=vm.createContext({URL,fmt:(n,d)=>n.toFixed(d)});
for(const k of ['STATION HOURS','PRICE FRESHNESS','STATION FUELS','STOP VERIFICATION','MULTI STOP'])
 vm.runInContext(s.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],c);
vm.runInContext('function geomPoint'+s.split('function geomPoint')[1].split('function stationFrom')[0],c);
vm.runInContext('function stopProblem'+s.split('function stopProblem')[1].split('function renderStopVerification')[0].split('function updateStopPriceControls')[0],c);
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
const time='2026-09-17T10:00:00.000Z',now=Date.parse(time);
function plan(count=2){
 const nodes=[{id:'start',kind:'start',name:'A',point:[45,5]}];
 for(let i=101;i<101+count;i++){
  const r=row(i);nodes.push({id:'station:'+i,kind:'station',name:r.adresse,point:r.geom,price:r.e10_prix,
   liters:10,pause:5,updated:r.e10_maj,receivedAt:'2026-09-17T09:00:00Z'});
 }
 nodes.push({id:'end',kind:'end',name:'B',point:[45.005,5.005]});
 const n=nodes.length-1;
 return c.multiValidatePlan({version:1,id:'test',name:'Essai',calculatedAt:'2026-09-17T09:00:00Z',savedAt:null,fuel:'E10',nodes,
  inputs:{cons:6.2,initial:20,capacity:60,reserve:30,referencePrice:1.55},routing:{provider:'osrm',vehicle:{type:'car'},optimization:'fastest',avoid:[]},
  reference:{distance:800,duration:80},meeting:null,route:{distance:n*320,duration:n*32,
   legs:Array.from({length:n},()=>({distance:320,duration:32})),geometry:{type:'LineString',coordinates:nodes.map(n=>[...n.point].reverse())},resourceVersion:null}});
}
function propose(p=plan(),patches=[],required=[]){
 const rows=p.nodes.slice(1,-1).map((n,i)=>{
  const raw=patches[i]===null?null:fresh(101+i,patches[i]);
  const r=raw?c.multiOpeningRecord(replyFor(raw),n,time):{id:n.id,checkedAt:time,status:'unavailable',details:null,reason:'Inconnu'};
  return c.multiPumpRecord(p,n,r,raw,patches[i]===null&&i===1);
 });
 return c.multiOpeningProposal(p,rows,time,required);
}
const view=(p,t=now,history=false)=>c.multiPumpSummary(p,t,history);
for(const k of ['GUIDANCE','GUIDANCE RANGE','GUIDANCE FUEL'])
 vm.runInContext(s.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],c);
const value=(amount,mode='km',reserve=30,cons=6)=>c.guidanceFillInput({mode,amount,cons,reserve},60);
function journey(){
 const p=plan(),nodes=structuredClone(p.nodes);
 const ends=nodes.slice(1).map((node,i)=>({node,point:[...node.point].reverse(),roadMeters:[200,150000,40000][i]}));
 return {model:{ends},binding:{prepared:{plan:p}},nodes,state:{leg:0,status:'stop'},paused:true};
}
const summary=(g,input=null)=>c.guidanceFillPreview(g,input);
test('AUT-01 • le réglage de session prime, y compris une réserve nulle',()=>{
 const inputs={cons:7.25,reserve:11.5};
 assert.equal(c.guidanceFillDefaults(null,inputs,9).cons,7.25);
 assert.equal(c.guidanceFillDefaults(null,inputs,9).reserve,11.5);
 assert.equal(c.guidanceFillDefaults({reserve:0,cons:4},inputs,9).reserve,0);
 assert.equal(c.guidanceFillDefaults({reserve:0,cons:4},inputs,9).cons,4);
 assert.equal(c.guidanceFillDefaults(null,null,'6.8').cons,6.8);
 assert.equal(c.guidanceFillDefaults(null,null,null).reserve,30);
});
test('ARR-06 • quantité prévue et niveau après achat sans portée actuelle',()=>{
 const v=summary(journey());assert.equal(v.planned.bought,10);assert.ok(Math.abs(v.planned.departure-29.98016)<1e-8);
 assert.equal(v.forecast,null);assert.equal(v.access,150);assert.equal(v.target.kind,'station');
});
test('AUT-02 • comparaison exacte avant arrondi',()=>{
 const g=journey();
 for(const [amount,kind] of [[0,'short'],[149.99,'short'],[150,'empty'],[179.99,'reserve'],[180,'limit'],[180.01,'margin']])
  assert.equal(summary(g,value(amount)).forecast.state,kind);
 assert.equal(summary(g,value(12,'liters')).forecast.margin,20);
});
test('AUT-04 • les rencontres avant la prochaine station comptent dans la distance',()=>{
 const g=journey();
 for(const kind of ['dropoff','pickup']){
  const node={kind,name:'Rencontre',point:[45,5]};
  g.model.ends.splice(1,0,{node,point:[5,45],roadMeters:25000});g.nodes.splice(2,0,node);
 }
 const v=summary(g,value(190));assert.equal(v.access,200);assert.equal(v.forecast.state,'short');assert.equal(v.target.name,'Station 102');
});
test('AUT-03 • arrivée après le dernier arrêt',()=>{
 const g=journey();g.state.leg=1;
 const v=summary(g,value(60));assert.equal(v.target.kind,'end');assert.equal(v.access,40);assert.equal(v.forecast.state,'reserve');
});
test('T27 • carburant de départ, capacité ou achat manquant',()=>{
 for(const key of ['initial','capacity','liters']){
  const g=journey(),p=g.binding.prepared.plan;
  if(key==='liters')p.nodes[1].liters=null;else p.inputs[key]=null;
  assert.equal(summary(g).planned.departure,null);assert.equal(summary(g).forecast,null);
 }
});
test('AUT-05 • note en retrait, aucune prédiction de marge',()=>{
 const g=journey();g.state.stationVisit={leg:0,phase:'stopped'};
 const v=summary(g,value(350));assert.equal(v.planned.bought,10);assert.equal(v.access,null);assert.equal(v.forecast,null);
});
test('T11 • accès incertain ou distance manquante',()=>{
 for(const i of [0,1]){
  const g=journey();g.model.ends[i].point=[5.5,45];
  assert.equal(summary(g,value(500)).forecast,null);
 }
 for(const meters of [null,NaN,-1,0,Infinity]){
  const g=journey();g.model.ends[1].roadMeters=meters;assert.equal(summary(g,value(600)).access,null);
 }
});
test('T18 • station changée, ancienne quantité absente',()=>{
 const g=journey();g.nodes[1].id='station:901';assert.equal(summary(g).planned,null);
 const h=journey();h.nodes[1].point=[45,5];assert.equal(summary(h).planned,null);
 const r=journey();r.rangeRevision=1;assert.equal(summary(r).planned,null);assert.equal(summary(r,value(50)).forecast.state,'short');
});
test('T18 • saut de station ou incohérence entre tracé et étapes',()=>{
 const g=journey();g.model.ends.shift();g.nodes.splice(1,1);g.rangeRevision=1;
 const v=summary(g,value(120));assert.equal(v.planned,null);assert.equal(v.target.kind,'end');assert.equal(v.access,40);
 g.nodes[1]=structuredClone(g.nodes[1]);g.nodes[1].id='station:999';assert.equal(summary(g),null);
});
test('AUT-05 • aucun bilan avant la validation de la pause',()=>{
 for(const patch of [{paused:false},{changed:true},{invalid:true},{loading:true},{state:{leg:0,status:'active'}},{state:{leg:0,status:'paused'}}])
  assert.equal(summary({...journey(),...patch}),null);
 const g=journey();g.nodes[1].kind='pickup';assert.equal(summary(g),null);
});
test('AUT-01 • déclaration au-delà du réservoir et valeur vide',()=>{
 for(const amount of [61,'',null,Infinity,-1])assert.throws(()=>value(amount,'liters'));
 assert.equal(value(60,'liters').amount,60);assert.equal(value(0,'liters').amount,0);assert.equal(value(200).km,200);
});
