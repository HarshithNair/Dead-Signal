import {createMaterialAtlas} from './materials.js';
import {createRenderBudget,updateRenderBudget,inView,motionOffset} from './performance.js';
import {getMap,at,CELL,W,H,los} from './map.js';
import {thirdPersonCamera,playerEye,lookBasis,aimPoint,projectReticle} from './camera.js';
const PI=Math.PI;
const C={wall:[.52,.54,.48],wood:[.38,.28,.19],metal:[.30,.33,.32],dark:[.11,.14,.13],skin:[.66,.49,.35],cloth:[.28,.34,.26],cream:[.71,.70,.60],yellow:[.72,.55,.18],rust:[.41,.25,.14]};
const vs=`#version 300 es
precision highp float;
layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in float aM;layout(location=4)in vec3 aLocal;
uniform vec3 camera,right,up,forward,modelOrigin;uniform mat3 modelBasis;uniform vec2 scale;out vec3 pos,nor,col,surfacePos;flat out int mat;out float depth;
void main(){vec3 world=modelBasis*aP+modelOrigin;vec3 p=world-camera;float z=dot(p,forward);gl_Position=vec4(dot(p,right)*scale.x,dot(p,up)*scale.y,1.001*z-.071,z);pos=world;nor=modelBasis*aN;col=aC;surfacePos=aLocal;mat=int(aM+.5);depth=z;}`;
const fs=`#version 300 es
precision highp float;
in vec3 pos,nor,col,surfacePos;flat in int mat;in float depth;
uniform vec3 camera,forward,lp[8],lc[8];uniform int count;uniform float torch,flash,time,weapon,outdoor,renderTier;uniform vec3 atmosphere;uniform vec3 sunDirection,sunCenter,sunRight,sunUp;uniform float sunOn,fogDensity,fogFalloff;uniform sampler2D sunDepth;
uniform sampler2D mirrorTex,hdrEnvironment,torchDepth;uniform highp sampler2DArray materialAtlas;uniform vec3 atlasMeans[17];uniform float textureReady,faceReady,infectedReady;uniform vec3 torchOrigin,torchRight,torchUp,torchForward;uniform float torchShadowOn;uniform highp sampler2DArray wallVisibility;uniform int lightIndices[8];uniform vec2 resolution;uniform float reflectionPass,reflectionOn;uniform int shadowCount;uniform vec4 shadowBodies[18];
out vec4 pixel;
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float grain2(vec2 p){return hash(vec3(floor(p),9.71));}
float lineCrack(vec2 q){vec2 cell=floor(q),f=fract(q);if(renderTier<1.5)return abs(f.x-.5+sin(f.y*6.28+grain2(cell)*6.28)*.17)*2.;float first=9.,second=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 offset=vec2(float(x),float(y)),k=cell+offset;vec2 seed=vec2(grain2(k),grain2(k+vec2(34.2,7.7)));float r=length(offset+.15+.7*seed-f);if(r<first){second=first;first=r;}else second=min(second,r);}return second-first;}
float fb(vec3 p){float f=noise(p)*.58+noise(p*2.13)*.29;return f+(renderTier<.5?noise(p*4.1)*.13:noise(p*4.1)*.085+noise(p*8.3)*.045);}
// Cook-Torrance microfacet BRDF and mipmapped environment lighting.
vec3 envSample(vec3 dir,float lod){return textureLod(hdrEnvironment,vec2(atan(dir.z,dir.x)/6.2831853+.5,asin(clamp(dir.y,-1.,1.))/3.14159265+.5),lod).rgb;}
vec3 fresnel(vec3 f0,float cosTheta){return f0+(1.-f0)*pow(1.-clamp(cosTheta,0.,1.),5.);}
vec3 brdf(vec3 n,vec3 V,vec3 L,vec3 b,float rough,float metal){
 if(renderTier<.5&&weapon<.5){float nl=max(0.,dot(n,L));vec3 H=normalize(V+L);float spec=pow(max(0.,dot(n,H)),mix(36.,6.,rough));return (b*(1.-metal)*.3183+mix(vec3(.04),b,metal)*spec*(1.-rough)*.40)*nl;}
 vec3 H=normalize(V+L);float nv=max(.001,dot(n,V)),nl=max(0.,dot(n,L)),nh=max(0.,dot(n,H)),vh=max(0.,dot(V,H));
 float a=rough*rough,a2=a*a,den=nh*nh*(a2-1.)+1.,D=a2/max(3.14159265*den*den,.00001);
 float k=(rough+1.)*(rough+1.)*.125,G=(nv/(nv*(1.-k)+k))*(nl/(nl*(1.-k)+k));
 vec3 F=fresnel(mix(vec3(.04),b,metal),vh);
 return ((1.-F)*(1.-metal)*b*.3183099+F*D*G/max(4.*nv*nl,.001))*nl;
}
int photoLayer(int m){if(m==1)return 1;if(m==2||m==11)return 4;if(m==3||m==9)return 3;if(m==4)return 2;if(m==5||m==14||m==23)return 6;if(m==6||m==13||m>=17&&m<=22)return 7;if(m==8)return 5;if(m==10)return 0;if(m==16)return 8;return -1;}
float texScale(int m){if(m==6||m==13||m>=17&&m<=22)return 8.;if(m==5||m==14||m==23)return 6.;if(m==4)return 2.7;if(m==3||m==9)return 1.55;if(m==8)return 1.7;return 1.05;}
vec3 photo(vec3 p,vec3 weights,int layer,float scale){
 vec3 w=pow(abs(weights),vec3(5.));w/=max(.0001,w.x+w.y+w.z);vec3 q=p*scale;
 if(renderTier<.5){if(w.x>=w.y&&w.x>=w.z)return texture(materialAtlas,vec3(q.zy,float(layer))).rgb;if(w.y>=w.z)return texture(materialAtlas,vec3(q.xz,float(layer))).rgb;return texture(materialAtlas,vec3(q.xy,float(layer))).rgb;}
 if(w.x>.91)return texture(materialAtlas,vec3(q.zy,float(layer))).rgb;
 if(w.y>.91)return texture(materialAtlas,vec3(q.xz,float(layer))).rgb;
 if(w.z>.91)return texture(materialAtlas,vec3(q.xy,float(layer))).rgb;
 return texture(materialAtlas,vec3(q.zy,float(layer))).rgb*w.x+texture(materialAtlas,vec3(q.xz,float(layer))).rgb*w.y+texture(materialAtlas,vec3(q.xy,float(layer))).rgb*w.z;
}
float spotVisibility(vec3 p,vec3 n,vec3 L){
 if(torchShadowOn<.5||weapon>.5)return 1.;
 vec3 q=p-torchOrigin;float z=dot(q,torchForward);if(z<=.04)return 1.;
 vec2 uv=vec2(dot(q,torchRight),dot(q,torchUp))*1.45/z*.5+.5;
 if(any(lessThan(uv,vec2(.0)))||any(greaterThan(uv,vec2(1.))))return 1.;
 float depth=(1.001-.071/z)*.5+.5;
 float bias=max(.00013,.00040*(1.-max(0.,dot(n,L))))/max(.6,z*.45);
 vec2 d=1.5/vec2(textureSize(torchDepth,0));float visible=0.;if(renderTier<.5)return mix(.15,1.,step(depth-bias,texture(torchDepth,uv).r));
 for(int j=0;j<5;j++){vec2 o=j==0?vec2(0.):vec2(j==1||j==2?-1.:1.,j==1||j==3?-1.:1.)*d;
 visible+=step(depth-bias,texture(torchDepth,uv+o).r);}
 return mix(.10,1.,visible*.20);
}
float sunVisibility(vec3 p,vec3 n){
 if(sunOn<.5||weapon>.5)return 1.;
 vec3 q=p-sunCenter;vec2 uv=vec2(dot(q,sunRight),dot(q,sunUp))/42.*.5+.5;
 float z=dot(q,-sunDirection)/70.*.5+.5;
 if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return 1.;
 float bias=.00035+.00062*(1.-max(0.,dot(n,sunDirection)));vec2 d=1.5/vec2(textureSize(sunDepth,0));float visible=0.;if(renderTier<.5)return mix(.12,1.,step(z-bias,texture(sunDepth,uv).r));
 for(int j=0;j<5;j++){vec2 o=j==0?vec2(0.):vec2(j==1||j==2?-1.:1.,j==1||j==3?-1.:1.)*d;visible+=step(z-bias,texture(sunDepth,uv+o).r);}
 return mix(.075,1.,visible*.20);
}
// A separate lightweight material path is used only when the adaptive budget is strained.
 // It uses the same atlas, roughness, lighting, fog and world geometry, but fewer procedural layers.
vec3 fastSurface(vec3 p,vec3 n,vec3 b,float d){
 vec3 q=surfacePos;float st=noise(q*vec3(2.5,1.1,2.5)),sm=noise(q*17.);
 if(mat==7)return b;
 int layer=photoLayer(mat);
 float rough=mat==4?.40:mat==12?.19:mat==2?.45:mat==8?.34:mat==6?.57:mat==27?.54:.78,metal=mat==4?.42:0.;
 float height=sm*.12;
 if(textureReady>.5&&layer>=0){
  vec3 tex=photo(q,n,layer,texScale(mat)),mean=atlasMeans[layer],ratio=clamp(tex/max(mean,vec3(.05)),.38,1.85);
  float strength=mat==6||mat==13?.20:mat==5||mat==23?.68:.85;
  b*=mix(vec3(1.),ratio,strength);height+=dot(tex-mean,vec3(.299,.587,.114))*.28;
 }
 b*=.84+st*.22+sm*.08;
 if(mat==1||mat==11){float damp=(1.-smoothstep(.02,1.35,p.y))*smoothstep(.32,.69,st);b=mix(b,b*vec3(.60,.65,.46),damp*.54);if(mat==11){vec2 uv=abs(n.x)>abs(n.z)?p.zy:p.xy;vec2 f=fract(uv*vec2(3.7,5.2));float seam=1.-smoothstep(.018,.037,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=1.-seam*.56;height-=seam*.12;}}
 if(mat==2||mat==9||mat==10||mat==16){vec2 uv=mat==16?(abs(n.x)>abs(n.z)?p.zy:p.xy):p.xz;vec2 f=fract(uv*(mat==16?vec2(4.3,9.6):mat==9?vec2(7.4,.76):vec2(1.7)));float seam=1.-smoothstep(.009,.028,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=1.-seam*.42;height-=seam*.12;}
 if(mat==12){float ripple=noise(p*vec3(4.,1.,6.)+vec3(time*.16,0.,0.));height+=ripple*.13;b*=.83+ripple*.28;}
 if(mat==14||mat==27){b*=.88+noise(surfacePos*vec3(300.,18.,300.))*.23;}
 if(mat==4){b=mix(b,b*vec3(.79,.59,.36),smoothstep(.56,.77,st)*.56);rough+=st*.12;}
 if(mat==13||mat==23){b=mix(b,b*vec3(.68,.63,.52),st*.35);float stain=smoothstep(.68,.86,noise(q*vec3(16.,8.,15.)));b=mix(b,vec3(.23,.065,.047),stain*.54);}
 vec3 px=dFdx(p),py=dFdy(p),rx=cross(py,n),ry=cross(n,px);float det=dot(px,rx);vec3 grad=(rx*dFdx(height)+ry*dFdy(height))/max(abs(det),.00002);
 n=normalize(n-grad*sign(det)*(mat==6||mat==13||mat==27?.0016:mat==4?.006:.014));
 vec3 V=normalize(camera-p);float ao=1.;
 if(p.y<.22){for(int i=0;i<5;i++){if(i>=shadowCount)break;vec4 o=shadowBodies[i];float r=length((p.xz-o.xy)/max(o.z,.12));ao*=1.-.44*exp(-r*r*1.7)*o.w;}}
 vec3 ambient=envSample(n,6.)*vec3(.38,.39,.37)+vec3(.14,.15,.14)+outdoor*vec3(.32,.25,.17)*(.45+.55*max(n.y,0.));
 vec3 color=(b*(1.-metal)*ambient+envSample(reflect(-V,n),rough*5.)*mix(vec3(.04),b,metal)*.23)*ao;
 if(outdoor>.5)color+=vec3(2.5,1.62,.84)*brdf(n,V,sunDirection,b,rough,metal)*2.4*sunVisibility(p,n)*ao;
 for(int i=0;i<3;i++){
  if(i>=count)break;vec3 v=lp[i]-p;float r=length(v);vec3 L=v/max(r,.01);float visibility=1.;
  if(lightIndices[i]>=0){vec2 coord=(p.xz+n.xz*.12)/vec2(51.15,41.25);visibility=texture(wallVisibility,vec3(clamp(coord,.001,.999),float(lightIndices[i]))).r;}
  vec3 radiance=lc[i]/(1.+r*r*.16)*mix(.06,1.,visibility);
  color+=radiance*brdf(n,V,L,b,rough,metal)*3.2*ao+radiance*b*.085;
 }
 vec3 ray=normalize(p-camera),spotRay=normalize(p-torchOrigin);float cone=smoothstep(.87,.986,dot(spotRay,torchForward));
 if(torch>.0&&cone>.002){color+=vec3(.95,.98,1.)*cone*torch*brdf(n,V,-spotRay,b,rough,metal)*4.8/(1.+d*d*.025);color+=vec3(.17,.22,.18)*pow(cone,2.5)*torch*(1.-exp(-min(d,24.)*.13))*.23;}
 if(flash>.01)color+=vec3(1.,.6,.16)*flash*brdf(n,V,-ray,b,rough,metal)*3.6/(1.+d*d*.13);
 float y0=max(0.,camera.y),y1=max(0.,p.y),dy=(y1-y0)*fogFalloff,avgDensity=abs(dy)<.001?exp(-y0*fogFalloff):(exp(-y0*fogFalloff)-exp(-y1*fogFalloff))/dy;
 float haze=1.-exp(-d*(.006+fogDensity*max(0.,avgDensity)));vec3 fog=outdoor>.5?mix(vec3(.46,.41,.34),vec3(.73,.49,.24),pow(max(0.,dot(ray,sunDirection)),5.)):atmosphere;
 color=mix(color,fog,clamp(haze,0.,.9));color=color/(1.+max(color-.65,0.)*.55);return pow(max(color,0.),vec3(.84));
}
void main(){vec3 p=pos,n=normalize(nor),b=col;if(reflectionPass>.5 && p.y<.045)discard;if(dot(n,camera-p)<0.)n=-n;float d=length(p-camera);
 if(renderTier<.5&&weapon<.5&&!(mat>=17&&mat<=22)){pixel=vec4(fastSurface(p,n,b,d),1.);return;}
 float g=hash(floor(p*140.)),st=fb(p*1.5),sm=fb(p*12.);
// Material-specific large-scale construction detail; world coordinates avoid UV seams.
float relief=0.,paintWear=0.;
vec2 walluv=abs(n.x)>abs(n.z)?p.zy:p.xy;
if(mat==1||mat==11){
 float seep=fb(vec3(walluv.x*9.,walluv.y*.39,12.7)),mold=fb(p*vec3(4.,.9,4.));
 float damp=(1.-smoothstep(.02,1.25,p.y))*smoothstep(.31,.66,mold);
 float peeling=smoothstep(.57,.63,fb(p*6.+vec3(3.,9.,11.)))*smoothstep(.43,.72,st);
 float crack=(1.-smoothstep(.002,.012,lineCrack(walluv*1.32+vec2(noise(p*3.),noise(p*4.5))*.11)))*smoothstep(.42,.72,fb(p*2.));
 b*=.91+st*.19-sm*.10;b=mix(b,b*vec3(.53,.55,.38),damp*.65);
 b=mix(b,b*vec3(.68,.59,.43),smoothstep(.51,.76,seep)*.40);
 b=mix(b,vec3(.30,.27,.23)*(1.+sm*.2),peeling*.74);b*=1.-crack*.43;
 relief=-peeling*.22-crack*.14;paintWear=peeling;
 if(mat==11){vec2 tile=walluv*vec2(3.7,5.2);vec2 f=fract(tile);float seam=1.-smoothstep(.016,.037,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b=mix(b*(.80+grain2(floor(tile))*.26),vec3(.13,.145,.13),seam*.87);relief-=seam*.25;}
}
if(mat==2){vec2 q=p.xz*2.05,f=fract(q);float seam=1.-smoothstep(.014,.032,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=.74+grain2(floor(q))*.24+sm*.15;b=mix(b,vec3(.106,.115,.105),seam*.83);float crack=(1.-smoothstep(.008,.021,lineCrack(p.xz*1.4+noise(p*3.)*.08)))*smoothstep(.48,.72,st);b*=1.-crack*.61;relief=-seam*.20-crack*.10;}
if(mat==3||mat==9){
 vec2 q=mat==9?p.zx:vec2(abs(n.x)>abs(n.z)?p.z:p.x,p.y);float row=floor(q.x*7.4);vec2 board=vec2(q.x*7.4,q.y*.76+grain2(vec2(row,1.))*2.);
 float grain=fb(vec3(q.x*48.,q.y*2.3,7.1)),fine=noise(vec3(q.x*180.,q.y*8.,2.1));
 b*=.70+grain*.42+fine*.12;
 if(mat==9){vec2 f=fract(board);float seam=1.-smoothstep(.004,.016,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=.77+grain2(floor(board))*.34;b=mix(b,b*.27,seam*.85);relief-=seam*.22;}
}
if(mat==4){b*=.75+sm*.46;b=mix(b,vec3(.36,.20,.09),smoothstep(.6,.73,st)*.68);}
if(mat==24){b*=.94+.06*noise(surfacePos*95.);}
if(mat==25){b*=.84+.16*noise(surfacePos*145.);}
if(mat==27){float strand=noise(surfacePos*vec3(420.,14.,420.));b*=.89+strand*.22;relief+=strand*.027;}
if(mat==14){float strand=noise(surfacePos*vec3(320.,22.,320.));b*=.72+strand*.55;relief+=strand*.08;}
if(mat==5||mat==23){float weave=sin(surfacePos.x*190.+surfacePos.z*110.)*sin(surfacePos.y*180.);b*=.80+sm*.30+weave*.036;b*=1.-smoothstep(.57,.73,st)*.29;relief+=weave*.025;}
if(mat==6||mat==13){float freckle=smoothstep(.60,.82,noise(surfacePos*86.));b*=.84+sm*.29-freckle*.13;b=mix(b,b*vec3(.72,.76,.54),smoothstep(.52,.76,st)*.35);}
if(mat==13){
 vec3 q=surfacePos;float mottling=fb(q*22.),pallor=smoothstep(.27,.64,fb(q*12.));float marks=smoothstep(.57,.76,fb(q*vec3(25.,14.,24.)));float stains=smoothstep(.66,.80,fb(q*vec3(38.,9.,38.)));
 b=mix(b,b*vec3(.68,.81,.83),pallor*.6);b=mix(b,vec3(.25,.17,.13)*(1.+mottling*.18),marks*.56);b=mix(b,vec3(.26,.065,.045),stains*.72);
 relief+=noise(q*120.)*.04+marks*.042;
}
if(mat==23){vec3 q=surfacePos;float soil=smoothstep(.42,.69,fb(q*5.8));float stain=smoothstep(.53,.72,fb(q*vec3(13.,4.5,12.)));float fray=smoothstep(.56,.74,noise(q*vec3(86.,22.,86.)));b=mix(b,b*vec3(.47,.44,.35),soil*.65);b=mix(b,vec3(.23,.055,.043),stain*.78);b*=1.-fray*.12;relief+=fray*.11;}
if(mat==7){pixel=vec4(b,1.);return;}
if(mat==8){b*=.67+sm*.33+g*.11;}
if(mat==16){vec2 q=walluv*vec2(4.3,9.6);q.x+=mod(floor(q.y),2.)*.5;vec2 f=fract(q);float joint=1.-smoothstep(.035,.085,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=.78+grain2(floor(q))*.37;b=mix(b,vec3(.35,.33,.28),joint*.85);relief-=joint*.22;}
if(mat==12){float ripple=noise(p*vec3(4.,1.,6.)+vec3(time*.18,0.,time*.09));float small=noise(p*vec3(19.,1.,25.)+vec3(time*.3,0.,-time*.15));b*=.73+ripple*.22+small*.10;relief+=ripple*.35+small*.07;}
if(mat==10){vec2 q=p.xz*1.32,f=fract(q);float seam=1.-smoothstep(.012,.032,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));b*=.79+grain2(floor(q))*.28; b=mix(b,vec3(.16,.17,.15),seam*.85);relief-=seam*.15; b*=1.-smoothstep(.48,.75,st)*.30;}
// World-space weathering: scratches, oxidation, porous plaster and uneven sheen.
float scrape=1.-smoothstep(.015,.075,abs(noise(p*vec3(7.,115.,47.))-.5));
float patina=smoothstep(.54,.76,st),wear=scrape*smoothstep(.47,.72,sm),wet=smoothstep(.43,.71,fb(p*2.8));
if(mat==4){b=mix(b,b*1.40,wear*.28);b=mix(b,b*vec3(.83,.62,.39),patina*.42);}
if(mat==1)b*=.87+.17*noise(p*45.)+.13*sm;
if(mat==2)b*=1.-wet*.13;
// Original photographic-detail textures layered over authored materials and weathering.
float photoHeight=0.,photoRough=0.;
bool face=mat>=17&&mat<=22;bool infectedFace=mat>=19&&mat<=22;
int layer=photoLayer(mat);
if(textureReady>.5&&layer>=0){
 vec3 q=surfacePos;vec3 localN=normalize(cross(dFdx(q),dFdy(q))+vec3(.000001));
 vec3 tex=photo(q,localN,layer,texScale(mat));
 vec3 mean=atlasMeans[layer],ratio=clamp(tex/max(mean,vec3(.05)),vec3(.35),vec3(1.95));
 float strength=(mat==6||mat==13||face)?.18:(mat==5||mat==14||mat==23)?.70:.84;
 b*=mix(vec3(1.),ratio,strength);
 photoHeight=dot(tex-mean,vec3(.299,.587,.114))*((mat==13||face)?.12:.45);photoRough=-photoHeight*.28;
 // Separate undercoat and accumulated dirt layers share the same surface coordinates.
 if(mat==1||mat==11){float chips=smoothstep(.57,.82,patina+paintWear*.17);vec3 substrate=photo(q,localN,0,1.35)/atlasMeans[0];b=mix(b,vec3(.35,.33,.29)*clamp(substrate,.3,1.7),chips*.70);photoHeight-=chips*.12;}
 if(mat==4){float oxide=patina*smoothstep(.45,.72,sm);vec3 rust=photo(q,localN,8,2.5)/atlasMeans[8];b=mix(b,vec3(.31,.18,.10)*clamp(rust,.35,1.7),oxide*.58);photoRough+=oxide*.13;}
 if(mat==5||mat==13||mat==23){float dirt=smoothstep(.57,.80,fb(q*6.3));vec3 grime=photo(q,localN,5,2.6)/atlasMeans[5];b=mix(b,b*clamp(grime,.35,1.2)*.73,dirt*.39);}
}
// Front-facing albedo projection on sculpted heads; blend toward the skin layer at the temples.
if(face&&(faceReady>.5||(infectedFace&&infectedReady>.5))){int layer=infectedFace?(infectedReady>.5?mat-6:11+(mat-19)%2):mat-8;vec3 q=surfacePos;vec2 uv=clamp(vec2(.5+q.x/.275,.5-q.y/.274),.005,.995);vec3 tex=texture(materialAtlas,vec3(uv,float(layer))).rgb;float front=smoothstep(.005,.055,q.z);vec3 ratio=clamp(tex/max(atlasMeans[layer],vec3(.06)),.14,2.25);
 if(infectedFace){
  // Preserve the photographic albedo's dark eye sockets, lips and tooth contrast rather than lifting them to the skin average.
  vec3 gray=vec3(dot(tex,vec3(.299,.587,.114)));vec3 pale=mix(tex,gray,.27)*vec3(1.02,1.03,.99);pale=clamp((pale-.12)*1.20+.12,.025,.84);
  b=mix(b,pale,front*.99);
  float organic=fb(q*vec3(41.,25.,43.));float lipZone=exp(-pow(q.x/.056,2.)-pow((q.y+.083)/.041,2.));float cheekZone=exp(-pow((q.x-(mat==20?.064:-.059))/.027,2.)-pow((q.y+.033)/.047,2.));float scalpZone=exp(-pow((q.x-.033)/.028,2.)-pow((q.y-.077)/.039,2.));
  float stain=front*smoothstep(.36,.71,organic*.7+max(lipZone*.49,max(cheekZone*.54,scalpZone*.43))*.54);float eye=exp(-pow((abs(q.x)-.042)/.026,2.)-pow((q.y-.013)/.021,2.));
  b*=1.-eye*front*.19;b=mix(b,mix(vec3(.20,.045,.033),vec3(.37,.079,.045),organic),stain*.60);
  photoHeight+=dot(tex-atlasMeans[layer],vec3(.299,.587,.114))*.045;photoRough-=stain*.12;
 }
 else {b=mix(b,b*ratio,front*.98);photoHeight+=dot(tex-atlasMeans[layer],vec3(.299,.587,.114))*.034;}}else if(face){vec3 q=surfacePos;float front=smoothstep(.02,.065,q.z);float eye=exp(-pow((abs(q.x)-.04)/.023,2.)-pow((q.y-.012)/.010,2.)),brow=exp(-pow((abs(q.x)-.04)/.024,2.)-pow((q.y-.031)/.005,2.)),mouth=exp(-pow(q.x/.030,2.)-pow((q.y+.074)/.006,2.));b*=1.-front*min(.62,eye*.48+brow*.38+mouth*.43);}
 // Height-derived normal mapping with fine abrasion and irregular roughness.
float height=sm*.37+noise(p*38.)*.20+relief+photoHeight+wear*(mat==4?.11:.03);
vec3 px=dFdx(p),py=dFdy(p),rx=cross(py,n),ry=cross(n,px);
float det=dot(px,rx);vec3 grad=(rx*dFdx(height)+ry*dFdy(height))/max(abs(det),.00002);
n=normalize(n-grad*sign(det)*(mat==24||mat==25?.0002:mat==27?.0012:mat==6||mat==13||face?.0018:mat==4?.008:mat==2?.018:.025));
float rough=clamp((mat==24?.28:mat==25?.49:mat==26?.69:mat==27?.52:mat==12?.16:mat==4?.30:mat==2?.36:mat==11?.43:mat==9?.61:mat==13?.71:mat==6||face?.57:mat==5||mat==23?.85:.70)+(sm-.5)*.38+photoRough+(mat==4?patina*.32-wear*.16:mat==2?-wet*.19:0.),.12,.97);
float metal=mat==4?mix(.78,.12,patina):0.;
vec3 V=normalize(camera-p),R=reflect(-V,n);
vec3 env=envSample(R,rough*5.);
float ao=1.;
if(p.y<.22 && weapon<.5){for(int i=0;i<18;i++){if(i>=shadowCount)break;vec4 o=shadowBodies[i];float r=length((p.xz-o.xy)/max(o.z,.12));ao*=1.-.52*exp(-r*r*1.7)*o.w;}}
if(mat==1)ao*=.58+.42*smoothstep(0.,.43,p.y);
float edge=min(fract(p.x/1.65),1.-fract(p.x/1.65));float edge2=min(fract(p.z/1.65),1.-fract(p.z/1.65));if(mat==2)ao*=.84+.16*smoothstep(0.,.12,min(edge,edge2));
// Diffuse indirect irradiance and local first-bounce approximation.
vec3 F=fresnel(mix(vec3(.04),b,metal),max(0.,dot(n,V)));
vec3 irradiance=envSample(n,6.)*vec3(.38,.39,.37)+vec3(.14,.15,.14)+outdoor*vec3(.32,.25,.17)*(.45+.55*max(n.y,0.));
vec3 color=(b*(1.-metal)*(1.-F)*irradiance+env*F*(1.-rough*.67)*.38)*ao;
if(outdoor>.5){vec3 sunlight=vec3(2.5,1.62,.84);color+=sunlight*brdf(n,V,sunDirection,b,rough,metal)*2.6*sunVisibility(p,n)*ao;}
for(int i=0;i<8;i++){if(i>=count)break;vec3 v=lp[i]-p;float r=length(v);vec3 L=v/max(r,.01);float flick=.91+.09*sin(time*8.7+float(i)*11.);float visibility=1.;
 if(lightIndices[i]>=0&&weapon<.5){vec2 coord=(p.xz+n.xz*.12)/vec2(51.15,41.25);visibility=texture(wallVisibility,vec3(clamp(coord,.001,.999),float(lightIndices[i]))).r;}
 vec3 radiance=lc[i]*flick/(1.+r*r*.16)*mix(.045,1.,visibility);
 color+=radiance*brdf(n,V,L,b,rough,metal)*3.2*ao;
 // Broad, color-tinted bounce from the floor and neighboring surfaces.
 float bounce=(.09+.09*max(0.,-n.y))/(1.+r*r*.09);
 color+=lc[i]*b*(1.-metal)*bounce*vec3(.72,.85,.65)*ao*mix(.12,1.,visibility);
 if(mat==6||mat==13||face)color+=b*radiance*(infectedFace||mat==13?vec3(.23,.12,.07):vec3(.48,.16,.085))*pow(max(0.,dot(-n,L)),1.6)*.55;
}
vec3 v=p-camera;vec3 ray=normalize(v);vec3 spotRay=normalize(p-torchOrigin);float cone=smoothstep(.87,.986,dot(spotRay,torchForward));
float shadow=spotVisibility(p,n,-spotRay);
if(torch>.0&&cone>.002)color+=vec3(.95,.98,1.)*cone*torch*brdf(n,V,-spotRay,b,rough,metal)*4.8*shadow/(1.+d*d*.025);
if(flash>.01)color+=vec3(1.,.6,.16)*flash*brdf(n,V,-ray,b,rough,metal)*3.6/(1.+d*d*.13);
if(weapon>.5)color+=b*vec3(.26,.30,.27)+env*F*.12;
if((mat==2||mat==12)&&reflectionOn>.5&&reflectionPass<.5&&weapon<.5&&p.y<.05){vec2 uv=gl_FragCoord.xy/resolution;vec2 shift=vec2(noise(p*21.+vec3(time*.17,0.,0.))-.5,noise(p*23.+8.+vec3(0.,0.,time*.19))-.5)*(.003+rough*.012);vec3 refl=texture(mirrorTex,clamp(uv+shift,.002,.998)).rgb;float fresnel=pow(1.-max(.0,dot(V,normalize(n))),3.);float wet=smoothstep(.35,.63,st);color=mix(color,refl,(mat==12?(.20+.45*fresnel):(.06+.20*fresnel)*wet)*(1.-rough*.55));}
// Analytic integral of exponentially decaying fog along the actual camera ray.
float y0=max(0.,camera.y),y1=max(0.,p.y),dy=(y1-y0)*fogFalloff;
float avgDensity=abs(dy)<.001?exp(-y0*fogFalloff):(exp(-y0*fogFalloff)-exp(-y1*fogFalloff))/dy;
float opticalDepth=d*(.006+fogDensity*max(0.,avgDensity)),haze=1.-exp(-opticalDepth);
vec3 fog=outdoor>.5?mix(vec3(.46,.41,.34),vec3(.73,.49,.24),pow(max(0.,dot(ray,sunDirection)),5.)):atmosphere;
if(weapon<.5)color=mix(color,fog,clamp(haze,0.,.90));
// Integrate scattering along the visible eye ray; light shafts stop at opaque surfaces.
if(reflectionPass<.5&&weapon<.5){
 float path=min(d,24.),integral=(1.-exp(-path*.13))/.13*(.75+.25*noise((camera+ray*path*.45)*.72+vec3(0,time*.045,0)));
 if(torch>.0&&cone>.002)color+=vec3(.17,.22,.18)*pow(cone,2.5)*torch*integral*.064;
 int shafts=renderTier>1.5?3:renderTier>.5?2:1;
 for(int i=0;i<3;i++){
  if(i>=count||i>=shafts)break;float t=clamp(dot(lp[i]-camera,ray),0.,d);float a=length(lp[i]-camera-ray*t);
  float reach=1.-exp(-t*.27);color+=lc[i]*exp(-a*a*.65)*reach*.036;
 }
}
color=color/(1.+max(color-.65,0.)*.55);color=pow(max(color,0.),vec3(.84))*(.96+g*.07);if(weapon>.5){float lum=dot(color,vec3(.2126,.7152,.0722));color=mix(vec3(lum),color,.88);color=mix(color*vec3(.97,1.005,1.025),color*vec3(1.055,1.02,.96),smoothstep(.2,.78,lum));color=(color-.18)*1.07+.18;}
pixel=vec4(max(color,0.),1.);} `;
function compile(g,type,s){let sh=g.createShader(type);g.shaderSource(sh,s);g.compileShader(sh);if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh));return sh}
function link(g){let p=g.createProgram();g.attachShader(p,compile(g,g.VERTEX_SHADER,vs));g.attachShader(p,compile(g,g.FRAGMENT_SHADER,fs));g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));return p}
const mul=(c,n)=>c.map(x=>x*n),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],sub=(a,b)=>a.map((x,i)=>x-b[i]),norm=a=>{let l=Math.hypot(...a)||1;return a.map(x=>x/l)};
class Mesh{
 constructor(){this.a=[];this.tf=null;this.uvTF=null;this.detail=false}
 v(p,n,c,m){let local=this.uvTF?this.uvTF(p):p;if(this.tf){p=this.tf(p,false);n=this.tf(n,true)}this.a.push(...p,...n,...c,m,...local)}
 tri(a,b,c,col,m=0,ns){let n=norm(cross(sub(b,a),sub(c,a)));this.v(a,ns?.[0]||n,col,m);this.v(b,ns?.[1]||n,col,m);this.v(c,ns?.[2]||n,col,m)}
 quad(a,b,c,d,col,m=0){this.tri(a,b,c,col,m);this.tri(a,c,d,col,m)}
 box(x,y,z,w,h,d,col,m=0,rot=0){let co=Math.cos(rot),si=Math.sin(rot),pt=(a,b,c)=>[x+a*co+c*si,y+b,z-a*si+c*co];// Inset face polygons, twelve chamfer faces and eight corner caps.
 let min=Math.min(w,h,d);
 // Curved bevels are reserved for close-up equipment; distant architecture stays efficient.
 if(this.detail&&min>=.045&&m!==7&&m!==8){
  let half=[w/2,h/2,d/2],r=Math.min(.055,min*.16),core=half.map(v=>v-r);
  const grid=h=>[-h,-h+r*.52,-h+r,h-r,h-r*.52,h];
  for(let a=0;a<3;a++)for(let sign of [-1,1]){
   let [b,c]=[0,1,2].filter(i=>i!==a),us=grid(half[b]),vs=grid(half[c]);
   const point=(u,v)=>{let q=[0,0,0];q[a]=sign*half[a];q[b]=u;q[c]=v;let base=q.map((x,i)=>Math.max(-core[i],Math.min(core[i],x))),n=norm(sub(q,base)),P=base.map((x,i)=>x+n[i]*r);return {p:pt(...P),n:[n[0]*co+n[2]*si,n[1],-n[0]*si+n[2]*co]};};
   for(let i=0;i<us.length-1;i++)for(let j=0;j<vs.length-1;j++){let A=point(us[i],vs[j]),B=point(us[i+1],vs[j]),C=point(us[i+1],vs[j+1]),D=point(us[i],vs[j+1]);this.tri(A.p,B.p,C.p,col,m,[A.n,B.n,C.n]);this.tri(A.p,C.p,D.p,col,m,[A.n,C.n,D.n]);}
  }return;
 }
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
 ell(x,y,z,rx,ry,rz,col,m=0,rows=6,cols=10,rot=0){if(this.detail&&Math.max(rx,ry,rz)>.025){rows=Math.min(24,Math.ceil(rows*1.55));cols=Math.min(38,Math.ceil(cols*1.55));}const pt=(a,b)=>{let nx=Math.sin(a)*Math.cos(b),ny=Math.cos(a),nz=Math.sin(a)*Math.sin(b),Y=ny*ry,Z=nz*rz,c=Math.cos(rot),s=Math.sin(rot);return {p:[x+nx*rx,y+Y*c-Z*s,z+Y*s+Z*c],n:norm([nx/Math.max(rx,.001),ny/Math.max(ry,.001)*c-nz/Math.max(rz,.001)*s,ny/Math.max(ry,.001)*s+nz/Math.max(rz,.001)*c])}};for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){let a=pt(i*PI/rows,j*PI*2/cols),b=pt((i+1)*PI/rows,j*PI*2/cols),c=pt((i+1)*PI/rows,(j+1)*PI*2/cols),d=pt(i*PI/rows,(j+1)*PI*2/cols);this.tri(a.p,b.p,c.p,col,m,[a.n,b.n,c.n]);this.tri(a.p,c.p,d.p,col,m,[a.n,c.n,d.n])}}
 // Limb cross-sections shaped around bone and muscle rather than uniform cylinders.
 limb(a,b,profiles,col,mat,sides=12){let v=norm(sub(b,a)),u=norm(cross(v,Math.abs(v[1])>.8?[1,0,0]:[0,1,0])),q=cross(v,u);if(this.detail)sides=Math.min(28,Math.ceil(sides*1.5));
  let rings=profiles.map(([f,r1,r2])=>Array.from({length:sides},(_,j)=>{let theta=j*2*PI/sides,radial=u.map((n,i)=>n*Math.cos(theta)*r1+q[i]*Math.sin(theta)*r2);return{p:a.map((n,i)=>n+(b[i]-n)*f+radial[i]),n:norm(u.map((n,i)=>n*Math.cos(theta)/r1+q[i]*Math.sin(theta)/r2))}}));
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){let k=(j+1)%sides,A=rings[i][j],B=rings[i][k],C=rings[i+1][k],D=rings[i+1][j];this.tri(A.p,B.p,C.p,col,mat,[A.n,B.n,C.n]);this.tri(A.p,C.p,D.p,col,mat,[A.n,C.n,D.n]);}
 }
 // Ring-lofted surfaces with continuous vertex normals, used for anatomical forms.
 loft(rings,col,mat=5,sides=14,deform=null){if(this.detail){sides=Math.min(42,Math.ceil(sides*1.5));let source=rings;const spline=(a,b,c,d,t)=>.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t*t*t);rings=[];for(let i=0;i<source.length-1;i++){let a=source[Math.max(0,i-1)],b=source[i],c=source[i+1],d=source[Math.min(source.length-1,i+2)];for(let k=0;k<2;k++)rings.push(b.map((v,j)=>j>=3?Math.max(.001,spline(a[j],v,c[j],d[j],k/2)):spline(a[j],v,c[j],d[j],k/2)));}rings.push(source.at(-1));}let verts=rings.map(([y,x,z,rx,rz])=>Array.from({length:sides},(_,j)=>{let a=j*2*PI/sides;let v=[x+Math.cos(a)*rx,y,z+Math.sin(a)*rz];return deform?deform(v):v}));
  let normals=verts.map((row,i)=>row.map((p,j)=>{let tangent=sub(row[(j+1)%sides],row[(j+sides-1)%sides]),vertical=sub(verts[Math.min(i+1,verts.length-1)][j],verts[Math.max(i-1,0)][j]);return norm(cross(vertical,tangent));}));
  for(let i=0;i<verts.length-1;i++)for(let j=0;j<sides;j++){let k=(j+1)%sides,A=verts[i][j],B=verts[i][k],C=verts[i+1][k],D=verts[i+1][j],na=normals[i][j],nb=normals[i][k],nc=normals[i+1][k],nd=normals[i+1][j];this.tri(A,B,C,col,mat,[na,nb,nc]);this.tri(A,C,D,col,mat,[na,nc,nd]);}
 }
 tube(a,b,r1,r2,col,m=4,sides=9){if(this.detail&&Math.max(r1,r2)>.025)sides=Math.min(32,Math.ceil(sides*1.5));let v=norm(sub(b,a)),u=norm(cross(v,Math.abs(v[1])>.8?[1,0,0]:[0,1,0])),q=cross(v,u),pt=(p,r,t)=>p.map((x,i)=>x+r*(Math.cos(t)*u[i]+Math.sin(t)*q[i]));for(let i=0;i<sides;i++){let t=i*2*PI/sides,k=(i+1)*2*PI/sides,p=pt(a,r1,t),n=pt(a,r1,k),s=pt(b,r2,k),e=pt(b,r2,t);let nt=norm(sub(p,a)),nk=norm(sub(n,a));this.tri(p,n,s,col,m,[nt,nk,nk]);this.tri(p,s,e,col,m,[nt,nk,nt]);this.tri(a,n,p,col,m);this.tri(b,e,s,col,m)}}
}
const rand=(seed)=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296};
function roomMesh(map){if(map.theme)return campaignMesh(map);const {MAP,props,lights,panel,intel,exit}=map;let m=new Mesh(),r=rand(982);
for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++)if(!MAP[z][x]){let x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL,p=at(x,z),hall=x>12&&x<18;
 m.quad([x0,0,z1],[x1,0,z1],[x1,0,z0],[x0,0,z0],mul(hall?[.39,.42,.37]:z<9?[.40,.37,.30]:[.36,.39,.34],.9+r()*.19),hall?2:9);m.quad([x0,3.25,z0],[x1,3.25,z0],[x1,3.25,z1],[x0,3.25,z1],[.36,.365,.34],10);
 for(let [dx,dz]of [[1,0],[-1,0],[0,1],[0,-1]])if(MAP[z+dz]?.[x+dx]){let xx=p.x+dx*CELL/2,zz=p.z+dz*CELL/2,co=dx?0:1,si=dx?1:0,pt=(a,y,o=0)=>[xx+a*co-dx*o,y,zz+a*si-dz*o],color=hall?[.62,.63,.59]:z<9?[.65,.62,.56]:[.56,.59,.55];let border=x===1||x===W-2||z===1||z===H-2,window=border&&(x+z)%5===0&&((dx&&((x===1&&dx<0)||(x===W-2&&dx>0)))||(dz&&((z===1&&dz<0)||(z===H-2&&dz>0))));
 if(window){m.quad(pt(-CELL/2,0),pt(CELL/2,0),pt(CELL/2,1.12),pt(-CELL/2,1.12),color,1);m.quad(pt(-CELL/2,2.68),pt(CELL/2,2.68),pt(CELL/2,3.25),pt(-CELL/2,3.25),color,1);m.quad(pt(-.82,1.12,.02),pt(.82,1.12,.02),pt(.82,2.68,.02),pt(-.82,2.68,.02),[.25,.40,.41],8);for(let a of [-.73,0,.73]){let b=pt(a,1.90,.07);m.box(...b,dx?.05:.065,1.58,dz?.05:.065,C.dark,4)}for(let y of [1.15,1.9,2.65]){let a=pt(0,y,.065);m.box(...a,dx?.06:1.58,.065,dz?.06:1.58,C.dark,4)}let sill=pt(0,1.09,.12);m.box(...sill,dx?.29:1.62,.13,dz?.29:1.62,[.51,.51,.45],1);
 for(let j=0;j<2;j++){let a=pt(0,1.35+j*.72,.12);m.box(...a,dx?.08:1.55,.15,dz?.08:1.55,C.wood,3)}
 for(let i=0;i<5;i++){let a=pt(-.68+i*.27,1.38+i*.14,.09),b=pt(-.6+i*.24,1.57+i*.14,.091);m.tube(a,b,.005,.003,[.44,.56,.56],8,4);}
 }
 else{m.quad(pt(-CELL/2,0),pt(CELL/2,0),pt(CELL/2,3.25),pt(-CELL/2,3.25),mul(color,.92+r()*.14),1);m.quad(pt(-CELL/2,.14,.012),pt(CELL/2,.14,.012),pt(CELL/2,1.02,.012),pt(-CELL/2,1.02,.012),hall?[.37,.46,.43]:[.39,.41,.36],hall?11:1);let a=pt(0,.10,.028);m.box(...a,dx?.08:CELL,.19,dz?.08:CELL,[.19,.21,.17],3);a=pt(0,1.04,.028);m.box(...a,dx?.045:CELL,.047,dz?.045:CELL,C.dark,4)}
 // Trim boards, recessed service fittings, chipped paint and concrete rubble.
 let top=pt(0,3.15,.045);m.box(...top,dx?.09:CELL,.10,dz?.09:CELL,[.40,.40,.36],1);
 if(!window&&(x+z)%4===0){
  const socket=pt(.33,.38,.035);m.box(...socket,dx?.026:.12,.11,dz?.026:.12,[.68,.66,.58],1);
  for(let a of [.31,.35]){let hole=pt(a,.38,.05);m.box(...hole,dx?.007:.013,.025,dz?.007:.013,C.dark,8);}
 }
 if(!window&&(x*3+z)%9===0){
  m.tube(pt(-.54,.18,.064),pt(-.54,2.97,.064),.014,.014,[.39,.38,.32],4,6);
  let junction=pt(-.54,1.32,.067);m.box(...junction,dx?.075:.15,.20,dz?.075:.15,[.41,.42,.38],4);
  for(let y of [.53,1.95,2.73]){let clamp=pt(-.54,y,.06);m.box(...clamp,dx?.07:.072,.035,dz?.07:.072,C.rust,4);}
 }
 if(!window&&(x+z)%6===0){let y=1.86,canvas=pt(.02,y,.045);
  m.box(...canvas,dx?.032:.40,.52,dz?.032:.40,[.58,.56,.44],3);
  m.quad(pt(-.16,y-.21,.065),pt(.16,y-.21,.065),pt(.16,y+.21,.065),pt(-.16,y+.21,.065),[.45,.43,.35],8);
  m.quad(pt(-.14,y+.12,.071),pt(.14,y+.12,.071),pt(.14,y+.19,.071),pt(-.14,y+.19,.071),[.36,.19,.13],8);
  for(let j=0;j<4;j++){let line=pt(-.015,y+.055-j*.047,.074);m.box(...line,dx?.006:.23-j*.026,.007,dz?.006:.23-j*.026,[.24,.24,.19],8);}
 }
 if((x+z)%5===0){
  let ox=(r()-.5)*.9;for(let i=0;i<3;i++){let a=pt(ox+(r()-.5)*.45,.028+r()*.025,.13+r()*.13);m.box(...a,.12+r()*.13,.035+r()*.05,.08+r()*.1,[.47,.43,.37],8,r()*PI);}
 }
 if((x+z)%8===0&&!window){let a=pt(0,2.05,.04);m.box(...a,dx?.06:.46,.65,dz?.06:.46,C.wood,3);let b=pt(0,2.05,.08);m.box(...b,dx?.03:.37,.54,dz?.03:.37,[.28,.31,.25],5)}
 }
 if(r()<.28){let a=p.x+(r()-.5)*.8,b=p.z+(r()-.5)*.8;for(let j=0;j<4;j++)m.box(a+(r()-.5)*.55,.025+j*.01,b+(r()-.5)*.55,.10+r()*.24,.02+r()*.035,.12+r()*.28,mul([.40,.37,.31],.62+r()*.5),8,r()*6.28)}
 if(r()<.06)m.box(p.x,.017,p.z,.4+r(),.02,.23+r()*.4,[.16,.20,.15],8,r()*PI);
 if((x*17+z*13)%11===0){for(let j=0;j<3;j++){let a=p.x+(r()-.5)*.85,b=p.z+(r()-.5)*.85,rot=r()*PI;
  m.box(a,.011+j*.001,b,.19+r()*.15,.007,.17+r()*.12,[.57,.54,.44],8,rot);
  for(let k=0;k<3;k++)m.box(a,.016+j*.001,b+(k-1)*.035,.12,.003,.008,[.32,.32,.27],8,rot);
 }}
 if((x+z*2)%13===0){let a=p.x+.26,b=p.z-.13;m.tube([a,.018,b],[a,.045,b+.17],.033,.033,[.28,.31,.29],4,9);m.tube([a,.017,b+.015],[a,.04,b+.02],.034,.034,C.cream,4,9);}
 if((x+z)%9===0){m.box(p.x,3.185,p.z,.64,.045,.64,[.31,.33,.30],4);for(let j=0;j<7;j++)m.box(p.x-.23+j*.077,3.157,p.z,.019,.025,.53,[.13,.15,.13],4);}
 if((x%5===0)&&(z%4===0)){let a=p.x,b=p.z;m.tube([a-.6,3.16,b],[a+.6,3.16,b],.019,.019,C.dark,4,6);m.tube([a,3.16,b],[a+.12,2.87,b+.12],.012,.012,C.rust,4,6);}
 if(hall&&z%3===0)m.box(p.x,3.08,p.z,1.48,.22,.13,C.dark,4);
}
for(let z=2;z<23;z+=2)for(let x of [13,17]){let p=at(x,z);m.tube([p.x,2.94,p.z-CELL],[p.x,2.94,p.z+CELL],.072,.072,C.rust,4);m.box(p.x,3.12,p.z,.24,.09,.18,C.metal,4)}
for(let p of lights){m.box(p.x,3.15,p.z,1.30,.15,.31,[.35,.37,.34],4);m.box(p.x,3.055,p.z,1.18,.055,.24,[.13,.15,.14],4);for(let dz of [-.064,.064])m.tube([p.x-.53,3.012,p.z+dz],[p.x+.53,3.012,p.z+dz],.023,.023,p.color.map(v=>Math.min(1,v*1.32)),7,12);for(let a of [-.57,.57])m.box(p.x+a,3.01,p.z,.10,.05,.24,[.49,.49,.43],4);for(let dz of [-.13,.13])m.box(p.x,3.015,p.z+dz,1.23,.06,.023,C.metal,4);m.tube([p.x+.64,3.19,p.z],[p.x+.79,3.19,p.z],.016,.016,C.dark,4,7)}
for(let p of props){furniture(m,p,r);propDetails(m,p,r)}
for(let z of [5,11,19])for(let x of [12,18]){let p=at(x,z);for(let f of [-1,1])m.box(p.x,1.57,p.z+f*CELL*.5,.34,3.14,.11,C.wood,3);m.box(p.x,2.77,p.z,.35,.15,CELL,C.wood,3)}
let ep=exit;m.box(ep.x,1.38,ep.z+.74,2.33,2.76,.16,C.dark,4);for(let x of [-.59,.59]){m.box(ep.x+x,1.42,ep.z+.63,1.08,2.56,.07,[.31,.36,.32],4);m.box(ep.x+x,1.21,ep.z+.56,.7,.065,.07,C.yellow,4)}m.box(ep.x,2.94,ep.z+.6,1.9,.39,.14,C.dark,4);lettering(m,ep.x,2.94,ep.z+.51,'EXIT',.09,[.49,.88,.51]);
let pn=panel;m.box(pn.x,1.10,pn.z,.6,1.3,.4,C.dark,4);m.box(pn.x,1.17,pn.z-.22,.51,.63,.045,[.33,.40,.35],4);lettering(m,pn.x,1.45,pn.z-.25,'POWER',.045,[.9,.72,.35]);m.tube([pn.x-.21,1.76,pn.z],[pn.x-.21,3.04,pn.z],.045,.045,C.dark);
m.box(intel.x,.045,intel.z,.40,.07,.28,C.cream,3);
for(let [x,z,txt]of [[15,2,'SECTOR A'],[14,9,'STAIR B'],[15,16,'SECTOR 3'],[23,19,'UTILITY'],[4,5,'GENESIS']]){let p=at(x,z);m.box(p.x,2.82,p.z,1.92,.36,.065,C.dark,4);lettering(m,p.x,2.82,p.z-.043,txt,.041,[.68,.79,.66]);}
return m}
const patterns={A:['010','101','111','101','101'],B:['110','101','110','101','110'],C:['011','100','100','100','011'],E:['111','100','110','100','111'],G:['011','100','101','101','011'],I:['111','010','010','010','111'],L:['100','100','100','100','111'],N:['101','111','111','111','101'],O:['010','101','101','101','010'],P:['110','101','110','100','100'],R:['110','101','110','101','101'],S:['011','100','010','001','110'],T:['111','010','010','010','010'],U:['101','101','101','101','111'],W:['101','101','111','111','101'],X:['101','101','010','101','101'],Y:['101','101','010','010','010'],'3':['110','001','010','001','110']};
Object.assign(patterns,{V:['101','101','101','101','010'],D:['110','101','101','101','110'],F:['111','100','110','100','100'],H:['101','101','111','101','101'],J:['001','001','001','101','111'],K:['101','101','110','101','101'],M:['101','111','111','101','101'],Q:['111','101','101','111','001'],Z:['111','001','010','100','111'],'0':['111','101','101','101','111'],'1':['010','110','010','010','111'],'2':['111','001','111','100','111'],'4':['101','101','111','001','001'],'5':['111','100','111','001','111'],'6':['111','100','111','101','111'],'7':['111','001','010','010','010'],'8':['111','101','111','101','111'],'9':['111','101','111','001','111']});
function lettering(m,x,y,z,txt,s,col){for(let i=0;i<txt.length;i++){let p=patterns[txt[i]];if(!p)continue;for(let j=0;j<5;j++)for(let k=0;k<3;k++)if(p[j][k]==='1')m.box(x+((txt.length-1)/2-i)*s*4+(1-k)*s,y+(2-j)*s,z,s*.88,s*.88,.007,col,7)}}
function furniture(m,p,r){let{x,z,w,d,h,type}=p,leg=(a,b)=>m.box(x+a,.145,z+b,.075,.29,.075,C.dark,4);
if(type==='bed'){m.box(x,.39,z,w,.32,d,C.wood,3);m.box(x,.59,z,w*.96,.19,d*.94,[.49,.49,.38],5);m.box(x-w*.36,.73,z,w*.23,.13,d*.75,[.56,.54,.45],5);m.box(x+w*.13,.70,z,w*.61,.07,d*.94,[.25,.35,.33],5);m.box(x-w*.49,.71,z,.10,.65,d,C.wood,3);for(let a of [-w*.41,w*.41])for(let b of [-d*.38,d*.38])leg(a,b)}
else if(type==='sofa'){m.box(x,.36,z,w,.43,d,[.28,.31,.24],5);m.box(x,.79,z+d*.35,w,.65,d*.29,[.29,.33,.26],5);for(let a of [-1,1])m.box(x+a*w*.44,.70,z,.18,.42,d*.94,[.27,.31,.24],5);for(let a of [-.25,.25])m.box(x+a*w,.60,z-d*.09,w*.43,.15,d*.64,[.37,.38,.29],5)}
else if(type==='table'){m.box(x,h*.82,z,w,.11,d,C.wood,3);for(let a of [-w*.43,w*.43])for(let b of [-d*.4,d*.4])m.box(x+a,h*.4,z+b,.08,h*.78,.08,C.wood,3);m.box(x-.15,h*.82+.07,z+.05,.29,.045,.22,C.cream,3);m.box(x+.14,h*.82+.09,z-.14,.19,.08,.15,C.dark,4)}
else if(type==='barrel'){m.tube([x,.05,z],[x,h,z],w*.43,w*.43,C.rust,4,12);for(let y of [.18,.46,.76])m.tube([x,y,z],[x,y+.045,z],w*.46,w*.46,C.metal,4,12)}
else if(type==='shelf'){for(let a of [-1,1])for(let b of [-1,1])m.box(x+a*w*.46,h*.64,z+b*d*.43,.065,h*1.28,.075,C.metal,4);for(let y of [.16,.57,1.02]){m.box(x,y,z,w,.065,d,C.wood,3);for(let j=0;j<3;j++)if(r()>.35)m.box(x+(r()-.5)*w*.68,y+.12,z+(r()-.5)*d*.5,.14+r()*.12,.2,.15+r()*.1,[.40+r()*.18,.37+r()*.12,.25],3,r()*.3)}}
else {m.box(x,h*.5,z,w,h,d,C.wood,3);for(let y of [.19,.42,.65]){m.box(x,y,z-d*.52,w*.88,.19,.06,mul(C.wood,1.15),3);m.box(x,y,z-d*.59,.22,.04,.05,C.metal,4)}}}
function propDetails(m,p,r){let {x,z,w,d,h,type}=p;
 if(type==='bed'||type==='sofa'){let y=type==='bed'?.67:.67;for(let a of [-w*.43,w*.43])m.tube([x+a,y,z-d*.43],[x+a,y,z+d*.43],.008,.008,[.58,.55,.43],5,6);for(let b of [-d*.43,d*.43])m.tube([x-w*.43,y,z+b],[x+w*.43,y,z+b],.008,.008,[.58,.55,.43],5,6);}
 if(type==='table'){let y=h*.82+.08;m.box(x-w*.23,y,z-d*.19,.22,.023,.29,[.49,.34,.24],3,.14);m.tube([x+w*.28,y,z+d*.18],[x+w*.28,y+.125,z+d*.18],.038,.039,[.47,.49,.45],4,12);m.tube([x+w*.28,y+.122,z+d*.18],[x+w*.28,y+.127,z+d*.18],.037,.037,[.18,.19,.17],4,12);}
 if(type==='shelf'){for(let y of [.16,.57,1.02])for(let i=0;i<2;i++){let a=x+(i-.5)*w*.65,b=z+d*.26;m.box(a,y+.055,b,.14,.09,.12,[.47,.43,.35],3);m.box(a,y+.055,b+.061,.105,.04,.008,[.64,.59,.44],8);}}
}
// Campaign art uses the authored map topology, not the Day Zero room meshes.
function campaignMesh(map){
 const {MAP,theme,lights,props,start,exit,intel,objectives}=map,m=new Mesh(),r=rand(700+map.level*137),style=theme.style;
 const outdoors=theme.outdoor,industrial=['power','factory','sewer','core','bio'].includes(style);
 const floor=(x,z)=>{let p=at(x,z),a=x*CELL,b=z*CELL;let mat=theme.floorMat,color=mul(theme.floor,.88+r()*.22);
  if(style==='flood'){if(x%8===0||z%8===0){mat=8;color=mul(theme.floor,.84)}else if((x+z)%9===0){mat=8;color=mul(theme.floor,1.17)}}
  if(style==='station'&&z>=10&&z<=14){mat=8;color=[.28,.29,.27]}
  if(style==='sewer'&&x%6<2){mat=2;color=[.37,.39,.34]}
  m.quad([a,0,b+CELL],[a+CELL,0,b+CELL],[a+CELL,0,b],[a,0,b],color,mat);
  if(style==='station'&&(z===10||z===14)){m.box(p.x,.015,p.z,CELL,.022,.11,[.72,.59,.20],4);}
  if(style==='station'&&(z===11||z===13)){m.box(p.x,.035,p.z,CELL,.07,.06,C.metal,4);if(x%2===0)m.box(p.x,.016,p.z,.14,.025,3.4,C.wood,3);}
  if(style==='flood'&&x%5===0&&!MAP[z][x+1])m.box(p.x,.023,p.z,.055,.01,.7,[.58,.56,.38],8);
  if((style==='power'||style==='army'||style==='perimeter'||style==='factory')&&x%5===1&&z%2===0)m.box(p.x,.012,p.z,.10,.013,.74,[.65,.55,.21],8);
 };
 for(let z=1;z<H-1;z++)for(let x=1;x<W-1;x++)if(!MAP[z][x]){
  const p=at(x,z),x0=x*CELL,z0=z*CELL,x1=x0+CELL,z1=z0+CELL;floor(x,z);
  if(!outdoors){m.quad([x0,3.25,z0],[x1,3.25,z0],[x1,3.25,z1],[x0,3.25,z1],theme.ceiling,10);
   if(industrial&&z%3===0){m.tube([x0,3.03,p.z],[x1,3.03,p.z],.07,.07,C.rust,4,9);m.box(p.x,3.15,p.z,.21,.12,.22,C.metal,4);}
   if(style==='station'&&x%3===0)m.box(p.x,3.08,p.z,.22,.25,CELL,C.dark,4);
  }
  for(let [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]])if(MAP[z+dz]?.[x+dx]){
   const xx=p.x+dx*CELL/2,zz=p.z+dz*CELL/2,back=(a,y,o=0)=>[xx+a*(dx?0:1)-dx*o,y,zz+a*(dx?1:0)-dz*o],col=mul(theme.wall,.85+r()*.22);
   const border=x===1||x===W-2||z===1||z===H-2;
   let wallHeight=outdoors?(style==='flood'?6.2+(border?2.0:0):style==='tower'?(border?1.65:4.3):style==='army'||style==='perimeter'?(border?3.15:3.6):3.25):3.25;
   m.quad(back(-CELL/2,0),back(CELL/2,0),back(CELL/2,wallHeight),back(-CELL/2,wallHeight),col,style==='flood'&&(x+z)%3===0?16:1);
   if(!outdoors||style==='flood'){m.quad(back(-CELL/2,.12,.013),back(CELL/2,.12,.013),back(CELL/2,1.06,.013),back(-CELL/2,1.06,.013),theme.lower,style==='hospital'||style==='station'||style==='sewer'?11:1);let v=back(0,.12,.03);m.box(...v,dx?.065:CELL,.19,dz?.065:CELL,C.dark,4);}
   if(outdoors&&style==='flood'){
    // Deep eaves, projecting masonry courses, drainage and layered window surrounds.
    for(let y of [1.12,3.03,5.23,wallHeight-.12]){if(y>=wallHeight)continue;let trim=back(0,y,.15);m.box(...trim,dx?.28:CELL,.12,dz?.28:CELL,mul(col,.84),1);}
    if((x+z)%4===0){let pillar=back(-CELL*.42,wallHeight*.5,.14);m.box(...pillar,dx?.24:.20,wallHeight,dz?.24:.20,mul(col,.88),1);}
    if((x*3+z)%7===0){m.tube(back(.65,.18,.17),back(.65,wallHeight-.16,.17),.032,.032,C.rust,4,11);for(let y=1.1;y<wallHeight;y+=1.65){let bracket=back(.65,y,.175);m.box(...bracket,dx?.09:.11,.047,dz?.09:.11,C.metal,4);}}
    let curb=back(0,.065,.14);m.box(...curb,dx?.30:CELL,.13,dz?.30:CELL,mul(col,.74),10);
    for(let y=1.9;y<wallHeight-.7;y+=2.15){let a=back(0,y,.045);m.box(...a,dx?.09:1.15,.95,dz?.09:1.15,[.35,.36,.33],4);
     for(let t of [-.28,.28]){let v=back(t,y,.102);m.box(...v,dx?.025:.50,.82,dz?.025:.50,[.16,.22,.23],8);let sash=back(t,y,.13);m.box(...sash,dx?.035:.52,.033,dz?.035:.52,mul(C.metal,.72),4);}
     for(let side of [-1,1]){let frame=back(side*.59,y,.135);m.box(...frame,dx?.16:.10,1.08,dz?.16:.10,mul(col,1.06),1);}
     let lintel=back(0,y+.53,.15);m.box(...lintel,dx?.24:1.34,.13,dz?.24:1.34,mul(col,1.08),1);
     let sill=back(0,y-.5,.11);m.box(...sill,dx?.25:1.27,.08,dz?.25:1.27,[.49,.46,.39],1);}
    if((x+z)%3===0){let anchor=(r()-.5)*1.0,top=wallHeight-.12,drop=1.1+r()*2.5;for(let j=0;j<14;j++){let y=top-j*drop/14,a=anchor+Math.sin(j*.47+x)*.16;let b=back(a,y,.14),c=back(anchor+Math.sin((j+1)*.47+x)*.16,y-drop/14,.14);m.tube(b,c,.009,.006,[.22,.24,.12],3,5);for(let k=0;k<3;k++){let off=(r()-.5)*.38,w=.045+r()*.065,hh=.08+r()*.10,leaf=[.16+r()*.16,.21+r()*.17,.08+r()*.10];let leafCenter=back(a+off,y+(r()-.5)*.13,.19+r()*.08);let [lx,ly,lz]=leafCenter,a0=[lx-w*(dx?.35:1),ly,lz-w*(dz?.35:1)],a1=[lx,ly+hh,lz],a2=[lx+w*(dx?.35:1),ly,lz+w*(dz?.35:1)],a3=[lx,ly-hh,lz];m.tri(a0,a1,a2,leaf,5);m.tri(a0,a2,a3,mul(leaf,.84),5);}}}
   }else if(outdoors){let v=back(0,wallHeight-.06,.06);m.box(...v,dx?.18:CELL,.13,dz?.18:CELL,C.metal,4);if((x+z)%3===0){let k=back(0,wallHeight*.69,.055);m.box(...k,dx?.07:.11,wallHeight*.56,dz?.07:.11,C.dark,4);}}
   else{
    let v=back(0,3.15,.055);m.box(...v,dx?.09:CELL,.13,dz?.09:CELL,mul(theme.wall,.68),1);
    if((x+z)%5===0){let q=back(0,1.75,.055);m.box(...q,dx?.04:.64,.36,dz?.04:.64,mul(theme.lower,.8),4);for(let j of [-1,0,1]){let a=back(j*.17,1.75,.083);m.box(...a,dx?.015:.13,.20,dz?.015:.13,[.47,.48,.42],8);}}
    if(industrial&&(x+z)%4===0){m.tube(back(-.49,.18,.11),back(-.49,3.10,.11),.075,.075,C.rust,4,8);for(let y of [.55,1.65,2.65]){let a=back(-.49,y,.1);m.box(...a,dx?.19:.23,.07,dz?.19:.23,C.metal,4);}}
    if((style==='market'||style==='mall')&&(x+z)%4===0){let a=back(0,2.45,.055);m.box(...a,dx?.07:1.5,.40,dz?.07:1.5,style==='market'?[.39,.20,.14]:[.27,.38,.31],4);m.quad(back(-.60,2.35,.095),back(.60,2.35,.095),back(.60,2.53,.095),back(-.60,2.53,.095),[.72,.66,.46],8);}
    if(style==='hospital'&&(x+z)%5===0){let a=back(0,1.60,.08),b=back(0,1.60,.09);m.box(...a,dx?.05:.32,.32,dz?.05:.32,[.69,.72,.64],8);m.box(...b,dx?.06:.075,.21,dz?.06:.075,[.55,.15,.13],8);m.box(...b,dx?.06:.21,.075,dz?.06:.21,[.55,.15,.13],8);}
   }
  }
  if((x*5+z*11+map.level)%14===0){let a=p.x+(r()-.5)*.5,b=p.z+(r()-.5)*.5;for(let i=0;i<3;i++)m.box(a+(r()-.5)*.35,.025,b+(r()-.5)*.35,.12+r()*.16,.015+r()*.04,.14+r()*.11,[.43,.42,.36],8,r()*PI);}
 }
 // Themed light fixtures: ceiling diffusers or mounted exterior lamps.
 for(let p of lights){if(outdoors){m.tube([p.x,.02,p.z],[p.x,3.15,p.z],.055,.04,C.dark,4,8);m.tube([p.x,3.12,p.z],[p.x+.45,3.12,p.z],.033,.033,C.dark,4,8);m.box(p.x+.46,3.06,p.z,.49,.14,.19,C.dark,4);m.box(p.x+.45,2.98,p.z,.40,.035,.14,p.color,7);}else{
  m.box(p.x,3.13,p.z,1.25,.15,.30,[.32,.34,.33],4);for(let dz of [-.07,.07])m.tube([p.x-.51,3.02,p.z+dz],[p.x+.51,3.02,p.z+dz],.023,.023,p.color,7,10);
 }}
 // Outdoor architectural silhouettes supply a believable horizon.
 if(outdoors){for(let side of [-1,1])for(let i=0;i<12;i++){let x=(i+.5)*CELL*2.7,z=side<0?-5:H*CELL+5,ht=style==='tower'?12+r()*17:5+r()*12;m.box(x,ht/2,z,3.4+r()*1.7,ht,3.2+r()*1.5,mul(theme.wall,.55+r()*.28),1);
  for(let y=1.8;y<ht-1;y+=2.3)for(let k of [-1,0,1])m.box(x+k*.88,y,z-side*1.8,.46,.85,.06,[.18,.25,.27],8);}
  for(let i=0;i<9;i++)for(let side of [-1,1]){let z=(i+.5)*CELL*2.9,x=side<0?-5:W*CELL+5,ht=6+r()*18;m.box(x,ht/2,z,4.1,ht,3.4+r()*2,mul(theme.wall,.60),1);}
 }
 for(let p of props)themeProp(m,p,r);
 // A signature location sign and functional objective kiosks / equipment.
 let s=start;let signZ=s.z+Math.cos(map.yaw)*2.75,signX=s.x+Math.sin(map.yaw)*2.75;
 m.box(signX,2.67,signZ,2.0,.36,.12,C.dark,4);for(let side of [-1,1]){if(outdoors)m.tube([signX+side*.89,.02,signZ],[signX+side*.89,2.85,signZ],.035,.035,C.metal,4,8);else m.tube([signX+side*.82,2.83,signZ],[signX+side*.82,3.25,signZ],.018,.018,C.dark,4,6);}lettering(m,signX,2.67,signZ-.075,theme.sign,.041,[.74,.85,.70]);lettering(m,signX,2.67,signZ+.075,theme.sign,.041,[.74,.85,.70]);
 for(let o of objectives){const {x,z,kind}=o;if(kind==='beacon'){m.tube([x,.02,z],[x,2.2,z],.085,.041,C.dark,4,10);m.box(x,1.2,z,.55,.5,.36,[.37,.39,.32],4);m.ell(x,2.23,z,.12,.13,.12,[.84,.45,.12],7,8,12);}
  else if(kind==='valve'){m.tube([x,.02,z],[x,1.83,z],.17,.17,C.rust,4,14);m.box(x,1.23,z,.50,.51,.45,C.metal,4);for(let j=0;j<12;j++){let a=j*PI/6,b=(j+1)*PI/6;m.tube([x+Math.cos(a)*.25,1.22+Math.sin(a)*.25,z-.25],[x+Math.cos(b)*.25,1.22+Math.sin(b)*.25,z-.25],.025,.025,C.rust,4,6);}}
  else{m.box(x,.65,z,.71,1.3,.49,kind==='med'?[.48,.59,.54]:[.27,.33,.32],4);m.box(x,1.19,z-.06,.61,.36,.41,C.dark,4);m.box(x,1.23,z-.27,.43,.21,.027,[.22,.42,.32],7);for(let j=-2;j<=2;j++)m.box(x+j*.086,1.04,z-.27,.054,.034,.026,[.52,.58,.48],4);}
 }
 const e=exit;m.box(e.x,1.36,e.z+.73,1.98,2.72,.18,C.dark,4);m.box(e.x,1.33,e.z+.61,1.76,2.53,.07,mul(theme.wall,.64),4);for(let a of [-.55,.55])m.box(e.x+a,1.16,e.z+.55,.09,.58,.06,C.yellow,4);m.box(e.x,2.90,e.z+.56,1.62,.32,.14,C.dark,4);lettering(m,e.x,2.90,e.z+.478,'EXIT',.065,[.55,.90,.60]);
 m.box(intel.x,.045,intel.z,.38,.075,.26,C.cream,3);return m;
}
function themeProp(m,p,r){
 const{x,z,w,d,h,type}=p,box=(a,b,c,ww,hh,dd,col,mat=4)=>m.box(x+a,b,z+c,ww,hh,dd,col,mat),pipe=(a,b,c,v,rr,hh,col)=>m.tube([x+a,b,z+c],[x+a,v,z+c],rr,hh,col,4,16);
 let green=[.30,.40,.35],blue=[.23,.33,.43],ivory=[.59,.61,.54],grey=[.35,.38,.36],rust=[.42,.26,.15];
 if(type==='marketShelf'){for(let a of [-w*.45,w*.45])box(a,h/2,0,.07,h,d,C.dark);for(let b of [.16,.58,1.00,1.42]){box(0,b,0,w,.075,d,grey);for(let j=0;j<5;j++){let c=-d*.39+j*d*.19;if(r()>.23){let col=[.32+r()*.39,.28+r()*.35,.19+r()*.26];box((r()-.5)*w*.35,b+.15,c,.23,.24,.22,col,3);box(0,b+.14,c-d*.03,.20,.08,.23,mul(col,1.25),8);}}}box(0,h-.05,0,w,.10,d,green);}
 else if(type==='checkout'||type==='desk'||type==='guardDesk'||type==='ticket'||type==='labBench'){box(0,.42,0,w,.84,d,type==='checkout'?green:grey);box(0,.88,0,w*1.04,.09,d*1.04,ivory);box(-w*.26,1.08,-d*.12,.31,.34,.15,C.dark);box(-w*.26,1.09,-d*.21,.24,.23,.025,[.23,.47,.38],7);box(w*.21,.95,d*.16,.30,.045,.21,[.48,.46,.38],3);for(let i=0;i<3;i++)box(w*.19,.35+i*.18,d*.52,.22,.035,.025,C.metal);}
 else if(type==='freezer'){box(0,.43,0,w,.86,d,ivory);box(0,.90,0,w,.10,d,grey);for(let a of [-w*.25,w*.25])box(a,.96,0,w*.45,.05,d*.90,[.20,.33,.35],8);box(0,.48,d*.51,w*.78,.09,.02,blue);}
 else if(type==='train'){box(0,1.49,0,w,2.44,d,grey);box(0,2.75,0,w*.98,.15,d*.89,blue);box(0,.72,0,w,.27,d*1.03,blue);for(let j=-2;j<=2;j++){let a=j*w/5;for(let side of [-1,1]){box(a,1.83,side*d*.51,w*.15,.68,.04,C.dark);box(a,1.83,side*d*.54,w*.13,.56,.025,[.17,.29,.32],8);}}for(let a of [-w*.36,w*.36])for(let side of [-1,1])box(a,.38,side*d*.36,.52,.52,.20,C.dark);}
 else if(type==='bench'){box(0,.47,0,w,.105,d*.78,blue);box(0,.79,d*.36,w,.43,.13,blue);for(let a of [-w*.39,w*.39])box(a,.23,0,.09,.46,d*.64,C.dark);}
 else if(type==='locker'||type==='serverRack'||type==='controlRack'){let hh=Math.max(h,1.65);box(0,hh/2,0,w,hh,d,grey);for(let j=0;j<4;j++){let y=.2+j*(hh-.3)/4;box(0,y,d*.51,w*.86,.15,.06,C.dark);box(w*.31,y,d*.55,.058,.035,.025,type==='locker'?C.cream:[.34,.85,.53],type==='locker'?4:7);}for(let a of [-w*.41,w*.41])box(a,hh*.51,d*.54,.06,hh*.95,.05,C.metal);}
 else if(type==='jail'){box(0,.08,0,w,.15,d,grey);for(let a of [-w*.44,-w*.22,0,w*.22,w*.44])box(a,.98,d*.45,.038,1.96,.04,C.dark);box(0,2.0,d*.45,w,.08,.06,C.dark);box(0,.55,-d*.25,w*.83,.09,d*.43,C.wood);}
 else if(type==='hospitalBed'){box(0,.61,0,w,.19,d,ivory,5);box(-w*.30,.76,0,w*.27,.12,d*.75,[.69,.69,.61],5);box(w*.22,.73,0,w*.42,.075,d*.92,[.38,.53,.50],5);for(let a of [-w*.46,w*.46]){box(a,.65,0,.08,.79,d,C.metal);for(let side of [-1,1])m.ell(x+a,.10,z+side*d*.36,.08,.08,.055,C.dark,4,5,10);}for(let side of [-1,1])box(0,.72,side*d*.52,w*.81,.045,.045,C.metal);}
 else if(type==='medCart'){box(0,.72,0,w,.11,d,ivory);box(0,.43,0,w*.85,.40,d*.88,blue);for(let a of [-w*.38,w*.38])for(let b of [-d*.35,d*.35])m.ell(x+a,.08,z+b,.075,.075,.055,C.dark,4,5,9);for(let j=0;j<3;j++)box(0,.30+j*.16,d*.46,w*.62,.045,.03,ivory);}
 else if(type==='car'){box(0,.44,0,w,.49,d,rust);box(-.12,.77,0,w*.53,.44,d*.82,grey);for(let side of [-1,1]){box(-.13,.82,side*d*.42,w*.42,.28,.035,[.19,.25,.27],8);for(let a of [-w*.33,w*.33])m.ell(x+a,.25,z+side*d*.48,.29,.29,.13,C.dark,5,7,14);}box(w*.49,.51,0,.08,.14,d*.78,C.dark);box(-w*.49,.51,0,.08,.14,d*.78,C.dark);for(let a of [-1,1])box(w*.49,.56,a*d*.32,.085,.12,.17,[.60,.59,.46],8);}
 else if(type==='barrier'){box(0,.27,0,w,.52,d*.46,grey);box(0,.08,0,w*1.05,.13,d,C.dark);for(let j=-2;j<=2;j++)box(j*w*.16,.36,d*.245,w*.09,.15,.025,[.72,.55,.15],8);}
 else if(type==='container'){box(0,h/2,0,w,h,d,green);for(let i=0;i<10;i++)for(let side of [-1,1])box(-w*.45+i*w*.1,h/2,side*d*.51,.045,h*.92,.045,mul(green,.7));for(let a of [-w*.47,w*.47])box(a,h/2,0,.09,h,d*1.03,C.rust);box(0,h-.035,0,w*1.025,.075,d*1.025,C.metal);}
 else if(type==='generator'||type==='machine'||type==='turbine'){box(0,.19,0,w,.36,d,C.dark);box(0,h*.59,0,w*.82,h*.74,d*.84,green);for(let j=0;j<5;j++)box(0,h*.31+j*h*.11,d*.43,w*.71,.035,.07,C.dark);pipe(-w*.25,.25,-d*.26,h+.2,.09,.08,rust);box(w*.22,h*.73,d*.46,w*.28,h*.22,.08,C.dark);box(w*.22,h*.76,d*.51,w*.20,.08,.02,[.46,.79,.46],7);}
 else if(type==='conveyor'){box(0,.74,0,w,.15,d,C.dark);for(let i=0;i<10;i++)box(-w*.45+i*w*.1,.84,0,.05,.055,d*.84,C.metal);for(let a of [-w*.42,w*.42])box(a,.38,0,.10,.75,d*.8,C.metal);for(let side of [-1,1])box(0,.88,side*d*.45,w,.10,.08,rust);}
 else if(type==='pipeTank'||type==='labPod'){let rr=Math.min(w,d)*.43,hh=Math.max(h,type==='labPod'?2.1:1.4);pipe(0,.08,0,hh,rr,rr,type==='labPod'?[.23,.48,.43]:grey);for(let y of [.14,hh*.70,hh-.07])pipe(0,y,0,y+.09,rr*1.1,rr*1.1,C.dark);if(type==='labPod'){box(0,hh*.52,d*.44,w*.50,hh*.48,.035,[.13,.28,.26],8);box(0,hh*.76,d*.46,w*.25,.055,.04,[.39,.89,.69],7);}else pipe(w*.36,.08,0,hh+.18,.055,.055,C.rust);}
 else if(type==='vent'){box(0,h*.5,0,w,h,d,grey);for(let j=0;j<8;j++)box(0,.18+j*h*.085,d*.51,w*.82,.036,.045,C.dark);box(0,h+.02,0,w*1.04,.07,d*1.04,C.metal);}
 else if(type==='tower'||type==='antenna'){let hh=type==='antenna'?3.9:h;for(let a of [-w*.37,w*.37])for(let b of [-d*.37,d*.37])m.tube([x+a,.09,z+b],[x+a*.67,hh,z+b*.67],.055,.035,C.metal,4,8);box(0,hh,0,w,.12,d,C.dark);if(type==='tower')box(0,hh+.30,0,w*.87,.58,d*.83,grey);else m.ell(x,hh+.1,z,.12,.12,.12,[.83,.28,.18],7,6,9);}
 else if(type==='planter'){box(0,.26,0,w,.52,d,grey);box(0,.53,0,w*.93,.06,d*.93,C.wood,3);for(let i=0;i<7;i++)m.ell(x+(r()-.5)*w*.77,.63+r()*.35,z+(r()-.5)*d*.78,.14,.25,.18,[.30,.36,.18],5,5,8);}
 else if(type==='pallet'){box(0,.10,0,w,.20,d,C.wood,3);for(let j=0;j<3;j++){let a=(j-1)*w*.29;box(a,.32,0,w*.27,.30,d*.70,[.47,.38,.26],3);box(a,.32,d*.36,w*.12,.14,.02,[.63,.59,.45],8);}}
 else {furniture(m,p,r);propDetails(m,p,r)}
}
export function campaignGeometryStats(level){let m=roomMesh(getMap(level));return {vertices:m.a.length/13,finite:m.a.every(Number.isFinite)};}
// These four appearances are visual variants, not new enemy classes or altered hitboxes.
export const INFECTED_PROFILES=[
 {name:'The Wasted',description:'Emaciated, bare torso, receding hair and a crooked shamble.',skin:[.45,.43,.38],coat:[.28,.27,.21],pants:[.29,.28,.23],hair:[.24,.21,.16],width:.89,faceWidth:.94,hem:.91},
 {name:'The Turned',description:'Former office worker in a ruined suit, loosened tie and disheveled hair.',skin:[.46,.44,.41],coat:[.30,.29,.27],pants:[.24,.25,.25],hair:[.095,.075,.055],width:1,faceWidth:.96,hem:.86},
 {name:'The Hollow',description:'Ash-gray complexion, stringy hair and a torn collared top.',skin:[.40,.43,.42],coat:[.43,.43,.39],pants:[.26,.29,.30],hair:[.115,.09,.067],width:.86,faceWidth:.91,hem:.96},
 {name:'The Ravaged',description:'Broad shoulders, damaged work clothes and a heavy, uneven gait.',skin:[.47,.44,.38],coat:[.37,.31,.235],pants:[.24,.245,.20],hair:[.17,.13,.09],width:1.10,faceWidth:1.04,hem:.88}
];
function infectedHuman(m,e,t,detail){
 const id=Math.max(0,typeof e.id==='number'?e.id:0),variant=id%4,look=INFECTED_PROFILES[variant],skin=look.skin,coat=look.coat,pants=look.pants,hair=look.hair,
  bare=variant===0,office=variant===1,hollow=variant===2,walk=e.kind==='runner',moving=!e.dead&&['chase','wander','investigate','search'].includes(e.state),attacking=!e.dead&&e.state==='attack',
  gait=t*(walk?10.8:variant===3?4.8:5.6)+id*1.53,
  strike=attacking?(e.preview?.5+.5*Math.sin(t*3):Math.sin(Math.PI*Math.max(0,Math.min(1,(e.attack||0)/1.15)))):0,
  swing=moving?Math.sin(gait)*(.20+(walk?.15:0)):0,limp=moving?Math.sin(gait+1.2)*.017:0,bob=moving?Math.abs(Math.sin(gait))*.022:0,
  lean=(walk?.19:bare?.145:.095)+strike*.14,bodySway=Math.sin(t*1.8+id)*.022+limp,dy=bob-strike*.025,
  yaw=e.yaw||0,co=Math.cos(yaw),si=Math.sin(yaw),fall=e.dead?Math.min(1,Math.max(0,(t-(e.deathTime??t)+.1))*2.4):0,ang=fall*PI*.48,sf=Math.sin(ang),cf=Math.cos(ang),old=m.tf,oldDetail=m.detail,
  sides=detail?17:10,limbs=detail?12:8,skinMat=13,cloth=23;
 m.detail=detail;
 m.tf=(p,n)=>{let x=p[0]*look.width,y=p[1],z=p[2];if(n){x=p[0]/look.width;let l=Math.hypot(x,y,z)||1;x/=l;y/=l;z/=l;}let yy=y*cf-z*sf,zz=y*sf+z*cf;return[x*co+zz*si+(n?0:e.x),yy+(n?0:fall*.18),-x*si+zz*co+(n?0:e.z)]};
 const rnd=(i)=>{let s=Math.sin((id+5)*137.71+i*97.23)*43758.5453;return s-Math.floor(s)};
 // Asymmetrical locomotion: staggered steps, dragging ankle, bent elbows and head lag.
 for(let s of [-1,1]){
  let stride=s*swing*(s===1&&variant%2===0?.63:1),stepLift=moving?Math.max(0,Math.sin(gait+s*PI/2))*(walk?.07:.028):0;
  const hip=[s*.093+bodySway*.45,.86+dy,lean*.15],knee=[s*.106,.45+dy*.45-stepLift*.21,stride*.52+.035],ankle=[s*.108,.12+stepLift,-stride*.94];
  m.limb(hip,knee,[[0,.091,.098],[.26,.099,.087],[.48,.083,.077],[.81,.066,.065],[1,.059,.063]],pants,cloth,limbs);
  m.ell(...knee,.063,.074,.063,pants,cloth,5,limbs);
  m.limb(knee,ankle,[[0,.063,.059],[.3,.074,.063],[.58,.053,.05],[.89,.043,.042],[1,.041,.043]],pants,cloth,limbs);
  m.ell(ankle[0],ankle[1]-.049,ankle[2]+.052,.064,.052,.115,[.14,.14,.12],cloth,5,limbs);
  m.box(ankle[0],ankle[1]-.089,ankle[2]+.058,.126,.024,.215,[.075,.078,.066],5);
  if(detail){
   for(let j=0;j<3;j++){let k=.15+j*.11;let P=hip.map((v,i)=>v+(knee[i]-v)*k);m.tube([P[0]-.05,P[1],P[2]+.07],[P[0]+.045,P[1]-.02,P[2]+.067],.004,.002,mul(pants,.71),cloth,5);}
   m.tube([ankle[0]-.043,ankle[1]-.008,ankle[2]+.07],[ankle[0]+.043,ankle[1]-.008,ankle[2]+.07],.006,.005,mul(pants,1.3),cloth,5);
  }
 }
 m.loft([[.77+dy,0,lean*.12,.135,.098],[.86+dy,bodySway*.3,lean*.25,.168,.116],[.98+dy,bodySway*.5,lean*.43,.149,.105],[1.02+dy,bodySway*.6,lean*.50,.137,.096]],pants,cloth,sides);
 const chestMat=bare?skinMat:cloth,chestCol=bare?skin:coat,hem=look.hem+dy;
 const trunk=[[hem,bodySway*.4,lean*.37,.141,.103],[1.04+dy,bodySway*.6,lean*.55,bare?.120:.151,bare?.090:.113],[1.17+dy,bodySway*.8,lean*.72,bare?.146:.168,.12],[1.30+dy,bodySway,lean*.93,.197,.130],[1.41+dy,bodySway,lean+.015,.220,.115],[1.48+dy,bodySway,lean+.034,.175,.091],[1.52+dy,bodySway,lean+.04,.078,.072]];
 const bodyShape=v=>{let x=v[0]-bodySway,y=v[1]-dy,z=v[2]-lean*.8;let front=Math.max(0,Math.min(1,(z+.01)/.10));
  if(bare){let rib=Math.sin((y-1.07)*66+x*x*59)*Math.exp(-Math.pow((y-1.235)/.149,2))*Math.min(1,Math.abs(x)*10);v[2]+=front*(.008*rib-.014*Math.exp(-Math.pow(x/.029,2)-Math.pow((y-1.235)/.12,2)));}
  else{v[2]+=front*(.006*Math.sin(x*29+y*42+id)+.004*Math.sin(y*61-x*11));v[1]+=Math.exp(-Math.pow((y-(hem-dy))/.045,2))*.022*Math.sin(Math.atan2(z,x)*5+id);}
  return v;
 };
 m.loft(trunk,chestCol,chestMat,sides,bodyShape);
 // Garments differ by profile; skin and fabric share stable materials under lighting.
 if(bare){
  for(let s of [-1,1]){
   m.tube([bodySway+s*.035,1.465+dy,lean+.105],[bodySway+s*.132,1.447+dy,lean+.091],.012,.004,mul(skin,1.03),skinMat,limbs);
   if(detail)for(let j=0;j<3;j++){const yy=1.215+dy+j*.037;let a=bodySway+s*.063,b=bodySway+s*.127;m.tube([a,yy,lean*.85+.117],[b,yy+.022,lean*.86+.095],.004,.002,mul(skin,.85),skinMat,5);}
  }
 }else if(office){
  // The lighter shirt and real geometric lapels are separate from the damaged suit.
  const y=1.48+dy,z=lean+.155,x=bodySway,shirt=[.68,.65,.58],tie=[.12,.105,.092];
  m.tri([x-.096,y,z],[x+.096,y,z],[x,1.09+dy,lean*.70+.168],shirt,cloth);
  m.tri([x-.10,y-.003,z+.003],[x-.032,1.20+dy,lean+.170],[x-.136,1.39+dy,z+.014],mul(coat,1.13),cloth);
  m.tri([x+.10,y-.003,z+.003],[x+.032,1.20+dy,lean+.170],[x+.136,1.39+dy,z+.014],mul(coat,.82),cloth);
  m.tri([x-.085,y,z+.013],[x-.011,y-.065,z+.039],[x-.038,y-.11,z+.020],mul(shirt,1.08),cloth);
  m.tri([x+.085,y,z+.013],[x+.011,y-.065,z+.039],[x+.038,y-.11,z+.020],shirt,cloth);
  m.box(x,y-.070,z+.039,.043,.042,.022,tie,cloth,.12);
  m.quad([x-.017,y-.086,z+.035],[x+.019,y-.086,z+.035],[x+.054,1.14+dy,lean+.170],[x+.004,1.107+dy,lean+.170],tie,cloth);
 }else{
  let x=bodySway,z=lean+.120,y=1.48+dy;
  m.tube([x-.071,y,z],[x-.006,y-.067,z+.022],.014,.012,mul(coat,.62),cloth,limbs);
  m.tube([x+.071,y,z],[x+.012,y-.067,z+.022],.014,.010,mul(coat,.84),cloth,limbs);
  if(variant===3)m.box(x-.102,1.27+dy,lean+.137,.105,.086,.016,mul(coat,.79),cloth);
  if(detail)for(let j=0;j<8;j++){let a=(rnd(j)*2-1)*.115,yy=hem+.02+rnd(j+19)*.13,z=lean*.49+.10;m.tri([a-.02,yy,z],[a+.019,yy+.025,z+.005],[a+.013,yy-.04-rnd(j+31)*.027,z+.018],mul(coat,.76+rnd(j+42)*.19),cloth);}
 }
 m.loft([[.945+dy,0,lean*.40,.157,.112],[.969+dy,0,lean*.41,.157,.112]],mul(pants,.59),cloth,sides);
 if(!bare)m.box(0,.954+dy,lean*.41+.113,.055,.026,.012,[.28,.27,.24],4);
 // Exposed knuckles, curved fingers and uneven reaching poses, rather than rigid arms.
 for(let s of [-1,1]){
  let phase=s===1?1:-1,ragged=bare||hollow&&s===1,shortSleeve=ragged||variant===3;
  let ay=1.411+dy+(s===1?-.022:.012)+Math.sin(t*1.5+id+s)*.013,reach=attacking?.14+strike*.27:walk&&moving?.14:0;
  let shoulder=[bodySway+s*.184,ay,lean+.025],elbow=[bodySway+s*(attacking?.235:.257),1.153+dy+reach*.24,lean+.03-phase*swing*.40+reach*.68],wrist=[bodySway+s*(attacking?.15:.244),.928+dy+reach*.82,elbow[2]+.11+reach*.75];
  let upperCol=bare?skin:coat,upperMat=bare?skinMat:cloth;
  m.ell(...shoulder,bare?.061:.070,bare?.060:.070,.069,upperCol,upperMat,6,limbs);
  if(shortSleeve&&!bare){
   let seam=shoulder.map((v,i)=>v+(elbow[i]-v)*.52);m.limb(shoulder,seam,[[0,.071,.075],[.4,.073,.064],[1,.062,.058]],coat,cloth,limbs);
   m.limb(seam,elbow,[[0,.057,.053],[.52,.057,.051],[1,.046,.048]],skin,skinMat,limbs);
   if(detail)for(let j=0;j<4;j++){let a=j*PI*.5;let p=[seam[0]+Math.cos(a)*.052,seam[1],seam[2]+Math.sin(a)*.05];m.tri([p[0]-.017,p[1]+.012,p[2]],[p[0]+.017,p[1]+.012,p[2]],[p[0]-.007,p[1]-.046,p[2]+.004],coat,cloth);}
  }else m.limb(shoulder,elbow,[[0,.069,.073],[.30,.074,.063],[.65,.057,.052],[1,.048,.049]],upperCol,upperMat,limbs);
  let foreSkin=shortSleeve||variant===2;
  m.ell(...elbow,.048,.059,.050,foreSkin?skin:coat,foreSkin?skinMat:cloth,5,limbs);
  m.limb(elbow,wrist,[[0,.046,.048],[.28,.049,.046],[.55,.037,.036],[1,.026,.028]],foreSkin?skin:coat,foreSkin?skinMat:cloth,limbs);
  if(!foreSkin){let cuff=wrist.map((v,i)=>v+(elbow[i]-v)*.18);m.tube(cuff,wrist,.033,.031,mul(coat,.70),cloth,limbs);}
  let dir=norm(sub(wrist,elbow)),palm=wrist.map((v,i)=>v+dir[i]*.037);m.ell(...palm,.034,.056,.026,skin,skinMat,5,limbs);
  if(detail){for(let j=0;j<4;j++){
   let a=[palm[0]+(j-1.5)*.014,palm[1]+dir[1]*.037,palm[2]+dir[2]*.033],b=a.map((v,i)=>v+dir[i]*(.023+(j===1||j===2?.009:0)));b[2]+=.008;
   let c=b.map((v,i)=>v+dir[i]*.018);c[2]+=.012;
   m.tube(a,b,.008,.0065,skin,skinMat,6);m.tube(b,c,.0065,.004,skin,skinMat,6);m.ell(...b,.007,.008,.007,mul(skin,.78),skinMat,4,6);
  }m.ell(palm[0]-s*.030,palm[1]-.009,palm[2]+.017,.013,.025,.016,skin,skinMat,5,7);}
 }
 // Neck and sculpted face: deep sockets, asymmetrical jaw, cheek hollows, brow, nasal bridge, mouth recess.
 const hy=1.674+dy-strike*.012,hz=lean+.09+strike*.045,hx=bodySway+.019*Math.sin(t*.9+id),neck=[bodySway,1.47+dy,lean+.038];
 m.limb(neck,[hx,hy-.092,hz],[[0,.066,.067],[.42,.053,.055],[1,.047,.049]],skin,skinMat,limbs);
 const torsoTF=m.tf,tilt=(variant===0?.13:variant===2?-.10:.055)+Math.sin(t*1.7+id)*.055,tip=(walk?.13:.05)+strike*.14;
 m.tf=(v,n)=>{let x=v[0]-(n?0:hx),y=v[1]-(n?0:hy),z=v[2]-(n?0:hz),c=Math.cos(tilt),s=Math.sin(tilt),c2=Math.cos(tip),s2=Math.sin(tip);let u=x*c-y*s,w=x*s+y*c;return torsoTF([u+(n?0:hx),w*c2-z*s2+(n?0:hy),w*s2+z*c2+(n?0:hz)],n);};
 const head=[[-.130,.012,.030,.022],[-.113,.027,.054,.048],[-.091,.015,.071,.071],[-.063,.006,.085,.083],[-.028,0,.091,.090],[.010,-.004,.092,.093],[.052,-.009,.094,.094],[.092,-.010,.077,.080],[.119,-.012,.043,.049],[.132,-.012,.004,.005]];
 const sculpt=v=>{let x=v[0]-hx,y=v[1]-hy,z=v[2]-hz,front=Math.max(0,Math.min(1,(z+.008)/.085)),G=(a,b,c,d)=>Math.exp(-Math.pow((Math.abs(x)-a)/b,2)-Math.pow((y-c)/d,2));
  v[2]+=front*(-.025*G(.041,.022,.013,.020)+.019*G(.063,.021,-.025,.021)+.014*G(.035,.028,.042,.019)-.017*G(.054,.032,-.063,.023)+.030*G(0,.017,-.009,.043)+.022*G(0,.018,-.036,.016)-.016*G(0,.035,-.074,.021)+.010*G(0,.037,-.097,.012));
  v[2]+=front*.006*Math.sin(x*47+id)*Math.sin(y*38+id);v[0]+=.003*Math.sin(y*19+id)*front;return v;
 };
 m.uvTF=v=>[(v[0]-hx)/look.faceWidth,v[1]-hy,v[2]-hz];
 m.loft(head.map(([y,z,rx,rz])=>[hy+y,hx,hz+z,rx*look.faceWidth,rz]),skin,19+variant,detail?29:16,sculpt);
 m.uvTF=null;
 // Clouded eyes sit in the depressed sockets, with small irises and a reflective corneal surface.
 for(let side of [-1,1]){
  let ex=hx+side*.041*look.faceWidth,ey=hy+.016+(side===1?.002:-.001),ez=hz+.068;
  m.ell(ex,ey,ez,.018,.0088,.0098,[.48,.49,.45],24,detail?8:5,detail?14:9);
  m.ell(ex+side*.0012,ey+.0005,ez+.0082,.0062,.0058,.0022,[.37,.40,.36],24,6,9);
  m.ell(ex+side*.0012,ey+.0004,ez+.0100,.0025,.0026,.0009,[.21,.24,.22],24,5,7);
  if(detail){m.tube([ex-.015,ey+.006,ez+.003],[ex,ey+.009,ez+.006],.003,.003,mul(skin,.52),13,6);m.tube([ex,ey+.009,ez+.006],[ex+.015,ey+.006,ez+.003],.003,.002,mul(skin,.56),13,6);}
 }
 // Recessed mouth volume, two enamel rows, subtly uneven tooth shapes; jaw gap follows the lunge.
 let my=hy-.075,mz=hz+.077,open=.011+strike*.007+(variant===1?.002:0);
 m.ell(hx,my,mz,.030,open,.010,[.045,.024,.019],26,detail?8:5,detail?14:9);
 let teeth=detail?8:5;
 for(let row of [-1,1])for(let j=0;j<teeth;j++){
  let f=(j/(teeth-1)-.5)*2,x=hx+f*.024,yy=my+row*(open*.60)+Math.sin(j*6.3+id)*.0009,z=mz+.0085-Math.abs(f)*.005;
  let ivory=mul([.61,.56,.43],.75+rnd(j+300)*.25);
  m.ell(x,yy,z,.0034*(detail?1:1.5),row===1?.0047:.0032,.0035,ivory,25,4,6);
 }
 for(let s of [-1,1]){m.ell(hx+s*.091*look.faceWidth,hy-.020,hz-.004,.016,.035,.022,skin,skinMat,5,8);if(detail)m.ell(hx+s*.102*look.faceWidth,hy-.021,hz+.005,.006,.023,.009,mul(skin,.67),skinMat,4,8);}
 // Sculpted scalp volumes and tapered, scalp-hugging locks.
 if(variant!==0){
  let hc=variant===2?.021:variant===1?.026:.005;
  m.loft([[hy+.026,hx,hz-.022,.091,.082],[hy+.070,hx,hz-.017,.093,.086+hc],[hy+.108,hx,hz-.012,.073,.072+hc],[hy+.135+hc,hx,hz-.017,.026,.038],[hy+.141+hc,hx,hz-.022,.004,.005]],hair,14,sides,v=>{let a=Math.atan2(v[2]-hz,v[0]-hx);v[1]+=.007*Math.sin(a*6+id)+.004*Math.sin(a*13+id);return v});
  if(variant===2){for(let s of [-1,1]){m.ell(hx+s*.069,hy-.025,hz-.037,.036,.130,.063,hair,14,8,sides);m.ell(hx+s*.083,hy+.019,hz-.016,.028,.088,.047,mul(hair,.83),14,7,sides);}}
  if(variant===1){m.ell(hx-.030,hy+.101,hz+.016,.070,.041,.070,hair,14,7,sides);m.ell(hx+.056,hy+.048,hz-.022,.035,.073,.063,mul(hair,.90),14,7,sides);}
 }
 const lock=(a,b,c,w,col)=>{let dir=norm(sub(c,a)),side=norm(cross(dir,[0,0,1]));if(Math.hypot(...side)<.1)side=[1,0,0];let u=a.map((v,i)=>v+side[i]*w),v=a.map((v,i)=>v-side[i]*w),r=b.map((v,i)=>v+side[i]*w*.64),q=b.map((v,i)=>v-side[i]*w*.64);m.quad(u,v,q,r,col,14);m.tri(r,q,c,mul(col,.91),14)};
 const count=detail?(variant===0?18:variant===3?13:31):(variant===0?5:9);
 for(let j=0;j<count;j++){
  let a=j*2*PI/count+id*.2,rad=.086,xx=hx+Math.cos(a)*rad,zz=hz+Math.sin(a)*rad-.012,r=rnd(j+110),col=mul(hair,.68+rnd(j+60)*.64);
  if(variant===0){
   if(Math.sin(a)>.25)continue;let yy=hy+.026+r*.047;
   lock([xx,yy,zz],[xx+Math.cos(a)*.005,yy-.033,zz+Math.sin(a)*.004],[xx+Math.cos(a)*.009,yy-.058-r*.019,zz+Math.sin(a)*.006],.0025,col);
  }else if(variant===1){
   // Curved, side-swept fringe with tips lying on the forehead instead of spikes.
   let x=hx+(j/(count-1)-.5)*.16,root=[x-.013,hy+.137-r*.024,hz-.022-r*.018],mid=[x+.013,hy+.130-r*.032,hz+.050],tip=[x+.023,hy+.048+r*.032,hz+.074+Math.sin(j*.7)*.009];lock(root,mid,tip,.005+r*.003,col);
  }else if(variant===2){
   let s=Math.cos(a)<0?-1:1,yy=hy+.082+r*.034;if(Math.sin(a)>.65)continue;
   lock([xx,yy,zz],[hx+s*(.098+r*.006),hy-.026,zz+.012],[hx+s*(.077+r*.026),hy-.139-r*.021,zz+.014],.005+r*.006,col);
  }else{
   let yy=hy+.081+r*.039;lock([xx,yy,zz],[xx*.98+hx*.02,yy+.008,zz-.018],[xx*.95+hx*.05,yy-.014,zz-.026],.0035,col);
  }
 }
 m.tf=old;m.detail=oldDetail;
}

