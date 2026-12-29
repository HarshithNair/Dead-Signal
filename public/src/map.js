import {buildCampaign} from './missions.js';
export const CELL=1.65,W=31,H=25;
export const MAP=Array.from({length:H},(_,z)=>Array.from({length:W},(_,x)=>x===0||z===0||x===W-1||z===H-1?1:0));
function wall(x1,z1,x2,z2,open=[]){for(let z=z1;z<=z2;z++)for(let x=x1;x<=x2;x++)if(!open.some(([a,b])=>a===x&&b===z))MAP[z][x]=1}
wall(12,1,12,23,[[12,5],[12,6],[12,11],[12,12],[12,19],[12,20]]);
wall(18,1,18,23,[[18,4],[18,5],[18,11],[18,12],[18,18],[18,19]]);
wall(1,9,11,9,[[6,9],[7,9]]);wall(1,16,11,16,[[4,16],[5,16]]);
wall(19,8,29,8,[[24,8],[25,8]]);wall(19,16,29,16,[[24,16],[25,16]]);
wall(6,1,6,4,[[6,3]]);wall(1,4,5,4,[[3,4]]);
wall(24,1,24,4,[[24,3]]);wall(25,4,29,4,[[27,4]]);
export const at=(x,z)=>({x:(x+.5)*CELL,z:(z+.5)*CELL});
export const start=at(4,6),exit=at(15,23),panel=at(28,21),intel=at(3,20);
export const crateSpawns=[[8,6],[22,5],[8,13],[22,14],[3,18],[27,19],[15,20]].map(([x,z])=>at(x,z));
export const enemySpawns=[[10,6],[15,8],[19,5],[26,6],[8,12],[4,13],[21,12],[27,14],[15,17],[9,20],[21,21],[26,22],[15,22]].map(([x,z])=>at(x,z));
export const props=[
[2,6,1.8,.7,1.0,'bed'],[9,2,2,.7,.75,'sofa'],[3,2,.85,.6,1.0,'table'],[10,7,1.2,.6,.7,'dresser'],
[2,11,1.5,.85,.9,'sofa'],[9,11,1.2,.7,.9,'table'],[3,14,2,.65,.9,'shelf'],[9,14,.8,.65,1.2,'shelf'],
[3,19,1.5,.75,.9,'bed'],[9,18,2,.65,.9,'shelf'],[9,22,1.7,.9,.8,'sofa'],
[21,2,1.8,.8,.85,'bed'],[27,2,1.5,.8,.8,'dresser'],[28,6,1.8,.75,.9,'sofa'],[21,6,.75,.7,.8,'table'],
[20,10,1.1,.5,1,'shelf'],[28,10,1.4,.8,.9,'shelf'],[28,14,1.5,.75,.8,'dresser'],
[20,18,1.5,.8,.85,'shelf'],[28,18,1.8,.8,.9,'shelf'],[21,22,1.7,.7,.9,'table'],
[13,3,.85,.55,1,'barrel'],[17,10,.8,.7,.85,'barrel'],[13,17,1,.7,.8,'barrel']
].map(([x,z,w,d,h,type])=>({...at(x,z),w,d,h,type}));
export function blocked(x,z,r=.28,map=getMap(1)){const {MAP,props}=map;if(!Number.isFinite(x)||!Number.isFinite(z))return true;for(const dx of [-r,r])for(const dz of [-r,r]){let a=Math.floor((x+dx)/CELL),b=Math.floor((z+dz)/CELL);if(MAP[b]?.[a]!==0)return true}
 for(const p of props)if(Math.abs(x-p.x)<p.w/2+r&&Math.abs(z-p.z)<p.d/2+r)return true;return false}
export function los(x,z,ex,ez,map=getMap(1)){const {MAP}=map;let d=Math.hypot(ex-x,ez-z);for(let s=.2;s<d;s+=.25){let a=x+(ex-x)*s/d,b=z+(ez-z)*s/d;if(MAP[Math.floor(b/CELL)]?.[Math.floor(a/CELL)]!==0)return false}return true}
export function route(x,z,tx,tz,map=getMap(1)){const {MAP}=map;let sx=Math.floor(x/CELL),sz=Math.floor(z/CELL),gx=Math.floor(tx/CELL),gz=Math.floor(tz/CELL);let start=sz*W+sx,goal=gz*W+gx;if(start===goal)return {x:tx,z:tz};let prev=new Int32Array(W*H).fill(-1),q=[start];prev[start]=start;
 for(let i=0;i<q.length;i++){let n=q[i];if(n===goal){let k=n;while(prev[k]!==start&&k!==start)k=prev[k];return at(k%W,Math.floor(k/W))}let a=n%W,b=Math.floor(n/W);for(let [xx,zz]of [[a+1,b],[a-1,b],[a,b+1],[a,b-1]]){let k=zz*W+xx;if(MAP[zz]?.[xx]===0&&prev[k]===-1&&!blocked(at(xx,zz).x,at(xx,zz).z,.18,map)){prev[k]=n;q.push(k)}}}return null}
export const lights=[[4,6],[9,3],[15,3],[15,10],[15,16],[15,22],[5,12],[4,20],[24,5],[25,12],[25,20]].map(([x,z],i)=>({...at(x,z),y:3.05,color:i%3===0?[.96,.72,.42]:[.55,.78,.68]}));

const DAY_ZERO={level:1,MAP,W,H,CELL,start,exit,panel,intel,props,lights,crateSpawns,enemySpawns,yaw:Math.PI/2,killTarget:8,supplyTarget:3,theme:null,objectives:[{...panel,action:'Restore evacuation power',done:'Evacuation power restored',kind:'console'}]};
const campaignMaps=[DAY_ZERO,...buildCampaign(CELL,W,H)];
export const getMap=level=>campaignMaps[(Number.isInteger(level)&&level>=1&&level<=15?level:1)-1];
export const objectiveFor=world=>getMap(world.level).objectives[world.stage||0]||null;
