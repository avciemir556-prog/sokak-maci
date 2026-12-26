'use strict';
// Sokak Maçı sunucusu - bağımlılık yok, sadece Node.js 18+
const http=require('http'),crypto=require('crypto'),fs=require('fs'),path=require('path');
const {makeSim,BOTS}=(()=>{
const GD=1.6,WALL=3.2,BR=0.17;
const PITCH=[{HW:24,HL:38,GW:3.2,GH:2.5,BW:13,BD:14,PSPOT:11},{HW:11,HL:16,GW:1.25,GH:1.15,BW:0,BD:0,PSPOT:8}];
let HW,HL,GW,GH,BW,BD,PSPOT;
function setPitch(m){({HW,HL,GW,GH,BW,BD,PSPOT}=PITCH[m?1:0]);}
setPitch(0);
const clamp=(v,a,b)=>v<a?a:v>b?b:v,hyp=Math.hypot,rnd=(a,b)=>a+Math.random()*(b-a);
const angd=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const DIFF=[{n:'KOLAY',spd:.9,react:.4,err:.17,keep:.7,press:.55},{n:'NORMAL',spd:.96,react:.25,err:.1,keep:.88,press:.75},{n:'ZOR',spd:1.04,react:.12,err:.045,keep:1,press:1}];
const BOTS=['Arda','Emre','Kerem','Mert','Yusuf','Can'];
// roster: 6 entries {name,no,human}; 0-2 = team 0, 3-5 = team 1. Keeper of each team is random.
const SKILLS=[{n:'Gökkuşağı',dur:.5,flick:true},{n:'Sombrero',dur:.45,flick:true},{n:'Elastico',dur:.55},{n:'Rulet',dur:.6},{n:'Makas',dur:.55}];
function makeSim(roster,diff,mode){
mode=mode?1:0;const {HW,HL,GW,GH,BW,BD,PSPOT}=PITCH[mode],N=roster.length;
let set=null,setKick=null,winner=-1;
let score=[0,0],clock=mode?120:240,golden=false,state='ready',stateT=2.5,time=0,lastTouch=null,prevTouch=null,goalFor=0,goalInfo=null;
const stats={shots:[0,0],saves:[0,0],poss:[0,0],fouls:[0,0]},events=[];
const fx=(n,v)=>{if(events.length<40)events.push([n,Math.round((v||0)*100)/100]);};
const gk=[Math.random()*3|0,Math.random()*3|0];
const players=roster.map((r,i)=>{const team=i<N/2?0:1,k=i%3,role=mode?1:k===gk[team]?0:(k===(gk[team]+1)%3?1:2);
  return{team,role,skills:(r.skills&&r.skills.length===2?r.skills:[Math.random()*5|0,Math.random()*5|0]).map(x=>clamp(x|0,0,4)),trick:0,trickT:0,trickD:1,trickCool:0,tdir:0,tside:1,won:false,fouled:false,human:!!r.human,look:r.look||null,name:r.name,no:r.no,input:{mx:0,mz:0,sprint:false,charging:false},goals:0,assists:0,x:0,z:0,y:0,vx:0,vz:0,face:team?Math.PI:0,phase:Math.random()*6,stam:1,end:1,slide:0,stun:0,dive:0,diveDir:0,diveH:0,kick:0,touchT:0,cool:0,think:rnd(0,.3),tx:0,tz:0,wantSprint:false,hold:0,call:0};});
const ball={x:0,y:BR,z:0,vx:0,vy:0,vz:0,sp:0,owner:null,rot:0};
function kickoff(team){
  Object.assign(ball,{x:0,y:BR,z:0,vx:0,vy:0,vz:0,sp:0,owner:null});
  for(const p of players){const s=p.team?-1:1;p.vx=p.vz=0;p.slide=p.stun=p.dive=p.kick=p.cool=p.hold=p.call=0;p.end=Math.min(1,p.end+.12);p.stam=p.end;p.tired=false;p.trickT=0;p.face=p.team?Math.PI:0;
    if(p.role===0){p.x=0;p.z=-s*(HL-1.2);}else if(p.role===1){p.x=p.team===team?0:-5*s;p.z=-s*(p.team===team?.9:10);}else{p.x=11*s;p.z=-s*12;}}
  state='ready';stateT=1.6;
}
const inBox=(team,x,z)=>Math.abs(x)<BW&&Math.abs(z-(team?HL:-HL))<BD;
const isGK=p=>p.role===0&&inBox(p.team,p.x,p.z);
/* ---------- eylemler ---------- */
const canAct=p=>p.stun<=0&&p.slide<=0&&p.dive<=0;
function reachable(p,r,h){return hyp(ball.x-p.x,ball.z-p.z)<r&&ball.y<h&&(!ball.owner||ball.owner===p);}
function touch(p){if(lastTouch!==p){prevTouch=lastTouch;lastTouch=p;}}
function launch(p,vx,vy,vz,spin){touch(p);ball.owner=null;ball.vx=vx;ball.vy=vy;ball.vz=vz;ball.sp=spin||0;p.cool=.35;p.kick=.28;p.face=Math.atan2(vx,vz);}
function doShoot(p,pow,dir){
  if(!canAct(p)||!reachable(p,1.6,2.3))return;
  const gz=p.team?-HL:HL,air=ball.y>.6;
  let d=dir||{x:Math.sin(p.face),z:Math.cos(p.face)};
  const toG=Math.atan2(-ball.x,gz-ball.z),aim=Math.atan2(d.x,d.z),off=angd(aim,toG);
  let a=aim,spin=0;const dist=hyp(ball.x,gz-ball.z);
  if(dir&&dir.aim){
    spin=clamp(dir.c||0,-1,1)*1.1;const along=Math.cos(aim)*(gz-ball.z);
    if(along>0){const hx=ball.x+Math.sin(aim)/Math.cos(aim)*(gz-ball.z);if(Math.abs(hx)<GW+2)a=Math.atan2(clamp(hx,-GW+.3,GW-.3)-ball.x,gz-ball.z);}
    a+=spin*.075*Math.min(1,dist/14);}
  else if(Math.abs(off)<1.15){const tx=clamp(off*4.2,-GW+.35,GW-.35);a=Math.atan2(tx-ball.x,gz-ball.z);
    spin=clamp(off,-.8,.8)*(p.human?1.5:.8);a+=spin*.075*Math.min(1,dist/14);}
  const sp=(mode?.62:1)*(18+pow*21)*(.82+.18*Math.min(1,p.stam*2.5))*(air?.9:1);
  let err=p.human?.015:DIFF[diff].err*(p.team?1:.8);
  err*=(1+hyp(p.vx,p.vz)/10+(pow>.9?1.2:0)+(air?.8:0));a+=rnd(-err,err);
  const t=dist/(sp*.88);
  let th=.35+pow*pow*1.9+(pow>.92?1.1:0);
  if(mode)th*=.55;if(setKick==='free')th=mode?.8+pow*.6:1.5+pow*1.1;if(setKick==='penalty')th=.3+pow*pow*1.7+(pow>.92?1.2:0);
  let vy=(th-ball.y)/Math.max(t,.15)+4.9*t;vy=clamp(vy,air?-4:0,9);
  launch(p,Math.sin(a)*sp,vy,Math.cos(a)*sp,spin);
  stats.shots[p.team]++;fx('kick',pow);fx('shake',pow*.5);
}
function pickMate(p,dir){let best=null,bs=-1e9;for(const q of players){if(q.team!==p.team||q===p)continue;
  const dx=q.x-p.x,dz=q.z-p.z,d=hyp(dx,dz)||1;const d0=dir||{x:Math.sin(p.face),z:Math.cos(p.face)};
  let s=((dx*d0.x+dz*d0.z)/d)*3-d*.04-(q.role===0?(dir?0:1.5):0);if(s>bs){bs=s;best=q;}}return best;}
function doPass(p,lob,dir){
  if(!canAct(p)||!reachable(p,1.6,1.8))return;
  const q=pickMate(p,dir);if(!q)return;
  let t=hyp(q.x-ball.x,q.z-ball.z)/14,tx=q.x+q.vx*t,tz=q.z+q.vz*t;
  const dx=tx-ball.x,dz=tz-ball.z,d=hyp(dx,dz)||1;
  const e=p.human?0:DIFF[diff].err*.6,a=Math.atan2(dx,dz)+rnd(-e,e);
  let sp=clamp(6+d*.85,8,32),vy=.6;
  if(lob){const T=clamp(.55+d*.045,.7,1.5);sp=d/T*1.08;vy=4.9*T;}
  launch(p,Math.sin(a)*sp,vy,Math.cos(a)*sp,0);fx('kick',.25);q.receive=1.6;
}
function doLob(p,pow,dir){
  if(!canAct(p)||!reachable(p,1.6,2.0))return;
  if(pow<.3){doPass(p,true,dir);return;}
  const d=dir||{x:Math.sin(p.face),z:Math.cos(p.face)},a=Math.atan2(d.x,d.z),sp=6+pow*11;
  launch(p,Math.sin(a)*sp,4.5+pow*4.5,Math.cos(a)*sp,0);fx('kick',.3);
}
function askPass(me){if(me.call>.6)return;me.call=1.2;fx('call',0);const o=ball.owner;if(o&&o.team===me.team&&o!==me){const dx=me.x-o.x,dz=me.z-o.z,d=hyp(dx,dz)||1;o.askT=.3;o.askDir={x:dx/d,z:dz/d};}}
function doTackle(p,dir){
  if(!canAct(p)||ball.owner===p||p.cool>0)return;
  if(isGK(p)){const sx=p.human&&dir&&Math.abs(dir.x)>.25?Math.sign(dir.x):Math.sign(ball.x-p.x)||1;startDive(p,sx,p.human?clamp(ball.y+.2,.4,1.9):.6);if(p.human)p.vx=sx*7;return;}
  let d=dir;if(!d){const dx=ball.x-p.x,dz=ball.z-p.z,m=hyp(dx,dz)||1;d={x:dx/m,z:dz/m};}
  p.won=false;p.fouled=false;p.face=Math.atan2(d.x,d.z);const sp=Math.max(8.2,hyp(p.vx,p.vz)+2);p.vx=d.x*sp;p.vz=d.z*sp;p.slide=.6;p.stam=Math.max(0,p.stam-.14);fx('slide',0);
}
function startDive(p,dirX,h){p.dive=.75;p.diveDir=dirX;p.diveH=h;const boost=7.2*DIFF[diff].keep;p.vx=dirX*boost*clamp(Math.abs(ball.x-p.x)/1.8,.15,1);p.vz=0;}

/* ---------- yapay zeka ---------- */
function predict(t){return{x:clamp(ball.x+ball.vx*t*.85,-HW,HW),z:clamp(ball.z+ball.vz*t*.85,-HL,HL)};}
function lane(x1,z1,x2,z2,team){let m=9;const dx=x2-x1,dz=z2-z1,L=dx*dx+dz*dz||1;for(const o of players){if(o.team===team)continue;const t=clamp(((o.x-x1)*dx+(o.z-z1)*dz)/L,0,1);m=Math.min(m,hyp(o.x-x1-dx*t,o.z-z1-dz*t));}return m;}
function nearestOpp(p){let m=99;for(const o of players)if(o.team!==p.team)m=Math.min(m,hyp(o.x-p.x,o.z-p.z));return m;}
function ai(p,dt){
  const D=DIFF[diff],s=p.team?-1:1,oppZ=s*HL,ownZ=-s*HL,o=ball.owner;
  p.wantSprint=false;
  if(p.role===0){keeperAI(p,dt);return;}
  if(o===p){
    p.hold+=dt;
    if(!p.human&&!p.askT&&p.trickCool<=0&&nearestOpp(p)<2.4&&Math.random()<dt*1.6){doSkill(p,Math.random()*2|0);return;}
    if(p.askT>0){p.askT-=dt;if(p.askT<=0){doPass(p,true&&false,p.askDir);return;}}
    const dist=hyp(p.x,oppZ-p.z),near=nearestOpp(p);
    p.think-=dt;
    if(p.think<=0){p.think=D.react+rnd(0,.15);
      const open=lane(p.x,p.z,rnd(-1.5,1.5),oppZ,p.team);
      if(dist<(mode?10:27)&&(open>0.9||dist<(mode?5:13))&&Math.abs(p.x)<17){doShoot(p,clamp(dist/(mode?16:30)+rnd(0,.3),.3,.95),{x:(rnd(-1.8,1.8)*GW/3.2-p.x)/dist,z:(oppZ-p.z)/dist});return;}
      let best=null,bs=0;for(const q of players){if(q.team!==p.team||q===p||q.role===0)continue;
        const adv=(q.z-p.z)*s,l=lane(p.x,p.z,q.x,q.z,p.team),sc=(l>1.2?1:-2)+adv*.12+(q.human?.5:0);if(sc>bs){bs=sc;best=q;}}
      if(best&&p.hold>.5&&(near<2.6||bs>1.6)){const dx=best.x-p.x,dz=best.z-p.z,m=hyp(dx,dz);doPass(p,false,{x:dx/m,z:dz/m});return;}
    }
    let dx=-p.x*.35,dz=oppZ-p.z;let m=hyp(dx,dz)||1;dx/=m;dz/=m;
    for(const q of players)if(q.team!==p.team){const ex=p.x-q.x,ez=p.z-q.z,d=hyp(ex,ez);if(d<3.5&&d>.01){dx+=ex/d*(3.5-d)*.5;dz+=ez/d*(3.5-d)*.3;}}
    if(Math.abs(p.x)>HW-2)dx-=Math.sign(p.x)*.8;
    p.tx=p.x+dx*4;p.tz=p.z+dz*4;p.wantSprint=near>4&&p.stam>.35;return;
  }
  p.hold=0;p.think=Math.max(0,p.think-dt);
  const mates=players.filter(q=>q.team===p.team&&q.role!==0);
  const tto=q=>{const b=predict(clamp(hyp(ball.x-q.x,ball.z-q.z)/9,0,1));return hyp(b.x-q.x,b.z-q.z)-(q.human?.8:0);};
  const chaser=mates.reduce((a,b)=>tto(a)<=tto(b)?a:b);
  if(o&&o.team===p.team){
    const side=o.x>0?-1:1;
    if(o.role===0){p.tx=(p.role===1?-13:13);p.tz=ownZ*.25;}
    else{p.tx=side*13+Math.sin(time*.5+p.phase)*2;p.tz=clamp(o.z+s*(p.role===1?5:2.5),-HL+4,HL-4);}
  }else if(chaser===p||p.receive>0){
    const b=predict(clamp(hyp(ball.x-p.x,ball.z-p.z)/10,0,.9));
    if(o){const gx=-o.x,gz=ownZ-o.z,m=hyp(gx,gz)||1;const off=p.team?(1-D.press)*2.4:.5;p.tx=ball.x+gx/m*off+o.vx*.15;p.tz=ball.z+gz/m*off+o.vz*.15;
      const d=hyp(ball.x-p.x,ball.z-p.z);
      const front=Math.sin(o.face)*(p.x-o.x)+Math.cos(o.face)*(p.z-o.z);
      if(d<2.1&&d>.7&&p.think<=0&&(front>.4||Math.random()<.02)){p.think=D.react+1;if(Math.random()<(p.team?D.press*.22:.18))doTackle(p,{x:(ball.x+ball.vx*.15-p.x)/d,z:(ball.z+ball.vz*.15-p.z)/d});}}
    else{p.tx=b.x;p.tz=b.z;
      if(ball.y>.7&&ball.y<2.1&&hyp(ball.x-p.x,ball.z-p.z)<1.3&&Math.abs(oppZ-p.z)<12&&p.cool<=0&&Math.random()<dt*7)doShoot(p,.55,{x:-p.x/20,z:s});}
    p.wantSprint=hyp(p.tx-p.x,p.tz-p.z)>1.8&&p.stam>.2&&(p.team===0||diff>0);
  }else{
    p.tx=clamp(ball.x*.4+(p.role===1?-2.5:2.5),-HW+1.5,HW-1.5);p.tz=clamp((ball.z+ownZ)*.5,-HL+3,HL-3);
    p.wantSprint=(p.z-ball.z)*s>3&&p.stam>.4;
  }
}
function keeperAI(p,dt){
  const D=DIFF[diff],s=p.team?-1:1,gz=-s*HL,o=ball.owner,k=p.team?D.keep:.92;
  if(o===p){p.hold+=dt;p.tx=p.x*.5;p.tz=gz+s*2.5;
    if(p.askT>0)p.askT-=dt;
    if(p.hold>.9||(p.askT!==undefined&&p.askT<=0&&p.askT>-.1)){let best=null,bs=-1e9;for(const q of players){if(q.team!==p.team||q===p)continue;const l=lane(p.x,p.z,q.x,q.z,p.team)+(q.human&&q.call>0?3:0);if(l>bs){bs=l;best=q;}}
      const dx=best.x-p.x,dz=best.z-p.z,m=hyp(dx,dz);p.face=Math.atan2(dx,dz);ball.x=p.x+dx/m*.6;ball.z=p.z+dz/m*.6;ball.y=BR;doPass(p,bs<1.3,{x:dx/m,z:dz/m});p.hold=0;p.askT=undefined;}
    return;}
  p.hold=0;
  const vzTo=-ball.vz*s;
  if(!o&&vzTo>7&&p.dive<=0&&p.stun<=0){
    const t=(gz-ball.z)/ball.vz;
    if(t>0&&t<1.1){const bx=ball.x+ball.vx*t*.9+ball.sp*-t*t*1.5,by=ball.y+ball.vy*t-4.9*t*t;
      if(Math.abs(bx)<GW+.6&&by<GH+.5){
        if(p.seen===undefined)p.seen=D.react*(p.team?1:.7)*.8;
        p.seen-=dt;
        if(p.seen<=0){p.tx=bx;const need=bx-p.x;
          if(t<.5&&(Math.abs(need)>.7||by>1.5))startDive(p,Math.sign(need)||1,clamp(by,.3,2.1));}
        else p.tx=p.x;
        p.tz=p.z;p.wantSprint=true;return;}}
  }else p.seen=undefined;
  const d=hyp(ball.x,ball.z-gz);
  if(!o&&d<7&&hyp(ball.vx,ball.vz)<7&&ball.y<1.5){p.tx=ball.x;p.tz=ball.z;p.wantSprint=true;return;}
  if(o&&o.team!==p.team&&d<6&&hyp(ball.x-p.x,ball.z-p.z)<3.2){p.tx=ball.x;p.tz=ball.z;p.wantSprint=true;
    if(hyp(ball.x-p.x,ball.z-p.z)<1.6&&p.dive<=0&&Math.random()<dt*5*k)startDive(p,Math.sign(ball.x-p.x)||1,.4);return;}
  const out=clamp(d*.16,.8,2.6);
  p.tx=clamp(ball.x/(d||1)*out*1.5,-GW+.5,GW-.5);p.tz=gz+s*out;
}

/* ---------- fizik ---------- */
function updatePlayer(p,dt){
  p.stun=Math.max(0,p.stun-dt);p.cool=Math.max(0,p.cool-dt);p.kick=Math.max(0,p.kick-dt);p.receive=Math.max(0,(p.receive||0)-dt);p.trickCool=Math.max(0,p.trickCool-dt);p.call=Math.max(0,(p.call||0)-dt);
  if(p.trickT>0&&p.stun<=0&&p.slide<=0){trickMove(p,dt);}
  else if(p.slide>0){p.slide-=dt;const f=Math.exp(-2.2*dt);p.vx*=f;p.vz*=f;if(p.slide<=0){p.slide=0;p.stun=.45;}}
  else if(p.dive>0){p.dive-=dt;const f=Math.exp(-2.4*dt);p.vx*=f;p.vz*=f;if(p.dive<=0){p.dive=0;p.stun=.3;}}
  else{
    let dx=0,dz=0,mag=0,sprint=false;
    if(p.stun>0){}
    else if(p.human){const d=p.input,m=hyp(d.mx,d.mz);if(m>.2){mag=Math.min(1,m);dx=d.mx/m;dz=d.mz/m;}sprint=d.sprint&&mag>0;}
    else{const ex=p.tx-p.x,ez=p.tz-p.z,d=hyp(ex,ez);if(d>.15){dx=ex/d;dz=ez/d;mag=Math.min(1,d/1.2);}sprint=p.wantSprint;}
    if(p.stam<=.02)p.tired=true;if(p.stam>.25)p.tired=false;
    if(p.tired)sprint=false;
    p.end=clamp(p.end+(sprint?-.009:mag>0?-.0012:.004)*dt,.45,1);
    p.stam=clamp(p.stam+(sprint?-.15:(mag>0?.07:.15)*p.end)*dt,0,p.end);
    let max=(sprint?9.7:6.4)*(p.stam<.2?.84+p.stam*.8:1)*(!p.human&&p.team?DIFF[diff].spd:1);
    if(ball.owner===p)max*=sprint?.92:.9;
    if(p.human&&p.input.charging)max*=.75;
    const acc=(hyp(p.vx,p.vz)>5?5.5:9)*dt,l=1-Math.exp(-acc);
    p.vx+=(dx*max*mag-p.vx)*l;p.vz+=(dz*max*mag-p.vz)*l;
    let want=null;if(mag>0)want=Math.atan2(dx,dz);else if(p.stun<=0&&ball.owner!==p)want=Math.atan2(ball.x-p.x,ball.z-p.z);
    if(want!==null){const turn=(12-Math.min(6,hyp(p.vx,p.vz)*.7))*dt;p.face+=clamp(angd(want,p.face),-turn,turn);}
  }
  p.x+=p.vx*dt;p.z+=p.vz*dt;p.phase+=hyp(p.vx,p.vz)*dt*1.55;
  p.x=clamp(p.x,-HW+.35,HW-.35);p.z=clamp(p.z,-HL+.35,HL-.35);
  if(ball.owner===p&&isGK(p)){const own=p.team?HL:-HL;p.x=clamp(p.x,-BW+.3,BW-.3);p.z=p.team?Math.max(p.z,own-BD+.3):Math.min(p.z,own+BD-.3);}
}
function collidePlayers(){for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){if(state!=='play')return;const a=players[i],b=players[j],dx=b.x-a.x,dz=b.z-a.z,d=hyp(dx,dz);
  if(d<.7&&d>.001){const push=(.7-d)/2,nx=dx/d,nz=dz/d;a.x-=nx*push;a.z-=nz*push;b.x+=nx*push;b.z+=nz*push;
    const rv=(b.vx-a.vx)*nx+(b.vz-a.vz)*nz;if(rv<0){const im=rv*.45;a.vx+=nx*im;a.vz+=nz*im;b.vx-=nx*im;b.vz-=nz*im;}
    for(const [s,v] of [[a,b],[b,a]])if(s.slide>0&&v.team!==s.team&&v.slide<=0&&!s.fouled&&!s.won&&state==='play'&&!(hyp(ball.x-s.x,ball.z-s.z)<1.05&&ball.y<.8)){callFoul(s,v);return;}
      else if(s.slide>0&&v.team!==s.team&&v.stun<=0&&v.slide<=0){v.stun=.8;v.vx=s.vx*.3;v.vz=s.vz*.3;if(ball.owner===v){ball.owner=null;ball.vx=s.vx*.8;ball.vz=s.vz*.8;ball.vy=1.5;touch(s);}fx('hit',0);}
  }}}
function control(dt){
  for(const p of players){
    const dx=ball.x-p.x,dz=ball.z-p.z,d=hyp(dx,dz);
    if(p.slide>0){if(d<1.05&&ball.y<.7&&p.cool<=0){const o=ball.owner;if(o){o.stun=.55;o.cool=.7;}ball.owner=null;touch(p);ball.vx=p.vx*1.15+rnd(-1,1);ball.vz=p.vz*1.15+rnd(-1,1);ball.vy=rnd(.5,2);p.cool=.4;p.won=true;fx('kick',.4);}continue;}
    if(isGK(p)&&inBox(p.team,ball.x,ball.z)){
      const reach=p.dive>0?1.25:.85,hMax=p.dive>0?p.diveH+.8:2.3,cx=p.x+(p.dive>0?p.diveDir*.7:0);
      if(p.cool<=0&&p.stun<=0&&ball.owner!==p&&hyp(ball.x-cx,dz)<reach&&ball.y<hMax){
        const sp=hyp(ball.vx,ball.vy,ball.vz),o=ball.owner;
        if(sp>9)stats.saves[p.team]++;
        touch(p);
        if(sp<(p.team?17*DIFF[diff].keep:17)){if(o){o.stun=.5;o.cool=.8;}ball.owner=p;p.hold=0;ball.sp=0;fx('catch',0);}
        else{ball.owner=null;ball.vz=-ball.vz*.3+(p.team?-3:3);ball.vx=ball.vx*.4+(Math.sign(ball.x-p.x)||1)*rnd(3,7);ball.vy=rnd(2,4.5);ball.sp=0;p.cool=.5;fx('kick',.6);fx('shake',.3);}
        continue;}
    }
    if(!canAct(p)||p.cool>0||ball.y>1.0)continue;
    if(!ball.owner){
      if(d<.85){const rel=hyp(ball.vx-p.vx,ball.vz-p.vz),lim=p.receive>0?23:14;
        if(rel<lim){ball.owner=p;ball.sp=0;touch(p);p.hold=0;p.receive=0;p.think=Math.max(p.think,DIFF[diff].react);p.touchT=0;ball.vx=p.vx;ball.vz=p.vz;ball.vy*=.2;}
        else if(d<.5){ball.vx*=-.22;ball.vz*=-.22;ball.vx+=rnd(-2,2);ball.vz+=rnd(-2,2);ball.vy=rnd(1,3);touch(p);p.cool=.25;fx('kick',.2);}}
    }else if(ball.owner.team!==p.team&&!isGK(ball.owner)&&ball.owner.trickT<=0&&d<.62){
      const o=ball.owner,od=hyp(ball.x-o.x,ball.z-o.z);
      const rate=(od>d?2:.45)*(p.human?1.3:p.team?DIFF[diff].press:.8);
      if(Math.random()<rate*dt){ball.owner=p;touch(p);o.cool=.6;p.touchT=0;fx('steal',0);}
    }
  }
  const o=ball.owner;if(!o)return;
  stats.poss[o.team]+=dt;
  const d=hyp(ball.x-o.x,ball.z-o.z);
  if(d>2.4||!canAct(o)){ball.owner=null;return;}
  if(o.trickT>0)return;
  if(isGK(o)){const ax=Math.sin(o.face),az=Math.cos(o.face);ball.x=o.x+ax*.45;ball.z=o.z+az*.45;ball.y=1.05;ball.vx=o.vx;ball.vz=o.vz;ball.vy=0;return;}
  const ax=Math.sin(o.face),az=Math.cos(o.face),v=hyp(o.vx,o.vz);
  if(v>6.2){
    o.touchT-=dt;
    if(d<.75&&o.touchT<=0){const push=v+1.4;ball.vx=ax*push;ball.vz=az*push;o.touchT=.24;}
    else{const ex=o.x+ax*1.1-ball.x,ez=o.z+az*1.1-ball.z;ball.vx+=ex*9*dt;ball.vz+=ez*9*dt;}
  }else{
    const lead=.5+v*.035+Math.sin(o.phase*2)*.04*Math.min(1,v/3);
    const tx=o.x+ax*lead,tz=o.z+az*lead,l=1-Math.exp(-26*dt);
    ball.vx+=(o.vx+(tx-ball.x)*14-ball.vx)*l;ball.vz+=(o.vz+(tz-ball.z)*14-ball.vz)*l;
  }
}
function ballPhys(dt){
  const held=ball.owner&&isGK(ball.owner);if(held)return;
  const ground=ball.y<=BR+.01&&Math.abs(ball.vy)<.3;
  const sp=hyp(ball.vx,ball.vy,ball.vz);
  const drag=1-Math.min(.5,.012*sp*dt);ball.vx*=drag;ball.vy*=drag;ball.vz*=drag;
  if(ground){ball.vy=0;ball.y=BR;const h=hyp(ball.vx,ball.vz);if(h>0){const n=Math.max(0,h-(1.5+h*.18)*dt);ball.vx*=n/h;ball.vz*=n/h;}ball.sp*=Math.exp(-3*dt);}
  else{ball.vy-=9.81*dt;const h=hyp(ball.vx,ball.vz);if(h>1&&ball.sp){const nx=ball.vz/h,nz=-ball.vx/h,a=-ball.sp*h*.32*dt;ball.vx+=nx*a;ball.vz+=nz*a;}ball.sp*=Math.exp(-.5*dt);}
  const px=ball.x,py=ball.y,pz=ball.z;
  ball.x+=ball.vx*dt;ball.y+=ball.vy*dt;ball.z+=ball.vz*dt;ball.rot+=hyp(ball.vx,ball.vz)*dt/BR;
  if(ball.y<BR){ball.y=BR;if(ball.vy<-1.2){fx('bounce',-ball.vy);ball.vy*=-.62;ball.vx*=.9;ball.vz*=.9;}else ball.vy=0;}
  // direkler
  const gz=ball.z>0?HL:-HL;
  for(const gx of [-GW,GW]){const dx=ball.x-gx,dz=ball.z-gz,d=hyp(dx,dz),R=BR+.09;
    if(d<R&&ball.y<GH+.1&&d>0){const nx=dx/d,nz=dz/d,vn=ball.vx*nx+ball.vz*nz;if(vn<0){ball.vx-=1.7*vn*nx;ball.vz-=1.7*vn*nz;if(-vn>4){fx('post',0);fx('shake',.4);}}ball.x=gx+nx*R;ball.z=gz+nz*R;}}
  if(Math.abs(ball.x)<GW){const dy=ball.y-GH,dz=ball.z-gz,d=hyp(dy,dz),R=BR+.09;
    if(d<R&&d>0){const ny=dy/d,nz=dz/d,vn=ball.vy*ny+ball.vz*nz;if(vn<0){ball.vy-=1.7*vn*ny;ball.vz-=1.7*vn*nz;if(-vn>4){fx('post',0);fx('shake',.4);}}ball.y=GH+ny*R;ball.z=gz+nz*R;}}
  if(Math.abs(ball.x)>HW-BR){ball.x=Math.sign(ball.x)*(HW-BR);if(Math.abs(ball.vx)>3)fx('wall',0);ball.vx*=-.72;ball.sp*=.3;}
  if(Math.abs(ball.z)>HL-BR){
    const mouth=Math.abs(ball.x)<GW&&ball.y<GH;
    if(mouth){const g2=Math.abs(ball.z);
      if(g2>HL+GD-BR){ball.z=Math.sign(ball.z)*(HL+GD-BR);ball.vz*=-.1;ball.vx*=.4;}
      if(g2>HL+BR&&(state==='play'))goal(ball.z>0?0:1);
      if(g2>HL+BR){if(Math.abs(ball.x)>GW-BR){ball.x=Math.sign(ball.x)*(GW-BR);ball.vx*=-.2;}}
    }else if(Math.abs(pz)<=HL){ball.z=Math.sign(ball.z)*(HL-BR);if(Math.abs(ball.vz)>3)fx('wall',0);ball.vz*=-.68;ball.sp*=.3;}
    else{ball.x=px;ball.vx*=-.2;}
  }
  if(ball.y>7){ball.y=7;ball.vy=-Math.abs(ball.vy)*.3;}
}
function goal(team){
  if(so){fx('goal',0);fx('shake',.8);kickDone(team===so.n%2);return;}
  score[team]++;state='goal';stateT=3.2;ball.owner=null;goalFor=team;
  const sc=lastTouch&&lastTouch.team===team?lastTouch:null;
  goalInfo={team,scorer:sc?players.indexOf(sc):-1,assist:sc&&prevTouch&&prevTouch.team===team&&prevTouch!==sc?players.indexOf(prevTouch):-1};
  if(sc)sc.goals++;if(goalInfo.assist>=0)players[goalInfo.assist].assists++;
  fx('goal',0);fx('shake',.8);
}
function step(dt){
  time+=dt;
  if(state==='pick'){stateT-=dt;if(stateT<=0)kickoff(0);}
  else if(state==='pk'){soNext(dt);}
  else if(state==='play'&&so){soLive(dt);}
  else if(state==='ready'){stateT-=dt;if(stateT<=0){state='play';fx('whistle',0);}}
  else if(state==='play'){
    clock-=dt;if(clock<=0){clock=0;if(score[0]!==score[1]){party();return;}
      fx('whistle',0);if(!golden){golden=true;clock=mode?60:90;kickoff(1);}else if(mode)party();else startShootout();return;}
    for(const p of players){
      if(!p.human){if(canAct(p))ai(p,dt);}
      else{if(isGK(p)&&ball.owner===p){p.hold+=dt;if(p.hold>6){doPass(p,true,null);p.hold=0;}}else p.hold=0;}
      updatePlayer(p,dt);}
    collidePlayers();if(state!=='play')return;control(dt);ballPhys(dt);
  }else if(state==='set'){setStep(dt);}
  else if(state==='party'){partyStep(dt);}
  else if(state==='goal'){
    stateT-=dt;const k=dt*.45;
    for(const p of players){const h=p.human;p.human=false;
      if(p.team===goalFor&&p.role){p.tx=(ball.x>0?HW-2:-HW+2);p.tz=(goalFor?-1:1)*(HL-3);}else{p.tx=p.x;p.tz=p.z;}
      p.wantSprint=false;updatePlayer(p,k);p.human=h;}
    ballPhys(k);
    if(stateT<=0){{if(mode&&golden)party();else kickoff(1-goalFor);}}
  }
}
function end(){state='end';fx('whistle',0);}

function action(i,a,pow,dir){
  const p=players[i];if(!p)return;
  if(a==='pos'){choosePos(i,pow);return;}
  if(so&&state==='play'&&!(a==='tackle'&&isGK(p)))return;
  if(state==='set'){if(i!==set.taker||stateT>0||!['shoot','lob','pass'].includes(a))return;}else if(state!=='play')return;
  pow=clamp(+pow||0,0,1);let d=null;
  if(dir&&isFinite(dir.x)&&isFinite(dir.z)){const m=hyp(dir.x,dir.z);if(m>.2)d={x:dir.x/m,z:dir.z/m,aim:!!dir.aim,c:+dir.c||0};}
  if(state==='set')takeSet(a,pow,d);else if(a==='skill')doSkill(p,pow>.5?1:0);else if(a==='shoot')doShoot(p,pow,d);else if(a==='lob')doLob(p,pow,d);else if(a==='pass'){if(ball.owner===p)doPass(p,false,d);else askPass(p);}
  else if(a==='tackle')doTackle(p,d);
}

/* ---------- çalımlar, faul, duran top, kutlama ---------- */
function doSkill(p,slot){
  const id=p.skills[slot?1:0];
  if(!canAct(p)||ball.owner!==p||isGK(p)||p.trickCool>0||p.stam<.12)return;
  const s=SKILLS[id],v=hyp(p.vx,p.vz),inp=p.human?p.input:null;
  let base=p.face;if(inp&&hyp(inp.mx,inp.mz)>.3)base=Math.atan2(inp.mx,inp.mz);
  let side=Math.sign(angd(base,p.face))||(Math.random()<.5?1:-1);if(Math.abs(angd(base,p.face))<.25)side=Math.random()<.5?1:-1;
  p.trick=id;p.trickT=p.trickD=s.dur;p.tdir=base;p.tside=side;p.trickCool=2.2;p.stam=Math.max(0,p.stam-.11);
  const ax=Math.sin(base),az=Math.cos(base);
  if(s.flick){const f=id===0?Math.max(v,5.5)+2.2:Math.max(v,4)+1.2;touch(p);ball.owner=null;ball.x=p.x+ax*.5;ball.z=p.z+az*.5;ball.y=1.15;ball.vx=ax*f;ball.vz=az*f;ball.vy=id===0?4.6:5.6;ball.sp=0;p.cool=.45;p.receive=1.4;p.face=base;fx('kick',.3);}
  for(const q of players){if(q.team===p.team||q.role===0||q.stun>0||q.slide>0)continue;if(hyp(q.x-p.x,q.z-p.z)<2.6&&Math.random()<(q.human?.25:.6)){q.stun=.55;q.vx*=.2;q.vz*=.2;}}
  fx('trick',id);
}
function trickMove(p,dt){
  p.trickT-=dt;const u=clamp(1-p.trickT/p.trickD,0,1),ax=Math.sin(p.tdir),az=Math.cos(p.tdir),sx=az*p.tside,sz=-ax*p.tside,id=p.trick;
  let f=6.5,l=0;
  if(id===2){f=u<.4?3:4;l=u<.4?-3.4:6.2;}
  else if(id===3){f=4.6;l=3.6*Math.sin(Math.PI*u);}
  else if(id===4){f=u<.6?2.2:9;l=u<.6?Math.sin(u*31)*1.2:2.4;}
  else if(id===0)f=7.4;
  p.vx=ax*f+sx*l;p.vz=az*f+sz*l;p.face=id===3?p.tdir+p.tside*u*Math.PI*2:p.tdir;
  if(ball.owner===p){let bf=.62,bl=0;if(id===2)bl=u<.4?-.75:.7;if(id===3){bf=.45;bl=.2*Math.sin(Math.PI*u);}
    const gx=Math.sin(p.face),gz=Math.cos(p.face);ball.x=p.x+(id===3?gx*bf+gz*bl:ax*bf+sx*bl);ball.z=p.z+(id===3?gz*bf-gx*bl:az*bf+sz*bl);ball.y=BR;ball.vx=p.vx;ball.vz=p.vz;ball.vy=0;}
  if(p.trickT<=0)p.trickT=0;
}
function callFoul(s,v){
  s.fouled=true;v.stun=.9;s.stun=.3;
  let x=clamp(v.x,-HW+1.5,HW-1.5),z=clamp(v.z,-HL+1.5,HL-1.5);
  const type=inBox(s.team,v.x,v.z)?'penalty':'free',own=s.team?HL:-HL,dir=s.team?-1:1;
  if(type==='penalty'){x=0;z=own+dir*PSPOT;}
  stats.fouls[s.team]++;
  const taker=v.role===0?players.find(q=>q.team===v.team&&q.role===1):v;
  setPiece(type,taker,x,z);fx('foul',0);
}
function setPiece(type,taker,x,z){
  const team=taker.team,dteam=1-team,own=dteam?HL:-HL,dir=dteam?-1:1;
  Object.assign(ball,{x,y:BR,z,vx:0,vy:0,vz:0,sp:0,owner:null});
  state='set';stateT=1.8;set={type,taker:players.indexOf(taker),team,wait:0};
  for(const p of players){p.vx=p.vz=0;p.slide=p.dive=p.stun=p.trickT=p.kick=p.cool=0;p.receive=0;}
  let gx=-x,gz=own-z;const m=hyp(gx,gz)||1;gx/=m;gz/=m;
  taker.x=x-gx*.7;taker.z=z-gz*.7;taker.face=Math.atan2(gx,gz);
  let n=0,w=0;
  for(const p of players){if(p===taker)continue;
    if(p.team===dteam&&p.role===0){p.x=type==='penalty'?0:clamp(x*.12,-GW+.6,GW-.6);p.z=own+dir*(type==='penalty'?.25:1);}
    else if(type==='penalty'){n++;p.x=(n%2?1:-1)*(3+n*1.6);p.z=own+dir*(BD+1.5);}
    else if(p.team===dteam){if(m<34&&w<2){p.x=x+gx*6+gz*(w-.5)*.75;p.z=z+gz*6-gx*(w-.5)*.75;w++;}else{p.x=clamp(x+(n?9:-9),-HW+2,HW-2);p.z=clamp(z+dir*-2,-HL+2,HL-2);n++;}}
    else if(p.role!==0){p.x=clamp(x+(x>0?-9:9),-HW+2,HW-2);p.z=clamp(z-dir*5,-HL+4,HL-4);}
    if(!(type==='penalty'&&p.role===0&&p.team===dteam))p.face=Math.atan2(x-p.x,z-p.z);else p.face=Math.atan2(0,dir);
  }
}
function takeSet(a,pow,d){
  const p=players[set.taker],pen=set.type==='penalty';
  if(a==='pass'&&pen)a='shoot';
  state='play';setKick=set.type;const s=set;set=null;
  if(a==='shoot')doShoot(p,pow,d);else if(a==='lob')doLob(p,Math.max(.35,pow),d);else doPass(p,false,d);
  setKick=null;fx('whistle',0);
  const k=players.find(q=>q.team!==s.team&&q.role===0);
  if(pen&&!k.human){const right=Math.sign(ball.vx)||1,guess=Math.random()<[.2,.35,.5][diff]?right:(Math.random()<.5?1:-1);startDive(k,guess,rnd(.4,1.5));k.vx=guess*7;}
}
function setStep(dt){
  stateT-=dt;const p=players[set.taker];
  p.stam=clamp(p.stam+.1*dt,0,p.end);
  if(p.human){const d=p.input,m=hyp(d.mx,d.mz);if(typeof d.a==='number'&&isFinite(d.a))p.face=d.a;else if(m>.3)p.face=Math.atan2(d.mx,d.mz);}
  if(stateT>0)return;
  set.wait+=dt;
  if(p.human?set.wait>9:set.wait>1){
    const gz=p.team?-HL:HL,toG=Math.atan2(-ball.x,gz-ball.z),dist=hyp(ball.x,gz-ball.z);
    const dirAt=a=>({x:Math.sin(a),z:Math.cos(a)});
    if(set.type==='penalty')takeSet('shoot',rnd(.45,.75),dirAt(toG+(Math.random()<.5?-1:1)*rnd(.3,.65)));
    else if(dist<30||mode)takeSet('shoot',rnd(.5,.8),dirAt(toG+rnd(-.5,.5)));
    else{const q=pickMate(p,dirAt(toG));takeSet('pass',0,{x:q.x-p.x,z:q.z-p.z});}
  }
}
function party(){
  state='party';stateT=7.5;set=null;ball.owner=null;const sc=score[0]!==score[1]||!so?score:so.pk;winner=sc[0]===sc[1]?-1:sc[0]>sc[1]?0:1;
  for(const p of players){p.slide=p.dive=p.stun=p.trickT=p.kick=0;}
  fx('whistle',0);fx('goal',0);
}
function partyStep(dt){
  stateT-=dt;let n=0;
  for(const p of players){const h=p.human;p.human=false;
    if(winner<0||p.team!==winner){p.tx=p.x;p.tz=p.z;}else{const a=n++*2.1+(7.5-stateT)*.35;p.tx=Math.cos(a)*3;p.tz=Math.sin(a)*3;}
    p.wantSprint=stateT>4;updatePlayer(p,dt);p.human=h;}
  ballPhys(dt);
  if(stateT<=0)end();
}

/* ---------- penaltı atışları ---------- */
let so=null;
function startShootout(){so={pk:[0,0],log:[[],[]],n:0,t:0};fx('whistle',0);nextKick();}
function nextKick(){
  const team=so.n%2,order=[1,2,0],role=order[Math.floor(so.n/2)%3],taker=players.find(p=>p.team===team&&p.role===role);
  setPiece('penalty',taker,0,(team?-1:1)*(HL-PSPOT));so.t=0;
  let i=0;for(const p of players){if(p===taker||(p.team!==team&&p.role===0))continue;p.x=(i%2?1:-1)*(3+Math.floor(i/2)*2);p.z=0;p.face=team?Math.PI:0;i++;}
  for(const p of players){p.stun=p.cool=p.dive=0;}
}
function kickDone(ok){const team=so.n%2;so.log[team].push(ok?1:0);if(ok)so.pk[team]++;so.n++;state='pk';stateT=2.2;if(!ok)fx('wall',0);}
function soLive(dt){
  so.t+=dt;const team=so.n%2,k=players.find(p=>p.team!==team&&p.role===0);
  const h=k.human;updatePlayer(k,dt);k.human=h;control(dt);ballPhys(dt);
  if(state!=='play')return;
  if(ball.owner===k||so.t>3.5||(so.t>.9&&hyp(ball.vx,ball.vz)<1.2))kickDone(false);
}
function soNext(dt){
  stateT-=dt;ballPhys(dt*.6);if(stateT>0)return;
  const [a,b]=so.pk,n0=so.log[0].length,n1=so.log[1].length;
  const done=(n0<5||n1<5)?(a>b+5-n1||b>a+5-n0):(n0===n1&&a!==b);
  if(done)party();else nextKick();
}
function choosePos(i,r){
  const p=players[i];r=r|0;if(!p||state!=='pick'||r<0||r>2||p.role===r)return;
  const q=players.find(x=>x.team===p.team&&x.role===r);if(q.human&&q.picked)return;
  q.role=p.role;p.role=r;p.picked=true;const t=stateT;kickoff(0);state='pick';stateT=t;fx('call',0);
}
kickoff(0);if(mode)stateT=2.5;else{state='pick';stateT=5;}
return{players,ball,stats,events,score,step,action,pickMate,
  get clock(){return clock},get golden(){return golden},get state(){return state},get stateT(){return stateT},get goalInfo(){return goalInfo},get set(){return set},get winner(){return winner},get so(){return so}};
}


return{makeSim,BOTS};})();
const PORT=+process.env.PORT||8080,DATA=path.join(process.env.DATA_DIR||__dirname,'data.json');
const WAIT_CASUAL=+process.env.WAIT_CASUAL||10,WAIT_RANKED=+process.env.WAIT_RANKED||30;

