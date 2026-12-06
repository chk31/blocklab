/* ブロックラボ本体: シミュレーション・描画・UI(リファクタ前の単一ファイル版) */
{
/* ---------------- rules ---------------- */
const W=540,H=840,BR=9,RAILY=40,GOALY=780,DIVY=770,GY0=120,GYB=690;
const DT=1/240,SUB=4,PI=3.141592653589793,SQ3=1.7320508075688772;
const RS0={g:1500,eBlock:0.35,eWall:0.3,eBall:0.6,fr:0.02,airPct:0.05,vmax:900,inherit:150,drop:60,bump:600,gateM:3,canV:600,canBrk:3,tunV:500,boomV:450,boomR:60,dmgMax:60,dmgMin:30,stuckT:120,hitDmg:1,flare:1,sideG:.125,tunLen:1/3,tunSlope:.35,gateLow:1/3,bumpJit:.1,canJit:.05,brkBall:1};
const RS=Object.assign({stuckD:6,boomMax:5,push:300,life:1800},RS0);
const PARAMS=[['g','重力','',300,3000,50],['eBlock','玉とブロックの反発','',0,1,.05],['eWall','玉と外壁の反発','',0,1,.05],['eBall','玉同士の反発','',0,1,.05],['fr','衝突時の摩擦','',0,.3,.01],['airPct','空気抵抗','%',0,1,.01],['vmax','玉の最高速度','',300,1500,50],['inherit','発射台の横流れ','',0,400,10],['drop','発射の初速(下向き)','',0,400,10],['bump','バンパーで弾く速さ','',200,1000,20],['gateM','ゲートの倍率','倍',2,5,1],['canV','大砲の弾の速さ','',200,1500,50],['canBrk','大砲の弾が壊すマス数','マス',1,30,1],['tunV','トンネルで運ぶ速さ','',200,1000,50],['boomV','爆発で飛ぶ速さ','',100,900,10],['boomR','爆風の半径','px',20,150,5],['dmgMax','爆風ダメージ(中心)','',0,200,5],['dmgMin','爆風ダメージ(端)','',0,200,5],['stuckT','停止とみなす時間','tick',30,240,10],['hitDmg','接触ダメージ','',0,20,1],['flare','盤面の下辺の幅(上辺の何倍)','倍',1,1.5,.05],['sideG','左右の端のやり直しゴールの幅(下辺の何分の1)','',0,.25,.025],['tunLen','トンネルの長さの上限(盤面の高さの何倍)','倍',.1,1,.01],['tunSlope','トンネルの横ずれの上限(縦の長さの何倍)','倍',0,1,.05],['gateLow','×3ゲートを置けない下側の範囲(盤面の高さの何倍)','倍',0,.6,.01],['bumpJit','バンパーで跳ね返る向きのブレ(0.1≒±6°)','',0,.5,.01],['canJit','大砲の撃ち出す向きのブレ(0.05≒±3°)','',0,.3,.01],['brkBall','ブロックのマスが壊れたらその場に玉を出す(1=出す)','',0,1,1]];
const air=()=>1-RS.airPct/100;
/* 盤面:上辺の幅 W、下辺の幅 W×flare(1なら長方形、1より大きいと台形)。
   下辺の左右の端 sideG ぶんは誰のものでもない「やり直しゴール」(入った玉はランダムな位置から打ち直し)。残りを人数で等分する */
const EXW=()=>(RS.flare-1)*W/2;                 // 下辺で左右それぞれに広がる幅
const xL=y=>-EXW()*y/H,xR=y=>W+EXW()*y/H;      // 高さ y での左右の壁の位置
const SG=()=>W*RS.flare*RS.sideG;               // やり直しゴール1つの幅
const goalW=N=>(W*RS.flare-2*SG())/N;           // 色のゴール1つの幅
const goalX=(N,i)=>-EXW()+SG()+i*goalW(N);      // i 番目のゴールの左端
const PC=['#ff4d6d','#3b8bff','#ffc21a','#22c47a'],PN=['赤','青','黄','緑'];
// バージョン表記。公開版は読み込みURLの ?v=コミットID も並べて出す
const VERSION='0.13.0',BUILD=((document.currentScript&&/[?&]v=(\w+)/.exec(document.currentScript.src))||[])[1]||'dev';
const STAMPS=['👍','😂','😮','😱','🔥','👏','🙏','💥','😭','🎉']; // 待ち時間に貼れる絵文字

/* ---------------- grids ---------------- */
// 左右対称を優先して、どちらも列数を奇数にし、横幅ちょうどに収める(真ん中に1列ある)
// 正方形は19列(1マス 540/19 ≒ 28.4px、縦は置ける範囲に入る20段)。六角形は21列(外接半径 540/32)で中央の列 q=10 が軸
const CELL=W/19,NC=19,NR=Math.floor((GYB-GY0)/CELL),HR=W/32,HH=HR*SQ3;
const HD=[[1,0],[1,-1],[0,-1],[-1,0],[-1,1],[0,1]];
const GRIDS={
  sq:{rotN:4,rotDeg:90,
    center:(c,r)=>[c*CELL+CELL/2,GY0+r*CELL+CELL/2],
    verts:(c,r)=>{const x0=c*CELL,y0=GY0+r*CELL;return[[x0,y0],[x0+CELL,y0],[x0+CELL,y0+CELL],[x0,y0+CELL]]},
    dirs:[[0,-1],[1,0],[0,1],[-1,0]],edge:i=>[i,(i+1)%4],
    ok:(c,r)=>c>=0&&c<NC&&r>=0&&r<NR,
    at:(x,y)=>[Math.floor(x/CELL),Math.floor((y-GY0)/CELL)]},
  hex:{rotN:6,rotDeg:60,
    center:(q,r)=>[HR+1.5*HR*q,GY0+HH/2+HH*(r+q/2)],
    verts:(q,r)=>{const[x,y]=GRIDS.hex.center(q,r);return[[x+HR,y],[x+HR/2,y+HH/2],[x-HR/2,y+HH/2],[x-HR,y],[x-HR/2,y-HH/2],[x+HR/2,y-HH/2]]},
    dirs:HD,edge:i=>[[0,1],[5,0],[4,5],[3,4],[2,3],[1,2]][i],
    ok:(q,r)=>{const[x,y]=GRIDS.hex.center(q,r);return x-HR>=-.01&&x+HR<=W+.01&&y-HH/2>=GY0-.01&&y+HH/2<=GYB+.01},
    at:(x,y)=>{const qf=(x-HR)/(1.5*HR),rf=(y-GY0-HH/2)/HH-qf/2,sf=-qf-rf;let q=Math.round(qf),r=Math.round(rf),s=Math.round(sf);const dq=Math.abs(q-qf),dr=Math.abs(r-rf),ds=Math.abs(s-sf);if(dq>dr&&dq>ds)q=-r-s;else if(dr>ds)r=-q-s;return[q,r]}}
};
const gridOf=w=>GRIDS[w.grid];
const kk=(c,r)=>(c+64)*256+(r+64);
function allCells(g){const a=[];if(g===GRIDS.sq){for(let r=0;r<NR;r++)for(let c=0;c<NC;c++)a.push([c,r])}else{for(let q=0;q<24;q++)for(let r=-12;r<26;r++)if(g.ok(q,r))a.push([q,r])}return a}

/* pieces */
const TET={I:[[0,0],[1,0],[2,0],[3,0]],O:[[0,0],[1,0],[0,1],[1,1]],T:[[0,0],[1,0],[2,0],[1,1]],S:[[1,0],[2,0],[0,1],[1,1]],Z:[[0,0],[1,0],[1,1],[2,1]],L:[[0,0],[0,1],[0,2],[1,2]],J:[[1,0],[1,1],[1,2],[0,2]]};
const HEXT={棒:[[0,0],[1,0],[-1,0],[2,0]],ハチ:[[0,0],[1,0],[1,-1],[0,-1]],ピストル:[[0,0],[1,0],[1,-1],[-1,0]],プロペラ:[[0,0],[1,0],[0,-1],[-1,1]],カギ:[[0,0],[1,0],[0,-1],[2,0]],ナミ:[[0,0],[1,0],[0,-1],[2,-1]],クの字:[[0,0],[1,0],[0,-1],[1,1]]};
const FLOWER=[[0,0],...HD];
/* ギミック。sq/hex は置くマス(1つ目のかたまり)。two:2回クリックで置く(ワープの出口・トンネルの出口)。aim:向きを回せる(大砲)。rot:形を回せる */
const GIM={
  bumper:{name:'バンパー',sq:[[0,0]],hex:[[0,0]],dirs:'none'},
  warp:{name:'ワープ',sq:[[0,0]],hex:[[0,0]],dirs:'none',two:1},
  gate:{name:'×3ゲート',sq:[[0,0],[1,0]],hex:[[0,0],[1,0]],dirs:'none',rot:1},
  tunnel:{name:'トンネル',sq:[[0,0],[1,0]],hex:[[0,0],[1,0]],dirs:'none',two:1,rot:1},
  cannon:{name:'大砲',sq:[[0,0],[1,0],[2,0]],hex:[[0,0],[1,0],[0,1]],dirs:'aim'}};
/* 大砲の向き:R120 の番号。上半分(0=右、60=左、90=真上、60〜119 と 0)だけに丸める */
const canA=a=>{a=((a|0)%120+120)%120;return a===0||a>=60?a:a<30?0:60};
const CAN_R={sq:13,hex:16}   /* 3マスに収まる大きさ(四角は横3マスの中央、六角は3つが接する頂点が中心) */,CAN_HOLD=12;
const isTet=k=>!!(TET[k]||HEXT[k]);
const nameOf=k=>TET[k]?k+'ミノ':HEXT[k]?k:GIM[k].name;
function rotSq(cells,rot){let c=cells;for(let i=0;i<rot;i++)c=c.map(([x,y])=>[-y,x]);const mx=Math.min(...c.map(p=>p[0])),my=Math.min(...c.map(p=>p[1]));return c.map(([x,y])=>[x-mx,y-my])}
const rotHex=(cells,rot)=>{let c=cells;for(let i=0;i<rot;i++)c=c.map(([q,r])=>[-r,q+r]);return c};
/* absolute cells of a piece anchored at hovered cell (hc,hr) */
function placeCells(grid,kind,rot,hc,hr){
  const gr=GIM[kind]&&GIM[kind].rot;   // 回せるギミック(ゲート・トンネル)は形も回す
  if(grid==='hex'){const base=HEXT[kind]||GIM[kind].hex;return rotHex(base,isTet(kind)||gr?rot%6:0).map(([q,r])=>[hc+q,hr+r])}
  const cs=TET[kind]?rotSq(TET[kind],rot):gr?rotSq(GIM[kind].sq,rot%4):GIM[kind].sq;
  const w=Math.max(...cs.map(p=>p[0]))+1,h=Math.max(...cs.map(p=>p[1]))+1,ac=hc-Math.floor((w-1)/2),ar=hr-Math.floor((h-1)/2);
  return cs.map(([x,y])=>[ac+x,ar+y]);
}
/* ex:ワープは出口のマス {bc,br}、トンネルは出口までの段数 {k} */
function initSt(kind,rot,hc,hr,ex){
  if(kind==='warp')return{bc:ex&&ex.bc!=null?ex.bc:hc,br:ex&&ex.br!=null?ex.br:hr};
  if(kind==='tunnel')return{k:ex&&ex.k?ex.k|0:0,dc:ex&&ex.dc?ex.dc|0:0}; // 出口は入口から 列+dc・行+k ずらした位置
  if(kind==='cannon')return{a:canA(ex&&ex.a!=null?ex.a:90),load:0,t:0};
  return{};
}
/* ギミックが占めるマス。ワープは入口+出口、トンネルは入口2マス+真下の出口2マス */
function gimFp(grid,p){
  const a=placeCells(grid,p.kind,p.rot|0,p.c,p.r);
  if(p.kind==='warp'&&(p.st.bc!==p.c||p.st.br!==p.r))a.push([p.st.bc,p.st.br]);
  if(p.kind==='tunnel'&&p.st.k>0)a.push(...a.map(([c,r])=>[c+(p.st.dc|0),r+p.st.k]));
  return a;
}
const mainN=p=>p.kind==='warp'?1:p.kind==='tunnel'?2:p.fp.length;
function makePiece(w,kind,rot,hc,hr,owner,ex){const p={id:w.nextId++,kind,rot,c:hc,r:hr,owner,st:initSt(kind,rot,hc,hr,ex)};if(isTet(kind))p.cells=placeCells(w.grid,kind,rot,hc,hr).map(([x,y])=>({c:x,r:y,hp:100}));else{p.hp=100;p.fp=gimFp(w.grid,p)}return p}
const cellsOf=p=>isTet(p.kind)?p.cells.map(q=>[q.c,q.r]):p.fp;
const cellC=(grid,c)=>GRIDS[grid].center(c[0],c[1]);
/* 1つ目のかたまり(ワープの入口・トンネルの入口)の中心 */
function gimCenter(p,grid){const n=mainN(p);let sx=0,sy=0;for(let i=0;i<n;i++){const z=cellC(grid,p.fp[i]);sx+=z[0];sy+=z[1]}return[sx/n,sy/n]}

/* ---------------- geometry (deterministic: + - * / sqrt only) ---------------- */
function closest(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy;let t=l2>0?((px-ax)*dx+(py-ay)*dy)/l2:0;t=t<0?0:t>1?1:t;return[ax+dx*t,ay+dy*t]}
function ptSeg(px,py,ax,ay,bx,by){const c=closest(px,py,ax,ay,bx,by),dx=px-c[0],dy=py-c[1];return Math.sqrt(dx*dx+dy*dy)}
function ptShape(x,y,s){if(s.k===0){const dx=x-s.x,dy=y-s.y;return Math.sqrt(dx*dx+dy*dy)-s.r}return ptSeg(x,y,s.ax,s.ay,s.bx,s.by)-s.r}
function ptPoly(px,py,v){let inside=false;for(let i=0,j=v.length-1;i<v.length;j=i++){const[xi,yi]=v[i],[xj,yj]=v[j];if((yi>py)!==(yj>py)&&px<(xj-xi)*(py-yi)/(yj-yi)+xi)inside=!inside}if(inside)return 0;let d=1e9;for(let i=0;i<v.length;i++){const a=v[i],b=v[(i+1)%v.length];d=Math.min(d,ptSeg(px,py,a[0],a[1],b[0],b[1]))}return d}
function C(x,y,r,o){const s={k:0,x,y,r,e:RS.eBlock};Object.assign(s,o);s.x0=x-r;s.x1=x+r;s.y0=y-r;s.y1=y+r;return s}
function S(ax,ay,bx,by,r,o){const s={k:1,ax,ay,bx,by,r,e:RS.eBlock};Object.assign(s,o);s.x0=Math.min(ax,bx)-r;s.x1=Math.max(ax,bx)+r;s.y0=Math.min(ay,by)-r;s.y1=Math.max(ay,by)+r;return s}

function gimShapes(p,grid){
  const [x,y]=gimCenter(p,grid),pid=p.id;
  switch(p.kind){
    case'bumper':{const h=grid==='hex'?10:12,o={pid,bump:1};return[S(x-h,y-h,x+h,y-h,3,o),S(x+h,y-h,x+h,y+h,3,o),S(x+h,y+h,x-h,y+h,3,o),S(x-h,y+h,x-h,y-h,3,o)]}
    case'cannon':return[C(x,y,CAN_R[grid],{pid,can:1})];
  }
  return[];  // ワープ・ゲート・トンネルは当たり判定なし(通過で反応する)
}
/* outer edges of all block cells (shared edges removed so balls roll smoothly over seams) */
function cellShapesOf(pieces,grid){
  const g=GRIDS[grid],occ=new Set();for(const p of pieces)if(isTet(p.kind))for(const q of p.cells)occ.add(kk(q.c,q.r));
  const out=[];
  for(const p of pieces){if(!isTet(p.kind))continue;p.cells.forEach((q,i)=>{const v=g.verts(q.c,q.r),o={pid:p.id,ci:i};
    g.dirs.forEach(([dc,dr],k)=>{if(occ.has(kk(q.c+dc,q.r+dr)))return;const[a,b]=g.edge(k);out.push(S(v[a][0],v[a][1],v[b][0],v[b][1],1.5,o))})})}
  return out;
}
function dividerShapes(N){const a=[],e=SG()>0?1:0;for(let i=1-e;i<N+e;i++){const bx=goalX(N,i);a.push(S(bx,DIVY,bx,H+20,2,{wall:1}))}return a}

/* ---------------- world ---------------- */
function newWorld(N,grid){return{N,grid:grid||'sq',shift:0,pieces:[],nextId:1,balls:[],tally:[0,0,0,0],ev:[],done:[],tick:0,shot:0,seed:12345,cs:null}}
function cloneWorld(w){return{N:w.N,grid:w.grid,shift:w.shift,pieces:w.pieces.map(p=>({...p,st:{...p.st},cells:p.cells?p.cells.map(q=>({...q})):undefined,fp:p.fp?p.fp.map(q=>[...q]):undefined})),nextId:w.nextId,balls:[],tally:[...w.tally],ev:[],done:[],tick:0,shot:0,seed:w.seed,cs:null}}
const pById=(w,id)=>w.pieces.find(p=>p.id===id);
function rng(seed,a,b,c){let h=(seed^Math.imul(a|0,0x9E3779B1)^Math.imul(b|0,0x85EBCA77)^Math.imul(c|0,0xC2B2AE3D))|0;h=Math.imul(h^(h>>>16),0x7feb352d);h=Math.imul(h^(h>>>15),0x846ca68b);h^=h>>>16;return(h>>>0)/4294967296}
function addBall(w,x,y,vx,vy){const b={id:w.nextId++,x,y,vx,vy,age:0,boom:0,hs:0,hx:new Float64Array(241),hy:new Float64Array(241),pt:[],ct:[],got:[],val:1,held:0,proj:0,tun:null,nc:0,brk:0,wp:0,we:0,dead:null};w.balls.push(b);return b}
function fire(w,step,dir){const b=addBall(w,30+15*step,RAILY,dir*RS.inherit,RS.drop);w.shot=b.id;return b}
function inPlay(w){return w.balls.length>0}
function shapesNow(w){if(!w.cs)w.cs=cellShapesOf(w.pieces,w.grid);const out=w.cs.slice();for(const p of w.pieces)if(!isTet(p.kind))out.push(...gimShapes(p,w.grid));return out.concat(dividerShapes(w.N))}
const ckey=s=>s.pid*8+(s.ci!=null?s.ci:7);
// 向きのブレ:速度 (vx,vy) に垂直な成分を (2u-1)×J だけ足して、元の速さに戻す(三角関数を使わない。u は rng から)
function jit(b,u,J){if(!(J>0))return;const L=Math.sqrt(b.vx*b.vx+b.vy*b.vy);if(L<1e-9)return;const e=(u*2-1)*J,x=b.vx-b.vy*e,y=b.vy+b.vx*e,L2=Math.sqrt(x*x+y*y);b.vx=x*L/L2;b.vy=y*L/L2}
const BALL_MAX=120; // 壊れたマスから出る玉も含めた、盤面の玉の上限
function dmg(p,ci,v){if(ci!=null)p.cells[ci].hp-=v;else p.hp-=v}
function hit(w,b,p,s,cx,cy){
  dmg(p,s.ci,RS.hitDmg);
  if(p.kind==='bumper'&&!b.got.includes(p.id)){b.got.push(p.id);w.tally[p.owner]+=b.val;const c=gimCenter(p,w.grid);w.ev.push({t:'score',p:p.owner,v:b.val,x:c[0],y:c[1]-24})} // ×3ゲートの倍率も効く
  w.ev.push({t:'hit',pid:p.id,x:cx,v:Math.sqrt(b.vx*b.vx+b.vy*b.vy)});
}
function resolve(w,b,s){
  if(b.x+BR<s.x0||b.x-BR>s.x1||b.y+BR<s.y0||b.y-BR>s.y1)return;
  let cx,cy;if(s.k===0){cx=s.x;cy=s.y}else{const c=closest(b.x,b.y,s.ax,s.ay,s.bx,s.by);cx=c[0];cy=c[1]}
  const dx=b.x-cx,dy=b.y-cy,d2=dx*dx+dy*dy,R=s.r+BR;if(d2>=R*R)return;
  const p=s.pid?pById(w,s.pid):null;
  // 大砲:空いていれば玉を込める(撃ち出した直後の玉は込めない)
  if(s.can&&p&&p.st.load===0&&b.nc!==p.id){b.held=p.id;b.x=cx;b.y=cy;b.vx=0;b.vy=0;b.hs=b.age;p.st.load=1;p.st.t=CAN_HOLD;w.ev.push({t:'canIn',x:cx,y:cy});return}
  const d=Math.sqrt(d2);let nx=0,ny=-1;if(d>1e-9){nx=dx/d;ny=dy/d}
  b.x=cx+nx*R;b.y=cy+ny*R;
  if(s.bump){b.vx=nx*RS.bump;b.vy=ny*RS.bump;jit(b,rng(w.seed,b.id,b.age,71),RS.bumpJit)}
  else{const e=s.wall?RS.eWall:RS.eBlock;let rvx=b.vx,rvy=b.vy;const vn=rvx*nx+rvy*ny;
    if(vn<0){rvx-=(1+e)*vn*nx;rvy-=(1+e)*vn*ny;if(vn<-20){const v2=rvx*nx+rvy*ny,tx=rvx-v2*nx,ty=rvy-v2*ny;rvx-=tx*RS.fr;rvy-=ty*RS.fr}b.vx=rvx;b.vy=rvy}}
  if(p){const k=ckey(s);if(!b.ct.includes(k)){b.ct.push(k);if(!b.pt.includes(k))hit(w,b,p,s,cx,cy)}}
}
const free=b=>!b.held&&!b.tun&&!b.proj;
function collideBalls(w){const B=w.balls;for(let i=0;i<B.length;i++)for(let j=i+1;j<B.length;j++){const a=B[i],c=B[j];if(a.dead||c.dead||!free(a)||!free(c))continue;const dx=c.x-a.x,dy=c.y-a.y,d2=dx*dx+dy*dy;if(d2>=4*BR*BR||d2<1e-12)continue;const d=Math.sqrt(d2),nx=dx/d,ny=dy/d,o=(2*BR-d)/2;a.x-=nx*o;a.y-=ny*o;c.x+=nx*o;c.y+=ny*o;const vr=(c.vx-a.vx)*nx+(c.vy-a.vy)*ny;if(vr<0){const j2=-(1+RS.eBall)*vr/2;a.vx-=j2*nx;a.vy-=j2*ny;c.vx+=j2*nx;c.vy+=j2*ny}}}
/* 大砲の弾:ブロックのマスは触れたそばから壊して突き抜ける。それ以外(ギミック・仕切り・外壁)に当たったら普通の玉に戻る */
function projStep(w,b,shapes){
  const g=gridOf(w);
  for(const p of w.pieces){if(!isTet(p.kind))continue;for(const q of p.cells){if(q.hp<=0)continue;const c=g.center(q.c,q.r),dx=b.x-c[0],dy=b.y-c[1];if(dx*dx+dy*dy>40*40)continue;if(ptPoly(b.x,b.y,g.verts(q.c,q.r))<BR){q.hp=0;w.ev.push({t:'blast',x:c[0],y:c[1]});if(++b.brk>=RS.canBrk){b.proj=0;return}}}}
  for(const s of shapes){if(s.ci!=null)continue;if(b.x+BR<s.x0||b.x-BR>s.x1||b.y+BR<s.y0||b.y-BR>s.y1)continue;if(s.pid===b.nc)continue;if(ptShape(b.x,b.y,s)<BR){b.proj=0;return}}
  if(b.x<xL(b.y)+BR||b.x>xR(b.y)-BR||b.y<BR)b.proj=0;
}
/* 左右の壁(斜め)。内向きの法線 n に沿って押し戻し、法線方向の速さを反発係数で返す */
function sideWalls(b){
  const e=EXW(),L=Math.sqrt(H*H+e*e),nx=H/L,ny=e/L;
  let d=(b.x-xL(b.y))*nx;                         // 左の壁からの距離(n=(nx,ny))
  if(d<BR){b.x+=nx*(BR-d);b.y+=ny*(BR-d);const vn=b.vx*nx+b.vy*ny;if(vn<0){b.vx-=(1+RS.eWall)*vn*nx;b.vy-=(1+RS.eWall)*vn*ny}}
  d=(xR(b.y)-b.x)*nx;                             // 右の壁からの距離(n=(-nx,ny))
  if(d<BR){b.x-=nx*(BR-d);b.y+=ny*(BR-d);const vn=-b.vx*nx+b.vy*ny;if(vn<0){b.vx+=(1+RS.eWall)*vn*nx;b.vy-=(1+RS.eWall)*vn*ny}}
}
/* 通過で反応するギミック(ワープ・ゲート・トンネル入口) */
function triggers(w,b){
  const G=w.grid;
  if(b.wp){const p=pById(w,b.wp);if(!p)b.wp=0;else{const e=cellC(G,p.fp[b.we]||p.fp[0]),dx=b.x-e[0],dy=b.y-e[1];if(dx*dx+dy*dy>20*20)b.wp=0}}
  for(const p of w.pieces){
    if(p.kind==='warp'&&p.fp.length===2&&b.wp!==p.id){for(let i=0;i<2;i++){const e=cellC(G,p.fp[i]),dx=b.x-e[0],dy=b.y-e[1];if(dx*dx+dy*dy<12*12){const o=cellC(G,p.fp[1-i]);w.ev.push({t:'warp',x:e[0],y:e[1],x2:o[0],y2:o[1]});b.x=o[0];b.y=o[1];b.wp=p.id;b.we=1-i;b.hs=b.age;return}}}
    else if(p.kind==='gate'&&!b.got.includes(p.id)){const a=cellC(G,p.fp[0]),c=cellC(G,p.fp[1]);if(ptSeg(b.x,b.y,a[0],a[1],c[0],c[1])<12){b.got.push(p.id);b.val*=RS.gateM;w.ev.push({t:'gate',x:(a[0]+c[0])/2,y:(a[1]+c[1])/2,v:b.val})}}
    else if(p.kind==='tunnel'&&p.fp.length===4){const a=cellC(G,p.fp[0]),c=cellC(G,p.fp[1]);if(ptSeg(b.x,b.y,a[0],a[1],c[0],c[1])<12){
      if((p.rot|0)%(w.grid==='hex'?6:4)||p.st.dc){ // 回したり斜めにしたトンネル:入口の線分上の位置から、出口の同じ割合の位置へまっすぐ運ぶ
        const ea=cellC(G,p.fp[2]),ec=cellC(G,p.fp[3]),dx=c[0]-a[0],dy=c[1]-a[1];let t=((b.x-a[0])*dx+(b.y-a[1])*dy)/(dx*dx+dy*dy);t=t<0?0:t>1?1:t;
        const x=a[0]+dx*t,y=a[1]+dy*t,tx=ea[0]+(ec[0]-ea[0])*t,ty=ea[1]+(ec[1]-ea[1])*t;
        b.x=x;b.y=y;b.vx=0;b.vy=0;b.proj=0;b.tun={y:ty,x:tx,sx:(tx-x)/(ty-y)};b.hs=b.age;w.ev.push({t:'tunIn',x,y});return}
      const ea=cellC(G,p.fp[2]),ec=cellC(G,p.fp[3]),lo=Math.min(a[0],c[0]),hi=Math.max(a[0],c[0]),x=b.x<lo?lo:b.x>hi?hi:b.x,t=hi>lo?(x-a[0])/(c[0]-a[0]):0;
      b.x=x;b.vx=0;b.vy=0;b.proj=0;b.tun={y:ea[1]+(ec[1]-ea[1])*t};b.hs=b.age;w.ev.push({t:'tunIn',x,y:b.y});return}}
  }
}
function substep(w,shapes){
  for(const b of w.balls){
    if(b.dead||b.held)continue;
    if(b.tun){b.y+=RS.tunV*DT;if(b.tun.sx!==undefined)b.x+=b.tun.sx*RS.tunV*DT;if(b.y>=b.tun.y){b.y=b.tun.y;const sx=b.tun.sx;if(sx!==undefined)b.x=b.tun.x;b.tun=null;b.vx=sx!==undefined?sx*RS.tunV*.5:0;b.vy=RS.tunV*.5; /* 管の向きに沿って出す */b.hs=b.age;w.ev.push({t:'tunOut',x:b.x,y:b.y})}continue}
    if(b.nc){const p=pById(w,b.nc);if(!p)b.nc=0;else{const c=gimCenter(p,w.grid),dx=b.x-c[0],dy=b.y-c[1];const rr=CAN_R[w.grid]+BR+12;if(dx*dx+dy*dy>rr*rr)b.nc=0}}
    if(!b.proj)b.vy+=RS.g*DT;b.x+=b.vx*DT;b.y+=b.vy*DT;b.ct=[];
    if(b.proj)projStep(w,b,shapes);
    if(!b.proj)for(let pass=0;pass<3;pass++){for(const s of shapes){resolve(w,b,s);if(b.dead||b.held)break}if(b.dead||b.held)break}
    if(b.dead||b.held)continue;
    sideWalls(b);
    if(b.y<BR){b.y=BR;if(b.vy<0)b.vy=-b.vy*RS.eWall}
    b.pt=b.ct;
    triggers(w,b);
    if(b.y>GOALY&&SG()>0&&(b.x<goalX(w.N,0)||b.x>goalX(w.N,w.N))){if((b.rf|0)<RF_MAX)refire(w,b);else{b.dead='side';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'side'})}continue}
    if(b.y>GOALY){let i=Math.floor((b.x-goalX(w.N,0))/goalW(w.N));i=i<0?0:i>=w.N?w.N-1:i;const own=(i+w.shift)%w.N;w.tally[own]+=b.val;w.ev.push({t:'goal',p:own,v:b.val,x:b.x,y:GOALY,bid:b.id});b.dead='goal';b.res='g'+own}
  }
  collideBalls(w);
}
// やり直しゴールに入った玉:同じ玉を発射レールのランダムな位置(玉のIDと回数から決まる)に戻し、ふつうの発射と同じ速さで打ち直す。
// 倍率(val)と、通ったゲート・バンパーの記録(got)はそのまま持ち越す
const RF_MAX=30;
function refire(w,b){
  const n=b.rf|0,s=Math.min(32,Math.floor(rng(w.seed,b.id,n,61)*33)),d=rng(w.seed,b.id,n,62)<.5?-1:1,nx=30+15*s;
  w.ev.push({t:'refire',x:b.x,y:GOALY,nx,ny:RAILY,bid:b.id});
  b.x=nx;b.y=RAILY;b.vx=d*RS.inherit;b.vy=RS.drop;b.boom=0;b.age=0;b.hs=0;b.hx[0]=b.x;b.hy[0]=b.y;b.pt=[];b.ct=[];b.nc=0;b.brk=0;b.wp=0;b.we=0;b.proj=0;b.rf=n+1;
}
function explode(w,b){
  const R=RS.boomR,g=gridOf(w),boomDmg=d=>Math.floor(RS.dmgMax-(RS.dmgMax-RS.dmgMin)*d/R);
  for(const p of w.pieces){
    if(isTet(p.kind)){p.cells.forEach(q=>{const d=ptPoly(b.x,b.y,g.verts(q.c,q.r));if(d<=R){const v=boomDmg(d);q.hp-=v;const c=g.center(q.c,q.r);w.ev.push({t:'dmg',x:c[0],y:c[1],v})}})}
    else{const sh=gimShapes(p,w.grid);if(!sh.length)continue;let d=1e9;for(const s of sh)d=Math.min(d,Math.max(0,ptShape(b.x,b.y,s)));if(d<=R){const v=boomDmg(d);p.hp-=v;const c=gimCenter(p,w.grid);w.ev.push({t:'dmg',x:c[0],y:c[1],v})}}
  }
  for(const o of w.balls){if(o===b||o.dead||!free(o))continue;const dx=o.x-b.x,dy=o.y-b.y,d=Math.sqrt(dx*dx+dy*dy);if(d<R&&d>1e-9){o.vx+=dx/d*RS.push;o.vy+=dy/d*RS.push}}
  const u=rng(w.seed,b.id,b.age,b.boom),k=Math.min(24,Math.floor(u*25)),a=A25[k];
  b.vx=a[0]*RS.boomV;b.vy=-a[1]*RS.boomV;b.boom++;b.hs=b.age;
  w.ev.push({t:'boom',x:b.x,y:b.y,bid:b.id});
}
function tick(w){
  // 大砲:込めてから CAN_HOLD ティック後に、決めた向きへ撃ち出す
  for(const p of w.pieces){if(p.kind!=='cannon'||!p.st.load)continue;if(--p.st.t>0)continue;p.st.load=0;
    const b=w.balls.find(q=>q.held===p.id&&!q.dead);if(!b)continue;const[x,y]=gimCenter(p,w.grid),q=R120[p.st.a],o=CAN_R[w.grid]+BR+3;
    b.held=0;b.x=x+q[0]*o;b.y=y+q[1]*o;b.vx=q[0]*RS.canV;b.vy=q[1]*RS.canV;jit(b,rng(w.seed,b.id,b.age,72),RS.canJit);b.proj=1;b.brk=0;b.nc=p.id;b.hs=b.age;w.ev.push({t:'canFire',x,y,a:p.st.a})}
  const ar=air();
  for(const b of w.balls){if(!free(b))continue;b.vx*=ar;b.vy*=ar;const v2=b.vx*b.vx+b.vy*b.vy;if(v2>RS.vmax*RS.vmax){const v=Math.sqrt(v2);b.vx=b.vx/v*RS.vmax;b.vy=b.vy/v*RS.vmax}}
  const shapes=shapesNow(w);
  for(let k=0;k<SUB;k++)substep(w,shapes);
  const T=Math.min(240,RS.stuckT|0);
  for(const b of w.balls){
    if(b.dead)continue;
    b.age++;const k=b.age%241;b.hx[k]=b.x;b.hy[k]=b.y;
    if(!free(b))b.hs=b.age;
    else if(b.age-b.hs>=T){const j=(b.age-T)%241,dx=b.x-b.hx[j],dy=b.y-b.hy[j];if(dx*dx+dy*dy<RS.stuckD*RS.stuckD){if(b.boom<RS.boomMax)explode(w,b);else{b.dead='stuck';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'stuck'})}}}
    if(!b.dead&&b.age>RS.life){b.dead='time';w.ev.push({t:'vanish',x:b.x,y:b.y,why:'time'})}
  }
  for(const b of w.balls)if(b.dead){const r=b.res||b.dead;w.done.push({id:b.id,res:r});if(b.id===w.shot)w.res=r}
  w.balls=w.balls.filter(b=>!b.dead);
  let ch=false;
  for(const p of w.pieces){
    if(isTet(p.kind)){const n=p.cells.length,g=gridOf(w);p.cells.filter(q=>q.hp<=0).forEach(q=>{const c=g.center(q.c,q.r);w.ev.push({t:'break',x:c[0],y:c[1],p:p.owner});
      if(RS.brkBall&&w.balls.length<BALL_MAX){const nb=addBall(w,c[0],c[1],0,0);w.ev.push({t:'spawn',x:c[0],y:c[1],bid:nb.id})}}); /* 壊れたマスの場所に玉が生まれる */p.cells=p.cells.filter(q=>q.hp>0);if(p.cells.length!==n)ch=true}
    else if(p.hp<=0){const c=gimCenter(p,w.grid);w.ev.push({t:'break',x:c[0],y:c[1],p:p.owner,big:1})}
  }
  const n0=w.pieces.length;w.pieces=w.pieces.filter(p=>isTet(p.kind)?p.cells.length>0:p.hp>0);
  if(ch||w.pieces.length!==n0){w.cs=null;for(const b of w.balls)if(b.held&&!pById(w,b.held))b.held=0}
  w.tick++;
}
function runShot(w,step,dir,maxT){fire(w,step,dir);w.res=null;let n=0;while(inPlay(w)&&n<(maxT||20000)){tick(w);n++;if(w.ev.length>300)w.ev.length=0;if(w.done.length>50)w.done.length=0}return w.res||'time'}

