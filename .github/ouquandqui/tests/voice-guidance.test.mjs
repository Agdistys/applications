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
 const first={...turn,...step};
 if(second){first.end=second.at;first.roadMeters=second.at-first.at}
 const model={steps:[first,second],ends};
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

// A display-ready position and a trustworthy travel speed are separate checks.
function motion(distance=660,speed=100/3.6,{seconds=2,from=speed,accuracy=5,travel=speed*seconds,age=0,priorStatus='active'}={}){
 const point=x=>[5+x/78627,45],step={...turn,at:1000,leg:0,road:'A7',type:'off ramp',modifier:'right'};
 const model={steps:[step],ends:[{at:2000,node:{}}]};
 const progress=step.at-distance;
 const current={point:point(progress),at:12000,speed,accuracy};
 const init={...current,speed:from,point:point(progress-travel),at:12000-seconds*1000};
 const prior={status:priorStatus,progress:progress-travel,last:init,leg:0};
 prior.pace=m.guidancePace(null,init,prior.progress,init.at);
 const pace=m.guidancePace(prior,current,progress,current.at+age);
 return {model,state:{...prior,status:'active',last:current,progress,pace,next:{distance,index:0}}};
}
function atSpeed(distance,speed,options,previous){
 const {model,state}=motion(distance,speed,options);
 return m.guidanceCue(model,state,previous);
}
test('à 100 km/h, avertir de la sortie vers 670 m, 280 m puis 110 m sans inventer la distance',()=>{
 for(const [d,band] of [[670,null],[665,'far'],[279,'far'],[277,'near'],[112,'near'],[110,'now']])
  assert.equal(atSpeed(d)?.band??null,band);
 assert.equal(atSpeed(640).text,'Dans 640 mètres, prenez la sortie à droite, A 7.');
 assert.equal(atSpeed(101).text,'Dans 100 mètres, prenez la sortie à droite.');
});
test('à 130 km/h, les trois annonces restent ordonnées. Le maximum est borné',()=>{
 for(const [d,band] of [[870,null],[865,'far'],[365,'far'],[360,'near'],[145,'near'],[140,'now']])
  assert.equal(atSpeed(d,130/3.6)?.band??null,band);
 for(const [d,band] of [[1001,null],[1000,'far'],[401,'far'],[400,'near'],[161,'near'],[160,'now']])
  assert.equal(atSpeed(d,45)?.band??null,band);
});
test('un relevé isolé, ancien, incompatible ou sans vitesse ne déplace aucun seuil',()=>{
 for(const speed of [null,NaN,Infinity,-1,0,10,14.9,46,99]){
  assert.equal(atSpeed(600,speed,{travel:40}),null);
 }
 for(const opts of [{from:null},{from:6},{age:2001},{accuracy:21},{seconds:.2},{seconds:6},
  {travel:0},{travel:150},{travel:-56},...['waiting','uncertain','paused','stop','arrived','offroute'].map(priorStatus=>({priorStatus}))]){
  assert.equal(atSpeed(600,28,opts),null);
  assert.equal(atSpeed(130,28,opts).band,'far');
  assert.equal(atSpeed(80,28,opts).band,'near');
 }
});
test('aucune répétition de palier lors du freinage ou de la perte de vitesse',()=>{
 const first=atSpeed(260);
 for(const distance of [215,180,140,105,72]){
  assert.equal(atSpeed(distance,10,{},first),null);
  assert.equal(atSpeed(distance,null,{travel:10},first),null);
 }
 const last=atSpeed(105,28,{}, {...first,at:8000});
 assert.equal(last.band,'now');
 assert.equal(atSpeed(65,10,{},last),null);
});
test('rappels sur voie rapide espacés, sans rattraper une consigne périmée',()=>{
 const first=atSpeed(620);
 assert.equal(atSpeed(266,28,{}, {...first,at:7500}),null);
 const near=atSpeed(266,28,{}, {...first,at:6900});
 assert.equal(near.text,'Dans 270 mètres, prenez la sortie à droite.');
 assert.equal(atSpeed(110,28,{}, {...near,at:9500}),null);
 assert.equal(atSpeed(44,28,{}, {...near,at:6800}),null);
 assert.equal(atSpeed(95,28,{}, {...near,at:6800}).band,'now');
});
test('pas de phrase déclenchée tard ni de virage déjà dépassé',()=>{
 const {model,state}=motion(115);
 assert.equal(m.guidanceCue(model,state,null,14001),null);
 assert.equal(m.guidanceCue(model,state,null,14000).band,'near');
 assert.equal(m.guidanceCue(model,{...state,progress:1003,next:{index:0,distance:0}},null),null);
 assert.equal(m.guidanceCue(model,{...state,progress:1000,next:{index:0,distance:0}},null).text,'Prenez la sortie à droite.');
});
test('grande vitesse • garder les étapes, les stations et les arrivées distinctes',()=>{
 const {model,state}=motion(640);
 model.steps[0].type='arrive';model.ends[0].at=1000;
 assert.equal(m.guidanceCue(model,state,null).text,'Destination dans 640 mètres.');
 model.ends.push({at:2000,node:{}});
 assert.equal(m.guidanceCue(model,state,null).text,'Étape dans 640 mètres.');
 model.ends[0].node.kind='station';
 assert.equal(m.guidanceCue(model,state,null).text,'Station-service dans 640 mètres.');
});
test('échantillonnage rapide • constituer une mesure stable, oublier la vitesse à la pause',()=>{
 let s=null;
 for(let i=0;i<=10;i++){
  const last={at:1000+200*i,point:[5+i*6/78627,45],accuracy:4,speed:30};
  const pace=m.guidancePace(s,last,6*i,last.at);
  if(i>=4)assert.equal(pace.speed,30);
  s={last,progress:6*i,pace,status:'active'};
 }
 const fix={...s.last,at:4200,point:[5+96/78627,45]};
 assert.equal(m.guidancePace({...s,status:'paused'},fix,96,4200)?.speed??null,null);
 assert.equal(m.guidancePace(s,{...fix,speed:null},96,4200),null);
});
test('trajectoire réelle du modèle • une reprise confirmée ne réutilise pas la vitesse précédente',()=>{
 const point=x=>[5+x/78627,45];
 const r=road([start,[5.01,45.005]]);
 const model=m.guidanceModel(r,'osrm',[start,[5.01,45.005]].map(([x,y])=>({point:[y,x]})));
 const go=(s,t,x,accuracy=5)=>m.guidanceTrack(model,s,{coords:{longitude:point(x)[0],latitude:45,speed:30,accuracy},timestamp:t},t);
 let s=go(null,1000,0);
 assert.equal(m.guidanceCue(model,s,null),null);
 s=go(s,3000,60);s=go(s,4000,90);
 assert.equal(m.guidanceCue(model,s,null).band,'far');
 s=go(s,5000,120,99);
 assert.equal(m.guidanceCue(model,s,null),null);
 s=go(s,6000,150);
 assert.equal(m.guidanceCue(model,s,null),null);
 s=go(s,7000,180);
 assert.equal(m.guidanceCue(model,s,null).band,'far');
});
function beforeTurn(){
 const model=m.guidanceModel(road(),'osrm',[start,end].map(([x,y])=>({point:[y,x]})));
 let s;
 return (x,t,accuracy=4)=>{
  const at=t*1000;
  s=m.guidanceTrack(model,s,{coords:{longitude:5+x/78627,latitude:45,speed:0,accuracy},timestamp:at},at);
  return {...s,phrase:m.guidanceCue(model,s,null)?.text};
 };
}
test('retour avant le virage • la distance mémorisée ne déclenche pas une consigne prématurée',()=>{
 const go=beforeTurn();
 go(300,0);go(380,8);go(382,10,89);
 const back=go(344,13);
 assert.equal(back.status,'uncertain');assert.equal(back.next,null);assert.equal(back.phrase,undefined);
 assert.equal(back.offCount,1);
 const resumed=go(381,15);
 assert.equal(resumed.status,'active');assert.equal(resumed.offCount,0);
 assert.equal(resumed.phrase,'Tournez à gauche, rue publique B.');
});
test('petit flottement toléré, retour imprécis en attente sans recalcul',()=>{
 const go=beforeTurn();go(380,0);
 assert.equal(go(373,2).status,'active');
 for(const t of [3,6,9,12]){
  const uncertain=go(362,t,28);
  assert.equal(uncertain.status,'uncertain');assert.equal(uncertain.phrase,undefined);assert.equal(uncertain.offCount,0);
 }
 assert.equal(go(380,14).status,'active');
});
test('retour court vérifié sur cinq secondes avant tout recalcul',()=>{
 for(const delta of [18,36,55,80]){
  const go=beforeTurn();go(380,0);
  assert.equal(go(380-delta,1).status,'uncertain');
  assert.equal(go(380-delta,4).status,'uncertain');
  const final=go(380-delta,6);
  assert.equal(final.status,'offroute');assert.equal(final.phrase,undefined);
 }
});