/* ---- veri ---- */
let db={users:{}};
const KV=process.env.REDIS_URL; // ayarlıysa hesaplar sunucunun dışında saklanır (uyku/güncellemede silinmez)
function kv(args){return new Promise((ok,no)=>{
  const u=new URL(KV),sk=require('net').connect(+u.port||6379,u.hostname);let buf=Buffer.alloc(0),skip=0;
  const enc=a=>'*'+a.length+'\r\n'+a.map(x=>'$'+Buffer.byteLength(x)+'\r\n'+x+'\r\n').join('');
  sk.setTimeout(8000,()=>{sk.destroy();no(new Error('kv zaman aşımı'));});sk.on('error',no);sk.on('close',()=>no(new Error('kv bağlantısı kapandı')));
  sk.on('connect',()=>{if(u.password){skip=1;sk.write(enc(['AUTH',decodeURIComponent(u.password)]));}sk.write(enc(args));});
  sk.on('data',d=>{buf=Buffer.concat([buf,d]);let o=0,left=skip;
    for(;;){const e=buf.indexOf('\r\n',o);if(e<0)return;const head=buf.toString('utf8',o,e),type=head[0];
      if(type==='-'){sk.destroy();return no(new Error(head));}
      let val=head.slice(1),end=e+2;
      if(type==='$'){const n=+val;if(n<0)val=null;else{if(buf.length<end+n+2)return;val=buf.toString('utf8',end,end+n);end+=n+2;}}
      if(left){left--;o=end;continue;}
      ok(val);sk.end();return;}
  });
});}
let saveT=null,saving=Promise.resolve();
function saveNow(){clearTimeout(saveT);saveT=null;const json=JSON.stringify(db);
  if(KV)saving=saving.then(()=>kv(['SET','sokakmaci:db',json])).catch(e=>{console.error('kayıt hatası',e.message);save();});
  else{fs.writeFileSync(DATA+'.tmp',json);fs.renameSync(DATA+'.tmp',DATA);}
  return saving;}