// Continuous, tapered hair locks. The flattened cross-section reads as layered hair,
// rather than a cluster of round tubes. A local strand coordinate stays fixed to each lock.
function hairLock(m,points,widths,depths,col,detail){
 const sides=detail?9:5;
 const rings=points.map((p,i)=>{
  let tangent=norm(sub(points[Math.min(i+1,points.length-1)],points[Math.max(0,i-1)]));
  let across=norm(cross(tangent,[0,0,1]));if(Math.hypot(...across)<.1)across=[1,0,0];
  let outward=norm(cross(across,tangent));
  return Array.from({length:sides},(_,j)=>{
   let a=j*2*PI/sides,cs=Math.cos(a),sn=Math.sin(a);
   return {p:p.map((v,k)=>v+across[k]*widths[i]*cs+outward[k]*depths[i]*sn),n:norm(across.map((v,k)=>v*cs/Math.max(widths[i],.001)+outward[k]*sn/Math.max(depths[i],.001)))};
  });
 });
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){
  let a=rings[i][j],b=rings[i][(j+1)%sides],c=rings[i+1][(j+1)%sides],d=rings[i+1][j];
  m.tri(a.p,b.p,c.p,col,27,[a.n,b.n,c.n]);m.tri(a.p,c.p,d.p,col,27,[a.n,c.n,d.n]);
 }
}
function survivorHair(m,app,hy,hz,hc,detail,t,moving,female){
 const style=app.hair|| (female?'Long':'Crew cut');
 if(style==='Bald')return;
 const flowing=['Long','Ponytail','Braids'].includes(style),long=style==='Long';
 const rx=female?.090:.099,rz=female?.093:.101,ry=.147+(flowing?.006:style==='Buzz cut'?-.008:.008);
 // Scalp shell has an asymmetric side part and a shaped front hairline.
 const count=detail?40:22,rows=detail?11:6;
 const cap=(a,u)=>{
  let front=Math.sin(a),end=.5+1.07*(1-front)*.5+(flowing?.26:0);
  if(front>.25)end=.92+(1-front)*.44+Math.sin(a*4+.6)*.07;
  if(style==='Undercut'&&!flowing&&front<.25)end*=.77;
  if(style==='Buzz cut')end+=.06;
  let phi=.025+u*end,wiggle=style==='Buzz cut'?.001:.0025*Math.sin(9*a+u*3);
  return [(rx+wiggle)*Math.sin(phi)*Math.cos(a)+(flowing?.005*Math.sin(phi):0),hy+.008+ry*Math.cos(phi)+(flowing?.003*Math.sin(a*3)*Math.sin(phi):0),hz-.012+(rz+wiggle)*Math.sin(phi)*front];
 };
 for(let i=0;i<rows;i++)for(let j=0;j<count;j++){
  const a=j*2*PI/count,b=(j+1)*2*PI/count,u=i/rows,v=(i+1)/rows;
  let A=cap(a,u),B=cap(b,u),C=cap(b,v),D=cap(a,v),normal=p=>norm([p[0]/(rx*rx),(p[1]-hy-.008)/(ry*ry),(p[2]-hz+.012)/(rz*rz)]);
  let col=mul(hc,.86+.16*Math.sin(j*1.77)**2+.10*Math.sin(j*.35+.9));
  m.tri(A,B,C,col,27,[normal(A),normal(B),normal(C)]);m.tri(A,C,D,col,27,[normal(A),normal(C),normal(D)]);
 }
 if(!flowing)return;
 let sway=moving?Math.sin(t*6)*.013:Math.sin(t*1.45)*.003;
 const pt=(x,y,z)=>[x,hy+y,hz+z];
 // Layered back curtain; closely spaced, overlapping locks leave the actual face visible.
 const locks=detail?23:11;
 for(let j=0;j<locks;j++){
  let a=PI*.02+j/(locks-1)*PI*1.96;if(Math.sin(a)>.21)continue;
  let cs=Math.cos(a),sn=Math.sin(a),r=(Math.sin(j*5.76+2)+1)*.5,col=mul(hc,.80+.30*r),x=cs*.086,z=sn*.085-.017;
  if(long){
   const end=-.46-r*.095,back=Math.max(0,-sn),wave=.008*Math.sin(j*2.1);
   // Curves over the backpack rather than disappearing into it.
   hairLock(m,[pt(x,.055+r*.025,z),pt(cs*.109,-.09,sn*.106-.027),pt(cs*(.147+.073*(1-back))+sway*.4+wave,-.235,-.19-.19*Math.sqrt(back)),pt(cs*(.141+.079*(1-back))+sway-wave,-.36,-.235-.185*Math.sqrt(back)),pt(cs*(.134+.073*(1-back))+sway+wave,end,-.245-.177*Math.sqrt(back))],[.016,.035,.042,.036,.0015],[.010,.021,.026,.021,.0015],col,detail);
  }else{
   hairLock(m,[pt(x,.055,z),pt(cs*.084,-.036,sn*.089-.022),pt(cs*.038,-.087,-.107),pt(0,-.095,-.124)],[.018,.023,.019,.012],[.013,.014,.012,.008],col,detail);
  }
 }
 const n=detail?7:4;
 // A layered side-swept part follows the actual curvature of the forehead.
 for(let side of [-1,1])for(let j=0;j<(detail?9:5);j++){
  let f=j/(detail?8:4),x=side*(.012+f*.020),col=mul(hc,.89+.13*f);
  hairLock(m,[pt(x,.151-f*.010,.004+f*.021),pt(side*(.038+f*.022),.137-f*.022,.044+f*.012),pt(side*(.064+f*.018),.080-f*.018,.060+f*.009),pt(side*(.086+f*.006),.030-f*.025,.049+f*.008)],[.009,.012,.015,.007],[.006,.008,.009,.004],col,detail);
 }
 if(long){
  // Two face-framing sections curve over the shoulders, with staggered, tapered tips.
  for(const side of [-1,1])for(let j=0;j<n;j++){
   let f=j/(n-1),r=.5+.5*Math.sin(j*7.8+side*3),x=side*(.063+f*.016),col=mul(hc,.84+.23*r),wave=.007*Math.sin(j*4.1+side);
   hairLock(m,[pt(x,.086-f*.018,.047-f*.023),pt(side*(.085+f*.013),.015,.051-f*.012),pt(side*(.101+f*.020)+wave,-.117,.075-f*.014),pt(side*(.109+f*.023)-wave+sway*.6,-.264,.132-f*.018),pt(side*(.105+f*.035)+sway+wave,-.39-r*.105,.146-f*.028)],[.009,.017,.022,.019,.0015],[.007,.011,.013,.010,.0015],col,detail);
  }
 }else if(style==='Ponytail'){
  m.ell(0,hy-.075,hz-.115,.031,.023,.025,[.13,.12,.115],5,5,9);
  for(let j=0;j<(detail?9:5);j++){
   let a=j*2*PI/(detail?9:5),x=Math.cos(a)*.024,z=Math.sin(a)*.024;
   hairLock(m,[pt(x,-.077,-.13+z),pt(x*1.5,-.15,-.175+z),pt(x+sway*.5,-.27,-.36+z),pt(x*.6+sway,-.43,-.365+z*.5),pt(sway,-.53+(j%3)*.024,-.351)],[.022,.027,.029,.018,.0015],[.017,.022,.022,.015,.0015],mul(hc,.84+.24*(j%3)/2),detail);
  }
 }else{
  // Interwoven flattened locks, in two practical shoulder braids.
  for(let side of [-1,1]){
   let braidX=side*.12;
   for(let k=0;k<3;k++){
    let points=[],widths=[],depths=[];
    for(let j=0;j<=18;j++){
     let f=j/18,a=f*PI*8+k*2*PI/3,r=.017*(1-f*.58);
     points.push(pt(braidX+Math.cos(a)*r+sway*f,-.065-f*.43,.044+.095*f+Math.sin(a)*r));
     widths.push(.016*(1-f*.65));depths.push(.013*(1-f*.65));
    }
    hairLock(m,points,widths,depths,mul(hc,.84+k*.11),detail);
   }
   m.ell(braidX+sway,hy-.496,hz+.139,.014,.014,.013,[.12,.12,.11],5,5,8);
   hairLock(m,[pt(braidX+sway,-.50,.14),pt(braidX+sway,-.535,.14),pt(braidX+sway,-.56,.143)],[.014,.012,.0015],[.012,.008,.0015],hc,detail);
  }
 }
}