// Screen and speech use the same validated pair of adjacent turns.
function display({first={},second={},distance=100,speed=10,change={}}={}){
 const a={...turn,...first},b={...turn,at:150,modifier:'right',...second};
 a.end=b.at;a.roadMeters=b.at-a.at;
 const model={steps:[a,b],ends:[{at:500,node:{}},{at:700,node:{}}]};
 const state={status:'active',leg:0,next:{index:0,distance},last:{at:10000,speed},progress:a.at-distance,...change};
 return {model,state,then:m.guidanceTurnPair(model,state),voice:m.guidanceCue(model,state,null)?.text};
}
test('écran • la seconde direction correspond aux deux virages annoncés',()=>{
 const {then,voice}=display();
 assert.equal(then.modifier,'right');assert.equal(then.meters,50);assert.equal(then.repeat,false);
 assert.equal(voice,'Dans 100 mètres, tournez à gauche, puis à droite 50 mètres plus loin.');
 const same=display({second:{modifier:'left'}});
 assert.equal(same.then.repeat,true);assert.match(same.voice,/puis encore à gauche/);
});
test('écran • deux virages proches même sans vitesse, aucun ajout à la voix',()=>{
 for(const args of [{distance:20},{speed:null},{speed:26},{distance:0}]){
  const {then,voice}=display(args);
  assert.equal(then.meters,50);assert.doesNotMatch(voice,/puis/);
 }
});
test('écran • portée bornée et distances arrondies comme la voix',()=>{
 assert.equal(display({second:{at:115}}).then.meters,20);
 assert.equal(display({distance:120,second:{at:180}}).then.meters,80);
 for(const args of [{distance:121},{distance:-1},{distance:NaN},{second:{at:114.9}},{second:{at:180.1}},{second:{at:NaN}},
  {change:{progress:101}},{change:{leg:1}},{change:{fork:{}}},{change:{last:null}},{change:{next:null}}])
  assert.equal(display(args).then,null);
});
test('écran • ni double indication ambiguë, ni anticipation à travers un arrêt',()=>{
 for(const invalid of [{type:'arrive'},{type:'fork'},{type:'continue'},{type:'roundabout',exit:3},{type:'off ramp'},
  {type:'rotary',exit:2},{type:'exit rotary'},{modifier:'uturn'},{modifier:'straight'},{modifier:'slight left'},
  {modifier:'sharp right'},{leg:1},{at:500}]){
  assert.equal(display({first:invalid}).then,null);
  assert.equal(display({second:invalid}).then,null);
 }
 for(const status of ['waiting','uncertain','paused','stop','arrived','offroute','recalculation-error'])
  assert.equal(display({change:{status}}).then,null);
});
test('rond-point • maintenir le numéro confirmé à la sortie du même carrefour',()=>{
 for(const type of ['rotary','roundabout']){
  const {model,state}=display({first:{type,exit:3},second:{type:'exit '+type,exit:3}});
  assert.equal(m.guidanceExitNumber(model,state),3);
  assert.equal(m.guidanceExitNumber(model,{...state,next:{index:1,distance:36}}),3);
  assert.equal(m.guidanceExitNumber(model,{...state,fork:{}}),null);
  for(const status of ['arrived','uncertain','paused','offroute','stop'])
   assert.equal(m.guidanceExitNumber(model,{...state,status}),null);
 }
});
test('rond-point • pas de numéro déduit du nom ou d’une autre manœuvre',()=>{
 for(const exit of [0,100,-2,NaN,null,undefined,3.5,'3']){
  const {model,state}=display({first:{type:'roundabout',exit}});
  assert.equal(m.guidanceExitNumber(model,state),null);
 }
 for(const first of [{type:'turn',exit:2},{type:'roundabout turn',exit:2},{type:'exit rotary',exit:2}]){
  const {model,state}=display({first});assert.equal(m.guidanceExitNumber(model,state),null);
 }
 for(const second of [{exit:1},{exit:undefined},{leg:1},{type:'exit roundabout'},{type:'turn'}]){
  const {model,state}=display({first:{type:'rotary',exit:2},second:{type:'exit rotary',exit:2,...second}});
  assert.equal(m.guidanceExitNumber(model,{...state,next:{index:1,distance:12}}),null);
 }
});
test('écran • jamais de numéro ni de paire repris de la manœuvre précédente',()=>{
 const {model,state}=display({first:{type:'roundabout',exit:2},second:{type:'turn'}});
 const next={...state,next:{index:1,distance:45}};
 assert.equal(m.guidanceExitNumber(model,next),null);
 assert.equal(m.guidanceTurnPair(model,next),null);
 assert.equal(m.guidanceExitNumber(model,{...state,leg:1}),null);
 assert.equal(m.guidanceExitNumber(model,{...state,next:null}),null);
});