/* ---------------- placement ---------------- */
function occupancy(pieces){const m=new Map();for(const p of pieces)for(const[c,r]of cellsOf(p))m.set(kk(c,r),p);return m}
// ゴールを塞ぐ配置の禁止(初期はなし)。オンラインではホストの設定を全員で使う
let goalBlock=false;
function validate(w,cand){
  const g=gridOf(w),cs=cellsOf(cand);
  for(const[c,r]of cs)if(!g.ok(c,r))return'盤面の外にはみ出します';
  const occ=occupancy(w.pieces);for(const[c,r]of cs)if(occ.has(kk(c,r)))return'他のブロックと重なっています';
  if(cand.kind==='gate'&&RS.gateLow>0){const lim=H*(1-RS.gateLow);for(const[c,r]of cs)if(g.center(c,r)[1]>lim)return'×3ゲートは盤面の下'+frac(RS.gateLow)+'に置けません'}
  if(cand.kind==='tunnel'&&cs.length===4){const e=tunErr(w.grid,cs);if(e)return e}
  if(goalBlock){const bad=reach(w,cand);if(bad.length)return`${bad.join('・')}のゴールが塞がります`}
  return'';
}
const frac=v=>Math.abs(v-1/3)<.005?'1/3':Math.round(v*100)+'%'; // 割合の表示
// トンネルの出口の条件:入口より2段以上下、長さ(入口と出口の中心の距離)は盤面の高さ×tunLen まで、横ずれは縦の長さ×tunSlope まで
function tunErr(grid,cs){const G=GRIDS[grid],m=(i,j)=>{const a=G.center(...cs[i]),b=G.center(...cs[j]);return[(a[0]+b[0])/2,(a[1]+b[1])/2]};
  const A=m(0,1),B=m(2,3),dx=B[0]-A[0],dy=B[1]-A[1],row=grid==='hex'?HH:CELL,L=H*RS.tunLen;
  if(dy<2*row-.01)return'出口は入口より2段以上下に置いてください';
  if(dx*dx+dy*dy>L*L+.01)return'トンネルが長すぎます(盤面の'+frac(RS.tunLen)+'まで)';
  if(Math.abs(dx)>dy*RS.tunSlope+.01)return'トンネルの傾きが大きすぎます';
  return''}
function reach(w,cand){
  const g=gridOf(w),ps=w.pieces.concat(cand?[cand]:[]);
  const shapes=cellShapesOf(ps,w.grid).concat(...ps.filter(p=>!isTet(p.kind)).map(p=>gimShapes(p,w.grid))).concat(dividerShapes(w.N));
  const occ=new Set();for(const p of ps)if(isTet(p.kind))for(const q of p.cells)occ.add(kk(q.c,q.r));
  const X0=-Math.ceil(EXW()/15)*15,CW=Math.round((W-2*X0)/15),CH=56,free=new Uint8Array(CW*CH),seen=new Uint8Array(CW*CH),q=[];
  for(let j=0;j<CH;j++)for(let i=0;i<CW;i++){const x=X0+7.5+15*i,y=7.5+15*j;if(x<xL(y)+BR||x>xR(y)-BR)continue;
    if(y>=GY0&&y<=GYB){const[gc,gr]=g.at(x,y);if(occ.has(kk(gc,gr)))continue}
    let ok=true;for(const s of shapes){if(x+16<s.x0||x-16>s.x1||y+16<s.y0||y-16>s.y1)continue;if(ptShape(x,y,s)<BR-2){ok=false;break}}free[j*CW+i]=ok?1:0}
  for(let i=0;i<CW;i++){const k=2*CW+i;if(free[k]){seen[k]=1;q.push(k)}}
  while(q.length){const k=q.pop(),i=k%CW,j=(k-i)/CW;for(const[a,b2]of[[1,0],[-1,0],[0,1],[0,-1]]){const ni=i+a,nj=j+b2;if(ni<0||nj<0||ni>=CW||nj>=CH)continue;const nk=nj*CW+ni;if(free[nk]&&!seen[nk]){seen[nk]=1;q.push(nk)}}}
  const bad=[];
  for(let s=0;s<w.N;s++){let ok=false;for(let j=0;j<CH&&!ok;j++){const y=7.5+15*j;if(y<GOALY+6)continue;for(let i=0;i<CW;i++){const x=X0+7.5+15*i;if(x>goalX(w.N,s)&&x<goalX(w.N,s+1)&&seen[j*CW+i]){ok=true;break}}}if(!ok)bad.push(PN[(s+w.shift)%w.N])}
  return bad;
}

/* ---------------- hash & codes ---------------- */
const rsList=()=>PARAMS.map(p=>RS[p[0]]);
function hashOf(w){const s=JSON.stringify([w.grid,w.N,w.shift,w.seed,rsList(),w.tally,w.pieces.map(p=>[p.id,p.kind,p.rot,p.c,p.r,p.owner,isTet(p.kind)?p.cells.map(q=>[q.c,q.r,q.hp]):p.hp,Object.keys(p.st).sort().map(k=>p.st[k])])]);let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0}return h.toString(16).padStart(8,'0')}
function encode(w,aim){const o={v:3,gr:w.grid,N:w.N,sh:w.shift,sd:w.seed,rs:Object.fromEntries(PARAMS.map(p=>[p[0],RS[p[0]]])),t:w.tally,p:w.pieces.map(p=>[p.kind,p.rot,p.c,p.r,p.owner,isTet(p.kind)?p.cells.map(q=>[q.c,q.r,q.hp]):p.hp,p.st]),a:aim};const b=new TextEncoder().encode(JSON.stringify(o));let s='';b.forEach(c=>s+=String.fromCharCode(c));return'B1.'+btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function decode(str){str=str.trim();if(!str.startsWith('B1.'))throw new Error('B1. で始まるコードではありません');let s=str.slice(3).replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);const o=JSON.parse(new TextDecoder().decode(u));
  if(![2,3,4].includes(o.N)||!Array.isArray(o.p))throw new Error('盤面の形式が正しくありません');
  const w=newWorld(o.N,o.gr==='hex'?'hex':'sq');w.shift=(o.sh|0)%o.N;w.seed=o.sd|0;if(Array.isArray(o.t))w.tally=o.t.slice(0,4).map(v=>v|0);
  let rs=null;if(o.rs&&typeof o.rs==='object'){rs={};for(const[k,,,mn,mx]of PARAMS){const v=+o.rs[k];if(isFinite(v))rs[k]=Math.max(mn,Math.min(mx,v))}}
  for(const q of o.p){const[k,rot,c,r,ow,hp,st]=q;if(!TET[k]&&!HEXT[k]&&!GIM[k])continue;if(TET[k]&&w.grid==='hex'||HEXT[k]&&w.grid==='sq')continue;const p=makePiece(w,k,(rot|0)%(GIM[k]?8:w.grid==='hex'?6:4),c|0,r|0,Math.max(0,Math.min(3,ow|0)));
    if(isTet(k)&&Array.isArray(hp)){p.cells=hp.map(z=>({c:z[0]|0,r:z[1]|0,hp:Math.max(1,Math.min(100,+z[2]||100))}))}else if(!isTet(k))p.hp=Math.max(1,Math.min(100,+hp||100));
    if(st&&typeof st==='object'){Object.keys(p.st).forEach(key=>{if(typeof st[key]==='number')p.st[key]=st[key]|0});if(k==='cannon'){if(typeof st.a!=='number'&&typeof st.d==='number')p.st.a=(st.d&7)*15;p.st.a=((p.st.a%120)+120)%120}}if(!isTet(k)){p.fp=gimFp(w.grid,p);if(p.fp.some(([a,b])=>!GRIDS[w.grid].ok(a,b)))continue}w.pieces.push(p)}
  return{w,aim:Array.isArray(o.a)?o.a:null,rs};
}

