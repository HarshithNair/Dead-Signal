import {MAP,CELL,W,H,props,lights,panel,intel,exit,at} from './map.js';
const PI=Math.PI;
const C={wall:[.52,.54,.48],wood:[.38,.28,.19],metal:[.30,.33,.32],dark:[.11,.14,.13],skin:[.66,.49,.35],cloth:[.28,.34,.26],cream:[.71,.70,.60],yellow:[.72,.55,.18],rust:[.41,.25,.14]};
const vs=`#version 300 es
precision highp float;
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in float aM;
uniform vec3 camera,right,up,forward;uniform vec2 scale;out vec3 pos,nor,col;flat out int mat;out float depth;
void main(){vec3 p=aP-camera;float z=dot(p,forward);gl_Position=vec4(dot(p,right)*scale.x,dot(p,up)*scale.y,1.001*z-.071,z);pos=aP;nor=aN;col=aC;mat=int(aM+.5);depth=z;}`;
const fs=`#version 300 es
precision highp float;
in vec3 pos,nor,col;flat in int mat;in float depth;
uniform vec3 camera,forward,lp[8],lc[8];uniform int count;uniform float torch,flash,time,weapon;
uniform sampler2D mirrorTex,hdrEnvironment;uniform vec2 resolution;uniform float reflectionPass,reflectionOn;uniform int shadowCount;uniform vec4 shadowBodies[18];
out vec4 pixel;
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return noise(p)*.56+noise(p*2.13)*.28+noise(p*4.1)*.11+noise(p*8.3)*.05;}
// Cook-Torrance microfacet BRDF and mipmapped environment lighting.
vec3 envSample(vec3 dir,float lod){return textureLod(hdrEnvironment,vec2(atan(dir.z,dir.x)/6.2831853+.5,asin(clamp(dir.y,-1.,1.))/3.14159265+.5),lod).rgb;}
vec3 fresnel(vec3 f0,float cosTheta){return f0+(1.-f0)*pow(1.-clamp(cosTheta,0.,1.),5.);}
vec3 brdf(vec3 n,vec3 V,vec3 L,vec3 b,float rough,float metal){
 vec3 H=normalize(V+L);float nv=max(.001,dot(n,V)),nl=max(0.,dot(n,L)),nh=max(0.,dot(n,H)),vh=max(0.,dot(V,H));
 float a=rough*rough,a2=a*a,den=nh*nh*(a2-1.)+1.,D=a2/max(3.14159265*den*den,.00001);
 float k=(rough+1.)*(rough+1.)*.125,G=(nv/(nv*(1.-k)+k))*(nl/(nl*(1.-k)+k));
 vec3 F=fresnel(mix(vec3(.04),b,metal),vh);
 return ((1.-F)*(1.-metal)*b*.3183099+F*D*G/max(4.*nv*nl,.001))*nl;
}
void main(){vec3 p=pos,n=normalize(nor),b=col;if(reflectionPass>.5 && p.y<.045)discard;if(dot(n,camera-p)<0.)n=-n;float g=hash(floor(p*140.)),st=fb(p*1.5),sm=fb(p*12.),d=length(p-camera);
if(mat==1){float dirt=fb(p*vec3(2.,.48,2.));b*=.70+st*.45-sm*.12-(1.-smoothstep(0.,1.3,p.y))*.26;b=mix(b,b*vec3(.49,.56,.38),smoothstep(.53,.7,fb(p*4.))*.65);b*=.83+.35*dirt;}
if(mat==2){vec2 q=p.xz*2.05,f=fract(q);float seam=1.-smoothstep(.014,.032,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=.61+hash(vec3(floor(q),7))*.31+sm*.18;b=mix(b,vec3(.10,.13,.11),seam*.79);b*=1.-(1.-smoothstep(.005,.025,abs(noise(p*4.3)-.51)))*smoothstep(.55,.74,st)*.58;}
if(mat==3){b*=.53+fb(p*vec3(2.,22.,27.))*.84;b*=1.-smoothstep(.46,.49,abs(fract((p.y+p.z)*4.)-.5))*.23;}
if(mat==4){b*=.53+sm*.55;b=mix(b,vec3(.36,.20,.09),smoothstep(.6,.73,st)*.68);}
if(mat==5){b*=.76+sm*.28+sin(p.x*160.)*sin(p.y*160.)*.024;b*=1.-smoothstep(.57,.73,st)*.36;}
if(mat==6){b*=.74+sm*.37;b=mix(b,vec3(.30,.29,.22),smoothstep(.58,.74,st)*.48);}
if(mat==7){pixel=vec4(b,1.);return;}
if(mat==8){b*=.53+sm*.35+g*.11;}
// World-space weathering: scratches, oxidation, porous plaster and uneven sheen.
float scrape=1.-smoothstep(.015,.075,abs(noise(p*vec3(7.,115.,47.))-.5));
float patina=smoothstep(.54,.76,st),wear=scrape*smoothstep(.47,.72,sm),wet=smoothstep(.43,.71,fb(p*2.8));
if(mat==4){b=mix(b,b*1.40,wear*.28);b=mix(b,b*vec3(.83,.62,.39),patina*.42);}
if(mat==1)b*=.87+.17*noise(p*45.)+.13*sm;
if(mat==2)b*=1.-wet*.13;
// Height-derived normal mapping with fine abrasion and irregular roughness.
float height=sm*.58+noise(p*38.)*.30+wear*(mat==4?.11:.03);
vec3 px=dFdx(p),py=dFdy(p),rx=cross(py,n),ry=cross(n,px);
float det=dot(px,rx);vec3 grad=(rx*dFdx(height)+ry*dFdy(height))/max(abs(det),.00002);
n=normalize(n-grad*sign(det)*(mat==4?.008:mat==2?.018:.025));
float rough=clamp((mat==4?.30:mat==2?.36:mat==6?.57:mat==5?.85:.70)+(sm-.5)*.38+(mat==4?patina*.32-wear*.16:mat==2?-wet*.19:0.),.12,.97);
float metal=mat==4?mix(.78,.12,patina):0.;
vec3 V=normalize(camera-p),R=reflect(-V,n);
vec3 env=envSample(R,rough*5.);
float ao=1.;
if(p.y<.22 && weapon<.5){for(int i=0;i<18;i++){if(i>=shadowCount)break;vec4 o=shadowBodies[i];float r=length((p.xz-o.xy)/max(o.z,.12));ao*=1.-.52*exp(-r*r*1.7)*o.w;}}
if(mat==1)ao*=.58+.42*smoothstep(0.,.43,p.y);
float edge=min(fract(p.x/1.65),1.-fract(p.x/1.65));float edge2=min(fract(p.z/1.65),1.-fract(p.z/1.65));if(mat==2)ao*=.84+.16*smoothstep(0.,.12,min(edge,edge2));
// Diffuse indirect irradiance and local first-bounce approximation.
vec3 F=fresnel(mix(vec3(.04),b,metal),max(0.,dot(n,V)));
vec3 irradiance=envSample(n,6.)*vec3(.34,.40,.36)+vec3(.11,.14,.12);
vec3 color=(b*(1.-metal)*(1.-F)*irradiance+env*F*(1.-rough*.67)*.38)*ao;
for(int i=0;i<8;i++){if(i>=count)break;vec3 v=lp[i]-p;float r=length(v);vec3 L=v/max(r,.01);float flick=.91+.09*sin(time*8.7+float(i)*11.);vec3 radiance=lc[i]*flick/(1.+r*r*.16);
 color+=radiance*brdf(n,V,L,b,rough,metal)*3.2*ao;
 // Broad, color-tinted bounce from the floor and neighboring surfaces.
 float bounce=(.09+.09*max(0.,-n.y))/(1.+r*r*.09);
 color+=lc[i]*b*(1.-metal)*bounce*vec3(.72,.85,.65)*ao;
 if(mat==6)color+=b*radiance*vec3(.48,.16,.085)*pow(max(0.,dot(-n,L)),1.6)*.55;
}
vec3 v=p-camera;vec3 ray=normalize(v);float cone=smoothstep(.78,.966,dot(ray,forward));
color+=vec3(.82,.95,.86)*cone*torch*brdf(n,V,-ray,b,rough,metal)*4.8/(1.+d*d*.025);
color+=vec3(1.,.6,.16)*flash*brdf(n,V,-ray,b,rough,metal)*3.6/(1.+d*d*.13);
if(weapon>.5)color+=b*vec3(.26,.30,.27)+env*F*.12;
if(mat==2&&reflectionOn>.5&&reflectionPass<.5&&weapon<.5&&p.y<.05){vec2 uv=gl_FragCoord.xy/resolution;vec2 shift=vec2(noise(p*21.)-.5,noise(p*23.+8.)-.5)*(.003+rough*.012);vec3 refl=texture(mirrorTex,clamp(uv+shift,.002,.998)).rgb;float fresnel=pow(1.-max(.0,dot(V,normalize(n))),3.);float wet=smoothstep(.35,.63,st);color=mix(color,refl,(.06+.20*fresnel)*wet*(1.-rough*.55));}
float haze=1.-exp(-max(0.,depth)*.026);vec3 fog=vec3(.057,.075,.065);color=mix(color,fog,clamp(haze,0.,.8));
// Integrate scattering along the visible eye ray; light shafts stop at opaque surfaces.
if(reflectionPass<.5&&weapon<.5){
 float path=min(d,24.),stepSize=path/5.,integral=0.;
 for(int k=0;k<5;k++){
  float travel=(float(k)+.5)*stepSize;vec3 samplePos=camera+ray*travel;
  float density=.58+.42*noise(samplePos*.72+vec3(0,time*.045,0));
  integral+=density*exp(-travel*.13)*stepSize;
 }
 color+=vec3(.17,.22,.18)*pow(cone,2.5)*torch*integral*.064;
 for(int i=0;i<4;i++){if(i>=count)break;float t=clamp(dot(lp[i]-camera,ray),0.,d);float a=length(camera+ray*t-lp[i]);
  float reach=1.-exp(-t*.27),density=.68+.32*noise(camera+ray*t*.8);
  color+=lc[i]*exp(-a*a*.65)*reach*density*.042;
 }
}
color=color/(1.+max(color-.65,0.)*.55);color=pow(max(color,0.),vec3(.84))*(.96+g*.07);if(weapon>.5){float lum=dot(color,vec3(.2126,.7152,.0722));color=mix(vec3(lum),color,.88);color=mix(color*vec3(.91,1.035,1.02),color*vec3(1.055,1.015,.93),smoothstep(.2,.78,lum));color=(color-.18)*1.07+.18;}
pixel=vec4(max(color,0.),1.);} `;
function compile(g,type,s){let sh=g.createShader(type);g.shaderSource(sh,s);g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh));return sh}
function link(g){let p=g.createProgram();g.attachShader(p,compile(g,g.VERTEX_SHADER,vs));g.attachShader(p,compile(g,g.FRAGMENT_SHADER,fs));g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));return p}
const mul=(c,n)=>c.map(x=>x*n),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)};
class Mesh{
 constructor(){this.a=[];this.tf=null}
 v(p,n,c,m){if(this.tf){p=this.tf(p,false);n=this.tf(n,true)}this.a.push(...p,...n,...c,m)}
 tri(a,b,c,col,m=0,ns){let n=norm(cross(sub(b,a),sub(c,a)));this.v(a,ns?.[0]||n,col,m);this.v(b,ns?.[1]||n,col,m);this.v(c,ns?.[2]||n,col,m)}
 quad(a,b,c,d,col,m=0){this.tri(a,b,c,col,m);this.tri(a,c,d,col,m)}
 box(x,y,z,w,h,d,col,m=0,rot=0){let co=Math.cos(rot),si=Math.sin(rot),pt=(a,b,c)=>[x+a*co+c*si,y+b,z-a*si+c*co];// Inset face polygons, twelve chamfer faces and eight corner caps.
 let min=Math.min(w,h,d);
 if(min>=.045&&m!==7&&m!==8){
  let outer=[w/2,h/2,d/2],r=Math.min(m===5?.065:m===4?.021:.04,min*(m===5?.22:.14)),inner=outer.map(v=>v-r);
  const facet=(points,normal,tint=1)=>{
   let n=[normal[0]*co+normal[2]*si,normal[1],-normal[0]*si+normal[2]*co],q=points.map(v=>pt(...v));
   if(cross(sub(q[1],q[0]),sub(q[2],q[0])).reduce((a,v,i)=>a+v*n[i],0)<0)q.reverse();
   if(q.length===4)this.quad(...q,mul(col,tint),m);else this.tri(...q,mul(col,tint),m);
  };
  const axes=[0,1,2];
  for(let a of axes){let [b,c]=axes.filter(i=>i!==a);
   for(let sign of [-1,1]){
    let normal=[0,0,0];normal[a]=sign;
    facet([[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{let q=[0,0,0];q[a]=sign*outer[a];q[b]=u*inner[b];q[c]=v*inner[c];return q}),normal,a===1?(sign>0?1.04:.79):a===0?.95:1);
   }
   for(let sb of [-1,1])for(let sc of [-1,1]){
    let n=[0,0,0];n[b]=sb;n[c]=sc;
    facet([[-1,0],[1,0],[1,1],[-1,1]].map(([u,v])=>{let q=[0,0,0];q[a]=u*inner[a];q[b]=sb*(v?inner[b]:outer[b]);q[c]=sc*(v?outer[c]:inner[c]);return q}),n,1.035);
   }
  }
  for(let a of [-1,1])for(let b of [-1,1])for(let c of [-1,1]){
   let signs=[a,b,c];facet(axes.map(i=>axes.map(j=>signs[j]*(j===i?outer[j]:inner[j]))),signs,1.025);
  }
  return;
 }
 let a=pt(-w/2,-h/2,-d/2),b=pt(w/2,-h/2,-d/2),c=pt(w/2,h/2,-d/2),e=pt(-w/2,h/2,-d/2),f=pt(-w/2,-h/2,d/2),g=pt(w/2,-h/2,d/2),i=pt(w/2,h/2,d/2),j=pt(-w/2,h/2,d/2);this.quad(b,a,e,c,col,m);this.quad(f,g,i,j,col,m);this.quad(a,f,j,e,mul(col,.93),m);this.quad(g,b,c,i,mul(col,.93),m);this.quad(e,j,i,c,mul(col,1.04),m);this.quad(a,b,g,f,mul(col,.72),m)}
 ell(x,y,z,rx,ry,rz,col,m=0,rows=6,cols=10,rot=0){const pt=(a,b)=>{let nx=Math.sin(a)*Math.cos(b),ny=Math.cos(a),nz=Math.sin(a)*Math.sin(b),Y=ny*ry,Z=nz*rz,c=Math.cos(rot),s=Math.sin(rot);return {p:[x+nx*rx,y+Y*c-Z*s,z+Y*s+Z*c],n:[nx,ny*c-nz*s,ny*s+nz*c]}};for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){let a=pt(i*PI/rows,j*PI*2/cols),b=pt((i+1)*PI/rows,j*PI*2/cols),c=pt((i+1)*PI/rows,(j+1)*PI*2/cols),d=pt(i*PI/rows,(j+1)*PI*2/cols);this.tri(a.p,b.p,c.p,col,m,[a.n,b.n,c.n]);this.tri(a.p,c.p,d.p,col,m,[a.n,c.n,d.n])}}
 tube(a,b,r1,r2,col,m=4,sides=9){let v=norm(sub(b,a)),u=norm(cross(v,Math.abs(v[1])>.8?[1,0,0]:[0,1,0])),q=cross(v,u),pt=(p,r,t)=>p.map((x,i)=>x+r*(Math.cos(t)*u[i]+Math.sin(t)*q[i]));for(let i=0;i<sides;i++){let t=i*2*PI/sides,k=(i+1)*2*PI/sides,p=pt(a,r1,t),n=pt(a,r1,k),s=pt(b,r2,k),e=pt(b,r2,t);this.quad(p,n,s,e,col,m);this.tri(a,n,p,col,m);this.tri(b,e,s,col,m)}}
}
const rand=(seed)=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
function roomMesh(){let m=new Mesh(),r=rand(982);
for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++)if(!MAP[z][x]){let x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL,p=at(x,z),hall=x>12&&x<18;
 m.quad([x0,0,z1],[x1,0,z1],[x1,0,z0],[x0,0,z0],mul(hall?[.39,.42,.37]:z<9?[.40,.37,.30]:[.36,.39,.34],.9+r()*.19),hall?2:3);m.quad([x0,3.25,z0],[x1,3.25,z0],[x1,3.25,z1],[x0,3.25,z1],[.29,.31,.27],1);
 for(let [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]])if(MAP[z+dz]?.[x+dx]){let xx=p.x+dx*CELL/2,zz=p.z+dz*CELL/2,co=dx?0:1,si=dx?1:0,pt=(a,y,o=0)=>[xx+a*co-dx*o,y,zz+a*si-dz*o],color=hall?[.56,.58,.51]:z<9?[.60,.57,.47]:[.53,.56,.49];let border=x===1||x===W-2||z===1||z===H-2,window=border&&(x+z)%5===0&&((dx&&((x===1&&dx<0)||(x===W-2&&dx>0)))||(dz&&((z===1&&dz<0)||(z===H-2&&dz>0))));
 if(window){m.quad(pt(-CELL/2,0),pt(CELL/2,0),pt(CELL/2,1.12),pt(-CELL/2,1.12),color,1);m.quad(pt(-CELL/2,2.68),pt(CELL/2,2.68),pt(CELL/2,3.25),pt(-CELL/2,3.25),color,1);m.quad(pt(-.82,1.12,.02),pt(.82,1.12,.02),pt(.82,2.68,.02),pt(-.82,2.68,.02),[.25,.40,.41],8);for(let a of [-.73,0,.73]){let b=pt(a,1.90,.07);m.box(...b,dx?.05:.065,1.58,dz?.05:.065,C.dark,4)}for(let y of [1.15,1.9,2.65]){let a=pt(0,y,.065);m.box(...a,dx?.06:1.58,.065,dz?.06:1.58,C.dark,4)}for(let j=0;j<3;j++){let a=pt(0,1.35+j*.44,.12);m.box(...a,dx?.08:1.55,.15,dz?.08:1.55,C.wood,3)}}
 else{m.quad(pt(-CELL/2,0),pt(CELL/2,0),pt(CELL/2,3.25),pt(-CELL/2,3.25),mul(color,.92+r()*.14),1);m.quad(pt(-CELL/2,.14,.012),pt(CELL/2,.14,.012),pt(CELL/2,1.02,.012),pt(-CELL/2,1.02,.012),hall?[.23,.34,.30]:[.35,.37,.29],1);let a=pt(0,.10,.028);m.box(...a,dx?.08:CELL,.19,dz?.08:CELL,[.19,.21,.17],3);a=pt(0,1.04,.028);m.box(...a,dx?.045:CELL,.047,dz?.045:CELL,C.dark,4)}
 if((x+z)%8===0&&!window){let a=pt(0,2.05,.04);m.box(...a,dx?.06:.46,.65,dz?.06:.46,C.wood,3);let b=pt(0,2.05,.08);m.box(...b,dx?.03:.37,.54,dz?.03:.37,[.28,.31,.25],5)}
 }
 if(r()<.28){let a=p.x+(r()-.5)*.8,b=p.z+(r()-.5)*.8;for(let j=0;j<4;j++)m.box(a+(r()-.5)*.55,.025+j*.01,b+(r()-.5)*.55,.10+r()*.24,.02+r()*.035,.12+r()*.28,mul([.40,.37,.31],.62+r()*.5),8,r()*6.28)}
 if(r()<.06)m.box(p.x,.017,p.z,.4+r(),.02,.23+r()*.4,[.16,.20,.15],8,r()*PI);
 if(hall&&z%3===0)m.box(p.x,3.08,p.z,1.48,.22,.13,C.dark,4);
}
for(let z=2;z<23;z+=2)for(let x of [13,17]){let p=at(x,z);m.tube([p.x,2.94,p.z-CELL],[p.x,2.94,p.z+CELL],.072,.072,C.rust,4);m.box(p.x,3.12,p.z,.24,.09,.18,C.metal,4)}
for(let p of lights){m.box(p.x,3.13,p.z,1.24,.16,.26,C.dark,4);m.box(p.x,3.038,p.z,1.10,.045,.13,p.color,7);m.box(p.x,3.01,p.z-.1,1.23,.045,.025,C.metal,4)}
for(let p of props)furniture(m,p,r);
for(let z of [5,11,19])for(let x of [12,18]){let p=at(x,z);for(let f of [-1,1])m.box(p.x,1.57,p.z+f*CELL*.5,.34,3.14,.11,C.wood,3);m.box(p.x,2.77,p.z,.35,.15,CELL,C.wood,3)}
let ep=exit;m.box(ep.x,1.38,ep.z+.74,2.33,2.76,.16,C.dark,4);for(let x of [-.59,.59]){m.box(ep.x+x,1.42,ep.z+.63,1.08,2.56,.07,[.31,.36,.32],4);m.box(ep.x+x,1.21,ep.z+.56,.7,.065,.07,C.yellow,4)}m.box(ep.x,2.94,ep.z+.6,1.9,.39,.14,C.dark,4);lettering(m,ep.x,2.94,ep.z+.51,'EXIT',.09,[.49,.88,.51]);
let pn=panel;m.box(pn.x,1.10,pn.z,.6,1.3,.4,C.dark,4);m.box(pn.x,1.17,pn.z-.22,.51,.63,.045,[.33,.40,.35],4);lettering(m,pn.x,1.45,pn.z-.25,'POWER',.045,[.9,.72,.35]);m.tube([pn.x-.21,1.76,pn.z],[pn.x-.21,3.04,pn.z],.045,.045,C.dark);
m.box(intel.x,.045,intel.z,.40,.07,.28,C.cream,3);
for(let [x,z,txt]of [[15,2,'SECTOR A'],[14,9,'STAIR B'],[15,16,'SECTOR 3'],[23,19,'UTILITY'],[4,5,'GENESIS']]){let p=at(x,z);m.box(p.x,2.82,p.z,1.92,.36,.065,C.dark,4);lettering(m,p.x,2.82,p.z-.043,txt,.041,[.68,.79,.66]);}
return m}
const patterns={A:['010','101','111','101','101'],B:['110','101','110','101','110'],C:['011','100','100','100','011'],E:['111','100','110','100','111'],G:['011','100','101','101','011'],I:['111','010','010','010','111'],L:['100','100','100','100','111'],N:['101','111','111','111','101'],O:['010','101','101','101','010'],P:['110','101','110','100','100'],R:['110','101','110','101','101'],S:['011','100','010','001','110'],T:['111','010','010','010','010'],U:['101','101','101','101','111'],W:['101','101','111','111','101'],X:['101','101','010','101','101'],Y:['101','101','010','010','010'],'3':['110','001','010','001','110']};
function lettering(m,x,y,z,txt,s,col){for(let i=0;i<txt.length;i++){let p=patterns[txt[i]];if(!p)continue;for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(p[j][k]==='1')m.box(x+((txt.length-1)/2-i)*s*4+(1-k)*s,y+(2-j)*s,z,s*.88,s*.88,.007,col,7)}}
function furniture(m,p,r){let{x,z,w,d,h,type}=p,leg=(a,b)=>m.box(x+a,.145,z+b,.075,.29,.075,C.dark,4);
if(type==='bed'){m.box(x,.39,z,w,.32,d,C.wood,3);m.box(x,.59,z,w*.96,.19,d*.94,[.49,.49,.38],5);m.box(x-w*.36,.73,z,w*.23,.13,d*.75,[.56,.54,.45],5);m.box(x+w*.13,.70,z,w*.61,.07,d*.94,[.25,.35,.33],5);m.box(x-w*.49,.71,z,.10,.65,d,C.wood,3);for(let a of [-w*.41,w*.41])for(let b of [-d*.38,d*.38])leg(a,b)}
else if(type==='sofa'){m.box(x,.36,z,w,.43,d,[.28,.31,.24],5);m.box(x,.79,z+d*.35,w,.65,d*.29,[.29,.33,.26],5);for(let a of [-1,1])m.box(x+a*w*.44,.70,z,.18,.42,d*.94,[.27,.31,.24],5);for(let a of [-.25,.25])m.box(x+a*w,.60,z-d*.09,w*.43,.15,d*.64,[.37,.38,.29],5)}
else if(type==='table'){m.box(x,h*.82,z,w,.11,d,C.wood,3);for(let a of [-w*.43,w*.43])for(let b of [-d*.4,d*.4])m.box(x+a,h*.4,z+b,.08,h*.78,.08,C.wood,3);m.box(x-.15,h*.82+.07,z+.05,.29,.045,.22,C.cream,3);m.box(x+.14,h*.82+.09,z-.14,.19,.08,.15,C.dark,4)}
else if(type==='barrel'){m.tube([x,.05,z],[x,h,z],w*.43,w*.43,C.rust,4,12);for(let y of [.18,.46,.76])m.tube([x,y,z],[x,y+.045,z],w*.46,w*.46,C.metal,4,12)}
else if(type==='shelf'){for(let a of [-1,1])for(let b of [-1,1])m.box(x+a*w*.46,h*.64,z+b*d*.43,.065,h*1.28,.075,C.metal,4);for(let y of [.16,.57,1.02]){m.box(x,y,z,w,.065,d,C.wood,3);for(let j=0;j<3;j++)if(r()>.35)m.box(x+(r()-.5)*w*.68,y+.12,z+(r()-.5)*d*.5,.14+r()*.12,.2,.15+r()*.1,[.40+r()*.18,.37+r()*.12,.25],3,r()*.3)}}
else {m.box(x,h*.5,z,w,h,d,C.wood,3);for(let y of [.19,.42,.65]){m.box(x,y,z-d*.52,w*.88,.19,.06,mul(C.wood,1.15),3);m.box(x,y,z-d*.59,.22,.04,.05,C.metal,4)}}}
function human(m,e,t,infected=true){let app=e.appearance||{},id=typeof e.id==='number'?e.id:4,skin=infected?[[.49,.50,.38],[.48,.43,.35],[.55,.55,.44]][id%3]:({Warm:[.65,.45,.32],Fair:[.78,.61,.47],Deep:[.40,.28,.19],Olive:[.64,.54,.35]}[app.skin]||C.skin),female=!infected&&app.body==='Female',coat=infected?[[.20,.26,.25],[.42,.41,.31],[.34,.21,.18],[.24,.29,.35]][id%4]:({'Field jacket':[.24,.34,.24],Hoodie:[.28,.31,.36],'Leather jacket':[.19,.16,.13],'Tactical vest':[.29,.29,.24],'T-shirt':[.56,.55,.48]}[app.outfit]||C.cloth),pants=infected?[.19,.23,.20]:({Cargo:[.25,.29,.23],Jeans:[.21,.27,.36],Tactical:[.18,.20,.18]}[app.pants]||C.dark);
 let yaw=e.yaw||0,co=Math.cos(yaw),si=Math.sin(yaw),fall=e.dead?Math.min(1,(t-(e.deathTime||t)+.1)*2.4):e.down?.96:0,ang=fall*PI*.48,sf=Math.sin(ang),cf=Math.cos(ang),size=e.kind==='runner'?1.025:1,fw=female?.87:1,old=m.tf;
 m.tf=(p,n)=>{let x=p[0]*fw,y=p[1]*size,z=p[2],yy=y*cf-z*sf,zz=y*sf+z*cf;return[x*co+zz*si+(n?0:e.x),yy+(n?0:fall*.18+(e.jump||0)),-x*si+zz*co+(n?0:e.z)]};
 let moving=e.move||infected&&['chase','wander','investigate','search'].includes(e.state),attack=e.state==='attack',phase=t*(e.kind==='runner'?10:7)+id*.7,sw=moving?Math.sin(phase)*.30:0,bob=moving?Math.abs(Math.sin(phase))*.035:0,lean=infected?.09:0;
 for(let s of [-1,1]){let x=s*.115,kz=s*sw*.5,foot=-s*sw;m.ell(x,.68+bob,kz,.115,.29,.125,pants,5,5,8,sw*s*.55);m.ell(x,.39+bob,foot*.65,.087,.27,.095,pants,5,5,8,-sw*s*.5);m.ell(x,.11,foot+.04,.105,.11,.19,C.dark,4,4,8)}
 m.ell(0,.92+bob,lean*.3,.23,.20,.15,pants,5,5,9);m.ell(0,1.25+bob,lean,.28,.39,.17,coat,5,7,12,infected?.16:0);m.ell(0,1.44+bob,lean,.32,.16,.16,coat,5,5,10);
 if(!infected){m.box(0,1.23+bob,.174,.025,.44,.02,C.dark,4);m.ell(0,1.23+bob,-.20,.24,.29,.14,[.21,.24,.19],5,6,10);if(app.outfit==='Tactical vest')for(let x of [-.13,0,.13])m.box(x,1.17+bob,.19,.095,.16,.08,C.dark,5)}
 else for(let j=0;j<4;j++)m.ell((j-1.5)*.09,1.12+j*.075,.165+lean,.047,.065,.024,[.26,.12,.09],5,3,6);
 for(let s of [-1,1]){let dz=infected?(.13+(attack?.30:0)-s*sw*.30):.15+s*sw*.22,sh=[s*.29,1.47+bob,lean],el=[s*.38,1.12+bob,dz],wr=[s*.35,.92+bob+(attack?.32:0),dz+.13+(attack?.22:0)];m.tube(sh,el,.105,.078,coat,5);m.ell(...el,.081,.09,.08,skin,6,4,8);m.tube(el,wr,.075,.047,infected?skin:coat,infected?6:5);m.ell(...wr,.06,.10,.049,skin,6,4,8)}
 m.tube([0,1.48+bob,lean],[0,1.62+bob,lean+.01],.084,.077,skin,6);let hy=1.75+bob,hz=lean+.025;m.ell(0,hy,hz,.135,.186,.132,skin,6,8,12);m.ell(0,hy-.10,hz+.053,.103,.095,.10,skin,6,5,10);
 for(let s of [-1,1]){m.ell(s*.135,hy-.022,hz,.033,.064,.035,skin,6,4,8);m.ell(s*.052,hy+.028,hz+.109,.043,.038,.030,infected?[.20,.23,.18]:[.35,.28,.21],6,4,8);m.ell(s*.055,hy+.024,hz+.132,.021,.012,.012,infected?[.62,.65,.50]:[.78,.77,.65],6,4,8);m.ell(s*.055,hy+.023,hz+.142,.008,.010,.005,C.dark,0,3,6)}
 m.ell(0,hy-.027,hz+.137,.034,.052,.041,skin,6,4,8);m.ell(0,hy-.104,hz+.12,.048,infected?.026:.010,.019,infected?[.15,.10,.08]:[.38,.23,.18],6,4,8);
 if(infected){m.ell(.045,hy-.05,hz+.11,.044,.051,.025,[.28,.21,.15],6,4,7);if(id%3!==1)m.ell(0,hy+.138,hz-.025,.135,.071,.12,[.15,.15,.12],5,4,9)}
 else{let hc=app.hairColor==='Brown'?[.26,.16,.10]:app.hairColor==='Silver'?[.56,.56,.51]:app.hairColor==='Blond'?[.49,.37,.20]:[.13,.12,.10];if(app.hair!=='Bald'){m.ell(0,hy+.13,hz-.022,.141,app.hair==='Buzz cut'?.05:.095,.137,hc,5,5,10);if(['Long','Ponytail','Braids'].includes(app.hair))m.ell(0,hy-.08,hz-.10,.133,.22,.067,hc,5,6,9);if(app.hair==='Ponytail')m.ell(0,hy-.13,hz-.17,.065,.24,.07,hc,5,5,8)}if(!female&&app.beard!=='None')m.ell(0,hy-.12,hz+.065,.107,app.beard==='Full beard'?.095:.041,.091,hc,5,5,9);if(app.accessory==='Cap'){m.ell(0,hy+.135,hz,.15,.075,.15,[.17,.23,.18],5,5,10);m.box(0,hy+.12,hz+.12,.24,.022,.19,[.17,.23,.18],5)}if(app.accessory==='Sunglasses'){m.box(0,hy+.024,hz+.14,.23,.045,.025,C.dark,4);for(let s of [-1,1])m.ell(s*.057,hy+.021,hz+.158,.052,.031,.017,[.06,.09,.08],8,4,8)}}
 m.tf=old;
}
function crate(m,c){let{x,z}=c,col=c.type==='medical'?[.32,.42,.32]:c.type==='crossbow'?[.41,.34,.20]:[.43,.39,.26];m.box(x,.20,z,.75,.40,.52,col,3);for(let a of [-.27,.27])m.box(x+a,.2,z,.055,.41,.56,C.metal,4);if(c.open)m.box(x,.44,z+.38,.78,.09,.52,col,3);else{m.box(x,.435,z,.80,.095,.56,mul(col,1.18),3);m.box(x,.42,z-.29,.12,.13,.055,C.metal,4);m.box(x,.26,z-.27,.28,.1,.012,[.54,.62,.41],7);if(c.type==='medical'){m.box(x,.49,z,.27,.014,.075,C.cream,7);m.box(x,.49,z,.075,.014,.27,C.cream,7)}}}
function gun(m,p,b,t,fx){let{camera,forward,right,up}=b,aim=p.aim?0:.23,walk=p.move?Math.sin(t*(p.sprint?12:8))*.022:Math.sin(t*2)*.006,lower=p.reload>0?Math.sin(Math.min(1,p.reload/1.8)*PI)*.29:0,recoil=fx.recoil||0;
 m.tf=(v,n)=>[0,1,2].map(i=>right[i]*v[0]+up[i]*v[1]+forward[i]*v[2]+(n?0:camera[i]));
 let x=aim+walk,y=(p.aim?-.107:-.25)-lower+Math.abs(walk)*.4,z=.52-recoil*.13,metal=[.19,.22,.21],black=[.085,.10,.095],skin=({Warm:[.65,.45,.32],Fair:[.78,.61,.47],Deep:[.40,.28,.19],Olive:[.64,.54,.35]}[p.appearance?.skin]||C.skin);
 m.tube([x+.22,y-.22,z-.35],[x+.025,y-.07,z+.03],.105,.079,[.28,.33,.27],5,12);m.ell(x+.015,y-.09,z+.04,.080,.104,.11,skin,6,7,12,-.4);
 if(p.weapon==='xbow'){m.box(x,y,z+.13,.09,.08,.55,C.wood,3);m.box(x,y+.075,z+.1,.08,.06,.56,metal,4);for(let s of [-1,1]){m.tube([x,y+.02,z+.39],[x+s*.34,y+.01,z+.32],.028,.026,metal,4);m.tube([x+s*.34,y+.01,z+.32],[x,y+.015,z-.05],.007,.007,C.cream,4)}m.tube([x,y+.11,z-.02],[x,y+.11,z+.49],.012,.012,C.metal,4)}
 else{let long=['sm4','s500'].includes(p.weapon),len=long?.55:.29;m.box(x,y+.04,z+.05,.112,.14,len,black,4);m.box(x,y+.115,z+.05,.124,.125,len+.07,metal,4);m.box(x,y+.18,z+.055,.102,.021,len+.05,mul(metal,1.2),4);m.box(x,y-.105,z-.055,.09,.20,.11,black,4);for(let j=0;j<7;j++)m.box(x,y-.16+j*.022,z-.117,.095,.011,.012,[.18,.19,.16],4);for(let i=0;i<6;i++)for(let s of [-1,1])m.box(x+s*.064,y+.115,z-.05+i*.019,.009,.075,.008,black,4);let end=z+len*.5+.12;m.tube([x,y+.117,z+.08],[x,y+.117,end],.035,.035,black,4,14);m.tube([x,y+.117,end-.004],[x,y+.117,end+.006],.026,.023,[.025,.025,.02],4,14);m.box(x-.038,y+.20,z-.08,.022,.035,.055,C.dark,4);m.box(x+.038,y+.20,z-.08,.022,.035,.055,C.dark,4);m.box(x,y+.20,end-.036,.024,.037,.025,C.dark,4);m.box(x,y+.221,end-.035,.012,.012,.012,C.cream,7);m.tube([x-.039,y-.005,z+.03],[x-.041,y-.055,z+.20],.010,.010,metal,4);m.tube([x+.039,y-.005,z+.03],[x+.041,y-.055,z+.20],.010,.010,metal,4);m.tube([x-.041,y-.055,z+.20],[x+.041,y-.055,z+.20],.01,.01,metal,4);for(let j=0;j<3;j++)m.ell(x-.045,y-.06-j*.033,z+.024,.034,.028,.065,skin,6,4,8);if(fx.flash>.05){m.ell(x,y+.117,end+.10,.075,.075,.21,[1.,.58,.12],7,4,8);m.ell(x,y+.117,end+.12,.038,.038,.23,[1.,.94,.63],7,4,8)}}
 m.tube([x-.28,y-.22,z-.32],[x-.066,y-.058,z+.13],.102,.075,[.28,.33,.27],5,12);m.ell(x-.06,y-.045,z+.13,.060,.085,.107,skin,6,6,10);for(let i=0;i<4;i++)m.ell(x-.08+i*.025,y+.000,z+.15,.023,.028,.047,skin,6,4,8);m.tf=null;
}
const postVS=`#version 300 es
precision highp float;out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const postFS=`#version 300 es
precision highp float;in vec2 uv;uniform sampler2D scene,sceneDepth;uniform vec2 motion,texel;uniform float t,quality,aim;out vec4 outColor;
vec3 at(vec2 q){return texture(scene,clamp(q,.001,.999)).rgb;}
// Convert hardware depth back to view distance using the engine projection.
float distanceAt(vec2 q){return clamp(.071/max(.001,1.001-(2.*texture(sceneDepth,clamp(q,.001,.999)).r-1.)),.035,70.);}
vec3 lensBlur(vec2 q,vec3 center,float z,float focal){
 float coc=clamp(abs(1.-focal/max(z,.08))*.80,0.,1.);
 float radius=coc*mix(3.2,5.8,aim)*mix(.72,1.,quality);
 vec3 sum=center*2.;float weight=2.;
 for(int i=0;i<6;i++){
  float a=float(i)*1.04719755;vec2 s=q+vec2(cos(a),sin(a))*texel*radius;
  float nz=distanceAt(s);
  // Do not blend across sharp foreground/background silhouettes.
  float w=1.-smoothstep(.15,.72,abs(nz-z)/max(z,.1));
  sum+=at(s)*w;weight+=w;
 }
 return mix(center,sum/weight,smoothstep(.04,.62,coc));
}
void main(){vec3 c=at(uv)*.44;if(quality>.5){c+=(at(uv+motion*.3)+at(uv-motion*.3))*.20;c+=(at(uv+motion*.65)+at(uv-motion*.65))*.08;}else c=at(uv);
float focus=clamp((distanceAt(vec2(.5))*2.+distanceAt(vec2(.487,.5))+distanceAt(vec2(.513,.5)))*.25,2.2,16.);
c=lensBlur(uv,c,distanceAt(uv),focus);
vec3 bloom=max(at(uv+texel*vec2(3.,0.))-.65,0.)+max(at(uv-texel*vec2(3.,0.))-.65,0.)+max(at(uv+texel*vec2(0.,3.))-.65,0.)+max(at(uv-texel*vec2(0.,3.))-.65,0.);c+=bloom*.12;
float lum=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(lum),c,.88);c=mix(c*vec3(.91,1.035,1.02),c*vec3(1.055,1.015,.93),smoothstep(.2,.78,lum));c=(c-.18)*1.07+.18;c*=1.-.19*smoothstep(.22,.74,length(uv-.5));float grain=fract(sin(dot(gl_FragCoord.xy+floor(t*24.),vec2(12.9898,78.233)))*43758.5453)-.5;c+=grain*.013;outColor=vec4(max(c,0.),1.);}`;
// Original procedural 32-bit radiance panorama uploaded as a mipmapped HDR texture.
function environmentHDR(g){const w=256,h=128,data=new Float32Array(w*h*4);let sun=norm([.4,.9,.1]);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=(x+.5)/w*2*PI-PI,b=(y+.5)/h*PI-PI/2,d=[Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a)],sky=Math.max(0.,d[1]),halo=Math.pow(Math.max(0.,d.reduce((s,v,i)=>s+v*sun[i],0)),45)*6,strip=Math.pow(Math.max(0.,d[1]),8)*.7,i=(y*w+x)*4;data.set([.065+sky*.36+halo+strip,.095+sky*.52+halo*.81+strip,.09+sky*.58+halo*.53+strip*.65,1],i)}
let tex=g.createTexture();g.bindTexture(g.TEXTURE_2D,tex);g.texImage2D(g.TEXTURE_2D,0,g.RGBA16F,w,h,0,g.RGBA,g.FLOAT,data);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.REPEAT);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.generateMipmap(g.TEXTURE_2D);return tex}
function target(g,w,h){let f=g.createFramebuffer(),texture=g.createTexture(),depth=g.createTexture();g.bindTexture(g.TEXTURE_2D,texture);g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.bindTexture(g.TEXTURE_2D,depth);g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,w,h,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.bindFramebuffer(g.FRAMEBUFFER,f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,texture,0);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,depth,0);if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Render target incomplete');g.bindFramebuffer(g.FRAMEBUFFER,null);return{f,texture,depth,w,h}}
function destroy(g,o){if(o){g.deleteFramebuffer(o.f);g.deleteTexture(o.texture);g.deleteTexture(o.depth)}}
export class Renderer{
 constructor(canvas,preview=false){this.canvas=canvas;let g=this.gl=canvas.getContext('webgl2',{antialias:true,alpha:false,depth:true,powerPreference:'high-performance'});if(!g)throw Error('WebGL 2 is required. Enable hardware acceleration or use Chrome.');this.program=link(g);g.useProgram(this.program);this.u={};for(let s of ['camera','right','up','forward','scale','lp[0]','lc[0]','count','torch','flash','time','weapon','mirrorTex','hdrEnvironment','resolution','reflectionPass','reflectionOn','shadowCount','shadowBodies[0]'])this.u[s]=g.getUniformLocation(this.program,s);this.level=this.buffer(preview?new Mesh():roomMesh(),false);this.dynamic=this.buffer(new Mesh(),true);this.weap=this.buffer(new Mesh(),true);g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.disable(g.CULL_FACE);g.clearColor(.057,.075,.065,1);this.quality='High';this.hdr=environmentHDR(g);this.dynamicScale=1;this.avgDt=.016;this.adaptClock=0;this.particles=[];this.lastCam=null;this.post=g.createProgram();g.attachShader(this.post,compile(g,g.VERTEX_SHADER,postVS));g.attachShader(this.post,compile(g,g.FRAGMENT_SHADER,postFS));g.linkProgram(this.post);if(!g.getProgramParameter(this.post,g.LINK_STATUS))throw Error(g.getProgramInfoLog(this.post));this.postVAO=g.createVertexArray();this.postU={};for(let k of ['scene','sceneDepth','motion','texel','t','quality','aim'])this.postU[k]=g.getUniformLocation(this.post,k);this.dust=Array.from({length:85},(_,i)=>({x:Math.sin(i*73.1)*.5+.5,y:Math.sin(i*31.7)*.5+.5,z:Math.cos(i*61.1)*.5+.5,phase:i*.71}))}
 buffer(m,dyn){let g=this.gl,b=g.createBuffer(),vao=g.createVertexArray();g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,new Float32Array(m.a),dyn?g.DYNAMIC_DRAW:g.STATIC_DRAW);for(let [i,n,off]of [[0,3,0],[1,3,3],[2,3,6],[3,1,9]]){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,n,g.FLOAT,false,40,off*4)}return{b,vao,count:m.a.length/10}}
 update(buf,m){let g=this.gl;g.bindBuffer(g.ARRAY_BUFFER,buf.b);g.bufferData(g.ARRAY_BUFFER,new Float32Array(m.a),g.DYNAMIC_DRAW);buf.count=m.a.length/10;g.bindVertexArray(buf.vao);g.drawArrays(g.TRIANGLES,0,buf.count)}
 resize(){let d=(this.quality==='Low'?.64:this.quality==='Medium'?.83:Math.min(1.0,window.devicePixelRatio||1))*this.dynamicScale,w=Math.max(1,Math.floor(this.canvas.clientWidth*d)),h=Math.max(1,Math.floor(this.canvas.clientHeight*d));if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;this.gl.viewport(0,0,w,h)}}
 begin(camera,yaw,pitch,fov,t,torch,flash,sel){this.resize();let g=this.gl,u=this.u,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),right=[cy,0,-sy],forward=[sy*cp,sp,cy*cp],up=[-sy*sp,cp,-cy*sp],f=1/Math.tan(fov*PI/360),lp=new Float32Array(24),lc=new Float32Array(24);sel.forEach((l,i)=>{lp.set([l.x,l.y,l.z],i*3);lc.set(l.color,i*3)});g.useProgram(this.program);g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,this.hdr);g.uniform1i(u.hdrEnvironment,1);g.activeTexture(g.TEXTURE0);g.uniform3fv(u.camera,camera);g.uniform3fv(u.right,right);g.uniform3fv(u.up,up);g.uniform3fv(u.forward,forward);g.uniform2f(u.scale,f/(this.canvas.width/this.canvas.height),f);g.uniform3fv(u['lp[0]'],lp);g.uniform3fv(u['lc[0]'],lc);g.uniform1i(u.count,sel.length);g.uniform1f(u.torch,torch);g.uniform1f(u.flash,flash);g.uniform1f(u.time,t);g.uniform1f(u.weapon,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);return{camera,right,up,forward}}
 targets(){this.resize();let g=this.gl,w=this.canvas.width,h=this.canvas.height;if(this.scene?.w!==w||this.scene?.h!==h){destroy(g,this.scene);destroy(g,this.mirror);this.scene=target(g,w,h);this.mirror=target(g,Math.max(1,Math.floor(w*.42)),Math.max(1,Math.floor(h*.42)))}}
 emit(x,y,z,type='impact'){let n=type==='blast'?40:type==='spark'?10:14;for(let i=0;i<n;i++){let a=Math.random()*PI*2,v=.8+Math.random()*3;this.particles.push({x,y,z,vx:Math.cos(a)*v,vy:Math.random()*2.5,vz:Math.sin(a)*v,life:.25+Math.random()*.7,size:.014+Math.random()*.025,type})}if(this.particles.length>400)this.particles.splice(0,this.particles.length-400)}
 particleMesh(m,camera,t,dt){for(let p of this.particles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vy-=4*dt;if(p.y<.025){p.y=.025;p.vy*=-.2}if(p.life>0){let a=Math.min(1,p.life*2);m.ell(p.x,p.y,p.z,p.size,p.size,p.size,[.9*a,.57*a,.20*a],7,3,5)}}this.particles=this.particles.filter(p=>p.life>0);if(this.quality==='Low')return;for(let d of this.dust){let x=camera[0]+(d.x-.5)*12+Math.sin(t*.29+d.phase)*.5,y=.2+d.y*2.65+Math.sin(t*.4+d.phase)*.12,z=camera[2]+(d.z-.5)*12+Math.cos(t*.22+d.phase)*.5;let a=.13+.12*Math.sin(d.phase+t*.5);m.ell(x,y,z,.009,.009,.009,[a*.8,a,a*.76],7,3,5)}}
 shadowUniform(world,camera){let g=this.gl,arr=[...(world.enemies||[]).filter(e=>!e.dead).map(e=>({x:e.x,z:e.z,r:.44})),...(world.crates||[]).map(e=>({x:e.x,z:e.z,r:.65})),...props.map(e=>({x:e.x,z:e.z,r:Math.max(e.w,e.d)*.65}))].sort((a,b)=>Math.hypot(a.x-camera[0],a.z-camera[2])-Math.hypot(b.x-camera[0],b.z-camera[2])).slice(0,18),data=new Float32Array(72);arr.forEach((o,i)=>data.set([o.x,o.z,o.r,1],i*4));g.uniform1i(this.u.shadowCount,arr.length);g.uniform4fv(this.u['shadowBodies[0]'],data)}
 postprocess(cam,t){let g=this.gl,u=this.postU;g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.canvas.width,this.canvas.height);g.disable(g.DEPTH_TEST);g.useProgram(this.post);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.scene.texture);g.uniform1i(u.scene,0);g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D,this.scene.depth);g.uniform1i(u.sceneDepth,2);g.uniform1f(u.aim,cam.aim?1:0);let prev=this.lastCam||cam,dy=Math.atan2(Math.sin(cam.yaw-prev.yaw),Math.cos(cam.yaw-prev.yaw)),dp=cam.pitch-prev.pitch,cl=(v)=>Math.max(-.021,Math.min(.021,v));g.uniform2f(u.motion,cl(dy*.43),cl(-dp*.43));g.uniform2f(u.texel,1/this.scene.w,1/this.scene.h);g.uniform1f(u.t,t);g.uniform1f(u.quality,this.quality==='Low'?0:1);g.bindVertexArray(this.postVAO);g.drawArrays(g.TRIANGLES,0,3);g.enable(g.DEPTH_TEST);this.lastCam=cam}
 draw(world,p,opts={}){if(!p)return;this.avgDt=this.avgDt*.94+(opts.dt||.016)*.06;this.adaptClock+=(opts.dt||.016);if(this.adaptClock>1.2){this.adaptClock=0;if(this.avgDt>.034)this.dynamicScale=Math.max(.65,this.dynamicScale-.1);else if(this.avgDt<.020)this.dynamicScale=Math.min(1,this.dynamicScale+.05)}this.targets();let g=this.gl,t=opts.time??world.time??0,yaw=opts.yaw??p.yaw??0,pitch=opts.pitch??p.pitch??0,camera=opts.camera||[p.x,(p.crouch?1.24:1.65)+(p.jump||0)+(p.move?Math.sin(t*10)*.018:0),p.z],sel=lights.slice().sort((a,b)=>Math.hypot(a.x-camera[0],a.z-camera[2])-Math.hypot(b.x-camera[0],b.z-camera[2])).slice(0,this.quality==='Low'?4:8),fov=(opts.fov||77)*(p.aim?.80:1),torch=p.flash?1:0,flash=opts.fx?.flash||0;
 let m=new Mesh();for(let c of world.crates||[])if(Math.hypot(c.x-camera[0],c.z-camera[2])<25)crate(m,c);for(let e of world.enemies||[])if(Math.hypot(e.x-camera[0],e.z-camera[2])<25)human(m,e,t,true);for(let mate of Object.values(world.players||{}))if(mate.id!==p.id&&mate.connected&&Math.hypot(mate.x-camera[0],mate.z-camera[2])<30)human(m,mate,t,false);
 m.box(panel.x,.95,panel.z-.245,.11,.10,.035,world.panel?[.36,.95,.39]:[.88,.25,.13],7);m.box(exit.x,2.69,exit.z+.52,.10,.09,.035,world.panel?[.37,.95,.43]:[.8,.18,.10],7);if(!world.intel)m.box(intel.x,.108,intel.z,.30,.018,.21,[.65,.52,.22],7);
 this.particleMesh(m,camera,t,opts.dt||.016);
 const renderLevel=()=>{g.bindVertexArray(this.level.vao);g.drawArrays(g.TRIANGLES,0,this.level.count);this.update(this.dynamic,m)};
 let reflections=this.quality==='High';
 if(reflections){g.bindFramebuffer(g.FRAMEBUFFER,this.mirror.f);g.viewport(0,0,this.mirror.w,this.mirror.h);let mirrorBasis=this.begin([camera[0],-camera[1],camera[2]],yaw,-pitch,fov,t,0,0,sel);g.uniform3fv(this.u.up,mirrorBasis.up.map(x=>-x));g.uniform1f(this.u.reflectionPass,1);g.uniform1f(this.u.reflectionOn,0);g.uniform2f(this.u.resolution,this.mirror.w,this.mirror.h);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.scene.texture);g.uniform1i(this.u.mirrorTex,0);this.shadowUniform(world,camera);renderLevel()}
 g.bindFramebuffer(g.FRAMEBUFFER,this.scene.f);g.viewport(0,0,this.scene.w,this.scene.h);let basis=this.begin(camera,yaw,pitch,fov,t,torch,flash,sel);g.uniform1f(this.u.reflectionPass,0);g.uniform1f(this.u.reflectionOn,reflections?1:0);g.uniform2f(this.u.resolution,this.scene.w,this.scene.h);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);g.uniform1i(this.u.mirrorTex,0);this.shadowUniform(world,camera);renderLevel();
 // Grade and focus the world first, then render a sharp first-person viewmodel.
 this.postprocess({yaw,pitch,aim:p.aim},t);
 if(!opts.noGun&&!p.down&&!p.dead){g.useProgram(this.program);g.clear(g.DEPTH_BUFFER_BIT);g.uniform1f(this.u.weapon,1);g.uniform1f(this.u.reflectionOn,0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);let wm=new Mesh();gun(wm,p,basis,t,opts.fx||{});this.update(this.weap,wm)}
 }
 preview(appearance,t){this.targets();let g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.canvas.width,this.canvas.height);this.begin([0,1.2,3.5],PI,-.06,39,t,.7,0,[{x:1.5,y:2.6,z:2,color:[.9,.78,.6]},{x:-1,y:1.8,z:-1,color:[.25,.65,.52]}]);g.uniform1f(this.u.reflectionPass,0);g.uniform1f(this.u.reflectionOn,0);g.uniform1i(this.u.shadowCount,0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);g.uniform1i(this.u.mirrorTex,0);let m=new Mesh();m.tube([0,-.10,0],[0,0,0],.57,.57,C.dark,4,32);human(m,{id:'preview',x:0,z:0,yaw:t*.38,appearance},t,false);this.update(this.dynamic,m)}
}
