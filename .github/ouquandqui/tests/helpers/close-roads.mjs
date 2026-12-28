import {meters,start,end} from './navigation.mjs';
// Synthetic metric offsets near a public test point. Axis order is lon,lat.
export const point=(east,north)=>[start[0]+east/78627,start[1]+north/111195];
export const folds=[[0,0],[90,0],[90,6],[20,6],[20,75],[190,75]];
export const crossing=[[0,0],[120,0],[120,130],[65,130],[65,-65],[180,-65]];
export function trace(offsets=folds,provider='osrm'){
 const coordinates=offsets.map(pair=>point(...pair)).concat([end]);
 const steps=coordinates.map((a,i)=>{
  const b=coordinates[i+1]||a,distance=meters(a,b);
  const maneuver={type:i===0?'depart':i===coordinates.length-1?'arrive':'turn',modifier:i===4?'right':'left',location:a};
  const name='Repère '+i;
  return {geometry:{type:'LineString',coordinates:[a,b]},distance,duration:distance/10,
    ...(provider==='ign'?{instruction:maneuver,attributes:{name}}:{maneuver,name})};
 });
 const distance=steps.reduce((d,s)=>d+s.distance,0),duration=distance/10;
 return {distance,duration,geometry:{type:'LineString',coordinates},legs:[{start:start.join(','),end:end.join(','),distance,duration,steps}]};
}
