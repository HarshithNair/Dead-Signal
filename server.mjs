import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {createRequire} from 'node:module';
import {createWorld,addPlayer,setInput,step,snapshot} from './public/src/simulation.js';
const require=createRequire(import.meta.url),WebSocket=require('./vendor/ws'),root=path.join(path.dirname(fileURLToPath(import.meta.url)),'public');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.mp3':'audio/mpeg','.wav':'audio/wav','.json':'application/json'};
const server=http.createServer(async(req,res)=>{try{let url=new URL(req.url,'http://localhost'),p=path.resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!p.startsWith(root+path.sep))throw Error('path');let s=await stat(p);if(!s.isFile())throw Error('file');res.writeHead(200,{'Content-Type':mime[path.extname(p)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(await readFile(p))}catch{res.writeHead(404);res.end('Not found')}});
const wss=new WebSocket.Server({server,maxPayload:8192,perMessageDeflate:false});const rooms=new Map();
const send=(ws,msg)=>{if(ws.readyState===1)ws.send(JSON.stringify(msg))};
function broadcast(room,msg){for(let ws of room.clients.values())send(ws,msg)}
function lobby(room){broadcast(room,{type:'lobby',code:room.code,host:room.host,players:Object.values(room.world.players).map(({id,name,connected})=>({id,name,connected,ready:room.ready.has(id)})),started:room.world.started,level:room.world.level,public:room.public})}
function clean(ws){let r=rooms.get(ws.room);if(r&&r.clients.get(ws.pid)===ws){r.clients.delete(ws.pid);let p=r.world.players[ws.pid];if(p){p.connected=false;p.input={}}r.ready.delete(ws.pid);if(!r.world.started&&r.host===ws.pid){r.host=[...r.clients.keys()][0]||r.host}r.last=Date.now();lobby(r)}}
const code=()=>randomBytes(3).toString('hex').toUpperCase(),uid=()=>randomBytes(12).toString('hex');
wss.on('connection',ws=>{ws.on('error',()=>{});ws.on('close',()=>clean(ws));ws.on('message',raw=>{let m;try{m=JSON.parse(raw)}catch{return}if(!m||typeof m!=='object')return;
 if(m.type==='host'||m.type==='join'||m.type==='match'||m.type==='resume'){clean(ws);let room,id;
 if(m.type==='host'||m.type==='match'){if(m.type==='match')room=[...rooms.values()].find(r=>r.public&&!r.world.started&&r.world.level===(Number.isInteger(m.level)&&m.level>=1&&m.level<=15?m.level:1)&&Object.keys(r.world.players).length<4);if(!room){let c=code();room={code:c,world:createWorld(m.difficulty,Date.now(),m.level),clients:new Map(),tokens:new Map(),ready:new Set(),host:null,public:m.type==='match',last:Date.now()};rooms.set(c,room)}}
 else room=rooms.get(String(m.code||'').toUpperCase());
 if(!room)return send(ws,{type:'error',message:'Room not found.'});
 if(m.type==='resume'){id=[...room.tokens.entries()].find(([id,token])=>token===m.token)?.[0];if(!id)return send(ws,{type:'error',message:'Reconnection token invalid.'});let p=room.world.players[id];if(!p)return;let prev=room.clients.get(id);if(prev&&prev!==ws)prev.close();p.connected=true;p.input={}}
 else{if(room.world.started)return send(ws,{type:'error',message:'Mission is already underway.'});if(Object.keys(room.world.players).length>=4)return send(ws,{type:'error',message:'Room is full.'});id=uid();let appearance={};for(let k of ['body','skin','hair','hairColor','beard','outfit','pants','accessory'])if(typeof m.appearance?.[k]==='string')appearance[k]=m.appearance[k].slice(0,25);addPlayer(room.world,id,appearance,m.name||'Survivor');room.tokens.set(id,uid());if(!room.host)room.host=id}
 ws.pid=id;ws.room=room.code;room.clients.set(id,ws);send(ws,{type:'joined',id,code:room.code,token:room.tokens.get(id),started:room.world.started,snapshot:snapshot(room.world)});lobby(room);return}
 let room=rooms.get(ws.room);if(!room||!ws.pid||room.clients.get(ws.pid)!==ws)return;
 if(m.type==='ready'&&!room.world.started){if(room.ready.has(ws.pid))room.ready.delete(ws.pid);else room.ready.add(ws.pid);lobby(room)}
 if(m.type==='start'&&!room.world.started&&room.host===ws.pid){let active=[...room.clients.keys()];if(active.length<2||!active.every(id=>room.ready.has(id)))return send(ws,{type:'error',message:'At least two connected, ready players are required.'});room.world.started=true;broadcast(room,{type:'start',snapshot:snapshot(room.world)})}
 if(m.type==='input'&&room.world.started)setInput(room.world,ws.pid,m.input);
 if(m.type==='leave'){clean(ws);ws.room=null;ws.pid=null}
 })});
const timer=setInterval(()=>{for(let [c,r] of rooms){if(!r.clients.size&&Date.now()-r.last>120000){rooms.delete(c);continue}if(r.world.started){step(r.world,.05);broadcast(r,{type:'state',snapshot:snapshot(r.world)})}}},50);
server.on('close',()=>{clearInterval(timer);wss.close()});
const port=Number(process.env.PORT)||4173;server.listen(port,'0.0.0.0',()=>console.log('DEAD SIGNAL server: http://localhost:'+port));
