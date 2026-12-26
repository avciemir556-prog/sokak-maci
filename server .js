'use strict';
// Sokak Maçı sunucusu - bağımlılık yok, sadece Node.js 18+
const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const {makeSim,BOTS}=require('./sim.js');
const PORT=+process.env.PORT||8080,DATA=path.join(process.env.DATA_DIR||__dirname,'data.json');
const WAIT_CASUAL=+process.env.WAIT_CASUAL||10,WAIT_RANKED=+process.env.WAIT_RANKED||30;

/* ---- veri ---- */
let db={users:{}};
if(fs.existsSync(DATA))db=JSON.parse(fs.readFileSync(DATA,'utf8')); // bozuksa bilerek çök: üzerine yazma
let saveT=null;
function saveNow(){saveT=null;fs.writeFileSync(DATA+'.tmp',JSON.stringify(db));fs.renameSync(DATA+'.tmp',DATA);}
function save(){if(!saveT)saveT=setTimeout(saveNow,500);}
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{saveNow();process.exit(0);});
const has=u=>Object.prototype.hasOwnProperty.call(db.users,u);
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const scrypt=(pw,salt)=>new Promise((ok,no)=>crypto.scrypt(pw,salt,32,(e,k)=>e?no(e):ok(k.toString('hex'))));

/* ---- websocket ---- */
function frame(op,buf){const n=buf.length;let h;if(n<126)h=Buffer.from([0x80|op,n]);else if(n<65536){h=Buffer.alloc(4);h[0]=0x80|op;h[1]=126;h.writeUInt16BE(n,2);}else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeBigUInt64BE(BigInt(n),2);}return Buffer.concat([h,buf]);}
const server=http.createServer((q,r)=>{r.writeHead(200,{'content-type':'text/plain; charset=utf-8'});r.end('Sokak Maçı sunucusu çalışıyor. Çevrimiçi: '+online.size+'\n');});
server.on('upgrade',(req,sock)=>{
  const key=req.headers['sec-websocket-key'];if(!key)return sock.destroy();
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')+'\r\n\r\n');
  sock.setNoDelay(true);
  const c={sock,user:null,buf:Buffer.alloc(0),alive:Date.now(),msgs:0,auths:0,busy:false,
    send(o){if(!sock.destroyed&&sock.writableLength<1<<20)sock.write(frame(1,Buffer.from(JSON.stringify(o))));}};
  conns.add(c);
  sock.on('data',d=>{
    c.buf=Buffer.concat([c.buf,d]);c.alive=Date.now();
    while(c.buf.length>=2){
      const fin=c.buf[0]&0x80,op=c.buf[0]&15,masked=c.buf[1]&0x80;let n=c.buf[1]&127,o=2;
      if(n===126){if(c.buf.length<4)return;n=c.buf.readUInt16BE(2);o=4;}else if(n===127)return sock.destroy();
      if(!masked||!fin||n>4096)return sock.destroy();
      if(c.buf.length<o+4+n)return;
      const mask=c.buf.subarray(o,o+4),pl=Buffer.from(c.buf.subarray(o+4,o+4+n));for(let i=0;i<n;i++)pl[i]^=mask[i&3];
      c.buf=c.buf.subarray(o+4+n);
      if(op===8)return sock.end(frame(8,Buffer.alloc(0)));
      if(op===9){sock.write(frame(10,pl));continue;}
      if(op!==1)continue;
      if(++c.msgs>120)return sock.destroy(); // saniyede 120 mesaj sınırı
      let m;try{m=JSON.parse(pl.toString());}catch(e){continue;}
      if(m&&typeof m.t==='string')handle(c,m).catch(e=>console.error(e));
    }
  });
  sock.on('error',()=>{});sock.on('close',()=>drop(c));
});
setInterval(()=>{for(const c of conns){c.msgs=0;if(Date.now()-c.alive>30000)c.sock.destroy();}},1000);

