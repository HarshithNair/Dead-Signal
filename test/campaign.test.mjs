import {createRenderBudget,updateRenderBudget,inView,motionOffset} from '../public/src/performance.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getMap,route,blocked} from '../public/src/map.js';
import {createWorld,addPlayer,setInput,step,result,nearby} from '../public/src/simulation.js';
import {defaultSave,awardStars} from '../public/src/config.js';
import {campaignGeometryStats,characterGeometryStats} from '../public/src/renderer.js';
test('all fifteen maps are unique, reachable and produce valid geometry',()=>{
 const grids=new Set();
 for(let level=1;level<=15;level++){
  const map=getMap(level);grids.add(JSON.stringify(map.MAP));assert.equal(map.level,level);
  assert.ok(map.props.length>0);assert.ok(map.crateSpawns.length>=3);
  const points=[...map.objectives,map.exit,map.intel,...map.crateSpawns,...map.enemySpawns];
  for(let point of points){assert.equal(blocked(point.x,point.z,.28,map),false,'blocked point '+level);assert.ok(route(map.start.x,map.start.z,point.x,point.z,map),'unreachable point '+level);}
  const stats=campaignGeometryStats(level);assert.ok(stats.vertices>1000&&stats.finite,'invalid mesh '+level);
 }
 assert.equal(grids.size,15);
});
test('complete each mission in sequence and earn unique progression stars',()=>{
 const save=defaultSave();
 for(let level=1;level<=15;level++){
  const map=getMap(level),w=createWorld('Story',123,level),p=addPlayer(w,'test');w.started=true;
  assert.equal(w.level,level);assert.equal(p.x,map.start.x);assert.equal(p.z,map.start.z);assert.equal(p.yaw,map.yaw);
  w.enemies=[];
  const interactAt=q=>{p.x=q.x;p.z=q.z;p.interactClock=0;setInput(w,p.id,{interact:true});step(w,.05)};
  interactAt(map.exit);assert.equal(w.finished,false);
  for(let [i,o] of map.objectives.entries()){interactAt(o);assert.equal(w.stage,i+1);assert.equal(w.panel,i===map.objectives.length-1);}
  interactAt(map.intel);assert.ok(w.intel);
  for(let c of w.crates.slice(0,3))interactAt(c);
  interactAt(map.exit);assert.equal(w.finished,true);
  const r=result(w,p);assert.ok(r.objectives.includes('escape'));assert.ok(r.objectives.includes('intel'));
  assert.ok(awardStars(save,level,r.objectives)>0);assert.equal(awardStars(save,level,r.objectives),0);
  assert.equal(save.unlocked,Math.min(15,level+1));
 }
});
test('per-mission state is independent across concurrent worlds',()=>{
 const a=createWorld('Normal',1,2),b=createWorld('Normal',2,15);
 const pa=addPlayer(a,'a'),pb=addPlayer(b,'b');
 assert.notDeepEqual([pa.x,pa.z],[pb.x,pb.z]);assert.notEqual(a.enemies.length,b.enemies.length);
 assert.equal(a.stage,0);assert.equal(b.stage,0);
});

test('close-up character meshes have higher detail and valid finite geometry',async()=>{
 const {characterGeometryStats}=await import('../public/src/renderer.js');
 for(const infected of [true,false]){
  const near=characterGeometryStats(true,infected),far=characterGeometryStats(false,infected);
  assert.ok(near.finite&&far.finite);
  assert.ok(near.vertices>far.vertices*2.5);
 }
});

test('all generated texture atlases are valid square PNGs included in the project',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {MATERIAL_ATLAS_PATH,FACE_ATLAS_PATH,INFECTED_ATLAS_PATH,MATERIAL_LAYERS}=await import('../public/src/materials.js');
 assert.equal(MATERIAL_LAYERS,17);
 for(const path of [MATERIAL_ATLAS_PATH,FACE_ATLAS_PATH,INFECTED_ATLAS_PATH]){
  const bytes=await readFile(new URL('../public'+path,import.meta.url));
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
  assert.equal(bytes.readUInt32BE(16),bytes.readUInt32BE(20));
  assert.ok(bytes.readUInt32BE(16)>=1024);
 }
});

