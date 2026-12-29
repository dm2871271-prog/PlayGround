import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';

const ROOT = resolve(process.env.STATIC_DIR || 'dist');
const PORT = Number(process.env.PORT || 3000);
const MAX_PLAYERS = 50;
const MIME = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml' };
const http = createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const requested = pathname === '/' ? '/index.html' : pathname;
  const file = resolve(ROOT, `.${requested}`);
  if (!file.startsWith(ROOT + sep) && file !== resolve(ROOT, 'index.html')) { res.writeHead(403).end('Forbidden'); return; }
  try { const data = await readFile(file); res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control':'no-cache' }); res.end(data); }
  catch { res.writeHead(404).end('Not found'); }
});
const wss = new WebSocketServer({ server: http, maxPayload: 2048, perMessageDeflate: false });
const players = new Map();
const bots = Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => { const a = i / 49 * Math.PI * 2, r = 28 + (i * 17) % 46; return { id:`delta-bot-${i}`, name:`Delta_${String(i+1).padStart(2,'0')}`, x:Math.cos(a)*r, z:Math.sin(a)*r, hp:100, alive:true, phase:i*.91, speed:1.2+(i%5)*.24, lastFire:0 }; });
const id = () => Math.random().toString(36).slice(2, 10);
const send = (ws, data) => { if (ws.readyState === 1) ws.send(JSON.stringify(data)); };
function aliveCount() { return bots.filter(b=>b.alive).length + [...players.values()].filter(p=>p.hp>0).length; }
function playersState(self) { return [...players.values()].filter(p=>p.hp>0).map(p=>({id:p.id,name:p.name,x:p.x,z:p.z,hp:p.hp,rotation:p.rotation})).concat(bots.filter(b=>b.alive).map(b=>({id:b.id,name:b.name,x:b.x,z:b.z,hp:b.hp}))); }
function broadcast(){const state=playersState();for(const p of players.values())send(p.ws,{type:'state',self:p.id,alive:aliveCount(),players:players.size,playersState:state});}
function validNumber(n, min, max){return Number.isFinite(n)&&n>=min&&n<=max}
function fire(p, direction){const now=Date.now();if(now-p.lastFire<145||p.hp<=0)return;p.lastFire=now;let dx=Number(direction?.x),dz=Number(direction?.z),len=Math.hypot(dx,dz);if(!Number.isFinite(len)||len<.2)return;dx/=len;dz/=len;let target=null,best=34;for(const entity of [...bots.filter(b=>b.alive),...players.values()].filter(t=>t!==p&&t.hp>0)){const vx=entity.x-p.x,vz=entity.z-p.z,along=vx*dx+vz*dz;if(along<1||along>35)continue;const cross=Math.abs(vx*dz-vz*dx);if(cross<2.6&&along<best){best=along;target=entity}}if(target){target.hp=Math.max(0,target.hp-34);if(target.hp===0)target.alive=false;send(p.ws,{type:'hit',target:target.id,hp:target.hp})}}
wss.on('connection',(ws)=>{
  let player=null; ws.on('message',(raw)=>{let msg;try{msg=JSON.parse(raw.toString())}catch{return}if(!msg||typeof msg!=='object')return;
    if(msg.type==='join'&&!player){if(players.size>=MAX_PLAYERS){send(ws,{type:'full',message:'Match is full'});ws.close(1008,'Match full');return}player={id:id(),name:typeof msg.name==='string'?msg.name.slice(0,20):'Runner',x:(Math.random()-.5)*24,z:(Math.random()-.5)*24,hp:100,rotation:0,lastUpdate:Date.now(),lastFire:0,ws};players.set(player.id,player);send(ws,{type:'welcome',self:player.id,players:players.size,alive:aliveCount(),map:'delta-island'});broadcast();return}
    if(!player)return;
    if(msg.type==='move'&&validNumber(msg.x,-110,110)&&validNumber(msg.z,-110,110)&&validNumber(msg.rotation,-Math.PI*100,Math.PI*100)){const now=Date.now(),dt=Math.min(.12,Math.max(.01,(now-player.lastUpdate)/1000)),dx=msg.x-player.x,dz=msg.z-player.z,max=14*dt+.9;if(Math.hypot(dx,dz)>max)return;player.x=Math.max(-98,Math.min(98,msg.x));player.z=Math.max(-98,Math.min(98,msg.z));player.rotation=msg.rotation;player.lastUpdate=now}
    else if(msg.type==='fire')fire(player,msg.direction);
  });
  ws.on('close',()=>{if(player){players.delete(player.id);broadcast()}});
});
// Server-owned NPC movement, damage, survival count and match snapshots.
setInterval(()=>{const now=Date.now();for(const b of bots){if(!b.alive)continue;b.phase+=.018;b.x=Math.max(-94,Math.min(94,b.x+Math.cos(b.phase)*b.speed*.05));b.z=Math.max(-94,Math.min(94,b.z+Math.sin(b.phase)*b.speed*.05));if(now-b.lastFire>4200){const target=[...players.values()].find(p=>p.hp>0&&Math.hypot(p.x-b.x,p.z-b.z)<23);if(target){b.lastFire=now;if(Math.random()<.19)target.hp=Math.max(0,target.hp-6)}}}broadcast()},100);
http.listen(PORT,'0.0.0.0',()=>console.log(`FREEFIRE BANGLADESH server listening on http://0.0.0.0:${PORT} · authoritative 50-slot Delta room`));
