// All light and particles are evaluated from MIDI time rather than frame
// history, so a seek, an export, and a live preview render the same moment.
const INSTANCE_VERTEX = `
  varying vec2 vUv;
  varying vec3 vTint;
  varying float vZ;
  void main() {
    vUv = uv;
    vTint = instanceColor;
    vZ = (instanceMatrix * vec4(position,1.)).z;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
  }`;

export const CrystalShader = {
  uniforms: { uTime: {value:0}, uStyle:{value:0} },
  vertexShader: `
    attribute float aEnergy;
    varying vec3 vLocal;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying vec3 vTint;
    varying float vEnergy;
    void main() {
      vec4 p = instanceMatrix * vec4(position,1.);
      mat3 m = mat3(instanceMatrix);
      vec3 scaleSquared = vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]));
      vNormal = normalize(mat3(modelMatrix) * m * (normal / max(scaleSquared,vec3(.00001))));
      vWorld = (modelMatrix * p).xyz;
      vLocal = position;
      vTint = instanceColor;
      vEnergy = aEnergy;
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
    }`,
  fragmentShader: `
    uniform float uTime;
    uniform float uStyle;
    varying vec3 vLocal;
    varying vec3 vNormal;
    varying vec3 vWorld;
    varying vec3 vTint;
    varying float vEnergy;
    void main() {
      vec3 n = normalize(vNormal);
      vec3 view = normalize(cameraPosition-vWorld);
      vec3 key = normalize(vec3(-.6,.95,.6));
      vec3 rimLight = normalize(vec3(.8,.45,-1.));
      float fresnel = pow(1.-clamp(dot(n,view),0.,1.),2.7);
      float diffuse = .2+.8*max(dot(n,key),0.);
      float spec = pow(max(dot(n,normalize(key+view)),0.),36.);
      float rim = pow(max(dot(n,normalize(rimLight+view)),0.),17.);
      float x = abs(vLocal.x)*2.;
      float stripe = exp(-pow((vLocal.x+.19)*12.,2.));
      float inner = exp(-pow(vLocal.x*4.5,2.));
      float endcap = smoothstep(.40,.50,abs(vLocal.z));
      float flow = .74+.26*sin(vWorld.z*1.6+vWorld.x*2.7-uTime*1.9);
      float intensity = .56+.8*vEnergy;
      // Cool crystal, gold alloy, opal, and pearl have different optical responses.
      float gold = 1.-step(.4,abs(uStyle-1.));
      float opal = 1.-step(.4,abs(uStyle-2.));
      float pearl = step(2.6,uStyle);
      vec3 tint = mix(vTint,vec3(.54,.77,1.),opal*.16*(.5+.5*sin(vWorld.z*.7)));
      vec3 body = tint*(.17+.47*diffuse+.30*inner*flow+.21*pearl);
      body += tint*(fresnel*.9+endcap*.48+stripe*.24);
      body += mix(vec3(.86,.91,1.),tint,gold*.57)*(spec*1.3+rim*.55+fresnel*.18);
      body += tint*pow(x,8.)*.10;
      body *= intensity;
      float far = smoothstep(-55.,-27.,vWorld.z);
      gl_FragColor = vec4(body*far,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

export const TrailShader = {
  uniforms: {uTime:{value:0}},
  vertexShader:INSTANCE_VERTEX,
  fragmentShader:`
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vTint;
    varying float vZ;
    void main(){
      float f=1.-vUv.y;
      float wave=sin(vUv.y*8.-uTime*1.9)*.08*vUv.y;
      float spine=exp(-pow((vUv.x-.5-wave)*10.,2.));
      float aura=exp(-pow((vUv.x-.5)*3.3,2.));
      float fade=pow(f,1.9)*smoothstep(0.,.065,vUv.y);
      float thread=(.72+.28*sin(vUv.y*16.-uTime*2.));
      float alpha=(spine*.68+aura*.15)*fade*thread*smoothstep(-56.,-24.,vZ);
      gl_FragColor=vec4(vTint*(.85+1.25*spine),alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

export const RippleShader = {
  uniforms:{},
  vertexShader:INSTANCE_VERTEX,
  fragmentShader:`
    varying vec2 vUv;
    varying vec3 vTint;
    void main(){
      float r=length((vUv-.5)*2.);
      float ring=exp(-pow((r-.62)*21.,2.))*.65;
      float outer=exp(-pow((r-.84)*31.,2.))*.22;
      float core=exp(-r*r*22.)*.73;
      float a=(ring+outer+core)*(1.-smoothstep(.85,1.,r));
      gl_FragColor=vec4(vTint*(.8+1.8*core),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

export const ParticleShader = {
  uniforms:{uPixelRatio:{value:1},uHeight:{value:720}},
  vertexShader:`
    attribute vec3 aTint;
    attribute float aSize;
    attribute float aLife;
    uniform float uPixelRatio;
    uniform float uHeight;
    varying vec3 vTint;
    varying float vLife;
    void main(){
      vTint=aTint; vLife=aLife;
      vec4 mv=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(aSize*uHeight/max(1.,-mv.z),1.,20.0*uPixelRatio);
    }`,
  fragmentShader:`
    varying vec3 vTint;
    varying float vLife;
    void main(){
      float r=length(gl_PointCoord-.5)*2.;
      float core=exp(-r*r*14.);
      float halo=exp(-r*r*4.);
      float a=(core*.95+halo*.22)*vLife*(1.-smoothstep(.6,1.,r));
      gl_FragColor=vec4(vTint*(.7+core*2.7),a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

export const AtmosphereShader = {
  uniforms:{uTint:{value:null},uBackground:{value:null},uTime:{value:0},uPulse:{value:0},uStyle:{value:0}},
  vertexShader:`
    varying vec3 vDirection;
    void main(){vDirection=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    uniform vec3 uTint,uBackground;
    uniform float uTime,uPulse,uStyle;
    varying vec3 vDirection;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
    }
    float fbm(vec2 p){
      float a=.5,s=0.; for(int i=0;i<4;i++){s+=a*noise(p);p=mat2(1.6,-1.2,1.2,1.6)*p;a*=.5;}return s;
    }
    void main(){
      vec3 dir=normalize(vDirection);
      vec2 p=vec2(atan(dir.x,-dir.z)*.75,asin(dir.y)*.65);
      float veil=fbm(vec2(p.x*7.,p.y*5.)+vec2(uTime*.024,-uTime*.012));
      float horizon=exp(-pow((p.y+.03)*7.5,2.));
      float beam1=exp(-pow((p.x+.21+p.y*.33)*7.,2.));
      float beam2=exp(-pow((p.x-.27-p.y*.27)*11.,2.));
      float halo=exp(-dot(p*vec2(1.35,1.),p*vec2(1.35,1.))*5.);
      vec3 color=uBackground*.75;
      color+=uTint*(halo*.020+horizon*veil*.09+(beam1+beam2)*veil*.095)*smoothstep(-.02,.16,dir.y);
      color+=uTint*uPulse*horizon*.055*smoothstep(-.02,.16,dir.y);
      color*=1.-.52*smoothstep(.35,.76,length(p));
      gl_FragColor=vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

export const FloorShader = {
  uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null},uTint:{value:null},uPulse:{value:0},uTime:{value:0}},
  vertexShader:`
    uniform mat4 textureMatrix;
    varying vec4 vReflection;
    varying vec3 vWorld;
    varying vec2 vUv;
    void main(){
      vReflection=textureMatrix*vec4(position,1.);
      vWorld=(modelMatrix*vec4(position,1.)).xyz;
      vUv=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
  fragmentShader:`
    uniform vec3 color,uTint;
    uniform sampler2D tDiffuse;
    uniform float uPulse,uTime;
    varying vec4 vReflection;
    varying vec3 vWorld;
    varying vec2 vUv;
    void main(){
      vec2 uv=vReflection.xy/vReflection.w;
      float spread=.0037;
      vec3 ref=texture2D(tDiffuse,uv).rgb*.44;
      ref+=texture2D(tDiffuse,uv+vec2(spread,0.)).rgb*.14;
      ref+=texture2D(tDiffuse,uv-vec2(spread,0.)).rgb*.14;
      ref+=texture2D(tDiffuse,uv+vec2(0.,spread*1.4)).rgb*.14;
      ref+=texture2D(tDiffuse,uv-vec2(0.,spread*1.4)).rgb*.14;
      float fresnel=pow(1.-abs(normalize(cameraPosition-vWorld).y),2.);
      float edges=smoothstep(0.,.11,vUv.x)*smoothstep(0.,.11,1.-vUv.x);
      float fade=edges*smoothstep(-64.,-30.,vWorld.z);
      float strike=exp(-pow((vWorld.z-5.)*.9,2.));
      float flow = sin(vWorld.z*.12+uTime*.13)+.6*sin(vWorld.z*.35-uTime*.08);
      float side = abs(vWorld.x) - (10.5 + flow*2.7);
      float ribbons = exp(-side*side*.084) * (.36+.64*pow(.5+.5*sin(vWorld.z*.14+vWorld.x*.33),2.));
      float softHaze = exp(-pow((vWorld.z+23.)*.031,2.)) * (.5+.5*sin(vWorld.z*.14+vWorld.x*.09));
      vec3 base=color*(.70+.14*fresnel)+uTint*(strike*(.018+.035*uPulse)+ribbons*.038+softHaze*.016);
      base=mix(color*.75,base,smoothstep(-125.,-55.,vWorld.z));
      vec3 reflection=ref*(.17+.23*fresnel)*fade;
      gl_FragColor=vec4(base+reflection,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};

export const FinishShader = {
  uniforms:{tDiffuse:{value:null},uGrain:{value:.03},uTime:{value:0}},
  vertexShader:`
    varying vec2 vUv;
    void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    uniform sampler2D tDiffuse;
    uniform float uGrain,uTime;
    varying vec2 vUv;
    void main(){
      vec4 c=texture2D(tDiffuse,vUv);
      float v=length((vUv-.5)*vec2(1.,.72));
      float vignette=1.-.27*smoothstep(.20,.64,v);
      float grain=fract(sin(dot(gl_FragCoord.xy+floor(uTime*24.),vec2(12.9898,78.233)))*43758.5453)-.5;
      c.rgb=max(vec3(0.),c.rgb*vignette+grain*uGrain*.26);
      gl_FragColor=c;
    }`
};

// A soft, bounded glow pass instead of the large unbounded mipmap bloom.
// It keeps small bright high-register notes from turning into blown-out squares.
export const GlowShader={
  uniforms:{tDiffuse:{value:null},uPixel:{value:null},uGlow:{value:1.4}},
  vertexShader:`
    varying vec2 vUv;
    void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    uniform sampler2D tDiffuse;
    uniform vec2 uPixel;
    uniform float uGlow;
    varying vec2 vUv;
    vec3 bright(vec2 offset){
      vec3 c=texture2D(tDiffuse,vUv+offset*uPixel).rgb;
      return clamp(c-vec3(.69),0.,1.4);
    }
    void main(){
      vec4 c=texture2D(tDiffuse,vUv);
      vec3 glow=(bright(vec2(3.,0.))+bright(vec2(-3.,0.))+bright(vec2(0.,3.))+bright(vec2(0.,-3.)))*.09;
      glow+=(bright(vec2(6.,6.))+bright(vec2(-6.,6.))+bright(vec2(6.,-6.))+bright(vec2(-6.,-6.)))*.053;
      glow+=(bright(vec2(12.,0.))+bright(vec2(-12.,0.))+bright(vec2(0.,12.))+bright(vec2(0.,-12.)))*.025;
      gl_FragColor=vec4(c.rgb+glow*uGlow*.50,c.a);
    }`
};

// A vertical, tapering fan of curved luminous filaments, generated at the
// physical strike position. It is not a second note or part of note duration.
export const PlumeShader={
  uniforms:{uTime:{value:0}},
  vertexShader:INSTANCE_VERTEX,
  fragmentShader:`
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vTint;
    void main(){
      float y=vUv.y;
      float x=(vUv.x-.5)*2.;
      float phase=uTime*2.7;
      float a=sin(y*7.+phase)*.24*y;
      float b=sin(y*10.+phase+2.)*.47*y;
      float c=sin(y*8.-phase+4.)*.36*y;
      float filaments=exp(-pow((x-a)*20.,2.))*.56+exp(-pow((x-b)*27.,2.))*.38+exp(-pow((x-c)*25.,2.))*.31;
      float aura=exp(-pow(x*3.1,2.))*.15;
      float fade=pow(1.-y,1.1)*smoothstep(0.,.04,y)*(1.-smoothstep(.68,1.,abs(x)));
      gl_FragColor=vec4(vTint*(.85+filaments*1.1),(filaments+aura)*fade);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
};
