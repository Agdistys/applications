import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE RANGE MODEL\n')[1].split('// END GUIDANCE RANGE MODEL')[0],m);
const car={name:'Citadine',type:'car',fuel:'E10',liters:40,capacity:42.25};
const ctx=(plan=null,vehicle=car,type='car',fuel='E10',last=null)=>m.guidanceTankContext(plan,vehicle,type,fuel,last);
const input=(amount,capacity,c=ctx(),mode='liters')=>m.guidanceTankEntry({amount,cons:'6.25',reserve:'0',mode},c,capacity);
test('VEH-02 • le réservoir du profil est seulement une proposition',()=>{
 const c=ctx();assert.equal(c.preset.capacity,42.25);assert.equal(c.last,null);assert.equal(c.fixed,null);
 assert.equal(input('19','',c).tank,undefined);assert.throws(()=>input('','42.25',c),/Renseigner/);
});
test('VEH-02 • aucune proposition pour un véhicule détaché, un autre type ou une autre énergie',()=>{
 for(const c of [ctx(null,null),ctx(null,car,'truck'),ctx(null,car,'car','Gazole'),ctx(null,{...car,type:'van'})])
  assert.equal(c.preset,null);
});
test('VEH-02 • les litres à acheter ne remplacent jamais une capacité absente ou invalide',()=>{
 for(const capacity of [null,undefined,NaN,Infinity,'42',0,2001,-3])
  assert.equal(ctx(null,{...car,capacity}).preset,null);
});
test('AUT-01 • le réglage ponctuel reste explicite, profil inchangé',()=>{
 const a=input('50','55');assert.equal(a.amount,50);assert.equal(a.tank.capacity,55);assert.equal(a.km,800);
 assert.equal(car.capacity,42.25);assert.equal(car.liters,40);
});
test('AUT-02 • limite exacte avec décimales',()=>{
 assert.equal(input('42.25','42.25').km,676);
 assert.throws(()=>input('42.2501','42.25'),/42,25 L/);
 assert.throws(()=>input('42.25002','42.25001'),/42,25001 L/);
});
test('AUT-01 • vide et zéro restent distincts',()=>{
 assert.throws(()=>input('',''),/Renseigner/);
 assert.equal(input('0','1').km,0);assert.equal(input('0','').tank,undefined);
 assert.throws(()=>input('0','0'),/Capacité/);
});
test('AUT-01 • capacité ponctuelle strictement bornée',()=>{
 for(const capacity of [' ',true,'nan',Infinity,-1,0.99,'2000.0001',NaN])assert.throws(()=>input(1,capacity),/Capacité/);
 for(const capacity of [1,2000])assert.equal(input('1',capacity).tank.capacity,capacity);
});
test('ARR-06 • le parcours garde sa capacité même si le champ ponctuel change',()=>{
 const c=ctx({inputs:{capacity:60}});
 assert.equal(c.preset,null);assert.equal(input('60','5',c).km,960);
 assert.throws(()=>input('61','75',c),/60 L/);
});
test('ARR-06 • parcours sans capacité, aucune assimilation au profil',()=>{
 const c=ctx({inputs:{capacity:null}});assert.equal(c.preset,null);
 assert.equal(input('45','',c).km,720);assert.throws(()=>input('45','41',c),/41 L/);
});
test('AUT-03 • les kilomètres ignorent la saisie masquée, sans conversion',()=>{
 for(const draft of [0,null,'42.25','err']){const a=input(450,draft,ctx(),'km');assert.equal(a.km,450);assert.equal(a.tank,undefined)}
});
test('AUT-05 • un choix validé dans la session reste indépendant des brouillons en kilomètres',()=>{
 const tank=input(10,45).tank;
 const c=ctx(null,car,'car','E10',tank);
 assert.equal(input(150,'73',c,'km').tank.capacity,45);
 assert.equal(input(10,'',c).tank,undefined);assert.equal(ctx(null,car,'car','E85',tank).last,null);
});
test('AUT-05 • la déclaration validée conserve la capacité après interruption GPS',()=>{
 const a=input(10,'39.5');
 const r=m.guidanceRangeDeclare(a,{status:'active',last:{at:90},progress:0,leg:0},1,100);
 assert.equal(r.tank.capacity,39.5);assert.equal(m.guidanceRangeStale(r,'Pause').tank.capacity,39.5);
});
test('ARR-04 • station en retrait, note en attente sans portée calculée',()=>{
 const a=input('11','37.1');
 const r=m.guidancePumpNote(a,{status:'stop',leg:0,stationVisit:{phase:'stopped',leg:0}},0,200);
 assert.equal(r.tank.capacity,37.1);assert.equal(r.status,'pending');assert.equal(r.km,undefined);
});
test('AUT-02 • capacité et consommation sont des contraintes séparées',()=>{
 assert.throws(()=>input(410,'500'),/5 000 km/);assert.throws(()=>input('3','2'),/capacité/);
});
