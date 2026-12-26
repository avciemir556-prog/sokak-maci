"use strict";
const HW=20,HL=32,GW=3.1,GH=2.5,GD=1.6,WALL=3.2,BR=0.17;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,hyp=Math.hypot,rnd=(a,b)=>a+Math.random()*(b-a);
const angd=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const DIFF=[{n:'KOLAY',spd:.9,react:.4,err:.17,keep:.7,press:.55},{n:'NORMAL',spd:.96,react:.25,err:.1,keep:.88,press:.75},{n:'ZOR',spd:1.04,react:.12,err:.045,keep:1,press:1}];
const BOTS=['Arda','Emre','Kerem','Mert','Yusuf','Can'];
// roster: 6 entries {name,no,human}; 0-2 = team 0, 3-5 = team 1. Keeper of each team is random.
function makeSim(roster,diff){
let score=[0,0],clock=240,golden=false,goldenT=0,state='ready',stateT=2.5,time=0,lastTouch=null,prevTouch=null,goalFor=0,goalInfo=null;
const stats={shots:[0,0],saves:[0,0],poss:[0,0]},events=[];
const fx=(n,v)=>{if(events.length<40)events.push([n,Math.round((v||0)*100)/100]);};
const gk=[Math.random()*3|0,Math.random()*3|0];
const players=roster.map((r,i)=>{const team=i<3?0:1,k=i%3,role=k===gk[team]?0:(k===(gk[team]+1)%3?1:2);
  return{team,role,human:!!r.human,name:r.name,no:r.no,input:{mx:0,mz:0,sprint:false,charging:false},goals:0,assists:0,x:0,z:0,y:0,vx:0,vz:0,face:team?Math.PI:0,phase:Math.random()*6,stam:1,end:1,slide:0,stun:0,dive:0,diveDir:0,diveH:0,kick:0,touchT:0,cool:0,think:rnd(0,.3),tx:0,tz:0,wantSprint:false,hold:0,call:0};});
const ball={x:0,y:BR,z:0,vx:0,vy:0,vz:0,sp:0,owner:null,rot:0};
function kickoff(team){
  Object.assign(ball,{x:0,y:BR,z:0,vx:0,vy:0,vz:0,sp:0,owner:null});
  for(const p of players){const s=p.team?-1:1;p.vx=p.vz=0;p.slide=p.stun=p.dive=p.kick=p.cool=p.hold=p.call=0;p.end=Math.min(1,p.end+.12);p.stam=p.end;p.tired=false;p.face=p.team?Math.PI:0;
    if(p.role===0){p.x=0;p.z=-s*(HL-1.2);}else if(p.role===1){p.x=p.team===team?0:-4*s;p.z=-s*(p.team===team?.9:8);}else{p.x=9*s;p.z=-s*10;}}
  state='ready';stateT=1.6;
}
const isGK=p=>p.role===0&&Math.abs(p.z+(p.team?-HL:HL))<11;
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
  if(Math.abs(off)<1.15){const tx=clamp(off*4.2,-GW+.35,GW-.35);a=Math.atan2(tx-ball.x,gz-ball.z);
    spin=clamp(off,-.8,.8)*(p.human?1.5:.8);a+=spin*.075*Math.min(1,dist/14);}
  const sp=(17+pow*20)*(.82+.18*Math.min(1,p.stam*2.5))*(air?.9:1);
  let err=p.human?.015:DIFF[diff].err*(p.team?1:.8);
  err*=(1+hyp(p.vx,p.vz)/10+(pow>.9?1.2:0)+(air?.8:0));a+=rnd(-err,err);
  const t=dist/(sp*.88);
  let th=.35+pow*pow*1.9+(pow>.92?1.1:0);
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
  let sp=clamp(6+d*.85,8,30),vy=.6;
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
  p.face=Math.atan2(d.x,d.z);const sp=Math.max(8.2,hyp(p.vx,p.vz)+2);p.vx=d.x*sp;p.vz=d.z*sp;p.slide=.6;p.stam=Math.max(0,p.stam-.14);fx('slide',0);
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
    if(p.askT>0){p.askT-=dt;if(p.askT<=0){doPass(p,true&&false,p.askDir);return;}}
    const dist=hyp(p.x,oppZ-p.z),near=nearestOpp(p);
    p.think-=dt;
    if(p.think<=0){p.think=D.react+rnd(0,.15);
      const open=lane(p.x,p.z,rnd(-1.5,1.5),oppZ,p.team);
      if(dist<24&&(open>0.9||dist<11)&&Math.abs(p.x)<14){doShoot(p,clamp(dist/27+rnd(0,.3),.3,.95),{x:(rnd(-1.8,1.8)-p.x)/dist,z:(oppZ-p.z)/dist});return;}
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
    if(o.role===0){p.tx=(p.role===1?-11:11);p.tz=ownZ*.25;}
    else{p.tx=side*11+Math.sin(time*.5+p.phase)*2;p.tz=clamp(o.z+s*(p.role===1?5:2.5),-HL+4,HL-4);}
  }else if(chaser===p||p.receive>0){
    const b=predict(clamp(hyp(ball.x-p.x,ball.z-p.z)/10,0,.9));
    if(o){const gx=-o.x,gz=ownZ-o.z,m=hyp(gx,gz)||1;const off=p.team?(1-D.press)*2.4:.5;p.tx=ball.x+gx/m*off+o.vx*.15;p.tz=ball.z+gz/m*off+o.vz*.15;
      const d=hyp(ball.x-p.x,ball.z-p.z);
      if(d<2.3&&d>.7&&p.think<=0){p.think=D.react+.5;if(Math.random()<(p.team?D.press*.42:.3))doTackle(p,{x:(ball.x+ball.vx*.15-p.x)/d,z:(ball.z+ball.vz*.15-p.z)/d});}}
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
  p.stun=Math.max(0,p.stun-dt);p.cool=Math.max(0,p.cool-dt);p.kick=Math.max(0,p.kick-dt);p.receive=Math.max(0,(p.receive||0)-dt);p.call=Math.max(0,(p.call||0)-dt);
  if(p.slide>0){p.slide-=dt;const f=Math.exp(-2.2*dt);p.vx*=f;p.vz*=f;if(p.slide<=0){p.slide=0;p.stun=.45;}}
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
    let max=(sprint?9.3:6.2)*(p.stam<.2?.84+p.stam*.8:1)*(!p.human&&p.team?DIFF[diff].spd:1);
    if(ball.owner===p)max*=sprint?.92:.9;
    if(p.human&&p.input.charging)max*=.75;
    const acc=(hyp(p.vx,p.vz)>5?5.5:9)*dt,l=1-Math.exp(-acc);
    p.vx+=(dx*max*mag-p.vx)*l;p.vz+=(dz*max*mag-p.vz)*l;
    let want=null;if(mag>0)want=Math.atan2(dx,dz);else if(p.stun<=0&&ball.owner!==p)want=Math.atan2(ball.x-p.x,ball.z-p.z);
    if(want!==null){const turn=(12-Math.min(6,hyp(p.vx,p.vz)*.7))*dt;p.face+=clamp(angd(want,p.face),-turn,turn);}
  }
  p.x+=p.vx*dt;p.z+=p.vz*dt;p.phase+=hyp(p.vx,p.vz)*dt*1.55;
  p.x=clamp(p.x,-HW+.35,HW-.35);p.z=clamp(p.z,-HL+.35,HL-.35);
}
function collidePlayers(){for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){const a=players[i],b=players[j],dx=b.x-a.x,dz=b.z-a.z,d=hyp(dx,dz);
  if(d<.7&&d>.001){const push=(.7-d)/2,nx=dx/d,nz=dz/d;a.x-=nx*push;a.z-=nz*push;b.x+=nx*push;b.z+=nz*push;
    const rv=(b.vx-a.vx)*nx+(b.vz-a.vz)*nz;if(rv<0){const im=rv*.45;a.vx+=nx*im;a.vz+=nz*im;b.vx-=nx*im;b.vz-=nz*im;}
    for(const [s,v] of [[a,b],[b,a]])if(s.slide>0&&v.team!==s.team&&v.stun<=0&&v.slide<=0){v.stun=.8;v.vx=s.vx*.3;v.vz=s.vz*.3;if(ball.owner===v){ball.owner=null;ball.vx=s.vx*.8;ball.vz=s.vz*.8;ball.vy=1.5;touch(s);}fx('hit',0);}
  }}}
