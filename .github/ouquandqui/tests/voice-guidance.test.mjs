import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {start,end,road} from './helpers/navigation.mjs';

const m={structuredClone};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const turn={leg:0,at:100,type:'turn',modifier:'left',road:'Rue des Oliviers'};
function cue({step={},second=null,distance=100,at=10000,speed=10,previous=null,ends=[{at:500,node:{}}],state={}}={}){
 const model={steps:[{...turn,...step},second],ends};
 return m.guidanceCue(model,{status:'active',leg:0,next:{index:0,distance},last:{at,speed},...state},previous);
}
test('les noms courts viennent de la voie réellement fournie par IGN ou OSRM',()=>{
 for(const provider of ['ign','osrm']){
  const model=m.guidanceModel(road([start,end],provider),provider,[start,end].map(([x,y])=>({point:[y,x]})));
  const state=m.guidanceTrack(model,null,{coords:{longitude:5,latitude:45,accuracy:4,speed:10},timestamp:1000},1000);
  assert.equal(m.guidanceCue(model,state,null).text,'Dans 390 mètres, tournez à gauche, rue publique B.');
 }
});
test('libellé absent, trop long, composé ou ponctué • la voix ne tronque pas un nom',()=>{
 for(const road of [null,'','  ','Route de la très longue promenade des petits oiseaux','Z'.repeat(43)]){
  assert.equal(cue({step:{road}}).text,'Dans 100 mètres, tournez à gauche.');
 }
 assert.equal(cue({step:{road:'Rue du\nPort · D 7.'}}).text,'Dans 100 mètres, tournez à gauche, rue du Port, D 7.');
});
test('un rappel par seuil avec position fraîche et priorité au virage imminent',()=>{
 const far=cue({distance:140});
 assert.equal(cue({distance:121,previous:far}),null);
 assert.equal(cue({distance:98,at:14999,previous:far}),null);
 assert.equal(cue({distance:119,at:40000,previous:far}),null);
 const near=cue({distance:80,at:15000,previous:far});
 assert.equal(near.text,'Dans 80 mètres, tournez à gauche.');
 assert.equal(cue({distance:45,at:21000,previous:near}),null);
 const now=cue({distance:10,at:16000,previous:near});
 assert.equal(now.text,'Tournez à gauche.');
 assert.equal(cue({distance:0,at:17000,previous:now}),null);
});
test('liaison limitée à deux virages explicites de la même étape, avec du temps pour les entendre',()=>{
 const second={...turn,at:150,modifier:'right'};
 assert.equal(cue({second}).text,'Dans 100 mètres, tournez à gauche, puis à droite 50 mètres plus loin.');
 assert.match(cue({second:{...second,modifier:'left'}}).text,/puis encore à gauche/);
 for(const opts of [{speed:null},{speed:22},{distance:35},{distance:170},{step:{type:'fork'}},
  ...[{type:'arrive'},{leg:1},{at:106},{at:197},{modifier:'uturn'},{type:'rotary'},{type:'off ramp'}].map(diff=>({second:{...second,...diff}}))]){
  assert.doesNotMatch(cue({second,...opts}).text,/puis/);
 }
});
test('pas de manœuvre masquée à la station ni de raccourci vers la destination finale',()=>{
 const ends=[{at:150,node:{kind:'station'}},{at:600,node:{}}];
 assert.doesNotMatch(cue({ends,second:{...turn,at:150}}).text,/puis/);
 assert.equal(cue({ends,step:{at:150}}),null);
 assert.equal(cue({ends,step:{type:'arrive'},distance:0}).text,'Station à proximité.');
 assert.equal(cue({ends:[{at:150,node:{}},ends[1]],step:{type:'arrive'},distance:50}).text,'Étape dans 50 mètres.');
 assert.equal(cue({step:{type:'arrive'},distance:5}).text,'Destination à proximité.');
});
test('rond-point, bretelle, demi-tour et bifurcation gardent leur instruction propre',()=>{
 for(const [step,action] of [[{type:'roundabout',exit:3},'au rond-point, prenez la sortie numéro 3'],[{type:'on ramp'},'prenez la bretelle à gauche'],[{modifier:'uturn'},'faites demi-tour'],[{type:'fork'},'à la bifurcation, restez à gauche']]){
  assert.equal(cue({step:{...step,road:''}}).text,'Dans 100 mètres, '+action+'.');
 }
});
test('pas de voix sur un état douteux, un autre tronçon ou une manœuvre lointaine',()=>{
 for(const state of [{fork:{}},{leg:1},{last:null},{next:null},...['waiting','uncertain','paused','stop','arrived','offroute','recalculation-error'].map(status=>({status}))])assert.equal(cue({state}),null);
 for(const distance of [501,-1,NaN])assert.equal(cue({distance}),null);
});

test('abréviations observées sur les tracés archivés • seule la forme orale change',()=>{
 for(const [road,spoken] of [['AV DE VERDUN','avenue DE VERDUN'],['Bd. du Port','boulevard du Port'],['D1090','D 1090'],['A41','A 41'],['AVIGNON','AVIGNON'],['BD','BD']]){
  assert.equal(m.guidanceSpokenRoad(road),spoken);
 }
});
