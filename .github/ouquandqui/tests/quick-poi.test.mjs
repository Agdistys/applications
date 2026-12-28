import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('../../ouquandqui/app.js','utf8').split('// BEGIN QUICK POI MODEL')[1].split('// END QUICK POI MODEL')[0],ctx);
const center=[45.76,4.83],row=(id,tags,patch={})=>({type:'node',id,lat:45.761,lon:4.83,tags,...patch});
test('quick POI: bounded category query refuses arbitrary filters and coordinates',()=>{assert.match(ctx.quickPoiQuery('water',center),/drinking_water/);assert.match(ctx.quickPoiQuery('atm',center),/around:3000/);assert.throws(()=>ctx.quickPoiQuery('";out;',center));assert.throws(()=>ctx.quickPoiQuery('atm',[Infinity,3]));assert.throws(()=>ctx.quickPoiQuery('atm',[91,3]))});
test('quick POI: water requires declared potable category and excludes private or contrary declarations',()=>{const r=ctx.quickPoiRows({elements:[row(1,{amenity:'drinking_water'}),row(2,{amenity:'fountain'}),row(3,{amenity:'drinking_water',drinking_water:'no'}),row(4,{amenity:'drinking_water',access:'private'})]},'water',center);assert.equal(r.length,1);assert.equal(r[0].hours,'');assert.equal(r[0].access,'')});
test('quick POI: missing geometry, distant elements, duplicates and partial responses are not trusted',()=>{const a=row(1,{amenity:'toilets'});assert.equal(ctx.quickPoiRows({elements:[a,a,{...a,id:2,lat:undefined}, {...a,id:3,lat:50}]},'toilets',center).length,1);assert.throws(()=>ctx.quickPoiRows({elements:[a],remark:'timeout'},'toilets',center));assert.throws(()=>ctx.quickPoiRows({elements:Array(101).fill(a)},'toilets',center))});

test('rayon borné, coordonnées arrondies et distance vérifiée',()=>{
 const data={elements:[row(1,{amenity:'atm'}),row(2,{amenity:'atm'},{lat:45.772})]};
 assert.match(ctx.quickPoiQuery('atm',[45.76001,4.8304],1000),/around:1000,45\.760,4\.830/);
 for(const invalid of [0,500,50000,'1000',NaN])assert.throws(()=>ctx.quickPoiQuery('atm',center,invalid));
 assert.equal(ctx.quickPoiRows(data,'atm',center,1000).length,1);
 assert.equal(ctx.quickPoiRows(data,'atm',center,3000).length,2);
});
test('délai du service en secondes ou date, minimum et valeur de repli',()=>{
 const now=Date.parse('2026-12-28T00:00:00Z');
 assert.equal(ctx.quickPoiRetryDelay('10',now),10000);
 assert.equal(ctx.quickPoiRetryDelay(new Date(now+90000).toUTCString(),now),90000);
 assert.equal(ctx.quickPoiRetryDelay('0',now),5000);
 for(const value of [null,'','indisponible','-1'])assert.equal(ctx.quickPoiRetryDelay(value,now),60000);
});

test('zones de guidage • prochaine étape, arrivée et carte sans conversion en position GPS',()=>{
 const nodes=[{point:[45,5]},{kind:'station',point:[45.00123,5.00056]},{point:[45.01,5.01]}];
 const zones=ctx.routeNearZones(nodes,0,[45.234567,5.123456]);
 assert.deepEqual(Array.from(zones,x=>x.key),['next','end','map','start']);
 assert.deepEqual(Array.from(zones[0].center),[45.001,5.001]);
 assert.deepEqual(Array.from(zones[2].center),[45.235,5.123]);
 assert.deepEqual(nodes[1].point,[45.00123,5.00056]);
 assert.deepEqual(Array.from(ctx.routeNearZones(nodes,1,[Infinity,5]),x=>x.key),['end','start']);
});
test('lieu choisi • un lieu sans adresse conserve son point et sa source sans inventer des horaires',()=>{
 const entry=ctx.quickPoiRows({elements:[row(1,{amenity:'atm',name:'   '})]},'atm',center)[0];
 const a=ctx.quickPoiItem(entry,'2026-12-28T00:00:00Z');
 assert.match(a.value,/45.76100/);assert.equal(a.name,'Distributeur de billets');
 assert.equal(a.place.source,'osm');assert.equal(a.place.lat,45.761);
 assert.ok(ctx.quickPoiFacts(entry).every(([,v])=>v===''));
});
test('eau • déclarations contradictoires ou douteuses et accès privé ne sont pas retenus',()=>{
 const water={amenity:'drinking_water'};
 const elements=[row(1,{...water,drinking_water:'conditional'}),row(2,{...water,access:' Private '}),row(3,{...water,drinking_water:'unknown'}),row(4,{...water,drinking_water:'yes'})];
 assert.deepEqual(Array.from(ctx.quickPoiRows({elements},'water',center),x=>x.id),['node/4']);
});
