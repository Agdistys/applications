import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
const ctx={};vm.createContext(ctx);
vm.runInContext(source.split('// BEGIN ROAD TRIAL MODEL')[1].split('// END ROAD TRIAL MODEL')[0],ctx);
const selection={type:'animal',point:'bridge',direction:'forward'};
const create=(rows=[],patch={},time=1000,id=1)=>ctx.trialCreate(rows,{...selection,...patch},time,id);
test('catégories fermées, point et sens obligatoires, aucune donnée personnelle',()=>{
 for(const bad of [{type:'constructor'},{type:'radar'},{point:''},{point:'gps'},{direction:'other'}])assert.ok(create([],bad).error);
 const r=create([],{latitude:45,name:'Nom',address:'Adresse',uid:'compte'});
 assert.deepEqual(Object.keys(r.rows[0]),['id','type','point','direction','created','expires']);
 assert.ok(create([],{},NaN).error);
});
test('date, expiration exacte et retrait sur horloge incohérente',()=>{
 for(const [type,minutes] of Object.entries({animal:1,works:10,obstacle:2,vehicle:5,surface:5,collision:5})){
  const {rows}=create([],{type});
  assert.equal(rows[0].expires,1000+minutes*60000);
  assert.equal(ctx.trialActive(rows,rows[0].expires-1).length,1);
  assert.equal(ctx.trialActive(rows,rows[0].expires).length,0);
  assert.equal(ctx.trialActive(rows,999).length,0);
 }
});
test('un doublon ne prolonge pas un essai, le sens opposé reste distinct',()=>{
 const {rows}=create();
 assert.ok(create(rows,{},2500,2).error);
 assert.ok(create(rows,{direction:'both'},3000,3).error);
 assert.equal(rows[0].expires,61000);
 assert.equal(create(rows,{direction:'reverse'},4000,4).rows.length,2);
 assert.equal(create(rows,{point:'entry'},4000,5).rows.length,2);
 assert.equal(create(rows,{},61000,6).rows.length,1);
 const shared=create([],{direction:'both'}).rows;
 for(const direction of ['forward','reverse'])assert.ok(create(shared,{direction}).error);
});
test('filtre de démonstration et limite des six essais',()=>{
 let rows=[];
 for(const type of ['animal','works','obstacle','vehicle','surface','collision'])rows=create(rows,{type},1000,rows.length).rows;
 assert.ok(create(rows,{point:'exit'}).error);
 assert.equal(create(rows,{point:'exit'},62000).rows.length,6);
 for(const d of ['forward','reverse']){
  assert.ok(ctx.trialVisible({direction:'both'},d));
  assert.ok(ctx.trialVisible({direction:d},d));
  assert.ok(ctx.trialVisible({direction:d},'all'));
 }
 assert.equal(ctx.trialVisible({direction:'forward'},'reverse'),false);
});
