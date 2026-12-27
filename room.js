// The 3D walk-in closet. Every garment is a real mesh, puffed up from its picture.
// When nothing moves, frames with slightly different light positions are added up, which gives soft, photo-like shadows.
import * as T from 'three';

const WIDE=innerWidth>=900&&innerWidth>innerHeight*1.15;   // a big screen gets a wider room with a bigger window
const HW=WIDE?2.05:1.55,ZB=-2.5,HC=2.75,D=.6,AX=HW-D;     // half width, back wall, ceiling, cabinet depth, aisle edge
const WL=-AX+.05,WR=WIDE?-.02:-.13,WY=.12,WT=2.5,MX=(WL+WR)/2; // the window, left of today's outfit
const OX=WIDE?.28:0;                                      // how far today's outfit moves to the right
const BAY=[[.15,1.45],[-1.15,.15],[-2.45,-1.15]];
const RAIL=2.08,LOW=1.1,RZ=-2.1;                          // rail heights, where today's outfit hangs
// kind: [size in metres (height, or width when negative), thickness]
const DIM={coat:[1.2,.1],jacket:[.74,.1],puffer:[.8,.15],shirt:[.79,.06],polo:[.73,.065],tee:[.71,.05],sweater:[.7,.085],blazer:[.77,.08],cardigan:[.71,.075],hoodie:[.73,.09],overshirt:[.75,.07],vest:[.63,.06],lab:[1.03,.06],pants:[1.05,.075],jeans:[1.05,.08],shorts:[.52,.07],dress:[-.3,.13],sneaker:[-.31,.13],boots:[-.3,.13],belt:[-.17,.05],tie:[.66,.02],glasses:[-.15,.014],sunglasses:[-.16,.03],hat:[-.24,.1],gloves:[-.25,.035],scarf:[.9,.04],thermal:[.71,.045],umbrella:[.34,.055],bag:[-.36,.14]};
const FLAT=new Set(['dress','sneaker','boots','belt','glasses','sunglasses','hat','gloves','umbrella','bag']);
export const ZONES=[['coats','Coats'],['layers','Layers'],['shirts','Shirts'],['tees','Tees'],['knits','Knits'],['pants','Pants'],['shoes','Shoes'],['extras','Extras'],['base','Thermals']];
const zoneOf=i=>({coat:'coats',jacket:'coats',puffer:'coats',shirt:'shirts',polo:'shirts',tee:'tees',sweater:'knits',pants:'pants',jeans:'pants',shorts:'pants',dress:'shoes',sneaker:'shoes',boots:'shoes',blazer:'layers',cardigan:'layers',hoodie:'layers',overshirt:'layers',vest:'layers',lab:'layers',thermal:'base',base:'base'})[i.kind]||'extras';
const RAILS={coats:[-1,0,RAIL],layers:[-1,1,RAIL],base:[-1,2,RAIL],shirts:[1,0,RAIL],pants:[1,0,LOW],tees:[1,1,RAIL],knits:[1,1,LOW]};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),mix=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t);

// ---------- shadows: one lookup per light while frames are being added up, five while moving (three.js always does seventeen)
{const C=T.ShaderChunk,k='shadowmap_pars_fragment',s=C[k],a=s.indexOf('float getShadow('),b=a<0?-1:s.indexOf('{',a);let e=b,d=0;if(b>0){do{if(s[e]==='{')d++;if(s[e]==='}')d--;e++}while(d>0&&e<s.length);
  const head=s.slice(a,b),it=head.includes('shadowIntensity');C[k]=s.slice(0,a)+head+`{
    shadowCoord.xyz/=shadowCoord.w;shadowCoord.z+=shadowBias;if(shadowCoord.x<0.||shadowCoord.x>1.||shadowCoord.y<0.||shadowCoord.y>1.||shadowCoord.z>1.)return 1.;
    float sh;if(shadowRadius<.5)sh=texture2DCompare(shadowMap,shadowCoord.xy,shadowCoord.z);
    else{float a=6.2832*fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));vec2 r=shadowRadius/shadowMapSize;sh=0.;for(int i=0;i<5;i++){float f=sqrt((float(i)+.5)/5.),q=a+float(i)*2.4;sh+=texture2DCompare(shadowMap,shadowCoord.xy+vec2(cos(q),sin(q))*r*f,shadowCoord.z);}sh*=.2;}
    return ${it?'mix(1.,sh,shadowIntensity)':'sh'};}`+s.slice(e)}}