// Playback deadlines use a monotonic clock, independent from the GPS clock.
const queued={kind:'direction',requested:300,startLimit:2000,started:null,index:0,distance:250,leg:0};
const active={...queued,started:700};
const following={status:'active',leg:0,next:{index:0,distance:249},last:{at:8000}};
test('voix • limites séparées pour essai, carburant et consigne immédiate',()=>{
 assert.equal(m.guidanceVoiceLimit('test'),5000);
 assert.equal(m.guidanceVoiceLimit('fuel',10,10),2000);
 assert.equal(m.guidanceVoiceLimit('direction',400,30),2000);
 assert.equal(m.guidanceVoiceLimit('direction',20,10),1000);
 assert.equal(m.guidanceVoiceLimit('direction',0,30),500);
 assert.equal(m.guidanceVoiceLimit('direction',15,0),2000);
 assert.equal(m.guidanceVoiceLimit('direction',20,null),2000);
});
test('voix • le dernier instant de départ exclut le délai dépassé',()=>{
 assert.equal(m.guidanceVoicePhase(queued,2299),'waiting');
 assert.equal(m.guidanceVoicePhase(queued,2300),'late');
 assert.equal(m.guidanceVoicePhase(queued,9900),'late');
 assert.equal(m.guidanceVoicePhase(queued,100),'late');
 assert.equal(m.guidanceVoicePhase(queued,NaN),'late');
});
test('voix • la durée maximale court depuis le premier signal de lecture',()=>{
 assert.equal(m.guidanceVoicePhase(active,2400),'active');
 assert.equal(m.guidanceVoicePhase(active,12699),'active');
 assert.equal(m.guidanceVoicePhase(active,12700),'stalled');
 assert.equal(m.guidanceVoicePhase({...active,started:0},12000),'stalled');
 assert.equal(m.guidanceVoicePhase(active,620),'stalled');
});
test('voix • un départ différé demande toujours le même virage et un relevé récent',()=>{
 assert.equal(m.guidanceVoiceRelevant(queued,following,10000),true);
 assert.equal(m.guidanceVoiceRelevant(queued,following,10001),false);
 assert.equal(m.guidanceVoiceRelevant(queued,following,7999),false);
 for(const change of [{leg:1},{next:{index:1,distance:249}},{last:null},{fork:{}},{status:'paused'},{status:'uncertain'},{status:'stop'},{status:'arrived'}]){
  assert.equal(m.guidanceVoiceRelevant(queued,{...following,...change},8000),false);
 }
});
test('voix • la distance en attente ne doit pas masquer une grande avancée',()=>{
 const at=d=>({...following,next:{index:0,distance:d}});
 assert.equal(m.guidanceVoiceRelevant(queued,at(201),8000),true);
 assert.equal(m.guidanceVoiceRelevant(queued,at(199),8000),false);
 assert.equal(m.guidanceVoiceRelevant({...queued,distance:27},at(18),8000),false);
 assert.equal(m.guidanceVoiceRelevant({...queued,distance:12},at(8),8000),true);
 assert.equal(m.guidanceVoiceRelevant(queued,at(NaN),8000),false);
 assert.equal(m.guidanceVoiceRelevant({...queued,kind:'fuel'},at(199),8000),true);
 assert.equal(m.guidanceVoiceRelevant({...queued,kind:'test'},null,8000),true);
});