function save(){if(!saveT)saveT=setTimeout(saveNow,500);}
for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{Promise.resolve(saveNow()).finally(()=>process.exit(0));});
// yükleme başarısızsa bilerek çök: boş veriyle kayıtların üzerine yazma
async function load(){
  if(KV){const j=await kv(['GET','sokakmaci:db']);if(j)db=JSON.parse(j);console.log('Hesap deposu bağlı, hesap sayısı: '+Object.keys(db.users).length);}
  else if(fs.existsSync(DATA))db=JSON.parse(fs.readFileSync(DATA,'utf8'));
}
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
  for(const kind of ['r','c','m']){
    const list=queue.filter(e=>e.kind===kind).sort((a,b)=>a.since-b.since);if(!list.length)continue;
    const first=list[0],age=(Date.now()-first.since)/1000,ranked=kind==='r',size=kind==='m'?1:3;
    const teams=[[],[]],used=[];
    for(const e of list){
      if(ranked&&Math.abs(e.rating-first.rating)>150+age*10)continue;
      if(size===1&&e.members.length===2){if(teams[0].length||teams[1].length)continue;teams[0].push(e.members[0]);teams[1].push(e.members[1]);used.push(e);continue;}
      const order=teams[0].length<=teams[1].length?[0,1]:[1,0];
      const k=order.find(i=>teams[i].length+e.members.length<=size);if(k===undefined)continue;
      teams[k].push(...e.members);used.push(e);
    }
    const full=teams[0].length===size&&teams[1].length===size;
    const ready=full||(ranked?age>=WAIT_RANKED&&teams[0].length&&teams[1].length:age>=WAIT_CASUAL);
    if(ready){queue=queue.filter(e=>!used.includes(e));new Match(teams,ranked,kind==='m'?1:0);}
    for(const e of queue)if(e.kind===kind)for(const m of e.members){const c=online.get(m);if(c)c.send({t:'queue',on:true,ranked,mini:kind==='m',n:list.reduce((s,x)=>s+x.members.length,0),sec:Math.round((Date.now()-e.since)/1000)});}
  }
}
setInterval(matchmake,1000);

