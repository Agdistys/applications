import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const model=vm.createContext({structuredClone,TextEncoder});
const source=fs.readFileSync('../../ouquandqui/app.js','utf8');
for(const name of ['PROFILE VALIDATION','GUIDANCE BOOK MODEL']){
 vm.runInContext(source.split('// BEGIN '+name+'\n')[1].split('// END '+name)[0],model);
}
const station={id:'184',lat:45,lon:5.003,address:'Place publique, Test',city:'Test',price:1.75,updated:'2026-09-10',accessSeconds:177,services:['Eau'],route:'privé'};
const at='2026-09-17T10:00:00.000Z';
const empty=()=>structuredClone(model.emptyProfile());
function save(book,overrides={},row=station){
 let id=30;
 return model.guidanceStationEntry(book,row,{name:'Station',folderId:'',editId:null,...overrides},at,()=>String(++id));
}
test('favori par identifiant, sans prix ni parcours et sans mutation du profil initial',()=>{
 const original=empty(),fav=model.guidanceStationFavorite(original,station);
 assert.equal(fav.added,true);assert.deepEqual(original.stations,[]);
 assert.deepEqual(Object.keys(fav.next.stations[0]).sort(),['address','city','id','lat','lon']);
 const removed=model.guidanceStationFavorite(fav.next,{...station,price:1.81});
 assert.equal(removed.added,false);assert.equal(removed.next.stations.length,0);
 assert.equal(fav.next.stations.length,1);
});
test('adresse et nouveau dossier dans le même profil, coordonnées de la station uniquement',()=>{
 const book=save(empty(),{create:true,folder:'  Essence  '});
 const entry=book.addresses[0];
 assert.equal(entry.folderId,book.folders[0].id);
 assert.equal(book.folders[0].name,'Essence');
 assert.equal(entry.stationId,'184');
 assert.deepEqual(structuredClone(entry.place),{label:station.address,lat:45,lon:5.003,source:'dgccrf',resolvedAt:at});
 assert.deepEqual(structuredClone(model.validateProfile(book)),structuredClone(book));
 assert.deepEqual(book.stations,[]);
});
test('renommer et reclasser préserve le point, la date et les autres données',()=>{
 const original=save(empty(),{create:true,folder:'Stations'});
 const editId=original.addresses[0].id;
 const changed=save(original,{editId,name:'Station A'},{...station,lat:43});
 assert.equal(changed.addresses.length,1);
 assert.equal(changed.addresses[0].place.lat,45);
 assert.equal(changed.addresses[0].folderId,undefined);
 assert.ok(original.addresses[0].folderId);
 assert.equal(changed.addresses[0].id,editId);
 assert.throws(()=>save(original),/modifiée/);
});
test('aucun écrasement par homonymie de dossier, lieu ou nom',()=>{
 const book=save(empty(),{create:true,folder:'Été'});
 assert.throws(()=>save(book,{editId:book.addresses[0].id,create:true,folder:'  ETE '}),/existe/);
 assert.throws(()=>save(book,{name:'Autre'},{...station,id:'185'}),/déjà/);
 assert.throws(()=>save(book,{name:'STATION'},{...station,id:'186',lat:44}),/déjà/);
 assert.throws(()=>save(empty(),{folderId:'inconnu'}),/introuvable/);
});
test('aucune identité GPS temporaire ou invalide dans le carnet',()=>{
 for(const patch of [{id:''},{id:'null'},{lat:NaN},{lon:182},{address:'Ma position'},{address:' '}]){
  assert.throws(()=>save(empty(),{},{...station,...patch}));
 }
});
test('respect des limites sans éviction',()=>{
 const book=empty();
 book.stations=Array.from({length:100},(_,i)=>({...station,id:String(i)}));
 assert.throws(()=>model.guidanceStationFavorite(book,station),/100 stations/);
 book.folders=Array.from({length:20},(_,i)=>({id:String(i),name:'Dossier '+i}));
 assert.throws(()=>save(book,{create:true,folder:'Autre'}),/20 dossiers/);
 book.addresses=Array.from({length:50},(_,i)=>({id:String(i),name:'Adresse '+i,value:'Rue '+i}));
 assert.throws(()=>save(book),/50 adresses/);
});
test('un même identifiant lie la station et le carnet, sans fusionner deux stations proches',()=>{
 const original=save(empty(),{create:true,folder:'Essence'});
 original.stations=[station,{...station,id:'185'}];
 const choices=model.guidanceLocalPlaces(original);
 assert.equal(choices.length,2);
 assert.equal(choices[0].folder,'Essence');
 assert.equal(choices[1].localStation.id,'185');
 const chosen=model.guidanceLocalChoice(choices[1],at);
 assert.equal(chosen.place.source,'dgccrf');
 assert.equal(chosen.place.lon,station.lon);
 assert.equal(chosen.place.resolvedAt,at);
 assert.equal(chosen.localStation,undefined);
 assert.ok(!JSON.stringify(chosen).includes('price'));
});
