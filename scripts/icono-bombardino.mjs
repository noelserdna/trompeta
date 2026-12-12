// Recorta el bombardino del gato dormido para usarlo como icono (no hay emoji de bombardino).
// Uso: node scripts/icono-bombardino.mjs   (desde la raíz del repo)
import sharp from 'sharp';
const R='';
const {data:d,info:{width:W,height:H}}=await sharp(R+'arte-original/bombardino/duerme.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
const m=new Uint8Array(W*H);for(let i=0;i<W*H;i++){const [r,g,b,a]=d.subarray(i*4,i*4+4);const mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(a<20||mx<45||(mx-mn)/mx<.3||r<g||g<=b)continue;const h=60*(g-b)/(mx-mn);if(h>18&&h<60)m[i]=1;}
const seen=new Uint8Array(W*H);let best=[];for(let s=0;s<W*H;s++){if(!m[s]||seen[s])continue;const q=[s];seen[s]=1;for(let at=0;at<q.length;at++){const p=q[at];for(const k of[p-1,p+1,p-W,p+W])if(m[k]&&!seen[k]){seen[k]=1;q.push(k);}}if(q.length>best.length)best=q;}
let x0=W,x1=0,y0=H,y1=0;for(const p of best){x0=Math.min(x0,p%W);x1=Math.max(x1,p%W);y0=Math.min(y0,p/W|0);y1=Math.max(y1,p/W|0);}
let z=new Uint8Array(W*H),e=best;for(const p of best)z[p]=1;for(let t=0;t<9;t++){const n=[];for(const p of e)for(const k of[p-1,p+1,p-W,p+W])if(!z[k]){z[k]=1;n.push(k);}e=n;}
const o=Buffer.from(d);for(let i=0;i<W*H;i++)if(!z[i])o[i*4+3]=0;
const P=14;const a=await sharp(o,{raw:{width:W,height:H,channels:4}}).extract({left:x0-P,top:y0-P,width:x1-x0+2*P,height:y1-y0+2*P}).png().toBuffer();
await sharp(a).resize(160,160,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).webp({quality:90}).toFile(R+'web/public/gato/bombardino/icono.webp');