test('réécoute • même arrondi que la distance affichée, sans modifier la portée automatique',()=>{
 const model={steps:[turn],ends:[{at:6000,node:{}}]};
 for(const [distance,label] of [[994,'990 mètres'],[995,'1 kilomètre'],[1156,'1 kilomètre et 200 mètres'],[1999,'2 kilomètres'],[2410,'2 kilomètres et 400 mètres']]){
  const state={status:'active',leg:0,next:{index:0,distance},last:{at:800}};
  assert.equal(m.guidanceCue(model,state,null,800),null);
  const c=m.guidanceCue(model,state,null,800,true);
  assert.equal(c.band,'manual');
  assert.equal(c.text,'Dans '+label+', tournez à gauche, rue des Oliviers.');
 }
});
test('réécoute • aucun ancien virage et aucune instruction sur une branche incertaine',()=>{
 const model={steps:[turn],ends:[{at:6000,node:{}}]};
 const state={status:'active',leg:0,next:{index:0,distance:85},last:{at:800}};
 for(const changes of [{leg:1},{status:'uncertain'},{status:'paused'},{status:'stop'},{fork:{}},{progress:101},{last:null},{next:null}])
  assert.equal(m.guidanceCue(model,{...state,...changes},null,800,true),null);
 assert.equal(m.guidanceCue(model,state,null,2801,true),null);
});