/* ---------------- app state ---------------- */
let world=newWorld(4,'sq');
const ui={simG:true,cpuN:0,cpuLv:1,balls:[10,15],tool:'T',rot:0,canV:90,offTimer:true,owner:0,mode:'timing',sweepT:3,swStep:0,swDir:1,swAcc:0,pos:16,dir:1,guide:'none',speed:.5,restore:false,hover:null,touchPrev:null,ghosts:[],ver:0,bulk:null,bulkRunning:false,rndN:12,tab:'t',rdN:10,rdGap:18,winTab:'match',drag:null,view:(()=>{try{return localStorage.getItem('tamatori-blocklab-view')==='flat'?'flat':'persp'}catch(e){return'persp'}})()};
let undoS=[],redoS=[],live=null,vcache={key:'',msg:''};
/* 試合の流れ:what は置くもの(t=ブロック/g=ギミック)、rounds は1人が置く数(1つ置くごとに次の人へ) */
const FLOW=[{k:'place',what:'t',rounds:3},{k:'place',what:'g',rounds:1,sim:1},{k:'drop',n:10},{k:'place',what:'g',rounds:1,sim:1},{k:'place',what:'t',rounds:3},{k:'drop',n:15}];
/* match:{ph:何番目の段階, order:置く順, turn:段階内の何手目, seed:試合の種, base:先手, gap:落とす間隔, q:ブロックの山, bags:山を作った回数,
   dropping, done, net:オンラインか, me:自分の番号, names:表示名, acts:適用待ちの行動, gone:抜けた人, wait:自分の行動の返事待ち, lost:切断理由} */
let match=null;
const inMatch=()=>!!(match&&!match.done);
function snap(){return JSON.stringify({N:world.N,grid:world.grid,shift:world.shift,pieces:world.pieces,nextId:world.nextId,seed:world.seed})}
function restoreSnap(s){const o=JSON.parse(s);const gc=o.grid!==world.grid;Object.assign(world,{N:o.N,grid:o.grid,shift:o.shift,pieces:o.pieces,nextId:o.nextId,seed:o.seed,cs:null});cancelPend();if(gc)gridChanged();changed()}
function pushUndo(){undoS.push(snap());if(undoS.length>100)undoS.shift();redoS=[]}
function changed(){world.cs=null;ui.ver++;vcache.key='';ui.bulk=null;gcache.clear();drawBulk();refreshUI()}
const tetKinds=()=>Object.keys(world.grid==='hex'?HEXT:TET);
function sampleBoard(N,grid){
  const w=newWorld(N,grid);
  if(grid==='hex'){randomInto(w,12,true,()=>Math.random());return w}
  const L=[['T',0,4,2,0],['I',1,13,2,1],['S',0,8,5,2],['bumper',0,11,7,3],['L',0,2,9,1],['gate',0,8,9,2],['Z',0,10,14,0],['O',0,16,16,2],['J',1,1,16,3],
    ['warp',0,3,6,0,{bc:15,br:12}],['tunnel',0,12,4,1,{k:6}],['cannon',0,5,13,3,{a:75}],['bumper',0,15,8,1]];
  for(const[k,rot,c,r,ow,ex]of L){const p=makePiece(w,k,rot,c,r,ow%N,ex);if(!validate(w,p))w.pieces.push(p);else w.nextId--}
  w.pieces.filter(p=>isTet(p.kind)).forEach((p,i)=>p.cells.forEach((q,j)=>{if((i+j)%3===0)q.hp=40+((i*17+j*29)%50)}));
  return w;
}
function randomInto(w,n,withG,R){
  const cells=allCells(GRIDS[w.grid]),tk=Object.keys(w.grid==='hex'?HEXT:TET),gk=Object.keys(GIM);let placed=0,tries=0;
  while(placed<n&&tries<n*60){tries++;const useG=withG&&R()<.3;const kind=useG?gk[Math.floor(R()*gk.length)]:tk[Math.floor(R()*tk.length)];
    const rot=Math.floor(R()*(isTet(kind)?GRIDS[w.grid].rotN:8));const[c,r]=cells[Math.floor(R()*cells.length)];
    const ex=kind==='warp'?(([bc,br])=>({bc,br}))(cells[Math.floor(R()*cells.length)]):kind==='tunnel'?{k:2+Math.floor(R()*5),dc:0}:kind==='cannon'?{a:60+Math.floor(R()*61)}:null;
    const p=makePiece(w,kind,rot,c,r,Math.floor(R()*w.N),ex);if(kind==='warp'&&p.fp.length<2){w.nextId--;continue}
    if(!validate(w,p)){w.pieces.push(p);placed++}else w.nextId--}
  return placed;
}

/* ---------------- three.js ---------------- */
const view=document.getElementById('view');
const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;view.appendChild(renderer.domElement);
const scene=new THREE.Scene(),perspCam=new THREE.PerspectiveCamera(40,1,1,3000),orthoCam=new THREE.OrthographicCamera(-1,1,1,-1,1,3000);let camera=perspCam;
scene.add(new THREE.HemisphereLight(0xffffff,0xaebcff,1.1));
const sun=new THREE.DirectionalLight(0xffffff,1.6);sun.position.set(-30,45,90);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-36,right:36,top:52,bottom:-52,near:10,far:250});sun.shadow.bias=-0.0006;scene.add(sun);scene.add(sun.target);
const grad=new THREE.DataTexture(new Uint8Array([95,185,255]),3,1,THREE.RedFormat);grad.minFilter=grad.magFilter=THREE.NearestFilter;grad.needsUpdate=true;
const toonC={};const toon=(c,o)=>{const k=c+(o?JSON.stringify(o):'');if(!o&&toonC[k])return toonC[k];const m=new THREE.MeshToonMaterial(Object.assign({color:c,gradientMap:grad},o||{}));if(!o)toonC[k]=m;return m};
const fresh=c=>new THREE.MeshToonMaterial({color:c,gradientMap:grad});
const olMat=new THREE.ShaderMaterial({uniforms:{t:{value:.13},c:{value:new THREE.Color('#1d2550')}},vertexShader:'uniform float t;void main(){vec3 p=position+normal*t;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}',fragmentShader:'uniform vec3 c;void main(){gl_FragColor=vec4(c,1.0);}',side:THREE.BackSide});
function M(geo,mat,ol){const m=new THREE.Mesh(geo,mat);m.castShadow=true;if(ol!==false)m.add(new THREE.Mesh(geo,olMat));return m}
const X=px=>(px-270)/10,Y=py=>(420-py)/10,DEP=2.4;
const gcache=new Map(),geoC={};
function capGeo(len,r){const k='c'+len.toFixed(2)+'_'+r;if(geoC[k])return geoC[k];const s=new THREE.Shape(),h=len/2;s.moveTo(-h,-r);s.lineTo(h,-r);s.absarc(h,0,r,-Math.PI/2,Math.PI/2,false);s.lineTo(-h,r);s.absarc(-h,0,r,Math.PI/2,Math.PI*1.5,false);const g=new THREE.ExtrudeGeometry(s,{depth:DEP-.3,bevelEnabled:true,bevelThickness:.15,bevelSize:.12,bevelSegments:2,curveSegments:10});g.translate(0,0,.15);return geoC[k]=g}
function cylGeo(r,h){const k='y'+r+'_'+h;if(geoC[k])return geoC[k];const g=new THREE.CylinderGeometry(r,r,h,24);g.rotateX(Math.PI/2);g.translate(0,0,h/2);return geoC[k]=g}
function boxGeo(sz,rad,dep){const k='b'+sz+'_'+rad+'_'+dep;if(geoC[k])return geoC[k];const s=new THREE.Shape(),h=sz/2,r=rad;s.moveTo(-h+r,-h);s.lineTo(h-r,-h);s.quadraticCurveTo(h,-h,h,-h+r);s.lineTo(h,h-r);s.quadraticCurveTo(h,h,h-r,h);s.lineTo(-h+r,h);s.quadraticCurveTo(-h,h,-h,h-r);s.lineTo(-h,-h+r);s.quadraticCurveTo(-h,-h,-h+r,-h);const g=new THREE.ExtrudeGeometry(s,{depth:dep,bevelEnabled:true,bevelThickness:.16,bevelSize:.14,bevelSegments:2,curveSegments:4});g.translate(0,0,.16);return geoC[k]=g}
function hexGeo(rad,dep){const k='h'+rad+'_'+dep;if(geoC[k])return geoC[k];const s=new THREE.Shape(),a=rad,b=rad*SQ3/2;s.moveTo(a,0);s.lineTo(a/2,b);s.lineTo(-a/2,b);s.lineTo(-a,0);s.lineTo(-a/2,-b);s.lineTo(a/2,-b);s.closePath();const g=new THREE.ExtrudeGeometry(s,{depth:dep,bevelEnabled:true,bevelThickness:.16,bevelSize:.14,bevelSegments:2});g.translate(0,0,.16);return geoC[k]=g}
const cellGeo=(grid,dep)=>grid==='hex'?hexGeo(HR/10-.22,dep):boxGeo(CELL/10-.34,.42,dep);
const sphGeo=new THREE.SphereGeometry(.9,24,16),dotGeo=new THREE.SphereGeometry(.24,10,8);
function localCap(ax,ay,bx,by,r,mat,ol){const L=Math.sqrt((bx-ax)**2+(by-ay)**2)/10;const m=M(capGeo(L,r/10),mat,ol);m.position.set((ax+bx)/20,-(ay+by)/20,0);m.rotation.z=-Math.atan2(by-ay,bx-ax);return m}
const ballMat=toon('#e7edf8'),gold=toon('#ffcf3a'),white=toon('#ffffff'),navy=toon('#1d2550'),projMat=toon('#ff7a3d'),tunMat=toon('#e7edf8',{transparent:true,opacity:.35});
function ballMesh(){const m=M(sphGeo,ballMat);const s=new THREE.Mesh(dotGeo,new THREE.MeshBasicMaterial({color:0xffffff}));s.position.set(-.28,.34,.7);m.add(s);return m}
function arrowMesh(mat){const g=new THREE.ConeGeometry(.55,1.3,3);g.rotateZ(-Math.PI/2);return M(g,mat)}
const CHAR=new THREE.Color('#3b3046');
function hpColor(owner,hp){return new THREE.Color(PC[owner]).lerp(CHAR,Math.min(1,Math.max(0,(100-hp)/100))*0.88)}

function textSprite(txt,col){const c=document.createElement('canvas');c.width=128;c.height=64;const g=c.getContext('2d');g.font='800 44px "M PLUS Rounded 1c",sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineWidth=10;g.strokeStyle='#1d2550';g.lineJoin='round';g.strokeText(txt,64,34);g.fillStyle=col;g.fillText(txt,64,34);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthTest:false}))}
function buildPiece(p,grid,ghost){
  const g=new THREE.Group(),base=ghost?toon(ghost,{transparent:true,opacity:.6}):null,ol=ghost?false:undefined,G=GRIDS[grid];
  if(isTet(p.kind)){
    const mats=[];
    p.cells.forEach(q=>{const mat=ghost?base:fresh(hpColor(p.owner,q.hp));const m=M(cellGeo(grid,1.9),mat,ol);const c=G.center(q.c,q.r);m.position.set(X(c[0]),Y(c[1]),0);g.add(m);mats.push(mat)});
    return{g,upd:()=>{if(ghost)return;p.cells.forEach((q,i)=>{const m=mats[i];if(m&&m.userData.hp!==q.hp){m.userData.hp=q.hp;m.color.copy(hpColor(p.owner,q.hp))}})}};
  }
  const [cx,cy]=gimCenter(p,grid);g.position.set(X(cx),Y(cy),0);
  const mat=ghost?base:fresh(PC[p.owner]),add=m=>{g.add(m);return m},lc=(ax,ay,bx,by,r,mt)=>add(localCap(ax,ay,bx,by,r,mt||mat,ol));
  for(const[c,r]of p.fp){const z=G.center(c,r);const t=add(new THREE.Mesh(cellGeo(grid,.12),ghost?base:toon('#f4e3b5')));t.position.set((z[0]-cx)/10,-(z[1]-cy)/10,0);t.receiveShadow=true}
  let upd=()=>{};
  switch(p.kind){
    case'bumper':{add(M(boxGeo(grid==='hex'?2:2.4,.55,1.9),mat,ol));const t=add(M(new THREE.TorusGeometry(.7,.25,10,20),ghost?mat:white,ol));t.position.z=2.3;upd=()=>{const s=1+(p._f||0)*.35;t.scale.set(s,s,1)};break}
    case'warp':{ // 2つの渦。点線で結ぶ
      const ends=p.fp.map(c=>{const z=G.center(c[0],c[1]);return[(z[0]-cx)/10,-(z[1]-cy)/10]});const discs=[];
      ends.forEach(([ex,ey])=>{const r=add(M(new THREE.TorusGeometry(1.05,.28,10,24),mat,ol));r.position.set(ex,ey,.5);const d=add(new THREE.Mesh(new THREE.CircleGeometry(.95,24),ghost?base:new THREE.MeshBasicMaterial({color:'#7b5cff'})));d.position.set(ex,ey,.42);discs.push(d)});
      if(ends.length===2){const lg=new THREE.BufferGeometry().setFromPoints(ends.map(([ex,ey])=>new THREE.Vector3(ex,ey,.6)));const ln=new THREE.Line(lg,new THREE.LineDashedMaterial({color:'#7b5cff',dashSize:.8,gapSize:.6,transparent:true,opacity:.55}));ln.computeLineDistances();add(ln)}
      upd=()=>{const t=performance.now()/400;discs.forEach((d,i)=>{d.rotation.z=i?-t:t;d.scale.setScalar(.85+.1*Math.sin(t*2+i))})};break}
    case'gate':{ // 2本の柱と光の帯、倍率の札
      const e=p.fp.map(c=>{const z=G.center(c[0],c[1]);return[(z[0]-cx)/10,-(z[1]-cy)/10]}),dx=e[1][0]-e[0][0],dy=e[1][1]-e[0][1],L=Math.sqrt(dx*dx+dy*dy)||1,ux=dx/L,uy=dy/L,ex0=e[0][0]-ux*1.3,ey0=e[0][1]-uy*1.3,ex1=e[1][0]+ux*1.3,ey1=e[1][1]+uy*1.3;
      for(const[px,py]of[[ex0,ey0],[ex1,ey1]]){const c=add(M(cylGeo(.38,DEP+.6),mat,ol));c.position.set(px,py,0)}
      const band=add(localCap(ex0*10,-ey0*10,ex1*10,-ey1*10,4,ghost?base:toon('#ffd23f',{transparent:true,opacity:.55}),false));band.position.z=.3;
      const tag=add(textSprite('×'+RS.gateM,'#ffd23f'));tag.position.set(0,0,DEP+1.4);tag.scale.set(2.6,1.3,1);break}
    case'tunnel':{ // 入口と出口の枠、間をつなぐ透明な管
      const cs=p.fp.map(c=>{const z=G.center(c[0],c[1]);return[(z[0]-cx)/10,-(z[1]-cy)/10]});
      const frame=(a,b2,down)=>{const hole=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,10,ghost?base:navy,false));hole.scale.z=.25;const rim=add(localCap(a[0]*10,-a[1]*10,b2[0]*10,-b2[1]*10,12.5,mat,ol));rim.scale.z=.18;rim.position.z=-.05;
        if(down!=null){const ar=add(arrowMesh(ghost?mat:white));ar.position.set((a[0]+b2[0])/2,(a[1]+b2[1])/2,1.2);ar.rotation.z=down;ar.scale.setScalar(.7)}};
      frame(cs[0],cs[1],null);
      if(cs.length===4){const top=[(cs[0][0]+cs[1][0])/2,(cs[0][1]+cs[1][1])/2],bot=[(cs[2][0]+cs[3][0])/2,(cs[2][1]+cs[3][1])/2];frame(cs[2],cs[3],Math.atan2(bot[1]-top[1],bot[0]-top[0])); // 出口の矢印は管の向き
        const tube=add(localCap(top[0]*10,-top[1]*10,bot[0]*10,-bot[1]*10,13,ghost?base:new THREE.MeshToonMaterial({color:'#9fd8ff',gradientMap:grad,transparent:true,opacity:.22,depthWrite:false}),false));tube.position.z=1.2;tube.castShadow=false}
      break}
    case'cannon':{ // 台座と砲身。玉が入ると砲身が膨らむ
      const R=CAN_R[grid]/10;add(M(cylGeo(R,1.2),mat,ol));const piv=add(new THREE.Group());piv.position.z=1.6;
      const barrel=localCap(0,0,R*10+13,0,6.5,ghost?mat:navy,ol);piv.add(barrel);const mz=M(new THREE.TorusGeometry(.55,.2,8,16),ghost?mat:white,ol);mz.rotation.y=Math.PI/2;mz.position.set(R+1.3,0,1.2);piv.add(mz);
      const dome=add(M(new THREE.SphereGeometry(R*.55,18,12),ghost?mat:white,ol));dome.position.z=1.4;
      upd=()=>{piv.rotation.z=-p.st.a*Math.PI/60;const k=p.st.load?1+.25*Math.sin(performance.now()/40):1;piv.scale.set(1,k,k)};break}
  }
  return{g,upd:()=>{upd();if(!ghost&&mat.userData.hp!==p.hp){mat.userData.hp=p.hp;mat.color.copy(hpColor(p.owner,p.hp))}}};
}