/* ---- oturum ve arkadaşlar ---- */
const conns=new Set(),online=new Map();
const tier=r=>r<1100?'Bronz':r<1250?'Gümüş':r<1400?'Altın':r<1600?'Platin':'Elmas';
const pub=u=>{const d=db.users[u];return{u,name:d.name,no:d.no,rating:d.rating,tier:tier(d.rating),w:d.w,l:d.l,d:d.d,goals:d.goals};};
const status=u=>{const c=online.get(u);return !c?'off':c.match?'match':'on';};
function sendMe(u){const c=online.get(u);if(!c)return;const d=db.users[u];
  c.send({t:'me',me:pub(u),friends:d.friends.map(f=>({...pub(f),status:status(f)})),requests:d.requests.map(pub),
    party:c.party?c.party.members.map(m=>({...pub(m),leader:m===c.party.members[0]})):[]});}
function tellFriends(u){for(const f of db.users[u].friends)sendMe(f);}
function login(c,u){
  const old=online.get(u);if(old&&old!==c){old.send({t:'err',m:'Hesabına başka cihazdan girildi',fatal:true});drop(old);old.user=null;old.sock.end();}
  c.user=u;online.set(u,c);
  const token=crypto.randomBytes(24).toString('hex'),d=db.users[u];d.tokens=[...(d.tokens||[]).slice(-2),sha(token)];save();
  c.send({t:'auth',token,u});sendMe(u);tellFriends(u);
}
function leaveParty(c){const p=c.party;if(!p)return;c.party=null;unqueue(c.user);p.members=p.members.filter(m=>m!==c.user);
  if(p.members.length<2){for(const m of p.members){const o=online.get(m);if(o){unqueue(m);o.party=null;sendMe(m);}}}else{for(const m of p.members){unqueue(m);sendMe(m);}}sendMe(c.user);}
function drop(c){
  conns.delete(c);const u=c.user;if(!u||online.get(u)!==c)return;
  if(c.match)c.match.leave(u);
  unqueue(u);leaveParty(c);online.delete(u);tellFriends(u);
}

/* ---- eşleştirme ---- */
let queue=[]; // {members:[u], ranked, since, rating}
function unqueue(u){queue=queue.filter(e=>{if(!e.members.includes(u))return true;for(const m of e.members){const c=online.get(m);if(c)c.send({t:'queue',on:false});}return false;});}
function matchmake(){
  for(const ranked of [true,false]){
    const list=queue.filter(e=>e.ranked===ranked).sort((a,b)=>a.since-b.since);if(!list.length)continue;
    const first=list[0],age=(Date.now()-first.since)/1000;
    const teams=[[],[]],used=[];
    for(const e of list){
      if(ranked&&Math.abs(e.rating-first.rating)>150+age*10)continue;
      const order=teams[0].length<=teams[1].length?[0,1]:[1,0];
      const k=order.find(i=>teams[i].length+e.members.length<=3);if(k===undefined)continue;
      teams[k].push(...e.members);used.push(e);
    }
    const full=teams[0].length===3&&teams[1].length===3;
    // dereceli: iki takımda da en az bir gerçek oyuncu şart
    const ready=full||(ranked?age>=WAIT_RANKED&&teams[0].length&&teams[1].length:age>=WAIT_CASUAL);
    if(ready){queue=queue.filter(e=>!used.includes(e));new Match(teams,ranked);}
    for(const e of queue)if(e.ranked===ranked)for(const m of e.members){const c=online.get(m);if(c)c.send({t:'queue',on:true,ranked,n:list.reduce((s,x)=>s+x.members.length,0),sec:Math.round((Date.now()-e.since)/1000)});}
  }
}
setInterval(matchmake,1000);