test('transition • seule une sortie adjacente, cohérente et encore devant peut rester numérotée',()=>{
 for(const type of ['rotary','roundabout']){
  const first={type,exit:3},second={type:'exit '+type,exit:3};
  const {model,state}=display({first,second,change:{progress:104},distance:0});
  assert.equal(m.guidanceExitNumber(model,state),3);
  assert.equal(m.guidanceCue(model,state,null),null);
  assert.equal(m.guidanceCue(model,state,null,10000,true),null);
  for(const patch of [{type:'turn'},{type:type==='rotary'?'exit roundabout':'exit rotary'},{leg:1},
    {exit:2},{exit:undefined},{at:500},{at:104},{at:103},{at:NaN}]){
   const {model:bad}=display({first,second:{...second,...patch}});
   assert.equal(m.guidanceExitNumber(bad,state),null);
  }
  assert.equal(m.guidanceExitNumber({...model,steps:[model.steps[0]]},state),null);
 }
});
test('transition • une sortie franchie reste effacée pendant un court recul de la projection GPS',()=>{
 const {model,state}=display({first:{type:'roundabout',exit:2},second:{type:'exit roundabout',exit:2}});
 const exit={...state,next:{index:1,distance:0},progress:150};
 assert.equal(m.guidanceExitNumber(model,exit),2);
 for(const projectedAt of [151,150,147,143]){
  const passed={...exit,progress:151,projectedAt};
  assert.equal(m.guidanceExitNumber(model,passed),null);
  assert.equal(m.guidanceCue(model,passed,null),null);
  assert.equal(m.guidanceCue(model,passed,null,10000,true),null);
 }
});

