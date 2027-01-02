import {expect} from '@playwright/test';
import {fixture,begin,fix,start,end,road,open} from './navigation.mjs';
import {addressFeature,geocodingPattern,placesResponse} from './dragonroute.mjs';

const key='dragonroute.recent-places.v1.public',profileKey='dragonroute.profile.v4.public';
const home={lat:45.003,lon:5.003,label:'Bibliothèque de test',resolvedAt:'2026-09-10T09:00:00Z',source:'ign'};
const recent={name:'Cinéma',value:'Place des Arts',place:home};
const data={version:4,activeVehicleId:null,vehicles:[],folders:[],stations:[{id:'102',lat:45.002,lon:5.002,address:'Place du Parc',city:'Ville Test'}],
 addresses:[{id:'1',name:'École de musique',value:'Place du Marché',place:{...home,label:'Marché',lat:45.006}}]};
const one=addressFeature(5.006,45.006,'Saint-Martin',{postcode:'01001',city:'Commune du Nord'});
const two=addressFeature(5.007,45.007,'Saint-Martin',{postcode:'02002',city:'Commune du Sud'});
const response=placesResponse(one,two,one,{type:'Feature'});
const input=p=>p.locator('#routeBookSearch'),go=p=>p.locator('#routeSearchGo'),panel=p=>p.locator('#routeBookDialog');
const results=p=>p.locator('#routeSearchResults button'),local=p=>p.locator('#routeBookList button');
const confirm=p=>p.locator('#routeBookConfirm'),status=p=>p.locator('#routeSearchStatus');
const back=p=>p.locator('#routeBookReturn').click();
const shot=async(p,info,id)=>info.attach(id,{body:await p.screenshot(),contentType:'image/png'});
async function show(p){
 if(await p.locator('#guidanceMore').isHidden())await p.locator('#guidanceMoreButton').click();
 await p.locator('#guidanceDestination').click();await expect(panel(p)).toBeVisible();
}
const snapshot=p=>p.evaluate(()=>({profile:JSON.stringify({...localStorage}),route:navTest.route(),
 watches:gpsTest.watches.length,cleared:gpsTest.cleared,spoken:gpsTest.spoken,gets:gpsTest.gets,
 fields:['start','end','routeVehicle','fuel','cons','liters'].map(id=>document.getElementById(id)?.value),
 station:document.getElementById('guidanceTargetName').textContent}));
async function setup(p,{preview=false,station=false,gps=false,badHistory=false,leaflet=false,book=data}={}){
 await p.addInitScript(opts=>{
  localStorage.setItem(opts.key,opts.badHistory?'broken':JSON.stringify([opts.recent]));
  localStorage.setItem(opts.profileKey,JSON.stringify(opts.data));
 },{key,recent,profileKey,data:book,badHistory});
 const h=await fixture(p,{leaflet});
 await p.evaluate(([longitude,latitude])=>{
  gpsTest.gets=0;
  navigator.geolocation.getCurrentPosition=ok=>{gpsTest.gets++;ok({coords:{longitude,latitude,accuracy:5},timestamp:Date.now()})};
 },start);
 if(station){
  const pt=[5.002,45.002];await p.evaluate(({r,pt})=>navTest.station(r,pt,'Aire du Nord'),{r:road([start,pt,end]),pt});
 }
 if(gps){
  await p.locator('#gpsBtn').click();await p.locator('#gpsConfirm').click();await p.locator('#goBtn').click();
  await expect(p.locator('#status')).toContainText('Trajet prêt');
 }
 if(preview)await open(p,{settings:false});else{await begin(p);await fix(p,start)}
 h.callsBefore=h.calls.length;h.beforeSearch=await snapshot(p);h.requests=[];
 await p.route(geocodingPattern,async r=>{
  const u=new URL(r.request().url());h.requests.push(Object.fromEntries(u.searchParams));
  return h.respond?h.respond(r):r.fulfill({json:response});
 });
 await show(p);return h;
}
async function unchanged(p,h,preview=false){
 expect(await snapshot(p)).toEqual({...h.beforeSearch,cleared:preview?[]:[0]});
 expect(h.errors).toEqual([]);expect(h.calls.length).toBe(h.callsBefore);
}
async function search(p,text='Saint-Martin'){
 await input(p).fill(text);await input(p).press('Enter');
}
export {data,key,recent,one,two,response,input,go,panel,results,local,confirm,status,back,shot,show,snapshot,setup,unchanged,search};