/* ---- maç ---- */
const r2=v=>Math.round(v*100)/100;
class Match{
  constructor(teams,ranked){
    this.ranked=ranked;const bots=[...BOTS].sort(()=>Math.random()-.5);
    const roster=[],users=[];
    for(let t=0;t<2;t++){const h=[...teams[t]].sort(()=>Math.random()-.5);for(let k=0;k<3;k++){const u=h[k];users.push(u||null);
      roster.push(u?{name:db.users[u].name,no:db.users[u].no,human:true}:{name:bots.pop()+' (bot)',no:2+Math.random()*97|0});}}
    this.users=users;this.sim=makeSim(roster,1);this.left=new Set();
    this.rating=[0,1].map(t=>{const h=teams[t].map(u=>db.users[u].rating);return h.reduce((a,b)=>a+b,0)/h.length||1000;});
    users.forEach((u,i)=>{const c=u&&online.get(u);if(!c)return;c.match=this;
      c.send({t:'start',you:i,ranked,roster:this.sim.players.map(p=>({name:p.name,no:p.no,role:p.role,team:p.team,human:p.human}))});tellFriends(u);});
    this.tick=0;this.last=Date.now();this.acc=0;this.timer=setInterval(()=>this.run(),1000/60);
  }
  run(){
    const now=Date.now();this.acc+=Math.min(.25,(now-this.last)/1000);this.last=now;
    while(this.acc>=1/90){this.acc-=1/90;this.sim.step(1/90);if(this.sim.state==='end')break;}
    if(this.sim.state==='end')return this.finish();
    if(++this.tick%2)return;
    const s=this.sim,b=s.ball;
    this.broadcast({t:'s',st:s.state,sT:r2(s.stateT),c:r2(s.clock),g:s.golden,sc:s.score,gi:s.goalInfo,
      b:[r2(b.x),r2(b.y),r2(b.z),r2(b.vx),r2(b.vy),r2(b.vz),s.players.indexOf(b.owner)],
      p:s.players.map(p=>[r2(p.x),r2(p.z),r2(p.vx),r2(p.vz),r2(p.face),r2(p.slide),r2(p.stun),r2(p.dive),p.diveDir,r2(p.diveH),r2(p.kick),r2(p.stam),p.tired?1:0,r2(p.call),r2(p.end)]),
      e:s.events.splice(0)});
  }
  broadcast(o){for(const u of this.users){const c=u&&!this.left.has(u)&&online.get(u);if(c&&c.match===this)c.send(o);}}
  leave(u){
    const i=this.users.indexOf(u);if(i<0||this.left.has(u))return;this.left.add(u);
    this.sim.players[i].human=false; // yerine bot geçer
    const d=db.users[u];if(this.ranked){d.rating=Math.max(0,d.rating-30);d.l++;save();}
    const c=online.get(u);if(c)c.match=null;
    if(this.users.every(x=>!x||this.left.has(x)))clearInterval(this.timer);
  }
  finish(){
    clearInterval(this.timer);const s=this.sim;
    this.users.forEach((u,i)=>{if(!u||this.left.has(u))return;const d=db.users[u],p=s.players[i],t=p.team;
      const res=s.score[t]>s.score[1-t]?1:s.score[t]<s.score[1-t]?0:.5;
      let delta=0;if(this.ranked){const exp=1/(1+10**((this.rating[1-t]-this.rating[t])/400));delta=Math.round(32*(res-exp));d.rating=Math.max(0,d.rating+delta);}
      if(res===1)d.w++;else if(res===0)d.l++;else d.d++;d.goals+=p.goals;
      const c=online.get(u);if(c){c.match=null;c.send({t:'end',score:s.score,stats:s.stats,delta,ranked:this.ranked,goals:p.goals,assists:p.assists});}});
    save();for(const u of this.users)if(u&&online.has(u)){sendMe(u);tellFriends(u);}
  }
}