// Lightweight world-space weapon; the high-poly viewmodel is only used in first person.
function carriedWeapon(m,weapon,transform,detail){
 const old=m.tf,oldDetail=m.detail;
 m.tf=(v,n)=>old(transform(v,n),n);m.detail=false;
 const steel=[.28,.32,.31],poly=[.115,.13,.12],long=['sm4','s500'].includes(weapon),bow=weapon==='xbow',length=long?.45:.25;
 if(bow){
  m.box(0,.015,.12,.078,.07,.42,C.wood,3);m.box(0,.065,.13,.060,.055,.43,steel,4);
  for(let side of [-1,1]){m.tube([0,.04,.33],[side*.29,.035,.27],.022,.016,steel,4,8);m.tube([side*.29,.035,.27],[0,.035,-.035],.004,.004,C.cream,5,5)}
  m.tube([0,.10,-.03],[0,.10,.43],.008,.008,steel,4,8);
 }else{
  m.box(0,.032,.075,long?.085:.065,.071,length,poly,4);
  m.box(0,.087,.075,long?.083:.067,.067,length+.012,steel,4);
  m.box(0,-.070,-.02,.062,.15,.075,poly,4);
  const end=.075+length/2;
  m.tube([0,.087,end-.025],[0,.087,end+(long?.12:.035)],.020,.019,poly,4,10);
  m.box(0,.13,end-.025,.018,.022,.024,poly,4);m.box(0,.13,.075-length/2+.025,.059,.018,.034,poly,4);
  if(long){m.box(0,-.015,.16,.084,.076,.18,poly,4);m.box(0,-.12,.06,.065,.19,.08,poly,4);}
  if(detail)for(let side of [-1,1])for(let i=0;i<5;i++)m.box(side*(long?.043:.034),.09,.075-length/2+.02+i*.014,.004,.038,.005,poly,4);
 }
 m.tf=old;m.detail=oldDetail;
}
function human(m,e,t,infected=true,detail=true){if(infected){infectedHuman(m,e,t,detail);return;}let app=e.appearance||{},id=typeof e.id==='number'?e.id:4,skin=infected?[[.49,.50,.38],[.48,.43,.35],[.55,.55,.44]][id%3]:({Warm:[.65,.45,.32],Fair:[.78,.61,.47],Deep:[.40,.28,.19],Olive:[.64,.54,.35]}[app.skin]||C.skin),female=!infected&&app.body==='Female',coat=infected?[[.20,.26,.25],[.42,.41,.31],[.34,.21,.18],[.24,.29,.35]][id%4]:({'Field jacket':[.24,.34,.24],Hoodie:[.28,.31,.36],'Leather jacket':[.19,.16,.13],'Tactical vest':[.29,.29,.24],'T-shirt':[.56,.55,.48]}[app.outfit]||C.cloth),pants=infected?[.19,.23,.20]:({Cargo:[.25,.29,.23],Jeans:[.21,.27,.36],Tactical:[.18,.20,.18]}[app.pants]||C.dark);
 let yaw=e.yaw||0,co=Math.cos(yaw),si=Math.sin(yaw),fall=e.dead?Math.min(1,(t-(e.deathTime||t)+.1)*2.4):e.down?.96:0,ang=fall*PI*.48,sf=Math.sin(ang),cf=Math.cos(ang),size=e.kind==='runner'?1.025:1,fw=1,old=m.tf,oldDetail=m.detail,skinMat=infected?13:6;m.detail=detail;
 m.tf=(p,n)=>{let x=p[0]*fw,y=p[1]*size*(e.crouch?.76:1),z=p[2],yy=y*cf-z*sf,zz=y*sf+z*cf;return[x*co+zz*si+(n?0:e.x),yy+(n?0:fall*.18+(e.jump||0)),-x*si+zz*co+(n?0:e.z)]};
 let moving=e.move||infected&&['chase','wander','investigate','search'].includes(e.state),attack=e.state==='attack',phase=t*(e.kind==='runner'?10:7)+id*.7,sw=moving?(Math.sin(phase)+ (infected?Math.sin(phase*2+.7)*.16:0))*.28:0,bob=moving?Math.abs(Math.sin(phase))*.035:0,lean=infected?(attack?.18:e.kind==='runner'?.14:.10)+Math.sin(t*1.7+id)*.015:0;
 const sides=detail?16:10,limbs=detail?12:8,dy=bob;
 for(let s of [-1,1]){
  let hip=[s*(female?.105:.098),.87+dy,lean*.18],knee=[s*(female?.091:.107),.46+dy*.4,s*sw*.60],ankle=[s*(female?.087:.11),.12,-s*sw*.82];
  m.limb(hip,knee,female?[[0,.093,.103],[.23,.104,.101],[.50,.078,.088],[.78,.060,.065],[1,.049,.055]]:[[0,.091,.100],[.23,.105,.093],[.50,.088,.082],[.78,.074,.072],[1,.062,.067]],pants,5,limbs);m.ell(...knee,female?.053:.066,.071,female?.056:.065,pants,5,5,limbs);
  m.limb(knee,ankle,female?[[0,.052,.055],[.25,.063,.061],[.50,.050,.050],[.83,.036,.041],[1,.035,.039]]:[[0,.065,.063],[.25,.078,.068],[.50,.059,.056],[.83,.044,.046],[1,.041,.043]],pants,5,limbs);
  m.ell(ankle[0],.065,ankle[2]+.052,female?.060:.071,.067,female?.115:.133,[.16,.17,.15],5,5,limbs);
  m.box(ankle[0],.031,ankle[2]+.054,female?.114:.134,.030,female?.210:.234,[.10,.105,.09],5);
  if(detail){m.tube([ankle[0]-.047,.106,ankle[2]+.055],[ankle[0]+.047,.106,ankle[2]+.055],.008,.008,[.36,.35,.30],5,5);m.tube([hip[0]+s*.07,.80+dy,hip[2]],[knee[0]+s*.056,.49+dy*.4,knee[2]],.008,.008,mul(pants,.70),5,5);}
 }
 m.loft(female?[[.78+dy,0,-.012,.15,.111],[.86+dy,0,-.012,.196,.133],[.95+dy,0,-.005,.181,.125],[1.04+dy,0,0,.134,.101]]:[[.78+dy,0,lean*.2,.14,.105],[.86+dy,0,lean*.3,.175,.123],[.99+dy,0,lean*.5,.16,.115],[1.04+dy,0,lean*.55,.14,.10]],pants,5,sides);
 let jacketBulge=app.outfit==='Hoodie'?.012:app.outfit==='Tactical vest'?.009:0;
 const femaleTorso=[[.91,.180,.120,-.004],[1.02,.153,.107,0],[1.10,.130,.099,0],[1.20,.142,.112,.008],[1.30,.168,.137,.021],[1.38,.174,.122,.005],[1.45,.155,.101,.008],[1.51,.083,.068,.025]];
 m.loft(female?femaleTorso.map(([y,rx,rz,z])=>[y+dy,0,z,rx+jacketBulge,rz+jacketBulge]):[[.91+dy,0,lean*.4,.149,.113],[1.04+dy,0,lean*.54,.157,.115],[1.17+dy,0,lean*.72,.173,.125],[1.34+dy,0,lean,.205,.132],[1.46+dy,0,lean+.02,.177,.113],[1.52+dy,0,lean+.035,.09,.081]],coat,5,sides);
 // Collar, front fastening, pockets and cloth seams.
 m.tube([-.076,1.48+dy,lean+.093],[0,1.42+dy,lean+.145],.023,.018,mul(coat,.62),5,limbs);
 m.tube([.076,1.48+dy,lean+.093],[0,1.42+dy,lean+.145],.023,.018,mul(coat,.77),5,limbs);
 if(female){
  const zipper=[[0,.965+dy,.124],[0,1.105+dy,.101+jacketBulge],[0,1.205+dy,.120+jacketBulge],[0,1.30+dy,.159+jacketBulge],[0,1.40+dy,.120+jacketBulge],[0,1.445+dy,.105]];
  for(let i=1;i<zipper.length;i++)m.tube(zipper[i-1],zipper[i],.005,.005,mul(coat,.63),5,6);
 }else m.box(0,1.20+dy,lean*.83+.130,.015,.38,.012,mul(coat,.62),5);
 m.loft([[.93+dy,0,lean*.42,female?.185:.158,female?.131:.123],[.962+dy,0,lean*.43,female?.173:.158,female?.128:.123]],mul(pants,.52),5,sides);
 m.box(0,.947+dy,lean*.44+(female?.126:.122),.064,.035,.015,[.30,.30,.27],4);
 if(detail&&!female)for(let side of [-1,1]){for(let j=0;j<3;j++){let yy=1.03+dy+j*.035,xx=side*(.087+j*.014);m.tube([xx,yy,lean*.68+.112],[xx+side*.046,yy+.029,lean*.70+.099],.005,.002,mul(coat,.73+j*.07),5,5);}m.box(side*.095,1.31+dy,lean+.124,.103,.102,.025,mul(coat,.82),5);m.box(side*.095,1.366+dy,lean+.136,.11,.025,.023,mul(coat,.70),5);m.box(side*.104,1.044+dy,lean*.65+.112,.105,.085,.028,mul(coat,.87),5);}
 if(detail&&female)for(let side of [-1,1]){
  m.box(side*.085,1.312+dy,.120+jacketBulge,.080,.090,.023,mul(coat,.86),5);
  m.box(side*.085,1.362+dy,.123+jacketBulge,.085,.020,.021,mul(coat,.72),5);
  m.tube([side*.068,1.08+dy,.087+jacketBulge],[side*.120,1.015+dy,.084+jacketBulge],.006,.005,mul(coat,.68),5,6);
 }
 if(!infected){
  m.loft([[1.04+dy,0,-.16,.15,.09],[1.14+dy,0,-.20,.18,.11],[1.42+dy,0,-.19,.176,.105],[1.49+dy,0,-.16,.13,.07]],[.22,.24,.19],5,sides);
  for(let s of [-1,1])m.tube([s*(female?.104:.12),1.46+dy,-.08],[s*(female?.096:.12),1.08+dy,.12],female?.017:.022,female?.017:.022,[.16,.18,.15],5,7);
  if(app.outfit==='Tactical vest')for(let x of [-.11,0,.11])m.box(x,1.14+dy,.16,.082,.13,.045,C.dark,5);
 }else{
  for(let j=0;j<3;j++){let xx=(j-1)*.063;m.ell(xx,1.18+dy+j*.07,lean+.128,.039,.051,.009,[.25,.16,.13],5,4,8);}
 }
 // Both arms follow the same weapon grip. Keep the default relaxed pose in customization.
 const armed=!!e.weapon&&!e.down&&!e.dead,weaponPitch=armed?Math.max(-1.0,Math.min(1.0,(e.pitch||0)-(e.reload>0?.48:e.aim?0:.14))):0;
 const wp=[female?.115:.14,1.31+dy+(e.aim?.045:0),.36],wc=Math.cos(weaponPitch),ws=Math.sin(weaponPitch);
 const weaponTransform=(v,n=false)=>[v[0]+(n?0:wp[0]),v[1]*wc+v[2]*ws+(n?0:wp[1]),-v[1]*ws+v[2]*wc+(n?0:wp[2])];
 for(let s of [-1,1]){
  let dz=infected?(.09+(attack?.30:0)-s*sw*.52):.07+s*sw*.44,shoulder=[s*(female?.170:.204),1.43+dy,lean+.01],elbow=[s*(female?.211:.24),1.17+dy,dz],wrist=[s*(female?.216:.219),.94+dy,dz+.12];
  if(armed){
   elbow=[s*(female?.159:.195),1.19+dy,.19];
   const support=['sm4','s500','xbow'].includes(e.weapon)?.17:.065;
   wrist=weaponTransform(s>0?[.035,-.085,-.035]:[-.065,-.035,support]);
  }
  let shortSleeve=app.outfit==='T-shirt',sleeve=shortSleeve?skin:coat,sleeveMat=shortSleeve?skinMat:5;
  m.ell(...shoulder,female?.061:.076,female?.068:.079,female?.066:.077,coat,5,6,limbs);
  if(shortSleeve){
   let seam=shoulder.map((v,i)=>v+(elbow[i]-v)*.36);m.limb(shoulder,seam,[[0,.061,.065],[1,.056,.056]],coat,5,limbs);
   m.limb(seam,elbow,[[0,.052,.051],[.55,.047,.047],[1,.039,.042]],skin,skinMat,limbs);
  }else m.limb(shoulder,elbow,female?[[0,.060,.063],[.26,.060,.057],[.57,.048,.048],[1,.043,.045]]:[[0,.071,.072],[.26,.075,.065],[.57,.060,.059],[1,.052,.053]],coat,5,limbs);
  m.ell(...elbow,female?.044:.055,.060,female?.048:.057,sleeve,sleeveMat,5,limbs);
  m.limb(elbow,wrist,female?[[0,.042,.045],[.27,.046,.043],[.58,.034,.034],[1,.025,.027]]:[[0,.051,.051],[.27,.056,.050],[.58,.043,.040],[1,.030,.031]],sleeve,sleeveMat,limbs);
  if(detail&&!shortSleeve){let cuff=wrist.map((v,i)=>v+(elbow[i]-v)*.13);m.tube(cuff,wrist,female?.032:.044,female?.029:.039,mul(coat,.71),5,limbs);}
  m.ell(wrist[0],wrist[1]-(armed?.015:.035),wrist[2]+.018,female?.033:.040,armed?.043:.061,armed?.043:(female?.023:.027),skin,skinMat,5,limbs);
  if(detail&&!armed){for(let j=0;j<4;j++){let a=wrist[0]+(j-1.5)*(female?.014:.017);m.tube([a,wrist[1]-.065,wrist[2]+.027],[a,wrist[1]-.101+(j===0||j===3?.014:0),wrist[2]+.041],.009,.006,skin,skinMat,6);}m.ell(wrist[0]-s*.031,wrist[1]-.024,wrist[2]+.035,.014,.033,.015,skin,skinMat,5,7);}
 }
 if(armed)carriedWeapon(m,e.weapon,weaponTransform,detail);
 // Anatomically proportioned continuous head, sculpted jaw/cheek/forehead.
 let hy=1.697+dy,hz=lean+.052;
 m.tube([0,1.48+dy,lean+.025],[0,1.60+dy,hz],female?.052:.066,female?.043:.052,skin,skinMat,limbs);
 let head=female?[[-.128,.020,.018,.018],[-.116,.029,.031,.042],[-.095,.018,.052,.064],[-.067,.008,.068,.076],[-.035,.003,.083,.087],[.007,-.002,.086,.092],[.052,-.006,.087,.091],[.090,-.010,.072,.077],[.119,-.012,.042,.046],[.133,-.012,.004,.005]]:[[-.130,.015,.030,.018],[-.113,.032,.055,.051],[-.091,.015,.073,.073],[-.063,.008,.086,.086],[-.028,0,.093,.092],[.010,-.003,.095,.095],[.052,-.008,.094,.094],[.092,-.010,.077,.080],[.119,-.012,.044,.049],[.133,-.012,.004,.005]];
 // Sculpt orbital sockets, cheekbones, jaw and nasal bridge directly into the continuous mesh.
 const torsoTF=m.tf,tilt=infected?.07*Math.sin(t*1.8+id)+.09:Math.sin(t*1.2)*.018;
 m.tf=(v,n)=>{let yy=v[1]-(n?0:hy),xx=v[0],c=Math.cos(tilt),s=Math.sin(tilt);return torsoTF([xx*c-yy*s,xx*s+yy*c+(n?0:hy),v[2]],n)};
 const sculpt=v=>{let x=v[0],y=v[1]-hy,z=v[2]-hz,front=Math.max(0,Math.min(1,(z+.015)/.09)),G=(a,b,c,d)=>Math.exp(-Math.pow((Math.abs(x)-a)/b,2)-Math.pow((y-c)/d,2));
  v[2]+=front*(female?
  -.011*G(.038,.023,.012,.020)+.016*G(.052,.023,-.023,.024)+.004*G(.035,.023,.038,.016)-.006*G(.050,.035,-.065,.022)+.023*G(0,.015,-.007,.045)+.018*G(0,.015,-.037,.016)+.006*G(0,.029,-.069,.009)+.009*G(0,.030,-.082,.012):
  -.018*G(.040,.024,.012,.022)+.012*G(.058,.025,-.027,.023)+.009*G(.032,.028,.036,.019)-.009*G(.050,.035,-.068,.023)+.030*G(0,.017,-.007,.047)+.024*G(0,.020,-.037,.018)-.007*G(0,.031,-.073,.010)+.009*G(0,.033,-.085,.014));
  if(infected)v[2]+=front*.004*Math.sin(x*45+id)*Math.sin(y*37+id);return v;
 };
 m.uvTF=v=>[v[0],v[1]-hy,v[2]-hz];const faceMat=infected?19+id%2:female?18:17;
 m.loft(head.map(([y,z,rx,rz])=>[hy+y,0,hz+z,rx,rz]),skin,faceMat,detail?28:18,sculpt);
 m.uvTF=null;
 for(let side of [-1,1]){
  m.ell(side*(female?.083:.093),hy-.026,hz-.002,female?.011:.014,female?.030:.036,.021,skin,skinMat,5,9);
  if(detail)m.ell(side*(female?.090:.100),hy-.025,hz+.007,.008,.021,.009,mul(skin,.74),skinMat,5,9);
 }
 let hc=infected?([ [.17,.16,.13],[.26,.21,.15],[.10,.105,.09]][id%3]):app.hairColor==='Brown'?[.26,.16,.10]:app.hairColor==='Silver'?[.56,.56,.51]:app.hairColor==='Blond'?[.49,.37,.20]:[.13,.12,.10];
 survivorHair(m,app,hy,hz,hc,detail,t,moving,female);
 if(!infected){
  if(!female&&['Full beard','Short beard'].includes(app.beard))m.ell(0,hy-.099,hz+.048,.061,app.beard==='Full beard'?.041:.023,.040,hc,14,7,14);if(!female&&app.beard==='Moustache')m.ell(0,hy-.063,hz+.098,.034,.006,.008,hc,14,5,12);
  if(app.accessory==='Cap'){m.ell(0,hy+.112,hz,.108,.058,.114,[.17,.23,.18],5,7,14);m.box(0,hy+.083,hz+.091,.18,.016,.15,[.17,.23,.18],5);}
  if(app.accessory==='Sunglasses'){m.box(0,hy+.014,hz+.102,.165,.028,.015,C.dark,4);for(let s of [-1,1])m.ell(s*.040,hy+.014,hz+.113,.034,.020,.009,[.06,.09,.08],8,5,10);}
 }
 m.tf=old;m.detail=oldDetail;
}
export function characterGeometryStats(detail,infected=true,variant=1,state="chase",appearance={hair:"Crew cut",beard:"None"},pose={}){let m=new Mesh();human(m,{id:variant,x:0,z:0,yaw:0,state,attack:.52,appearance,move:state==='chase',...pose},1,infected,detail);let hairVertices=0,minHairY=Infinity,maxHairY=-Infinity,waistWidth=0,hipWidth=0,shoulderWidth=0;
 for(let i=0;i<m.a.length;i+=13){let x=Math.abs(m.a[i]),y=m.a[i+1],mat=m.a[i+9];if(mat===27){hairVertices++;minHairY=Math.min(minHairY,y);maxHairY=Math.max(maxHairY,y);}if(mat===5){if(y>1.08&&y<1.14&&x<.19)waistWidth=Math.max(waistWidth,x);if(y>.83&&y<.92&&x<.215)hipWidth=Math.max(hipWidth,x);if(y>1.39&&y<1.46)shoulderWidth=Math.max(shoulderWidth,x);}}
 return {vertices:m.a.length/13,finite:m.a.every(Number.isFinite),hairVertices,minHairY:hairVertices?minHairY:null,maxHairY:hairVertices?maxHairY:null,waistWidth,hipWidth,shoulderWidth};}
