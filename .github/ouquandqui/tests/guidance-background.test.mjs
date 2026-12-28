import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m={};
vm.createContext(m);
vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN GUIDANCE MODEL\n')[1].split('// END GUIDANCE MODEL')[0],m);
const view={left:10,top:15.5,right:12,bottom:17,zoom:15};
const tile=(state,x=10,y=16,z=15,started=0)=>({coords:{x,y,z},state,started});
const status=(records,time=1)=>m.guidanceTileStatus(records,view,time);
test('une image en cours de chargement ne prouve ni disponibilité ni panne',()=>{
 assert.equal(status([]).status,'pending');
 assert.equal(status([tile('pending'),tile('failed',11)]).status,'pending');
 assert.equal(status([tile('loaded'),tile('pending',11)]).status,'pending');
});
test('seules les images de la zone et du zoom affichés participent au bilan',()=>{
 const stale=[tile('loaded',10,16,14),tile('loaded',12),tile('loaded',9),tile('loaded',10,17),tile('loaded',10,14)];
 assert.equal(status(stale).status,'pending');
 assert.equal(status([...stale,tile('failed')]).status,'missing');
 assert.equal(status([tile('loaded'),tile('failed',10,15)]).status,'partial');
 assert.equal(status([tile('loaded'),tile('failed',12)]).status,'ready');
});
test('huit secondes par image, même si les réponses arrivent dans le désordre',()=>{
 const late=tile('pending',10,16,15,3000),slow=tile('pending',11);
 assert.equal(status([late,slow],7999).deadline,8000);
 assert.equal(status([late,slow],8000).deadline,11000);
 assert.equal(status([late,slow],11000).status,'missing');
 late.state='loaded';
 assert.equal(status([late,slow],11001).status,'partial');
 slow.state='loaded';
 assert.equal(status([late,slow],11002).status,'ready');
});
