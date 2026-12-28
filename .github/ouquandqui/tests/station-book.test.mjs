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

vm.runInContext(source.split('// BEGIN ROUTE ADDRESS MODEL\n')[1].split('// END ROUTE ADDRESS MODEL')[0],model);
test('carnet en guidage • accents, nom de dossier et double appartenance à la liste des favoris',()=>{
 const book=save(model.guidanceStationFavorite(empty(),station).next, {create:true,folder:'Été',name:'Détour'});
 const list=(filter,q)=>Array.from(model.routeBookRows(book,filter,q),row=>row.item.name);
 for(const q of ['','ete','detour','favori','station','place publique'])assert.deepEqual(list('all',q),['Détour']);
 assert.deepEqual(list('folder:'+book.folders[0].id,'station'),['Détour']);
 assert.deepEqual(list('stars',''),['Détour']);assert.deepEqual(list('none',''),[]);
});
test('carnet en guidage • identités distinctes au même nom, lieux non résolus et GPS temporaire',()=>{
 const book=empty();
 book.addresses=[{name:'Quartier',value:'Place publique',id:'one'},{name:'Départ',value:'Ma position',id:'two'}];
 book.stations=[station,{...station,id:'185'}];
 const rows=model.routeBookRows(book,'none','');
 assert.equal(rows.length,4);assert.equal(rows[0].title,'À localiser');assert.equal(rows[1].blocked,true);
 assert.equal(rows[2].title,'Point mémorisé');assert.equal(model.routeBookRows(book,'stars','').length,2);
});
test('carnet en guidage • lecture locale sans modification et filtrage sans résultat',()=>{
 const book=model.guidanceStationFavorite(empty(),station).next,original=JSON.stringify(book);
 assert.equal(model.routeBookRows(book,'all','inconnu').length,0);
 assert.equal(model.routeBookRows(book,'folder:missing','').length,0);
 assert.equal(model.routeBookRows(book,'stars','test').length,1);assert.equal(JSON.stringify(book),original);
});

test('destination • les récents omettent les doublons, les libellés GPS et les entrées vides',()=>{
 const b=empty(),place={lat:45,lon:5,label:'Lieu connu',source:'ign',resolvedAt:at};
 b.addresses=[{name:'Carnet',value:'Place de test',place}];
 const a={name:'Récent',value:'Rue des Arts',place:{...place,lat:45.003}};
 const history=[a,a,{...a,value:'Ma position',place:{...place,lat:45.002}},{...a,value:'',place:{...place,lat:45.004}},{...a,name:'Double',place}];
 const labels=(filter,q='')=>Array.from(model.routeSearchLocal(b,filter,q,history),row=>row.item.name);
 assert.deepEqual(labels('all'),['Récent','Carnet']);assert.deepEqual(labels('all','recent'),['Récent']);
 assert.deepEqual(labels('recent'),['Récent','Double']);assert.deepEqual(labels('none'),['Carnet']);
 assert.deepEqual(labels('stars'),[]);assert.equal(history.length,5);
});
test('destination • homonymes distincts et points invalides écartés avant tout choix',()=>{
 const a={label:'Gare de test',lat:45,lon:5},b={...a,lon:5.1};
 const rows=model.routeSearchRows([a,{...b,label:'Ma position'},{...a,lat:400},{...a,label:'x'.repeat(1001)},b],at);
 assert.equal(rows.length,2);assert.notEqual(rows[0].title,rows[1].title);
 assert.equal(rows[1].item.place.source,'ign');assert.equal(rows[1].item.place.lon,b.lon);
 assert.equal(rows[1].item.value,b.label);assert.equal(b.source,undefined);
});

