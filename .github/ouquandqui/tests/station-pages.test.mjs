import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const m=vm.createContext({});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const key of ['PRICE FRESHNESS MODEL','GUIDANCE FUEL MODEL'])
 vm.runInContext(source.split('// BEGIN '+key+'\n')[1].split('// END '+key)[0],m);
const page=(before,keys,total)=>m.fuelPageState(before,keys.map(id=>({id})),total);
const keys=(start,count=100)=>Array.from({length:count},(_,i)=>i+start);
const plan={points:[0,1,2],distances:[0,5,10],length:10,section:{from:20,to:40}};
const merge=(prev,replies,attempted)=>m.fuelCollectionMerge(prev,replies,attempted,plan,{radius:3},()=>true);
const receipt=(i,p)=>[i,{stations:[],unavailable:[],issues:[],limited:p.limited,page:p}];
test('STA-07 • fin sur un multiple exact, limite quand la taille totale manque',()=>{
 for(const size of [0,1,99,100]){
  const a=page(null,keys(0,size),size);assert.equal(a.state,'done');assert.equal(a.limited,false);
  assert.equal(page(null,keys(0,size)).state,size===100?'more':'done');
 }
});
test('STA-07 • les lignes reçues déterminent le décalage, même quand certaines sont inutilisables',()=>{
 const first=page(null,[null,1,null,2],6),last=page(first,[3,4],6);
 assert.equal(first.offset,4);assert.equal(last.start,4);assert.equal(last.offset,6);assert.equal(last.limited,false);
 assert.equal(first.seen.size,2);assert.equal(last.seen.size,4);
});
test('ERR-04 • ne pas considérer un total incohérent comme un décompte fiable',()=>{
 for(const invalid of [-1,1.4,null,'100',Infinity,true])assert.equal(page(null,keys(0),invalid).state,'more');
 const a=page(null,[1,2],1);assert.equal(a.state,'done');assert.equal(a.limited,true);
 assert.throws(()=>page(null,keys(0,101),101));
});
test('STA-07 • plafonnement local après cinq pages, aucune sixième requête possible',()=>{
 let p=null;
 for(let n=0;n<5;n++)p=page(p,keys(n*100),501);
 assert.equal(p.state,'cap');assert.equal(p.offset,500);assert.equal(p.limited,true);
 assert.throws(()=>page(p,[501],501));assert.match(m.fuelPageNote(p),/cinq pages/);
});
test('STA-07 • arrêt sur répétition, même en cas de réordonnancement ou de cycle',()=>{
 const first=page(null,[1,2],6),second=page(first,[3,4],6),again=page(second,[2,1],6);
 assert.equal(again.state,'repeat');assert.ok(again.limited);assert.equal(first.seen.size,2);
});
test('ERR-04 • une page vide annoncée ou sans identifiant reste incomplète',()=>{
 const first=page(null,[1],3);
 assert.equal(page(first,[],3).state,'empty');assert.equal(page(first,[null,' '],3).state,'invalid');
 assert.equal(page(null,[],50).state,'empty');assert.equal(page(null,[]).limited,false);
});
test('STA-06 • liste vivante, signaler un recouvrement ou un changement du total',()=>{
 const first=page(null,[1,2],4),overlap=page(first,[2,3],4),different=page(first,[3,4],5);
 assert.equal(overlap.limited,true);assert.equal(overlap.state,'done');
 assert.equal(different.state,'more');assert.equal(page(different,[5],5).limited,true);
});
test('STA-06 • le chargement d’une suite ne change ni les réponses initiales ni les lacunes',()=>{
 const a=page(null,[1],2),b=page(null,[2],3);
 const old=merge(null,[receipt(0,a),receipt(2,b)],[0,1,2]);
 const next=merge(old,[receipt(2,page(b,[3,4],3))],[]);
 assert.equal(next.answered.join(),'0,2');assert.equal(next.failed,1);assert.equal(next.missing.join(),'1');
 assert.equal(next.limited,1);assert.equal(old.limited,2);assert.equal(old.pages.get(2).offset,1);
 assert.equal(m.fuelPageOptions(next).length,1);assert.equal(m.fuelPageOptions(next)[0][0],0);
});
test('ERR-01 • ignorer une page déjà intégrée et un premier retour tardif',()=>{
 const first=page(null,[1],3),second=page(first,[2],3);
 const a=merge(null,[receipt(0,first)],[0]),b=merge(a,[receipt(0,second)],[]);
 const c=merge(b,[receipt(0,second),receipt(0,first)],[]);
 assert.equal(c.pages.get(0).offset,2);assert.equal(c.limited,1);assert.equal(c.answered.length,1);
});
test('STA-07 • choix ordonné par page puis point et repère relatif à la zone',()=>{
 const first=page(null,[1],4),second=page(first,[2],4),found={plan,pages:new Map([[0,second],[2,first],[1,first]])};
 assert.equal(m.fuelPageOptions(found).map(([i])=>i).join(),'1,2,0');
 assert.match(m.fuelPageLabel(found,1,first),/Point 2 · km 30 · 1 sur 4/);
});
