import {expect} from '@playwright/test';
import {setup} from './compared-stations.mjs';

const profileKey='dragonroute.profile.v4.public';
const favorite=id=>({id,lat:45,lon:5.002,address:'Ancienne adresse',city:'Ville Test'});
const entry=(id,name)=>({id:'local-'+id,stationId:id,folderId:'f',name,value:'Ancienne adresse',
 place:{source:'dgccrf',label:'Ancienne adresse',resolvedAt:'2026-09-10T09:00:00Z',lat:45,lon:5.002}});
const book=()=>({version:4,activeVehicleId:null,vehicles:[],folders:[{id:'f',name:'Routes'}],
 stations:['A','C','Hors zone'].map(favorite),addresses:[entry('B','Pause café'),entry('C','Le retour')]});
const scope=(p,k)=>p.locator('[data-fuel-scope="'+k+'"]');
const list=p=>p.locator('#guidanceFuelCards');
const report=p=>p.locator('#fuelMemoryNotice');
const pins=p=>p.locator('#guidanceFuelMap .station-marker:not(.fuel-pin-hidden)');
async function prepare(page,profile=book(),options={}){
 await page.addInitScript(({key,profile})=>localStorage.setItem(key,JSON.stringify(profile)),{key:profileKey,profile});
 const h=await setup(page,options);
 await expect(scope(page,'all')).toHaveAttribute('aria-pressed','true');
 return h;
}
export {profileKey,favorite,entry,book,scope,list,report,pins,prepare};