function control(dt){
  for(const p of players){
    const dx=ball.x-p.x,dz=ball.z-p.z,d=hyp(dx,dz);
    if(p.slide>0){if(d<1.05&&ball.y<.7&&p.cool<=0){const o=ball.owner;if(o){o.stun=.55;o.cool=.7;}ball.owner=null;touch(p);ball.vx=p.vx*1.15+rnd(-1,1);ball.vz=p.vz*1.15+rnd(-1,1);ball.vy=rnd(.5,2);p.cool=.4;fx('kick',.4);}continue;}
    if(isGK(p)){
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
    }else if(ball.owner.team!==p.team&&!isGK(ball.owner)&&d<.62){
      const o=ball.owner,od=hyp(ball.x-o.x,ball.z-o.z);
      const rate=(od>d?3.2:.7)*(p.human?1.3:p.team?DIFF[diff].press:.8);
      if(Math.random()<rate*dt){ball.owner=p;touch(p);o.cool=.6;p.touchT=0;fx('steal',0);}
    }
  }
  const o=ball.owner;if(!o)return;
  stats.poss[o.team]+=dt;
  const d=hyp(ball.x-o.x,ball.z-o.z);
  if(d>2.4||!canAct(o)){ball.owner=null;return;}
  if(isGK(o)){const ax=Math.sin(o.face),az=Math.cos(o.face);ball.x=o.x+ax*.45;ball.z=o.z+az*.45;ball.y=1.05;ball.vx=o.vx;ball.vz=o.vz;ball.vy=0;return;}
  const ax=Math.sin(o.face),az=Math.cos(o.face),v=hyp(o.vx,o.vz);
  if(v>6.2){
    o.touchT-=dt;
    if(d<.75&&o.touchT<=0){const push=v+2.4;ball.vx=ax*push;ball.vz=az*push;o.touchT=.34;}
    else{const ex=o.x+ax*1.1-ball.x,ez=o.z+az*1.1-ball.z;ball.vx+=ex*3*dt;ball.vz+=ez*3*dt;}
  }else{
    const lead=.55+v*.06+Math.sin(o.phase*2)*.08*Math.min(1,v/3);
    const tx=o.x+ax*lead,tz=o.z+az*lead,l=1-Math.exp(-16*dt);
    ball.vx+=(o.vx+(tx-ball.x)*9-ball.vx)*l;ball.vz+=(o.vz+(tz-ball.z)*9-ball.vz)*l;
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
  score[team]++;state='goal';stateT=3.2;ball.owner=null;goalFor=team;
  const sc=lastTouch&&lastTouch.team===team?lastTouch:null;
  goalInfo={team,scorer:sc?players.indexOf(sc):-1,assist:sc&&prevTouch&&prevTouch.team===team&&prevTouch!==sc?players.indexOf(prevTouch):-1};
  if(sc)sc.goals++;if(goalInfo.assist>=0)players[goalInfo.assist].assists++;
  fx('goal',0);fx('shake',.8);
}
function step(dt){
  time+=dt;
  if(state==='ready'){stateT-=dt;if(stateT<=0){state='play';fx('whistle',0);}}
  else if(state==='play'){
    if(!golden){clock-=dt;if(clock<=0){clock=0;if(score[0]===score[1]){golden=true;goldenT=0;fx('whistle',0);}else{end();return;}}}
    else{goldenT+=dt;if(goldenT>120){end();return;}}
    for(const p of players){
      if(!p.human){if(canAct(p))ai(p,dt);}
      else{if(isGK(p)&&ball.owner===p){p.hold+=dt;if(p.hold>6){doPass(p,true,null);p.hold=0;}}else p.hold=0;}
      updatePlayer(p,dt);}
    collidePlayers();control(dt);ballPhys(dt);
  }else if(state==='goal'){
    stateT-=dt;const k=dt*.45;
    for(const p of players){const h=p.human;p.human=false;
      if(p.team===goalFor&&p.role){p.tx=(ball.x>0?HW-2:-HW+2);p.tz=(goalFor?-1:1)*(HL-3);}else{p.tx=p.x;p.tz=p.z;}
      p.wantSprint=false;updatePlayer(p,k);p.human=h;}
    ballPhys(k);
    if(stateT<=0){if(golden)end();else kickoff(1-goalFor);}
  }
}
function end(){state='end';fx('whistle',0);}

function action(i,a,pow,dir){
  const p=players[i];if(!p||state!=='play')return;
  pow=clamp(+pow||0,0,1);let d=null;
  if(dir&&isFinite(dir.x)&&isFinite(dir.z)){const m=hyp(dir.x,dir.z);if(m>.2)d={x:dir.x/m,z:dir.z/m};}
  if(a==='shoot')doShoot(p,pow,d);else if(a==='lob')doLob(p,pow,d);else if(a==='pass'){if(ball.owner===p)doPass(p,false,d);else askPass(p);}
  else if(a==='tackle')doTackle(p,d);
}
kickoff(0);stateT=2.5;
return{players,ball,stats,events,score,step,action,pickMate,
  get clock(){return clock},get golden(){return golden},get state(){return state},get stateT(){return stateT},get goalInfo(){return goalInfo}};
}
if(typeof module!=='undefined')module.exports={makeSim,BOTS,HW,HL};