/* board */
const boardG=new THREE.Group();scene.add(boardG);
// 盤面の絵は下辺が最大(1.5倍)まで広がっても入る大きさで描き、台形の外は透明にする
const FOX=W*.25,faceCv=document.createElement('canvas');faceCv.width=(W+2*FOX)*2;faceCv.height=1680;
const faceTex=new THREE.CanvasTexture(faceCv);faceTex.colorSpace=THREE.SRGBColorSpace;faceTex.anisotropy=4;
const face=new THREE.Mesh(new THREE.PlaneGeometry((W+2*FOX)/10,84),new THREE.MeshToonMaterial({map:faceTex,gradientMap:grad,transparent:true,alphaTest:.5}));face.receiveShadow=true;boardG.add(face);
function drawFace(){
  const c=faceCv.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,faceCv.width,faceCv.height);c.setTransform(2,0,0,2,2*FOX,0);
  const e=EXW(),x0=-e,x1=W+e;c.save();c.beginPath();c.moveTo(0,0);c.lineTo(W,0);c.lineTo(x1,H);c.lineTo(x0,H);c.closePath();c.clip();
  c.fillStyle='#fff4d4';c.fillRect(x0,0,x1-x0,H);
  c.fillStyle='#cdefff';c.fillRect(x0,0,x1-x0,90);c.fillStyle='#a9e2ff';c.fillRect(x0,86,x1-x0,4);
  c.strokeStyle='rgba(205,170,110,.5)';c.lineWidth=1;
  const G=gridOf(world);for(const[a,b]of allCells(G)){const v=G.verts(a,b);c.beginPath();v.forEach((p,i)=>i?c.lineTo(p[0],p[1]):c.moveTo(p[0],p[1]));c.closePath();c.stroke()}
  if(ui.tool==='gate'&&RS.gateLow>0&&H*(1-RS.gateLow)<GYB){const y=H*(1-RS.gateLow); // ×3ゲートを選んでいる間だけ、置けない範囲を示す
    c.fillStyle='rgba(29,37,80,.13)';c.fillRect(x0,y,x1-x0,GYB-y);c.strokeStyle='rgba(29,37,80,.55)';c.lineWidth=3;c.setLineDash([12,8]);c.beginPath();c.moveTo(x0,y);c.lineTo(x1,y);c.stroke();c.setLineDash([]);
    c.fillStyle='rgba(29,37,80,.7)';c.font='800 22px "M PLUS Rounded 1c",sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText('×3ゲートはここに置けません',W/2,(y+GYB)/2)}
  c.fillStyle='rgba(255,95,158,.10)';c.fillRect(x0,GYB,x1-x0,764-GYB);
  c.strokeStyle='rgba(255,95,158,.25)';c.lineWidth=6;for(let i=x0-100;i<x1+100;i+=22){c.beginPath();c.moveTo(i,GYB);c.lineTo(i+74,764);c.stroke()}
  const sw=goalW(world.N),sg=SG();
  if(sg>0)for(const gx of[x0,x1-sg]){c.fillStyle='#8a91b8';c.fillRect(gx,764,sg,H-764);c.fillStyle='rgba(255,255,255,.25)';c.fillRect(gx,764,sg,10);
    c.fillStyle='#fff';c.strokeStyle='#1d2550';c.textAlign='center';c.textBaseline='middle';c.font='800 30px "M PLUS Rounded 1c",sans-serif';c.lineWidth=7;c.strokeText('↺',gx+sg/2,806);c.fillText('↺',gx+sg/2,806)}
  for(let s=0;s<world.N;s++){const o=(s+world.shift)%world.N,gx=goalX(world.N,s);c.fillStyle=PC[o];c.fillRect(gx,764,sw,H-764);c.fillStyle='rgba(255,255,255,.25)';c.fillRect(gx,764,sw,10);
    c.fillStyle='#fff';c.font='800 30px "M PLUS Rounded 1c",sans-serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=7;c.strokeStyle='#1d2550';const cx=gx+sw/2;c.font='800 20px "M PLUS Rounded 1c",sans-serif';c.lineWidth=6;const lab=match?pname(o):PN[o];let fs=20;c.font=`800 ${fs}px "M PLUS Rounded 1c",sans-serif`;while(fs>10&&c.measureText(lab).width>sw-14){fs--;c.font=`800 ${fs}px "M PLUS Rounded 1c",sans-serif`}c.strokeText(lab,cx,786);c.fillText(lab,cx,786);
    if(match&&match.done&&!match.lost&&winners().includes(o)){c.save();c.strokeStyle='#ffd23f';c.lineWidth=8;c.strokeRect(gx+5,768,sw-10,H-772);c.font='30px sans-serif';c.fillText('👑',gx+24,800);c.restore()}}
  c.restore();scoreKey=world.N+'|'+world.shift+'|'+RS.flare+'|'+RS.sideG+'|'+(ui.tool==='gate'?RS.gateLow:0)+'|'+!!(match&&match.done);faceTex.needsUpdate=true;
}
// 枠と裏板は台形。下辺の広さ(RS.flare)が変わったら作り直す
let frameG=new THREE.Group(),boardFlare=null;boardG.add(frameG);
function trapPts(off){const e=EXW()/10;return[[-27-off,42+off],[27+off,42+off],[27+e+off,-42-off],[-27-e-off,-42-off]]}
function trapShape(pts,sh){sh.moveTo(pts[0][0],pts[0][1]);for(let i=1;i<pts.length;i++)sh.lineTo(pts[i][0],pts[i][1]);sh.closePath();return sh}
function rebuildBoard(){
  boardG.remove(frameG);frameG.traverse(o=>{if(o.geometry)o.geometry.dispose()});frameG=new THREE.Group();boardG.add(frameG);boardFlare=RS.flare+'|'+RS.sideG;
  const s=trapShape(trapPts(3.5),new THREE.Shape());s.holes.push(trapShape(trapPts(0),new THREE.Path()));
  const fg=new THREE.ExtrudeGeometry(s,{depth:3.6,bevelEnabled:true,bevelThickness:.4,bevelSize:.4,bevelSegments:3});fg.translate(0,0,-.4);frameG.add(M(fg,toon('#ff7a3d')));
  const bg=new THREE.ExtrudeGeometry(trapShape(trapPts(5),new THREE.Shape()),{depth:1.2,bevelEnabled:false});bg.translate(0,0,-1.6);frameG.add(new THREE.Mesh(bg,toon('#d9541f')));
  drawFace();buildDividers();
}
{const rail=M(new THREE.CylinderGeometry(.35,.35,54,12),toon('#3b6cff'));rail.rotation.z=Math.PI/2;rail.position.set(0,Y(RAILY)+1.6,2.8);boardG.add(rail);}
let divG=new THREE.Group();boardG.add(divG);
function buildDividers(){boardG.remove(divG);divG=new THREE.Group();const e=SG()>0?1:0;for(let i=1-e;i<world.N+e;i++){const m=M(new THREE.BoxGeometry(.4,7.4,2.8),white);m.position.set(X(goalX(world.N,i)),Y((DIVY+H)/2),1.4);divG.add(m)}boardG.add(divG)}
const launcher=new THREE.Group();{const body=M(new THREE.CylinderGeometry(1.1,1.4,1.4,20),toon('#ffd23f'));body.rotation.x=Math.PI/2;body.position.z=2.8;launcher.add(body);const nose=M(new THREE.ConeGeometry(.7,1.8,16),toon('#ff5f9e'));nose.position.set(0,-1.5,2.8);nose.rotation.z=Math.PI;launcher.add(nose);const ar=M(new THREE.ConeGeometry(.55,1.2,3),toon('#3b6cff'));ar.position.set(1.9,0,2.8);ar.rotation.z=-Math.PI/2;launcher.add(ar);launcher.userData.ar=ar}
scene.add(launcher);

const pieceObjs=new Map(),ballObjs=new Map();
const guideG=new THREE.Group();scene.add(guideG);const ghostG=new THREE.Group();scene.add(ghostG);
let previewObj=null,previewKey='';const fx=[];
function thickLine(pts,color,op){const grp=new THREE.Group();if(!pts||pts.length<2)return grp;const path=new THREE.CurvePath();const v=pts.map(q=>new THREE.Vector3(X(q[0]),Y(q[1]),DEP+.9));for(let i=1;i<v.length;i++)path.add(new THREE.LineCurve3(v[i-1],v[i]));grp.add(new THREE.Mesh(new THREE.TubeGeometry(path,Math.min(600,v.length*2),.18,5,false),new THREE.MeshBasicMaterial({color,transparent:op<1,opacity:op})));return grp}
function clearPieceObjs(){for(const[,o]of pieceObjs)scene.remove(o.g);pieceObjs.clear()}
function syncPieces(){
  const ids=new Set(world.pieces.map(p=>p.id));
  for(const[id,o]of pieceObjs)if(!ids.has(id)){scene.remove(o.g);pieceObjs.delete(id)}
  for(const p of world.pieces){let o=pieceObjs.get(p.id);const sig=(p.cells?p.cells.length:0)+'|'+p.owner+'|'+p.kind+'|'+world.grid;if(!o||o.sig!==sig){if(o)scene.remove(o.g);o=buildPiece(p,world.grid);o.sig=sig;scene.add(o.g);pieceObjs.set(p.id,o)}o.upd()}
}
function syncBalls(){
  const ids=new Set(world.balls.map(b=>b.id));
  for(const[id,o]of ballObjs)if(!ids.has(id)){scene.remove(o.m);scene.remove(o.t);if(o.lab)scene.remove(o.lab);ballObjs.delete(id)}
  for(const b of world.balls){let o=ballObjs.get(b.id);if(!o){const m=ballMesh();const t=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xffffff}));o={m,t,tr:[],val:1,lab:null};scene.add(m);scene.add(t);ballObjs.set(b.id,o)}
    o.m.position.set(X(b.x),Y(b.y),b.tun?.3:1.2);o.m.material=b.proj?projMat:b.tun?tunMat:b.val>1?gold:b.boom?toon(b.boom>2?'#ff8a8a':'#ffd0d0'):ballMat;o.m.scale.setScalar(b.proj?1.25:1);
    if(b.val!==o.val){o.val=b.val;if(o.lab)scene.remove(o.lab);o.lab=null;if(b.val>1){o.lab=textSprite('×'+b.val,'#ffd23f');o.lab.scale.set(2.4,1.2,1);scene.add(o.lab)}}
    if(o.lab)o.lab.position.set(X(b.x),Y(b.y)+1.6,DEP+1.5);
    o.tr.push(new THREE.Vector3(X(b.x),Y(b.y),1.2));if(o.tr.length>14)o.tr.shift();o.t.geometry.setFromPoints(o.tr)}
}
const starTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.translate(64,64);g.fillStyle='#ffd23f';g.strokeStyle='#1d2550';g.lineWidth=8;g.beginPath();for(let i=0;i<16;i++){const r=i%2?26:58,a=i*Math.PI/8;g.lineTo(Math.cos(a)*r,Math.sin(a)*r)}g.closePath();g.stroke();g.fill();g.fillStyle='#ff5f9e';g.beginPath();g.arc(0,0,18,0,7);g.fill();return new THREE.CanvasTexture(c)})();
const ringTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');g.strokeStyle='#ffffff';g.lineWidth=10;g.beginPath();g.arc(64,64,54,0,7);g.stroke();g.strokeStyle='#ff7a3d';g.lineWidth=4;g.beginPath();g.arc(64,64,48,0,7);g.stroke();return new THREE.CanvasTexture(c)})();
function boom(x,y){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:starTex,transparent:true}));s.position.set(X(x),Y(y),DEP+2);scene.add(s);fx.push({o:s,t:0,d:.45,k:'boom'});const r=new THREE.Sprite(new THREE.SpriteMaterial({map:ringTex,transparent:true}));r.position.set(X(x),Y(y),DEP+1.5);scene.add(r);fx.push({o:r,t:0,d:.4,k:'ring',s:RS.boomR/10*2});debris(x,y,'#ffd23f',10)}
function debris(x,y,col,n){for(let i=0;i<n;i++){const m=M(new THREE.BoxGeometry(.6,.6,.6),toon(col));m.position.set(X(x),Y(y),DEP);scene.add(m);fx.push({o:m,t:0,d:.7,k:'deb',vx:(Math.random()-.5)*22,vy:Math.random()*18+4,vz:Math.random()*12})}}
function floaty(x,y,txt,col,small){const v=new THREE.Vector3(X(x),Y(y),DEP+1).project(camera);const r=view.getBoundingClientRect();const el=document.createElement('div');el.className='floaty';if(small)el.style.fontSize='16px';el.textContent=txt;el.style.color=col;el.style.left=((v.x+1)/2*r.width)+'px';el.style.top=((1-v.y)/2*r.height)+'px';view.parentElement.appendChild(el);const t0=performance.now();const an=()=>{const k=(performance.now()-t0)/900;if(k>=1){el.remove();return}el.style.transform=`translate(-50%,${-50-k*120}%)`;el.style.opacity=String(1-k*k);requestAnimationFrame(an)};an()}
function runFx(dt){for(let i=fx.length-1;i>=0;i--){const f=fx[i];f.t+=dt;const k=f.t/f.d;if(k>=1){scene.remove(f.o);fx.splice(i,1);continue}
  if(f.k==='boom'){const s=1+k*9;f.o.scale.set(s,s,1);f.o.material.opacity=1-k;f.o.material.rotation=k*2}
  else if(f.k==='ring'){const s=f.s*(.3+.7*k);f.o.scale.set(s,s,1);f.o.material.opacity=1-k}
  else if(f.k==='beam'){const e=1-(1-k)**3;f.o.scale.set(f.w*(1-k*.6),f.h*e,1);f.o.position.y=Y(800)+f.h*e/2-2;f.o.material.opacity=.75*(1-k)}
  else{f.vy-=60*dt;f.o.position.x+=f.vx*dt;f.o.position.y+=f.vy*dt;f.o.position.z+=f.vz*dt;f.o.rotation.x+=dt*8;f.o.rotation.y+=dt*6;f.o.scale.setScalar(1-k)}}}
/* ---- ゴールの手応え(描画と音だけ。シミュレーションには触れない) ----
   止める:ゴールに入った瞬間、再生の時計を少し止める(ヒットストップ)。止めた分はあとで1.5倍速で取り返すので、落下全体の長さはほぼ変わらない。
   揺らす:画面を揺らす。ふつうは縦に小さく、×3以上は縦横に大きく。連鎖するほど強く。
   積み上がり:ゴールの中に入った分の玉が積もる(×3以上の得点は金色)。数字はカウントアップして跳ねる。
   連鎖音:同じ色のゴールに続けて入ると、音程が一段ずつ上がる。3連から「○連!」。
   演出はすべて全員の端末で同じきっかけで起きるので、オンラインでも再生の長さはそろう。 */
const JUICE_KEY='tamatori-blocklab-juice';let juice=true;try{juice=localStorage.getItem(JUICE_KEY)!=='0'}catch(e){}
const HS={norm:.06,big:.15,chain:.006,cool:.16,repay:.5},SHK={norm:.42,big:1.15,chain:.04};   /* 秒・画面の揺れ幅(盤面の単位) */
const hs={stop:0,debt:0,cool:0},shake={a:0,t:0,big:false},chainS={};
function hitStop(sec,big){if(!juice||!live||ui.speed===0)return;if(!big&&hs.cool>0)return;const add=Math.max(0,sec-hs.stop);hs.stop+=add;hs.debt+=add;hs.cool=HS.cool}
function addShake(a,big){if(!juice)return;if(a>shake.a){shake.a=a;shake.t=0}shake.big=shake.big||big}
const goalG=new THREE.Group();scene.add(goalG);const pileGeo=new THREE.SphereGeometry(.6,14,10);let goalKey='',gslots=[];
function numTex(sl){const c=sl.cv,g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);g.font='800 50px "M PLUS Rounded 1c",sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=11;g.strokeStyle='#1d2550';const t=String(sl.shown);g.strokeText(t,64,34);g.fillStyle='#fff';g.fillText(t,64,34);sl.spr.material.map.needsUpdate=true}
function pileSpots(s){const N=world.N,sw=goalW(N),gx=goalX(N,s),cols=Math.max(3,Math.floor((sw-14)/11.5)),out=[];
  for(let row=0;row<4;row++){const n=cols-row;for(let i=0;i<n;i++){const j=(Math.sin(out.length*12.9898+s*7.1)*43758.5453)%1;out.push([gx+sw/2+(i-(n-1)/2)*11.5+(row%2?5.7:0)*0+j*1.6,828-row*10-Math.abs(j)*1.5])}}return out}
function buildGoals(){
  for(const sl of gslots){sl.spr.material.map.dispose();sl.spr.material.dispose()}goalG.clear();gslots=[];
  for(let s=0;s<world.N;s++){const o=(s+world.shift)%world.N,cv=document.createElement('canvas');cv.width=128;cv.height=64;const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
    const spr=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));spr.renderOrder=8;spr.position.set(X(goalX(world.N,s)+goalW(world.N)/2),Y(818),DEP+3);goalG.add(spr);
    const sl={s,o,cv,spr,shown:world.tally[o],acc:0,pop:0,spots:pileSpots(s),pile:[],q:[]};numTex(sl);gslots.push(sl)}
  goalKey=[world.N,world.shift,RS.flare,RS.sideG].join('|');
}
function addPile(sl,col){const k=sl.pile.length,p=sl.spots[k];if(!p)return;const m=new THREE.Mesh(pileGeo,col==='g'?gold:ballMat);m.position.set(X(p[0]),Y(772),1.7);m.userData={t:0,x:X(p[0]),y0:Y(772),y1:Y(p[1])};goalG.add(m);sl.pile.push(m)}
function syncGoals(dt){
  if(goalKey!==[world.N,world.shift,RS.flare,RS.sideG].join('|'))buildGoals();
  for(const sl of gslots){const tgt=world.tally[sl.o];
    if(tgt<sl.shown){sl.shown=tgt;numTex(sl);for(const m of sl.pile)goalG.remove(m);sl.pile=[];sl.q=[]}
    else if(tgt>sl.shown){sl.acc+=dt;if(!juice){sl.shown=tgt;numTex(sl)}else while(sl.acc>=.04&&sl.shown<tgt){sl.acc-=.04;sl.shown+=Math.max(1,Math.ceil((tgt-sl.shown)/5));sl.pop=1;numTex(sl)}}else sl.acc=0;
    const want=Math.min(sl.spots.length,sl.shown);while(sl.pile.length<want)addPile(sl,sl.q.shift());while(sl.pile.length>want)goalG.remove(sl.pile.pop());
    for(const m of sl.pile){const u=m.userData;if(u.t>=1)continue;u.t=juice?Math.min(1,u.t+dt/.24):1;const k=u.t,b=k<.7?(k/.7)**2:1-Math.sin((k-.7)/.3*Math.PI)*.18;m.position.y=u.y0+(u.y1-u.y0)*b}
    sl.pop=Math.max(0,sl.pop-dt*4.5);const e=sl.pop,sc=1+e*e*.75;sl.spr.scale.set(10.4*sc,5.2*sc*(1-e*.12),1)}
}
function beam(x,col,big){const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.75,depthWrite:false}));m.position.set(X(x),Y(800),DEP+.5);m.renderOrder=4;scene.add(m);fx.push({o:m,t:0,d:big?.5:.32,k:'beam',w:big?7:4.2,h:big?46:22})}
function goalFx(e){
  const now=performance.now(),big=e.v>1,pc=chainS[e.p],c=pc&&now-pc.t<750?pc.n+1:1;chainS[e.p]={n:c,t:now};
  const sl=gslots.find(z=>z.o===e.p);if(sl)for(let i=0;i<e.v;i++)sl.q.push(big?'g':'w');
  floaty(e.x,e.y-20,'+'+e.v,PC[e.p]);if(c>=3)floaty(e.x,e.y-70,c+'連!','#ffd23f');
  debris(e.x,e.y,PC[e.p],juice?(big?26:10):(big?14:6));if(big&&juice)debris(e.x,e.y,'#ffd23f',14);
  SFX.play('goal',{p:e.p,x:e.x,big,chain:c});
  if(!juice)return;
  beam(e.x,PC[e.p],big);if(big)boom(e.x,e.y-10);
  const cc=Math.min(c,10);hitStop((big?HS.big:HS.norm)+cc*HS.chain,big);addShake((big?SHK.big:SHK.norm)+cc*SHK.chain,big);
}
function consumeEvents(show){
  if(show)for(const e of world.ev){
    if(e.t==='score')floaty(e.x,e.y,'+'+e.v,PC[e.p]);
    else if(e.t==='goal')goalFx(e);
    else if(e.t==='boom'){boom(e.x,e.y);SFX.play('boom',{x:e.x})}
    else if(e.t==='dmg')floaty(e.x,e.y,'-'+e.v,'#ffffff',true);
    else if(e.t==='break'){debris(e.x,e.y,e.p>=0?PC[e.p]:'#ffcf3a',e.big?16:8);SFX.play('break',{x:e.x,big:e.big})}
    else if(e.t==='vanish'){floaty(e.x,e.y,e.why==='time'?'時間切れ':'消滅','#ffffff');SFX.play('vanish',{x:e.x})}
    else if(e.t==='hit'){const p=pById(world,e.pid);if(p&&p.kind==='bumper')p._f=1;SFX.play(p&&p.kind==='bumper'?'bumper':'hit',{x:e.x,v:e.v})}
    else if(e.t==='warp'){debris(e.x,e.y,'#7b5cff',5);debris(e.x2,e.y2,'#7b5cff',5);SFX.play('warp',{x:e.x2})}
    else if(e.t==='gate'){floaty(e.x,e.y-16,'×'+e.v,'#ffd23f');SFX.play('gate',{x:e.x,v:e.v})}
    else if(e.t==='tunIn')SFX.play('tunIn',{x:e.x});
    else if(e.t==='tunOut')SFX.play('tunOut',{x:e.x});
    else if(e.t==='spawn'){debris(e.x,e.y,'#ffffff',5);SFX.play('tunOut',{x:e.x})}
    else if(e.t==='refire'){floaty(e.x,e.y-20,'もう一度!','#8a91b8');floaty(e.nx,e.ny+24,'↓','#8a91b8');SFX.play('shoot',{x:e.nx})}
    else if(e.t==='canIn')SFX.play('canIn',{x:e.x});
    else if(e.t==='canFire'){const q=R120[e.a];boom(e.x+q[0]*34,e.y+q[1]*34);SFX.play('canFire',{x:e.x})}
    else if(e.t==='blast'){debris(e.x,e.y,'#3b3046',8);SFX.play('break',{x:e.x,big:1})}
  }
  world.ev.length=0;
}

