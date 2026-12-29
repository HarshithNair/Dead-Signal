// Original campaign layouts. Coordinates are grid cells, converted to world meters by buildCampaign.
const V=(x,a,b,...doors)=>[x,a,x,b,doors.map(z=>[x,z])];
const H=(z,a,b,...doors)=>[a,z,b,z,doors.map(x=>[x,z])];
const B=(x1,z1,x2,z2)=>[x1,z1,x2,z2,[]];
const O=(x,z,action,done,kind='console')=>({cell:[x,z],action,done,kind});
const P=(x,z,type,w=1.15,d=.65,h=1.1)=>[x,z,w,d,h,type];
const L=(x,z)=>[x,z];
export const THEMES={
 market:{wall:[.64,.64,.59],lower:[.40,.47,.37],floor:[.51,.51,.45],floorMat:2,ceiling:[.49,.50,.46],lamp:[.78,.93,.83],sign:'MARKET',style:'market'},
 station:{wall:[.48,.51,.49],lower:[.27,.33,.33],floor:[.39,.42,.40],floorMat:2,ceiling:[.33,.36,.35],lamp:[.74,.84,.93],sign:'PLATFORM',style:'station'},
 police:{wall:[.55,.59,.60],lower:[.27,.37,.42],floor:[.44,.46,.43],floorMat:9,ceiling:[.42,.44,.43],lamp:[.71,.86,.94],sign:'PRECINCT',style:'police'},
 hospital:{wall:[.73,.72,.65],lower:[.43,.56,.54],floor:[.60,.59,.54],floorMat:2,ceiling:[.51,.54,.50],lamp:[.78,.95,.96],sign:'WARD',style:'hospital'},
 flood:{wall:[.42,.42,.37],lower:[.31,.34,.30],floor:[.29,.34,.32],floorMat:12,ceiling:[.38,.43,.42],lamp:[.88,.76,.53],sign:'EVAC ROUTE',style:'flood',outdoor:true,sky:[.20,.25,.26]},
 mall:{wall:[.67,.60,.51],lower:[.39,.33,.30],floor:[.53,.48,.39],floorMat:2,ceiling:[.48,.42,.36],lamp:[.96,.82,.62],sign:'GALLERIA',style:'mall'},
 power:{wall:[.47,.48,.39],lower:[.36,.31,.20],floor:[.38,.38,.33],floorMat:8,ceiling:[.33,.35,.32],lamp:[.96,.74,.36],sign:'HIGH VOLTAGE',style:'power'},
 army:{wall:[.44,.48,.38],lower:[.28,.33,.25],floor:[.39,.38,.30],floorMat:8,ceiling:[.32,.35,.27],lamp:[.87,.86,.66],sign:'CHECKPOINT',style:'army',outdoor:true,sky:[.24,.29,.27]},
 factory:{wall:[.45,.44,.38],lower:[.37,.29,.22],floor:[.37,.33,.28],floorMat:8,ceiling:[.34,.32,.29],lamp:[.98,.70,.40],sign:'PRODUCTION',style:'factory'},
 tower:{wall:[.57,.60,.59],lower:[.33,.39,.41],floor:[.43,.46,.45],floorMat:2,ceiling:[.44,.47,.47],lamp:[.76,.87,.95],sign:'SKYLINE',style:'tower',outdoor:true,sky:[.25,.30,.34]},
 sewer:{wall:[.34,.39,.33],lower:[.28,.34,.29],floor:[.24,.31,.29],floorMat:12,ceiling:[.26,.30,.27],lamp:[.62,.82,.68],sign:'DRAINAGE',style:'sewer'},
 perimeter:{wall:[.45,.49,.42],lower:[.30,.36,.31],floor:[.36,.39,.34],floorMat:8,ceiling:[.39,.44,.40],lamp:[.82,.92,.78],sign:'RESTRICTED',style:'perimeter',outdoor:true,sky:[.16,.23,.25]},
 bio:{wall:[.53,.59,.57],lower:[.29,.44,.41],floor:[.42,.48,.46],floorMat:2,ceiling:[.41,.46,.45],lamp:[.58,.95,.82],sign:'BIOHAZARD',style:'bio'},
 core:{wall:[.46,.49,.54],lower:[.29,.32,.43],floor:[.36,.40,.46],floorMat:2,ceiling:[.32,.36,.43],lamp:[.76,.71,1.],sign:'GENESIS',style:'core'}
};
const DESIGNS=[
{theme:'market',start:[3,21],yaw:Math.PI-.28,exit:[27,2],intel:[26,20],objectives:[O(6,7,'Recover the manager’s access card','Access card recovered','desk'),O(25,5,'Unlock the delivery shutters','Delivery shutters unlocked','console')],
walls:[H(18,1,12,4,5,9,10),V(12,2,21,5,6,12,13,19,20),H(7,19,29,23,24),V(21,1,7,4,5),H(22,16,29,20,21)],
props:[...([5,8,15,18,24].flatMap(x=>[10,14].map(z=>P(x,z,'marketShelf',1.05,2.6,1.8)))),P(4,19,'checkout',1.45,.8,1),P(7,19,'checkout',1.45,.8,1),P(10,19,'checkout',1.45,.8,1),P(25,16,'freezer',1.4,1.5,1),P(26,12,'freezer',1.4,1.5,1),P(4,3,'desk'),P(18,3,'pallet')],lights:[L(5,4),L(6,16),L(10,11),L(15,4),L(16,17),L(24,10),L(26,18),L(26,3)]},
{theme:'station',start:[3,12],yaw:Math.PI/2,exit:[27,12],intel:[5,3],objectives:[O(10,4,'Power the station signal relay','Signal relay restored'),O(23,20,'Open the maintenance platform gate','Maintenance gate opened')],
walls:[H(7,1,29,5,6,14,15,23,24),H(17,1,29,5,6,14,15,23,24),V(10,1,6,3,4),V(19,18,23,20,21),B(12,10,19,12)],
props:[P(7,12,'train',6.0,1.6,2.8),P(23,14,'train',6.0,1.6,2.8),P(4,9,'bench'),P(9,15,'bench'),P(21,9,'bench'),P(26,10,'bench'),P(5,4,'ticket'),P(17,4,'ticket'),P(8,21,'pallet'),P(25,21,'barrel')],lights:[L(4,12),L(10,9),L(16,14),L(22,10),L(27,13),L(5,4),L(15,3),L(22,20)]},
{theme:'police',start:[3,22],yaw:Math.PI,exit:[28,2],intel:[5,4],objectives:[O(9,15,'Retrieve evidence-room credentials','Evidence access secured','desk'),O(24,4,'Release the precinct security lock','Security lock released')],
walls:[V(8,1,18,4,5,11,12,16,17),V(20,4,23,7,8,14,15,20,21),H(9,8,20,11,12,16,17),H(18,1,19,4,5,13,14),H(5,21,29,25,26),V(15,1,8,3,4)],
props:[P(4,12,'desk'),P(5,14,'desk'),P(10,12,'desk'),P(15,14,'desk'),P(18,5,'locker'),P(18,7,'locker'),P(25,10,'jail'),P(25,15,'jail'),P(23,18,'locker'),P(28,18,'locker'),P(3,6,'shelf'),P(11,20,'bench')],lights:[L(4,20),L(4,10),L(11,6),L(14,14),L(18,20),L(24,10),L(26,3)]},
{theme:'hospital',start:[3,12],yaw:Math.PI/2,exit:[28,21],intel:[28,4],objectives:[O(8,4,'Find the quarantine patient record','Patient record recovered','med'),O(22,12,'Restore the isolation ward airlock','Isolation ward unlocked'),O(26,19,'Activate the ambulance bay','Ambulance bay activated')],
walls:[H(9,1,29,5,6,12,13,20,21,26,27),H(16,1,29,5,6,12,13,20,21,26,27),V(10,1,8,4,5),V(18,1,8,4,5),V(10,17,23,19,20),V(18,17,23,19,20)],
props:[...([3,7,13,16,22,27].flatMap(x=>[5,20].map(z=>P(x,z,'hospitalBed',1.4,.82,.8)))),P(4,13,'medCart'),P(9,12,'medCart'),P(17,13,'desk'),P(24,13,'medCart'),P(24,4,'locker')],lights:[L(4,12),L(10,12),L(18,12),L(26,12),L(5,5),L(14,4),L(24,5),L(5,20),L(14,20),L(24,20)]},
{theme:'flood',start:[3,21],yaw:Math.PI,exit:[27,6],intel:[24,19],objectives:[O(5,5,'Activate the emergency flood beacon','Flood beacon transmitting','beacon'),O(24,9,'Open the raised evacuation crossing','Crossing opened','console')],
walls:[B(2,2,10,3),B(12,2,17,9),B(21,2,29,5),B(2,10,8,16),B(12,14,18,19),B(22,14,28,17),B(2,23,11,23)],
props:[P(10,8,'car',2.4,1.25,.9),P(17,12,'car',2.4,1.25,.9),P(21,20,'car',2.4,1.25,.9),P(26,11,'car',2.4,1.25,.9),P(9,20,'barrier',1.25,.4,.6),P(20,6,'barrier'),P(10,4,'barrel'),P(26,22,'barrel')],lights:[L(4,20),L(10,12),L(19,10),L(26,8),L(17,21),L(5,6)]},
{theme:'mall',start:[15,22],yaw:Math.PI,exit:[15,2],intel:[4,4],objectives:[O(5,13,'Switch on the shutter control circuit','Retail shutters powered'),O(25,13,'Release the north atrium security gate','Atrium gate released')],
walls:[V(9,1,23,4,5,11,12,19,20),V(21,1,23,4,5,11,12,19,20),H(8,1,8,4,5),H(16,1,8,4,5),H(8,22,29,25,26),H(16,22,29,25,26),B(13,10,17,14)],
props:[P(12,7,'bench'),P(18,7,'bench'),P(12,18,'bench'),P(18,18,'bench'),P(5,5,'marketShelf'),P(5,20,'marketShelf'),P(25,5,'checkout'),P(25,20,'freezer'),P(3,12,'desk'),P(27,12,'desk'),P(15,17,'planter',1.4,1.4,.75)],lights:[L(15,20),L(15,5),L(11,11),L(19,11),L(5,5),L(5,13),L(5,20),L(25,5),L(25,13),L(25,20)]},
{theme:'power',start:[3,21],yaw:Math.PI,exit:[28,20],intel:[14,3],objectives:[O(6,5,'Reset the auxiliary generator','Auxiliary generator online','machine'),O(17,12,'Synchronize the turbine control system','Turbines synchronized','console'),O(26,5,'Reroute power to the security lift','Security lift powered')],
walls:[V(10,1,23,4,5,12,13,20,21),V(20,1,23,4,5,12,13,20,21),H(9,1,9,4,5),H(16,11,19,14,15),H(9,21,29,25,26)],
props:[P(4,14,'generator',1.45,1.2,1.4),P(7,17,'generator',1.45,1.2,1.4),P(14,5,'turbine',2.5,1.5,1.7),P(17,8,'generator',1.4,1.1,1.35),P(14,19,'controlRack'),P(24,13,'generator',1.5,1.15,1.4),P(27,17,'controlRack'),P(26,3,'controlRack')],lights:[L(4,20),L(6,11),L(6,4),L(14,5),L(16,12),L(15,21),L(25,5),L(25,13),L(25,21)]},
{theme:'army',start:[3,12],yaw:Math.PI/2,exit:[28,12],intel:[15,3],objectives:[O(8,5,'Recover the checkpoint authorization','Checkpoint authorization recovered','desk'),O(23,19,'Raise the eastern blast barrier','Blast barrier raised','console')],
walls:[B(5,3,11,4),B(5,19,11,21),B(19,3,25,4),B(19,19,25,20),V(14,1,10,5,6),V(14,14,23,18,19),H(12,6,11,8,9),H(12,19,24,21,22)],
props:[P(5,8,'container',2.4,1.4,2),P(10,15,'container',2.4,1.4,2),P(20,8,'container',2.4,1.4,2),P(25,15,'container',2.4,1.4,2),P(17,11,'barrier'),P(17,15,'barrier'),P(4,22,'pallet'),P(27,22,'pallet'),P(17,4,'tower',1.5,1.5,3.4)],lights:[L(4,12),L(8,6),L(8,18),L(15,12),L(24,6),L(24,18),L(27,12)]},
{theme:'factory',start:[3,3],yaw:Math.PI/2,exit:[28,22],intel:[26,3],objectives:[O(8,10,'Release the production floor safety lock','Safety lock released'),O(18,19,'Disable the assembly conveyor motor','Conveyor stopped','machine'),O(26,14,'Call the freight evacuation lift','Freight lift available')],
walls:[H(6,1,16,5,6,12,13),H(17,12,29,16,17,23,24),V(11,6,23,10,11,16,17,20,21),V(21,1,17,5,6,12,13)],
props:[P(5,14,'conveyor',2.6,1.2,1),P(7,20,'machine',1.4,1.3,1.6),P(15,9,'machine',1.4,1.3,1.6),P(17,12,'conveyor',2.6,1.2,1),P(17,21,'pallet'),P(25,7,'machine',1.4,1.3,1.6),P(26,20,'conveyor',2.6,1.2,1),P(24,11,'barrel')],lights:[L(4,3),L(6,11),L(6,20),L(15,4),L(16,12),L(18,21),L(25,6),L(26,13),L(26,21)]},
{theme:'tower',start:[3,21],yaw:Math.PI,exit:[27,3],intel:[15,19],objectives:[O(6,4,'Activate the rooftop distress relay','Distress signal transmitted','beacon'),O(23,12,'Unlock the connecting skybridge','Skybridge unlocked')],
walls:[B(1,9,7,13),B(11,3,19,7),B(23,17,29,20),V(10,14,23,18,19),V(21,1,13,5,6,10,11),H(16,11,20,15,16)],
props:[P(5,17,'vent',1.3,1.3,1.1),P(14,12,'vent',1.4,1.3,1.1),P(18,12,'vent',1.4,1.3,1.1),P(24,7,'vent',1.4,1.3,1.1),P(6,6,'antenna'),P(25,13,'antenna'),P(14,22,'barrier'),P(17,22,'barrier')],lights:[L(4,20),L(6,5),L(15,11),L(15,19),L(25,4),L(25,13)]},
{theme:'sewer',start:[3,3],yaw:Math.PI/2,exit:[28,21],intel:[5,21],objectives:[O(8,10,'Open the first drainage sluice','First sluice opened','valve'),O(18,14,'Release the pressure regulator','Pressure regulator released','valve'),O(26,19,'Raise the service tunnel gate','Service gate raised')],
walls:[B(6,1,9,6),B(1,8,5,12),B(10,9,15,14),B(17,1,21,8),B(18,17,23,23),B(25,5,29,10),H(16,1,16,5,6,11,12),V(23,10,17,13,14)],
props:[P(4,5,'pipeTank'),P(12,5,'pipeTank'),P(7,14,'pipeTank'),P(15,18,'pipeTank'),P(26,14,'pipeTank'),P(11,21,'barrel'),P(26,22,'barrel')],lights:[L(3,3),L(12,4),L(7,8),L(8,14),L(17,11),L(16,20),L(25,13),L(27,22)]},
{theme:'perimeter',start:[3,21],yaw:Math.PI,exit:[28,3],intel:[11,3],objectives:[O(6,5,'Disable the perimeter intrusion alarm','Intrusion alarm disabled'),O(19,15,'Recover the facility clearance','Facility clearance recovered','desk'),O(26,6,'Open the research compound entrance','Research compound entrance opened')],
walls:[H(8,1,12,4,5,9,10),V(12,8,23,12,13,19,20),H(16,13,29,17,18,24,25),V(22,1,15,5,6,11,12),B(2,10,7,12),B(15,3,19,6)],
props:[P(5,18,'container',2.0,1.4,1.9),P(9,15,'barrier'),P(16,12,'tower',1.5,1.5,3.2),P(24,19,'container',2.1,1.4,1.9),P(25,10,'barrier'),P(4,4,'guardDesk'),P(20,22,'pallet'),P(27,5,'controlRack')],lights:[L(4,20),L(6,5),L(9,14),L(16,11),L(19,20),L(26,7),L(27,18)]},
{theme:'bio',start:[3,12],yaw:Math.PI/2,exit:[28,12],intel:[26,21],objectives:[O(6,5,'Collect the mutation research sample','Research sample acquired','med'),O(16,20,'Sterilize the containment airlock','Containment airlock sterilized'),O(25,5,'Decommission the cultivation chambers','Cultivation chambers disabled','machine')],
walls:[V(10,1,23,4,5,11,12,19,20),V(21,1,23,4,5,11,12,19,20),H(8,1,9,5,6),H(16,1,9,5,6),H(8,22,29,25,26),H(16,22,29,25,26),B(14,9,17,15)],
props:[P(5,10,'labPod',1.05,1.05,2.1),P(5,14,'labPod',1.05,1.05,2.1),P(13,5,'labPod',1.05,1.05,2.1),P(18,5,'labPod',1.05,1.05,2.1),P(13,18,'labPod',1.05,1.05,2.1),P(24,10,'labPod',1.05,1.05,2.1),P(24,14,'labPod',1.05,1.05,2.1),P(6,20,'labBench'),P(26,19,'labBench')],lights:[L(4,12),L(6,4),L(6,20),L(15,4),L(13,12),L(18,12),L(16,20),L(25,4),L(25,12),L(25,20)]},
{theme:'core',start:[15,22],yaw:Math.PI,exit:[15,2],intel:[27,5],objectives:[O(5,17,'Override the western Genesis terminal','Western terminal overridden'),O(25,17,'Override the eastern Genesis terminal','Eastern terminal overridden'),O(15,7,'Shut down the Genesis core','Genesis core offline','machine')],
walls:[V(10,1,23,4,5,10,11,17,18),V(20,1,23,4,5,10,11,17,18),H(8,1,9,4,5),H(8,21,29,25,26),H(15,1,9,4,5),H(15,21,29,25,26),B(13,10,17,14)],
props:[P(12,7,'serverRack'),P(18,7,'serverRack'),P(12,18,'serverRack'),P(18,18,'serverRack'),P(5,5,'labBench'),P(25,5,'labBench'),P(5,11,'serverRack'),P(25,11,'serverRack'),P(5,21,'labPod'),P(25,21,'labPod')],lights:[L(15,21),L(15,5),L(12,11),L(18,11),L(5,4),L(5,12),L(5,20),L(25,4),L(25,12),L(25,20)]}
];
export function buildCampaign(CELL,W,H){
 const at=(x,z)=>({x:(x+.5)*CELL,z:(z+.5)*CELL});
 return DESIGNS.map((d,i)=>{
  const level=i+2,theme=THEMES[d.theme],MAP=Array.from({length:H},(_,z)=>Array.from({length:W},(_,x)=>+(x===0||z===0||x===W-1||z===H-1)));
  for(let [x1,z1,x2,z2,doors] of d.walls)for(let z=z1;z<=z2;z++)for(let x=x1;x<=x2;x++)if(!doors.some(([a,b])=>a===x&&b===z))MAP[z][x]=1;
  const objectives=d.objectives.map(({cell,action,done,kind})=>({...at(...cell),action,done,kind})),start=at(...d.start),exit=at(...d.exit),intel=at(...d.intel);
  const required=[start,exit,intel,...objectives];for(let a of required)MAP[Math.floor(a.z/CELL)][Math.floor(a.x/CELL)]=0;
  const props=[];
  const clear=(x,z,r=.28)=>{for(let dx of [-r,r])for(let dz of [-r,r])if(MAP[Math.floor((z+dz)/CELL)]?.[Math.floor((x+dx)/CELL)]!==0)return false;return !props.some(p=>Math.abs(x-p.x)<p.w/2+r&&Math.abs(z-p.z)<p.d/2+r)};
  const reachable=()=>{let sx=Math.floor(start.x/CELL),sz=Math.floor(start.z/CELL),q=[[sx,sz]],seen=new Set([sz*W+sx]);for(let k=0;k<q.length;k++){let [x,z]=q[k];for(let [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]){let c=at(a,b),n=b*W+a;if(!seen.has(n)&&clear(c.x,c.z,.29)){seen.add(n);q.push([a,b])}}}return seen};const connected=()=>{let seen=reachable();return required.every(p=>seen.has(Math.floor(p.z/CELL)*W+Math.floor(p.x/CELL)))};
  // Keep all objectives connected and discard only props that occupy an essential passage.
  for(let [x,z,w,depth,h,type] of d.props){let p={...at(x,z),w,d:depth,h,type};if(required.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<1.2))continue;let fits=true;for(let dx of [-w/2,w/2,0])for(let dz of [-depth/2,depth/2,0])if(!clear(p.x+dx,p.z+dz,.12))fits=false;if(!fits)continue;props.push(p);if(!connected())props.pop()}
  const reachableCells=reachable(),slots=[];for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++){let p=at(x,z);if(reachableCells.has(z*W+x)&&clear(p.x,p.z,.45)&&required.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>2.4))slots.push(p)}
  let seed=level*983;const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);for(let j=slots.length-1;j>0;j--){let k=Math.floor(rnd()*(j+1));[slots[j],slots[k]]=[slots[k],slots[j]]}
  const choose=(count,spacing,minStart)=>{let out=[];for(let p of slots){if(Math.hypot(p.x-start.x,p.z-start.z)<minStart||out.some(q=>Math.hypot(p.x-q.x,p.z-q.z)<spacing))continue;out.push(p);if(out.length===count)break}return out};
  const enemySpawns=choose(Math.min(25,11+level),3.1,level<5?5.3:6.2),crateSpawns=choose(Math.min(10,6+Math.floor(level/3)),5,3).filter(p=>enemySpawns.every(e=>Math.hypot(p.x-e.x,p.z-e.z)>.8));
  // Supply distribution must remain sufficient even if a random candidate overlaps an enemy.
  for(let p of slots)if(crateSpawns.length<7&&crateSpawns.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>3)&&enemySpawns.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>1))crateSpawns.push(p);
  return {level,MAP,W,H,CELL,start,exit,intel,panel:objectives[0],objectives,props,enemySpawns,crateSpawns,theme,lights:d.lights.map(([x,z],j)=>({...at(x,z),y:theme.outdoor?3.0:3.05,color:theme.lamp.map(c=>c*(j%3===0?1:.81))})),yaw:d.yaw,killTarget:Math.min(14,Math.ceil(enemySpawns.length*.55)),supplyTarget:3};
 });
}