/* ---- mesajlar ---- */
async function handle(c,m){
  const err=x=>c.send({t:'err',m:x});
  if(m.t==='ping')return c.send({t:'pong'});
  if(m.t==='register'||m.t==='login'){
    if(c.user||c.busy)return;if(++c.auths>8)return c.sock.destroy();
    const u=String(m.u||'').toLowerCase().trim(),pw=String(m.p||'');
    if(!/^[a-z0-9][a-z0-9_]{2,15}$/.test(u))return err('Kullanıcı adı 3-16 karakter: a-z, 0-9, _');
    if(pw.length<6||pw.length>64)return err('Şifre en az 6 karakter olmalı');
    c.busy=true;
    try{
      if(m.t==='register'){
        if(has(u))return err('Bu kullanıcı adı alınmış');
        const salt=crypto.randomBytes(16).toString('hex'),hash=await scrypt(pw,salt);
        if(has(u))return err('Bu kullanıcı adı alınmış');
        db.users[u]={salt,hash,name:u.slice(0,12),no:10,rating:1000,w:0,l:0,d:0,goals:0,friends:[],requests:[],tokens:[]};save();
      }else{
        const d=has(u)&&db.users[u];
        if(!d||await scrypt(pw,d.salt)!==d.hash)return err('Kullanıcı adı veya şifre yanlış');
      }
      if(!c.sock.destroyed)login(c,u);
    }finally{c.busy=false;}
    return;
  }
  if(m.t==='token'){const u=String(m.u||'');if(!c.user&&has(u)&&(db.users[u].tokens||[]).includes(sha(String(m.token))))return login(c,u);return c.send({t:'badtoken'});}
  const u=c.user;if(!u)return;const d=db.users[u],match=c.match;
  if(m.t==='in'){if(!match)return;const p=match.sim.players[match.users.indexOf(u)];const x=+m.x||0,z=+m.z||0;p.input={mx:Math.max(-1,Math.min(1,x)),mz:Math.max(-1,Math.min(1,z)),sprint:!!m.s,charging:!!m.c};return;}
  if(m.t==='act'){if(match)match.sim.action(match.users.indexOf(u),m.a,m.pow,m.dir);return;}
  if(m.t==='leave'){if(match){match.leave(u);sendMe(u);tellFriends(u);}return;}
  const other=String(m.u||'').toLowerCase().trim();
  switch(m.t){
    case 'profile':{const name=String(m.name||'').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,12),no=m.no|0;
      if(!name||no<1||no>99)return err('İsim gerekli, forma numarası 1-99');d.name=name;d.no=no;save();sendMe(u);tellFriends(u);c.send({t:'ok',m:'Profil kaydedildi'});break;}
    case 'add':{if(!has(other)||other===u)return err('Oyuncu bulunamadı');const o=db.users[other];
      if(d.friends.includes(other))return err('Zaten arkadaşsınız');
      if(d.requests.includes(other))return handle(c,{t:'accept',u:other});
      if(o.requests.length>=50||d.friends.length>=100)return err('Liste dolu');
      if(!o.requests.includes(u))o.requests.push(u);save();sendMe(other);c.send({t:'ok',m:'İstek gönderildi'});break;}
    case 'accept':{if(!d.requests.includes(other))return;d.requests=d.requests.filter(x=>x!==other);const o=db.users[other];o.requests=o.requests.filter(x=>x!==u);
      d.friends.push(other);o.friends.push(u);save();sendMe(u);sendMe(other);break;}
    case 'reject':d.requests=d.requests.filter(x=>x!==other);save();sendMe(u);break;
    case 'remove':{if(!d.friends.includes(other))return;d.friends=d.friends.filter(x=>x!==other);db.users[other].friends=db.users[other].friends.filter(x=>x!==u);save();sendMe(u);sendMe(other);break;}
    case 'invite':{const o=online.get(other);if(!d.friends.includes(other)||!o||o.match)return err('Oyuncu şu an müsait değil');
      if(c.party&&(c.party.members[0]!==u||c.party.members.length>=3))return err('Sadece lider davet eder (en fazla 3 kişi)');
      (o.invites||(o.invites=new Set())).add(u);o.send({t:'invite',from:pub(u)});c.send({t:'ok',m:'Davet gönderildi'});break;}
    case 'join':{const o=online.get(other);if(!c.invites||!c.invites.has(other)||!o||match||o.match)return err('Davet geçersiz');
      c.invites.delete(other);if(o.party&&(o.party.members[0]!==other||o.party.members.length>=3))return err('Parti dolu');
      unqueue(u);unqueue(other);leaveParty(c);const p=o.party||(o.party={members:[other]});p.members.push(u);c.party=p;for(const x of p.members)sendMe(x);break;}
    case 'unparty':leaveParty(c);break;
    case 'queue':{if(match)return;if(c.party&&c.party.members[0]!==u)return err('Maçı parti lideri arar');
      const members=c.party?[...c.party.members]:[u];unqueue(u);
      queue.push({members,ranked:!!m.ranked,since:Date.now(),rating:members.reduce((s,x)=>s+db.users[x].rating,0)/members.length});
      for(const x of members){const o=online.get(x);if(o)o.send({t:'queue',on:true,ranked:!!m.ranked,n:members.length,sec:0});}break;}
    case 'cancel':unqueue(u);break;
    case 'top':c.send({t:'top',list:Object.keys(db.users).sort((a,b)=>db.users[b].rating-db.users[a].rating).slice(0,20).map(pub)});break;
  }
}
server.listen(PORT,()=>console.log('Sunucu hazır, port '+PORT));