function signedStep(fields={},type='turn',provider='osrm'){
 const path=road([start,end],provider);
 const step=path.legs[0].steps[1];
 Object.assign(step,fields);(step.maneuver||step.instruction).type=type;
 return m.guidanceModel(path,provider,[start,end].map(([x,y])=>({point:[y,x]}))).steps[1];
}
test('panneau • les trois champs explicites restent indépendants du texte parlé',()=>{
 const base=signedStep({},'off ramp');
 const step=signedStep({ref:'A7',exits:'12a',destinations:'Orange, Nîmes'},'off ramp');
 assert.deepEqual(structuredClone(step.sign),{number:'12a',refs:['A 7'],directions:'Orange, Nîmes'});
 assert.equal(step.text,base.text);assert.equal(cue({step}).text,cue({step:base}).text);
});
test('panneau • pas de référence dédoublée ni de collision A 7 et A 70',()=>{
 const step=signedStep({ref:'A 7; a7; D 5B',name:'A 70 (D5B)'});
 assert.deepEqual(Array.from(step.sign.refs),['A 7']);
 assert.equal(signedStep({ref:'D1090',name:'Boulevard (D 1090)'}).sign,undefined);
 assert.equal(signedStep({ref:'E15',destinations:'E 15'}).sign.directions,'');
});
test('panneau • les numéros de sortie complexes ou ambigus restent omis',()=>{
 for(const exits of [0,null,'A 43','12/13','5;6','12 - 13','?','2\n3'])
  assert.equal(signedStep({exits},'off ramp').sign,undefined);
 assert.equal(signedStep({name:'Sortie n° 12.1',exits:'12.1'},'off ramp').sign,undefined);
 assert.equal(signedStep({exits:'12.1'},'off ramp').sign.number,'12.1');
 assert.equal(signedStep({exits:'14'},'fork').sign,undefined);
});
test('panneau • aucun numéro routier sur la seule foi d’un rond-point',()=>{
 const step={maneuver:{type:'roundabout',exit:3},exits:'6'};
 assert.equal(m.guidanceSignpost(step,'osrm'),null);
 for(const type of ['exit roundabout','rotary','exit rotary','roundabout turn'])
  assert.equal(m.guidanceSignpost({...step,maneuver:{type,exit:3}},'osrm'),null);
});
test('panneau • ignorer les données facultatives invalides sans perdre le tracé',()=>{
 for(const destinations of [null,'null','undefined','?','N/A','75','Paris\u202e','<b>Est</b>',[],'a'.repeat(481)]){
  const step=signedStep({destinations,ref:'D 8'});
  assert.equal(step.sign.directions,'');assert.equal(step.sign.refs[0],'D 8');
 }
 for(const ref of ['D','D 12345','N 12, A 8','D 1;D 2;D 3;D 4',{},['A 8']])
  assert.equal(signedStep({ref}).sign,undefined);
});
test('panneau • aucune invention depuis une autre source ou un arrêt',()=>{
 const step={ref:'N 87',exits:'7',destinations:'Paris',maneuver:{type:'off ramp'}};
 for(const type of ['depart','arrive'])assert.equal(m.guidanceSignpost({...step,maneuver:{type}},'osrm'),null);
 for(const provider of ['ign','ors-selected','autre'])assert.equal(m.guidanceSignpost(step,provider),null);
 assert.equal(signedStep(step,'turn','ign').sign,undefined);
});
test('panneau • conserver accents, apostrophes et noms de destinations en entier',()=>{
 const label='L’Île-d’Abeau, Saint-Quentin-Fallavier';
 assert.equal(signedStep({destinations:'  '+label+'  '}).sign.directions,label);
 assert.equal(signedStep({name:label,destinations:label}).sign,undefined);
});
test('panneau • la réécoute et les annonces enchaînées restent identiques',()=>{
 const plain=signedStep(),signed=signedStep({ref:'D 8',destinations:'Ville 1, Ville 2, Ville 3'});
 const state={status:'active',leg:0,next:{index:0,distance:74},last:{at:2000,speed:0}};
 const read=(first,manual)=>m.guidanceCue({steps:[first,{...turn,at:first.at+55,modifier:'right'}],ends:[{at:1100,node:{}}]},state,null,2000,manual)?.text;
 for(const manual of [true,false]){
  assert.ok(read(plain,manual));assert.equal(read(plain,manual),read(signed,manual));
 }
});
