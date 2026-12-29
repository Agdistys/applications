import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.slice(source.indexOf('function meetingLegs('),source.indexOf('function meetingDetour(')),m);
for(const part of ['STATION QUOTE','GUIDANCE ACCESS']){
 vm.runInContext(source.split('// BEGIN '+part+' MODEL')[1].split('// END '+part+' MODEL')[0],m);
}
const nodes=[{kind:'start'},{kind:'station',stationId:'42'},{kind:'end'}];
const make=(access=500,arrival=40,distance=2050,duration=210)=>({
 distance,duration,legs:[{distance:access,duration:arrival},{distance:distance-access,duration:duration-arrival}]
});
const operation=()=>({station:{id:42},quote:{km:.5,arrival:40,different:false},
 trip:{base:{distance:2000,duration:200}},window:{valid:true,min:0,max:1,mode:'near'}});
const terms=(limits={},range=null,strict=false)=>m.stationAccessTerms(operation(),limits,range,strict);
const check=(term,route=make(),via=nodes)=>m.stationAccessCheck(term,via,route);
const reasons=(...args)=>Array.from(check(...args).reasons);

test('la référence, les limites et la zone sont indépendantes de la recherche suivante',()=>{
 const op=operation(),limits={min:1,km:1},range={valid:true,useful:1};
 const row=m.stationAccessTerms(op,limits,range,true);
 op.window.max=.1;op.trip.base.distance=500;op.quote.arrival=45;limits.km=0;range.useful=.1;
 assert.equal(check(row),null);assert.equal(row.reference.distance,2000);assert.equal(row.useful,1);
 assert.equal(check(null),null);
});
test('arrêt manquant, différent ou en double et données non vérifiables',()=>{
 const t=terms();
 for(const via of [nodes.slice(0,1),[nodes[0],{kind:'station',stationId:'43'},nodes[2]],[...nodes,nodes[1]]])
  assert.deepEqual(reasons(t,make(),via),['access']);
 for(const route of [null,{},make(-1),make(500,NaN),{...make(),duration:213},make(5000)])
  assert.equal(check(t,route).kind,'blocked');
});
test('le cumul intègre tout le trajet jusqu’à la station',()=>{
 const route=make(),via=[nodes[0],{kind:'pickup'},nodes[1],{kind:'dropoff'},nodes[2]];
 route.legs=[{distance:150,duration:10},{distance:350,duration:30},{distance:500,duration:30},{distance:1050,duration:140}];
 assert.equal(check(terms(),route,via),null);
 route.legs[0].duration+=5;route.legs[3].duration-=5;
 assert.equal(check(terms(),route,via).arrival,45);
});
test('déplacement interne à durée et distance globales identiques',()=>{
 assert.equal(check(terms(),make(502,42)),null);
 for(const route of [make(503),make(500,43),make(497,39),make(501,37)])
  assert.equal(check(terms(),route).kind,'review');
 assert.equal(check({...terms(),km:null,seconds:null}).kind,'review');
});
test('la zone reste stricte au mètre près dans les deux sens',()=>{
 const t=terms();t.zone.min=t.zone.max=.5;
 assert.equal(check(t),null);
 for(const d of [499,501])assert.deepEqual(reasons(t,make(d)),['window']);
});
test('limites km et minutes sans marge, même pour une petite variation',()=>{
 const t=terms({km:.05,min:1/6});
 assert.equal(check(t),null);
 assert.deepEqual(reasons(t,make(500,40,2051,211)),['km','min']);
 assert.deepEqual(reasons(terms({km:0,min:0})),['km','min']);
});
test('portée stricte ou indicative et valeur absente',()=>{
 const range={valid:true,useful:.5};
 assert.equal(check(terms({},range,true)),null);
 assert.deepEqual(reasons(terms({},range,true),make(501)),['range']);
 assert.deepEqual(reasons(terms({},null,true)),['range']);
 const review=check(terms({},range),make(501));
 assert.equal(review.kind,'review');assert.equal(review.beyond,true);
});
test('changement du trajet de référence incompatible avec un plafond',()=>{
 const shorter=make(500,40,1999,210);
 assert.deepEqual(reasons(terms({min:10}),shorter),['incomparable']);
 assert.equal(check(terms(),shorter).changedRoute,true);
 assert.equal(check({...terms(),different:true},shorter),null);
});
test('validité inférieure à une minute et horloge cohérente',()=>{
 for(const t of [NaN,Infinity,null,999,61000,61001])assert.equal(m.accessReviewFresh(1000,t),false);
 assert.equal(m.accessReviewFresh(1000,1000),true);
 assert.equal(m.accessReviewFresh(1000,60999),true);
 assert.equal(m.accessReviewFresh(null,1000),false);
});
