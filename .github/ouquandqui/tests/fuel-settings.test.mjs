import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const [a,b] of [['function multiReview(','\n}'],['function guidanceStationKey(','\n}'],
 ['// BEGIN GUIDANCE FILL MODEL','// END GUIDANCE FILL MODEL'],
 ['// BEGIN GUIDANCE FUEL MODEL','// END GUIDANCE FUEL MODEL']]){
 const start=source.indexOf(a),end=source.indexOf(b,start);
 assert.ok(start>=0&&end>start);
 vm.runInContext(source.slice(start,end+(b==='\n}'?2:0)),m);
}
const base=Object.freeze({fuel:'E10',cons:6.2,reserve:30,liters:40,services:[],mode:'soon',onlyRange:false});
const session={status:'stale',remaining:11.59,cons:7.25,reserve:11.5};
const one={kind:'station',id:'station:101',point:[45,5],liters:12.75,pause:3};
const two={...one,id:'station:102',point:[45.1,5],liters:9};
const plan={fuel:'E85',inputs:{cons:8.15,reserve:12.75,initial:20,capacity:65},
 nodes:[{kind:'start'},one,two,{kind:'end'}],route:{legs:Array(3).fill({distance:500,duration:90})},
 stationChecks:{required:['Eau']}};
const edit=(opts={})=>m.guidanceFuelDefaults(base,plan,opts.session,opts.node??null,opts.revision||0,opts.rule);
test('parcours adopté · un ajout garde les réglages et distingue l’achat du niveau initial',()=>{
 const o=edit();assert.equal(o.fuel,'E85');assert.equal(o.cons,8.15);assert.equal(o.liters,40);
 assert.equal(o.reserve,12.75);assert.equal(o.range,null);assert.deepEqual([...o.services],['Eau']);
 assert.equal('initial' in o,false);
});
test('les quantités des stations successives restent attachées à leur arrêt',()=>{
 assert.equal(edit({node:one}).liters,12.75);assert.equal(edit({node:two}).liters,9);
 assert.equal(edit({node:two,rule:{options:{services:['WC']}}}).services[0],'WC');
});
test('une autre position, un nouvel identifiant ou un recalcul interdisent la reprise d’une quantité',()=>{
 for(const node of [{...one,point:[45,5.1]},{...one,id:'station:42'}])assert.equal(edit({node}).liters,'');
 assert.equal(edit({node:one,revision:1}).liters,'');
});
test('achat inconnu, nul ou inférieur au minimum · demander une quantité pour comparer',()=>{
 for(const liters of [null,0,.05]){
  const p={...plan,nodes:plan.nodes.map(n=>n===one?{...n,liters}:n)};
  assert.equal(m.guidanceFuelDefaults(base,p,null,one,0,null).liters,'');
 }
});
test('une déclaration prévaut sur les paramètres du parcours, sans écraser sa quantité',()=>{
 const o=edit({node:one,session});assert.equal(o.cons,7.25);assert.equal(o.reserve,11.5);
 assert.equal(o.range,null);assert.equal(o.liters,12.75);assert.equal(plan.inputs.cons,8.15);
});
test('une déclaration à confirmer ne remplace pas les paramètres du parcours',()=>{
 assert.equal(edit({session:{...session,status:'pending'}}).cons,8.15);
});
test('les critères explicites ont priorité, y compris les zéros et les filtres stricts',()=>{
 const options={fuel:'SP98',reserve:0,cons:5.175,liters:21.25,maxKm:0,services:['Eau'],range:300,onlyRange:true};
 const o=edit({session,node:one,revision:2,rule:{options,strict:true}});
 assert.equal(o.fuel,'SP98');assert.equal(o.opening,'compatible');assert.equal(o.reserve,0);
 assert.equal(o.range,null);assert.equal(o.onlyRange,true);assert.equal(o.maxKm,0);
 assert.equal(o.liters,21.25);assert.equal(o.cons,5.175);assert.equal(options.range,300);
});
test('aucune station dans le parcours simple · garder le réglage de la préparation',()=>{
 const o=m.guidanceFuelDefaults(base,null,null,null,0,null);
 assert.equal(o.cons,6.2);assert.equal(o.liters,40);assert.equal(o.range,null);
});
test('reprise volontaire · valeur inférieure au dixième, consommation et réserve exactes',()=>{
 const d=m.guidanceFuelTransfer(session);
 assert.equal(d.range,11.5);assert.equal(d.reserve,11.5);assert.equal(d.cons,7.25);
 assert.equal(session.remaining,11.59);
});
test('distinguer zéro, absence et distance trop petite pour être reprise',()=>{
 for(const remaining of [NaN,Infinity,-1,null,undefined,.099,5001])assert.equal(m.guidanceFuelTransfer({...session,remaining}),null);
 assert.equal(m.guidanceFuelTransfer({...session,remaining:0}).range,0);
});
test('portée à redéclarer après modification du tracé ou note en attente',()=>{
 for(const data of [{routeChanged:true},{status:'pending'},{status:null},{reserve:undefined},{cons:0},{cons:101},{reserve:-1}])
  assert.equal(m.guidanceFuelTransfer({...session,...data}),null);
});
test('présentation des paramètres décimaux sans arrondi trompeur',()=>{
 for(const [input,text] of [[7.25,'7,25'],[11.5,'11,5'],[11.5035,'11,5035'],[0,'0']])
  assert.equal(m.guidanceFuelDecimal(input),text);
 assert.equal(m.guidanceFuelDecimal(30,1),'30,0');
});
test('0 km de réserve et des décimales restent valides dans la comparaison',()=>{
 const opts=m.guidanceFuelOptions({...base,range:11.6,reserve:11.5,cons:7.25,liters:5.75});
 assert.equal(opts.cons,7.25);assert.equal(opts.liters,5.75);
 assert.equal(m.guidanceFuelMargin(.1,opts).state,'limit');
 assert.equal(m.guidanceFuelMargin(.10001,opts).inside,false);
 assert.equal(m.guidanceFuelMargin(11.6,{...opts,reserve:0}).state,'empty');
});
test('les bornes de saisie restent contrôlées indépendamment du navigateur',()=>{
 for(const patch of [{cons:''},{cons:100.01},{reserve:500.01},{liters:0},{liters:2000.1}])
  assert.throws(()=>m.guidanceFuelOptions({...base,...patch}));
});
