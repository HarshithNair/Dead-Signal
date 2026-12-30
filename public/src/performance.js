// Adaptive rendering uses actual frame intervals, not the capped simulation step.
// Drop expensive effects quickly, recover slowly to avoid repeated framebuffer reallocations.
export function createRenderBudget(quality='High'){
 return {quality,tier:quality==='Low'?0:1,scale:quality==='Low'?.68:quality==='Medium'?.78:.84,average:1/45,window:0,fast:0};
}
export function updateRenderBudget(b,frameSeconds,quality=b.quality){
 if(b.quality!==quality)Object.assign(b,createRenderBudget(quality));
 if(!Number.isFinite(frameSeconds)||frameSeconds<=0)return b;
 const dt=Math.min(frameSeconds,.20);
 b.average=b.average*.82+dt*.18;b.window+=dt;
 if(b.window<.5)return b;
 b.window=0;
 const maxScale=quality==='Low'?.72:quality==='Medium'?.86:1;
 const minScale=quality==='Low'?.47:.50;
 const maxTier=quality==='Low'?0:quality==='Medium'?1:2;
 if(b.average>1/34){
  b.fast=0;
  if(b.tier>0)b.tier--;
  else b.scale=Math.max(minScale,Math.round((b.scale-.10)*100)/100);
 }else if(b.average<1/54){
  b.fast++;
  if(b.fast>=5){b.fast=0;if(b.scale<maxScale)b.scale=Math.min(maxScale,Math.round((b.scale+.04)*100)/100);else if(b.tier<maxTier)b.tier++;}
 }else b.fast=0;
 return b;
}
// Horizontal conservative sphere test. Keep whole objects near the edge or behind
// the player when close, and don't cull at extreme vertical viewing angles.
export function inView(x,z,r,camera,yaw,pitch,fov,aspect,maxDistance=75){
 const dx=x-camera[0],dz=z-camera[2],distance=Math.hypot(dx,dz);
 if(distance-r>maxDistance)return false;
 if(distance<=r+1.1||Math.abs(pitch)>.85)return true;
 const half=Math.min(Math.PI*.90,Math.atan(Math.tan(fov*Math.PI/360)*Math.max(.5,aspect)/Math.max(.5,Math.cos(pitch)))+.19+Math.asin(Math.min(1,(r+.35)/distance)));
 const angle=Math.atan2(dx,dz)-yaw;
 return Math.abs(Math.atan2(Math.sin(angle),Math.cos(angle)))<=half;
}
export function motionOffset(yaw,pitch,lastYaw,lastPitch,enabled,aim){
 if(!enabled||aim)return [0,0];
 const dy=Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw)),dp=pitch-lastPitch;
 const cap=v=>Math.max(-.0015,Math.min(.0015,v));
 return [cap(dy*.026),cap(-dp*.026)];
}