const fixed={name:'Centre public',value:'Place du Marché',place:{lat:45.00123,lon:5.00432,label:'Place du Marché · 69002 Lyon',source:'ign',resolvedAt:at}};
let nextPlace=1;
function classify(book,fields={},item=fixed){
 return model.guidancePlaceEntry(book,item,{name:'Mon lieu',editId:null,folderId:'',...fields},()=>String(nextPlace++));
}
test('classement en pause • données exactes et transaction unique du dossier et du lieu',()=>{
 const b=empty(),copy=JSON.stringify(b),next=classify(b,{create:true,folder:'  Balades  '},{...fixed,price:8,route:'privé',place:{...fixed.place,hours:'08:00'}});
 assert.equal(JSON.stringify(b),copy);assert.equal(next.folders[0].name,'Balades');
 const a=next.addresses[0];assert.equal(a.folderId,next.folders[0].id);
 assert.deepEqual({...a.place},fixed.place);assert.equal(a.route,undefined);assert.equal(a.price,undefined);
 assert.equal(model.validateProfile(next).addresses.length,1);
});
test('classement en pause • réutilisation volontaire du même lieu, sans changer son origine',()=>{
 const b=classify(empty()),a=b.addresses[0];
 assert.throws(()=>classify(b),/modifiée/);
 const n=classify(b,{name:'Autre nom',editId:a.id},{...fixed,value:'Nouvelle saisie',place:{...fixed.place,source:'osm'}});
 assert.equal(n.addresses.length,1);assert.equal(n.addresses[0].value,a.value);assert.equal(n.addresses[0].place.source,'ign');assert.equal(n.addresses[0].name,'Autre nom');
 assert.equal(a.name,'Mon lieu');
});
test('classement en pause • aucun écrasement de station, homonyme ou adresse ancienne',()=>{
 const b=save(empty()),a=b.addresses[0];
 assert.throws(()=>classify(b,{editId:a.id},{...fixed,place:a.place}),/classé/);
 assert.throws(()=>classify(b,{name:'STATION'}),/déjà enregistré/);
 b.addresses.push({id:'texte',name:'Ancien lieu',value:fixed.value});
 assert.throws(()=>classify(b,{create:true,folder:'Balades'}),/déjà enregistré/);assert.equal(b.folders.length,0);
});
test('classement en pause • refus des positions temporaires et sources invalides',()=>{
 const b=empty();
 for(const item of [{...fixed,value:'Ma position'},{...fixed,place:{...fixed.place,label:'__CURRENT__'}},{...fixed,place:{...fixed.place,source:'gps'}},{...fixed,place:null}]){
  assert.throws(()=>classify(b,{},item));
 }
 assert.equal(b.addresses.length,0);
});
test('classement en pause • limite, doute sur le point et dossier absent',()=>{
 const b=classify(empty(),{create:true,folder:'Équipe'}),a=b.addresses[0];
 assert.throws(()=>classify(b,{editId:a.id,create:true,folder:' equipe '}),/existe/);
 assert.throws(()=>classify(b,{editId:a.id,folderId:'absent'}),/introuvable/);
 b.addresses.push({...a,id:'clone'});assert.throws(()=>classify(b,{editId:a.id}),/classé/);
 const full=empty();full.addresses=Array.from({length:50},(_,i)=>({id:String(i),name:'A'+i,value:'Rue '+i}));
 assert.throws(()=>classify(full),/50 adresses/);
});

test('stations connues • même identifiant malgré le prix ou le nom, aucun lien déduit des coordonnées',()=>{
 const book=save(model.guidanceStationFavorite(empty(),station).next,{name:'Halte',create:true,folder:'Nord'});
 const rows=[{...station,id:'185'},{...station,address:'Nouvelle enseigne',price:1.55}];
 const seen=model.guidanceFuelMemory(book,rows,'stars');
 assert.equal(seen.visible.length,1);assert.equal(seen.visible[0],rows[1]);
 assert.equal(seen.byId.has('185'),false);assert.equal(seen.byId.get('184').star,true);
 assert.equal(seen.byId.get('184').name,'Halte · Nord');assert.equal(seen.visible[0].price,1.55);
 assert.equal(model.guidanceFuelMemory(book,rows,'book').visible.length,1);
});
test('stations connues • doublon d’adresse, étiquette neutre et comptage par station',()=>{
 const book=save(empty(),{name:'Halte'});
 book.addresses.push({...book.addresses[0],id:'autre',name:'Autre nom'});
 const seen=model.guidanceFuelMemory(model.validateProfile(book),[station],'book');
 assert.equal(seen.visible.length,1);assert.equal(seen.matched.book,1);
 assert.equal(seen.byId.get(station.id).name,'2 adresses liées');
 assert.equal(seen.byId.get(station.id).star,false);
});
test('stations connues • un point IGN, un texte et un identifiant manquant ne deviennent pas des stations classées',()=>{
 const book=save(empty());book.addresses[0].place.source='ign';
 book.addresses.push({id:'texte',name:'Aire',value:'Place publique',stationId:station.id});
 book.stations=[{...station,id:'undefined'}];
 const seen=model.guidanceFuelMemory(book,[station,{...station,id:'undefined'}],'book');
 assert.equal(seen.visible.length,0);assert.equal(seen.byId.size,0);assert.equal(seen.totals.stars,0);
});
test('stations connues • aucun favori ne contourne une exclusion, liste intacte et sans mutation',()=>{
 const book=model.guidanceStationFavorite(empty(),station).next;
 const rows=Object.freeze([Object.freeze({id:'185',number:3,badges:['Pompe']})]);
 const seen=model.guidanceFuelMemory(book,rows,'stars');
 assert.equal(seen.visible.length,0);assert.equal(seen.totals.stars,1);assert.equal(seen.matched.stars,0);
 assert.equal(model.guidanceFuelMemory(book,rows,'all').visible,rows);
 assert.equal(model.guidanceFuelMemory(null,rows,'book').visible,rows);
 assert.equal(model.guidanceFuelMemory(book,rows,'inconnu').mode,'all');
});

