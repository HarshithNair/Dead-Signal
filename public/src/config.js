export const TITLE='DEAD SIGNAL';
export const LEVELS=[
['DAY ZERO','Residential complex','The outbreak'],['EMPTY SHELVES','Abandoned supermarket','The outbreak'],['THE LAST TRAIN','Railway station','The outbreak'],['NO RESPONDERS','Police station','The outbreak'],['PATIENT ZERO','Hospital','The outbreak'],['THE FLOOD','Flooded streets','The mutation'],['BLACK FRIDAY','Shopping centre','The mutation'],['BLACKOUT','Power station','The mutation'],['FALLEN ARMY','Military compound','The mutation'],['THE COLOSSUS','Manufacturing complex','The mutation'],['ABOVE THE DEAD','Skyscrapers','Genesis protocol'],['BENEATH THE SURFACE','Sewer tunnels','Genesis protocol'],['RESTRICTED AREA','Facility perimeter','Genesis protocol'],['THE BREEDING GROUND','Biological facility','Genesis protocol'],['GENESIS','Central laboratory','Genesis protocol']];
export const WEAPONS=[
{id:'m17',name:'M17 SIDEARM',category:'Pistol',mag:12,damage:42,delay:.28,reload:1.45,cost:0,level:1,range:35},
{id:'r92',name:'R92 VIGIL',category:'Pistol',mag:15,damage:46,delay:.24,reload:1.5,cost:2,level:2,range:38},
{id:'m191',name:'M191 WARDEN',category:'Pistol',mag:8,damage:65,delay:.35,reload:1.6,cost:3,level:3,range:38},
{id:'sm4',name:'SM-4 RAVEN',category:'SMG',mag:25,damage:27,delay:.1,reload:1.8,cost:4,level:4,range:30},
{id:'s500',name:'S500 BREACHER',category:'Shotgun',mag:5,damage:120,delay:.85,reload:2.2,cost:5,level:5,range:14},
{id:'xbow',name:'FIELD CROSSBOW',category:'Special',mag:1,damage:100,delay:.8,reload:1.8,cost:null,level:1,range:35}];
export const DIFFICULTIES={Story:{damage:.65,pace:.85,ammo:72},Normal:{damage:1,pace:1,ammo:60},Hardcore:{damage:1.45,pace:1.18,ammo:42},Nightmare:{damage:1.9,pace:1.35,ammo:30}};
export const DEFAULT_APPEARANCE={body:'Male',skin:'Warm',hair:'Crew cut',hairColor:'Dark',beard:'Stubble',outfit:'Field jacket',pants:'Cargo',accessory:'None'};
// Remember each body's selected hairstyle so switching models is reversible.
export function switchSurvivorBody(save,body){
 if(!['Male','Female'].includes(body)||save.appearance.body===body)return;
 const old=save.appearance.body,profiles=save.bodyProfiles??={};
 profiles[old]={hair:save.appearance.hair,beard:save.appearance.beard};
 const preferred=profiles[body]||{hair:body==='Female'?'Long':'Crew cut',beard:body==='Female'?'None':'Stubble'};
 Object.assign(save.appearance,preferred,{body});
 if(body==='Female')save.appearance.beard='None';
}
export const defaultSave=()=>({appearance:{...DEFAULT_APPEARANCE},stars:0,missions:{},owned:['m17'],equipped:'m17',unlocked:1,settings:{difficulty:'Normal',sensitivity:1,fov:77,quality:'High',motionBlur:'Off',depthFocus:'Subtle',fpsDisplay:'Off',volume:.75,infectedVolume:.75},stats:{kills:0,completed:0}});
export function awardStars(save,level,earned){if(!earned.includes('escape')||level<1||level>15)return 0;const old=save.missions[level]||[];const union=[...new Set([...old,...earned.filter(x=>['escape','eliminate','survive','scavenge','intel'].includes(x))])];const n=union.length-old.length;save.stars+=n;save.missions[level]=union;save.unlocked=Math.max(save.unlocked,Math.min(15,level+1));return n}
export function buyWeapon(save,id){let w=WEAPONS.find(w=>w.id===id);if(!w||w.cost===null||save.owned.includes(id)||w.level>save.unlocked||w.cost>save.stars)return false;save.stars-=w.cost;save.owned.push(id);return true}
