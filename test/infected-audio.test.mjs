import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CELL} from '../public/src/map.js';
import {defaultSave} from '../public/src/config.js';
import {infectedSpatial,infectedVoiceKind,nextInfectedVoiceDelay,chooseInfectedPlayback,InfectedVoiceAudio,MAX_INFECTED_VOICES} from '../public/src/infected-audio.js';

const manifest=JSON.parse(await readFile(new URL('../public/audio/infected-voices.json',import.meta.url),'utf8'));
const map={CELL,MAP:Array.from({length:22},()=>Array(22).fill(0)),props:[]};
const p={x:8.5*CELL,z:8.5*CELL};
const e=(id,x=p.x+2,z=p.z)=>({id,x,z,state:'chase',kind:'walker',dead:false});

test('infected sprite contains bounded, non-silent, faded PCM clips',async()=>{
 const b=await readFile(new URL('../public/audio/infected-voices.wav',import.meta.url));
 assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WAVE');
 assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt32LE(24),24000);assert.equal(b.readUInt16LE(34),16);
 const frames=(b.length-44)/2;
 assert.deepEqual(Object.keys(manifest),['idle','chase','attack','death']);
 for(const list of Object.values(manifest))for(const cue of list){
  const from=Math.round(cue.offset*24000),len=Math.round(cue.duration*24000);
  assert.ok(from>=0&&from+len<=frames);
  let peak=0,energy=0;
  for(let i=from;i<from+len;i++){let v=b.readInt16LE(44+i*2);peak=Math.max(peak,Math.abs(v));energy+=v*v}
  assert.ok(peak>5000&&peak<32767);
  assert.ok(Math.sqrt(energy/len)>400);
  assert.equal(b.readInt16LE(44+from*2),0);assert.equal(b.readInt16LE(44+(from+len-1)*2),0);
 }
});

test('direction follows view rotation and walls muffle distant voices',()=>{
 const right=infectedSpatial(p,e(1),0,map),left=infectedSpatial(p,e(1),Math.PI,map);
 assert.ok(right.pan>.99&&left.pan<-.99);
 const far=infectedSpatial(p,e(2,p.x+14,p.z),0,map);
 assert.ok(far.gain<right.gain);
 const w={...map,MAP:map.MAP.map(row=>row.slice())};w.MAP[8][9]=1;
 const behindWall=infectedSpatial(p,e(1),0,w);
 assert.ok(behindWall.occluded);assert.ok(behindWall.gain<right.gain);assert.ok(behindWall.cutoff<right.cutoff);
 assert.equal(infectedSpatial(p,e(3,p.x+28,p.z),0,map).gain,0);
});

test('voice cadence varies by infected and by state, with attack tied to events',()=>{
 assert.equal(defaultSave().settings.infectedVolume,.75);
 assert.equal(infectedVoiceKind({...e(0),state:'idle'}),'idle');
 assert.equal(infectedVoiceKind(e(0)),'chase');assert.equal(infectedVoiceKind({...e(0),state:'attack'}),null);
 assert.equal(infectedVoiceKind({...e(0),dead:true}),null);
 assert.ok(nextInfectedVoiceDelay('idle',e(0),0)>nextInfectedVoiceDelay('chase',e(0),0));
 assert.notEqual(nextInfectedVoiceDelay('idle',e(0),0),nextInfectedVoiceDelay('idle',e(1),0));
 const rates=Array.from({length:5},(_,i)=>chooseInfectedPlayback('chase',e(0),i,manifest).rate);
 assert.ok(new Set(rates).size>1&&rates.every(x=>x>=.78&&x<=1.26));
});

function mockAudio(){
 const param=()=>({value:0,setTargetAtTime(v){this.value=v}});
 const node=()=>({connect(other){return other},disconnect(){this.disconnected=true}});
 const context={state:'running',currentTime:0,createGain:()=>({...node(),gain:param()}),createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),createStereoPanner:()=>({...node(),pan:param()}),createBufferSource:()=>({...node(),playbackRate:param(),start(...args){this.started=args},stop(){this.stopped=true}})};
 const master=node(),voice=new InfectedVoiceAudio(context,master,.75);
 voice.ready=true;voice.buffer={duration:8.33};voice.manifest=manifest;
 return {voice,context};
}

test('voice pool prioritizes close attack/death, caps overlap and silences on pause',()=>{
 const {voice,context}=mockAudio(),enemies=Array.from({length:8},(_,id)=>e(id,p.x+2+id*.2));
 const world={time:0,enemies};voice.update(world,p,0,map);
 world.time=2;context.currentTime=2;voice.update(world,p,0,map);
 assert.equal(voice.active.size,MAX_INFECTED_VOICES);
 assert.ok([...voice.active.values()].every(x=>x.kind==='chase'));
 const attacker=enemies[7];voice.event({type:'attack',id:20,enemy:attacker.id,x:attacker.x,z:attacker.z},world,p,0,map);
 assert.equal(voice.active.get(attacker.id).kind,'attack');assert.equal(voice.active.size,MAX_INFECTED_VOICES);
 attacker.dead=true;voice.event({type:'kill',id:21,enemy:attacker.id,x:attacker.x,z:attacker.z},world,p,0,map);
 assert.equal(voice.active.get(attacker.id).kind,'death');
 const record=voice.active.get(attacker.id);voice.stopAll();assert.equal(voice.active.size,0);assert.ok(record.source.stopped);
 voice.setVolume(0);assert.equal(voice.play('chase',enemies[0],p,0,map,3),false);
 voice.reset();assert.equal(voice.cadence.size,0);assert.equal(voice.starts,0);
});