/* guide: same simulation on a copy */
function curAim(){return ui.mode==='timing'?[ui.swStep,ui.swDir]:[ui.pos,ui.dir]}
function guideFor(step,dir){
  const key=step+'|'+dir+'|'+ui.guide;if(gcache.has(key))return gcache.get(key);
  const w=cloneWorld(world);const b=fire(w,step,dir);const paths=new Map([[b.id,[[b.x,b.y]]]]);let n=0,first=null;
  while(inPlay(w)&&n<RS.life+400){tick(w);n++;
    for(const e of w.ev)if(e.t==='refire'&&paths.has(e.bid)){const a=paths.get(e.bid);a.push([e.x,e.y]);paths.set(e.bid+':'+paths.size,a);paths.set(e.bid,[])}
    for(const q of w.balls){if(!paths.has(q.id))paths.set(q.id,[]);paths.get(q.id).push([q.x,q.y])}
    if(ui.guide==='first'){const q=w.balls.find(z=>z.id===b.id);if(!q||q.pt.length){first=q;break}}
    for(const e of w.ev)if((e.t==='goal'||e.t==='vanish')&&paths.has(e.bid))paths.get(e.bid).push([e.x,e.y]);w.ev.length=0;w.done.length=0}
  const r={paths,first,res:ui.guide==='full'?(w.res||'time'):null,bid:b.id};gcache.set(key,r);return r;
}
let guideKey='';
function showGuide(){
  if(ui.guide==='none'||live){if(guideKey){guideG.clear();guideKey=''}return}
  const[st,dr]=curAim(),key=ui.ver+'|'+st+'|'+dr+'|'+ui.guide;if(key===guideKey)return;guideKey=key;guideG.clear();
  const g=guideFor(st,dr);
  if(ui.guide==='first'){guideG.add(thickLine(g.paths.get(g.bid),0x1d2550,1));if(g.first){const v=Math.sqrt(g.first.vx**2+g.first.vy**2)||1;guideG.add(thickLine([[g.first.x,g.first.y],[g.first.x+g.first.vx/v*40,g.first.y+g.first.vy/v*40]],0xff5f9e,1))}return}
  for(const[id,pts]of g.paths)guideG.add(thickLine(pts,id===g.bid?0x1d2550:0x3b6cff,id===g.bid?.85:.55));
  if(ui.mode==='pick')setStatus('この照準: '+resText(g.res),false,true);
}
const resText=r=>!r?'':r[0]==='g'?PN[+r.slice(1)]+'のゴール':r==='stuck'?'爆発しきって消滅':r==='side'?'やり直しが続いて消滅':'時間切れ';

/* shooting: balls can be fired while others are still falling */
function ensureLive(){if(!live){live={shots:new Map(),before:ui.restore?snap():null,q:[],t:0};guideG.clear();guideKey='';world.done.length=0}}
function fireNow(st,dr){const b=fire(world,st,dr);SFX.play('shoot',{x:b.x});live.shots.set(b.id,{path:[[b.x,b.y]],step:st,dir:dr});return b}
const liveBusy=()=>inPlay(world)||(live&&live.q.length>0);
function liveTick(){live.t++;while(live.q.length&&live.q[0].t<=live.t){const z=live.q.shift();fireNow(z.s,z.d)}tick(world);trackShots()}
function runInstant(){let n=0;while(liveBusy()&&n<40000){liveTick();n++;world.ev=world.ev.filter(e=>e.t==='boom'||e.t==='break'||e.t==='goal'||e.t==='blast')}consumeEvents(true);settleDone();endAll()}
function shoot(){
  if(ui.bulkRunning)return;
  if(match){matchDrop();return}
  if(ui.rdOn)return dropRandom();
  const[st,dr]=curAim();ensureLive();fireNow(st,dr);
  if(ui.speed===0)runInstant();
  else setStatus(`発射! ${st+1}段目・${dr>0?'右':'左'}向き(落下中 ${world.balls.length}球)`);
  refreshUI();
}
function dropRandom(){
  if(ui.bulkRunning)return;ensureLive();const n=ui.rdN,g=ui.rdGap;
  for(let i=0;i<n;i++)live.q.push({t:live.t+i*g,s:Math.floor(Math.random()*33),d:Math.random()<.5?-1:1});
  live.q.sort((a,b)=>a.t-b.t);
  if(g===0){while(live.q.length&&live.q[0].t<=live.t){const z=live.q.shift();fireNow(z.s,z.d)}}
  if(ui.speed===0)runInstant();else setStatus(`ランダムな位置から${n}球を落とします`);
  refreshUI();
}
function trackShots(){for(const b of world.balls){const s=live.shots.get(b.id);if(!s)continue;const l=s.path[s.path.length-1];
  if(l&&Math.abs(l[1]-b.y)>300){ui.ghosts.push({pts:s.path,col:'#8a91b8'});if(ui.ghosts.length>5)ui.ghosts.shift();s.path=[]} // やり直しで上に戻ったら軌跡を分ける
  s.path.push([b.x,b.y])}}
function settleDone(){
  for(const d of world.done){const s=live&&live.shots.get(d.id);if(!s)continue;const col=d.res[0]==='g'?PC[+d.res.slice(1)]:'#8a91b8';
    ui.ghosts.push({pts:s.path,col});if(ui.ghosts.length>5)ui.ghosts.shift();live.shots.delete(d.id);
    setStatus(`${s.step+1}段目・${s.dir>0?'右':'左'}向き → `+(d.res[0]==='g'?PN[+d.res.slice(1)]+'のゴール!':resText(d.res)))}
  world.done.length=0;drawGhosts();
}
function endAll(){
  if(live.before){const t=[...world.tally];restoreSnap(live.before);world.tally=t}
  live=null;world.cs=null;ui.ver++;ui.bulk=null;gcache.clear();vcache.key='';drawBulk();refreshUI();
  if(match&&match.dropping){if(match.net)window.NET.hash(match.ph,hashOf(world));enterPhase(match.ph+1)}
}
function drawGhosts(){ghostG.clear();ui.ghosts.forEach((g,i)=>ghostG.add(thickLine(g.pts,new THREE.Color(g.col).getHex(),.25+.08*i)))}

/* bulk: 33 steps x 2 directions */
const bulkCv=document.getElementById('bulk'),bctx=bulkCv.getContext('2d');
function drawBulk(){
  bctx.fillStyle='#eef4ff';bctx.fillRect(0,0,330,80);
  if(ui.bulk){for(let d=0;d<2;d++)for(let s=0;s<33;s++){const r=ui.bulk[d*33+s];if(r==null)continue;bctx.fillStyle=r[0]==='g'?PC[+r.slice(1)]:'#3a3f5c';bctx.fillRect(s*10,6+d*36,10,30)}}
  bctx.strokeStyle='rgba(29,37,80,.18)';bctx.lineWidth=1;for(let s=0;s<=33;s++){bctx.beginPath();bctx.moveTo(s*10+.5,6);bctx.lineTo(s*10+.5,72);bctx.stroke()}
  const[st,dr]=curAim();bctx.strokeStyle='#1d2550';bctx.lineWidth=3;bctx.strokeRect(st*10+1.5,(dr>0?6:42)+1.5,7,27);bctx.lineWidth=1;
  if(!ui.bulk&&!ui.bulkRunning){bctx.fillStyle='#5a628c';bctx.textAlign='center';bctx.textBaseline='middle';bctx.font='800 14px "M PLUS Rounded 1c",sans-serif';bctx.fillText('「検証する」で66通りを計算',165,40)}
}
function runBulk(){
  if(live||ui.bulkRunning)return;ui.bulkRunning=true;ui.bulk=new Array(66).fill(null);const base=cloneWorld(world),ver=ui.ver;let i=0;$('bulkRun').disabled=true;
  const step=()=>{if(ui.ver!==ver){ui.bulkRunning=false;ui.bulk=null;$('bulkRun').disabled=false;drawBulk();return}
    const t0=performance.now();while(i<66&&performance.now()-t0<14){const d=i<33?1:-1,s=i%33;ui.bulk[i]=runShot(cloneWorld(base),s,d,RS.life+600);i++}
    $('progI').style.width=(i/66*100)+'%';drawBulk();
    if(i<66)requestAnimationFrame(step);else{ui.bulkRunning=false;$('bulkRun').disabled=false;const cnt={};ui.bulk.forEach(r=>{const k=r[0]==='g'?PN[+r.slice(1)]:'消滅';cnt[k]=(cnt[k]||0)+1});setStatus('検証完了: '+Object.entries(cnt).map(([k,v])=>k+' '+v).join(' / '));refreshUI()}};
  requestAnimationFrame(step);
}
bulkCv.addEventListener('click',e=>{const r=bulkCv.getBoundingClientRect();const s=Math.max(0,Math.min(32,Math.floor((e.clientX-r.left)/r.width*33))),y=(e.clientY-r.top)/r.height*80;ui.mode='pick';ui.pos=s;ui.dir=y<40?1:-1;if(ui.guide==='none')ui.guide='full';refreshUI();drawBulk()});

