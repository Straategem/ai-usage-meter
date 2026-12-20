// Draws the app icon (clay ring on a charcoal tile) as a 256px PNG with no dependencies.
import fs from 'fs'; import zlib from 'zlib';
const N=256,px=Buffer.alloc(N*N*4);
const hex=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
const BG=hex('#1f1e1d'),TR=hex('#3a3936'),AC=hex('#d97757');
const clamp=v=>Math.max(0,Math.min(1,v));
const rr=(x,y)=>{const r=56,c=N/2,h=N/2-r;const dx=Math.max(Math.abs(x-c)-h,0),dy=Math.max(Math.abs(y-c)-h,0);return Math.hypot(dx,dy)-r};
const R=78,W=26,FRAC=0.68,c=N/2;
for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const X=x+.5,Y=y+.5,i=(y*N+x)*4;
  const aBg=clamp(.5-rr(X,Y)); if(!aBg)continue;
  let col=BG.slice();
  const d=Math.hypot(X-c,Y-c),ring=clamp(W/2+.5-Math.abs(d-R));
  let ang=Math.atan2(Y-c,X-c)+Math.PI/2; if(ang<0)ang+=2*Math.PI;
  const end=FRAC*2*Math.PI,endA=-Math.PI/2+end;
  const capS=clamp(W/2+.5-Math.hypot(X-c,Y-(c-R)));
  const capE=clamp(W/2+.5-Math.hypot(X-(c+R*Math.cos(endA)),Y-(c+R*Math.sin(endA))));
  const onArc=Math.max(ang<=end?ring:0,capS,capE);
  const base=TR.map((v,k)=>BG[k]+(v-BG[k])*ring);
  col=base.map((v,k)=>v+(AC[k]-v)*onArc);
  px[i]=col[0];px[i+1]=col[1];px[i+2]=col[2];px[i+3]=Math.round(aBg*255);
}
const raw=Buffer.alloc((N*4+1)*N);for(let y=0;y<N;y++){raw[y*(N*4+1)]=0;px.copy(raw,y*(N*4+1)+1,y*N*4,(y+1)*N*4)}
const T=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;T[n]=c>>>0}
const crc=b=>{let c=0xffffffff;for(const v of b)c=T[(c^v)&255]^(c>>>8);return (c^0xffffffff)>>>0};
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]);const cr=Buffer.alloc(4);cr.writeUInt32BE(crc(td));return Buffer.concat([l,td,cr])};
const ih=Buffer.alloc(13);ih.writeUInt32BE(N,0);ih.writeUInt32BE(N,4);ih[8]=8;ih[9]=6;
fs.writeFileSync('build/icon.png',Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
console.log('icon written');
