import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3001);
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp' };
const server = http.createServer((req,res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/health') { res.writeHead(200, {'content-type':'application/json'}); return res.end(JSON.stringify({ok:true, queued: queuedCount()})); }
  const target = path.resolve(root, 'dist', `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
  if (!target.startsWith(path.resolve(root,'dist'))) { res.writeHead(403); return res.end(); }
  fs.readFile(target, (err,data) => {
    if (err) { fs.readFile(path.join(root,'dist','index.html'), (e,html) => { if(e){res.writeHead(404);return res.end('Build the client with npm run build first.')} res.writeHead(200,{'content-type':'text/html'});res.end(html); }); return; }
    res.writeHead(200, {'content-type':mime[path.extname(target)] || 'application/octet-stream'});res.end(data);
  });
});
const wss = new WebSocketServer({server, path:'/ws', maxPayload:2048});
const clients = new Map();
const modes = ['SOLO','DUO','SQUAD'];
let match = null;
let countdownAt = 0;
const MAX = 50;
const safeName = s => String(s || 'Rookie').replace(/[^\p{L}\p{N}_ -]/gu,'').trim().slice(0,18) || 'Rookie';
function queuedCount(){ return [...clients.values()].filter(p=>p.queued).length; }
function send(ws, data){ if(ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify(data)); }
function lobby(){
  const queue=queuedCount();
  for(const [ws,p] of clients) if(!p.match) send(ws,{type:'queue', count:queue,max:MAX,wait:Math.max(0,Math.ceil((countdownAt-Date.now())/1000)),phase:queue===MAX?'READYING':'SEARCHING'});
}
function snapshot(){
  if(!match)return;
  const players=[...match.players.values()].map(p=>({id:p.id,name:p.name,x:Math.round(p.x),z:Math.round(p.z),hp:p.hp,alive:p.alive,team:p.team}));
  const remaining=Math.max(0,match.zoneEnd-Date.now());
  const radius=Math.max(65,455-(1-remaining/360000)*390);
  const data={type:'state',players,radius:Math.round(radius),remaining:Math.ceil(remaining/1000),startedAt:match.startedAt,feed:match.feed.slice(-4)};
  for(const ws of match.players.keys())send(ws,data);
}
function beginMatch(){
  const members=[...clients.entries()].filter(([,p])=>p.queued);
  if(members.length!==MAX){countdownAt=0;lobby();return;}
  const id=randomUUID(), now=Date.now();
  match={id,startedAt:now,zoneEnd:now+360000,players:new Map(),feed:['AIRBORNE — reach the safe zone'],lastFire:new Map()};
  members.forEach(([ws,p],i)=>{
    p.queued=false;p.match=id;
    const angle=i/MAX*Math.PI*2, radius=330+(i%5)*8;
    const player={id:p.id,name:p.name,x:Math.cos(angle)*radius,z:Math.sin(angle)*radius,hp:100,alive:true,team:p.mode==='SOLO'?i:Math.floor(i/(p.mode==='DUO'?2:4)),mode:p.mode};
    match.players.set(ws,player); send(ws,{type:'started',matchId:id,you:player.id,mode:p.mode});
  });
  countdownAt=0; lobby(); snapshot();
}
function endMatch(){
  if(!match)return;
  const survivors=[...match.players.values()].filter(p=>p.alive);
  const winner=survivors[0]||null;
  for(const [ws,p] of match.players)send(ws,{type:'ended',winner:winner?.name||'No winner',placement:winner?.id===p.id?1:50-survivors.length+1});
  match=null;setTimeout(lobby,80);
}
function broadcastFeed(text){if(match){match.feed.push(text);match.feed=match.feed.slice(-8)}}
function handle(ws,msg){
  const p=clients.get(ws); if(!p||!msg||typeof msg!=='object')return;
  if(msg.type==='join'){
    if(p.id)return;
    p.id=randomUUID();p.name=safeName(msg.name);p.mode=modes.includes(msg.mode)?msg.mode:'SOLO';
    send(ws,{type:'identity',id:p.id,name:p.name});
    send(ws,{type:'friends',friends:[]});
    lobby();return;
  }
  if(msg.type==='matchmake'){
    if(!p.id||p.match)return;
    p.mode=modes.includes(msg.mode)?msg.mode:'SOLO';p.queued=true;
    if(queuedCount()===MAX&&!countdownAt)countdownAt=Date.now()+10000;
    lobby();return;
  }
  if(msg.type==='cancel'){p.queued=false;if(queuedCount()<MAX)countdownAt=0;lobby();return;}
  if(!p.match||!match)return;
  const actor=match.players.get(ws); if(!actor||!actor.alive)return;
  if(msg.type==='move'){
    const x=Math.max(-480,Math.min(480,Number(msg.x)||0)),z=Math.max(-480,Math.min(480,Number(msg.z)||0));
    const dx=x-actor.x,dz=z-actor.z,dist=Math.hypot(dx,dz),max=13;
    if(dist>max){actor.x+=dx/dist*max;actor.z+=dz/dist*max}else{actor.x=x;actor.z=z}
  }
  if(msg.type==='fire'){
    const last=match.lastFire.get(ws)||0;if(Date.now()-last<450)return;match.lastFire.set(ws,Date.now());
    let target=null,nearest=95;
    for(const [other,enemy] of match.players){if(other===ws||!enemy.alive||enemy.team===actor.team)continue;const d=Math.hypot(enemy.x-actor.x,enemy.z-actor.z);if(d<nearest){nearest=d;target=enemy}}
    if(target){target.hp=Math.max(0,target.hp-34);if(!target.hp){target.alive=false;broadcastFeed(`${actor.name} eliminated ${target.name}`)} }
  }
  if(msg.type==='loot'){
    if(Math.hypot(actor.x,actor.z)<110)actor.hp=Math.min(100,actor.hp+25);
  }
}
wss.on('connection',ws=>{
  clients.set(ws,{id:null,name:'',mode:'SOLO',queued:false,match:null});
  ws.on('message',raw=>{try{handle(ws,JSON.parse(raw.toString()))}catch{send(ws,{type:'error',message:'Invalid request'})}});
  ws.on('close',()=>{
    const p=clients.get(ws);if(p?.match&&match){const leaver=match.players.get(ws);if(leaver){leaver.alive=false;broadcastFeed(`${leaver.name} disconnected`);match.players.delete(ws);if([...match.players.values()].filter(a=>a.alive).length<=1)endMatch()}}
    clients.delete(ws);if(queuedCount()<MAX)countdownAt=0;lobby();
  });
});
setInterval(()=>{
  if(countdownAt&&Date.now()>=countdownAt)beginMatch();
  if(match){
    const elapsed=Date.now()-match.startedAt, radius=Math.max(65,455-(Math.min(elapsed,360000)/360000)*390);
    for(const p of match.players.values())if(p.alive&&Date.now()%4000<1000&&Math.hypot(p.x,p.z)>radius){p.hp=Math.max(0,p.hp-3);if(!p.hp){p.alive=false;broadcastFeed(`${p.name} lost in the storm`)}}
    if(elapsed>=360000||[...match.players.values()].filter(p=>p.alive).length<=1)endMatch();else snapshot();
  }else lobby();
},1000);
server.listen(port,'0.0.0.0',()=>console.log(`Free Fire Bangladesh server listening on :${port}`));