// Search is a view over the live comparison, never a new collection.
const find=(rows,text='',service='',profile=empty(),scope='all')=>model.guidanceFuelMemory(profile,rows,scope,{text,service});
test('recherche • code postal, ligatures, accents, ordre des mots, apostrophe et tiret',()=>{
 const row={...station,address:'8, rue de l’Église',postalCode:'26120',city:'Crèvecœur-sur-Drôme'};
 assert.equal(find([row],"Drome 26120 l'eglise CREVECOEUR").visible[0],row);
 assert.equal(find([row],'26120 route').visible.length,0);
 assert.equal(find([row],'[]').visible.length,0);
});
test('recherche • #1 ne correspond ni à la station 11 ni au numéro de rue',()=>{
 const other={...station,id:'185',number:11,address:'1 place de la gare'};
 const row={...station,number:1};
 assert.deepEqual(find([row,other],'#1').visible,[row]);
 assert.deepEqual(find([row,other],'#11 gare').visible,[other]);
 assert.equal(find([row,other],'#1 gare').visible.length,0);
});
test('recherche • tous les noms liés et le dossier restent accessibles sans les anciennes données du profil',()=>{
 const profile=save(empty(),{name:'Première',create:true,folder:'Week-end'});
 profile.addresses.push({...profile.addresses[0],id:'deux',name:'Deuxième',value:'Nom ancien'});
 const rows=[station];
 assert.equal(find(rows,'deuxieme week', '',profile,'book').visible.length,1);
 assert.equal(find(rows,'premiere', '',profile,'book').visible.length,1);
 assert.equal(find(rows,'Nom ancien','',profile).visible.length,0);
 assert.equal(find(rows,'deuxieme','',null).visible.length,0);
});
test('recherche • un mot dans une adresse ou une fiche incomplète ne valide jamais le service strict',()=>{
 const unknown={...station,id:'5',address:'Rue du lavage',services:null};
 const named={...unknown,id:'6',services:'Lavage'};
 const distinct={...unknown,id:'7',services:['Lavage auto']};
 const valid={...station,id:'8',services:['Lavage']};
 const rows=[unknown,named,distinct,valid];
 const hits=find(rows,'lavage');
 assert.equal(hits.visible.length,4);assert.equal(hits.lookup.unknown,2);
 assert.equal(hits.lookup.hints.has('5'),false);
 assert.deepEqual(find(rows,'','Lavage').visible,[valid]);
 assert.equal(find(rows,'','Absent').visible.length,0);
});
test('recherche • service déclaré, dossier et favori se croisent sans modifier les badges ni le profil',()=>{
 const profile=model.guidanceStationFavorite(save(empty(),{name:'Escale'}),station).next;
 const row=Object.freeze({...station,services:['Gonflage','Café'],badges:['Rapide']});
 const before=JSON.stringify(profile);
 const f=find(Object.freeze([row]),'escale cafe','Gonflage',profile,'stars');
 assert.equal(f.visible[0],row);assert.equal(f.matched.stars,1);assert.equal(f.matched.book,1);
 assert.deepEqual(Array.from(f.lookup.hints.get(row.id)),['Gonflage','Café']);
 assert.equal(JSON.stringify(profile),before);
 assert.equal(find([row],'','Eau',profile,'stars').visible.length,0);
});