function crate(m,c){let{x,z}=c,col=c.type==='medical'?[.32,.42,.32]:c.type==='crossbow'?[.41,.34,.20]:[.43,.39,.26];m.box(x,.20,z,.75,.40,.52,col,3);for(let a of [-.27,.27])m.box(x+a,.2,z,.055,.41,.56,C.metal,4);if(c.open)m.box(x,.44,z+.38,.78,.09,.52,col,3);else{m.box(x,.435,z,.80,.095,.56,mul(col,1.18),3);m.box(x,.42,z-.29,.12,.13,.055,C.metal,4);m.box(x,.26,z-.27,.28,.1,.012,[.54,.62,.41],7);if(c.type==='medical'){m.box(x,.49,z,.27,.014,.075,C.cream,7);m.box(x,.49,z,.075,.014,.27,C.cream,7)}}}
function gunOffset(p,t,fx){
 let aim=p.aim?0:.19,walk=p.move?Math.sin(t*(p.sprint?12:8))*.012:Math.sin(t*2)*.003,lower=p.reload>0?Math.sin(Math.min(1,p.reload/1.8)*PI)*.25:0,recoil=fx.recoil||0;
 return [aim+walk,(p.aim?-.147:-.215)-lower+Math.abs(walk)*.38,.48-recoil*.10];
}
function gun(m,p,fx){
 m.detail=true;
 const long=['sm4','s500'].includes(p.weapon),crossbow=p.weapon==='xbow',x=0,y=0,z=0;
 const steel=[.29,.32,.31],edge=[.41,.43,.41],poly=[.115,.13,.12],rubber=[.085,.092,.084],sleeve=[.28,.32,.27],skin=({Warm:[.65,.45,.32],Fair:[.78,.61,.47],Deep:[.40,.28,.19],Olive:[.64,.54,.35]}[p.appearance?.skin]||C.skin);
 const box=(a,b,c,w,h,d,col,mat=4,rot=0)=>m.box(x+a,y+b,z+c,w,h,d,col,mat,rot);
 const tube=(a,b,r1,r2,col,mat=4,sides=12)=>m.tube(a.map((v,i)=>v+[x,y,z][i]),b.map((v,i)=>v+[x,y,z][i]),r1,r2,col,mat,sides);
 const oval=(a,b,c,w,h,d,col,mat=6,rows=6,cols=12)=>m.ell(x+a,y+b,z+c,w,h,d,col,mat,rows,cols);
 // Forearms and ribbed sleeve cuffs; the right hand encloses a modeled grip.
 tube([.20,-.24,-.31],[.035,-.105,-.04],.064,.039,sleeve,5,16);
 tube([.055,-.126,-.07],[.035,-.105,-.04],.045,.042,mul(sleeve,.72),5,14);
 oval(.025,-.113,-.015,.040,.065,.057,skin);
 if(crossbow){
  box(0,.014,.13,.071,.076,.50,C.wood,3);box(0,.072,.11,.061,.055,.56,steel);
  for(let side of [-1,1]){tube([0,.034,.35],[side*.31,.015,.29],.025,.018,steel);tube([side*.31,.015,.29],[0,.023,-.045],.005,.005,C.cream);tube([side*.05,.075,.12],[side*.05,.075,.35],.010,.010,poly);}
  tube([0,.112,-.03],[0,.112,.48],.008,.008,edge);box(0,.118,-.04,.033,.024,.10,poly);
 }else{
  const length=long?.43:.246,front=length*.5+.045,back=-length*.5+.045,slideWidth=long?.084:.066;
  box(0,.019,.045,slideWidth*.91,.072,length,poly);
  box(0,.078,.045,slideWidth,.075,length+.018,steel);
  box(0,.113,.045,slideWidth*.75,.020,length+.010,mul(steel,1.14));
  // Polymer frame rail, takedown lever and metal slide serrations.
  for(let side of [-1,1]){
   box(side*slideWidth*.50,.054,.048,.007,.016,length*.87,mul(steel,.76));
   for(let j=0;j<7;j++)box(side*(slideWidth*.50+.001),.078,back+.018+j*.013,.004,.050,.006,poly);
   box(side*slideWidth*.51,.035,back+.087,.007,.018,.045,edge);
   box(side*slideWidth*.49,.092,front-.034,.009,.026,.030,poly);
  }
  if(!long){box(.027,.095,.052,.016,.028,.065,poly);box(.029,.083,.051,.017,.013,.065,edge);}
  // Tapered grip, inset traction plates and a distinct magazine base.
  m.loft([[y-.19,x,z-.073,.028,.033],[y-.15,x,z-.068,.031,.043],[y-.081,x,z-.050,.032,.044],[y-.014,x,z-.035,.030,.046]],poly,4,16);
  box(0,-.186,-.072,.069,.018,.088,rubber);
  for(let j=0;j<6;j++)box(0,-.155+j*.020,-.114+j*.005,.055,.006,.006,mul(rubber,.65),5);
  let guard=[[-.028,-.011,.012],[-.031,-.054,.027],[-.026,-.078,.096],[.026,-.078,.096],[.031,-.054,.027],[.028,-.011,.012]];
  for(let j=0;j<guard.length-1;j++)tube(guard[j],guard[j+1],.006,.006,poly,4,8);
  tube([0,-.016,.032],[0,-.050,.051],.008,.006,edge,4,8);
  // Barrel, crown, and fictional sight assembly.
  let end=front+(long?.14:.040);tube([0,.080,front-.07],[0,.080,end],long?.024:.020,long?.024:.020,poly,4,18);
  tube([0,.080,end-.013],[0,.080,end+.004],long?.028:.024,long?.028:.024,steel,4,18);
  tube([0,.080,end+.005],[0,.080,end+.007],.014,.014,[.021,.023,.022],8,16);
  box(0,.128,back+.024,.071,.014,.044,poly);
  for(let side of [-1,1]){box(side*.024,.141,back+.024,.014,.024,.037,poly);box(side*.023,.143,back+.004,.008,.009,.005,[.75,.76,.65],7);}
  box(0,.133,front-.015,.016,.031,.024,poly);box(0,.147,front-.024,.007,.009,.005,[.78,.81,.64],7);
  if(long){box(0,-.014,.17,.081,.085,.20,poly);for(let i=0;i<7;i++)box(0,-.065,.086+i*.025,.082,.011,.010,rubber);box(0,.12,-.02,.050,.033,.22,poly);for(let i=0;i<8;i++)box(0,.142,-.115+i*.028,.058,.014,.012,steel);}
  // The thumb and fingertips have individual silhouettes rather than a single mitten.
  oval(.039,-.074,-.036,.016,.045,.032,skin,6,5,9);
  for(let j=0;j<4;j++){oval(-.032,-.079-j*.023,-.017,.017,.015,.038,skin,6,4,10);}
  if(fx.flash>.05){oval(0,.080,end+.085,.058,.058,.16,[1.,.58,.12],7,4,8);oval(0,.080,end+.095,.021,.024,.18,[1.,.94,.63],7,4,8);}
 }
 // Supporting hand and cuff are connected to the wrist instead of floating.
 const support=long||crossbow?.22:.056;
 tube([-.24,-.24,-.29],[-.057,-.104,support-.05],.065,.037,sleeve,5,16);
 tube([-.085,-.130,support-.085],[-.057,-.104,support-.05],.043,.040,mul(sleeve,.68),5,14);
 oval(-.044,-.095,support,.044,.045,.061,skin,6,7,14);
 for(let i=0;i<4;i++)oval(-.046+i*.020,-.056,support+.025,.014,.021,.037,skin,6,5,10);
 m.tf=null;
}
const postVS=`#version 300 es
precision highp float;out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const postFS=`#version 300 es
precision highp float;in vec2 uv;uniform sampler2D scene,sceneDepth;uniform vec2 motion,texel;uniform float t,quality,aim,focusOn,skyOn;uniform vec3 skyForward,skyRight,skyUp,sunDirection;uniform vec2 skyScale;out vec4 outColor;
vec3 at(vec2 q){return texture(scene,clamp(q,.001,.999)).rgb;}
float distanceAt(vec2 q){return clamp(.071/max(.001,1.001-(2.*texture(sceneDepth,clamp(q,.001,.999)).r-1.)),.035,70.);}
void main(){
 vec3 c=at(uv);
 if(dot(motion,motion)>1.e-9)c=c*.88+(at(uv+motion)+at(uv-motion))*.06;
 float depth=texture(sceneDepth,uv).r;
 if(skyOn>.5&&depth>.99998){vec2 q=(uv*2.-1.)/skyScale;vec3 ray=normalize(skyForward+skyRight*q.x+skyUp*q.y);float y=max(ray.y,0.),a=max(0.,dot(ray,sunDirection));vec3 sky=mix(vec3(.90,.65,.38),vec3(.31,.44,.55),smoothstep(0.,.86,y));sky+=vec3(.32,.14,.036)*pow(a,7.)+vec3(.65,.37,.10)*pow(a,100.);c=mix(sky,vec3(1.,.88,.62),smoothstep(.9996,.99991,a));}
 else {
  if(focusOn>.5&&aim>.5&&quality>.5){
   float z=distanceAt(uv),focal=clamp(distanceAt(vec2(.5)),1.2,18.);
   float strength=smoothstep(.3,.9,abs(1.-focal/max(z,.08)))*.22*smoothstep(.16,.65,length(uv-.5));
   vec2 off=texel*1.1;vec3 blurred=c;float weight=1.;
   for(int j=0;j<4;j++){vec2 q=uv+(j==0?vec2(off.x,0.):j==1?vec2(-off.x,0.):j==2?vec2(0.,off.y):vec2(0.,-off.y));float w=1.-smoothstep(.12,.4,abs(distanceAt(q)-z)/max(z,.1));blurred+=at(q)*w;weight+=w;}
   c=mix(c,blurred/weight,strength);
  }
  if(quality>1.5){float z=distanceAt(uv),shadow=0.,rad=clamp(8./max(z,.8),2.,6.);
   for(int j=0;j<2;j++){vec2 o=j==0?vec2(1.,.7):vec2(-1.,-.7);float delta=z-distanceAt(uv+o*texel*rad);shadow+=smoothstep(.035,.15,delta)*(1.-smoothstep(.35,1.3,delta));}
   c*=1.-shadow*.045;
  }
 }
 float lum=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(lum),c,.88);c=mix(c*vec3(.97,1.005,1.025),c*vec3(1.055,1.02,.96),smoothstep(.2,.78,lum));c=(c-.18)*1.07+.18;c*=1.-.19*smoothstep(.22,.74,length(uv-.5));outColor=vec4(max(c,0.),1.);
}`;
// Original procedural 32-bit radiance panorama uploaded as a mipmapped HDR texture.
const SUN=norm([-.78,.29,-.55]),SUN_FORWARD=SUN.map(v=>-v),SUN_RIGHT=norm(cross(SUN_FORWARD,[0,1,0])),SUN_UP=norm(cross(SUN_RIGHT,SUN_FORWARD)),SUN_CENTER=[W*CELL/2,4,H*CELL/2];
function environmentHDR(g){const w=256,h=128,data=new Float32Array(w*h*4);let sun=SUN;for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=(x+.5)/w*2*PI-PI,b=(y+.5)/h*PI-PI/2,d=[Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a)],sky=Math.max(0.,d[1]),halo=Math.pow(Math.max(0.,d.reduce((s,v,i)=>s+v*sun[i],0)),45)*6,strip=Math.pow(Math.max(0.,d[1]),8)*.7,i=(y*w+x)*4;data.set([.085+sky*.28+halo+strip,.10+sky*.43+halo*.59+strip,.105+sky*.50+halo*.25+strip*.65,1],i)}
let tex=g.createTexture();g.bindTexture(g.TEXTURE_2D,tex);g.texImage2D(g.TEXTURE_2D,0,g.RGBA16F,w,h,0,g.RGBA,g.FLOAT,data);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR_MIPMAP_LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.REPEAT);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.generateMipmap(g.TEXTURE_2D);return tex}
function bakeWallVisibility(g,map){const {MAP,lights}=map;
 const sub=6,w=W*sub,h=H*sub,data=new Uint8Array(w*h*lights.length);
 for(let i=0;i<lights.length;i++){let l=lights[i];
  for(let z=0;z<h;z++)for(let x=0;x<w;x++){
   let px=(x+.5)*CELL/sub,pz=(z+.5)*CELL/sub,open=0;if(Math.hypot(l.x-px,l.z-pz)>30)continue;
   if(MAP[Math.floor(pz/CELL)]?.[Math.floor(px/CELL)]!==0)continue;
   for(let k=0;k<3;k++){let lx=l.x+(k-1)*.28,lz=l.z+(k-1)*.19,d=Math.hypot(lx-px,lz-pz),ok=1;
    for(let t=.14;t<d;t+=.28){let a=px+(lx-px)*t/d,b=pz+(lz-pz)*t/d;if(MAP[Math.floor(b/CELL)]?.[Math.floor(a/CELL)]!==0){ok=0;break;}}
    open+=ok;
   }
   data[(i*h+z)*w+x]=Math.round(open*85);
  }
 }
 let tex=g.createTexture();g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D_ARRAY,tex);g.pixelStorei(g.UNPACK_ALIGNMENT,1);g.texImage3D(g.TEXTURE_2D_ARRAY,0,g.R8,w,h,lights.length,0,g.RED,g.UNSIGNED_BYTE,data);g.texParameteri(g.TEXTURE_2D_ARRAY,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D_ARRAY,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D_ARRAY,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D_ARRAY,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.pixelStorei(g.UNPACK_ALIGNMENT,4);g.activeTexture(g.TEXTURE0);return tex;
}
function blankVisibility(g){let t=g.createTexture();g.bindTexture(g.TEXTURE_2D_ARRAY,t);g.texImage3D(g.TEXTURE_2D_ARRAY,0,g.R8,1,1,1,0,g.RED,g.UNSIGNED_BYTE,new Uint8Array([255]));g.texParameteri(g.TEXTURE_2D_ARRAY,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D_ARRAY,g.TEXTURE_MAG_FILTER,g.NEAREST);return t;}
const shadowVS=`#version 300 es
precision highp float;layout(location=0)in vec3 aP;uniform vec3 origin,right,up,forward,modelOrigin;uniform mat3 modelBasis;
void main(){vec3 q=modelBasis*aP+modelOrigin-origin;float z=dot(q,forward);gl_Position=vec4(dot(q,right)*1.45,dot(q,up)*1.45,1.001*z-.071,z);}`;
const shadowFS=`#version 300 es
precision highp float;void main(){}`;
const sunVS=`#version 300 es
precision highp float;layout(location=0)in vec3 aP;uniform vec3 origin,right,up,forward,modelOrigin;uniform mat3 modelBasis;
void main(){vec3 q=modelBasis*aP+modelOrigin-origin;gl_Position=vec4(dot(q,right)/42.,dot(q,up)/42.,dot(q,forward)/70.,1.);}`;
function makeTorchShadow(g,vertexSource=shadowVS,size=512){
 let f=g.createFramebuffer(),depth=g.createTexture(),program=g.createProgram();
 g.attachShader(program,compile(g,g.VERTEX_SHADER,vertexSource));g.attachShader(program,compile(g,g.FRAGMENT_SHADER,shadowFS));g.linkProgram(program);
 if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
 g.bindTexture(g.TEXTURE_2D,depth);g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,size,size,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
 g.bindFramebuffer(g.FRAMEBUFFER,f);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,depth,0);g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
 if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Flashlight shadow framebuffer unavailable');
 g.bindFramebuffer(g.FRAMEBUFFER,null);let u={};for(let k of ['origin','right','up','forward','modelBasis','modelOrigin'])u[k]=g.getUniformLocation(program,k);return{f,depth,size,program,u};
}
function target(g,w,h){let f=g.createFramebuffer(),texture=g.createTexture(),depth=g.createTexture();g.bindTexture(g.TEXTURE_2D,texture);g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.bindTexture(g.TEXTURE_2D,depth);g.texImage2D(g.TEXTURE_2D,0,g.DEPTH_COMPONENT24,w,h,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);g.bindFramebuffer(g.FRAMEBUFFER,f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,texture,0);g.framebufferTexture2D(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.TEXTURE_2D,depth,0);if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Render target incomplete');g.bindFramebuffer(g.FRAMEBUFFER,null);return{f,texture,depth,w,h}}
function destroy(g,o){if(o){g.deleteFramebuffer(o.f);g.deleteTexture(o.texture);g.deleteTexture(o.depth)}}
const IDENTITY=new Float32Array([1,0,0,0,1,0,0,0,1]),ZERO=new Float32Array(3);
function chunkGeometry(mesh,size=6.6){
 const a=mesh.a,triangles=a.length/39,ids=new Uint16Array(triangles),groups=[],byCell=new Map();
 for(let t=0;t<triangles;t++){
  const i=t*39,x=(a[i]+a[i+13]+a[i+26])/3,z=(a[i+2]+a[i+15]+a[i+28])/3,key=Math.floor(x/size)+','+Math.floor(z/size);
  let g=byCell.get(key);if(g===undefined){g=groups.length;byCell.set(key,g);groups.push({count:0,minX:Infinity,maxX:-Infinity,minZ:Infinity,maxZ:-Infinity})}
  ids[t]=g;let b=groups[g];b.count+=3;
  for(let j=0;j<39;j+=13){b.minX=Math.min(b.minX,a[i+j]);b.maxX=Math.max(b.maxX,a[i+j]);b.minZ=Math.min(b.minZ,a[i+j+2]);b.maxZ=Math.max(b.maxZ,a[i+j+2]);}
 }
 let cursor=0;for(let b of groups){b.first=cursor;b.write=cursor*13;cursor+=b.count;b.x=(b.minX+b.maxX)/2;b.z=(b.minZ+b.maxZ)/2;b.r=Math.hypot(b.maxX-b.minX,b.maxZ-b.minZ)/2;}
 const data=new Float32Array(a.length);
 for(let t=0;t<triangles;t++){let b=groups[ids[t]],i=t*39;for(let j=0;j<39;j++)data[b.write+j]=a[i+j];b.write+=39;}
 return {a:data,chunks:groups};
}
export class Renderer{
 constructor(canvas,preview=false){this.canvas=canvas;this.isPreview=preview;let g=this.gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:true,powerPreference:'high-performance'});if(!g)throw Error('WebGL 2 is required. Enable hardware acceleration or use Chrome.');this.program=link(g);g.useProgram(this.program);this.u={};for(let s of ['camera','right','up','forward','scale','lp[0]','lc[0]','count','torch','flash','time','weapon','mirrorTex','hdrEnvironment','resolution','reflectionPass','reflectionOn','shadowCount','shadowBodies[0]','wallVisibility','lightIndices[0]','torchDepth','torchOrigin','torchRight','torchUp','torchForward','torchShadowOn','outdoor','atmosphere','materialAtlas','atlasMeans[0]','textureReady','faceReady','infectedReady','sunDepth','sunDirection','sunCenter','sunRight','sunUp','sunOn','fogDensity','fogFalloff','renderTier','modelBasis','modelOrigin'])this.u[s]=g.getUniformLocation(this.program,s);this.map=getMap(1);this.level=null;this.dynamic=this.buffer(new Mesh(),true);this.weap=this.buffer(new Mesh(),true);g.enable(g.DEPTH_TEST);g.depthFunc(g.LEQUAL);g.disable(g.CULL_FACE);g.clearColor(.057,.075,.065,1);this.quality='High';this.motionBlur='Off';this.depthFocus='Subtle';this.budget=createRenderBudget();this.dynamicScale=this.budget.scale;this.actors=new Map();this.guns=new Map();this.propsKey='';this.propBuffer=null;this.torchPose=null;this.previewTick=-1;this.previewKey='';this.hdr=environmentHDR(g);this.materialAtlas=createMaterialAtlas(g);this.visibility=blankVisibility(g);this.torchMap=makeTorchShadow(g);this.sunMap=makeTorchShadow(g,sunVS,1024);this.sunFrame=0;this.sunReady=false;this.particles=[];this.lastCam=null;this.post=g.createProgram();g.attachShader(this.post,compile(g,g.VERTEX_SHADER,postVS));g.attachShader(this.post,compile(g,g.FRAGMENT_SHADER,postFS));g.linkProgram(this.post);if(!g.getProgramParameter(this.post,g.LINK_STATUS))throw Error(g.getProgramInfoLog(this.post));this.postVAO=g.createVertexArray();this.postU={};for(let k of ['scene','sceneDepth','motion','texel','t','quality','aim','focusOn','skyOn','skyForward','skyRight','skyUp','skyScale','sunDirection'])this.postU[k]=g.getUniformLocation(this.post,k);this.dust=Array.from({length:85},(_,i)=>({x:Math.sin(i*73.1)*.5+.5,y:Math.sin(i*31.7)*.5+.5,z:Math.cos(i*61.1)*.5+.5,phase:i*.71}))}
 buffer(m,dyn){let g=this.gl,b=g.createBuffer(),vao=g.createVertexArray();g.bindVertexArray(vao);g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,(m.a instanceof Float32Array?m.a:new Float32Array(m.a)),dyn?g.DYNAMIC_DRAW:g.STATIC_DRAW);for(let [i,n,off]of [[0,3,0],[1,3,3],[2,3,6],[3,1,9],[4,3,10]]){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,n,g.FLOAT,false,52,off*4)}return{b,vao,count:m.a.length/13,chunks:m.chunks}}
 update(buf,m){let g=this.gl;g.bindBuffer(g.ARRAY_BUFFER,buf.b);g.bufferData(g.ARRAY_BUFFER,new Float32Array(m.a),g.DYNAMIC_DRAW);buf.count=m.a.length/13;g.bindVertexArray(buf.vao);g.drawArrays(g.TRIANGLES,0,buf.count)}
 resize(){let d=this.isPreview?1:this.budget.scale,w=Math.max(1,Math.floor(this.canvas.clientWidth*d)),h=Math.max(1,Math.floor(this.canvas.clientHeight*d));if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;this.gl.viewport(0,0,w,h)}}
 begin(camera,yaw,pitch,fov,t,torch,flash,sel){let g=this.gl,u=this.u,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),right=[cy,0,-sy],forward=[sy*cp,sp,cy*cp],up=[-sy*sp,cp,-cy*sp],f=1/Math.tan(fov*PI/360),lp=new Float32Array(24),lc=new Float32Array(24);sel.forEach((l,i)=>{lp.set([l.x,l.y,l.z],i*3);lc.set(l.color,i*3)});g.useProgram(this.program);this.model(u);g.uniform1f(u.renderTier,this.isPreview?2:this.budget.tier);g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,this.hdr);g.uniform1i(u.hdrEnvironment,1);g.activeTexture(g.TEXTURE5);g.bindTexture(g.TEXTURE_2D_ARRAY,this.materialAtlas.texture);g.uniform1i(u.materialAtlas,5);g.uniform3fv(u['atlasMeans[0]'],this.materialAtlas.means);g.uniform1f(u.textureReady,this.materialAtlas.ready?1:0);g.uniform1f(u.faceReady,this.materialAtlas.faceReady?1:0);g.uniform1f(u.infectedReady,this.materialAtlas.infectedReady?1:0);g.activeTexture(g.TEXTURE3);g.bindTexture(g.TEXTURE_2D_ARRAY,this.visibility);g.uniform1i(u.wallVisibility,3);g.uniform1iv(u['lightIndices[0]'],Int32Array.from({length:8},(_,i)=>!this.isPreview?this.map.lights.indexOf(sel[i]):-1));g.activeTexture(g.TEXTURE0);g.uniform3fv(u.camera,camera);g.uniform3fv(u.right,right);g.uniform3fv(u.up,up);g.uniform3fv(u.forward,forward);g.uniform2f(u.scale,f/(this.canvas.width/this.canvas.height),f);g.uniform3fv(u['lp[0]'],lp);g.uniform3fv(u['lc[0]'],lc);g.uniform1i(u.count,sel.length);g.uniform1f(u.torch,torch);g.uniform3fv(u.torchOrigin,camera.map((v,i)=>v+right[i]*.10-up[i]*.13));g.uniform3fv(u.torchRight,right);g.uniform3fv(u.torchUp,up);g.uniform3fv(u.torchForward,forward);g.activeTexture(g.TEXTURE4);g.bindTexture(g.TEXTURE_2D,this.torchMap.depth);g.uniform1i(u.torchDepth,4);g.uniform1f(u.torchShadowOn,0);let outside=!!this.map.theme?.outdoor;g.uniform1f(u.outdoor,outside?1:0);g.activeTexture(g.TEXTURE6);g.bindTexture(g.TEXTURE_2D,this.sunMap.depth);g.uniform1i(u.sunDepth,6);g.uniform3fv(u.sunDirection,SUN);g.uniform3fv(u.sunRight,SUN_RIGHT);g.uniform3fv(u.sunUp,SUN_UP);g.uniform3fv(u.sunCenter,SUN_CENTER);g.uniform1f(u.sunOn,outside&&this.sunReady?1:0);g.uniform1f(u.fogDensity,outside?.076:(['sewer','bio'].includes(this.map.theme?.style)?.086:.040));g.uniform1f(u.fogFalloff,outside?.83:.95);g.uniform3fv(u.atmosphere,this.map.theme?.sky||[.064,.072,.069]);g.clearColor(...(this.map.theme?.sky||[.057,.075,.065]),1);g.activeTexture(g.TEXTURE0);g.uniform1f(u.flash,flash);g.uniform1f(u.time,t);g.uniform1f(u.weapon,0);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);return{camera,right,up,forward}}
 targets(){this.resize();let g=this.gl,w=this.canvas.width,h=this.canvas.height;if(this.targetW!==w||this.targetH!==h){destroy(g,this.scene);destroy(g,this.mirror);this.scene=target(g,this.isPreview?1:w,this.isPreview?1:h);this.mirror=target(g,this.isPreview?1:Math.max(1,Math.floor(w*.30)),this.isPreview?1:Math.max(1,Math.floor(h*.30)));this.mirrorReady=false;this.targetW=w;this.targetH=h}}
 emit(x,y,z,type='impact'){let n=type==='blast'?40:type==='spark'?10:14;for(let i=0;i<n;i++){let a=Math.random()*PI*2,v=.8+Math.random()*3;this.particles.push({x,y,z,vx:Math.cos(a)*v,vy:Math.random()*2.5,vz:Math.sin(a)*v,life:.25+Math.random()*.7,size:.014+Math.random()*.025,type})}if(this.particles.length>400)this.particles.splice(0,this.particles.length-400)}
 particleMesh(m,camera,t,dt){
 const tier=this.budget.tier,dot=(x,y,z,r,col)=>{m.tri([x-r,y-r,z],[x+r,y-r,z],[x,y+r,z],col,7);m.tri([x,y-r,z-r],[x,y-r,z+r],[x,y+r,z],col,7)};
 for(let p of this.particles){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;p.vy-=4*dt;if(p.y<.025){p.y=.025;p.vy*=-.2}if(p.life>0){let a=Math.min(1,p.life*2);dot(p.x,p.y,p.z,p.size,[.9*a,.57*a,.20*a])}}
 this.particles=this.particles.filter(p=>p.life>0);
 for(let i=0;i<(tier===2?60:tier===1?25:8);i++){let d=this.dust[i],x=camera[0]+(d.x-.5)*12+Math.sin(t*.29+d.phase)*.5,y=.2+d.y*2.65+Math.sin(t*.4+d.phase)*.12,z=camera[2]+(d.z-.5)*12+Math.cos(t*.22+d.phase)*.5,a=.13+.12*Math.sin(d.phase+t*.5);dot(x,y,z,.009,[a*.8,a,a*.76])}
 }
 shadowUniform(world,camera,local=null){let g=this.gl,arr=[...(local?[{x:local.x,z:local.z,r:.48}]:[]),...(world.enemies||[]).filter(e=>!e.dead).map(e=>({x:e.x,z:e.z,r:.44})),...(world.crates||[]).map(e=>({x:e.x,z:e.z,r:.65})),...this.map.props.map(e=>({x:e.x,z:e.z,r:Math.max(e.w,e.d)*.65}))].sort((a,b)=>Math.hypot(a.x-camera[0],a.z-camera[2])-Math.hypot(b.x-camera[0],b.z-camera[2])).slice(0,this.budget.tier===2?14:this.budget.tier===1?9:5),data=new Float32Array(72);arr.forEach((o,i)=>data.set([o.x,o.z,o.r,1],i*4));g.uniform1i(this.u.shadowCount,arr.length);g.uniform4fv(this.u['shadowBodies[0]'],data)}
 postprocess(cam,t){let g=this.gl,u=this.postU;g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.canvas.width,this.canvas.height);g.disable(g.DEPTH_TEST);g.useProgram(this.post);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.scene.texture);g.uniform1i(u.scene,0);g.activeTexture(g.TEXTURE2);g.bindTexture(g.TEXTURE_2D,this.scene.depth);g.uniform1i(u.sceneDepth,2);g.uniform1f(u.aim,cam.aim?1:0);g.uniform1f(u.skyOn,this.map.theme?.outdoor?1:0);let cy=Math.cos(cam.yaw),sy=Math.sin(cam.yaw),cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch),f=1/Math.tan((cam.fov||77)*PI/360);g.uniform3fv(u.skyRight,[cy,0,-sy]);g.uniform3fv(u.skyUp,[-sy*sp,cp,-cy*sp]);g.uniform3fv(u.skyForward,[sy*cp,sp,cy*cp]);g.uniform2f(u.skyScale,f/(this.canvas.width/this.canvas.height),f);g.uniform3fv(u.sunDirection,SUN);let prev=this.lastCam||cam,offset=motionOffset(cam.yaw,cam.pitch,prev.yaw,prev.pitch,this.motionBlur==='Low',cam.aim);
 g.uniform2fv(u.motion,offset);g.uniform2f(u.texel,1/this.scene.w,1/this.scene.h);g.uniform1f(u.t,t);g.uniform1f(u.quality,this.budget.tier);g.uniform1f(u.focusOn,this.depthFocus==='Subtle'?1:0);g.bindVertexArray(this.postVAO);g.drawArrays(g.TRIANGLES,0,3);g.enable(g.DEPTH_TEST);this.lastCam=cam}
 model(u,basis=IDENTITY,origin=ZERO){let g=this.gl;g.uniformMatrix3fv(u.modelBasis,false,basis);g.uniform3fv(u.modelOrigin,origin)}
 deleteBuffer(buf){if(buf){this.gl.deleteBuffer(buf.b);this.gl.deleteVertexArray(buf.vao)}}
 upload(buf,m){let g=this.gl;g.bindBuffer(g.ARRAY_BUFFER,buf.b);g.bufferData(g.ARRAY_BUFFER,new Float32Array(m.a),g.DYNAMIC_DRAW);buf.count=m.a.length/13}
 resetMission(){for(let a of this.actors.values())this.deleteBuffer(a.buf);this.actors.clear();this.propsKey='';this.lastCam=null;this.boomFraction=null;this.torchPose=null;this.mirrorReady=false;this.particles=[];this.budget=createRenderBudget(this.quality);}
 setMap(level){let map=getMap(level);if(map===this.map&&this.level)return;let g=this.gl;this.deleteBuffer(this.level);g.deleteTexture(this.visibility);this.map=map;this.level=this.buffer(chunkGeometry(roomMesh(map)),false);this.visibility=bakeWallVisibility(g,map);this.resetMission();this.sunReady=false;this.sunFrame=0;}
 drawStatic(cam=null){
  let g=this.gl;g.bindVertexArray(this.level.vao);
  if(!cam){g.drawArrays(g.TRIANGLES,0,this.level.count);return;}
  for(let b of this.level.chunks)if(inView(b.x,b.z,b.r,cam.camera,cam.yaw,cam.pitch,cam.fov,cam.aspect))g.drawArrays(g.TRIANGLES,b.first,b.count);
 }
 // Allocate actor buffers once, rebuild only visible poses at a staggered animation cadence.
 // Positions and orientation continue to update every rendered frame on the GPU.
 actorVisible(e,cam,d){
  if(this.map.theme?.outdoor||d<6||e.dead)return true;
  const [x,,z]=cam.camera,dx=e.x-x,dz=e.z-z,inv=1/Math.max(d,.01),rx=-dz*inv*.72,rz=dx*inv*.72;
  // Three generously spaced sight lines retain silhouettes peeking around corners.
  return los(x,z,e.x,e.z,this.map)||los(x,z,e.x+rx,e.z+rz,this.map)||los(x,z,e.x-rx,e.z-rz,this.map);
 }
 actorList(world,p,cam,t,showLocal=false){
  const tier=this.budget.tier,candidates=[];
  for(let e of world.enemies||[]){let d=Math.hypot(e.x-cam.camera[0],e.z-cam.camera[2]);if(inView(e.x,e.z,e.dead?2.0:1.25,cam.camera,cam.yaw,cam.pitch,cam.fov,cam.aspect,30)&&this.actorVisible(e,cam,d))candidates.push({e,d,infected:true,key:'e'+e.id})}
  for(let e of Object.values(world.players||{}))if(e.id!==p.id&&e.connected&&inView(e.x,e.z,1.25,cam.camera,cam.yaw,cam.pitch,cam.fov,cam.aspect,35))candidates.push({e,d:Math.hypot(e.x-cam.camera[0],e.z-cam.camera[2]),infected:false,key:'p'+e.id});
  if(showLocal)candidates.push({e:p,d:Math.hypot(p.x-cam.camera[0],p.z-cam.camera[2]),infected:false,key:'local:'+p.id,local:true});
  candidates.sort((a,b)=>Number(!!b.local)-Number(!!a.local)||a.d-b.d);
  let refreshBudget=tier===2?3:tier===1?2:1,index=0;
  for(let a of candidates){
   let {e,d,infected,key}=a,detail=a.local?tier===2:d<(tier===2?4.5:tier===1?2.8:0)&&index++<(tier===2?2:1),cached=this.actors.get(key);
   const signature=infected?[e.kind,e.state,e.dead].join('|'):[e.move,e.down,e.dead,e.crouch,e.aim,e.sprint,e.weapon,!!e.reload,Math.round((e.pitch||0)*6),JSON.stringify(e.appearance)].join('|');
   let interval=e.dead&&t-(e.deathTime??t)>.65?Infinity:(a.local?.085:detail?.055:d<8?.095:.20);
   if(tier===0)interval*=1.25;
   const changes=!cached||cached.signature!==signature||cached.detail!==detail,due=!cached||t>=cached.next;
   if(!cached||(changes||due)&&refreshBudget>0){
    let m=new Mesh();
    human(m,{...e,x:0,z:0,yaw:0,jump:0},t,infected,detail);
    if(cached)this.upload(cached.buf,m);else cached={buf:this.buffer(m,true)};
    Object.assign(cached,{signature,detail,next:t+interval,last:t});this.actors.set(key,cached);refreshBudget--;
   }
   if(cached){cached.lastSeen=t;a.buf=cached.buf;a.origin=[e.x,infected?0:e.jump||0,e.z];const yaw=e.yaw||0,c=Math.cos(yaw),s=Math.sin(yaw);a.basis=[c,0,-s,0,1,0,s,0,c]}
  }
  // Removed or long-unseen entities are released; no hidden actor keeps animating.
  for(let [key,a] of this.actors)if(t-(a.lastSeen??a.last)>35){this.deleteBuffer(a.buf);this.actors.delete(key)}
  return candidates.filter(a=>a.buf);
 }
 drawActors(actors,u){let g=this.gl;for(let a of actors){this.model(u,a.basis,a.origin);g.bindVertexArray(a.buf.vao);g.drawArrays(g.TRIANGLES,0,a.buf.count)}this.model(u)}
 cachedProps(world){
  let key=[world.level,world.stage,world.panel,world.intel,(world.crates||[]).map(c=>c.open?'1':'0').join('')].join('|');
  if(this.propsKey===key&&this.propBuffer)return;
  let m=new Mesh();for(let c of world.crates||[])crate(m,c);
  let {objectives,exit,intel}=this.map;
  for(let [i,panel] of objectives.entries())m.box(panel.x,1.24,panel.z-.255,.15,.11,.045,i<(world.stage||0)?[.36,.95,.39]:i===(world.stage||0)?[.98,.66,.20]:[.88,.25,.13],7);
  m.box(exit.x,2.69,exit.z+.52,.10,.09,.035,world.panel?[.37,.95,.43]:[.8,.18,.10],7);
  if(!world.intel)m.box(intel.x,.108,intel.z,.30,.018,.21,[.65,.52,.22],7);
  if(this.propBuffer)this.upload(this.propBuffer,m);else this.propBuffer=this.buffer(m,false);
  this.propsKey=key;
 }
 drawProps(){const g=this.gl;if(this.propBuffer){g.bindVertexArray(this.propBuffer.vao);g.drawArrays(g.TRIANGLES,0,this.propBuffer.count)}}
 drawGun(p,basis,t,fx){
  const g=this.gl,key=[p.weapon,p.appearance?.skin||'Warm',fx.flash>.05?'flash':'normal'].join('|');
  let buf=this.guns.get(key);if(!buf){let m=new Mesh();gun(m,p,fx);buf=this.buffer(m,false);this.guns.set(key,buf)}
  const o=gunOffset(p,t,fx),origin=basis.camera.map((v,i)=>v+basis.right[i]*o[0]+basis.up[i]*o[1]+basis.forward[i]*o[2]);
  this.model(this.u,[...basis.right,...basis.up,...basis.forward],origin);g.bindVertexArray(buf.vao);g.drawArrays(g.TRIANGLES,0,buf.count);this.model(this.u);
 }
 draw(world,p,opts={}){
  if(!p)return;this.setMap(world.level);updateRenderBudget(this.budget,opts.frameDt||opts.dt||.016,this.quality);this.dynamicScale=this.budget.scale;this.targets();
  let g=this.gl,t=opts.time??world.time??0,lookYaw=opts.yaw??p.yaw??0,lookPitch=opts.pitch??p.pitch??0,tier=this.budget.tier;
  const local={...p,yaw:lookYaw,pitch:lookPitch,aim:opts.aim??p.aim};
  let yaw=lookYaw,pitch=lookPitch,camera=opts.camera||[p.x,(p.crouch?1.24:1.65)+(p.jump||0)+(p.move?Math.sin(t*10)*.009:0),p.z],third=false;
  if(opts.thirdPerson&&!opts.camera){
   const rig=thirdPersonCamera(local,this.map,lookYaw,lookPitch,opts.dt||.016,this.boomFraction);
   this.boomFraction=rig.fraction;
   if(rig.bodyVisible){({camera,yaw,pitch}=rig);third=true;}
  }else this.boomFraction=null;
  const aspect=this.canvas.width/this.canvas.height,fov=(opts.fov||77)*(local.aim?.80:1),cam={camera,yaw,pitch,fov,aspect},sel=this.map.lights.slice().sort((a,b)=>Math.hypot(a.x-camera[0],a.z-camera[2])-Math.hypot(b.x-camera[0],b.z-camera[2])).slice(0,tier===2?6:tier===1?4:3),torch=p.flash?1:0,flash=opts.fx?.flash||0;
  const actors=this.actorList(world,local,cam,t,third);this.cachedProps(world);
  // The torch remains on the actual survivor, independent of the camera boom.
  const torchBasis=lookBasis(lookYaw,lookPitch),eye=third?playerEye(local):camera;
  const torchOrigin=eye.map((v,i)=>v+torchBasis.right[i]*(third?.18:.10)-torchBasis.up[i]*.13+torchBasis.forward[i]*(third?.24:0));
  const torchCam={camera:torchOrigin,yaw:lookYaw,pitch:lookPitch,fov:94,aspect:1.1};
  let particleMesh=new Mesh();this.particleMesh(particleMesh,camera,t,opts.dt||.016);this.upload(this.dynamic,particleMesh);
  // Sun depth from static scenery does not need to be redrawn every frame.
  if(this.map.theme?.outdoor&&!this.sunReady){
   let sh=this.sunMap;g.bindFramebuffer(g.FRAMEBUFFER,sh.f);g.viewport(0,0,sh.size,sh.size);g.useProgram(sh.program);this.model(sh.u);
   g.uniform3fv(sh.u.origin,SUN_CENTER);g.uniform3fv(sh.u.right,SUN_RIGHT);g.uniform3fv(sh.u.up,SUN_UP);g.uniform3fv(sh.u.forward,SUN_FORWARD);
   g.clear(g.DEPTH_BUFFER_BIT);this.drawStatic();this.sunReady=true;
  }
  // Refresh flashlight maps when the look/position changes; tier 0 uses inexpensive
  // contact shadows and flashlight lighting instead of an additional geometry pass.
  const torchShadow=!!torch&&tier>0;
  if(torchShadow){
   let sh=this.torchMap,{right,up,forward}=torchBasis,origin=torchOrigin;
   g.bindFramebuffer(g.FRAMEBUFFER,sh.f);g.viewport(0,0,sh.size,sh.size);g.useProgram(sh.program);this.model(sh.u);
   g.uniform3fv(sh.u.origin,origin);g.uniform3fv(sh.u.right,right);g.uniform3fv(sh.u.up,up);g.uniform3fv(sh.u.forward,forward);
   g.clear(g.DEPTH_BUFFER_BIT);this.drawStatic(torchCam);this.drawProps();this.drawActors(actors.filter(a=>!a.local),sh.u);
  }
  // Planar reflections only where meaningful (wet surfaces) and with rendering headroom.
  const reflections=tier>=1&&this.map.theme?.floorMat===12;
  if(reflections){
   g.bindFramebuffer(g.FRAMEBUFFER,this.mirror.f);g.viewport(0,0,this.mirror.w,this.mirror.h);
   let mirrorBasis=this.begin([camera[0],-camera[1],camera[2]],yaw,-pitch,fov,t,0,0,sel);g.uniform3fv(this.u.up,mirrorBasis.up.map(x=>-x));g.uniform1f(this.u.reflectionPass,1);g.uniform1f(this.u.reflectionOn,0);g.uniform2f(this.u.resolution,this.mirror.w,this.mirror.h);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.scene.texture);g.uniform1i(this.u.mirrorTex,0);g.uniform1i(this.u.shadowCount,0);this.drawStatic(cam);this.drawProps();this.drawActors(actors,this.u);
  }
  g.bindFramebuffer(g.FRAMEBUFFER,this.scene.f);g.viewport(0,0,this.scene.w,this.scene.h);
  let basis=this.begin(camera,yaw,pitch,fov,t,torch,flash,sel);g.uniform1f(this.u.reflectionPass,0);g.uniform1f(this.u.torchShadowOn,torchShadow?1:0);g.uniform1f(this.u.reflectionOn,reflections?1:0);g.uniform2f(this.u.resolution,this.scene.w,this.scene.h);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);g.uniform1i(this.u.mirrorTex,0);this.shadowUniform(world,camera,third?local:null);
  g.uniform3fv(this.u.torchOrigin,torchOrigin);g.uniform3fv(this.u.torchRight,torchBasis.right);g.uniform3fv(this.u.torchUp,torchBasis.up);g.uniform3fv(this.u.torchForward,torchBasis.forward);
  this.drawStatic(cam);this.drawProps();this.drawActors(actors,this.u);g.bindVertexArray(this.dynamic.vao);g.drawArrays(g.TRIANGLES,0,this.dynamic.count);
  this.postprocess({yaw,pitch,fov,aim:local.aim&&!third},t);
  if(!third&&!opts.noGun&&!p.down&&!p.dead){g.useProgram(this.program);g.clear(g.DEPTH_BUFFER_BIT);g.uniform1f(this.u.weapon,1);g.uniform1f(this.u.reflectionOn,0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);this.drawGun(local,basis,t,opts.fx||{})}
  this.lastStats={perspective:third?'third':'first',reticle:third?projectReticle(aimPoint(world,local,lookYaw,lookPitch,this.map),cam,fov,aspect):[50,50],scale:this.budget.scale,tier,actors:actors.length,vertices:this.level.chunks.filter(b=>inView(b.x,b.z,b.r,camera,yaw,pitch,fov,aspect)).reduce((n,b)=>n+b.count,0)};
 }
 // Previews are also throttled when the pose is unchanged, without sacrificing resolution.
 dispose(){const g=this.gl;g.getExtension('WEBGL_lose_context')?.loseContext()}
 previewInfected(variant,t,close=true,pose='idle'){this.targets();let g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.canvas.width,this.canvas.height);
 let camera=close?[0,1.59,1.12]:[0,1.10,3.03],pitch=close?.025:-.066,fov=close?36:41;
 this.begin(camera,PI,pitch,fov,t,.24,0,[{x:1.25,y:2.3,z:1.5,color:[.94,.83,.69]},{x:-1.0,y:1.8,z:.6,color:[.30,.38,.45]},{x:-.7,y:2.3,z:-1,color:[.53,.46,.37]}]);
 g.uniform1f(this.u.reflectionPass,0);g.uniform1f(this.u.reflectionOn,0);g.uniform1i(this.u.shadowCount,0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);g.uniform1i(this.u.mirrorTex,0);
 let m=new Mesh();if(!close)m.tube([0,-.10,0],[0,0,0],.57,.57,C.dark,4,32);
 infectedHuman(m,{id:variant,x:0,z:0,yaw:Math.sin(t*.65)*.33,kind:pose==='runner'?'runner':'walker',state:pose==='runner'?'chase':pose,preview:true},t,true);
 this.update(this.dynamic,m);
 }
 preview(appearance,t,view='body'){
 this.targets();let g=this.gl;g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.canvas.width,this.canvas.height);
 const close=view==='portrait',back=view==='back',camera=close?[0,1.53,1.05]:[0,1.04,2.91],fov=close?38:43;
 this.begin(camera,PI,close?.08:-.055,fov,t,.30,0,[{x:1.2,y:2.25,z:1.7,color:[1.25,1.06,.85]},{x:-1.1,y:1.7,z:1.2,color:[.54,.64,.70]},{x:-.8,y:2.2,z:-1.2,color:[.72,.57,.40]}]);
 g.uniform1f(this.u.reflectionPass,0);g.uniform1f(this.u.reflectionOn,0);g.uniform1i(this.u.shadowCount,0);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,this.mirror.texture);g.uniform1i(this.u.mirrorTex,0);
 let m=new Mesh();if(!close)m.tube([0,-.10,0],[0,0,0],.45,.45,C.dark,4,32);
 human(m,{id:'preview',x:0,z:0,yaw:(back?PI:0)+Math.sin(t*.40)*(close?.22:.34),appearance},t,false);this.update(this.dynamic,m)
 }
}