/* ---------------- UI ---------------- */
const $=id=>document.getElementById(id);
function icon(t){
  const c=PC[ui.owner],st='stroke="#1d2550" stroke-width="2.5"';
  if(TET[t]){const cs=TET[t],w=Math.max(...cs.map(p=>p[0]))+1,h=Math.max(...cs.map(p=>p[1]))+1,u=8,ox=20-w*u/2,oy=20-h*u/2;return`<svg viewBox="0 0 40 40" aria-hidden="true">${cs.map(([x,y])=>`<rect x="${ox+x*u}" y="${oy+y*u}" width="${u}" height="${u}" rx="1.5" fill="${c}" ${st}/>`).join('')}</svg>`}
  if(HEXT[t]){const R=5,pts=HEXT[t].map(([q,r])=>[1.5*R*q,R*SQ3*(r+q/2)]);const mx=(Math.min(...pts.map(p=>p[0]))+Math.max(...pts.map(p=>p[0])))/2,my=(Math.min(...pts.map(p=>p[1]))+Math.max(...pts.map(p=>p[1])))/2;
    return`<svg viewBox="0 0 40 40" aria-hidden="true">${pts.map(([x,y])=>{const cx=20+x-mx,cy=20+y-my;return`<polygon points="${[[R,0],[R/2,R*.866],[-R/2,R*.866],[-R,0],[-R/2,-R*.866],[R/2,-R*.866]].map(([a,b])=>(cx+a).toFixed(1)+','+(cy+b).toFixed(1)).join(' ')}" fill="${c}" stroke="#1d2550" stroke-width="1.8" stroke-linejoin="round"/>`}).join('')}</svg>`}
  const cap=(x1,y1,x2,y2,w)=>`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1d2550" stroke-width="${w+5}" stroke-linecap="round"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  return`<svg viewBox="0 0 40 40" aria-hidden="true">${{
    bumper:`<rect x="8" y="8" width="24" height="24" rx="5" fill="${c}" ${st}/><circle cx="20" cy="20" r="5" fill="#fff" ${st}/>`,
    warp:`<circle cx="12" cy="13" r="7" fill="#7b5cff" stroke="${c}" stroke-width="3.5"/><circle cx="28" cy="27" r="7" fill="#7b5cff" stroke="${c}" stroke-width="3.5"/><path d="M17 17 L23 23" stroke="#1d2550" stroke-width="2.5" stroke-dasharray="3 3"/>`,
    gate:`<rect x="4" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="31" y="9" width="5" height="22" rx="2" fill="${c}" ${st}/><rect x="9" y="16" width="22" height="8" rx="3" fill="#ffd23f" ${st}/><text x="20" y="23" font-size="9" font-weight="800" text-anchor="middle" fill="#1d2550">×3</text>`,
    tunnel:`<rect x="7" y="4" width="26" height="9" rx="4.5" fill="#1d2550" stroke="${c}" stroke-width="3"/><rect x="13" y="13" width="14" height="14" fill="#9fd8ff" opacity=".7"/><rect x="7" y="27" width="26" height="9" rx="4.5" fill="#1d2550" stroke="${c}" stroke-width="3"/><path d="M20 16 V25 M16 21 L20 25 L24 21" stroke="#1d2550" stroke-width="2.5" fill="none"/>`,
    cannon:`<circle cx="15" cy="22" r="10" fill="${c}" ${st}/><rect x="15" y="17" width="20" height="10" rx="4" fill="#1d2550"/><circle cx="15" cy="22" r="4" fill="#fff" ${st}/>`,
    erase:`<circle cx="18" cy="23" r="11" fill="#1d2550"/><path d="M25 15 Q29 8 34 9" stroke="#ff5f9e" stroke-width="3" fill="none"/><circle cx="34" cy="9" r="3.5" fill="#ffd23f" ${st}/>`}[t]||''}</svg>`;
}
// 大砲の向き ui.canV は 60(真左)〜90(真上)〜120(真右)。1目盛り=3°、ボタンとキーは5目盛り(15°)ずつ
function rotate(d,steps){const n=GRIDS[world.grid].rotN;if(isTet(ui.tool)||(GIM[ui.tool]&&GIM[ui.tool].rot))ui.rot=(ui.rot+d+n)%n;
  else if(GIM[ui.tool]&&GIM[ui.tool].dirs==='aim')ui.canV=Math.max(60,Math.min(120,ui.canV+d*(steps||5)));else return;previewKey='';refreshUI()}
// 置けない理由などのエラーだけを短く表示する(通常の案内は出さない)
function setHint(m){const el=$('hint');el.textContent=m;el.hidden=!m}
let toastT=0;function setStatus(m,bad,soft){if(!bad||soft)return;SFX.play('bad');const el=$('status');el.textContent=m;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true},1800)}
// 得点はゴールに描くので、得点・人数・ずらしが変わったときだけ盤面の絵を描き直す
let scoreKey='';function syncScores(){const k=world.N+'|'+world.shift+'|'+RS.flare+'|'+RS.sideG+'|'+(ui.tool==='gate'?RS.gateLow:0)+'|'+!!(match&&match.done);if(k!==scoreKey)drawFace()}
function buildParams(){$('params').innerHTML=PARAMS.map(([k,lab,unit,mn,mx,st])=>`<label class="rng"><span>${lab}</span><input type="range" data-k="${k}" min="${mn}" max="${mx}" step="${st}"><output data-o="${k}"></output></label>`).join('')}
function syncParams(){PARAMS.forEach(([k,,unit,,,st])=>{const i=document.querySelector(`#params input[data-k="${k}"]`),o=document.querySelector(`#params output[data-o="${k}"]`);if(!i)return;i.value=RS[k];const dp=String(st).includes('.')?String(st).split('.')[1].length:0;o.textContent=(+RS[k]).toFixed(dp)+(unit||'');o.style.color=RS[k]!==RS0[k]?'var(--pink)':''})}
const on2=(sel,f)=>document.querySelectorAll(sel).forEach(b=>b.classList.toggle('on',f(b.dataset.v)));
/* ---------------- 試合 ---------------- */
// 置く順:試合ごとに先手を種から決め、1つずつ交代で置く。1回目の落下より後は順番を逆にして、
// 「最初に置く人」と「落とす直前に最後に置く人」が前半と後半で入れ替わるようにする
const DROP1=FLOW.findIndex(f=>f.k==='drop');
function phaseOrder(ph){const N=world.N,o=[...Array(N).keys()].map(i=>(match.base+i)%N);return ph>DROP1?o.reverse():o}
const curPlayer=()=>match.order[match.turn%match.order.length];
const turnKey=()=>match.ph*100+match.turn;   // 行動がどの手番のものか(時間切れのパスが二重に届いても次の人の番を飛ばさないように)
const TURN_SEC=30;
/* 同時配置(ギミックの段階):全員がこっそり置き場所を決め、そろったら一斉に公開。被った人どうしは置けない。
   オンラインは全員が同時に、1台のときは順番に(ほかの人には見せない)。match.plans[席]=置く内容(パスは null、未提出は undefined) */
const simPh=()=>inMatch()&&!!FLOW[match.ph].sim&&match.simG;
const planned=i=>!!match.plans&&match.plans[i]!==undefined;
const nPlanned=()=>{let n=0;for(let i=0;i<world.N;i++)if(planned(i))n++;return n};
const isCpu=i=>!!(match&&match.cpu&&match.cpu[i]);
const myTurn=()=>inMatch()&&FLOW[match.ph].k==='place'&&!match.wait&&(match.net?(simPh()?!planned(match.me):curPlayer()===match.me):!isCpu(curPlayer()));
// ブロックの山:全種類を種から決まるランダム順に並べ、先頭の2つが選べる。足りなくなったら次の山を足す
function refillBag(){while(match.q.length<2){const ks=tetKinds().slice(),n=match.bags++;for(let i=ks.length-1;i>0;i--){const j=Math.floor(rng(match.seed,91,n,i)*(i+1));const t=ks[i];ks[i]=ks[j];ks[j]=t}match.q.push(...ks)}}
const offer=()=>match.q.slice(0,2);
const pname=i=>(match&&match.names?match.names[i]||PN[i]:PN[i])+(isCpu(i)?'(CPU)':'')+(match&&match.prev&&match.prev.includes(i)?'👑':''); // 前回の勝者に👑
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* cfg:{N,grid,seed,wseed,gap,rs?,net?,me?,names?}。オンラインではホストが決めて全員に配る */
// 落下の段階で落とす玉の数(試合の開始時にホストが決めた値。なければ FLOW の初期値)
function dropN(ph){const k=FLOW.slice(0,ph).filter(f=>f.k==='drop').length,v=match&&match.balls&&match.balls[k];return v>0?v:FLOW[ph].n}
let lastWin=null; // 前の試合の勝者 {net,N,ids}。メニューに戻ると消える
function startMatch(N,cfg){
  if(live)return;
  cfg=cfg||{N:N||world.N,grid:world.grid,seed:(Math.random()*2147483647)|0,wseed:(Math.random()*100000)|0,gap:ui.rdGap,timer:ui.offTimer,gb:goalBlock,balls:ui.balls.slice(),simG:ui.simG,cpuN:ui.cpuN,cpuLv:ui.cpuLv};
  if(cfg.rs)Object.assign(RS,cfg.rs);if(cfg.gb!=null)goalBlock=!!cfg.gb;
  world=newWorld(cfg.N,cfg.grid);world.seed=cfg.wseed;
  // オンラインの席(色と順番)は入った順ではなく、ホストが配る種 ord から並べ替える。seat[ネットの番号]=席。再戦のたびに引き直す
  const seat=[...Array(cfg.N).keys()];if(cfg.net&&cfg.ord!=null)for(let i=cfg.N-1;i>0;i--){const j=Math.floor(rng(cfg.ord,5,i,0)*(i+1));const t=seat[i];seat[i]=seat[j];seat[j]=t}
  const names=cfg.names?(()=>{const a=[];cfg.names.forEach((n,i)=>{a[seat[i]]=n});return a})():null;
  // 再戦なら前回の勝者(オンラインはネットの番号で覚えている)の名前に👑
  const prev=lastWin&&lastWin.net===!!cfg.net&&lastWin.N===cfg.N?lastWin.ids.map(id=>cfg.net?seat[id]:id):[];
  match={seat,host:!!cfg.net&&cfg.me===0,prev,ph:0,turn:0,order:[],seed:cfg.seed,base:Math.floor(rng(cfg.seed,7,0,0)*cfg.N),gap:cfg.gap,q:[],bags:0,dropping:false,done:false,
    net:!!cfg.net,simG:cfg.simG==null?true:!!cfg.simG,plans:[],cpu:cfg.net?[]:[...Array(cfg.N).keys()].map(i=>i>=cfg.N-Math.min(cfg.N-1,cfg.cpuN|0)),cpuLv:Math.max(0,Math.min(2,cfg.cpuLv|0)),cpuJ:null,me:cfg.net?seat[cfg.me]:-1,names,acts:[],gone:[],wait:false,lost:'',limit:cfg.net||cfg.timer?TURN_SEC:0,tStart:0,
    balls:(Array.isArray(cfg.balls)?cfg.balls:[]).slice(0,2).map(v=>Math.max(1,Math.min(60,v|0)))};
  $('winPop').hidden=true;ui.stamp=null;
  ui.ghosts=[];drawGhosts();clearPieceObjs();gridChanged();buildDividers();drawFace();openSheet(null);showHome(null);enterPhase(0);
}
function enterPhase(ph){
  match.ph=ph;match.dropping=false;undoS=[];redoS=[];cancelPend();
  if(ph>=FLOW.length){match.done=true;lastWin={net:match.net,N:world.N,ids:winners().map(s=>match.net?match.seat.indexOf(s):s)};ui.tool='aim';changed();drawFace();winFx();return}
  const f=FLOW[ph];if(f.k==='place'){match.order=phaseOrder(ph);match.turn=0;match.plans=[];beginTurn()}else ui.tool='aim';
  changed();
}
function beginTurn(){
  const f=FLOW[match.ph];ui.owner=simPh()&&match.net?match.me:curPlayer();ui.tab=f.what;cancelPend();ui.rot=0;ui.touchPrev=null;
  if(f.what==='t'){refillBag();if(!offer().includes(ui.tool))ui.tool=offer()[0]}else if(!GIM[ui.tool])ui.tool='bumper';previewKey='';
  match.tStart=performance.now();match.tickS=-1;turnFx();
}
function afterPlan(by){
  if(by===ui.owner){ui.pend=null;setHint('');ui.touchPrev=null}
  SFX.play('place',{x:W/2});
  if(nPlanned()>=world.N){resolvePlans();return}
  if(!match.net){match.turn++;beginTurn()}
  changed();
}
/* 全員の置き場所がそろったら公開。マスが1つでも被った人どうしは全員なし。残りを席の順に置く(順番が固定なので決定論) */
function resolvePlans(){
  const N=world.N,ps=[],cnt={},clash=[],ng=[],put=[];
  for(let i=0;i<N;i++){const a=match.plans[i];if(!a)continue;const p=makePiece(world,a[0],a[1],a[2],a[3],i,a[4]);world.nextId--;ps.push({i,a,p,ks:cellsOf(p).map(([c,r])=>kk(c,r))})}
  for(const q of ps)for(const k of q.ks.filter((k,j)=>q.ks.indexOf(k)===j))cnt[k]=(cnt[k]||0)+1;
  for(const q of ps){
    if(q.ks.some(k=>cnt[k]>1)){clash.push(q);continue}
    const p=makePiece(world,q.a[0],q.a[1],q.a[2],q.a[3],q.i,q.a[4]);
    if(validate(world,p)){world.nextId--;ng.push(q);continue}   /* 単独では置けても、ほかの人のと合わせるとゴールが塞がる等 */
    world.pieces.push(p);put.push(q)}
  (match.reveals||(match.reveals={}))[match.ph]={clash:clash.map(q=>q.i),ng:ng.map(q=>q.i),put:put.map(q=>q.i)};
  revealFx(clash.concat(ng));
  enterPhase(match.ph+1);
}
function afterPlace(){
  if(++match.turn<match.order.length*FLOW[match.ph].rounds){beginTurn();changed();return}
  enterPhase(match.ph+1);
}
/* 試合の行動 {k:'place',by,p:[種類,回転,列,行,状態]} / {k:'pass',by} / {k:'drop',ph}。
   オフラインはその場で適用、オンラインはホストが順番を決めて全員に配り、全員が同じ順に適用する(行動だけを送る方式) */
function act(a){if(match&&match.net){match.wait=a.k!=='drop';window.NET.send(a);refreshUI();return}applyAct(a)}
function applyAct(a){
  if(!inMatch())return;const f=FLOW[match.ph];if(match.net&&a.by===match.me)match.wait=false;
  if(a.k==='place'||a.k==='pass'){if(f.k!=='place'||(a.tk!=null&&a.tk!==turnKey()))return;
    if(simPh()){if(!(a.by>=0&&a.by<world.N)||planned(a.by)||(!match.net&&a.by!==curPlayer()))return}else if(a.by!==curPlayer())return}
  if(a.k==='place'){const[kind,rot,c,r,ex]=a.p;if(f.what==='t'?!offer().includes(kind):!GIM[kind])return;
    const p=makePiece(world,kind,rot|0,c|0,r|0,a.by,ex);if(validate(world,p)||(kind==='tunnel'&&p.fp.length!==4)){world.nextId--;return}
    if(simPh()){world.nextId--;match.plans[a.by]=[kind,rot|0,c|0,r|0,ex==null?null:ex];afterPlan(a.by);refreshUI();return}
    world.pieces.push(p);if(f.what==='t')match.q.splice(match.q.indexOf(kind),1);
    if(a.by===ui.owner){ui.pend=null;setHint('');ui.touchPrev=null}SFX.play('place',{x:gimCenterAny(p)});changed();afterPlace()}
  else if(a.k==='pass'){if(simPh()){match.plans[a.by]=null;afterPlan(a.by)}else afterPlace()}
  else if(a.k==='drop'){if(f.k!=='drop'||match.dropping||a.ph!==match.ph||(match.net&&!a.host))return;startDrop()}
  refreshUI();
}
const gimCenterAny=p=>isTet(p.kind)?gridOf(world).center(p.cells[0].c,p.cells[0].r)[0]:gimCenter(p,world.grid)[0];
// 届いた行動は、玉が落ちている間は待たせて順に適用する。ホストは抜けた人の番を自動でパスする
function pumpActs(){
  if(!match||live)return;
  while(match.acts.length&&!live)applyAct(match.acts.shift());
  const ak=match.autoS||(match.autoS={});
  if(match.net&&window.NET.isHost&&simPh())for(let i=0;i<world.N;i++){const k=turnKey()+':'+i;if(match.gone[i]&&!planned(i)&&!ak[k]){ak[k]=1;window.NET.send({k:'pass',by:i,proxy:1,tk:turnKey()})}}
  if(match.net&&window.NET.isHost&&placePh()&&!simPh()&&match.gone[curPlayer()]){const k=match.ph+':'+match.turn;if(match.autoK!==k){match.autoK=k;window.NET.send({k:'pass',by:curPlayer(),proxy:1,tk:turnKey()})}}
}
const placePh=()=>inMatch()&&FLOW[match.ph].k==='place';
/* ---- CPU(オフラインの対戦相手) ----
   置き方の候補をいくつか作り、それぞれの盤面で数球を試し打ちして「自分の得点 − ほかの人の平均」が一番よいものを選ぶ。
   試し打ちの位置は自分で引く(本番の落下の種は見ない=ズルをしない)。計算はフレームに分けて少しずつ進め、画面を止めない。
   c:候補の数 s:試し打ちの球数 top:上位いくつからランダムに選ぶか(よわいほど雑) */
const CPU_LV=[{name:'よわい',c:6,s:4,top:3},{name:'ふつう',c:14,s:6,top:1},{name:'つよい',c:26,s:10,top:1}],CPU_MS=10,CPU_WAIT=900;
function cpuEval(w,st,d,seat,heat){
  const N=w.N,t0=w.tally.slice(),g=gridOf(w);fire(w,st,d);let n=0;
  while(inPlay(w)&&n<2400){tick(w);n++;w.ev.length=0;w.done.length=0;
    if(heat&&!(n&3))for(const b of w.balls){if(b.y<GY0||b.y>GYB)continue;const[c,r]=g.at(b.x,b.y),k=kk(c,r);heat.set(k,(heat.get(k)||0)+1)}}
  let me=0,ot=0;for(let i=0;i<N;i++){const v=w.tally[i]-t0[i];if(i===seat)me+=v;else ot+=v}
  return me-ot/Math.max(1,N-1);
}
function cpuCands(w,seat,n,heat,Rn,what){
  const g=gridOf(w),cells=allCells(g),hot=[...heat.entries()].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,40).map(e=>[Math.floor(e[0]/256)-64,e[0]%256-64]);
  const pool=hot.length?hot:cells,gx=goalX(w.N,seat)+goalW(w.N)/2,low=cells.filter(([c,r])=>{const z=g.center(c,r);return z[1]>H*.55&&Math.abs(z[0]-gx)<goalW(w.N)*.6});
  const out=[],seen=new Set(),gk=Object.keys(GIM),nr=w.grid==='sq'?4:6;
  for(let tries=0;out.length<n&&tries<n*30;tries++){
    const[hc,hr]=pool[Math.floor(Rn()*Rn()*pool.length)],c=hc+Math.floor(Rn()*3)-1,r=hr-Math.floor(Rn()*3);   /* 玉の通り道の少し上 */
    const kind=what==='t'?offer()[Rn()<.5?0:1]:gk[Math.floor(Rn()*gk.length)],rot=Math.floor(Rn()*nr);let ex=null;
    if(kind==='warp'){const e=(low.length?low:cells)[Math.floor(Rn()*(low.length||cells.length))];ex={bc:e[0],br:e[1]}}
    else if(kind==='tunnel')ex={k:2+Math.floor(Rn()*6),dc:Math.floor(Rn()*5)-2};
    else if(kind==='cannon')ex={a:[0,60,70,80,90,100,110][Math.floor(Rn()*7)]};
    const p=makePiece({nextId:-1,grid:w.grid},kind,rot,c,r,seat,ex);
    if(validate(w,p)||(kind==='tunnel'&&p.fp.length!==4))continue;
    const a=[kind,rot,c,r,ex],key=JSON.stringify(a);if(seen.has(key))continue;seen.add(key);out.push(a)}
  return out;
}
function* cpuThink(seat){
  const lv=CPU_LV[match.cpuLv],f=FLOW[match.ph],base=cloneWorld(world);
  let z=Math.floor(rng(match.seed,600+match.ph,match.turn,seat)*2147483645)+1;const Rn=()=>{z=(z*16807)%2147483647;return z/2147483647};
  const shots=[];for(let j=0;j<lv.s;j++)shots.push([Math.floor(Rn()*33),Rn()<.5?-1:1]);
  const heat=new Map();let b0=0;for(const[st,d]of shots){b0+=cpuEval(cloneWorld(base),st,d,seat,heat);yield}
  const sc=[];
  for(const a of cpuCands(base,seat,lv.c,heat,Rn,f.what)){const wb=cloneWorld(base);wb.pieces.push(makePiece(wb,a[0],a[1],a[2],a[3],seat,a[4]));let v=0;
    for(const[st,d]of shots){v+=cpuEval(cloneWorld(wb),st,d,seat,null);yield}sc.push([v,a])}
  if(!sc.length)return null;
  sc.sort((x,y)=>y[0]-x[0]);const pick=sc[Math.floor(Rn()*Math.min(lv.top,sc.length))];
  return lv.top===1&&pick[0]<b0?null:pick[1];   /* 置くと損なら(ふつう以上は)パス */
}
function cpuStep(t){
  if(!inMatch()||match.net||!placePh()||live||!isCpu(curPlayer())){if(match)match.cpuJ=null;return}
  const who=curPlayer(),k=turnKey();if(!match.cpuJ||match.cpuJ.k!==k)match.cpuJ={k,g:cpuThink(who),t0:t,res:undefined,sent:false};
  const J=match.cpuJ;
  if(J.res===undefined){const end=performance.now()+CPU_MS;while(performance.now()<end){const r=J.g.next();if(r.done){J.res=r.value;break}}}
  if(J.res!==undefined&&!J.sent&&t-J.t0>CPU_WAIT){J.sent=true;act(J.res?{k:'place',by:who,tk:k,p:J.res}:{k:'pass',by:who,tk:k});if(!J.res)notice(pname(who)+'はパスしました')}
}
/* テスト用:その場で最後まで考えた結果を返す */
function cpuThinkNow(seat){const g=cpuThink(seat);let r;do r=g.next();while(!r.done);return r.value}
function matchPass(){if(!myTurn()||live)return;act({k:'pass',by:ui.owner,tk:turnKey()})}
// 玉を落とすのはホストだけ(オフラインは誰でも)
const canDrop=()=>!match.net||match.host;
function matchDrop(){if(!inMatch()||FLOW[match.ph].k!=='drop'||match.dropping||live||!canDrop())return;act({k:'drop',ph:match.ph,by:match.net?match.me:0})}
function startDrop(){
  match.dropping=true;cancelPend();
  ensureLive();live.before=null;const n=dropN(match.ph),g=match.gap;
  // 落とす位置は試合の種から決める(同じ種なら同じ位置。行動ログからの再現にも使える)
  for(let i=0;i<n;i++)live.q.push({t:live.t+i*g,s:Math.min(32,Math.floor(rng(match.seed,match.ph,i,1)*33)),d:rng(match.seed,match.ph,i,2)<.5?-1:1});
  if(g===0){while(live.q.length&&live.q[0].t<=live.t){const z=live.q.shift();fireNow(z.s,z.d)}}
  if(ui.speed===0)runInstant();
}
function exitMatch(){if(live)return;lastWin=null;$('winPop').hidden=true;ui.stamp=null;if(match&&match.net)window.NET.leave();match=null;cancelPend();ui.tool=tetKinds()[2];drawFace();changed()}
function renderBanner(){
  const el=$('banner');if(!match){if(!el.hidden){el.hidden=true;fit()}return}
  const dot=i=>`<b class="dot" style="--c:${PC[i]}"></b>`,step=`<span class="ph">${Math.min(match.ph+1,FLOW.length)}/${FLOW.length}</span>`;let h;
  if(match.lost)h=`<b>${esc(match.lost)}</b><button class="btn y" data-a="home">メニューへ</button>`;
  else if(match.done){const t=world.tally.slice(0,world.N),mx=Math.max(...t),win=t.map((v,i)=>v===mx?i:-1).filter(i=>i>=0);
    const again=!match.net||(window.NET.isHost&&window.NET.online>=2)?'<button class="btn y" data-a="again">もう一度</button>':'';
    h=`<span class="big">${win.length>1?'引き分け!':dot(win[0])+esc(pname(win[0]))+'の勝ち!'}</span><span class="sc">${t.map((v,i)=>dot(i)+v).join(' ')}</span>${again}<button class="btn" data-a="home">メニューへ</button>`}
  else{const f=FLOW[match.ph];
    const tmr=match.limit?'<span class="tm" id="tm"><i></i><b></b></span>':'',pass='<button class="btn" data-a="pass">パス</button>';
    if(f.k==='place'&&simPh()){const ds=[...Array(world.N).keys()].map(i=>`<b class="dot${planned(i)?'':' off'}" style="--c:${PC[i]}"></b>`).join('');
      if(match.net){const mine=!planned(match.me);h=`${step}<b>${mine?'同時にギミック':'公開待ち'}</b><span class="dots">${ds}</span>${mine?tmr+pass:''}`}
      else{const who=curPlayer(),cp=isCpu(who);h=`${step}${dot(who)}<b>${esc(pname(who))}の番</b><span>${cp?'考え中…':'ギミック(ひみつ)'}</span>${cp?'':tmr+pass}`}}
    else if(f.k==='place'){const who=curPlayer(),mine=!match.net||who===match.me,k=Math.floor(match.turn/match.order.length)+1;
      const cp=isCpu(who);h=`${step}${dot(who)}<b>${match.net&&mine?'あなた':esc(pname(who))}の番</b><span>${cp?'考え中…':(f.what==='t'?'ブロック':'ギミック')+(f.rounds>1?` ${k}/${f.rounds}`:'')}</span>${match.limit&&!cp?'<span class="tm" id="tm"><i></i><b></b></span>':''}${mine&&!cp?'<button class="btn" data-a="pass">パス</button>':''}`}
    else{const n=dropN(match.ph);h=`${step}<b>${match.dropping?n+'球 落下中…':'ランダムに'+n+'球'}</b>${match.dropping?'':canDrop()?'<button class="btn y" data-a="drop">落とす!</button>':'<span>ホストが落とします</span>'}`}}
  if(el.innerHTML!==h){el.innerHTML=h;el.hidden=false;fit()}
}
// 手番が始まったときの演出(描画側のみ)。オンラインでは自分の番を大きく知らせる
function turnFx(){
  const sim=simPh(),who=sim&&match.net?match.me:curPlayer(),mine=match.net&&who===match.me,el=$('turnPop');
  const sub=isCpu(who)?'考え中…':sim?(match.net?'置き場所が被ると、被った人は置けません':'ほかの人は見ないでね'):match.limit?`${TURN_SEC}秒`:'';
  el.innerHTML=`<b class="dot" style="--c:${PC[who]}"></b>${sim&&match.net?'みんな同時にギミック!':mine?'あなたの番!':esc(pname(who))+'の番'}${sub?`<small>${sub}</small>`:''}`;
  el.style.setProperty('--c',PC[who]);el.className='turnPop'+(mine?' mine':'');void el.offsetWidth;el.classList.add('go');el.hidden=false;
  SFX.play(mine||!match.net?'myturn':'turn');if(mine&&navigator.vibrate)try{navigator.vibrate(60)}catch(e){}
}
// 持ち時間:帯に残り秒と減っていくバーを出し、残り5秒からは赤く点滅して音で知らせる。0秒で自動的にパス
function turnTimer(){
  if(!inMatch()||!match.limit||FLOW[match.ph].k!=='place'||live)return;
  const rem=match.limit-(performance.now()-match.tStart)/1000,sim=simPh(),who=sim&&match.net?match.me:curPlayer(),mine=!match.net||(sim?!planned(match.me):who===match.me);
  const el=$('tm');if(el){const s=Math.max(0,Math.ceil(rem));el.querySelector('b').textContent=s;el.querySelector('i').style.width=Math.max(0,rem/match.limit*100)+'%';el.classList.toggle('hurry',rem<=5)}
  const sec=Math.ceil(rem);if(rem<=5&&rem>0&&sec!==match.tickS){match.tickS=sec;if(mine)SFX.play('tick',{v:sec})}
  const k=turnKey();
  if(rem<=0&&mine&&match.toK!==k&&!match.wait){match.toK=k;cancelPend();ui.touchPrev=null;SFX.play('timeup');notice('時間切れ!パスします');act({k:'pass',by:who,tk:k})}
  // 応答のない人(画面を閉じた・止まった)の番は、ホストが少し待ってから代わりにパスする
  if(match.net&&window.NET.isHost&&sim&&rem<=-12){const ak=match.autoS||(match.autoS={});for(let i=0;i<world.N;i++)if(i!==match.me&&!planned(i)&&!ak[k+':'+i]){ak[k+':'+i]=1;window.NET.send({k:'pass',by:i,proxy:1,tk:k})}}
  else if(match.net&&window.NET.isHost&&!mine&&rem<=-12&&match.hostK!==k){match.hostK=k;window.NET.send({k:'pass',by:who,proxy:1,tk:k})}
}
// 勝者の演出:順位表のカード、紙吹雪、勝った色のゴールを金色で囲む(描画側のみ)
const winners=()=>{const t=world.tally.slice(0,world.N),mx=Math.max(...t);return t.map((v,i)=>v===mx?i:-1).filter(i=>i>=0)};
function winFx(){
  const t=world.tally.slice(0,world.N),win=winners(),me=match.net?match.me:-1,iWon=win.includes(me)&&win.length===1;
  const order=[...t.keys()].sort((a,b)=>t[b]-t[a]||a-b);let rank=0,prev=null;
  const rows=order.map((i,k)=>{if(t[i]!==prev){rank=k+1;prev=t[i]}return`<li class="${win.includes(i)?'w':''}"><span class="rk">${rank}位</span><b class="dot" style="--c:${PC[i]}"></b><span class="nm">${esc(pname(i))}${i===me?'(あなた)':''}</span><span class="pt">${t[i]}</span></li>`}).join('');
  const title=win.length>1?'引き分け!':iWon?'あなたの勝ち!':`${esc(pname(win[0]))}の勝ち!`;
  const card=$('winPop');card.querySelector('.wtitle').innerHTML=title;card.querySelector('.wtitle').style.setProperty('--c',PC[win[0]]);card.querySelector('.rank').innerHTML=rows;
  card.classList.toggle('lose',match.net&&!win.includes(me));
  const cf=$('confetti');cf.innerHTML='';const cols=win.length>1?PC.slice(0,world.N):[PC[win[0]],'#ffd23f','#ffffff'];
  for(let k=0;k<90;k++){const e=document.createElement('i');e.style.left=Math.random()*100+'%';e.style.background=cols[k%cols.length];e.style.animationDelay=(Math.random()*1.2)+'s';e.style.animationDuration=(2.2+Math.random()*1.8)+'s';e.style.setProperty('--r',(Math.random()*720-360)+'deg');e.style.setProperty('--x',(Math.random()*120-60)+'px');cf.appendChild(e)}
  card.hidden=false;card.classList.remove('go');void card.offsetWidth;card.classList.add('go');
  SFX.play('win');if(iWon&&navigator.vibrate)try{navigator.vibrate([60,40,120])}catch(e){}
}
function refreshUI(){
  const tb=t=>`<button class="tool${t===ui.tool?' on':''}${GIM[t]?' g':''}" data-t="${t}">${icon(t)}${t==='erase'?'消す':TET[t]?t:HEXT[t]?t:GIM[t].name}</button>`;
  const blk=inMatch()&&FLOW[match.ph].k==='place'&&FLOW[match.ph].what==='t';
  $('tools').innerHTML=(ui.tab==='g'?Object.keys(GIM):blk?offer():tetKinds()).map(tb).join('')+(match?'':tb('erase'));$('tools').classList.toggle('wait',!!match&&!myTurn());
  $('owners').innerHTML=[...Array(world.N).keys()].map(i=>`<button class="${i===ui.owner?'on':''}" style="--c:${PC[i]}" data-o="${i}" aria-label="${PN[i]}"${match&&i!==ui.owner?' disabled':''}>${PN[i]}</button>`).join('');
  on2('#tabSeg button',v=>v===ui.tab);$('tabSeg').classList.toggle('locked',!!match);
  const on=on2;
  on('#modeSeg button',v=>v===ui.mode);on('#sweepSeg button',v=>+v===ui.sweepT);on('#dirSeg button',v=>+v===ui.dir);on('#guideSeg button',v=>v===ui.guide);on('#speedSeg button',v=>+v===ui.speed);on('#nSeg button',v=>+v===world.N);on('#gridSeg button',v=>v===world.grid);on('#rndSeg button',v=>+v===ui.rndN);
  $('timingBox').hidden=ui.mode!=='timing';$('pickBox').hidden=ui.mode!=='pick';
  $('pos').value=ui.pos;$('posO').textContent=`${ui.pos+1}段目`;
  $('shiftSeg').innerHTML=[...Array(world.N).keys()].map(i=>`<button data-v="${i}" class="${i===world.shift?'on':''}">${i}</button>`).join('');
  $('legend').innerHTML=[...Array(world.N).keys()].map(i=>`<span style="--c:${PC[i]}">${PN[i]}</span>`).join('')+'<span style="--c:#3a3f5c">消滅</span>';
  $('seedTxt').textContent='シード '+world.seed;syncParams();
  syncScores();$('hashTxt').textContent='盤面ハッシュ #'+hashOf(world);
  $('restore').checked=ui.restore;$('goalBlk').checked=goalBlock;$('undo').disabled=!undoS.length||!!match;$('redo').disabled=!redoS.length;
  const dropPh=inMatch()&&FLOW[match.ph].k==='drop';$('fabShoot').disabled=ui.bulkRunning||(!!match&&!(dropPh&&!match.dropping&&canDrop()));$('fabShoot').textContent=match?(dropPh?`落とす!×${dropN(match.ph)}`:'撃つ!'):ui.rdOn?`撃つ!×${ui.rdN}`:'撃つ!';$('rdOn').checked=!!ui.rdOn;
  $('placeBtn').disabled=!(ui.touchPrev&&placing())||!!live;const rt=placing()&&(isTet(ui.tool)||GIM[ui.tool].dirs!=='none'||!!GIM[ui.tool].rot);$('rotL').disabled=$('rotR').disabled=!rt;$('rdNO').textContent=ui.rdN+'球';$('rdN').value=ui.rdN;on2('#rdGapSeg button',v=>+v===ui.rdGap);document.querySelectorAll('#wtabs button').forEach(b=>b.classList.toggle('on',b.dataset.s===sheetOpen));
  renderSaves();renderBanner();renderStampUI();
}
function pickTool(t){if(inMatch()&&FLOW[match.ph].k==='place'&&FLOW[match.ph].what==='t'&&isTet(t)&&!offer().includes(t))return;ui.tool=ui.tool===t&&!inMatch()?'aim':t;ui.rot=0;ui.touchPrev=null;previewKey='';cancelPend();refreshUI();setStatus(ui.tool==='aim'?'発射モード':ui.tool==='erase'?'消すブロックをクリック':`${nameOf(t)}:置く場所をクリック`)}
function gridChanged(){clearPieceObjs();if(previewObj){scene.remove(previewObj.g);previewObj=null}previewKey='';if(isTet(ui.tool)&&!tetKinds().includes(ui.tool))ui.tool=tetKinds()[2];ui.rot=0;drawFace()}
$('tools').addEventListener('click',e=>{const b=e.target.closest('.tool');if(b)pickTool(b.dataset.t)});
$('tabSeg').onclick=e=>{const v=e.target.dataset.v;if(v&&!match){ui.tab=v;refreshUI();$('tools').scrollLeft=0}};
$('rdN').oninput=e=>{ui.rdN=+e.target.value;refreshUI()};
$('rdGapSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.rdGap=+v;refreshUI()}};
$('rdOn').onchange=e=>{ui.rdOn=e.target.checked;refreshUI()};
$('owners').addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!match){ui.owner=+b.dataset.o;previewKey='';refreshUI()}});
$('rotL').onclick=()=>rotate(-1);$('rotR').onclick=()=>rotate(1);
// 大砲は回転ボタンを押し続けると3°ずつ細かく回る
for(const[id,d]of[['rotL',-1],['rotR',1]]){let t1=0,t2=0;const stop=()=>{clearTimeout(t1);clearInterval(t2)};
  $(id).addEventListener('pointerdown',()=>{stop();if(ui.tool!=='cannon')return;t1=setTimeout(()=>{t2=setInterval(()=>rotate(d,1),60)},380)});
  for(const ev of['pointerup','pointerleave','pointercancel'])$(id).addEventListener(ev,stop)}
