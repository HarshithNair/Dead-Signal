// Each infected has its own vocal cadence and world-space sound source.
// One decoded audio sprite and a bounded voice pool keep the render loop light.
import {los} from './map.js';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const hash=(id,salt=0)=>{const n=Math.sin((Number(id)+1)*127.1+salt*311.7)*43758.5453;return n-Math.floor(n)};
const priority={idle:0,chase:1,attack:2,death:3};
export const MAX_INFECTED_VOICES=4;

export function infectedSpatial(listener,source,yaw,map){
 const dx=source.x-listener.x,dz=source.z-listener.z,distance=Math.hypot(dx,dz);
 const relative=Math.atan2(dx,dz)-yaw,pan=distance<.15?0:Math.sin(relative);
 const behind=distance>.15&&Math.cos(relative)<-.25;
 const occluded=distance>.4&&!los(listener.x,listener.z,source.x,source.z,map);
 const farFade=clamp((23-distance)/6,0,1);
 const gain=farFade/(1+Math.pow(distance/4.6,1.8))*(occluded?.40:1)*(behind?.86:1);
 const cutoff=occluded?900:clamp(7200-distance*190,2200,7200)*(behind?.75:1);
 return {distance,pan,gain,cutoff,occluded};
}
export function infectedVoiceKind(enemy){
 if(enemy.dead)return null;
 if(enemy.state==='chase'||enemy.state==='investigate'||enemy.state==='search')return 'chase';
 // Attack audio is driven by the actual simulation attack event, not the pose.
 if(enemy.state==='attack')return null;
 return 'idle';
}
export function nextInfectedVoiceDelay(kind,enemy,sequence){
 const jitter=hash(enemy.id,sequence+17);
 if(kind==='chase')return enemy.kind==='runner'?2.0+jitter*2.1:2.7+jitter*2.7;
 return 5.5+jitter*6;
}
export function chooseInfectedPlayback(kind,enemy,sequence,manifest){
 const choices=manifest[kind];if(!choices?.length)return null;
 const voice=choices[Math.floor(hash(enemy.id,sequence+5)*choices.length)];
 const runner=enemy.kind==='runner',base=runner?1.10:.89+(enemy.id%4)*.07;
 const rate=clamp(base+(hash(enemy.id,sequence+1)-.5)*.19,.78,1.26);
 return {...voice,rate};
}