// ---------- cut the garment out of its white picture
export function cutout(img,max=512,kind=''){
  const k=Math.min(1,max/Math.max(img.width,img.height)),W=Math.max(8,Math.round(img.width*k)),H=Math.max(8,Math.round(img.height*k)),N=W*H;
  const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return[c,c.getContext('2d',{willReadFrequently:true})]};
  const[c,g]=mk(W,H);g.fillStyle='#fff';g.fillRect(0,0,W,H);g.drawImage(img,0,0,W,H);const im=g.getImageData(0,0,W,H),p=im.data,m=new Uint8Array(N),hist=new Uint32Array(256);let cnt=0;
  for(let i=0;i<N;i++){const j=i*4,v=Math.min(p[j],p[j+1],p[j+2]);m[i]=v;if(v<249){hist[v]++;cnt++}}
  let s=0,med=0;while(med<255&&(s+=hist[med])<cnt/2)med++;if(/^glasses/.test(kind))med=60;
  const light=med>196,shoe=/dress|sneaker|boots/.test(kind),TH=light?251:250,sn=shoe&&kind!=='dress',wall=new Uint8Array(N);for(let i=0;i<N;i++)wall[i]=m[i]<(light&&sn?i>N*.42?238:250:TH)?1:0; // sn: sneakers can have white soles, so their edge is told from the soft shadow by its step
  const grow=(a,r)=>{let b=a;for(let q=0;q<r;q++){const o=b.slice();for(let i=0;i<N;i++)if(b[i]){const x=i%W;if(x)o[i-1]=1;if(x<W-1)o[i+1]=1;if(i>=W)o[i-W]=1;if(i<N-W)o[i+W]=1}b=o}return b};
  const chroma=i=>{const j=i*4;return Math.max(p[j],p[j+1],p[j+2])-m[i]},low=Math.max(112,med+45);
  const R=light?sn?1:3:0,w2=grow(wall,R),out=new Uint8Array(N),st=new Int32Array(N);let n=0;
  const push=i=>{if(!out[i]&&!w2[i]){out[i]=1;st[n++]=i}};
  for(let x=0;x<W;x++){push(x);push(N-1-x)}for(let y=0;y<H;y++){push(y*W);push(y*W+W-1)}
  while(n){const i=st[--n],x=i%W;for(const b of[x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(b>=0&&b<N&&!out[b]){if(!w2[b])push(b);else if(!light&&m[b]>low&&Math.abs(m[b]-m[i])<=(sn?4:7)&&chroma(b)<16){out[b]=1;st[n++]=b}}}
  let o2=grow(out,R+1);
  const HO=/glasses/.test(kind)?214:kind==='belt'?232:kind==='tie'?205:253,HA=/^glasses/.test(kind)?.0012:kind==='belt'?.0009:.0007;if(!light&&(!shoe||sn)&&kind!=='sunglasses'){ // see-through holes: lenses, the middle of a rolled belt
    const seen=new Uint8Array(N);for(let a=0;a<N;a++){if(seen[a]||o2[a]||m[a]<HO)continue;const l=[a];seen[a]=1;for(let q=0;q<l.length;q++){const i=l[q],x=i%W;for(const b of[x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(b>=0&&b<N&&!seen[b]&&!o2[b]&&m[b]>=HO-2){seen[b]=1;l.push(b)}}if(l.length>N*HA)for(const i of l)o2[i]=1}
  }
  if(!light)for(let q=0;q<(sn?1:shoe?2:5);q++){const o=o2.slice(),lim=Math.min(238,med+75);for(let i=0;i<N;i++)if(!o2[i]&&m[i]>lim&&chroma(i)<26){const x=i%W;if(x&&o2[i-1]||x<W-1&&o2[i+1]||i>=W&&o2[i-W]||i<N-W&&o2[i+W])o[i]=1}o2=o}
  const lab=new Int32Array(N),sz=[0];for(let a=0;a<N;a++){if(o2[a]||lab[a])continue;const id=sz.length,l=[a];lab[a]=id;for(let q=0;q<l.length;q++){const i=l[q],x=i%W;for(const b of[x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(b>=0&&b<N&&!o2[b]&&!lab[b]){lab[b]=id;l.push(b)}}sz.push(l.length)}
  const big=Math.max(...sz),A=new Uint8Array(N);for(let i=0;i<N;i++)A[i]=lab[i]&&sz[lab[i]]>big*(kind==='belt'||shoe?.15:.03)?255:0;
  if(light&&!shoe&&!/belt|tie|glasses|gloves|umbrella/.test(kind)){ // white cloth on a white photo: a smooth outline, without crumbs of the soft shadow
    let a=Float32Array.from(A,v=>v?1:0);const r=Math.max(2,Math.round(Math.max(W,H)/110));for(let q=0;q<2;q++)for(const[s,L,M]of[[1,W,H],[W,H,W]]){const o=new Float32Array(N);for(let y=0;y<M;y++){const b=s===1?y*W:y;let t=0;for(let x=-r;x<L;x++){if(x+r<L)t+=a[b+(x+r)*s];if(x-r-1>=0)t-=a[b+(x-r-1)*s];if(x>=0)o[b+x*s]=t/(2*r+1)}}a=o}
    for(let i=0;i<N;i++)A[i]=A[i]&&a[i]>.78?255:0;const L2=new Int32Array(N),z2=[0];for(let c=0;c<N;c++){if(!A[c]||L2[c])continue;const id=z2.length,l=[c];L2[c]=id;for(let q=0;q<l.length;q++){const i=l[q],x=i%W;for(const n of[x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(n>=0&&n<N&&A[n]&&!L2[n]){L2[n]=id;l.push(n)}}z2.push(l.length)}const mx=Math.max(...z2);for(let i=0;i<N;i++)if(A[i]&&z2[L2[i]]<mx*.04)A[i]=0;
  }
  // spread the fabric color past the edge, so no white rim shows
  const im2=new ImageData(W,H),q=im2.data;let r0=0,g0=0,b0=0,c0=0;for(let i=0;i<N;i++){const j=i*4;if(A[i]){q[j]=p[j];q[j+1]=p[j+1];q[j+2]=p[j+2];q[j+3]=255;r0+=p[j];g0+=p[j+1];b0+=p[j+2];c0++}}
  const[c1,g1]=mk(W,H);g1.putImageData(im2,0,0);const[c3,g3]=mk(W,H);g3.drawImage(c1,0,0);g3.globalCompositeOperation='destination-over';g3.imageSmoothingQuality='high';
  for(const z of[128,64,32,16,8,4]){const[a,b]=mk(z,z);b.imageSmoothingQuality='high';b.drawImage(c1,0,0,z,z);g3.drawImage(a,0,0,W,H)}
  const avg=[r0,g0,b0].map(v=>Math.round(v/(c0||1)));g3.fillStyle=`rgb(${avg})`;g3.fillRect(0,0,W,H);
  const f=g3.getImageData(0,0,W,H).data;if(/glasses/.test(kind)){for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;let v=A[i]*4,t=4;for(const b of[x?i-1:-1,x<W-1?i+1:-1,i-W,i+W])if(b>=0&&b<N){v+=A[b];t++}f[i*4+3]=v/t}}
  else{let a=Float32Array.from(A);for(let q=0;q<(light?3:2);q++)for(const s of[1,W]){const o=new Float32Array(N);for(let i=0;i<N;i++){const l=i-s,r=i+s,l2=l-s,r2=r+s;o[i]=(a[i]*6+((l>=0?a[l]:0)+(r<N?a[r]:0))*4+(l2>=0?a[l2]:0)+(r2<N?a[r2]:0))/16}a=o}for(let i=0;i<N;i++)f[i*4+3]=a[i]}
  let x0=W,x1=0,y0=H,y1=0;for(let i=0;i<N;i++)if(A[i]){const x=i%W,y=i/W|0;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}if(x1<=x0||y1<=y0){x0=y0=0;x1=W-1;y1=H-1}
  x0=Math.max(0,x0-1);y0=Math.max(0,y0-1);x1=Math.min(W-1,x1+1);y1=Math.min(H-1,y1+1);const w=x1-x0+1,h=y1-y0+1,D=new Uint8Array(w*h*4),B=new Uint8Array(w*h);for(let y=0;y<h;y++){const a=(y+y0)*W+x0;D.set(f.subarray(a*4,(a+w)*4),y*w*4);B.set(A.subarray(a,a+w),y*w)}
  return{W:w,H:h,data:D,A:B,avg,light,med};
}

const FOLD={coat:.012,jacket:.006,shirt:.0075,polo:.006,tee:.0065,sweater:.004,blazer:.006,cardigan:.006,hoodie:.004,overshirt:.007,lab:.012,pants:.006,jeans:.005,thermal:.005,scarf:.01}; // how deep the cloth folds hang
function puff(cut,item,N0=44){
  const{W,H,A}=cut,as=W/H;let[sz,th]=DIM[item.kind]||DIM.tee;if(item.len)sz=item.len;else if(item.kind==='tie'&&as>1)sz=-.13;else if(item.kind==='thermal'&&as<.62)sz=1;else if(item.kind==='puffer'&&/long|parka/i.test(item.name))sz=.98;
  const w=sz<0?-sz:sz*as,h=sz<0?-sz/as:sz,flat=FLAT.has(item.kind),dh=as>1?Math.round(110/as):110,dw=Math.round(dh*as),cell=h/dh,d=new Float32Array(dw*dh);
  const at=(x,y)=>A[clamp(Math.floor(y*H),0,H-1)*W+clamp(Math.floor(x*W),0,W-1)];
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++)d[y*dw+x]=at((x+.5)/dw,(y+.5)/dh)?1e3:0;
  const D2=Math.SQRT2,hem=flat?1:3,gt=(x,y)=>x<0||y<0||x>=dw||y>=dh?0:d[y*dw+x];
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){const i=y*dw+x;if(d[i])d[i]=Math.min(d[i],gt(x-1,y)+1,gt(x,y-1)+1,gt(x-1,y-1)+D2,gt(x+1,y-1)+D2)}
  for(let y=dh-1;y>=0;y--)for(let x=dw-1;x>=0;x--){const i=y*dw+x;if(d[i])d[i]=Math.min(d[i],gt(x+1,y)+1,gt(x,y+1)+hem,gt(x+1,y+1)+hem+.4,gt(x-1,y+1)+hem+.4)}
  for(let k=0;k<3;k++){const o=d.slice();for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){const i=y*dw+x;if(!o[i])continue;let s=o[i]*2,n=2;for(const j of[x?i-1:-1,x<dw-1?i+1:-1,i-dw,i+dw])if(j>=0&&j<dw*dh&&o[j]){s+=o[j];n++}d[i]=s/n}}
  const cs=Math.max(w,h)/60,gs=Math.max(w,h)/N0,Fa=FOLD[item.kind]||0,sd=[...item.id].reduce((a,c)=>(a*31+c.charCodeAt(0))%997,7)*.37;
  const fold=(u,v)=>{if(!Fa)return 0;const x=(u-.5)*w,t=clamp((v-.1)/.75,0,1);return Fa*t*t*(3-2*t)*(Math.sin(x*47+sd+Math.sin(v*2.6+sd)*.7)*.62+Math.sin(x*83+sd*2.3-v*1.7)*.38)};const R=flat?Math.min(th*.7,.05):Math.max(.035,th*.75);
  const zz=(u,v)=>{const x=clamp(u*dw-.5,0,dw-1),y=clamp(v*dh-.5,0,dh-1),a=x|0,b=y|0,fx=x-a,fy=y-b,k=mix(mix(gt(a,b),gt(Math.min(a+1,dw-1),b),fx),mix(gt(a,Math.min(b+1,dh-1)),gt(Math.min(a+1,dw-1),Math.min(b+1,dh-1)),fx),fy)*cell-cs*1.7,q=1-clamp(k/R,0,1);return .0014+th/2*Math.pow(1-q*q,.75)};
  const nx=Math.max(6,Math.round(w/gs)),ny=Math.max(6,Math.round(h/gs)),P=[],Nn=[],U=[],B=[],I=[];
  const on=(i,j)=>{for(let a=0;a<4;a++)for(let b=0;b<4;b++)if(at((i+(a+.5)/4)/nx,(j+(b+.5)/4)/ny))return 1;return 0};
  for(const s of[1,-1]){const id=new Int32Array((nx+1)*(ny+1)).fill(-1),node=(i,j)=>{const k=j*(nx+1)+i;if(id[k]<0){const u=i/nx,v=j/ny,e=1/60,z=zz(u,v),dx=.62*(zz(u+e,v)-zz(u-e,v))/(2*e*w),dy=.62*(zz(u,v+e)-zz(u,v-e))/(2*e*h),fx=1.25*(fold(u+e,v)-fold(u-e,v))/(2*e*w),fy=(fold(u,v+e)-fold(u,v-e))/(2*e*h),gx=-dx-s*fx,gy=dy+s*fy,l=Math.hypot(gx,gy,1);id[k]=P.length/3;P.push((u-.5)*w,flat?(1-v)*h:-v*h,s*z+fold(u,v));Nn.push(gx/l,gy/l,s/l);U.push(u,v);B.push(s<0?1:0)}return id[k]};
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(on(i,j)){const a=node(i,j),b=node(i+1,j),c=node(i,j+1),e=node(i+1,j+1);s>0?I.push(a,c,b,b,c,e):I.push(a,b,c,b,e,c)}}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(Nn,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setAttribute('bk',new T.Float32BufferAttribute(B,1));g.setIndex(I);
  // how wide the waistband is, for the belt
  let l=1,r=0;for(let x=0;x<W;x++)if(at((x+.5)/W,.035)){l=Math.min(l,x/W);r=Math.max(r,(x+1)/W)}
  return{g,w,h,th,cut:{W,H,A},waist:[(l-.5)*w,(r-.5)*w]};
}

const VS=`varying vec2 vU;void main(){vU=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const FS=`
varying vec2 vU;uniform sampler2D tRoom,tBloom,tCity,tNight;uniform mat4 pInv,cam;uniform vec3 sunDir,moonDir,eye;uniform vec2 px;uniform float time,cloud,rain,snow,fog,wind,expo,ratio,hasCity,aa,cold;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec3 sky(vec3 d){
  float e=sunDir.y,day=smoothstep(-.13,.16,e),dusk=exp(-pow((e-.03)/.13,2.)),y=clamp(d.y/.42,0.,1.),s=max(dot(d,sunDir),0.);
  float side=.35+.65*pow(max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(sunDir.x,0.,sunDir.z+1e-4))),0.),2.);
  vec3 zen=mix(vec3(.010,.017,.045),vec3(.115,.30,.78),day),hor=mix(vec3(.030,.036,.075),vec3(.60,.78,1.02),day);
  vec3 c=mix(hor,zen,pow(y,.62));
  c+=dusk*side*(vec3(1.15,.42,.10)*exp(-y*3.2)+vec3(.42,.12,.22)*exp(-y*1.2)*.5)*(1.-cloud*.65);
  c+=vec3(1.,.86,.62)*(pow(s,1400.)*14.+pow(s,60.)*.45+pow(s,8.)*.16)*smoothstep(-.06,.05,e)*(1.-cloud*.93);
  float nt=1.-smoothstep(-.18,-.02,e);
  if(nt>.01){vec2 g=vec2(atan(d.x,-d.z),d.y)*95.;float r=h2(floor(g));vec2 q=fract(g)-.5-(vec2(h2(floor(g)+7.),h2(floor(g)+3.))-.5)*.7;c+=nt*(1.-cloud)*step(.90,r)*smoothstep(.11,.0,length(q))*(.5+.5*sin(time*1.7+r*90.))*vec3(.8,.88,1.)*1.2;
    float mo=dot(d,moonDir);c+=nt*(1.-cloud*.8)*(smoothstep(.99965,.9998,mo)*vec3(1.5,1.45,1.3)+pow(max(mo,0.),500.)*.12);}
  vec2 p=d.xz/(d.y+.11)*.62+vec2(time*.004*(1.+wind*.08),0.);float n=fbm(p),n2=fbm(p+sunDir.xz*.3+vec2(.05,.1)),cv=mix(.74,.24,pow(cloud,.7)),a=smoothstep(cv,cv+.26,n)*smoothstep(-.01,.07,d.y);
  float li=clamp(.55+(n-n2)*2.4,0.,1.);
  vec3 hi=mix(vec3(.050,.055,.075),vec3(1.25,1.22,1.18),day)+dusk*side*vec3(.85,.30,.12),lo=mix(vec3(.020,.024,.036),vec3(.50,.57,.68),day)+dusk*vec3(.16,.05,.10);
  hi=mix(hi,vec3(dot(hi,vec3(.33)))*vec3(.70,.74,.80),smoothstep(.75,1.,cloud));
  c=mix(c,mix(lo,hi,li),a*(.92-.1*y));
  float wet=max(rain,snow);c=mix(c,mix(lo,hi,.45+.35*n),wet*.75);
  c=mix(c,mix(vec3(.030,.033,.042),vec3(.63,.655,.69),day)*(.74+.52*n)+dusk*side*vec3(.16,.08,.05),smoothstep(.72,.96,cloud)*.94);
  vec3 fg=mix(vec3(.04,.045,.06),vec3(.80,.84,.88),day);return mix(c,fg,fog*.85);
}
float flakes(vec2 u,float t){float s=0.;for(int i=0;i<6;i++){float f=float(i),k=9.+f*7.;vec2 q=u*k;q.y+=t*(1.5+.35*f)*(.75+k*.018);q.x+=sin(t*.35+f*2.1+q.y*.25)*.55+t*wind*.018*(f+1.);vec2 c=floor(q),w=fract(q)-.5;vec2 o=vec2(h2(c+f*3.),h2(c+f*9.+4.))-.5;float r=(.05+.09*h2(c+f))*(1.-f*.07);s+=smoothstep(r,r*.25,length(w-o*.7))*step(1.-snow*.75,h2(c+f*5.+.3))*(1.-f*.1);}return min(s,1.);}
float drops(vec2 u,float t){float s=0.;for(int i=0;i<4;i++){float f=float(i),k=26.+f*20.;vec2 q=u*vec2(k,k*.11);q.x+=q.y*(.18+wind*.012);q.y+=t*(5.5+f*1.3);vec2 c=floor(q),w=fract(q);float o=h2(c+f*7.);s+=smoothstep(.07,.0,abs(w.x-.2-.6*o))*smoothstep(0.,.3,w.y)*smoothstep(1.,.55,w.y)*step(1.-rain*.7,h2(c+f*2.+.7))*.55;}return min(s,1.);}
vec3 outside(vec3 d){
  float day=smoothstep(-.13,.16,sunDir.y),dusk=exp(-pow((sunDir.y-.03)/.13,2.));vec2 q=d.xy/max(-d.z,.05);vec3 c=sky(normalize(vec3(d.x,max(d.y,.002),d.z)));
  if(hasCity>.5){vec2 uv=vec2(.80+q.x/.86,.5+q.y/.86);uv.x=1.-abs(1.-mod(abs(uv.x),2.));uv.y=clamp(uv.y,.004,.996);
    vec3 b=texture2D(tCity,uv).rgb,n=texture2D(tNight,uv).rgb;float m=1.-smoothstep(.80,.97,min(b.r,min(b.g,b.b)))*smoothstep(.488,.502,uv.y);
    vec3 lit=mix(vec3(.62,.67,.75),vec3(1.22,1.10,.94),(1.-cloud)*smoothstep(.0,.25,sunDir.y))*day+dusk*vec3(.34,.17,.10)*(1.-cloud*.5)+vec3(.012,.015,.026);
    vec3 far=sky(normalize(vec3(d.x,.012,d.z)));float hz=exp(-abs(uv.y-.5)*26.)*(1.-smoothstep(.40,.5,uv.y));
    vec3 g=b*lit*1.05;g=mix(g,far,clamp(hz*.55+fog*.8*smoothstep(.0,.35,uv.y)+max(rain,snow)*.35*smoothstep(.1,.5,uv.y),0.,.95));
    c=mix(c,g,m);c+=n*n*(1.-smoothstep(-.10,.09,sunDir.y))*1.7*(1.-fog*.6)*mix(1.,smoothstep(.02,.1,max(n.r,max(n.g,n.b))),step(.5,uv.y));}
  if(snow>.01)c=mix(c,mix(vec3(.10,.11,.14),vec3(1.12),day),flakes(q*1.6,time)*.88);
  if(rain>.01)c=mix(c,mix(vec3(.12,.13,.17),vec3(.86,.91,.98),day),drops(q*1.4,time)*.55);
  return c;
}
// water on the glass: beads that sit still, and drops that run down. xy = how much the view behind bends, z = highlight
vec3 beads(vec2 g){vec3 o=vec3(0.);
  for(int i=0;i<2;i++){float k=i==0?34.:62.;vec2 q=g*k,c=floor(q),w=fract(q)-.5;float r=h2(c+float(i)*17.);vec2 e=w-(vec2(h2(c+3.1),h2(c+7.7))-.5)*.6;float s=.10+.22*r,l=length(e*vec2(1.,.8));if(r<rain*.62&&l<s)o+=vec3(e/s,smoothstep(.55,.0,length(e/s-vec2(-.35,.4))));}
  vec2 q=g*vec2(15.,2.2);float c=floor(q.x),r=h2(vec2(c,4.));q.y+=time*(.10+.22*r)+r*9.;float y=fract(q.y),x=q.x-c-.5-(h2(vec2(c,floor(q.y)))-.5)*.5-sin(q.y*7.+r*6.)*.07;float id=h2(vec2(c,floor(q.y)+2.));
  if(id<rain*.55){vec2 e=vec2(x*.10,(y-.2)*.45);float l=length(e/vec2(1.,1.3));if(l<.017)o+=vec3(e/.017,smoothstep(.6,0.,length(e/.017-vec2(-.3,.4))));else if(y>.2)o.xy+=vec2(x*3.,0.)*smoothstep(.13,.0,abs(x))*(1.-y)*.8;}
  return o;}
float lm(vec4 c){return dot(min(c.rgb*expo,vec3(1.5)),vec3(.3,.59,.11))+c.a;}
vec4 room(vec2 u){vec4 c=texture2D(tRoom,u);if(aa<.5)return c;
  float a=lm(texture2D(tRoom,u+px*vec2(-1.,1.))),b=lm(texture2D(tRoom,u+px)),d=lm(texture2D(tRoom,u-px)),e=lm(texture2D(tRoom,u+px*vec2(1.,-1.))),m=lm(c),lo=min(m,min(min(a,b),min(d,e))),hi=max(m,max(max(a,b),max(d,e)));if(hi-lo<.05)return c;
  vec2 v=vec2(-((a+b)-(d+e)),(a+d)-(b+e));v=clamp(v/(min(abs(v.x),abs(v.y))+max((a+b+d+e)*.03,.008)),-6.,6.)*px;
  vec4 A=.5*(texture2D(tRoom,u-v/6.)+texture2D(tRoom,u+v/6.)),B=A*.5+.25*(texture2D(tRoom,u-v*.5)+texture2D(tRoom,u+v*.5));float l=lm(B);return l<lo||l>hi?A:B;}
void main(){
  vec4 r=room(vU);vec3 c=r.rgb;
  if(r.a<.996){vec4 v=pInv*vec4(vU*2.-1.,1.,1.);vec3 d=normalize((cam*vec4(v.xyz/v.w,0.)).xyz);if(d.z<-.02){
    float day=smoothstep(-.13,.16,sunDir.y);vec2 g=(eye+d*((-2.6-eye.z)/d.z)).xy;vec3 w=vec3(0.),b=d;if(rain>.01){w=beads(g);b=normalize(d+vec3(-w.xy*.22,0.));}
    vec3 o=outside(b)*1.05;if(rain>.01)o=o*(1.-.18*min(1.,length(w.xy)))+w.z*mix(.05,.55,day);
    if(cold>.01){vec2 z=vec2(min(g.x+.9,-.13-g.x),min(g.y-.12,2.5-g.y));float k=clamp(cold*3.,0.,1.),f=k*(1.-smoothstep(0.,.05+.15*cold,min(z.x,z.y)+(fbm(g*9.)-.5)*.16*k))*(.55+.45*ns(g*85.));o=mix(o,mix(vec3(.10,.12,.17),vec3(.86,.92,1.),day),f*.72);}
    c+=o*(1.-r.a);}}
  c+=texture2D(tBloom,vU).rgb*.55;vec2 q=(vU-.5)*vec2(min(ratio,1.),1.);c*=1.-dot(q,q)*.42;
  gl_FragColor=vec4(c*expo,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(h2(gl_FragCoord.xy+fract(time)*9.)-.5)/200.;
}`;

export function createRoom(canvas,opt={}){
  const R=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'});R.setClearColor(0,0);R.autoClear=true;R.toneMapping=T.ACESFilmicToneMapping;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.info.autoReset=false;R.debug.checkShaderErrors=false;
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(50,1,.05,30),still=!!opt.still,phone=Math.min(innerWidth,innerHeight)<600;
  const tl=new T.TextureLoader(),base=opt.base||'./tex/',tex=(n,s=1)=>{const t=tl.load(base+n+'.jpg',()=>stir());t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.MirroredRepeatWrapping;t.anisotropy=8;t.repeat.set(1/s,1/s);return t};
  // light and dark parts of a picture become bumps (normal map) and dull or shiny spots (roughness map)
  const maps=[];const relief=(m,name,ns,r0,r1)=>{let ok;maps.push(new Promise(r=>ok=r));const im=new Image();im.onerror=()=>ok();im.onload=()=>{setTimeout(ok);const S=512,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(im,0,0,S,S);const p=g.getImageData(0,0,S,S).data,h=new Float32Array(S*S);let av=0;for(let i=0;i<S*S;i++)av+=h[i]=(p[i*4]*.3+p[i*4+1]*.59+p[i*4+2]*.11)/255;av/=S*S;
      const n=new Uint8Array(S*S*4),q=new Uint8Array(S*S*4),at=(x,y)=>h[((y+S)%S)*S+(x+S)%S];for(let y=0;y<S;y++)for(let x=0;x<S;x++){const i=(y*S+x)*4,dx=(at(x-1,y)-at(x+1,y))*ns,dy=(at(x,y+1)-at(x,y-1))*ns,l=Math.hypot(dx,dy,1);n[i]=127.5+127.5*dx/l;n[i+1]=127.5+127.5*dy/l;n[i+2]=127.5+127.5/l;n[i+3]=255;q[i]=q[i+2]=q[i+3]=255;q[i+1]=clamp(r0+(av-h[i/4])*r1,.05,1)*255}
      const mk=d=>{const t=new T.DataTexture(d,S,S,T.RGBAFormat);t.wrapS=t.wrapT=T.MirroredRepeatWrapping;t.repeat.copy(m.map.repeat);t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.anisotropy=4;t.flipY=false;t.needsUpdate=true;return t};
      m.normalMap=mk(n);m.roughnessMap=mk(q);m.roughness=1;m.needsUpdate=true;stir()};im.src=base+name+'.jpg'};
  // procedural noise: fine grain that stays sharp up close, where the wood picture runs out of detail
  const GR='// 3.1\nfloat gh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+1.),f.x),f.y);}\n';
  const grain=(m,sx,sy,am,key,more)=>{m.onBeforeCompile=s=>{more?.(s);s.fragmentShader=GR+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec2 gu=vMapUv*vec2(${sx.toFixed(1)},${sy.toFixed(1)});float gw=1.-smoothstep(.35,1.1,max(length(dFdx(gu)),length(dFdy(gu))));float gg=(gn(gu)*.6+gn(gu*vec2(2.7,1.9)+7.)*.4-.5)*gw+(gn(vMapUv*1.7+3.)-.5)*.7;diffuseColor.rgb*=1.+gg*${am.toFixed(3)};`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=clamp(roughnessFactor+gg*${(am*.9).toFixed(3)},.04,1.);`)};m.customProgramCacheKey=()=>key;return m};
  const std=(o)=>new T.MeshStandardMaterial(o),wal=tex('walnut',1.05),oak=tex('oak',1.25),rug=tex('rug',.62),mar=tex('marble',1.1);
  const M={wood:std({map:wal,color:new T.Color(1.25,1.22,1.2),roughness:.5,bumpMap:wal,bumpScale:.5}),back:std({map:wal,roughness:.62,color:new T.Color(1.55,1.5,1.45)}),oak:std({map:oak,roughness:.42,bumpMap:oak,bumpScale:.4}),rug:std({map:rug,roughness:1,bumpMap:rug,bumpScale:1.2}),boucle:std({map:rug,roughness:1,color:0xfaf4ea,bumpMap:rug,bumpScale:1.4}),marble:std({map:mar,roughness:.16}),wall:std({color:0xe9e2d6,roughness:.95}),ceil:std({color:0xf3efe8,roughness:.95}),brass:std({color:0xc79a52,metalness:1,roughness:.28}),black:std({color:0x17171a,metalness:.6,roughness:.42}),linen:std({map:rug,color:0xe6dccb,roughness:1}),led:new T.MeshBasicMaterial({color:new T.Color(5.2,3.7,2.2)}),panel:new T.MeshBasicMaterial({color:new T.Color(2.1,1.86,1.55)}),hang:std({map:wal,roughness:.42,color:0xffe3c4,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:9000})}; // the hanger always sits inside the cloth
  M.stone=std({map:mar,color:0xb6a795,roughness:.9});M.stone.map=mar;M.suede=std({map:rug,color:0xd9cbb8,roughness:1});M.frame=std({map:wal,color:new T.Color(1.1,1.05,1),roughness:.45});
  M.curtain=std({map:rug,color:0xefe8dc,roughness:1,side:T.DoubleSide,emissive:0xffffff,emissiveMap:rug,emissiveIntensity:0}); // thin cloth: daylight glows through it
  for(const k of['wood','frame','hang'])M[k].bumpMap=null;M.oak.bumpMap=M.rug.bumpMap=M.boucle.bumpMap=null;
  relief(M.wood,'walnut',2.2,.46,.9);relief(M.back,'walnut',2.2,.6,.6);relief(M.oak,'oak',1.6,.36,.9);relief(M.rug,'rug',5,.96,.2);relief(M.boucle,'rug',6,.95,.2);relief(M.linen,'rug',3.5,.95,.2);relief(M.marble,'marble',.3,.16,.25);
  grain(M.wood,620,26,.17,'gw');grain(M.back,620,26,.17,'gw');grain(M.frame,620,26,.17,'gw');grain(M.stone,90,90,.13,'gs');
  const fl={tR:{value:null},tM:{value:new T.Matrix4()},rOn:{value:0},sk:{value:new T.Color(0,0,0)},sd:{value:0}}; // the polished floor mirrors the room
  grain(M.oak,620,26,.13,'gfloor',s=>{Object.assign(s.uniforms,fl);s.vertexShader='varying vec3 vWp;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 vWp;uniform sampler2D tR;uniform mat4 tM;uniform float rOn,sd;uniform vec3 sk;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`if(rOn>.5&&vWp.y>-.01){vec4 u=tM*vec4(vWp,1.);vec2 v=u.xy/u.w;float g1=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))+sd*.618),g2=fract(g1*7.13+sd*.7549);
      float ro=roughnessFactor*.05;v+=(vec2(g1,g2)-.5)*vec2(ro,ro*2.6)+normal.xz*vec2(.012,.0);vec4 q=texture2D(tR,v);vec3 rl=min(q.rgb+sk*(1.-q.a),vec3(3.));float fr=.045+.62*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.);outgoingLight+=rl*fr*(1.15-roughnessFactor);}
      #include <opaque_fragment>`)});
  M.oak.envMapIntensity=.35;
  // ---- boxes, one mesh per material, with the wood grain running the right way
  const bag={};let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const box=(mt,x0,x1,y0,y1,z0,z1,grain='y',cast=1)=>{const b=(bag[mt+(cast?'':'|')]||={p:[],n:[],u:[],i:[]}),X=[[x0,x1],[y0,y1],[z0,z1]],ox=rnd()*3,oy=rnd()*3,gi='xyz'.indexOf(grain);
    for(let ax=0;ax<3;ax++)for(const s of[0,1]){let a=(ax+1)%3,c=(ax+2)%3;const o=b.p.length/3,va=gi===a?a:c,ua=va===a?c:a;for(const[i,j]of[[0,0],[1,0],[1,1],[0,1]]){const q=[0,0,0];q[ax]=X[ax][s];q[a]=X[a][i];q[c]=X[c][j];b.p.push(...q);const nn=[0,0,0];nn[ax]=s?1:-1;b.n.push(...nn);b.u.push(q[ua]+ox,q[va]+oy)}s?b.i.push(o,o+1,o+2,o,o+2,o+3):b.i.push(o,o+2,o+1,o,o+3,o+2)}};
  box('oak',-HW,HW,-.05,0,ZB,3.6,'z');box('ceil|0'.slice(0,4),-HW,HW,HC,HC+.05,ZB,3.6,'z',0);box('wall',-HW-.05,-HW,0,HC,ZB,3.6,'y',0);box('wall',HW,HW+.05,0,HC,ZB,3.6,'y',0);box('wall',-HW,HW,0,HC,3.6,3.65,'y',0);
  box('wall',-HW,WL,0,HC,ZB-.16,ZB);box('wall',WR,HW,0,HC,ZB-.16,ZB);box('wall',WL,WR,0,WY,ZB-.16,ZB);box('wall',WL,WR,WT,HC,ZB-.16,ZB);box('marble',WL-.02,WR,WY-.03,WY,ZB-.16,ZB+.06,'x');
  for(const x of[WL+.014,WR-.014])box('black',x-.014,x+.014,WY,WT,ZB-.13,ZB-.08);for(const y of[WY+.014,2.02,WT-.014])box('black',WL,WR,y-.012,y+.012,ZB-.13,ZB-.08);
  // the wall for today's outfit, lit from a hidden strip above
  box('wood',WR+.012,WR+.062,0,2.5,ZB,ZB+.13);box('wood',-AX,AX,2.5,HC,ZB,ZB+.24,'x');box('stone',WR+.062,AX,0,2.5,ZB,ZB+.02,'y');box('wood',WR+.062,AX,0,.09,ZB+.02,ZB+.035,'x');box('led',WR+.09,AX-.03,2.493,2.5,ZB+.06,ZB+.075);
  for(const x of[.2+OX,.545+OX])box('brass',x-.0025,x+.0025,.09,2.5,ZB+.018,ZB+.0225);
  box('rug',-.56,.56,0,.018,-.95,1.75,'z');for(const s of[-1,1]){const a=s*.5,b=s*.46;box('panel',Math.min(a,b),Math.max(a,b),HC-.012,HC-.004,-2.1,3.2,'z',0)}for(const z of[-1.9,-.9,.1,1.1]){const g=new T.CylinderGeometry(.045,.045,.01,28),m=new T.Mesh(g,M.panel);m.position.set(0,HC-.006,z);scene.add(m);const h=new T.TorusGeometry(.05,.008,10,32);h.rotateX(Math.PI/2);const r=new T.Mesh(h,M.brass);r.position.set(0,HC-.006,z);scene.add(r)}
  // bench
  box('wood',-.19,.19,.1,.2,-.55,.55,'z');for(const x of[-.17,.17])for(const z of[-.5,.5])box('brass',x-.012,x+.012,0,.1,z-.012,z+.012);
  for(const s of[-1,1]){const a=s<0?-HW:AX,b=s<0?-AX:HW,f=s*AX,bx=(m,d0,d1,y0,y1,z0,z1,g='z')=>{const p=s*(HW-d0),q=s*(HW-d1);box(m,Math.min(p,q),Math.max(p,q),y0,y1,z0,z1,g)};
    bx('back',0,.02,0,2.5,ZB,1.45,'y');bx('wood',0,D,0,.08,-2.45,1.45);bx('wood',0,D+.02,2.44,HC,-2.45,1.45,'z');box('wood',Math.min(a,b),Math.max(a,b),0,HC,1.45,1.5);box('wood',Math.min(a,b),Math.max(a,b),0,HC,-2.5,-2.45);
    for(const z of[.15,-1.15])box('wood',Math.min(a,b),Math.max(a,b),.08,2.44,z-.018,z+.018);
    for(const[z0,z1]of BAY){bx('wood',.02,D-.02,2.165,2.195,z0+.018,z1-.018);bx('led',D-.05,D-.035,2.158,2.165,z0+.05,z1-.05);
      const n=2,w=(z1-z0-.12)/n;for(let k=0;k<n;k++){const q=z0+.06+k*w;bx('linen',.12,D-.1,2.2,2.385,q+.02,q+w-.02);bx('brass',D-.1,D-.092,2.27,2.31,q+w/2-.03,q+w/2+.03)}}
    const rail=(y,k)=>{const g=new T.CylinderGeometry(.0125,.0125,1.264,14);g.rotateX(Math.PI/2);const m=new T.Mesh(g,M.brass);m.position.set(s*(HW-D/2),y,(BAY[k][0]+BAY[k][1])/2);m.castShadow=m.receiveShadow=true;scene.add(m)};
    const drawers=(k,y0,y1,n)=>{const[z0,z1]=BAY[k],h=(y1-y0)/n;for(let i=0;i<n;i++){bx('wood',D-.045,D-.022,y0+i*h+.004,y0+(i+1)*h-.004,z0+.022,z1-.022);const c=(z0+z1)/2,y=y0+(i+.5)*h+.02;bx('brass',D-.022,D-.004,y-.006,y+.006,c-.13,c+.13)}bx('wood',.02,D-.02,y1,y1+.026,z0+.018,z1-.018)};
    const board=(k,y)=>{const[z0,z1]=BAY[k];bx('wood',.02,D-.03,y-.026,y,z0+.018,z1-.018);bx('led',D-.06,D-.048,y-.032,y-.026,z0+.06,z1-.06)};
    if(s<0){rail(RAIL,0);drawers(0,.09,.62,3);rail(RAIL,1);board(1,.51);board(1,.93);rail(RAIL,2);drawers(2,.09,.74,3)}
    else{rail(RAIL,0);board(0,1.19);rail(LOW,0);rail(RAIL,1);board(1,1.19);rail(LOW,1);rail(RAIL,2);board(2,1.3);board(2,1.0);drawers(2,.09,.66,3)}}
  for(const k in bag){const b=bag[k],nm=k.replace('|',''),g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));g.setIndex(b.i);const m=new T.Mesh(g,M[nm]);m.castShadow=!k.includes('|')&&nm!=='led'&&nm!=='panel';m.receiveShadow=true;scene.add(m)}
  const add=(g,m,x,y,z)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;scene.add(o);return o};
  { // soft bench seat: a rounded slab
    const sh=new T.Shape(),w=.2,l=.58,r=.06;sh.moveTo(-w+r,-l);sh.lineTo(w-r,-l);sh.quadraticCurveTo(w,-l,w,-l+r);sh.lineTo(w,l-r);sh.quadraticCurveTo(w,l,w-r,l);sh.lineTo(-w+r,l);sh.quadraticCurveTo(-w,l,-w,l-r);sh.lineTo(-w,-l+r);sh.quadraticCurveTo(-w,-l,-w+r,-l);
    const g=new T.ExtrudeGeometry(sh,{depth:.12,bevelEnabled:true,bevelThickness:.045,bevelSize:.035,bevelSegments:6,curveSegments:8});g.rotateX(-Math.PI/2);g.computeVertexNormals();add(g,M.boucle,0,.245,0)}
  { // curtain, pushed to the side
    const g=new T.PlaneGeometry(.17,2.47,56,6),p=g.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i);p.setZ(i,Math.sin((x+.1)*118+Math.sin(y*1.3)*.5)*.021+Math.sin(x*31+y*.4)*.010);p.setX(i,x*(1+.10*Math.sin(y*1.2+1)))}g.computeVertexNormals();add(g,M.curtain,-AX+.085,1.255,ZB+.12)}
  const back3=new T.Group();scene.add(back3);
  { // the stand for today's outfit
    const x0=WR+.1,x1=AX-.04,L=x1-x0,r=new T.CylinderGeometry(.0115,.0115,L,16);r.rotateZ(Math.PI/2);back3.add(add(r,M.brass,(x0+x1)/2,1.99,RZ));for(const x of[x0+.03,x1-.03]){const a=new T.CylinderGeometry(.0085,.0085,RZ-ZB,12);a.rotateX(Math.PI/2);const f=new T.CylinderGeometry(.03,.03,.012,24);f.rotateX(Math.PI/2);back3.add(add(a,M.brass,x,1.99,(RZ+ZB)/2),add(f,M.brass,x,1.99,ZB+.026))}for(const x of[x0,x1])back3.add(add(new T.SphereGeometry(.017,18,12),M.brass,x,1.99,RZ))}
  const tray=new T.Group();
  { // a small marble table by the window, with a tilted tray for the things to take along
    const x=WIDE?MX-.27:MX+.02,z=WIDE?-1.75:-1.42;back3.add(add(new T.CylinderGeometry(.205,.2,.028,48),M.marble,x,.6,z),add(new T.CylinderGeometry(.208,.208,.008,48),M.brass,x,.583,z),add(new T.CylinderGeometry(.014,.014,.57,16),M.brass,x,.3,z),add(new T.CylinderGeometry(.14,.15,.016,40),M.brass,x,.008,z));
    const bx=(m,w,h,d,px,py,pz)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(px,py,pz);o.castShadow=o.receiveShadow=true;tray.add(o)};bx(M.suede,.5,.36,.012,0,.18,0);bx(M.frame,.53,.018,.04,0,.003,.012);bx(M.frame,.53,.018,.04,0,.366,.012);for(const s of[-1,1])bx(M.frame,.018,.38,.04,s*.258,.184,.012);
    tray.position.set(x,.618,z+.05);tray.rotation.x=-.4;back3.add(tray)}
  // ---- hangers
  const tube=(pts,r,n=20)=>new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p))),n,r,8);
  const HK=tube([[0,-.075,0],[0,-.045,0],[.004,-.028,0],[.019,-.014,0],[.02,.006,0],[.004,.018,0],[-.013,.011,0]],.0022,28),HA=tube([[-.165,-.17,0],[-.13,-.15,0],[-.06,-.112,0],[0,-.078,0],[.06,-.112,0],[.13,-.15,0],[.165,-.17,0]],.008,30),HB=tube([[-.17,-.075,0],[-.08,-.075,0],[.08,-.075,0],[.17,-.075,0]],.006,6),HC2=new T.BoxGeometry(.022,.05,.026);
  const hanger=(pants,bare)=>{const g=new T.Group();g.add(new T.Mesh(HK,M.brass));if(pants){g.add(new T.Mesh(HB,M.brass));for(const x of[-.13,.13]){const c=new T.Mesh(HC2,M.black);c.position.set(x,-.088,0);g.add(c)}}else if(!bare)g.add(new T.Mesh(HA,M.hang));g.traverse(o=>{o.castShadow=o.receiveShadow=true});return g};
  // ---- light
  const env=new T.Scene(),ew=(c,x,y,z,sx,sy,sz)=>{const m=new T.Mesh(new T.BoxGeometry(sx,sy,sz),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));m.position.set(x,y,z);env.add(m)},envWin=new T.MeshBasicMaterial({color:0xffffff});
  ew(new T.Color(.12,.095,.08),-3,0,0,.1,5,9);ew(new T.Color(.12,.095,.08),3,0,0,.1,5,9);ew(new T.Color(.30,.21,.13),0,-2,0,6,.1,9);ew(new T.Color(.55,.50,.44),0,2.2,0,6,.1,9);ew(new T.Color(.34,.30,.26),0,0,4.4,6,5,.1);ew(new T.Color(7,6,4.6),0,2.1,0,1,.1,5);for(const s of[-1,1])ew(new T.Color(6,4.2,2.4),s*2.8,1.6,0,.1,.06,6);
  {const m=new T.Mesh(new T.PlaneGeometry(2.6,3),envWin);m.position.set(0,.2,-4.4);env.add(m)}
  const pm=new T.PMREMGenerator(R);let envRT=null;
  const SP=phone?1024:1536,spot=(c,a)=>{const l=new T.SpotLight(c,0,0,a,1,2);l.castShadow=true;l.shadow.mapSize.set(SP,SP);l.shadow.camera.near=.03;l.shadow.camera.far=7;l.shadow.bias=-.0006;l.shadow.normalBias=.006;l.shadow.radius=2.4;l.shadow.autoUpdate=false;l.shadow.needsUpdate=true;scene.add(l,l.target);return l};
  const Lc=spot(0xfff3e4,1.36),Lw=spot(0xffffff,1.3),La=spot(0xffdfbd,1.3),Lb=spot(0xffdfbd,1.3),sun=new T.DirectionalLight(0xfff0d8,0);
  sun.castShadow=true;sun.shadow.mapSize.set(SP,SP);Object.assign(sun.shadow.camera,{left:-3.2,right:3.2,top:3.4,bottom:-3.4,near:.1,far:16});sun.shadow.bias=-.0008;sun.shadow.normalBias=.01;sun.shadow.radius=2.5;sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;scene.add(sun,sun.target);
  const hemi=new T.HemisphereLight(0xfff3e2,0x6b4a30,.22);scene.add(hemi);const fill=new T.DirectionalLight(0xfffaf2,.5);scene.add(fill,fill.target);
  const hal=(i,b)=>{let f=1,r=0;while(i>0){f/=b;r+=f*(i%b);i=Math.floor(i/b)}return r};
  const Ls=spot(0xffe9cd,1.15);const movers=[
    [Lc,(a,b)=>{Lc.position.set(mix(-.45,.45,a),HC-.03,mix(-1.5,2,b));Lc.target.position.set(Lc.position.x*.9,0,Lc.position.z-.02)}],
    [Ls,(a,b)=>{Ls.position.set(OX+mix(-.05,.88,b),2.72,mix(-1.95,-1.05,a));Ls.target.position.set(OX+mix(.1,.7,b),0,-2.15)}],
    [Lw,(a,b)=>{Lw.position.set(mix(WL+.06,WR-.06,b),mix(.4,2.42,a),ZB+.02);Lw.target.position.set(Lw.position.x*.6+.12,Lw.position.y-.3,3)}],
    [La,(a,b)=>{const z=mix(-2.3,1.35,b);La.position.set(-AX-.045,2.15,z);La.target.position.set(-AX-.2,0,z+.01)}],
    [Lb,(a,b)=>{const z=mix(-2.3,1.35,b);Lb.position.set(AX+.045,2.15,z);Lb.target.position.set(AX+.2,0,z+.01)}],
    [sun,(a,b)=>{const j=.3;sun.position.copy(sunV).multiplyScalar(8).add(new T.Vector3((a-.5)*j,(b-.5)*j,0)).add(sun.target.position)}]];
  let turn=0;const soft=n=>{for(const[l]of movers)l.shadow.radius=n};
  function lights(k){ // k<0: the fixed positions used while moving. Otherwise two lights take a new position each frame
    if(k<0){if(spread){soft(2.6);for(const[l,f]of movers)f(.5,l===Lc?.55:.5)}movers.forEach(([l],i)=>{if(l.intensity>.05&&(spread||(i+frame)%3===0))l.shadow.needsUpdate=true});return}
    if(k===0)soft(0);const on=movers.filter(m=>m[0].intensity>.05),i=k+1;for(let q=0;q<2;q++){const[l,f]=on[(turn++)%on.length],n=1+Math.floor(turn/on.length);f(hal(n,2),hal(n,3));l.shadow.needsUpdate=true}
  }
  const sunV=new T.Vector3(0,.4,-1);let sunOn=false;sun.target.position.set(0,.8,0);
  // ---- garments
  const items=new Map(),stand=new Map(),root=new T.Group();scene.add(root);
  const gm=(t,hard)=>{const m=new(hard?T.MeshPhysicalMaterial:T.MeshStandardMaterial)({map:t,alphaTest:.5,roughness:.86,bumpMap:t,bumpScale:.7});m.onBeforeCompile=s=>{s.vertexShader='attribute float bk;varying float vBk;\n'+s.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvBk=bk;');s.fragmentShader='varying float vBk;\n'+s.fragmentShader.replace('#include <map_fragment>','vec4 sc=texture2D(map,vMapUv);vec4 sb=texture2D(map,vMapUv,4.6*vBk);diffuseColor.rgb*=pow(sb.rgb,vec3(.93))*1.04+.0035;vec2 tx=vMapUv*vec2(textureSize(map,0));float lv=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx)))));diffuseColor.a*=sc.a*(1.+lv*.42);float mg=clamp(.25-.5*log2(max(dot(dFdx(tx),dFdx(tx)),1e-6)),0.,1.);vec2 wp=tx*4.4;diffuseColor.rgb*=1.+mg*(.05*sin(wp.x)*sin(wp.y)+.10*(gh(floor(tx*2.5))-.5));').replace('#include <opaque_fragment>','float fz=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);outgoingLight+=fz*FZ*(diffuseColor.rgb*.55+.03)*vec3(1.,.95,.88);\n#include <opaque_fragment>');s.fragmentShader='#define FZ '+(hard?'.0':'.55')+'\n'+GR+s.fragmentShader};m.customProgramCacheKey=()=>hard?'leather':'cloth';return m};
  function make(it,img){
    const cut=cutout(img,opt.texSize||512,it.kind),t=new T.DataTexture(cut.data,cut.W,cut.H,T.RGBAFormat);t.colorSpace=T.SRGBColorSpace;t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.magFilter=T.LinearFilter;t.anisotropy=4;t.needsUpdate=true;t.onUpdate=()=>{t.image={data:null,width:cut.W,height:cut.H};t.onUpdate=null};
    const p=puff(cut,it),m=gm(t,['dress','belt'].includes(it.kind));if(['dress','belt','glasses','sunglasses'].includes(it.kind)){m.roughness=.5;m.bumpScale=.25;const v=cut.avg,mx=Math.max(...v);if(mx<90&&mx-Math.min(...v)<16){m.color.setRGB(.8,.95,1.16);m.specularIntensity=.35;m.specularColor?.setRGB(.7,.85,1)}}else{const v=cut.avg,mx=Math.max(...v);if(mx<80&&mx-Math.min(...v)<14)m.color.setRGB(.88,.97,1.1)}if(it.kind==='puffer')m.roughness=.78;if(it.kind==='tie')m.roughness=.6;return{...p,m,t,avg:cut.avg};
  }
  const fine=(e,n=96)=>{e.s.fine||=puff(e.s.cut,e.it,n).g;return e.s.fine}; // a finer mesh for clothes seen up close
  const flatK=k=>FLAT.has(k),isPants=k=>['pants','jeans','shorts'].includes(k);
  function body(it,s){const g=new T.Group(),m=new T.Mesh(s.g,s.m);m.castShadow=m.receiveShadow=true;m.userData.id=it.id;if(!flatK(it.kind)){const pt=isPants(it.kind)||it.kind==='thermal'&&s.h>.9;m.position.y=it.kind==='tie'?-.045:pt?-.082:-.062;g.add(hanger(pt,it.kind==='tie'))}g.add(m);g.userData.id=it.id;return g}
  const node=(g,p,r=0,rx=0)=>({g,p:p.clone(),r,rx,tp:p.clone(),tr:r,trx:rx});
  let gen=0,busy=0;const q=[];
  function pump(){while(busy<3&&q.length){const j=Math.max(0,q.findIndex(x=>want.includes(x[0].id))),[it,url,g0]=q.splice(j,1)[0];busy++;const im=new Image();if(/^https?:/.test(url)&&!url.startsWith(location.origin))im.crossOrigin='anonymous';im.onload=()=>{requestAnimationFrame(()=>{busy--;try{if(g0===gen&&items.has(it.id)){const e=items.get(it.id);e.s=make(it,im);e.n=node(body(it,e.s),new T.Vector3());root.add(e.n.g);place(it.id,true);if(want.includes(it.id))dressStand();lit=1;stir();opt.onProgress?.([...items.values()].filter(x=>x.s).length,items.size)}}catch(x){opt.onError?.(x)}pump()})};im.onerror=()=>{busy--;opt.onError?.(new Error('picture '+it.id));pump()};im.src=url}}
  const drop=e=>{if(e.n)root.remove(e.n.g);e.s?.g.dispose();e.s?.fine?.dispose();e.s?.m.dispose();e.s?.t.dispose()};
  function setItems(l){ // [{id,name,kind,url,...}]
    const ids=new Set(l.map(i=>i.id));for(const[id,e]of items)if(!ids.has(id)){drop(e);items.delete(id)}
    for(const i of l){const o=items.get(i.id);if(o&&o.it.url===i.url&&o.it.kind===i.kind&&o.it.name===i.name)continue;if(o)drop(o);items.set(i.id,{it:i,z:zoneOf(i)});if(i.url)q.push([i,i.url,gen])}
    order={};for(const[id,e]of items)if(e.it.url)(order[e.z]||=[]).push(id);
    const ex=['tie','scarf','bag','glasses','sunglasses','belt','gloves','hat','umbrella'];order.extras?.sort((a,b)=>ex.indexOf(items.get(a).it.kind)-ex.indexOf(items.get(b).it.kind)||a.localeCompare(b));
    const tn=e=>{const h=/^#[0-9a-f]{6}$/i.test(e.it.color||'')?e.it.color:'#888888';return parseInt(h.slice(1,3),16)*.3+parseInt(h.slice(3,5),16)*.59+parseInt(h.slice(5,7),16)*.11};
    for(const z in order)if(z!=='extras')order[z].sort((a,b)=>{const A=items.get(a),B=items.get(b);return A.it.kind.localeCompare(B.it.kind)||tn(B)-tn(A)});
    for(const id of items.keys())place(id);pump();lit=1;stir();
  }
  let order={},view={t:'home'},focus=0,pulled=null,spin=0,spinX=0,want=[];
  const shelfSlots=()=>{const o={},z=order.shoes||[],per=Math.max(4,Math.ceil(z.length/2)),[z0,z1]=BAY[1],w=(z1-z0-.06)/per;z.forEach((id,i)=>{const r=i<per?0:1;o[id]={p:[-(HW-D*.52),r?.092:.512,z1-.03-(i%per+.5)*w],s:-1,sc:Math.min(1,w/.315)}});
    const e=order.extras||[],k2=(f)=>e.filter(id=>f(items.get(id).it.kind)),[a0,a1]=BAY[2],row=(l,y,rail)=>{const w=(a1-a0-.12)/Math.max(l.length,rail?6:4);l.forEach((id,i)=>{o[id]={p:[HW-(rail?D/2:D*.42),y,(a0+a1)/2-((l.length-1)/2-i)*w],s:1,rail,sc:rail?1:Math.min(1,w/.19)}})};
    row(k2(k=>['tie','scarf'].includes(k)),RAIL,1);row(k2(k=>['glasses','sunglasses'].includes(k)),1.302);row(k2(k=>k==='belt'),1.002);row(k2(k=>!['tie','scarf','glasses','sunglasses','belt'].includes(k)),.688);return o};
  let slots={};
  function place(id,snap){
    const e=items.get(id);if(!e?.n)return;const n=e.n,z=e.z,l=order[z]||[],i=l.indexOf(id),act=view.t===z&&(!pulled||pulled===id);let p,r,rx=0,sc=1;
    if(RAILS[z]){const[s,b,y]=RAILS[z],[z0,z1]=BAY[b],L=z1-z0-.1,mid=(z0+z1)/2,N=l.length,F=s<0?1:-1,rest=mid+F*(L/2-(i+.5)*L/N);const w0=act?1:0;let pz=rest,ry=s<0?.42:-.42,px=s*(HW-D/2);
      if(act){const f=clamp(focus,0,N-1),c=mid+F*(N>1?mix(L/2-.3,-L/2+.3,f/(N-1)):0),d=i-f,ad=Math.abs(d),t=ease(clamp(1-ad,0,1)),room=(d<0)===(F>0)?(mid+L/2)-c:c-(mid-L/2),m=d<0?f:N-1-f,tight=m>1?Math.max(.02,(room-.27)/Math.max(1,m-1+.001)):0;pz=c-F*Math.sign(d)*(.27*Math.min(ad,1)+Math.min(tight,.12)*Math.max(ad-1,0));ry=mix(s<0?.3:-.3,s<0?Math.PI/2:-Math.PI/2,t);px=s*(HW-D/2-.2*t)}
      p=[px,y-.013,pz];r=ry}
    else{const o=slots[id];if(!o)return;const f=act&&Math.abs(l.indexOf(id)-focus)<.5;p=[o.p[0]-o.s*(f?.13:0),o.p[1]-(o.rail?.013:0)+(f&&!o.rail?.012:0),o.p[2]];r=(o.s<0?1:-1)*(f?1.45:act?1.25:.78);rx=0;sc=o.sc}
    if(pulled===id){const fw=new T.Vector3(),up=new T.Vector3(0,1,0);cam.getWorldDirection(fw);const h=e.s.h,w=e.s.w,vis=(H-top-inset)/H,dist=Math.max(h/(2*Math.tan(goal.fov*Math.PI/360)*vis*.86),w/(2*Math.tan(goal.fov*Math.PI/360)*(W/H)*.86),.22);const gp=goal.p.clone(),dir=goal.l.clone().sub(gp).normalize(),c=gp.addScaledVector(dir,dist);const yaw=Math.atan2(-dir.x,-dir.z);p=[c.x,c.y+(flatK(e.it.kind)?-h/2:h/2+.05),c.z];r=yaw+spin;sc=1}
    n.tp.set(...p);let dr=(r-n.r)%(2*Math.PI);if(pulled!==id){if(dr>Math.PI)dr-=2*Math.PI;if(dr<-Math.PI)dr+=2*Math.PI}else dr=r-n.r;n.tr=n.r+dr;n.trx=rx;n.g.scale.setScalar(sc);
    if(snap||still){n.p.copy(n.tp);n.r=n.tr}sync(n);
  }
  const sync=n=>{n.g.position.copy(n.p);n.g.rotation.y=n.r;n.g.rotation.x=n.rx};
  const all=()=>{slots=shelfSlots();for(const id of items.keys())place(id);awake=1;lit=1;stir()};
  // ---- today's outfit on the stand
  const buckle=c=>std({color:c==='brass'?0xb08a48:c==='dark'?0x4c4d52:0x9fa2a8,metalness:1,roughness:.36,envMapIntensity:1.5});
  function leather(it){ // colour and relief for the belt: braided, or smooth leather with a sewn edge
    const wv=/braid|woven/i.test(it.name+' '+(it.note||'')),W=wv?256:1024,H=wv?64:64,mk=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;return c},c=mk(),b=mk(),x=c.getContext('2d'),y=b.getContext('2d'),base=new T.Color(it.color||'#1b1b1d');if(Math.max(base.r,base.g,base.b)<.03)base.setRGB(.021,.020,.021);const css=k=>'#'+base.clone().multiplyScalar(k).getHexString();
    x.fillStyle=css(wv?.18:1);x.fillRect(0,0,W,H);y.fillStyle=wv?'#000':'#888';y.fillRect(0,0,W,H);
    if(wv){const n=4,h=H/n,w=W/8;for(let r=0;r<n;r++)for(let i=-1;i<9;i++){const X=i*w+(r%2?w/2:0),up=(i+r)%2?1:-1;for(const[g,q]of[[x,0],[y,1]]){g.save();g.translate(X+w/2,r*h+h/2);g.rotate(up*.42);const G=g.createLinearGradient(0,-h*.55,0,h*.55);if(q){G.addColorStop(0,'#111');G.addColorStop(.5,'#fff');G.addColorStop(1,'#111')}else{G.addColorStop(0,css(.28));G.addColorStop(.45,css(.78));G.addColorStop(1,css(.25))}g.fillStyle=G;g.beginPath();g.ellipse(0,0,w*.56,h*.52,0,0,7);g.fill();g.restore()}}}
    else{const id=y.getImageData(0,0,W,H),p=id.data;for(let i=0;i<W*H;i++){const v=118+(rnd()-.5)*46;p[i*4]=p[i*4+1]=p[i*4+2]=v}y.putImageData(id,0,0);y.globalAlpha=.6;y.filter='blur(1px)';y.drawImage(b,0,0);y.filter='none';y.globalAlpha=1;for(const v of[7,H-7]){y.strokeStyle='#333';y.lineWidth=3;y.beginPath();y.moveTo(0,v);y.lineTo(W,v);y.stroke();y.strokeStyle='#ddd';y.lineWidth=2;y.setLineDash([7,4]);y.beginPath();y.moveTo(0,v);y.lineTo(W,v);y.stroke();y.setLineDash([]);x.strokeStyle=css(1.7);x.globalAlpha=.55;x.lineWidth=1.4;x.setLineDash([7,4]);x.beginPath();x.moveTo(0,v);x.lineTo(W,v);x.stroke();x.setLineDash([]);x.globalAlpha=1}}
    const tx=(q,srgb)=>{const t=new T.CanvasTexture(q);t.wrapS=T.RepeatWrapping;t.anisotropy=8;if(srgb)t.colorSpace=T.SRGBColorSpace;return t};const m=new T.MeshPhysicalMaterial({map:tx(c,1),bumpMap:tx(b),bumpScale:wv?2.2:.7,roughness:wv?.55:.42,clearcoat:wv?.12:.3,clearcoatRoughness:.3,side:T.DoubleSide,envMapIntensity:2.2});return{m,len:wv?.15:.5}}
  const bar=(w,h,r)=>{const s=new T.Shape(),a=w/2,b=h/2;s.moveTo(-a+r,-b);s.lineTo(a-r,-b);s.quadraticCurveTo(a,-b,a,-b+r);s.lineTo(a,b-r);s.quadraticCurveTo(a,b,a-r,b);s.lineTo(-a+r,b);s.quadraticCurveTo(-a,b,-a,b-r);s.lineTo(-a,-b+r);s.quadraticCurveTo(-a,-b,-a+r,-b);return s};
  function strap(it,s){ // the belt: a thick band around the whole waist, belt loops over it, and a real buckle with a pin
    const[wa,wb]=s.waist,w=wb-wa,hw=w/2,th=s.th,Rr=Math.max(.035,th*.75),G=new T.Group(),{m:lm,len}=leather(it),put=(g,m,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;G.add(o);return o};
    const zf=x=>{const q=1-clamp((hw-Math.abs(x))/Rr,0,1);return .0014+th/2*Math.pow(Math.max(0,1-q*q),.75)},sag=x=>-.007*Math.cos(clamp(x/hw,-1,1)*Math.PI/2);
    // a band that follows a line around the waist; its cross-section has rounded edges
    const band=(L,h,t,gap,shape)=>{const P=[],U=[],I=[],PR=[[-1,0],[-1,.55],[-.93,.9],[-.6,1],[0,1.06],[.6,1],[.93,.9],[1,.55],[1,0]],n=PR.length;let d=0;L.forEach((q,i)=>{const a=L[Math.max(0,i-1)],b=L[Math.min(L.length-1,i+1)],tx=b[0]-a[0],tz=b[1]-a[1],l=Math.hypot(tx,tz)||1,nx=-tz/l,nz=tx/l;if(i)d+=Math.hypot(q[0]-L[i-1][0],q[1]-L[i-1][1]);const k=shape?shape(q[0]):1;PR.forEach(([y,o],j)=>{const e=gap+o*t;P.push(q[0]+nx*e,y*h*k+sag(q[0]),q[1]+nz*e);U.push(d/len,(y+1)/2);if(i&&j){const c=i*n+j;I.push(c-n-1,c-1,c,c-n-1,c,c-n)}})});const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();return g};
    const N=44,Lf=[],H=.0175;for(let i=0;i<=N;i++){const x=hw*Math.sin((i/N-.5)*Math.PI);Lf.push([x,zf(x)])}const Lb=Lf.slice(1,-1).reverse().map(([x,z])=>[x,-z]),all2=[...Lf,...Lb,Lf[0],Lf[1]];
    put(band(all2,H,.0055,.0012),lm);
    const x1=Math.min(.125,hw*.72),tip=[];for(let i=0;i<=30;i++){const x=mix(.004,x1,i/30);tip.push([x,zf(x)])}put(band(tip,H*.96,.0042,.0068,x=>Math.sqrt(clamp((x1-x)/.02+.02,0,1))),lm); // the loose end, through the buckle
    const hole=new T.MeshStandardMaterial({color:0x050505,roughness:1});for(const x of[.052,.074,.096])if(x<x1-.015)put(new T.CircleGeometry(.0017,14),hole,x,sag(x),zf(x)+.0117);
    const at=(o,x,e)=>{const d=.004,sl=(zf(x+d)-zf(x-d))/(2*d),l=Math.hypot(1,sl);o.position.set(x-sl/l*e,sag(x),zf(x)+e/l);o.rotation.y=-Math.atan(sl);return o};
    // belt loops, in the cloth of the pants
    const av=s.avg||[40,40,40],lc=new T.Color().setRGB(...av.slice(0,3).map(v=>v/255*1.08),T.SRGBColorSpace),pm2=std({color:lc,roughness:.92}),lp=new T.ExtrudeGeometry(bar(.0105,.05,.002),{depth:.0016,bevelEnabled:true,bevelThickness:.0011,bevelSize:.0009,bevelSegments:2});lp.computeVertexNormals();
    for(const x of[-hw*.8,-hw*.42,hw*.5,hw*.84]){const o=at(put(lp,pm2),x,.0074+(x>0&&x<x1?.004:0));o.position.y+=.001}
    // keeper, buckle and pin
    const kp=new T.ExtrudeGeometry(bar(.011,H*2+.007,.003),{depth:.0018,bevelEnabled:true,bevelThickness:.0013,bevelSize:.001,bevelSegments:3});at(put(kp,lm),.0365,.0116);
    const bm=buckle(it.buckle||(/brown/i.test(it.name)?'brass':'silver')),fr=bar(.043,.047,.0085);fr.holes.push(bar(.0315,.0345,.005));const fg=new T.ExtrudeGeometry(fr,{depth:.0022,bevelEnabled:true,bevelThickness:.0017,bevelSize:.0015,bevelSegments:5,curveSegments:10});put(fg,bm,0,sag(0),zf(0)+.0112);
    const pg=new T.CapsuleGeometry(.0017,.034,6,12);pg.rotateZ(Math.PI/2);const pn=put(pg,bm,.001,sag(0),zf(0)+.0155);pn.rotation.y=-.05;const pc=new T.CylinderGeometry(.0032,.0032,.008,16);put(pc,bm,-.0185,sag(0),zf(0)+.0135);
    G.position.x=(wa+wb)/2;return G}
  function dressStand(){
    for(const o of stand.values())o.parent?.remove(o);stand.clear();const l=want.map(id=>items.get(id)).filter(e=>e?.s),by=(...k)=>l.filter(e=>k.includes(e.it.kind)),put=(e,x,y,z,ry,sc=1)=>{const g=body(e.it,{...e.s,g:fine(e)});g.position.set(x,y,z);g.rotation.y=ry;g.scale.setScalar(sc);g.userData.on=1;back3.add(g);stand.set(e.it.id,g);return g};
    const out=by('coat','jacket','puffer')[0],lay=by('blazer','cardigan','hoodie','overshirt','vest','lab'),top=by('shirt','polo','tee','sweater')[0],pt=by('pants','jeans','shorts')[0],sh=by('dress','sneaker','boots')[0],belt=by('belt')[0],tie=by('tie')[0],Y=1.977,side=[...lay,out].filter(Boolean),mx=OX+(side.length?.585+OX*.25:.42),sx=OX*.6;
    side.forEach((e,i)=>put(e,sx+(side.length>1?(i===side.length-1?.08:.3):.14),Y,RZ-.02-.04*i,.16-.03*i));
    if(top){const g=put(top,mx,Y,RZ+.04,-.08);if(pt){ // tucked in: the hem ends at the belt, the sleeves hang free
      const o=top.s.m,m=o.clone(),v=1-.112/top.s.h;m.onBeforeCompile=s=>{o.onBeforeCompile(s);s.uniforms.tk={value:v};s.fragmentShader='uniform float tk;\n'+s.fragmentShader.replace('#include <alphatest_fragment>','if(vMapUv.y>tk&&abs(vMapUv.x-.5)<.325)diffuseColor.a=0.;\n#include <alphatest_fragment>')};m.customProgramCacheKey=()=>'cloth-tucked';g.children[g.children.length-1].material=m}}
    if(pt){const g=new T.Group(),b=body(pt.it,{...pt.s,g:fine(pt)});b.remove(b.children[0]);b.children[0].position.y=0;g.add(b);g.position.set(mx,top?Y-.062-top.s.h+.135:Y-.08,RZ+.03+(top?.03:0));g.rotation.y=-.1;g.userData.id=pt.it.id;if(belt){const s=strap(belt.it,pt.s);s.position.y=-.034;g.add(s)}back3.add(g);stand.set(pt.it.id,g)}
    if(tie&&top){const g=body(tie.it,tie.s);g.remove(g.children[0]);g.children[0].position.y=0;const k=tie.s.w>tie.s.h?1:.86;g.scale.setScalar(k);g.position.set(mx-.002,Y-(k===1?.085:.068),RZ+.03+top.s.th/2+.014);g.rotation.set(-.02,-.1,0);back3.add(g);stand.set(tie.it.id,g)}
    // thermals go on first, so they hang just behind the shirt and pants, a bit to the left
    const th=by('thermal'),tt=th.find(e=>e.s.h<=.9),tl=th.find(e=>e.s.h>.9),tx=mx-.19;if(tt){const g=put(tt,tx,Y-.012,RZ-.004,.02),o=tt.s.m,m=o.clone();m.onBeforeCompile=o.onBeforeCompile;m.customProgramCacheKey=o.customProgramCacheKey;if(Math.min(...tt.s.avg)>150)m.color.setRGB(.6,.585,.56);g.children[g.children.length-1].material=m}
    if(tl){const g=body(tl.it,{...tl.s,g:fine(tl)});g.remove(g.children[0]);g.children[0].position.y=0;g.position.set(tx,Y-.062-(tt?tt.s.h:.7)+.1,RZ-.014);g.rotation.y=-.04;back3.add(g);stand.set(tl.it.id,g)}
    if(sh)put(sh,mx+.01,.001,RZ+.2,-.14,1.08);
    const sm=by('glasses','sunglasses','gloves','umbrella','hat','scarf','bag'),SP2={glasses:[-.115,.245],sunglasses:[.11,.245],gloves:[-.095,.03],umbrella:[.165,.02],hat:[.06,.03],scarf:[.1,.02],bag:[.1,.02]};if(!pt&&belt)sm.push(belt);
    for(const e of sm){const g=body(e.it,e.s),[x,y]=SP2[e.it.kind]||[.07,.04];g.position.set(x,y,.012+e.s.th*.4);g.scale.setScalar(e.it.kind==='umbrella'?.9:e.it.kind==='gloves'?.98:1.3);tray.add(g);stand.set(e.it.id,g)}
    lit=1;stir();
  }
  // ---- camera
  let W=1,H=1,inset=0,top=0,left=0,shx=0,tshx=0,dim=1,tdim=1,yaw=0,pitch=0,tyaw=0,tpitch=0,zoom=1;const goal={p:new T.Vector3(0,1.5,2.95),l:new T.Vector3(0,1.25,-2.5),fov:60},cur={p:goal.p.clone(),l:goal.l.clone(),fov:60};let sh=0,tsh=0;
  function aim(){
    const as=(W-left)/H,vis=Math.max(.22,(H-top-inset)/H),fit=(w,h,d)=>clamp(2*Math.atan(Math.max(h/2/vis,w/2/as)/d)*180/Math.PI,18,82);let p,l,f;const t=view.t;
    if(t==='home'){p=[0,1.5,3.05];l=[0,1.3,-2.5];f=fit(1.78,2.35,3.1)}
    else if(t==='today'){const z=WIDE?2.05:2.2;p=[WIDE?-.02:.03,1.28,z];l=[WIDE?-.01:.015,WIDE?1.02:.925,RZ];f=WIDE?fit(2.04,2.8,z-RZ):fit(1.95,1.97,z-RZ)}
    else if(t==='window'){p=[MX+.215,1.5,-1.1];l=[MX+.005,1.54,ZB];f=fit(.79,.7,1.4)}
    else if(RAILS[t]){const[s,b,y]=RAILS[t],[z0,z1]=BAY[b],n=(order[t]||[]).length,k=n>1?clamp(focus,0,n-1)/(n-1):.5,z=s<0?mix(z1-.35,z0+.35,k):mix(z0+.35,z1-.35,k),len=t==='coats'?1.25:t==='pants'||t==='base'?1.12:.9;p=[s*(HW-2.1),y-.28,z+.3];l=[s*(HW-D/2-.1),y-len/2+.04,z];f=fit(.98,len*1.14,1.5)}
    else{const id=(order[t]||[])[Math.round(clamp(focus,0,(order[t]||[]).length-1))],o=slots[id];if(!o){view={t:'home'};return aim()}const y=o.rail?o.p[1]-.36:o.p[1]+.09,s=o.s;p=[o.p[0]-s*1.15,y+(o.rail?.12:.34),o.p[2]+.2];l=[o.p[0],y,o.p[2]];f=t==='shoes'?fit(.62,.62,1.2):o.rail?fit(.6,.9,1.2):fit(.5,.5,1.2)}
    back3.visible=!(t==='extras'||t==='base');fl.rOn.value=t==='home'||t==='today'?1:0;tray.visible=t!=='window';goal.p.set(...p);goal.l.set(...l);goal.fov=f/zoom;tsh=(inset-top)/2;tshx=-left/2;tdim=t==='today'?.42:1;
  }
  function camSet(){cam.aspect=W/H;cam.fov=cur.fov;cam.position.copy(cur.p);const d=cur.l.clone().sub(cur.p),L=d.length(),a=Math.atan2(d.x,-d.z)+yaw,b=clamp(Math.asin(d.y/L)+pitch,-1.1,1.1);cam.lookAt(cur.p.x+Math.sin(a)*Math.cos(b),cur.p.y+Math.sin(b),cur.p.z-Math.cos(a)*Math.cos(b))}
  const jit=(x,y)=>{fill.position.copy(cur.p).add(new T.Vector3(0,.35,0));fill.target.position.copy(cur.l);cam.setViewOffset(W,H,shx+x,sh+y,W,H);cam.updateProjectionMatrix();cam.updateMatrixWorld()};
  // ---- targets and passes
  const HF=T.HalfFloatType,rt=()=>{const r=new T.WebGLRenderTarget(4,4,{type:HF,samples:0,depthBuffer:true});r.depthTexture=new T.DepthTexture(4,4,T.UnsignedIntType);return r},one=rt(),mir=new T.WebGLRenderTarget(4,4,{type:HF,depthBuffer:true}),rcam=new T.PerspectiveCamera(),acc=new T.WebGLRenderTarget(4,4,{type:HF,depthBuffer:false}),b1=new T.WebGLRenderTarget(4,4,{type:HF,depthBuffer:false}),b2=b1.clone(),b0=b1.clone();b0.texture.generateMipmaps=true;b0.texture.minFilter=T.LinearMipmapLinearFilter;
  // a depth picture cannot change size once it is in use, so it is replaced together with its target
  const fitRT=(r,w,h)=>{w=Math.max(2,w);h=Math.max(2,h);if(r.width===w&&r.height===h)return;r.depthTexture.dispose();r.dispose();r.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);r.setSize(w,h);prevD=null};
  let live=rt(),prevD=null;const quad=new T.Mesh(new T.PlaneGeometry(2,2)),qs=new T.Scene(),qc=new T.OrthographicCamera(-1,1,1,-1,0,1);qs.add(quad);quad.frustumCulled=false;
  const sm=(u,f,o={})=>new T.ShaderMaterial({uniforms:u,vertexShader:VS,fragmentShader:f,depthTest:false,depthWrite:false,...o});
  const mAdd=sm({t:{value:null}},'varying vec2 vU;uniform sampler2D t;void main(){gl_FragColor=min(texture2D(t,vU),vec4(40.));}',{transparent:true,blending:T.CustomBlending,blendSrc:T.ConstantAlphaFactor,blendDst:T.OneMinusConstantAlphaFactor,blendAlpha:1,toneMapped:false});
  // corner shadows (ambient occlusion) from the depth picture, and sunbeams through the window. Both use random samples that average out over the frames
  const mAcc=sm({t:{value:null},dp:{value:null},pInv:{value:new T.Matrix4()},cw:{value:new T.Matrix4()},px:{value:new T.Vector2()},pj:{value:1},ar:{value:1},sd:{value:0},sv:{value:new T.Vector3()},bc:{value:new T.Color(0,0,0)},ao:{value:1}},`varying vec2 vU;uniform sampler2D t,dp;uniform mat4 pInv,cw;uniform vec2 px;uniform float pj,ar,sd,ao;uniform vec3 sv,bc;
    vec3 vp(vec2 u){vec4 v=pInv*vec4(vec3(u,texture2D(dp,u).r)*2.-1.,1.);return v.xyz/v.w;}
    void main(){vec4 c=min(texture2D(t,vU),vec4(40.));float raw=texture2D(dp,vU).r;vec3 P=vp(vU);float g=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))+sd*.618034);
      if(raw<.99999&&ao>0.){vec3 a=vp(vU+vec2(px.x,0.))-P,b=P-vp(vU-vec2(px.x,0.)),d=vp(vU+vec2(0.,px.y))-P,e=P-vp(vU-vec2(0.,px.y));vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(d.z)<abs(e.z)?d:e));
        float R=mix(.07,.62,fract(g*7.13+sd*.7549+.35)),s=min(R*pj*.5/-P.z,.3),o=0.;for(int i=0;i<8;i++){float f=(float(i)+g)/8.,q=6.2832*(g+float(i)*.381966);vec3 S=vp(vU+vec2(cos(q)/ar,sin(q))*s*f)-P;float l=length(S)+1e-4;o+=max(0.,dot(n,S)/l-.09)*(1.-smoothstep(R*.55,R*1.3,l));}
        float k=clamp(1.-ao*1.75*o/8.,.06,1.);k=mix(k,1.,smoothstep(1.4,2.6,max(c.r,c.g)));c.rgb*=pow(vec3(k),vec3(.88,1.,1.1));}
      if(bc.r>.001&&sv.z<-.05){vec3 o=(cw*vec4(0.,0.,0.,1.)).xyz,w=(cw*vec4(P,1.)).xyz-o;float L=min(length(w),6.5);w=normalize(w);float h=0.;for(int i=0;i<6;i++){vec3 q=o+w*L*(float(i)+g)/6.;float tt=(${(ZB-.1).toFixed(2)}-q.z)/sv.z;vec2 e=(q+sv*tt).xy;h+=step(${WL},e.x)*step(e.x,${WR})*step(${WY},e.y)*step(e.y,${WT})*step(.014,abs(e.y-2.02))*step(q.z,3.);}
        float ph=dot(w,sv);c.rgb+=bc*h*L/6.*(.35+1.1*pow(max(ph,0.),5.));}
      gl_FragColor=c;}`,{transparent:true,blending:T.CustomBlending,blendSrc:T.ConstantAlphaFactor,blendDst:T.OneMinusConstantAlphaFactor,blendAlpha:1,toneMapped:false});
  // while moving: the last picture is carried along with the camera and the new one is mixed in a little at a time, so random samples never show as flashing
  const mTaa=sm({t:{value:null},h:{value:null},dp:{value:null},pd:{value:null},rp:{value:new T.Matrix4()},px:{value:new T.Vector2()},cp:{value:new T.Vector2()},w:{value:1},cl:{value:0},tol:{value:.03}},`varying vec2 vU;uniform sampler2D t,h,dp,pd;uniform mat4 rp;uniform vec2 px,cp;uniform float w,cl,tol;
    float li(float z){return 1.5/(30.-z*29.95);}
    vec4 cr(vec2 u){vec2 s=u/px,c=floor(s-.5)+.5,f=s-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),m=w1+w2;vec2 a=(c-1.)*px,b=(c+w2/m)*px,d=(c+2.)*px;
      vec4 o=texture2D(h,vec2(b.x,a.y))*m.x*w0.y+texture2D(h,vec2(a.x,b.y))*w0.x*m.y+texture2D(h,b)*m.x*m.y+texture2D(h,vec2(d.x,b.y))*w3.x*m.y+texture2D(h,vec2(b.x,d.y))*m.x*w3.y;
      return max(o/(m.x*w0.y+w0.x*m.y+m.x*m.y+w3.x*m.y+m.x*w3.y),0.);}
    void main(){vec4 c=texture2D(t,vU);float z=texture2D(dp,vU).r;vec4 q=rp*vec4(vec3(vU,z)*2.-1.,1.);vec3 p=q.xyz/q.w*.5+.5;float k=w;
      if(p.x<0.||p.x>1.||p.y<0.||p.y>1.)k=1.;
      else{float a=li(clamp(p.z,0.,1.)),e=1e9;for(int i=0;i<5;i++){vec2 o=i==0?vec2(0.):i==1?vec2(cp.x,0.):i==2?vec2(-cp.x,0.):i==3?vec2(0.,cp.y):vec2(0.,-cp.y);e=min(e,abs(li(texture2D(pd,p.xy+o).r)-a));}if(e>tol*a+.012)k=1.;}
      vec4 lo=c,hi=c,s=c;if(cl>.5||k>.99){for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)if(x!=0||y!=0){vec4 n=texture2D(t,vU+vec2(x,y)*cp);lo=min(lo,n);hi=max(hi,n);s+=n;}s/=9.;}
      if(k>.99){gl_FragColor=mix(c,s,.6);return;} // just came into view: a soft first guess instead of grain
      vec4 o=cr(p.xy);if(cl>.5)o=clamp(o,lo,hi);gl_FragColor=mix(o,c,k);}`,{toneMapped:false});
  let shown=acc.clone(),spare=acc.clone(),live2=rt(),cold=1,loose=0;const nowVP=new T.Matrix4(),oldVP=new T.Matrix4();
  function carry(w,cl){const u=mTaa.uniforms;nowVP.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);u.t.value=acc.texture;u.h.value=shown.texture;u.dp.value=live.depthTexture;u.pd.value=prevD||live.depthTexture;u.rp.value.copy(nowVP).invert().premultiply(oldVP);u.px.value.set(1/shown.width,1/shown.height);u.cp.value.set(1/live.width,1/live.height);u.w.value=cold?1:w;u.cl.value=cl?1:0;u.tol.value=loose?1e6:.03;loose=0;cold=0;
    pass(mTaa,spare);[shown,spare]=[spare,shown];mOut.uniforms.tRoom.value=shown.texture;oldVP.copy(nowVP);prevD=live.depthTexture;[live,live2]=[live2,live]}
  function gather(src,w){const u=mAcc.uniforms;u.t.value=src.texture;u.dp.value=src.depthTexture;u.pInv.value.copy(cam.projectionMatrixInverse);u.cw.value.copy(cam.matrixWorld);u.px.value.set(1/src.width,1/src.height);u.pj.value=cam.projectionMatrix.elements[5];u.ar.value=W/H;u.sd.value=frame%1024;u.sv.value.copy(sunV);u.bc.value.copy(sun.color).multiplyScalar(sunOn?sun.intensity*beam:0);mAcc.blendAlpha=w;pass(mAcc,acc)}
  let frame=0,beam=.011;const oakM=scene.children.find(o=>o.material===M.oak),rugM=scene.children.find(o=>o.material===M.rug);
  function mirror(){ // the room upside down, for the polished floor
    if(!fl.rOn.value)return;const p=cam.position,f=new T.Vector3();cam.getWorldDirection(f);rcam.fov=Math.min(100,cur.fov*1.12);rcam.aspect=W/H;rcam.near=.05;rcam.far=30;rcam.position.set(p.x,-p.y,p.z);rcam.up.set(0,1,0);rcam.lookAt(p.x+f.x,-p.y-f.y,p.z+f.z);rcam.updateProjectionMatrix();rcam.updateMatrixWorld();
    fl.tM.value.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);oakM.visible=rugM.visible=false;const on=fl.rOn.value;fl.rOn.value=0;fl.tR.value=null;R.setRenderTarget(mir);R.render(scene,rcam);oakM.visible=rugM.visible=true;fl.rOn.value=on;fl.tR.value=mir.texture}
  const mBr=sm({t:{value:null},d:{value:new T.Vector2()},c:{value:0}},'varying vec2 vU;uniform sampler2D t;uniform vec2 d;uniform float c;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-10;i<=10;i++){float k=exp(-float(i*i)/34.);vec3 v=texture2D(t,vU+d*float(i)).rgb;s+=k*max(v-c,0.);w+=k;}gl_FragColor=vec4(min(s/w,vec3(6.)),1.);}',{toneMapped:false});
  const px=new T.DataTexture(new Uint8Array([0,0,0,255]),1,1);px.needsUpdate=true;
  const mOut=sm({tRoom:{value:acc.texture},tBloom:{value:b1.texture},tCity:{value:px},tNight:{value:px},pInv:{value:new T.Matrix4()},cam:{value:new T.Matrix4()},sunDir:{value:new T.Vector3(0,.4,-1)},moonDir:{value:new T.Vector3(.12,.26,-1).normalize()},time:{value:0},cloud:{value:.4},rain:{value:0},snow:{value:0},fog:{value:0},wind:{value:5},expo:{value:1},ratio:{value:1},hasCity:{value:0},aa:{value:0},cold:{value:0},px:{value:new T.Vector2()},eye:{value:new T.Vector3()}},FS);
  const pass=(m,t)=>{quad.material=m;R.setRenderTarget(t);R.autoClear=false;R.render(qs,qc);R.autoClear=true};
  let dpr=1;function resize(){const r=canvas.parentElement.getBoundingClientRect(),w=Math.max(2,Math.round(r.width)),h=Math.max(2,Math.round(r.height));if(w===W&&h===H)return;W=w;H=h;dpr=Math.min(devicePixelRatio||1,phone?2:1.75,Math.sqrt(3.4e6/(W*H)));R.setPixelRatio(dpr);R.setSize(W,H,false);const a=Math.round(W*dpr),b=Math.round(H*dpr);fitRT(one,a,b);acc.setSize(a,b);shown.setSize(a,b);spare.setSize(a,b);cold=1;for(const l of[live,live2])fitRT(l,Math.round(a*ql),Math.round(b*ql));mir.setSize(Math.round(a*.4),Math.round(b*.4));mOut.uniforms.px.value.set(1/a,1/b);b1.setSize(a>>3,b>>3);b2.setSize(a>>3,b>>3);b0.setSize(a>>1,b>>1);mOut.uniforms.ratio.value=W/H;aim();all()}
  function bloom(){mAdd.blendAlpha=1;mAdd.uniforms.t.value=shown.texture;pass(mAdd,b0);mBr.uniforms.c.value=1.1;mBr.uniforms.t.value=b0.texture;mBr.uniforms.d.value.set(1/b1.width,0);pass(mBr,b2);mBr.uniforms.c.value=0;mBr.uniforms.t.value=b2.texture;mBr.uniforms.d.value.set(0,1/b1.height);pass(mBr,b1)}
  // ---- weather outside, and how it lights the room
  let strip=5,city='',season='bare';const cityT={};
  const getCity=n=>cityT[n]||=tl.load(base+'v-'+n+'.jpg',()=>stir(),undefined,()=>{});
  function setSky(s){ // {el,az (degrees), cloud,rain,snow,fog 0..1, wind mph, ground:'bare'|'green'|'snow'}
    const e=s.el*Math.PI/180,a=s.az*Math.PI/180,u=mOut.uniforms;sunV.set(-Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e));u.sunDir.value.copy(sunV);for(const k of['cloud','rain','snow','fog','wind','cold'])u[k].value=s[k]||0;
    const c=getCity(s.ground||'bare'),n=getCity('night');for(const t of[c,n]){t.colorSpace=T.SRGBColorSpace;t.anisotropy=4}u.tCity.value=c;u.tNight.value=n;u.hasCity.value=1;
    const day=clamp((s.el+7)/22,0,1),cl=s.cloud||0,dusk=Math.exp(-Math.pow((s.el-2)/7,2));sunOn=s.el>1&&sunV.z<-.05&&cl<.8;
    Lw.color.setRGB(mix(.82,1,cl*.6)+dusk*.25,.9-dusk*.1,.99-dusk*.36);Lw.intensity=day*(11-2.5*cl)+.04;Lc.intensity=mix(10,6.4,day);Ls.intensity=mix(6.5,5.6,day);strip=mix(5.8,4.8,day);La.intensity=Lb.intensity=strip*dim;fill.intensity=mix(.42,.6,day);M.curtain.emissive.copy(Lw.color);M.curtain.emissiveIntensity=day*(.62-.2*cl)+.004;fl.sk.value.setRGB(.55*day+.01,.6*day+.012,.66*day+.02);sun.intensity=sunOn?clamp(s.el/12,.15,1)*(1-cl)*5.2:0;sun.color.setRGB(1,mix(.62,.93,clamp(s.el/22,0,1)),mix(.32,.8,clamp(s.el/22,0,1)));
    envWin.color.setRGB(3.4*day*(1-.2*cl)+.05,3.7*day+.06,4*day+.1);envRT?.dispose();envRT=pm.fromScene(env,.035);scene.environment=envRT.texture;scene.environmentIntensity=.42;u.expo.value=mix(1.06,.98,day);lit=1;stir();
  }
  // ---- loop
  let spread=true,moving=false,ql=phone?.8:1,sc0=0,run=false,raf=0,last=0,k=-1,awake=1,lit=1,lastSky=0,slow=0,MAXK=phone?96:128;const t0=performance.now();
  let again=1;const stir=()=>{again=1;awake=1;if(run&&!raf)raf=requestAnimationFrame(tick)};
  // get every shader ready in the background first, so the page never freezes
  let warm=0;async function prep(){
    await Promise.race([Promise.all(maps),new Promise(r=>setTimeout(r,4000))]);const g=new T.PlaneGeometry(.01,.01),tmp=[gm(px),gm(px,1),std({map:px,side:T.DoubleSide}),std({metalness:1})].map(m=>{const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;scene.add(o);return o}),ps=[];
    try{R.setRenderTarget(live);ps.push(R.compileAsync(scene,cam));for(const m of[mAcc,mAdd,mBr,mTaa,mOut]){quad.material=m;R.setRenderTarget(m===mOut?null:b1);ps.push(R.compileAsync(qs,qc))}R.setRenderTarget(null);await Promise.race([Promise.all(ps),new Promise(r=>setTimeout(r,45000))])}catch(e){console.warn(e)}
    for(const o of tmp)scene.remove(o);warm=2;opt.onReady?.();stir();
  }
  function tick(now){
    raf=0;if(!run||warm<2)return;raf=requestAnimationFrame(tick);if(document.hidden)return;const gap=now-last,dt=Math.min(.05,gap/1000||.016);last=now;if(moving&&gap<400){slow=slow*.9+gap*.1;if(slow>34&&ql>.45&&++sc0>25){ql*=.8;sc0=0;slow=20;loose=1;for(const l of[live,live2])fitRT(l,Math.round(W*dpr*ql),Math.round(H*dpr*ql))}}let mv=false,gv=false;
    if(awake){const e=still?1:1-Math.exp(-dt*5.2),e2=still?1:1-Math.exp(-dt*9);cur.p.lerp(goal.p,e);cur.l.lerp(goal.l,e);cur.fov+=(goal.fov-cur.fov)*e;sh+=(tsh-sh)*e;shx+=(tshx-shx)*e;if(dim!==tdim){dim=Math.abs(tdim-dim)<.01?tdim:mix(dim,tdim,still?1:e);La.intensity=Lb.intensity=strip*dim;mv=true}yaw+=(tyaw-yaw)*e2;pitch+=(tpitch-pitch)*e2;
      if(cur.p.distanceTo(goal.p)+cur.l.distanceTo(goal.l)>.0025||Math.abs(goal.fov-cur.fov)>.03||Math.abs(tsh-sh)>.4||Math.abs(tshx-shx)>.4||Math.abs(tyaw-yaw)+Math.abs(tpitch-pitch)>.0008)mv=true;
      for(const it of items.values()){const n=it.n;if(!n)continue;const d=n.p.distanceTo(n.tp)+Math.abs(n.tr-n.r);if(d>.0015){n.p.lerp(n.tp,e2);n.r+=(n.tr-n.r)*e2;sync(n);mv=gv=true;lit=2}else if(d>0){n.p.copy(n.tp);n.r=n.tr;sync(n)}}
      camSet();if(!mv&&!drag)awake=0}
    moving=mv;let fresh=false;
    const jx=i=>jit((hal(i,2)-.5)/dpr,(hal(i,3)-.5)/dpr);
    if(mv||cold){if(lit||spread){lights(-1);lit=Math.max(0,lit-1);spread=false}frame++;jx(frame%8+1);fl.sd.value=frame%512;if(frame&1||!fl.tR.value)mirror();R.setRenderTarget(live);R.render(scene,cam);gather(live,1);jit(0,0);carry(clamp(1-Math.exp(-dt*(gv?10:8)),.06,.2),gv);k=again=0;fresh=true}
    else{if(again&&(k===0||k>=16)){k=again=0}
      if(k<(still?24:MAXK)){lights(k);spread=true;jx(k+1);frame++;fl.sd.value=frame%512;if(k%3===0)mirror();R.setRenderTarget(one);R.render(scene,cam);gather(one,1/(k+1));k++;fresh=true;jit(0,0);prevD=one.depthTexture;if(k>3){mAdd.blendAlpha=k>=(still?24:MAXK)?1:Math.min(.16,k*.012);mAdd.uniforms.t.value=acc.texture;pass(mAdd,shown)}if(k===MAXK)lit=1}}
    if(fresh&&(mv||k<2||k%4===0))bloom();
    const sky=now-lastSky>(mOut.uniforms.rain.value||mOut.uniforms.snow.value?(phone?32:15):90);if(fresh||sky&&!opt.reduced){lastSky=now;const u=mOut.uniforms;u.time.value=opt.reduced?3:(now-t0)/1000;u.pInv.value.copy(cam.projectionMatrixInverse);u.cam.value.copy(cam.matrixWorld);u.eye.value.copy(cam.position);u.aa.value=0;pass(mOut,null)}
    R.info.reset();
  }
  // ---- touch
  let drag=null,home=0;const free=()=>['home','today','window'].includes(view.t);const ray=new T.Raycaster(),pts=new Map();let pinch=0,z0=1;
  const winAt=()=>{const o=ray.ray.origin,d=ray.ray.direction,t=(ZB-o.z)/d.z,x=o.x+d.x*t,y=o.y+d.y*t;return t>0&&x>WL&&x<WR&&y>WY&&y<WT};
  const hit=(x,y)=>{const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2),cam);const l=ray.intersectObjects(back3.visible?[...root.children,back3]:root.children,true);for(const h of l){let o=h.object;while(o&&!o.userData.id)o=o.parent;if(o)return{id:o.userData.id,on:!!stand.get(o.userData.id)&&(o===stand.get(o.userData.id)||o.parent===stand.get(o.userData.id))}}return free()&&winAt()?{win:1}:null};
  const count=()=>(order[view.t]||[]).length,snapTo=f=>{focus=clamp(Math.round(f),0,Math.max(0,count()-1));aim();all();opt.onFocus?.((order[view.t]||[])[focus]||null,focus,count())};
  canvas.addEventListener('pointerdown',e=>{pts.set(e.pointerId,[e.clientX,e.clientY]);try{canvas.setPointerCapture(e.pointerId)}catch(x){}if(pts.size===2){const[a,b]=[...pts.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);z0=zoom;drag=null;return}drag={x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,f:focus,t:performance.now(),v:0,m:0,a:tyaw,b:tpitch,s:spin};stir()});
  canvas.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,[e.clientX,e.clientY]);if(pts.size===2&&pinch){const[a,b]=[...pts.values()];zoom=clamp(z0*Math.hypot(a[0]-b[0],a[1]-b[1])/pinch,.8,2.6);aim();stir();return}if(!drag)return;const dx=e.clientX-drag.sx,dy=e.clientY-drag.sy;drag.m=Math.max(drag.m,Math.hypot(dx,dy));const now=performance.now();drag.v=mix(drag.v,(e.clientX-drag.x)/Math.max(1,now-drag.t),.5);drag.x=e.clientX;drag.t=now;if(drag.m<7)return;if(!drag.go){drag.go=1;drag.sx=e.clientX;drag.sy=e.clientY;return} // start from here, without a jump
    if(pulled){spin=drag.s+dx*.011;place(pulled);lit=1}else if(free()){const w=view.t==='home'?1:.4;tyaw=clamp(drag.a-dx*.0042,-1.15*w,1.15*w);tpitch=clamp(drag.b+dy*.003,-.5*w,.45*w)}
    else{const sl=RAILS[view.t]?1:1;focus=clamp(drag.f-dx/88*sl,-.35,count()-.65);aim();for(const id of order[view.t]||[])place(id);lit=1}stir()});
  const up=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=0;if(!drag)return;const d=drag;drag=null;stir();
    if(d.m<7&&e.type==='pointerup'){const h=hit(e.clientX,e.clientY);if(pulled){if(!h||h.id!==pulled)opt.onTap?.(null)}else opt.onTap?.(h);return}
    if(pulled||free()){if(view.t==='today'){clearTimeout(home);home=setTimeout(()=>{if(!drag&&view.t==='today'){tyaw=tpitch=0;stir()}},2500)}return}snapTo(focus-clamp(d.v*1.6,-2,2))};
  canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);
  canvas.addEventListener('wheel',e=>{e.preventDefault();if(free()||pulled){zoom=clamp(zoom*(1-e.deltaY*.0012),.8,2.6);aim();stir()}else snapTo(focus+Math.sign(e.deltaY||e.deltaX))},{passive:false});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();run=false;opt.onError?.(new Error('context'))});
  const api={
    setItems,setSky,resize,
    setOutfit(l){if(l.join()===want.join())return;want=[...l];dressStand()},
    setInset(b,t=0,l=0){if(Math.abs(b-inset)<1&&Math.abs(t-top)<1&&Math.abs(l-left)<1)return;inset=b;top=t;left=l;aim();if(pulled)place(pulled);stir()},
    go(t,f){pulled=null;spin=0;zoom=1;tyaw=tpitch=0;view={t};focus=0;if(f){const i=(order[t]||[]).indexOf(f);if(i>=0)focus=i}slots=shelfSlots();aim();all();opt.onFocus?.((order[t]||[])[focus]||null,focus,count())},
    step(n){snapTo(focus+n)},zone:id=>items.get(id)?.z,view:()=>view.t,ready:id=>!!items.get(id)?.s,
    pull(id){if(id){const z=items.get(id)?.z;if(!z)return;if(view.t!==z)api.go(z,id)}pulled=id;spin=0;aim();if(id&&!still)spin=0;all()},
    start(){if(run)return;run=true;last=performance.now();resize();if(!warm){warm=1;prep()}stir()},ready2:()=>warm===2,stop(){run=false;cancelAnimationFrame(raf);raf=0},
    intro(){cur.p.set(0,1.55,3.5);cur.l.set(0,1.3,-2.5);cur.fov=74},
    test(o){Object.assign(opt,o);MAXK=o.maxk||MAXK;if(o.ql){ql=o.ql;loose=1;for(const l of[live,live2])fitRT(l,Math.round(W*dpr*ql),Math.round(H*dpr*ql))}stir()},info:()=>({k,tri:R.info.render.triangles,calls:R.info.render.calls,W,H,dpr,n:[...items.values()].filter(e=>e.s).length}),_:{scene,cam,items,M,lights:{Lc,Lw,La,Lb,sun,hemi},mOut,R}
  };
  setSky({el:20,az:180,cloud:.3});new ResizeObserver(()=>{if(run){resize();stir()}}).observe(canvas.parentElement);return api;
}
