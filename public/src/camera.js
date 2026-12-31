// Client-only camera rig. Combat stays anchored to the survivor's eye, never the camera.
import {WEAPONS} from './config.js';
import {findShotTarget} from './simulation.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
export const lookBasis=(yaw,pitch)=>{
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
 return {right:[cy,0,-sy],up:[-sy*sp,cp,-cy*sp],forward:[sy*cp,sp,cy*cp]};
};
export const playerEye=p=>[p.x,(p.crouch?1.25:1.65)+(p.jump||0),p.z];

// Sweep a camera sphere through solid tiles and tall furniture. Walls are
// conservative at every height; low props can safely be seen over.
export function cameraClear(point,map,r=.21){
 const [x,y,z]=point;
 if(y<r||(!map.theme?.outdoor&&y>3.25-r))return false;
 for(let dx of [-r,r])for(let dz of [-r,r]){
  if(map.MAP[Math.floor((z+dz)/map.CELL)]?.[Math.floor((x+dx)/map.CELL)]!==0)return false;
 }
 for(let a of map.props)if(y-r<(a.h||1)&&Math.abs(x-a.x)<a.w/2+r&&Math.abs(z-a.z)<a.d/2+r)return false;
 return true;
}
function sweep(from,to,map){
 const steps=Math.max(1,Math.ceil(Math.hypot(...to.map((v,i)=>v-from[i]))/.075));
 let safe=0;
 for(let i=1;i<=steps;i++){let f=i/steps;if(!cameraClear(lerp(from,to,f),map))break;safe=f;}
 return safe;
}
export function thirdPersonCamera(p,map,yaw,pitch,dt,previous=null){
 const eye=playerEye(p),aim=!!p.aim,back=aim?1.85:2.85,side=aim?.60:.78;
 const sy=Math.sin(yaw),cy=Math.cos(yaw),target=[
  eye[0]-sy*back+cy*side,
  clamp(eye[1]+(aim?.30:.48)-Math.sin(pitch)*.65,.32,map.theme?.outdoor?4.2:2.99),
  eye[2]-cy*back-sy*side
 ];
 // Pull in immediately at obstacles; ease the boom back out as space opens.
 let safe=sweep(eye,target,map);
 let fraction=previous==null?safe:Math.min(safe,previous+(safe-previous)*(1-Math.exp(-Math.max(0,dt)*12)));
 let position=lerp(eye,target,fraction);
 // Keep the selected mode, temporarily use first person if the wall leaves
 // no room for a visible player model.
 if(Math.hypot(position[0]-eye[0],position[2]-eye[2])<.85)return {camera:eye,yaw,pitch,fraction,bodyVisible:false};
 const {forward}=lookBasis(yaw,pitch);
 // Converge gently toward the original aim ray at mid-range. Projection of
 // the actual shot point handles parallax without changing aim input.
 const focus=eye.map((v,i)=>v+forward[i]*8);
 const delta=focus.map((v,i)=>v-position[i]);
 return {camera:position,yaw:Math.atan2(delta[0],delta[2]),pitch:Math.atan2(delta[1],Math.hypot(delta[0],delta[2])),fraction,bodyVisible:true};
}
// The reticle follows the original shot ray, including the actual enemy hit
// distance. Use a solid wall/ground when the ray isn't aimed at an infected.
export function aimPoint(world,p,yaw,pitch,map){
 const eye=playerEye(p),forward=lookBasis(yaw,pitch).forward,range=WEAPONS.find(w=>w.id===p.weapon)?.range||35;
 const hit=findShotTarget(world,{...p,yaw,pitch},range,map);
 if(hit.enemy){const d=hit.distance/Math.max(.01,Math.cos(pitch));return eye.map((v,i)=>v+forward[i]*d)}
 let distance=range;
 for(let d=.15;d<=range;d+=.15){
  const q=eye.map((v,i)=>v+forward[i]*d);
  if(q[1]<.03||(!map.theme?.outdoor&&q[1]>3.22)||map.MAP[Math.floor(q[2]/map.CELL)]?.[Math.floor(q[0]/map.CELL)]!==0){distance=d;break}
 }
 return eye.map((v,i)=>v+forward[i]*distance);
}
export function projectReticle(point,cam,fov,aspect){
 const {right,up,forward}=lookBasis(cam.yaw,cam.pitch),v=point.map((x,i)=>x-cam.camera[i]),z=dot(v,forward),f=1/Math.tan(fov*Math.PI/360);
 if(z<=.035)return [50,50];
 return [clamp(50+50*dot(v,right)*f/(z*aspect),4,96),clamp(50-50*dot(v,up)*f/z,4,96)];
}
