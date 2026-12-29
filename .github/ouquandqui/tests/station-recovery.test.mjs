import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE FUEL MODEL\n')[1].split('// END GUIDANCE FUEL MODEL')[0],m);
const make=(keys='ABCD',cursor=0)=>({queue:[...keys].map(id=>({id})),cursor,deferred:new Set(),blocked:null});
const order=f=>f.queue.map(s=>s.id).join('');
const plan=f=>m.guidanceAccessPlan(f);
const resume=(f,action=null,n=20)=>m.guidanceAccessContinue(f,action,n);
const done=f=>m.guidanceAccessComplete(f);

test('STA-06 • aucun accès en attente, aucune action de reprise',()=>{
 const f=make('');assert.equal(plan(f).paused,false);
 for(const action of ['pass','retry',null])assert.equal(resume(f,action),0);
});
test('STA-06 • premier groupe et reliquat bornés',()=>{
 const f=make();assert.equal(resume(f,null,3),3);done(f);done(f);done(f);
 assert.equal(plan(f).fresh,1);assert.equal(resume(f,null,20),1);
});
test('ERR-04 • accès invalide, la reprise ne touche pas aux stations précédentes',()=>{
 const f=make('ABC',1);f.blocked='invalid';const prior=f.queue[0];
 assert.equal(resume(f),0);assert.equal(resume(f,'pass'),1);
 assert.equal(order(f),'ACB');assert.equal(f.queue[0],prior);
 assert.equal(f.cursor,1);assert.equal(plan(f).deferred,1);assert.equal(plan(f).fresh,1);
});
test('T20 • pas de nouvelle tentative implicite en bout de liste',()=>{
 const f=make('AB');f.blocked='network';resume(f,'pass');done(f);
 assert.equal(plan(f).station.id,'A');assert.equal(plan(f).paused,true);
 assert.equal(resume(f),0);assert.equal(resume(f,'pass'),0);
 assert.equal(resume(f,'retry'),1);done(f);assert.equal(f.deferred.size,0);
 assert.equal(plan(f).remaining,0);assert.equal(plan(f).paused,false);
});
test('ERR-05 • un nouvel échec reste au même rang sans multiplier les demandes',()=>{
 const f=make('ABC',1);
 for(let i=0;i<4;i++){f.blocked='limit';assert.equal(resume(f,'retry'),1);assert.equal(order(f),'ABC');assert.equal(f.cursor,1)}
 done(f);assert.equal(f.cursor,2);assert.equal(plan(f).remaining,1);
});
test('ERR-01 • ignorer les actions sans interruption ou déjà traitées',()=>{
 const f=make('AB');for(const action of ['let','pass','retry'])assert.equal(resume(f,action),0);
 f.blocked='timeout';assert.equal(resume(f,'pass'),1);assert.equal(resume(f,'pass'),0);
 assert.equal(order(f),'BA');
});
test('STA-06 • plusieurs mises de côté, rotation explicite, aucun doublon',()=>{
 const f=make();
 for(let i=0;i<7;i++){
  f.blocked='invalid';assert.equal(resume(f,'pass'),1);
  assert.equal(new Set(order(f)).size,4);assert.equal(plan(f).remaining,4);
  assert.equal(plan(f).deferred,Math.min(i+1,4));assert.equal(plan(f).fresh+plan(f).deferred,4);
 }
 while(plan(f).remaining){assert.equal(resume(f,'retry'),1);done(f)}
 assert.equal(f.cursor,4);assert.equal(plan(f).deferred,0);
});
test('ERR-04 • la dernière station en échec ne peut pas être sautée en boucle',()=>{
 const f=make('A');f.blocked='timeout';assert.equal(resume(f,'pass'),0);
 assert.equal(f.blocked,'timeout');assert.equal(plan(f).canPass,false);
 assert.equal(f.deferred.size,0);assert.equal(resume(f,'retry'),1);
});
test('ERR-05 • distinguer quota, réseau, délai, annulation et incohérence',()=>{
 const kind=(message,props={},cancel=false)=>m.guidanceAccessFailure(Object.assign(Error(message),props),cancel);
 assert.equal(kind('non vérifiable'),'invalid');assert.equal(kind('indisponible',{status:503}),'network');
 assert.equal(kind('attente',{status:503,serviceWait:true}),'limit');assert.equal(kind('HTTP',{status:429}),'limit');
 assert.equal(kind('requête réseau refusée'),'network');assert.equal(kind('délai dépassé'),'timeout');
 assert.equal(kind('délai dépassé',{},true),'cancelled');
});
test('STA-06 • ne jamais inclure les accès reportés dans le groupe suivant',()=>{
 const f=make('ABCDEF',1);f.blocked='invalid';resume(f,'pass');done(f);
 assert.equal(resume(f),3);assert.equal(plan(f).remaining,4);
 for(let i=0;i<3;i++)done(f);
 assert.equal(plan(f).station.id,'B');assert.equal(resume(f),0);
});
