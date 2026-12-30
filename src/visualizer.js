import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { lowerBound, clamp } from './utils.js';
import { keyboardLayout, isBlackKey, noteSpan, random01 } from './visual-layout.js';
import { CrystalShader, TrailShader, RippleShader, ParticleShader, AtmosphereShader, FloorShader, FinishShader, GlowShader, PlumeShader } from './cinematic-shaders.js';

const THEMES = {
  aurora: { background:'#090f20', accent:'#8f9eff', colors:['#a6b8ff','#56d9e3','#e5b7ff','#f4e1b4','#7b8bf5'], style:0, trail:1.55, air:1.15 },
  ember:  { background:'#100c09', accent:'#be8750', colors:['#eb9b43','#ffdb98','#d37b43','#f2bf88','#ffe5bb'], style:1, trail:1.05, air:.88 },
  ocean:  { background:'#04141c', accent:'#43a9bb', colors:['#5cc3eb','#7de6c8','#8c9fea','#40bdd8','#c0ebff'], style:2, trail:2.1, air:1.55 },
  mono:   { background:'#0c0d12', accent:'#9a9daf', colors:['#f2eee3','#c1ccdf','#b9b4c3','#e6ded1','#8f9caa'], style:3, trail:.84, air:.7 },
};
const STRIKE = 5;
const VISIBLE_DISTANCE = 57;
const NOTE_CAP = 1400;
const PARTICLE_CAP = 6000;
const PULSE_CAP = 160;
const IMPACT_LIFE = 1.65;
const RANGE = {min:36,max:96};