test('all four new infected variants have valid close and distant meshes in idle, moving and attacking poses',async()=>{
 const {INFECTED_PROFILES,characterGeometryStats}=await import('../public/src/renderer.js');
 assert.equal(INFECTED_PROFILES.length,4);assert.equal(new Set(INFECTED_PROFILES.map(p=>p.name)).size,4);
 for(let variant=0;variant<4;variant++)for(const state of ['idle','chase','attack']){
  const near=characterGeometryStats(true,true,variant,state),far=characterGeometryStats(false,true,variant,state);
  assert.ok(near.finite&&far.finite);
  assert.ok(near.vertices>far.vertices*2);
 }
});

test('main menu preserves all seven actions, star display and original PNG artwork',async()=>{
 const {readFile}=await import('node:fs/promises');
 const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
 const menu=html.match(/<section id="menu"[\s\S]*?<\/section>/)[0];
 assert.deepEqual([...menu.matchAll(/data-to="([^"]+)"/g)].map(m=>m[1]),['custom','campaign','lobby','custom','armoury','infected','settings']);
 assert.match(menu,/id="menu-stars"/);
 for(const name of ['field-note.png','communications-desk.png']){
  const bytes=await readFile(new URL('../public/textures/menu/'+name,import.meta.url));
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a');
 }
});

test('female survivor has distinct proportions and seven valid hair meshes at both detail levels',()=>{
 const male=characterGeometryStats(true,false,1,'idle',{body:'Male',hair:'Bald'}),female=characterGeometryStats(true,false,1,'idle',{body:'Female',hair:'Bald'});
 assert.ok(female.shoulderWidth<male.shoulderWidth);
 assert.ok(female.hipWidth>male.hipWidth);
 for(const hair of ['Crew cut','Buzz cut','Undercut','Long','Ponytail','Braids','Bald']){
  const app={body:'Female',hair,outfit:'Field jacket'},near=characterGeometryStats(true,false,1,'idle',app),far=characterGeometryStats(false,false,1,'chase',app);
  assert.ok(near.finite&&far.finite,hair);
  assert.ok(near.vertices>far.vertices);
  if(hair==='Bald')assert.equal(near.hairVertices,0);
  else assert.ok(near.hairVertices>0);
  if(['Long','Ponytail','Braids'].includes(hair))assert.ok(near.minHairY<1.30,hair+' should extend below the shoulders');
 }
 for(const outfit of ['T-shirt','Hoodie','Tactical vest','Leather jacket'])assert.ok(characterGeometryStats(true,false,1,'chase',{body:'Female',hair:'Long',outfit}).finite);
});
test('switching survivor bodies defaults to long female hair and remembers both selections',async()=>{
 const {switchSurvivorBody}=await import('../public/src/config.js');
 const save=defaultSave();save.appearance.hair='Buzz cut';save.appearance.beard='Moustache';
 switchSurvivorBody(save,'Female');assert.equal(save.appearance.hair,'Long');assert.equal(save.appearance.beard,'None');
 save.appearance.hair='Braids';switchSurvivorBody(save,'Male');assert.equal(save.appearance.hair,'Buzz cut');assert.equal(save.appearance.beard,'Moustache');
 switchSurvivorBody(save,'Female');assert.equal(save.appearance.hair,'Braids');assert.equal(save.appearance.beard,'None');
});


test('adaptive rendering drops cost under slow frames and recovers gradually',()=>{
 const b=createRenderBudget('High');
 for(let i=0;i<70;i++)updateRenderBudget(b,.05,'High');
 assert.equal(b.tier,0);assert.ok(b.scale<.84&&b.scale>=.50);
 const low=b.scale;
 for(let i=0;i<30;i++)updateRenderBudget(b,1/60,'High');
 assert.equal(b.scale,low);
 for(let i=0;i<800;i++)updateRenderBudget(b,1/60,'High');
 assert.ok(b.scale>low&&b.scale<=1);
 updateRenderBudget(b,1/60,'Low');
 assert.equal(b.tier,0);assert.ok(b.scale<=.72);
});

test('motion blur defaults to off, optional blur is capped and aiming stays clear',()=>{
 assert.equal(defaultSave().settings.motionBlur,'Off');
 assert.deepEqual(motionOffset(1,.5,0,0,false,false),[0,0]);
 assert.deepEqual(motionOffset(1,.5,0,0,true,true),[0,0]);
 assert.ok(motionOffset(2,1,0,0,true,false).every(v=>Math.abs(v)<=.0015));
});

test('conservative view culling preserves nearby and visible actors',()=>{
 const camera=[0,1.65,0];
 assert.ok(inView(0,5,.5,camera,0,0,77,1.8));
 assert.equal(inView(0,-12,.5,camera,0,0,77,1.8),false);
 assert.ok(inView(0,-.5,.5,camera,0,0,77,1.8));
 assert.ok(inView(0,-12,.5,camera,0,1.1,77,1.8));
});


test('third-person rig remains clear of walls and props in all fifteen maps',async()=>{
 const {thirdPersonCamera,cameraClear}=await import('../public/src/camera.js');
 let visible=0;
 for(let level=1;level<=15;level++){
  const map=getMap(level),world=createWorld('Normal',17,level),p=addPlayer(world,'camera');
  for(let yaw=0;yaw<Math.PI*2;yaw+=Math.PI/8)for(let pitch of [-1.1,0,1.1]){
   const rig=thirdPersonCamera(p,map,yaw,pitch,.016);
   assert.ok(rig.camera.every(Number.isFinite));assert.ok(Number.isFinite(rig.pitch));
   if(rig.bodyVisible){visible++;assert.ok(cameraClear(rig.camera,map));}
  }
 }
 assert.ok(visible>0);
 const map=getMap(1),p={x:map.CELL+.3,z:map.CELL*7.5,jump:0};
 const rig=thirdPersonCamera(p,map,Math.PI/2,0,.016);
 assert.equal(rig.bodyVisible,false);
 const open={...p,x:map.start.x,z:map.start.z};
 const recovering=thirdPersonCamera(open,map,Math.PI/2,0,.016,rig.fraction);
 assert.ok(recovering.fraction>=rig.fraction&&recovering.fraction<1);
});

test('projected third-person reticle matches the survivor-origin shot ray',async()=>{
 const {thirdPersonCamera,aimPoint,projectReticle,lookBasis,playerEye}=await import('../public/src/camera.js');
 const {findShotTarget}=await import('../public/src/simulation.js');
 const map=getMap(1),world=createWorld('Normal',17),p=addPlayer(world,'aim');
 p.yaw=Math.PI/2;p.pitch=0;world.enemies=[{...world.enemies[0],id:0,x:p.x+4,z:p.z,dead:false}];
 const target=findShotTarget(world,p,35,map);
 assert.equal(target.enemy.id,0);
 const point=aimPoint(world,p,p.yaw,p.pitch,map),eye=playerEye(p);
 assert.ok(Math.abs(point[0]-eye[0]-4)<1e-9);assert.ok(Math.abs(point[1]-eye[1])<1e-9);
 const rig=thirdPersonCamera(p,map,p.yaw,p.pitch,.016);
 assert.ok(rig.bodyVisible);
 const reticle=projectReticle(point,rig,77,1.8);
 assert.ok(reticle.every(x=>Number.isFinite(x)&&x>=4&&x<=96));
 const basis=lookBasis(rig.yaw,rig.pitch),q=point.map((v,i)=>v-rig.camera[i]);
 const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
 assert.ok(Math.abs((reticle[0]-50)/50-dot(q,basis.right)/dot(q,basis.forward)/Math.tan(77*Math.PI/360)/1.8)<1e-9);
 const previousAmmo=p.ammo;world.started=true;setInput(world,p.id,{shoot:true,yaw:p.yaw,pitch:p.pitch});step(world,.016);
 assert.equal(p.ammo,previousAmmo-1);assert.equal(p.hits,1);
});

test('armed third-person survivor meshes remain finite for all weapons, bodies and poses',()=>{
 for(let body of ['Male','Female'])for(let weapon of ['m17','r92','m191','sm4','s500','xbow'])for(let detail of [false,true]){
  const appearance={body,hair:body==='Female'?'Long':'Crew cut',outfit:'Field jacket'};
  for(let pose of [{aim:true,pitch:.35},{crouch:true,reload:.5,pitch:-.5}]){
   const stats=characterGeometryStats(detail,false,1,'chase',appearance,{weapon,...pose});
   assert.ok(stats.finite&&stats.vertices>1000);
  }
 }
});