$('modeSeg').onclick=e=>{const v=e.target.dataset.v;if(v){ui.mode=v;refreshUI();drawBulk()}};
$('sweepSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){ui.sweepT=v;refreshUI()}};
$('dirSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){ui.dir=v;refreshUI();drawBulk()}};
$('pos').oninput=e=>{ui.pos=+e.target.value;refreshUI();drawBulk()};
$('fabShoot').onclick=shoot;
$('guideSeg').onclick=e=>{const v=e.target.dataset.v;if(v){ui.guide=v;gcache.clear();guideKey='';refreshUI()}};
$('speedSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.speed=+v;refreshUI()}};
$('restore').onchange=e=>{ui.restore=e.target.checked};
$('clrGhost').onclick=()=>{ui.ghosts=[];drawGhosts()};
$('bulkRun').onclick=runBulk;
buildParams();
$('params').addEventListener('input',e=>{const k=e.target.dataset.k;if(!k)return;if(match&&match.net&&inMatch()){syncParams();return setStatus('オンライン対戦中は変えられません',true)}RS[k]=+e.target.value;changed()});
$('paramReset').onclick=()=>{if(match&&match.net&&inMatch())return setStatus('オンライン対戦中は変えられません',true);Object.assign(RS,RS0);changed();setStatus('物理定数を初期値に戻しました')};
$('seedB').onclick=()=>{world.seed=(Math.imul(world.seed^0x5bd1e995,0x01000193)>>>0)%100000;changed()};
$('gridSeg').onclick=e=>{const v=e.target.dataset.v;if(!v||v===world.grid||live)return;pushUndo();world.grid=v;world.pieces=[];gridChanged();changed();setStatus(v==='hex'?'六角形グリッドに切り替えました(取り消しで戻せます)':'正方形グリッドに切り替えました(取り消しで戻せます)')};
$('nSeg').onclick=e=>{const v=+e.target.dataset.v;if(!v||v===world.N||live)return;pushUndo();world.N=v;world.shift=0;world.pieces.forEach(p=>{if(p.owner>=v)p.owner%=v});if(ui.owner>=v)ui.owner=0;buildDividers();drawFace();changed()};
$('shiftSeg').onclick=e=>{const v=e.target.dataset.v;if(v==null||live)return;world.shift=+v;drawFace();changed()};
$('resetSt').onclick=()=>{if(live)return;pushUndo();world.pieces.forEach(p=>{if(!isTet(p.kind))p.st=initSt(p.kind,p.rot)});changed()};
$('resetTally').onclick=()=>{world.tally=[0,0,0,0];refreshUI()};
$('repair').onclick=()=>{if(live)return;pushUndo();world.pieces.forEach(p=>{if(isTet(p.kind))p.cells.forEach(q=>q.hp=100);else p.hp=100});changed();setStatus('耐久を全回復しました(壊れたマスは戻りません)')};
$('clearAll').onclick=()=>{if(live)return;pushUndo();world.pieces=[];changed();setStatus('盤面を空にしました(取り消しで戻せます)')};
$('sample').onclick=()=>{if(live)return;pushUndo();const s=sampleBoard(world.N,world.grid);world.pieces=s.pieces;world.nextId=s.nextId;changed()};
$('goalBlk').onchange=e=>{if(match&&match.net&&inMatch()){e.target.checked=goalBlock;return setStatus('オンライン対戦中は変えられません',true)}goalBlock=e.target.checked;changed()};
$('rndSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){ui.rndN=v;refreshUI()}};
$('rndB').onclick=()=>{if(live)return;pushUndo();world.pieces=[];const n=randomInto(world,ui.rndN,$('rndG').checked,Math.random);changed();setStatus(`ランダムに${n}個置きました(取り消しで戻せます)`)};
$('undo').onclick=()=>{if(!undoS.length||live)return;redoS.push(snap());restoreSnap(undoS.pop());buildDividers();drawFace()};
$('redo').onclick=()=>{if(!redoS.length||live)return;undoS.push(snap());restoreSnap(redoS.pop());buildDividers();drawFace()};
$('exportB').onclick=()=>{$('code').value=encode(world,[ui.pos,ui.dir]);$('code').select();$('codeMsg').textContent='書き出しました。コピーして共有できます。';try{navigator.clipboard&&navigator.clipboard.writeText($('code').value).then(()=>{$('codeMsg').textContent='書き出して、クリップボードにコピーしました。'},()=>{})}catch(e){}};
$('importB').onclick=()=>{if(live)return;try{const{w,aim,rs}=decode($('code').value);pushUndo();const gc=w.grid!==world.grid;world=w;if(rs)Object.assign(RS,rs);if(aim){ui.pos=Math.max(0,Math.min(32,aim[0]|0));ui.dir=aim[1]<0?-1:1}if(gc)gridChanged();buildDividers();drawFace();changed();$('codeMsg').textContent='読み込みました。ハッシュ #'+hashOf(world)}catch(err){$('codeMsg').textContent='読み込めませんでした:'+err.message}};
const SKEY='tamatori-blocklab-saves';
function loadSaves(){try{return JSON.parse(localStorage.getItem(SKEY)||'[]')}catch(e){return[]}}
function renderSaves(){const s=loadSaves();$('saves').innerHTML=s.length?s.map((o,i)=>`<div><span></span><button class="btn" data-l="${i}">開く</button><button class="btn" data-d="${i}">削除</button></div>`).join(''):'<p class="note" style="margin:0">まだ保存はありません。</p>';$('saves').querySelectorAll('span').forEach((el,i)=>el.textContent=s[i].n)}
$('saveB').onclick=()=>{const n=$('saveName').value.trim()||('盤面 '+new Date().toLocaleString('ja-JP'));const s=loadSaves();s.unshift({n,c:encode(world,[ui.pos,ui.dir])});try{localStorage.setItem(SKEY,JSON.stringify(s.slice(0,20)));$('saveName').value='';setStatus('保存しました')}catch(e){setStatus('このブラウザでは保存できません',true)}renderSaves()};
$('saves').onclick=e=>{const b=e.target.closest('button');if(!b)return;const s=loadSaves();if(b.dataset.l!=null){$('code').value=s[+b.dataset.l].c;$('importB').onclick()}else if(b.dataset.d!=null){s.splice(+b.dataset.d,1);try{localStorage.setItem(SKEY,JSON.stringify(s))}catch(e){}renderSaves()}};
$('placeBtn').onclick=()=>{if(ui.touchPrev)tryPlace(ui.touchPrev.hc,ui.touchPrev.hr)};
// 試合中は盤面を作り替える操作を止める
for(const id of['gridSeg','nSeg','shiftSeg','resetSt','resetTally','repair','clearAll','sample','rndB','importB','bulkRun','seedB']){const f=$(id).onclick;$(id).onclick=e=>{if(inMatch())return setStatus('試合中はできません',true);return f(e)}}
$('banner').onclick=e=>{const b=e.target.closest('button');if(!b)return;const a=b.dataset.a;if(a==='pass')matchPass();else if(a==='drop')matchDrop();else if(a==='again')again();else if(a==='home')goHome()};
$('mHome').onclick=()=>goHome();
// 😀ボタンで絵文字の列を開き、選ぶと閉じてスタンプ待ちになる(ボタンに選んだ絵文字が出る)。✕でやめる
$('stampPal').innerHTML=STAMPS.map(e=>`<button>${e}</button>`).join('')+'<button class="x" aria-label="スタンプをやめる">✕</button>';
$('stampB').onclick=()=>{$('stampPal').hidden=!$('stampPal').hidden;refreshUI()};
$('stampPal').onclick=e=>{const b=e.target.closest('button');if(!b)return;ui.stamp=b.classList.contains('x')?null:b.textContent;$('stampPal').hidden=true;
  if(ui.stamp)setStatus(canStamp()?'盤面をタップしてスタンプ':'自分の番が終わったら盤面に貼れます');refreshUI()};
$('winOk').onclick=()=>{$('winPop').hidden=true};

/* ---------------- メインメニュー・オンライン ---------------- */
const LSN='tamatori-blocklab-name',LSC='tamatori-blocklab-code';
let homeN=2,lobby=null;   // lobby:{names,me,host}
function showHome(scr){$('home').hidden=!scr;if(!scr)return;openSheet(null);document.querySelectorAll('#home [data-h]').forEach(el=>el.hidden=el.dataset.h!==scr);
  if(scr==='on'){try{$('hName').value=$('hName').value||localStorage.getItem(LSN)||'';$('hCode').value=$('hCode').value||localStorage.getItem(LSC)||''}catch(e){}$('hJoin').disabled=false}
  on2('#hNSeg button',v=>+v===homeN)}
function notice(m){const el=$('status');el.textContent=m;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true},2600)}
function goHome(){
  if(live)return setStatus('玉が落ち終わるまで待ってください',true);
  if(match&&match.net&&inMatch()&&!confirm('オンライン対戦から抜けますか?'))return;
  if(match)exitMatch();if(lobby){window.NET.leave();lobby=null}showHome('top');
}
function again(){if(!match)return;if(!match.net)return startMatch(world.N);if(window.NET.isHost)netStart()}
function netStart(){window.NET.start({ord:(Math.random()*2147483647)|0,balls:ui.balls.slice(),grid:world.grid,seed:(Math.random()*2147483647)|0,wseed:(Math.random()*100000)|0,gap:ui.rdGap,gb:goalBlock,simG:ui.simG,rs:Object.fromEntries(PARAMS.map(p=>[p[0],RS[p[0]]]))})}
function renderLobby(){if(!lobby)return;const L=lobby;$('lCode').textContent=window.NET.code;$('lCount').textContent=`${L.names.length}人 / 最大4人`;
  $('lList').innerHTML=L.names.map((n,i)=>`<li><b class="dot" style="--c:#c9cfe6"></b><span>${esc(n)}</span>${i===0?'<em>ホスト</em>':''}${i===L.me?'<em class="me">あなた</em>':''}</li>`).join('');
  $('lStart').hidden=!L.host;$('lBalls').hidden=!L.host;$('lStart').disabled=L.names.length<2;$('lMsg').textContent=(L.host?(L.names.length<2?'2人以上集まると開始できます':'そろったら「開始する」'):'ホストの開始を待っています…')+'(色と順番は開始時にランダムで決まります)'}
const netH={
  lobby(names,me,host){lobby={names,me,host};if(!match||match.done||match.lost){if(match)exitMatchQuiet();showHome('lobby');renderLobby()}},
  start(cfg){lobby=lobby||{names:cfg.names,me:cfg.me,host:cfg.me===0};if(match&&live)return;match=null;startMatch(0,cfg);notice(`対戦開始!あなたは${PN[match.me]}です`)},
  // 届いた行動の by はネットの番号(ホストが付ける)なので席に直す。ホストの代わりのパス(proxy)は最初から席。落とせるのはホストだけなので host を覚えておく
  act(a){if(match&&match.net){a.host=a.by===0&&!a.proxy;if(!a.proxy)a.by=match.seat[a.by]??a.by;match.acts.push(a)}},
  left(i){if(lobby&&lobby.names)notice(`${lobby.names[i]||PN[i]}が抜けました`);if(match&&match.net){match.gone[match.seat[i]??i]=true;refreshUI()}},
  closed(m){if(match&&match.net&&!match.done){match.lost=m;refreshUI()}else if(!$('home').hidden||lobby){lobby=null;showHome('on');$('hMsg').textContent=m}else notice(m)},
  error(m){lobby=null;showHome('on');$('hMsg').textContent=m;$('hJoin').disabled=false},
  cursor(i,c){if(match&&match.net)match.rc={i:match.seat[i]??i,c}},
  stamp(i,st){if(match&&match.net)showStamp(st,match.seat[i]??i)},
  desync(){notice('⚠ 同期ずれを検出しました(結果が端末ごとに違います)')}
};
function exitMatchQuiet(){lastWin=null;$('winPop').hidden=true;ui.stamp=null;match=null;cancelPend();ui.tool=tetKinds()[2];drawFace();changed()}
$('home').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b)return;const g=b.dataset.go;
  if(g==='lab'){showHome(null);if(match)exitMatch();if(isTet(ui.tool)&&!tetKinds().includes(ui.tool))ui.tool=tetKinds()[2];refreshUI();setStatus('ラボ:自由に置いて試せます')}else showHome(g)});
$('hNSeg').onclick=e=>{const v=+e.target.dataset.v;if(v){homeN=v;syncCpuSel()}};
$('hCpuSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null&&!e.target.disabled){ui.cpuN=+v;syncCpuSel()}};
$('hLvSeg').onclick=e=>{const v=e.target.dataset.v;if(v!=null){ui.cpuLv=+v;syncCpuSel()}};
function syncCpuSel(){ui.cpuN=Math.min(ui.cpuN,homeN-1);on2('#hNSeg button',x=>+x===homeN);on2('#hCpuSeg button',x=>+x===ui.cpuN);on2('#hLvSeg button',x=>+x===ui.cpuLv);
  document.querySelectorAll('#hCpuSeg button').forEach(b=>{b.disabled=+b.dataset.v>homeN-1});$('hLvSeg').hidden=!ui.cpuN}
syncCpuSel();
// 落とす玉の数の選択(オフラインの設定画面とロビーのホスト用。どちらも ui.balls を共有)
{const opts=[3,5,8,10,12,15,20,25,30,40,50].map(v=>`<option value="${v}">${v}球</option>`).join('');
  for(const id of['hB1','hB2','lB1','lB2']){const el=$(id);el.innerHTML=opts;el.onchange=()=>{const k=id.endsWith('1')?0:1;ui.balls[k]=+el.value;syncBallSel()}}}
for(const id of['hSimG','lSimG'])$(id).onchange=e=>{ui.simG=e.target.checked;$('hSimG').checked=$('lSimG').checked=ui.simG};
function syncBallSel(){$('hB1').value=$('lB1').value=ui.balls[0];$('hB2').value=$('lB2').value=ui.balls[1]}
syncBallSel();
$('verT').textContent=$('verM').textContent=`v${VERSION}`+(BUILD!=='dev'?` (${BUILD})`:'');
$('hOffStart').onclick=()=>{if(match)exitMatch();ui.offTimer=$('hTimer').checked;ui.simG=$('hSimG').checked;startMatch(homeN)};
$('hCode').oninput=e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,4)};
$('hJoin').onclick=()=>{const name=$('hName').value.trim().slice(0,10),code=$('hCode').value.trim();
  if(!name){$('hMsg').textContent='表示名を入れてください';return}if(!/^\d{4}$/.test(code)){$('hMsg').textContent='部屋コードは4桁の数字です';return}
  try{localStorage.setItem(LSN,name);localStorage.setItem(LSC,code)}catch(e){}
  $('hMsg').textContent='接続中…';$('hJoin').disabled=true;window.NET.join(code,name,netH)};
$('lStart').onclick=()=>{if(lobby&&lobby.host&&lobby.names.length>=2)netStart()};
$('lLeave').onclick=()=>{window.NET.leave();lobby=null;showHome('on');$('hMsg').textContent=''};

/* pointer */
const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,0,1),-1.2),tmpV=new THREE.Vector3();
function toBoard(e){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);if(!ray.ray.intersectPlane(plane,tmpV))return null;return{x:tmpV.x*10+270,y:420-tmpV.y*10}}
const cellAt=q=>{const[hc,hr]=gridOf(world).at(q.x,q.y);return{hc,hr}};
function pieceAt(q){if(q.y<GY0||q.y>GYB)return null;const[c,r]=gridOf(world).at(q.x,q.y);return occupancy(world.pieces).get(kk(c,r))||null}
/* ワープとトンネルは2回に分けて置く:1回目で入口、2回目で出口(ui.pend に入口を覚えておく) */
const twoStep=()=>!!(GIM[ui.tool]&&GIM[ui.tool].two);
// 置こうとしているもの c={k:種類,r:回転,a:大砲の向き,hc,hr,p:2回置きの1つ目}から候補を作る(自分のプレビューと、オンラインで相手の位置を見せるのに使う)
function candOf(w,c,owner){
  if(GIM[c.k]&&GIM[c.k].two&&c.p){const a={hc:c.p[0],hr:c.p[1]};return makePiece(w,c.k,GIM[c.k].rot?c.r:0,a.hc,a.hr,owner,c.k==='warp'?{bc:c.hc,br:c.hr}:{k:Math.max(0,c.hr-a.hr),dc:c.hc-a.hc})}
  return makePiece(w,c.k,c.r,c.hc,c.hr,owner,c.k==='cannon'?{a:c.a%120}:null);
}
const curIntent=(hc,hr)=>({k:ui.tool,r:ui.rot,a:ui.canV,hc,hr,p:twoStep()&&ui.pend?[ui.pend.hc,ui.pend.hr]:null});
function buildCand(w,hc,hr){return candOf(w,curIntent(hc,hr),ui.owner)}
function candidate(hc,hr){return buildCand({nextId:-1,grid:world.grid},hc,hr)}
function checkAt(hc,hr){const key=[ui.ver,ui.tool,ui.rot,ui.canV,hc,hr,ui.pend?ui.pend.hc+'/'+ui.pend.hr:''].join(',');if(vcache.key!==key){vcache.key=key;
  let m='';if(twoStep()&&ui.pend){if(ui.tool==='warp'&&hc===ui.pend.hc&&hr===ui.pend.hr)m='入口とは別の場所を選んでください';else if(ui.tool==='tunnel'&&candidate(hc,hr).st.k<=0)m='出口は入口より2段以上下に置いてください'}
  vcache.msg=m||validate(world,candidate(hc,hr))}return vcache.msg}
function cancelPend(){if(!ui.pend)return;ui.pend=null;vcache.key='';previewKey='';setHint('')}
function tryPlace(hc,hr){if(live){setStatus('玉が落ち終わるまで置けません',true);return}if(match&&!myTurn()){setStatus(match.wait?'送信中です':simPh()?'置き場所は決定済みです。公開を待っています':'相手の番です',true);return}const msg=checkAt(hc,hr);if(msg){setStatus('置けません:'+msg,true);return}
  const x=ui.hover?ui.hover.x:270;
  if(twoStep()&&!ui.pend){ui.pend={hc,hr};ui.touchPrev=null;vcache.key='';previewKey='';SFX.play('place',{x});setHint(ui.tool==='warp'?'ワープの出口を置く場所を選んでください':'トンネルの出口を、入口の真下で選んでください');refreshUI();return}
  if(match){const cd=candidate(hc,hr);ui.pend=null;setHint('');ui.touchPrev=null;act({k:'place',by:ui.owner,tk:turnKey(),p:[cd.kind,cd.rot,cd.c,cd.r,cd.st]});return}
  pushUndo();world.pieces.push(buildCand(world,hc,hr));ui.pend=null;setHint('');ui.touchPrev=null;changed();SFX.play('place',{x})}