function shader(definition, options={}) {
  return new THREE.ShaderMaterial({
    uniforms:THREE.UniformsUtils.clone(definition.uniforms),
    vertexShader:definition.vertexShader,fragmentShader:definition.fragmentShader,
    ...options,
  });
}
function additive(definition) {
  return shader(definition,{transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
}
function batch(geometry,material,count) {
  const mesh=new THREE.InstancedMesh(geometry,material,count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0,new THREE.Color(1,1,1));
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.count=0;
  mesh.frustumCulled=false;
  return mesh;
}
function finishBatch(mesh,count) {
  mesh.count=count;
  mesh.instanceMatrix.needsUpdate=true;
  mesh.instanceColor.needsUpdate=true;
}
function body(w,h,d,material,r=.05) {
  return new THREE.Mesh(new RoundedBoxGeometry(w,h,d,3,Math.min(w/2,h/2,d/2,r)),material);
}

export class MidiVisualizer {
  constructor(element) {
    this.host=element;
    this.speed=3.6;
    this.glow=1.4;
    this.grain=.03;
    this.particlesEnabled=true;
    this.motionEnabled=true;
    this.themeName='ember';
    this.theme=THEMES.ember;
    this.palette=this.theme.colors.map(c=>new THREE.Color(c));
    this.ratio='16:9';
    this.song=null;
    this.maxDuration=4;
    this.aspect=16/9;
    this.exportSize=null;
    this.dirty=true;
    this.lastTime=NaN;
    this.matrix=new THREE.Matrix4();
    this.tempColor=new THREE.Color();
    this.active=new Map();
    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color(this.theme.background);
    this.camera=new THREE.PerspectiveCamera(42,16/9,.1,220);
    this.renderer=new THREE.WebGLRenderer({alpha:false,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.0;
    this.renderer.domElement.setAttribute('aria-label','Cinematic three-dimensional MIDI piano roll');
    this.host.appendChild(this.renderer.domElement);

    const target=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:Math.min(4,this.renderer.capabilities.maxSamples||0),depthBuffer:true});
    this.composer=new EffectComposer(this.renderer,target);
    this.composer.addPass(new RenderPass(this.scene,this.camera));
    this.bloomPass=new ShaderPass(GlowShader);
    this.bloomPass.uniforms.uPixel.value=new THREE.Vector2(1,1);
    this.composer.addPass(this.bloomPass);
    this.fxaaPass=new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaaPass);
    this.finishPass=new ShaderPass(FinishShader);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.finishPass);

    const room=new RoomEnvironment();
    const pmrem=new THREE.PMREMGenerator(this.renderer);
    this.environment=pmrem.fromScene(room,.05);
    this.scene.environment=this.environment.texture;
    this.scene.environmentIntensity=.42;
    room.dispose(); pmrem.dispose();
    this.scene.add(new THREE.HemisphereLight(0xfff0de,0x151b29,.63));
    this.keyLight=new THREE.DirectionalLight(0xffe6c6,.85);
    this.keyLight.position.set(-7,12,10);
    this.scene.add(this.keyLight);
    this.rimLight=new THREE.DirectionalLight(this.theme.accent,1.05);
    this.rimLight.position.set(6,5,-12);
    this.scene.add(this.rimLight);

    this.world=new THREE.Group();
    this.scene.add(this.world);
    this.createAtmosphere();
    this.createFloor();
    this.createNotes();
    this.createImpacts();
    this.keys=[];
    this.constructWorld();
    this.observe=new ResizeObserver(()=>this.resize());
    this.observe.observe(element);
    this.resize();
  }

  createAtmosphere() {
    this.atmosphere=new THREE.Mesh(new THREE.SphereGeometry(160,28,16),shader(AtmosphereShader,{depthWrite:false,side:THREE.BackSide}));
    this.atmosphere.position.set(0,0,0);
    this.atmosphere.material.uniforms.uTint.value=new THREE.Color(this.theme.accent);
    this.atmosphere.material.uniforms.uBackground.value=new THREE.Color(this.theme.background);
    this.atmosphere.renderOrder=-5;
    this.scene.add(this.atmosphere);
  }

  createFloor() {
    this.floor=new Reflector(new THREE.PlaneGeometry(240,220),{
      textureWidth:768,textureHeight:432, multisample:0, clipBias:.003,
      color:this.theme.background, shader:FloorShader,
    });
    this.floor.material.uniforms.uTint.value=new THREE.Color(this.theme.accent);
    this.floor.rotation.x=-Math.PI/2;
    this.floor.position.set(0,-.55,-50);
    this.scene.add(this.floor);
  }

  createNotes() {
    const geometry=new RoundedBoxGeometry(1,1,1,3,.14);
    geometry.setAttribute('aEnergy',new THREE.InstancedBufferAttribute(new Float32Array(NOTE_CAP),1).setUsage(THREE.DynamicDrawUsage));
    this.notes=batch(geometry,shader(CrystalShader),NOTE_CAP);
    this.notes.material.uniforms.uStyle.value=this.theme.style;
    this.scene.add(this.notes);
    const trail=new THREE.PlaneGeometry(1,1);
    trail.rotateX(-Math.PI/2);
    this.trails=batch(trail,additive(TrailShader),NOTE_CAP);
    this.trails.renderOrder=2;
    this.scene.add(this.trails);
  }

  createImpacts() {
    const geometry=new THREE.PlaneGeometry(1,1);
    geometry.rotateX(-Math.PI/2);
    this.ripples=batch(geometry,additive(RippleShader),PULSE_CAP);
    this.ripples.renderOrder=3;
    this.scene.add(this.ripples);
    this.plumes=batch(new THREE.PlaneGeometry(1,1),additive(PlumeShader),PULSE_CAP);
    this.plumes.renderOrder=3;
    this.scene.add(this.plumes);

    const pg=new THREE.BufferGeometry();
    for(const [name,size] of [['position',3],['aTint',3],['aSize',1],['aLife',1]]) {
      pg.setAttribute(name,new THREE.BufferAttribute(new Float32Array(PARTICLE_CAP*size),size).setUsage(THREE.DynamicDrawUsage));
    }
    pg.setDrawRange(0,0);
    this.particles=new THREE.Points(pg,additive(ParticleShader));
    this.particles.renderOrder=4;
    this.particles.frustumCulled=false;
    this.scene.add(this.particles);
  }

  constructWorld() {
    this.dirty=true;
    while(this.world.children.length) {
      const o=this.world.children[0];
      this.world.remove(o);
      o.geometry?.dispose(); o.material?.dispose();
    }
    this.keys=[];
    // Keep an authentic 7-white / 5-black octave. Framing is responsive rather
    // than squeezing the pitch spacing by aspect ratio.
    const range=this.song?.range??RANGE;
    const natural=keyboardLayout(range,.58);
    const framing=this.ratio==='9:16'?.63:this.ratio==='1:1'?.83:1;
    this.layout=keyboardLayout(range,.58*Math.min(1,23/natural.width)*framing);
    const {min,max,width,whiteSpacing}=this.layout;

    const caseMat=()=>new THREE.MeshPhysicalMaterial({
      color:0x101014,metalness:.65,roughness:.22,clearcoat:1,clearcoatRoughness:.18,
    });
    const deck=body(width+.76,.43,3.55,caseMat(),.10);
    deck.position.set(0,-.31,STRIKE+1.54);
    this.world.add(deck);
    const brass=new THREE.MeshStandardMaterial({color:this.theme.accent,metalness:.82,roughness:.31,emissive:this.theme.accent,emissiveIntensity:.13});
    const trim=body(width+.50,.055,.095,brass,.018);
    trim.position.set(0,-.072,STRIKE+3.31);
    this.world.add(trim);

    // Refined ivory and polished ebony. The black keys overlap adjacent white
    // keys as on a physical grand piano, while note lanes remain pitch-exact.
    for(let pitch=min;pitch<=max;pitch++){
      const black=isBlackKey(pitch);
      const mat=new THREE.MeshPhysicalMaterial({
        color:black?0x14151a:0xf5eddf,
        metalness:black?.22:.02,roughness:black?.25:.27,clearcoat:black?1:.52,
        clearcoatRoughness:.18,emissive:0x000000,emissiveIntensity:0,
      });
      const key=body(whiteSpacing*(black?.57:.94),black?.34:.24,black?1.77:2.97,mat,.045);
      const y=black?.15:-.055;
      key.position.set(this.layout.x(pitch),y,STRIKE+(black?.91:1.52));
      this.world.add(key);
      this.keys.push({pitch,key,y,black});
    }

    // One thin inlaid strike line replaces the old graph-paper grid.
    const railMat=new THREE.MeshBasicMaterial({color:new THREE.Color(this.theme.accent).multiplyScalar(.90)});
    const strike=body(width+.12,.035,.075,railMat,.014);
    strike.position.set(0,.09,STRIKE-.035);
    this.world.add(strike);
  }

  setSong(song) {
    this.song=song;
    this.maxDuration=song?.notes.reduce((m,n)=>Math.max(m,n.duration),4)??4;
    this.constructWorld();
  }
  setTheme(name) {
    if(!THEMES[name])return;
    this.themeName=name; this.theme=THEMES[name];
    this.palette=this.theme.colors.map(c=>new THREE.Color(c));
    this.scene.background.set(this.theme.background);
    this.rimLight.color.set(this.theme.accent);
    this.keyLight.color.set(name==='ember'?0xffe6c6:0xe9f0ff);
    this.atmosphere.material.uniforms.uTint.value.set(this.theme.accent);
    this.atmosphere.material.uniforms.uBackground.value.set(this.theme.background);
    this.atmosphere.material.uniforms.uStyle.value=this.theme.style;
    this.floor.material.uniforms.color.value.set(this.theme.background);
    this.floor.material.uniforms.uTint.value.set(this.theme.accent);
    this.notes.material.uniforms.uStyle.value=this.theme.style;
    this.constructWorld();
  }
  trackColors(){return this.theme.colors;}
  setSpeed(speed){this.speed=speed;this.dirty=true;}
  setGlow(value){this.glow=value;this.bloomPass.uniforms.uGlow.value=value;this.dirty=true;}
  setGrain(value){this.grain=clamp(value,0,.12);this.finishPass.uniforms.uGrain.value=this.grain;this.dirty=true;}
  setParticles(value){this.particlesEnabled=Boolean(value);this.particles.visible=this.particlesEnabled;this.dirty=true;}
  setMotion(value){this.motionEnabled=Boolean(value);this.dirty=true;}
  setRatio(ratio){this.ratio=ratio;this.constructWorld();this.resize();}
  setExportSize(size){this.exportSize=size;this.resize();}

  resize() {
    this.dirty=true;
    const w=this.exportSize?.width||Math.max(1,this.host.clientWidth);
    const h=this.exportSize?.height||Math.max(1,this.host.clientHeight);
    const ratio=this.exportSize?1:Math.min(window.devicePixelRatio||1,2);
    this.aspect=w/h;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w,h,false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w,h);
    this.fxaaPass.material.uniforms.resolution.value.set(1/(w*ratio),1/(h*ratio));
    this.bloomPass.uniforms.uPixel.value.set(1/(w*ratio),1/(h*ratio));
    const rw=Math.max(360,Math.min(960,Math.round(w*ratio*.62)));
    this.floor.getRenderTarget().setSize(rw,Math.min(960,Math.max(240,Math.round(rw/this.aspect))));
    this.particles.material.uniforms.uPixelRatio.value=ratio;
    this.particles.material.uniforms.uHeight.value=h*ratio;
    this.renderer.domElement.style.width='100%';
    this.renderer.domElement.style.height='100%';
    this.camera.aspect=this.aspect;
    this.camera.updateProjectionMatrix();
  }

  setInstance(mesh,index,x,y,z,sx,sy,sz,tint) {
    this.matrix.makeScale(sx,sy,sz);
    this.matrix.setPosition(x,y,z);
    mesh.setMatrixAt(index,this.matrix);
    mesh.setColorAt(index,tint);
  }

  render(time=0) {
    if(!this.dirty && this.lastTime===time)return;
    this.lastTime=time;this.dirty=false;
    const song=this.song, speed=this.speed;
    const energy=this.notes.geometry.attributes.aEnergy;
    const pg=this.particles.geometry;
    const pos=pg.attributes.position.array,tint=pg.attributes.aTint.array;
    const size=pg.attributes.aSize.array,life=pg.attributes.aLife.array;
    const spacing=this.layout.whiteSpacing;
    let shown=0, trails=0, rings=0, plumes=0, particles=0, pulse=0;
    this.active.clear();
    if(song){
      const first=lowerBound(song.notes,Math.max(0,time-Math.max(this.maxDuration,IMPACT_LIFE)-.17));
      const end=time+VISIBLE_DISTANCE/speed;
      for(let i=first;i<song.notes.length&&song.notes[i].time<=end;i++){
        const note=song.notes[i], age=time-note.time, velocity=note.velocity;
        if(note.midi<this.layout.min||note.midi>this.layout.max)continue;
        const x=this.layout.x(note.midi);
        const color=this.palette[note.track%this.palette.length];
        const span=noteSpan(note,time,speed,STRIKE);
        if(span && span.head>STRIKE-VISIBLE_DISTANCE && shown<NOTE_CAP){
          const width=spacing*(isBlackKey(note.midi)?.49:.54);
          const height=.34+velocity*.19;
          this.setInstance(this.notes,shown,x,.27+height*.5,span.center,width,height,span.length,color);
          energy.array[shown++]=velocity;
          // An independent low-opacity trail is intentionally subordinate to
          // the solid crystal; its length is not mistaken for note duration.
          const tail=Math.min(5.5,(1.4+velocity*2.35)*this.theme.trail);
          this.setInstance(this.trails,trails++,x,-.045,span.head-span.length-tail/2,width*1.6,1,tail,color);
        }
        if(age>=0 && age<note.duration+.16){
          const strength=velocity*(age<note.duration?1:1-(age-note.duration)/.16);
          if((this.active.get(note.midi)?.strength??0)<strength)this.active.set(note.midi,{strength,color,pressed:age<note.duration,note});
        }
        if(age<0||age>IMPACT_LIFE)continue;
        const envelope=Math.exp(-age*5)*velocity;
        pulse+=envelope;
        if(age<.75 && rings<PULSE_CAP){
          const a=age/.75, r=spacing*(1.6+a*5.9);
          this.tempColor.copy(color).multiplyScalar((1-a)**2*(.33+velocity*.90));
          this.setInstance(this.ripples,rings++,x,-.025,STRIKE-.12,r,1,r,this.tempColor);
        }
        if(!this.particlesEnabled)continue;
        if(age<1.10&&plumes<PULSE_CAP){
          const a=age/1.10, h=(.65+velocity*1.8)*Math.min(1,.17+age*2.7)*this.theme.air;
          this.tempColor.copy(color).multiplyScalar((1-a)**1.55*(.30+velocity*.65));
          this.setInstance(this.plumes,plumes++,x,.06+h*.5,STRIKE-.17,spacing*(1.15+a*1.15),h,1,this.tempColor);
        }
        const count=Math.floor(28+velocity*64);
        const seed=i*17.73+note.midi*.39;
        for(let j=0;j<count&&particles<PARTICLE_CAP;j++){
          const a=random01(seed+j*5.61), b=random01(seed+j*11.49+7), c=random01(seed+j*9.17+2);
          const lifespan=(.55+b*1.1)*this.theme.air;
          const dt=age-c*.13;
          if(dt<0||dt>lifespan)continue;
          const progress=dt/lifespan,theta=a*Math.PI*2;
          const spread=(.5+b*1.35)*(1+velocity)*dt;
          const drag=Math.exp(-dt*.5);
          const idx=particles*3;
          pos[idx]=x+Math.cos(theta)*spread*drag+Math.sin(dt*4+c*6)*dt*.12;
          pos[idx+1]=.15+(1.15+b*3.1)*( .6+velocity)*dt-1.6*dt*dt;
          pos[idx+2]=STRIKE-.16+Math.sin(theta)*spread*drag-dt*(.9+a*1.6);
          if(pos[idx+1]<-.23)continue;
          tint[idx]=color.r;tint[idx+1]=color.g;tint[idx+2]=color.b;
          size[particles]=.044+c*.185;
          life[particles]=(1-progress)**1.8*(.42+.58*velocity);
          particles++;
        }
      }
    }
    finishBatch(this.notes,shown);energy.needsUpdate=true;
    finishBatch(this.trails,trails);
    finishBatch(this.ripples,rings);
    finishBatch(this.plumes,plumes);
    this.plumes.visible=this.particlesEnabled;
    this.plumes.material.uniforms.uTime.value=time;
    pg.setDrawRange(0,particles);
    for(const attr of Object.values(pg.attributes))attr.needsUpdate=true;
    this.particles.visible=this.particlesEnabled;
    for(const {pitch,key,y} of this.keys){
      const active=this.active.get(pitch);
      if(active){
        key.material.emissive.copy(active.color);
        key.material.emissiveIntensity=.20+active.strength*1.15;
        key.position.y=y-(active.pressed?.045:0);
      }else{
        key.material.emissiveIntensity=0;
        key.position.y=y;
      }
    }
    pulse=Math.min(1.3,pulse*.20);
    const drift=this.motionEnabled?Math.sin(time*.15)*1.65:0;
    const cameraScale=Math.max(1,this.layout.width/21);
    const portrait=this.aspect<.86;
    const narrow=this.aspect<1.3;
    const distance=portrait?23:narrow?20:19.2;
    // Keep each physical key and the strike line in the frame, even in 9:16.
    const horizontalFit=(this.layout.width+1.7)/(2*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))*Math.max(.4,this.aspect)*.88);
    const z=Math.max(distance*cameraScale,STRIKE+horizontalFit*.92);
    this.camera.position.set(drift,portrait?z*.72:z*.61,z);
    this.camera.lookAt(0,.12,portrait?-14:narrow?-9:-6.6);
    this.notes.material.uniforms.uTime.value=time;
    this.trails.material.uniforms.uTime.value=time;
    this.atmosphere.material.uniforms.uTime.value=time;
    this.atmosphere.material.uniforms.uPulse.value=pulse;
    this.floor.material.uniforms.uPulse.value=pulse;
    this.floor.material.uniforms.uTime.value=time;
    this.finishPass.uniforms.uTime.value=time;
    this.composer.render();
  }

  canvas(){return this.renderer.domElement;}
  dispose(){
    this.observe.disconnect();
    this.floor.dispose();
    this.environment.dispose();
    this.scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});
    this.notes.dispose();this.trails.dispose();this.ripples.dispose();this.plumes.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