export class InfectedVoiceAudio{
 constructor(context,master,volume=.75){
  this.context=context;this.bus=context.createGain();this.bus.gain.value=clamp(volume,0,1)*.95;this.bus.connect(master);
  this.active=new Map();this.cadence=new Map();this.volume=volume;this.nextTick=0;this.starts=0;this.ready=false;this.loading=null;
 }
 load(){
  if(this.loading)return this.loading;
  this.loading=(async()=>{
   try{
    const [sample,metadata]=await Promise.all([fetch(new URL('../audio/infected-voices.wav',import.meta.url)),fetch(new URL('../audio/infected-voices.json',import.meta.url))]);
    if(!sample.ok||!metadata.ok)throw Error('Infected voice assets could not load');
    const [buffer,manifest]=await Promise.all([this.context.decodeAudioData(await sample.arrayBuffer()),metadata.json()]);
    if(!Object.keys(priority).every(k=>Array.isArray(manifest[k])&&manifest[k].length>0&&manifest[k].every(c=>c.offset>=0&&c.duration>0&&c.offset+c.duration<=buffer.duration+.01)))throw Error('Invalid infected voice sprite');
    this.buffer=buffer;this.manifest=manifest;this.ready=true;
   }catch(e){this.failed=true;console.warn('Infected audio unavailable:',e.message)}
   return this.ready;
  })();
  return this.loading;
 }
 setVolume(volume){
  this.volume=clamp(Number(volume)||0,0,1);
  this.bus.gain.setTargetAtTime(this.volume*.95,this.context.currentTime,.025);
  if(!this.volume)this.stopAll();
 }
 reset(){this.stopAll();this.cadence.clear();this.nextTick=0;this.starts=0;}
 stop(record){
  if(!record)return;
  if(this.active.get(record.id)===record)this.active.delete(record.id);
  try{record.source.stop()}catch{}
  for(let node of [record.source,record.filter,record.gain,record.pan])try{node.disconnect()}catch{}
 }
 stopAll(){for(let record of this.active.values())this.stop(record);this.active.clear();this.nextTick=0}
 updateSound(record,spatial,immediate=false){
  const now=this.context.currentTime,scale=record.kind==='attack'?1:record.kind==='death'?.85:record.kind==='chase'?.86:.72;
  const values=[[record.gain.gain,spatial.gain*scale],[record.filter.frequency,spatial.cutoff],[record.pan.pan,spatial.pan]];
  for(let [param,v] of values){if(immediate)param.value=v;else param.setTargetAtTime(v,now,.055);}
  record.loudness=spatial.gain*scale;
 }
 canPlay(){return this.ready&&this.volume>0&&this.context.state==='running'}
 play(kind,enemy,listener,yaw,map,time,sequence=0){
  if(!this.canPlay()||!enemy)return false;
  const spatial=infectedSpatial(listener,enemy,yaw,map);
  if(spatial.gain<.028)return false;
  const existing=this.active.get(enemy.id);
  if(existing){
   if(priority[kind]<2||priority[kind]<priority[existing.kind])return false;
   this.stop(existing);
  }
  if(this.active.size>=MAX_INFECTED_VOICES){
   if(priority[kind]<2)return false;
   const lowest=[...this.active.values()].sort((a,b)=>priority[a.kind]-priority[b.kind]||a.loudness-b.loudness)[0];
   if(priority[lowest.kind]>priority[kind]||(priority[lowest.kind]===priority[kind]&&lowest.loudness>=spatial.gain))return false;
   this.stop(lowest);
  }
  const cue=chooseInfectedPlayback(kind,enemy,sequence,this.manifest);if(!cue)return false;
  const source=this.context.createBufferSource(),filter=this.context.createBiquadFilter(),gain=this.context.createGain(),pan=this.context.createStereoPanner();
  source.buffer=this.buffer;source.playbackRate.value=cue.rate;filter.type='lowpass';filter.Q.value=.45;
  source.connect(filter).connect(gain).connect(pan).connect(this.bus);
  const record={id:enemy.id,kind,source,filter,gain,pan,x:enemy.x,z:enemy.z,startedAt:time,loudness:0};
  this.updateSound(record,spatial,true);this.active.set(enemy.id,record);
  source.onended=()=>{if(this.active.get(enemy.id)===record)this.stop(record)};
  try{source.start(0,cue.offset,cue.duration);this.starts++;return true}catch{this.stop(record);return false}
 }
 event(event,world,listener,yaw,map){
  if(event.type!=='attack'&&event.type!=='kill')return;
  const enemy=world.enemies.find(e=>e.id===event.enemy);if(!enemy)return;
  const kind=event.type==='kill'?'death':'attack';
  if(enemy.dead&&kind!=='death')return;
  if(kind==='death')this.stop(this.active.get(enemy.id));
  this.play(kind,{...enemy,x:event.x??enemy.x,z:event.z??enemy.z},listener,yaw,map,world.time,event.id);
  const old=this.cadence.get(enemy.id);
  if(old)old.next=world.time+nextInfectedVoiceDelay('chase',enemy,event.id);
 }
 update(world,listener,yaw,map){
  if(!this.canPlay())return;
  const time=world.time,now=this.context.currentTime;
  if(now<this.nextTick)return;
  this.nextTick=now+.11;
  const candidates=[];
  for(let enemy of world.enemies){
   let record=this.active.get(enemy.id);
   if(record){
    if(enemy.dead&&record.kind!=='death'){this.stop(record);record=null;}
    else{
     const spatial=infectedSpatial(listener,record.kind==='death'?record:enemy,yaw,map);
     if(spatial.gain<.008){this.stop(record);record=null;}
     else this.updateSound(record,spatial);
    }
   }
   if(enemy.dead){this.cadence.delete(enemy.id);continue;}
   const kind=infectedVoiceKind(enemy);if(!kind)continue;
   const spatial=infectedSpatial(listener,enemy,yaw,map);
   if(spatial.gain<.035)continue;
   let info=this.cadence.get(enemy.id);
   if(!info){info={kind,sequence:0,next:time+.18+hash(enemy.id)*1.3};this.cadence.set(enemy.id,info);}
   if(info.kind!==kind){info.kind=kind;if(kind==='chase')info.next=Math.min(info.next,time+.12+hash(enemy.id,2)*.45);}
   if(!record&&info.next<=time)candidates.push({enemy,kind,info,score:spatial.gain*(kind==='chase'?1.5:1)});
  }
  candidates.sort((a,b)=>b.score-a.score);
  for(let c of candidates){
   if(this.active.size>=MAX_INFECTED_VOICES)break;
   if(this.play(c.kind,c.enemy,listener,yaw,map,time,c.info.sequence)){
    c.info.sequence++;c.info.next=time+nextInfectedVoiceDelay(c.kind,c.enemy,c.info.sequence);
   }else c.info.next=time+.35;
  }
 }
}