const placing=()=>!!((isTet(ui.tool)&&tetKinds().includes(ui.tool))||GIM[ui.tool])&&(!match||myTurn());
function setTouchPrev(x,y){const[hc,hr]=gridOf(world).at(x,y);ui.touchPrev={hc,hr,x,y};}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'||!placing()||live)return;const q=toBoard(e);if(!q)return;
  ui.drag={sx:q.x,sy:q.y,bx:ui.touchPrev?ui.touchPrev.x:q.x,by:ui.touchPrev?ui.touchPrev.y:q.y,moved:false,had:!!ui.touchPrev};
  if(!ui.touchPrev){setTouchPrev(q.x,q.y);refreshUI()}try{renderer.domElement.setPointerCapture(e.pointerId)}catch(err){}});
renderer.domElement.addEventListener('pointermove',e=>{const q=toBoard(e);if(e.pointerType==='mouse'){ui.hover=q;ui.touchPrev=null;return}
  const d=ui.drag;if(!d||!q)return;const dx=q.x-d.sx,dy=q.y-d.sy;if(!d.moved&&dx*dx+dy*dy<64)return;d.moved=true;
  const x=Math.max(2,Math.min(W-2,d.bx+dx)),y=Math.max(GY0+2,Math.min(GYB-2,d.by+dy));const old=ui.touchPrev;setTouchPrev(x,y);
  if(!old||old.hc!==ui.touchPrev.hc||old.hr!==ui.touchPrev.hr){const m=checkAt(ui.touchPrev.hc,ui.touchPrev.hr);setStatus(m?'置けません:'+m:'「ここに置く」で確定',!!m);refreshUI()}});
renderer.domElement.addEventListener('pointerleave',()=>{ui.hover=null});
renderer.domElement.addEventListener('pointerup',e=>{const q=toBoard(e);if(!q)return;
  if(ui.stamp&&canStamp()){placeStamp(q);return}
  if(ui.tool==='erase'){if(live)return;const p=pieceAt(q);if(p){pushUndo();world.pieces=world.pieces.filter(z=>z!==p);changed();SFX.play('erase',{x:q.x})}return}
  if(!placing())return;
  if(q.y<GY0-20||q.y>GYB+20)return;const g=cellAt(q);
  if(e.pointerType==='mouse')return tryPlace(g.hc,g.hr);
  const d=ui.drag;ui.drag=null;if(d&&d.moved)return;
  if(d&&d.had){setTouchPrev(q.x,q.y)}
  refreshUI();const tp=ui.touchPrev;const m=checkAt(tp.hc,tp.hr);setStatus(m?'置けません:'+m:'ドラッグで位置調整、「ここに置く」で確定',!!m)});
let wheelAcc=0;
renderer.domElement.addEventListener('wheel',e=>{if(!placing())return;e.preventDefault();
  if(ui.tool==='cannon'){wheelAcc+=e.deltaY;while(Math.abs(wheelAcc)>=25){const d=Math.sign(wheelAcc);wheelAcc-=d*25;rotate(d,1)}return}   // 大砲はホイール1目盛り(約100)で12°
  rotate(Math.sign(e.deltaY))},{passive:false});
addEventListener('keydown',e=>{if(e.target.closest('input,textarea'))return;const k=e.key;
  if((e.ctrlKey||e.metaKey)&&k.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).onclick();return}
  if(k==='r'||k==='R')rotate(1);else if(k==='e'||k==='E')rotate(-1);
  else if(k===' '){e.preventDefault();shoot()}
  else if(ui.mode==='pick'&&(k==='ArrowLeft'||k==='ArrowRight')){ui.pos=Math.max(0,Math.min(32,ui.pos+(k==='ArrowLeft'?-1:1)));refreshUI();drawBulk()}
  else if(ui.mode==='pick'&&(k==='ArrowUp'||k==='ArrowDown')){e.preventDefault();ui.dir=-ui.dir;refreshUI();drawBulk()}
  else if(k==='v'||k==='V')setView(ui.view==='flat'?'persp':'flat');
  else if(k==='Escape'){if(sheetOpen)openSheet(null);else if(ui.pend){cancelPend();refreshUI()}else if(!inMatch())pickTool('aim')}});

function updatePreview(){
  const q=ui.touchPrev?{x:ui.touchPrev.x,y:ui.touchPrev.y}:ui.hover;
  if(!placing()||!q||q.y<GY0-20||q.y>GYB+20||live){if(previewObj){scene.remove(previewObj.g);previewObj=null;previewKey=''}return}
  const g=cellAt(q),msg=checkAt(g.hc,g.hr),key=[world.grid,ui.tool,ui.rot,ui.canV,g.hc,g.hr,ui.owner,!!msg].join(',');
  if(key===previewKey)return;previewKey=key;if(previewObj)scene.remove(previewObj.g);
  const cd=candidate(g.hc,g.hr);previewObj=buildPiece(cd,world.grid,msg?'#6e7391':PC[ui.owner]); // 置けないときは灰色(赤は赤チームの色と紛らわしいので使わない)previewObj.upd();previewObj.g.position.z+=.05;onTop(previewObj.g);
  addAim(previewObj,cd);
  scene.add(previewObj.g);
  if(!ui.touchPrev)setStatus(msg?msg:'ここに置けます',!!msg,true);
}
// 大砲は撃つ向きを矢印で見せる
function addAim(obj,cd){
  if(cd.kind==='cannon'){const[cx,cy]=gimCenter(cd,world.grid),d=R120[cd.st.a],e=[cx+d[0]*150,cy+d[1]*150],n=[-d[1],d[0]],h=18;
    const ar=new THREE.Group(),gp=obj.g.position;ar.position.set(-gp.x,-gp.y,0);   // 線は盤面の座標で描くので、ギミックの置き位置のぶんを打ち消す
    ar.add(thickLine([[cx+d[0]*34,cy+d[1]*34],e],0x1d2550,.9));
    ar.add(thickLine([[e[0]-d[0]*h+n[0]*h*.7,e[1]-d[1]*h+n[1]*h*.7],e,[e[0]-d[0]*h-n[0]*h*.7,e[1]-d[1]*h-n[1]*h*.7]],0x1d2550,.9));obj.g.add(ar)}
}
/* オンライン:手番の人が置こうとしている位置を0.5秒ごとに送り、ほかの人の画面に半透明で出す(描画だけで、試合の状態には関わらない) */
let curSentT=0,curSent='',remoteObj=null,remoteKey='';
function sendCursor(now){
  if(!match||!match.net||!myTurn()||simPh()||now<curSentT)return;curSentT=now+500;
  const q=ui.touchPrev?{x:ui.touchPrev.x,y:ui.touchPrev.y}:ui.hover;let c=null;
  if(placing()&&q&&q.y>=GY0-20&&q.y<=GYB+20){const g=cellAt(q);c=curIntent(g.hc,g.hr);c.tk=turnKey()}
  const k=JSON.stringify(c);if(k===curSent)return;curSent=k;window.NET.cursor(c);
}
/* 同時配置で自分が決めた置き場所を、公開まで半透明で見せる(オンラインのみ。1台のときは秘密にする) */
let planObj=null,planKey='';
function showPlan(){
  const a=match&&match.net&&simPh()&&match.plans?match.plans[match.me]:null,key=a?JSON.stringify(a)+world.grid:'';if(key===planKey)return;planKey=key;
  if(planObj){scene.remove(planObj.g);planObj=null}if(!a)return;
  try{const cd=makePiece({nextId:-1,grid:world.grid},a[0],a[1],a[2],a[3],match.me,a[4]);planObj=buildPiece(cd,world.grid,PC[match.me]);planObj.upd();planObj.g.position.z+=.04;addAim(planObj,cd);scene.add(planObj.g)}catch(e){planObj=null}
}
/* 公開の演出:被って置けなかった置き場所を灰色で少しだけ見せる */
function revealFx(bad){
  if(bad.length){notice(bad.map(q=>pname(q.i)).join('・')+':置き場所が被って配置なし');SFX.play('timeup')}else notice('ギミックを一斉に公開!');
  for(const q of bad){try{const o=buildPiece(q.p,world.grid,'#6e7391');o.upd();o.g.position.z+=.06;onTop(o.g);scene.add(o.g);setTimeout(()=>scene.remove(o.g),2600)}catch(e){}}
}
function showRemote(){
  const rc=match&&match.net&&inMatch()&&!myTurn()&&!simPh()&&match.rc,ok=rc&&rc.c&&rc.c.tk===turnKey()&&rc.i===curPlayer()&&!live;
  const key=ok?JSON.stringify(rc.c)+world.grid:'';if(key===remoteKey)return;remoteKey=key;
  if(remoteObj){scene.remove(remoteObj.g);remoteObj=null}if(!ok)return;
  try{const cd=candOf({nextId:-1,grid:world.grid},rc.c,rc.i);remoteObj=buildPiece(cd,world.grid,PC[rc.i]);remoteObj.upd();remoteObj.g.position.z+=.05;addAim(remoteObj,cd);onTop(remoteObj.g);scene.add(remoteObj.g)}catch(e){remoteObj=null}
}
/* スタンプ:自分が置く番でない間(相手の番・落下中・試合後)、盤面をタップした所に絵文字を貼る。オンラインでは全員に見える。描画だけ */
const stamps=[];const onTop=g=>g.traverse(o=>{o.renderOrder=10}); // 予測の表示はスタンプより手前
let stampT=0;
const canStamp=()=>!!match&&!match.lost&&!myTurn();
// 絵文字だけを描き、貼った人の色を後ろにぼかして光らせる(白い丸はなし)
function stampTex(e,col){const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
  g.font='84px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.shadowColor=col;g.shadowBlur=16;g.fillText(e,64,70);g.shadowBlur=0;g.fillText(e,64,70);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t}
function showStamp(st,who){
  if(!st||!STAMPS.includes(st.e)||!(st.x>=-800&&st.x<=W+800&&st.y>=-600&&st.y<=H+600))return; // 盤面の外にも貼れる
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:stampTex(st.e,who>=0?PC[who]:'#ffd23f'),transparent:true,depthTest:false,depthWrite:false}));sp.renderOrder=5; // 盤面やブロックの上、置こうとしているブロックの予測(onTop)の下
  sp.position.set(X(st.x),Y(st.y),7);sp.scale.setScalar(.01);scene.add(sp);stamps.push({sp,t:0});if(stamps.length>24){const o=stamps.shift();scene.remove(o.sp)}
  SFX.play('stamp',{x:st.x});
}
function runStamps(dt){for(let i=stamps.length-1;i>=0;i--){const o=stamps[i];o.t+=dt;const t=o.t;
  const k=t<.18?t/.18*1.25:t<.3?1.25-(t-.18)/.12*.25:1;o.sp.scale.setScalar(Math.max(.01,k*8.5));o.sp.position.z=7+t*.8;
  o.sp.material.opacity=t<3?1:Math.max(0,1-(t-3)/.8);if(t>3.8){scene.remove(o.sp);o.sp.material.map.dispose();o.sp.material.dispose();stamps.splice(i,1)}}}
function placeStamp(q){
  const now=performance.now();if(now<stampT)return;stampT=now+600;
  const st={x:Math.round(q.x),y:Math.round(q.y),e:ui.stamp};const me=match.net?match.me:-1;showStamp(st,me);if(match.net)window.NET.stamp(st);
}
function renderStampUI(){const on=!!match&&!match.lost;$('stampB').hidden=!on;if(!on){$('stampPal').hidden=true;ui.stamp=null}
  $('stampB').textContent=ui.stamp||'😀';$('stampB').classList.toggle('y',!!ui.stamp||!$('stampPal').hidden);$('stampPal').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.textContent===ui.stamp))}
let hoverInfoT=0;
function hoverInfo(){if(placing()||live||!ui.hover||performance.now()<hoverInfoT)return;hoverInfoT=performance.now()+120;const p=pieceAt(ui.hover);if(!p)return;let hp=p.hp;if(isTet(p.kind)){const[c,r]=gridOf(world).at(ui.hover.x,ui.hover.y);const q=p.cells.find(z=>z.c===c&&z.r===r);if(q)hp=q.hp}setStatus(`${nameOf(p.kind)}(${PN[p.owner]}) 耐久 ${hp}/100`,false,true)}

/* layout & menus */
function fitPts(){const e=EXW()/10,a=[];for(const sx of[-1,1])for(const y of[-46,46])for(const z of[0,3.6])a.push(new THREE.Vector3(sx*(31+(y<0?e:0)),y,z));return a}
function fit(){const r=view.getBoundingClientRect(),w=r.width,h=r.height;if(!w||!h)return;renderer.setSize(w,h,false);
  const narrow=w<=700,sh=$('win'),open=!sh.hidden,bot=$('bottom').offsetHeight+4;
  document.documentElement.style.setProperty('--bot',bot+'px');
  const bn=$('banner'),top=bn.hidden?8:bn.offsetHeight+18,right=open&&!narrow?sh.offsetWidth+24:0,ax0=10,ax1=w-right-10,ay0=top,ay1=h-bot,aw=Math.max(160,ax1-ax0),ah=Math.max(120,ay1-ay0),tx=(ax0+ax1)/2,ty=(ay0+ay1)/2;
  if(ui.view==='flat'){camera=orthoCam;const s=Math.min(aw/(62+EXW()/5),ah/92),hw=w/2/s,hh=h/2/s;Object.assign(orthoCam,{left:-hw,right:hw,top:hh,bottom:-hh});orthoCam.position.set(0,0,400);orthoCam.lookAt(0,0,0);orthoCam.setViewOffset(w,h,w/2-tx,h/2-ty,w,h);orthoCam.updateProjectionMatrix();return}
  camera=perspCam;perspCam.aspect=w/h;perspCam.clearViewOffset();
  const el=-22*Math.PI/180;let d=160,bb=null;
  for(let k=0;k<7;k++){perspCam.position.set(0,Math.sin(el)*d,Math.cos(el)*d);perspCam.lookAt(0,2,0);perspCam.updateProjectionMatrix();perspCam.updateMatrixWorld();
    let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(const p of fitPts()){const v=p.clone().project(perspCam);const px=(v.x+1)/2*w,py=(1-v.y)/2*h;x0=Math.min(x0,px);x1=Math.max(x1,px);y0=Math.min(y0,py);y1=Math.max(y1,py)}
    bb=[x0,x1,y0,y1];if(k<6)d*=Math.max((x1-x0)/aw,(y1-y0)/ah)}
  perspCam.setViewOffset(w,h,(bb[0]+bb[1])/2-tx,(bb[2]+bb[3])/2-ty,w,h);perspCam.updateProjectionMatrix()}
function setView(v){ui.view=v;try{localStorage.setItem('tamatori-blocklab-view',v)}catch(e){}on2('#viewSeg button',x=>x===v);fit()}
$('juiceOn').checked=juice;$('juiceOn').onchange=e=>{juice=e.target.checked;try{localStorage.setItem(JUICE_KEY,juice?'1':'0')}catch(err){}};
$('sndOn').checked=SFX.on;$('sndOn').onchange=e=>{SFX.setOn(e.target.checked);if(e.target.checked)SFX.play('place')};
$('viewSeg').onclick=e=>{const v=e.target.dataset.v;if(v)setView(v)};
// ダブルタップ・ピンチでの拡大を防ぐ(iOS Safari は user-scalable=no を無視するため)
for(const ev of['dblclick','gesturestart'])document.addEventListener(ev,e=>e.preventDefault(),{passive:false});
let sheetOpen=null;
function openSheet(s){sheetOpen=s;$('win').hidden=!sheetOpen;if(s)ui.winTab=s;document.querySelectorAll('.winBody>[data-s]').forEach(el=>el.hidden=el.dataset.s!==sheetOpen);document.querySelectorAll('#wtabs button').forEach(b=>b.classList.toggle('on',b.dataset.s===sheetOpen));$('menuB').classList.toggle('y',!!sheetOpen);fit();if(sheetOpen==='bulk')drawBulk()}
$('menuB').onclick=()=>openSheet(sheetOpen?null:ui.winTab);$('winClose').onclick=()=>openSheet(null);
$('wtabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)openSheet(b.dataset.s)});
new ResizeObserver(fit).observe(view);new ResizeObserver(fit).observe($('bottom'));new ResizeObserver(fit).observe($('banner'));

/* main loop */
let last=performance.now(),chipT=0;
const LIVE_MAX=240,LIVE_FX=8;
function frame(t){
  requestAnimationFrame(frame);   // 先に次を予約し、途中で例外が出ても描画が止まらないようにする
  const raw=Math.max(0,(t-last)/1000),dt=Math.min(.05,raw);last=t;
  /* 玉は経過時間で進める(1ティック=1/60秒×速度)。描画の回数(モニターの Hz や処理の重さ)では再生の長さが変わらない。
     重くて遅れた分・ウィンドウが隠れて止まっていた分は、1回の描画で最大 LIVE_MAX ティックずつ追いつく(追いつき中は演出を省く) */
  if(live){let rt=Math.min(120,raw);hs.cool-=raw;
    if(hs.stop>0){const u=Math.min(hs.stop,rt);hs.stop-=u;rt-=u}else if(hs.debt>0){const ex=Math.min(hs.debt,rt*HS.repay);hs.debt-=ex;rt+=ex}   /* 止めた分は1.5倍速で取り返す */
    live.acc=(live.acc||0)+rt*60*(ui.speed||1);const n=Math.min(LIVE_MAX,Math.floor(live.acc)),fx=n<=LIVE_FX;
    for(let i=0;i<n&&liveBusy();i++){live.acc--;liveTick();consumeEvents(fx);if(world.done.length)settleDone()}
    if(!liveBusy())endAll();else if(t>chipT){chipT=t+150;syncScores()}}
  else{hs.stop=hs.debt=0}
  if(ui.mode==='timing'){ui.swAcc+=dt*60;let moved=false;while(ui.swAcc>=ui.sweepT){ui.swAcc-=ui.sweepT;ui.swStep+=ui.swDir;if(ui.swStep>32){ui.swStep=31;ui.swDir=-1}else if(ui.swStep<0){ui.swStep=1;ui.swDir=1}moved=true}if(moved&&sheetOpen==='bulk')drawBulk()}
  if(boardFlare!==RS.flare+'|'+RS.sideG){rebuildBoard();fit()}
  if(match){pumpActs();turnTimer();cpuStep(t)}
  syncPieces();syncBalls();
  for(const p of world.pieces)if(p._f>0)p._f=Math.max(0,p._f-dt*5);
  const[st,dr]=curAim();launcher.position.set(X(30+15*st),Y(RAILY),0);const ar=launcher.userData.ar;ar.position.x=dr>0?1.9:-1.9;ar.rotation.z=dr>0?-Math.PI/2:Math.PI/2;
  updatePreview();sendCursor(t);showRemote();showPlan();runStamps(dt);hoverInfo();showGuide();runFx(dt);syncGoals(dt);
  let sx=0,sy=0;if(shake.a>.01){shake.t+=dt;const r=.85+Math.random()*.3;sy=Math.sin(shake.t*78)*shake.a*r;sx=shake.big?Math.sin(shake.t*61+1.3)*shake.a*.8*r:0;shake.a*=Math.exp(-dt*(shake.big?8:12));if(shake.a<=.01)shake.big=false}
  camera.position.x+=sx;camera.position.y+=sy;renderer.render(scene,camera);camera.position.x-=sx;camera.position.y-=sy;
}
function start(d){
  if(d&&d.code){try{const r=decode(d.code);world=r.w;if(r.rs)Object.assign(RS,r.rs)}catch(e){world=sampleBoard(4,'sq')}}else world=newWorld(2,'hex');
  if(!tetKinds().includes(ui.tool))ui.tool=tetKinds()[2];buildDividers();drawFace();setView(ui.view);if(!(d&&d.code))showHome('top');refreshUI();drawBulk();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{drawFace();drawBulk()});
  requestAnimationFrame(frame);
}
window.__lab={cpuThinkNow,CPU_LV,get goals(){return gslots.map(z=>[z.o,z.shown,z.pile.length,z.spots.length])},setJuice(v){juice=!!v},get world(){return world},set world(v){world=v},get match(){return match},get stamps(){return stamps.length},get ballObjs(){return ballObjs.size},proj(x,y,z){const v=new THREE.Vector3(X(x),Y(y),z||0).project(camera),r=renderer.domElement.getBoundingClientRect();return[r.left+(v.x+1)/2*r.width,r.top+(1-v.y)/2*r.height]},setView,dropN,hashOf,runShot,tick,addBall,cloneWorld,validate,sampleBoard,randomInto,newWorld,makePiece,ui,RS,shoot,GRIDS,gridChanged,changed,tryPlace,startMatch,matchPass,matchDrop,pickTool,FLOW,applyAct,offer:()=>offer(),curPlayer:()=>curPlayer(),showHome:x=>showHome(x)};
start({});
}
