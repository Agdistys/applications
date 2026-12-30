import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const k of ['GUIDANCE','GUIDANCE RANGE','GUIDANCE FUEL'])
 vm.runInContext(source.split('// BEGIN '+k+' MODEL\n')[1].split('// END '+k+' MODEL')[0],m);
function setup(source='added'){
 const node={kind:'station',id:'station:101',stationId:'101',name:'Pompe',point:[45,5]};
 const station={id:101,lat:45,lon:5,fuel:'E85'};
 const options={fuel:'E85',liters:'12.75',cons:'7.25',reserve:'11.5',range:null,onlyRange:true};
 const rule={source,station,options};
 const end={kind:'end',name:'Arrivée',point:[45.1,5.1]};
 const nodes=[{kind:'start'},node,end],ends=nodes.slice(1).map(node=>({node,point:node.point.slice().reverse(),roadMeters:80000}));
 const g={model:{ends},state:{leg:0,status:'stop'},paused:true,nodes,rangeRevision:1,
  stationRules:new Map([[m.guidanceStationKey(node),rule]])};
 return {node,g,rule};
}
const view=(g,input=null)=>m.guidanceFillPreview(g,input);
for(const source of ['prepared','added']){
 test('rappel à la pompe • '+source+' • le volume ne devient ni une jauge ni une prévision',()=>{
  const {g,node}=setup(source);
  if(source==='prepared')delete node.id;
  const v=view(g);
  assert.equal(v.planned,null);assert.equal(v.choice.fuel,'E85');assert.equal(v.choice.liters,12.75);
  assert.equal(v.choice.settings.cons,7.25);assert.equal(v.choice.settings.reserve,11.5);
  assert.equal(v.forecast,null);assert.equal(v.access,80);
 });
}
test('aucune rencontre, pause libre ou position en mouvement ne déclenche un rappel',()=>{
 for(const patch of [{paused:false},{changed:true},{invalid:true},{loading:true},{state:{leg:0,status:'active'}}])
  assert.equal(view({...setup().g,...patch}),null);
 for(const kind of ['pickup','dropoff','end']){
  const {node,g}=setup();node.kind=kind;assert.equal(view(g),null);
 }
});
test('clé par étape • lieu et numéro doivent être identiques',()=>{
 for(const patch of [{stationId:'102'},{id:'station:102'},{point:[45,5.00001]},{stationId:null}]){
  const {g,node}=setup();Object.assign(node,patch);assert.equal(view(g).choice,null);
 }
 const {g}=setup();g.nodes[1]={...g.nodes[1],point:[46,5]};assert.equal(view(g),null);
});
test('pas de rapprochement à partir du nom ni d’une autre fiche',()=>{
 for(const patch of [{id:102},{id:null},{lat:45.000001},{lon:4},{fuel:'Gazole'}]){
  const {g,rule}=setup();Object.assign(rule.station,patch);assert.equal(view(g).choice,null);
 }
});
test('une simple consultation de la fiche ne fixe aucun achat',()=>{
 for(const source of ['lookup','multi','unknown'])assert.equal(view(setup(source).g).choice,null);
 const {g,rule}=setup();rule.options=null;assert.equal(view(g).choice,null);
});
test('quantités absentes ou hors limites',()=>{
 for(const liters of [0,null,' ',undefined,Infinity,'abc',.01,2000.1,true,{}]){
  const {g,rule}=setup();rule.options.liters=liters;assert.equal(view(g).choice,null);
 }
});
test('carburant absent ou non reconnu',()=>{
 for(const fuel of [null,'','Autre','<b>test</b>']){
  const {g,rule}=setup();rule.station.fuel=rule.options.fuel=fuel;assert.equal(view(g).choice,null);
 }
});
test('paramètres partiels • conserver uniquement la quantité et le carburant',()=>{
 for(const patch of [{cons:''},{cons:0},{cons:101},{reserve:501},{reserve:null},{reserve:false}]){
  const {g,rule}=setup();Object.assign(rule.options,patch);const {choice}=view(g);
  assert.equal(choice.liters,12.75);assert.equal(choice.settings,null);
 }
});
test('réserve nulle • choix explicite valide',()=>{
 const {g,rule}=setup();rule.options.reserve='0';assert.equal(view(g).choice.settings.reserve,0);
});
test('l’accès hors route ne reçoit aucune prévision automatique',()=>{
 const {g}=setup();g.state.stationVisit={leg:0,phase:'stopped'};
 const v=view(g,{km:120,reserve:20});assert.equal(v.choice.liters,12.75);
 assert.equal(v.pump,true);assert.equal(v.access,null);assert.equal(v.forecast,null);
});
test('la marge tient seulement au niveau déclaré et au prochain accès',()=>{
 const {g}=setup();for(const [km,status] of [[0,'short'],[80,'empty'],[90,'reserve'],[100,'limit'],[101,'margin']])
  assert.equal(view(g,{km,reserve:20}).forecast.state,status);
});
test('une nouvelle étape conserve seulement son propre achat',()=>{
 const {g,rule}=setup();
 const b={kind:'station',stationId:'102',point:[46,6]};
 g.nodes.splice(2,0,b);g.model.ends.splice(1,0,{node:b,point:[6,46],roadMeters:25000});
 assert.equal(view(g).target.kind,'station');assert.equal(view(g).access,25);
 g.state.leg=1;assert.equal(view(g).choice,null);
 g.stationRules.set(m.guidanceStationKey(b),{...rule,station:{...rule.station,id:102,lat:46,lon:6},options:{...rule.options,liters:5}});
 assert.equal(view(g).choice.liters,5);assert.equal(view(g).planned,null);
});
test('la déclaration de la personne reste prioritaire sur les réglages de la station',()=>{
 const {g}=setup(),s=view(g).choice.settings;
 const d=m.guidanceFillDefaults({cons:6.5,reserve:0},s,'8');
 assert.equal(d.cons,6.5);assert.equal(d.reserve,0);
 assert.equal(m.guidanceFillDefaults(null,s,'8').cons,7.25);
});
