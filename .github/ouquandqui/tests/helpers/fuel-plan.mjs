import {expect} from '@playwright/test';
const row=(id,patch={})=>({id:String(id),adresse:'Station '+id,ville:'Commune',cp:'38000',
 geom:[45+(id-100)*.001,5+(id-100)*.001],e10_prix:1.75,e10_maj:'2026-09-17T08:30:00Z',
 horaires_automate_24_24:'Oui',services_service:['Eau','Toilettes'],...patch});
const fresh=(id,patch={})=>row(id,{e10_prix:id===101?1.693:1.81,e10_maj:'2026-09-17T09:30:00Z',...patch});
const replyFor=(...rows)=>({results:rows,total_count:rows.length});
async function prepare(p,h,{count=2,manual='1.61',unknown=false,initial='20',capacity='60',first='10',reserve='11.5',cons='7.25',rowsOverride=null}={}){
 h.requests=[];h.records=new Map();let list=0;
 const rows=rowsOverride||Array.from({length:count},(_,i)=>row(101+i));
 for(const item of rows)h.records.set(item.id,fresh(Number(item.id)));
 await p.evaluate(()=>{gpsTest.gets=0;navigator.geolocation.getCurrentPosition=()=>{gpsTest.gets++}});
 await p.route('https://data.economie.gouv.fr/**',r=>{
  const u=new URL(r.request().url()),where=u.searchParams.get('where')||'';
  if(where.includes('within_distance')){list++;return r.fulfill({json:replyFor(...rows)})}
  const id=where.slice(3);h.requests.push(u);
  return h.handle?h.handle(r,id):r.fulfill({json:replyFor(h.records.get(id))});
 });
 await p.route('https://router.project-osrm.org/table/v1/driving/**',r=>{
  const distances=Array.from({length:count+2},(_,i)=>Array.from({length:count+2},(_,j)=>Math.abs(i-j)*220));
  return r.fulfill({json:{code:'Ok',distances,durations:distances.map(a=>a.map(v=>v/10))}});
 });
 await p.locator('#stationsBtn').click();await expect(p.locator('#cancelStationsBtn')).toBeHidden();
 await p.locator('#multiOpen').click();
 for(let i=0;i<count;i++){
  await p.locator('#multiCandidate').selectOption(String(101+i));await p.locator('#multiAdd').click();
  if(!unknown||i!==1)await p.locator('#multiLiters'+(i+1)).fill(i===0?first:'10');
  await p.locator('#multiPause'+(i+1)).fill('5');
 }
 await p.locator('#multiInitial').fill(initial);await p.locator('#multiCapacity').fill(capacity);await p.locator('#multiReserve').fill(reserve);
 await p.locator('#multiCons').fill(cons);
 await p.locator('#multiPrice').fill(manual);
 await p.locator('#multiCalculate').click();await expect(p.locator('#multiPreview')).toBeVisible();
 await p.locator('#multiAccept').check();await p.locator('#multiConfirm').click();await expect(p.locator('#multiConfirmed')).toBeVisible();
 await p.locator('#multiOpeningOpen').click();
 h.startCount=h.calls.length;h.initial=await p.evaluate(()=>JSON.stringify({...localStorage}));h.lists=()=>list;h.before=list;
 expect(h.requests).toHaveLength(0);return h;
}
async function adopt(p){
 await p.locator('#multiAdoptOpen').click();await p.locator('#multiAdoptAccept').check();await p.locator('#multiAdoptConfirm').click();
 await expect(p.locator('#multiActiveBody')).toBeVisible();await expect(p.locator('#multiDialog')).toBeHidden();
}
export {row,prepare,adopt};
