import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({structuredClone});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
vm.runInContext(source.split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const now=Date.parse('2026-09-17T10:00:00Z');
const old=now-120000;
const iso=new Date(old).toISOString();
const config=(provider,avoid=[],optimization='fastest')=>({provider,avoid,optimization,vehicle:{type:'car'}});
const read=(settings,part=null)=>m.guidanceSourceData(settings,now,old,part);
const section=config('ors-selected',['ferries','highways','tollways']);
const paid={paid:true,allowHighway:true,observedAt:iso};

test('heures exactes de préparation et de réception, sans arrondi',()=>{
 assert.equal(m.guidanceSourceTime(iso,now),old);
 assert.equal(m.guidanceSourceTime(now,now),now);
 assert.equal(m.guidanceSourceTime(old+1,now),old+1);
});
test('date inconnue, incohérente, locale ou future laissée vide',()=>{
 for(const bad of [false,null,undefined,NaN,Infinity,0,now/1000,now+1,old+.3,String(old),'2026-02-29T10:00:00.000Z','2026-02-28','2026-02-28T15:00:00',{},[]])
  assert.equal(m.guidanceSourceTime(bad,now),null);
 assert.equal(m.guidanceSourceTime(old,NaN),null);
 assert.equal(m.guidanceSourceTime(now,old),null);
});
test('OSRM ne reprend ni adresse, ni position, ni champs supplémentaires',()=>{
 const s=read({...config('osrm'),address:'Maison',location:[5,45],key:'clé'});
 assert.deepEqual({...s},{provider:'OSRM',criterion:'Plus rapide',avoid:'Aucun évitement',stamp:now,stampLabel:'Consignes reçues',prepared:old});
});
test('IGN conserve le choix effectif indépendamment des changements ultérieurs',()=>{
 const input=config('ign',['highways'],'shortest'),s=read(input);
 input.avoid.length=0;input.optimization='fastest';
 assert.equal(s.provider,'IGN · BD TOPO');assert.equal(s.criterion,'Plus court');
 assert.equal(s.avoid,'Autoroutes');assert.equal(read(input).avoid,'Aucun évitement');
});
test('profil, source ou choix non pris en charge ne produisent pas de récapitulatif',()=>{
 for(const invalid of [null,{},config('unknown'),{...config('ign'),vehicle:{type:'truck'}},config('ign',['ferries']),
  config('ign',['highways','highways']),config('ign',[],'eco'),config('osrm',['highways']),config('osrm',[],'shortest'),
  config('osrm',null),config('ors-selected',['highways']),section])assert.equal(read(invalid),null);
 assert.equal(read(config('ign'),paid),null);
});
test('portion choisie datée au plus ancien relevé et exception limitée aux critères permis',()=>{
 const s=read(section,paid);
 assert.equal(s.provider,'openrouteservice');assert.equal(s.stamp,old);assert.equal(s.stampLabel,'Donnée la plus ancienne');
 assert.equal(s.avoid,'Péages sauf sur la portion choisie · Autoroutes sauf sur la portion choisie · Ferries');
 assert.equal(read(section,{...paid,allowHighway:false}).avoid,'Péages sauf sur la portion choisie · Autoroutes · Ferries');
});
test('après la portion payante, le tracé restant respecte les exclusions complètes',()=>{
 assert.equal(read(section,{...paid,paid:false}).avoid,'Péages · Autoroutes · Ferries');
});
test('portion incomplète ou date impossible sans substitution par la réception',()=>{
 for(const bad of [{},{paid:1},{paid:true},{paid:true,allowHighway:'oui'}])assert.equal(read(section,bad),null);
 assert.equal(read(config('ors-selected',['highways']),paid),null);
 for(const observedAt of [null,undefined,now+1,''])assert.equal(read(section,{...paid,observedAt}).stamp,null);
 assert.equal(m.guidanceSourceData(config('ign'),now,null).prepared,null);
});
test('recalcul et échec signalent explicitement le tracé précédent',()=>{
 for(const g of [{recalculation:{}},{state:{status:'offroute'}},{state:{status:'recalculation-error'}}])
  assert.match(m.guidanceSourceState(g),/tracé précédent/);
});
test('un arrêt, une perte GPS ou une pause ne se confondent pas avec un trajet suivi',()=>{
 const active={state:{status:'active'}};
 assert.equal(m.guidanceSourceState(active),'Guidage en cours');
 assert.equal(m.guidanceSourceState({...active,offline:true}),'Sans réseau · tracé conservé');
 assert.equal(m.guidanceSourceState({...active,paused:true}),'Guidage en pause');
 for(const status of ['stop','uncertain','arrived','waiting','error',null])
  assert.notEqual(m.guidanceSourceState({state:{status}}),'Guidage en cours');
});