/* ---- maç ---- */
const r2=v=>Math.round(v*100)/100;
class Match{
  constructor(teams,ranked,mode){
    const size=mode?1:3;
    this.ranked=ranked;const bots=[...BOTS].sort(()=>Math.random()-.5);
    const roster=[],users=[];
    for(let t=0;t<2;t++){const h=[...teams[t]].sort(()=>Math.random()-.5);for(let k=0;k<size;k++){const u=h[k];users.push(u||null);
      roster.push(u?{name:db.users[u].name,no:db.users[u].no,human:true,skills:(online.get(u)||{}).skills,look:(online.get(u)||{}).look}:{name:bots.pop()+' (bot)',no:2+Math.random()*97|0});}}
    this.users=users;this.sim=makeSim(roster,1,mode);this.left=new Set();
    this.rating=[0,1].map(t=>{const h=teams[t].map(u=>db.users[u].rating);return h.reduce((a,b)=>a+b,0)/h.length||1000;});
    users.forEach((u,i)=>{const c=u&&online.get(u);if(!c)return;c.match=this;
      c.send({t:'start',you:i,ranked,mode,roster:this.sim.players.map(p=>({name:p.name,no:p.no,role:p.role,team:p.team,human:p.human,look:p.look}))});tellFriends(u);});
    this.tick=0;this.last=Date.now();this.acc=0;this.timer=setInterval(()=>this.run(),1000/60);
  }
  run(){
    const now=Date.now();this.acc+=Math.min(.25,(now-this.last)/1000);this.last=now;
    while(this.acc>=1/90){this.acc-=1/90;this.sim.step(1/90);if(this.sim.state==='end')break;}
    if(this.sim.state==='end')return this.finish();
    if(++this.tick%2)return;
    const s=this.sim,b=s.ball;
    this.broadcast({t:'s',ts:now,st:s.state,sT:r2(s.stateT),c:r2(s.clock),g:s.golden,sc:s.score,gi:s.goalInfo,so:s.so&&{pk:s.so.pk,log:s.so.log},sp:s.set&&{type:s.set.type,taker:s.set.taker},wn:s.winner,
      b:[r2(b.x),r2(b.y),r2(b.z),r2(b.vx),r2(b.vy),r2(b.vz),s.players.indexOf(b.owner)],
      p:s.players.map(p=>[r2(p.x),r2(p.z),r2(p.vx),r2(p.vz),r2(p.face),r2(p.slide),r2(p.stun),r2(p.dive),p.diveDir,r2(p.diveH),r2(p.kick),r2(p.stam),p.tired?1:0,r2(p.call),r2(p.end),p.trick,r2(p.trickT),p.trickD,p.role]),
      e:s.events.splice(0)});
  }
  broadcast(o){for(const u of this.users){const c=u&&!this.left.has(u)&&online.get(u);if(c&&c.match===this&&c.sock.writableLength<24000)c.send(o);}} // yavaş bağlantıda eski kareler birikmesin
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
      const res=s.winner<0?.5:s.winner===t?1:0;
      let delta=0;if(this.ranked){const exp=1/(1+10**((this.rating[1-t]-this.rating[t])/400));delta=Math.round(32*(res-exp));d.rating=Math.max(0,d.rating+delta);}
      if(res===1)d.w++;else if(res===0)d.l++;else d.d++;d.goals+=p.goals;
      const c=online.get(u);if(c){c.match=null;c.send({t:'end',score:s.score,pk:s.so&&s.so.pk,winner:s.winner,stats:s.stats,delta,ranked:this.ranked,goals:p.goals,assists:p.assists});}});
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
  if(m.t==='look'){if(Array.isArray(m.l))c.look=m.l.slice(0,10).map(x=>Math.max(0,Math.min(9,x|0)));return;}
  if(m.t==='skills'){const s=Array.isArray(m.s)?m.s.slice(0,2).map(x=>Math.max(0,Math.min(4,x|0))):[];if(s.length===2)c.skills=s;return;}
  if(m.t==='in'){if(!match)return;const p=match.sim.players[match.users.indexOf(u)];const x=+m.x||0,z=+m.z||0;p.input={mx:Math.max(-1,Math.min(1,x)),mz:Math.max(-1,Math.min(1,z)),sprint:!!m.s,charging:!!m.c,a:typeof m.a==='number'?m.a:null};return;}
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
    case 'queue':{if(match)return;if(m.v!==7)return err('Oyunu güncelle: yeni APK gerekli');if(c.party&&c.party.members[0]!==u)return err('Maçı parti lideri arar');
      const members=c.party?[...c.party.members]:[u];unqueue(u);
      if(m.mini&&members.length>2)return err('1v1 için parti en fazla 2 kişi');
      queue.push({members,kind:m.mini?'m':m.ranked?'r':'c',since:Date.now(),rating:members.reduce((s,x)=>s+db.users[x].rating,0)/members.length});
      for(const x of members){const o=online.get(x);if(o)o.send({t:'queue',on:true,ranked:!!m.ranked,mini:!!m.mini,n:members.length,sec:0});}break;}
    case 'cancel':unqueue(u);break;
    case 'top':c.send({t:'top',list:Object.keys(db.users).sort((a,b)=>db.users[b].rating-db.users[a].rating).slice(0,20).map(pub)});break;
  }
}
load().then(()=>server.listen(PORT,()=>console.log('Sunucu hazır, port '+PORT))).catch(e=>{console.error('Veri yüklenemedi:',e.message);process.exit(1);});
