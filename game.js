import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.161.0/build/three.module.js';
import {GLTFLoader} from 'https://cdn.jsdelivr.net/npm/three@0.161.0/examples/jsm/loaders/GLTFLoader.js';

const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let cameraSensitivity=1, selectedQuality='medium';
const canvas=$('#game'), renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.65)); renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap; renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.05;
const scene=new THREE.Scene(); scene.background=new THREE.Color(0x111515); scene.fog=new THREE.FogExp2(0x111515,.025);
const camera=new THREE.PerspectiveCamera(74,innerWidth/innerHeight,.08,75); camera.rotation.order='YXZ';camera.position.set(0,1.65,9.5);
const clock=new THREE.Clock();
const settings={practice:{lives:Infinity,speed:0,vision:0,hearing:0,light:true},easy:{lives:10,speed:1.25,vision:7,hearing:5,light:true},normal:{lives:7,speed:2,vision:13,hearing:10,light:true},hard:{lives:5,speed:2.55,vision:19,hearing:15,light:true},extreme:{lives:1,speed:3.25,vision:30,hearing:24,light:false}};
let difficulty='practice', mode='menu', lives=Infinity, keysFound=0, locksOpened=0, elapsed=0, enemyAlert=0, caughtCount=0, lastNoise=0, lastSeen=null, enemyPath=[], pathTimer=0, promptTarget=null, toastTimer=0, yaw=0,pitch=0, bob=0, stamina=100, lastStep=0, finalTime=0;
const solids=new Set(), wallMeshes=[], raycaster=new THREE.Raycaster(), keys=[], tools=[], exitLocks=[], decorations=[], lamps=[];
const player={x:0,z:8.8,vx:0,vz:0,crouch:false,sprint:false};
const enemy={x:-10,z:-8,group:null,active:false,angle:0,search:0};
let audioCtx=null, masterGain=null, heartbeatOsc=null, musicGain=null, musicTimer=null, musicStep=0;
const mat=(color,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const M={wall:mat(0x625a4b),darkWall:mat(0x3d403a),trim:mat(0x272a27),floor:mat(0xb7a686),tileA:mat(0x8d8778),tileB:mat(0x393c38),wood:mat(0x684c35),woodLight:mat(0x9a734c),metal:mat(0x454947,.4,.6),steel:mat(0x899087,.3,.65),red:mat(0x963d35),cream:mat(0xd6c9ae),booth:mat(0x623a33),black:mat(0x161918),glass:new THREE.MeshStandardMaterial({color:0x6c7770,roughness:.17,metalness:.3,transparent:true,opacity:.55}),gold:mat(0xc89a54,.35,.5),key:mat(0xe6bd71,.22,.45),skin:mat(0xbda18a),dress:mat(0x241c24),hair:mat(0x171416),eye:new THREE.MeshBasicMaterial({color:0xff3e34}),lamp:new THREE.MeshBasicMaterial({color:0xffd79c})};
const boxGeo=new THREE.BoxGeometry(1,1,1), sphereGeo=new THREE.SphereGeometry(1,12,10), cylGeo=new THREE.CylinderGeometry(1,1,1,12);
const lockData=[
  {name:'CHAIN',item:'CHAIN CUTTER',hint:'Needs chain cutter'},
  {name:'PLANKS',item:'HAMMER',hint:'Needs hammer'},
  {name:'PADLOCK',item:'PADLOCK KEY',hint:'Needs a padlock key'},
  {name:'MASTER LOCK',item:'MASTER KEY',hint:'Needs master key'},
  {name:'DOOR',item:'CROWBAR',hint:'Needs crowbar'}
];
const toolTypes=lockData.map(lock=>lock.item);
function mesh(geo,material,x,y,z,sx=1,sy=1,sz=1,group=scene){const o=new THREE.Mesh(geo,material);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;o.receiveShadow=true;group.add(o);return o}
function block(x,y,z,sx,sy,sz,material,solid=true){const o=mesh(boxGeo,material,x,y,z,sx,sy,sz);if(solid){solids.add(`${Math.round(x)},${Math.round(z)}`)}return o}
function buildExitLocks(){const colors=[0x8a3028,0x927243,0x87908a,0xb58a46,0x5c6461];lockData.forEach((data,index)=>{const g=new THREE.Group();g.position.set(-1.04+index*.52,1.42,15.28);scene.add(g);const color=mat(colors[index],.45,.42);mesh(boxGeo,M.trim,0,0,0,.42,.48,.12,g);mesh(boxGeo,color,0,-.045,.085,.25,.27,.08,g);mesh(new THREE.TorusGeometry(.105,.025,6,12),M.steel,0,.13,.09,.78,.9,.45,g);if(index===0){for(let j=0;j<3;j++)mesh(new THREE.TorusGeometry(.07,.018,5,10),M.gold,-.12+j*.12,-.27,.1,.7,.9,.4,g)}if(index===1){mesh(boxGeo,M.woodLight,0,-.27,.11,.32,.045,.04,g);mesh(boxGeo,M.woodLight,0,-.33,.11,.32,.045,.04,g)}exitLocks.push({group:g,index,data,opened:false})})}
function addFloorTexture(){const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d');ctx.fillStyle='#827a68';ctx.fillRect(0,0,256,256);for(let y=0;y<256;y+=32)for(let x=0;x<256;x+=32){ctx.fillStyle=((x+y)/32)%2?'#8e8878':'#716d61';ctx.fillRect(x+1,y+1,30,30);ctx.strokeStyle='rgba(30,28,23,.28)';ctx.strokeRect(x+1,y+1,30,30)}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(7,6);t.colorSpace=THREE.SRGBColorSpace;M.floor.map=t;M.floor.needsUpdate=true}
function makeWorld(){addFloorTexture();
  mesh(boxGeo,M.floor,0,-.16,0,36,.3,32);
  // Expanded perimeter with a broken front entrance for the final escape.
  for(let x=-17;x<=16;x++){if(Math.abs(x)>1)block(x,1.55,-15.5,1,3.1,.55,M.wall,false);if(Math.abs(x)>1)block(x,1.55,15.5,1,3.1,.55,M.wall,false)}
  for(let z=-15;z<=15;z++){block(-17.5,1.55,z,.55,3.1,1,M.wall,false);block(17.5,1.55,z,.55,3.1,1,M.wall,false)}
  // Ceiling and architectural trim.
  mesh(boxGeo,M.black,0,3.25,0,35.2,.12,31.2);
  for(let x=-12;x<=12;x+=4){block(x,3.04,0,.12,.22,22.8,M.trim,false)}
  for(let z=-10;z<=10;z+=4){block(0,3.04,z,26.8,.22,.12,M.trim,false)}
  // Kitchen partition, interrupted by a swinging doorway.
  for(let x=-12;x<=12;x++){if(Math.abs(x)>1)block(x,1.45,-4.5,1,2.9,.4,M.darkWall,true)}
  // A service counter and pass-through divide the back kitchen.
  block(-5,1,-8,8,2,1.1,M.wood,false);block(4,1,-8,9,2,1.1,M.wood,false);
  block(-5,2.05,-8,.08,.12,1.16,M.gold,false);block(4,2.05,-8,.08,.12,1.16,M.gold,false);
  // Exit door panels / glowing exit sign.
  block(-1.25,1.45,15.42,.5,2.9,.18,M.wood,false);block(1.25,1.45,15.42,.5,2.9,.18,M.wood,false);
  block(0,2.86,15.42,2.8,.18,.22,M.trim,false);block(0,2.48,15.18,.85,.28,.06,M.red,false);
  const ex=mesh(boxGeo,new THREE.MeshBasicMaterial({color:0xff5e42}),0,2.49,15.135,.68,.12,.02);ex.userData.exitSign=true;
  buildExitLocks();
  // Imported bloodied dining tables plus matching-material round variants.
  const tablePlacements=[[-9,1,false],[-5,1,true],[5,1,true],[9,1,false],[-9,-2,true],[9,-2,true],[-8,5,false],[8,5,false]];
  tablePlacements.forEach(([x,z])=>solids.add(`${Math.round(x)},${Math.round(z)}`));
  const addTableFallback=(x,z)=>{block(x,.78,z,1.8,.13,1.15,M.wood,true);block(x,.68,z,1.93,.08,1.27,M.woodLight,false);for(const dx of [-.72,.72])for(const dz of [-.4,.4])block(x+dx,.36,z+dz,.11,.65,.11,M.metal,false);block(x,.88,z-.1,.42,.035,.3,M.cream,false);mesh(cylGeo,M.black,x+.47,.91,z,.08,.05,.08)};
  new GLTFLoader().load('./assets/bloody_restaurant_table.glb',gltf=>{
    const source=gltf.scene, sourceMaterials={};
    source.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.name==='tabletop')sourceMaterials.wood=o.material;else if(o.name==='front_apron')sourceMaterials.apron=o.material;else if(o.name.startsWith('table_leg_'))sourceMaterials.metal=o.material;else if(o.name.startsWith('blood_stain_'))sourceMaterials.blood=o.material}});
    tablePlacements.forEach(([x,z,round])=>{
      const holder=new THREE.Group();
      if(!round){holder.add(source.clone(true))}
      else{
        const tablePart=(geometry,material,px,py,pz)=>{const part=new THREE.Mesh(geometry,material);part.position.set(px,py,pz);part.rotation.x=Math.PI/2;part.castShadow=true;part.receiveShadow=true;holder.add(part);return part};
        tablePart(new THREE.CylinderGeometry(.87,.87,.2,40),sourceMaterials.apron,0,0,.84);
        tablePart(new THREE.CylinderGeometry(1.02,1.02,.16,48),sourceMaterials.wood,0,0,1.05);
        tablePart(new THREE.CylinderGeometry(.5,.5,.12,32),sourceMaterials.metal,0,0,.11);
        tablePart(new THREE.CylinderGeometry(.13,.13,.72,20),sourceMaterials.metal,0,0,.47);
        for(const [sx,sy,r] of [[-.35,.15,.19],[.32,-.22,.13]]){const stain=new THREE.Mesh(new THREE.CircleGeometry(r,20),sourceMaterials.blood);stain.position.set(sx,sy,1.132);stain.castShadow=true;holder.add(stain)}
      }
      const oriented=new THREE.Group();oriented.add(holder);oriented.rotation.x=-Math.PI/2;oriented.scale.setScalar(.72);oriented.position.set(x,-.036,z);scene.add(oriented);
    });
  },undefined,error=>{console.warn('Could not load bloody restaurant table model; using built-in tables.',error);tablePlacements.forEach(([x,z])=>addTableFallback(x,z))});
  const addBooth=(x,z,flip=1)=>{block(x,.55,z+flip*.73,2.3,1.1,.32,M.booth,true);block(x,.45,z+flip*1.27,2.3,.9,.34,M.booth,true);block(x,.94,z+flip*.94,1.95,.07,.22,M.red,false)};
  addBooth(-9,-5,-1);addBooth(9,-5,-1);addBooth(-9,8,1);addBooth(9,8,1);
  // New side bays make the diner wider, with extra booths and prep alcoves.
  addBooth(-15,-8,-1);addBooth(15,-8,-1);addBooth(-15,1,-1);addBooth(15,1,-1);addBooth(-15,10,1);addBooth(15,10,1);
  for(const x of [-15,15]){block(x,.85,-12,2.1,1.7,.8,M.metal,true);block(x,.3,-12,2.2,.12,.9,M.black,false);block(x,.85,6,2.1,1.7,.8,M.wood,true);block(x,1.75,6,2.2,.12,.9,M.steel,false)}
  // Kitchen equipment and shelves.
  for(let x=-11;x<=-7;x+=2){block(x,.75,-10,1.5,1.5,1.2,M.metal,true);block(x,.17,-10,1.58,.12,1.28,M.black,false);block(x,.13,-10,1.12,.035,.84,M.steel,false)}
  block(8,1,-10,5,2,1.2,M.metal,true);block(8,2.08,-10,5.2,.12,1.3,M.steel,false);
  for(let x=6;x<=10;x+=2){mesh(cylGeo,M.metal,x,.36,-6,.34,.72,.34);mesh(cylGeo,M.steel,x,.76,-6,.3,.08,.3)}
  // Wall panels, windows, menu boards and practical lights.
  for(const x of [-11,-7,7,11]){block(x,2.1,11.18,1.65,1.1,.12,M.trim,false);block(x,2.1,11.08,1.48,.92,.025,mat(0x43504d),false);block(x,1.5,11.07,1.5,.06,.06,M.gold,false)}
  for(let x=-11;x<=11;x+=4){block(x,2.72,0,1.4,.35,.08,M.black,false);block(x,2.7,-.06,1.1,.13,.03,M.red,false)}
  // Scattered paper / trays / clutter.
  for(let i=0;i<18;i++){const x=Math.round(-11+Math.random()*22),z=Math.round(-10+Math.random()*19);if(solids.has(`${x},${z}`))continue;mesh(boxGeo,i%3?M.cream:M.metal,x,.035,z,.22,.035,.16).rotation.y=Math.random()}
  // Pools of warm light in normal nights; extreme is blacked out.
  const ambient=new THREE.HemisphereLight(0xa2a79d,0x25211b,.26);scene.add(ambient);
  const ceiling=new THREE.PointLight(0xeacb94,.85,18,2);ceiling.position.set(0,2.85,3);ceiling.castShadow=true;scene.add(ceiling);lamps.push(ceiling);
  for(const [x,z] of [[-9,3],[9,3],[-9,-1],[9,-1],[-4,-9],[4,-9]]){const p=new THREE.PointLight(0xffc879,.72,9,2);p.position.set(x,2.7,z);scene.add(p);lamps.push(p);mesh(cylGeo,M.lamp,x,2.96,z,.32,.045,.32)}
  for(const [x,z] of [[-4,7],[4,7],[-4,-1],[4,-1]]){const p=new THREE.PointLight(0x9b3429,.42,6,2);p.position.set(x,2,z);scene.add(p);p.userData.emergency=true}
  // Player flashlight rides the camera; the extreme beam is intentionally weak.
  const flash=new THREE.SpotLight(0xffe4bd,4.2,18,.37,.65,1.4);flash.position.set(0,0,0);flash.target.position.set(0,0,-1);camera.add(flash);camera.add(flash.target);flash.castShadow=true;scene.add(camera);camera.userData.flash=flash;
  // Exit glows through the gloom.
  const exitLamp=new THREE.PointLight(0xd6503e,.8,5);exitLamp.position.set(0,2.5,10.6);scene.add(exitLamp);
}
function makeEnemy(){
  const g=new THREE.Group(); enemy.group=g; scene.add(g);
  g.position.set(enemy.x,0,enemy.z);
  const torso=new THREE.Group(); torso.position.y=1; g.add(torso);
  const head=new THREE.Group(); head.position.set(0,.8,-.035); torso.add(head);
  const arms=[],legs=[];
  const glow=new THREE.PointLight(0xff211b,.16,1.5);glow.position.set(0,1.82,-.34);g.add(glow);
  g.userData={baseY:0,torso,head,arms,legs,model:null};g.visible=false;

  new GLTFLoader().load('./assets/horror_girl_character.glb', gltf=>{
    const model=gltf.scene;
    model.traverse(object=>{
      if(object.isMesh){object.castShadow=true;object.receiveShadow=true}
    });
    const bounds=new THREE.Box3().setFromObject(model);
    const size=bounds.getSize(new THREE.Vector3());
    const center=bounds.getCenter(new THREE.Vector3());
    const targetHeight=1.9;
    const scale=size.y>0?targetHeight/size.y:1;
    model.scale.setScalar(scale);
    model.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
    torso.add(model);
    g.userData.model=model;
  },undefined,()=>{
    // Keep gameplay playable if the external GLB cannot be fetched.
    mesh(boxGeo,M.dress,0,.08,0,.58,.88,.34,torso);
    mesh(boxGeo,M.dress,0,-.48,0,.64,.42,.39,torso);
    for(const s of [-1,1]){
      const arm=new THREE.Group();arm.position.set(s*.34,.39,0);torso.add(arm);
      mesh(boxGeo,M.dress,0,-.28,0,.16,.57,.19,arm);arms.push(arm);
      const leg=new THREE.Group();leg.position.set(s*.16,-.63,0);g.add(leg);
      mesh(boxGeo,M.black,0,-.27,0,.2,.57,.22,leg);mesh(boxGeo,M.black,0,-.58,-.07,.22,.13,.35,leg);legs.push(leg);
    }
  });
}
const puzzleData=[
  {title:'THE BREAKER',eyebrow:'KITCHEN · POWER PANEL',clue:'A grease-stained service note reads: RED → BLUE → YELLOW. Reset the switches in that order.',labels:['RED','BLUE','YELLOW'],sequence:[0,1,2]},
  {title:'THE ORDER RAIL',eyebrow:'DINING ROOM · ORDER SLIPS',clue:'Her last ticket is still clipped here: SOUP, COFFEE, PIE, COFFEE. Ring it in exactly.',labels:['SOUP','COFFEE','PIE'],sequence:[0,1,2,1]},
  {title:'THE REGISTER',eyebrow:'KITCHEN · HER REGISTER',clue:'A note in her handwriting: “07/13. You promised you would remember.” Enter the month and day: 7 → 1 → 3.',labels:['7','1','3'],sequence:[0,1,2]}
];
function buildKey(x,z,index){const data=puzzleData[index],station=new THREE.Group();station.position.set(x,0,z);scene.add(station);mesh(boxGeo,M.black,0,1.05,0,.72,.9,.26,station);mesh(boxGeo,index===0?M.red:index===1?M.gold:M.woodLight,0,1.08,-.15,.58,.68,.045,station);for(let i=0;i<3;i++)mesh(sphereGeo,i===index?M.eye:M.lamp,-.2+i*.2,1.08,-.19,.045,.045,.025,station);
  const group=new THREE.Group();group.position.set(x,.55,z);scene.add(group);mesh(cylGeo,M.key,0,0,0,.16,.05,.16,group).rotation.x=Math.PI/2;mesh(boxGeo,M.key,.24,0,0,.42,.055,.08,group);for(let i=0;i<2;i++)mesh(boxGeo,M.gold,.36+i*.11,-.07,0,.05,.13,.07,group);const glow=new THREE.PointLight(0xf0bf64,.6,3);group.add(glow);mesh(sphereGeo,new THREE.MeshBasicMaterial({color:0xf0bf64,transparent:true,opacity:.08}),0,0,0,.45,.45,.45,group);group.visible=false;
  keys.push({group,station,index,found:false,baseY:.55,puzzle:{...data,sequence:[...data.sequence],progress:0,solved:false}});
}
function buildToolItems(){toolTypes.forEach((type,index)=>{const g=new THREE.Group();scene.add(g);const metal=type==='HAMMER'?M.woodLight:index===0?M.red:M.gold;
    if(type==='CHAIN CUTTER'){mesh(boxGeo,M.metal,0,.28,0,.12,.12,.12,g);const a=mesh(boxGeo,M.red,-.14,.12,0,.09,.46,.09,g);a.rotation.z=-.42;const b=mesh(boxGeo,M.red,.14,.12,0,.09,.46,.09,g);b.rotation.z=.42;const c=mesh(boxGeo,M.steel,-.07,.43,0,.09,.27,.07,g);c.rotation.z=-.42;const d=mesh(boxGeo,M.steel,.07,.43,0,.09,.27,.07,g);d.rotation.z=.42}
    else if(type==='HAMMER'){mesh(boxGeo,metal,0,.3,0,.1,.56,.11,g);mesh(boxGeo,M.steel,0,.57,0,.46,.16,.17,g);mesh(boxGeo,M.steel,-.23,.57,0,.12,.2,.17,g)}
    else if(type==='PADLOCK KEY'||type==='MASTER KEY'){const m=type==='MASTER KEY'?M.gold:M.steel;mesh(new THREE.TorusGeometry(type==='MASTER KEY'?.16:.13,.035,6,12),m,-.13,.3,0,.88,1,.65,g);mesh(boxGeo,m,.08,.3,0,.38,.07,.07,g);mesh(boxGeo,m,.25,.24,0,.06,.12,.07,g);if(type==='MASTER KEY')mesh(boxGeo,M.gold,.32,.32,0,.12,.12,.09,g)}
    else {const shaft=mesh(boxGeo,M.steel,0,.3,0,.11,.58,.1,g);shaft.rotation.z=.18;const tip=mesh(boxGeo,M.steel,.14,.57,0,.28,.1,.1,g);tip.rotation.z=-.3;mesh(boxGeo,M.steel,-.045,.04,0,.24,.1,.1,g)}
    const glow=new THREE.PointLight(index===0?0xff6742:0xffc66d,.28,1.8);glow.position.y=.35;g.add(glow);g.visible=false;tools.push({type,index,group:g,found:false,baseY:.08,slot:null});
  })}
function initScene(){makeWorld();makeEnemy();buildKey(-8,6,0);buildKey(10,3,1);buildKey(0,-9,2);buildToolItems();}
initScene();
function randomizeToolSpawns(){const used=[];for(const tool of tools){let spot=null;for(let attempt=0;attempt<900&&!spot;attempt++){const x=Math.round(-16+Math.random()*32),z=Math.round(-14+Math.random()*28);if(solidAt(x,z)||Math.hypot(x,z-12)<3.5||Math.hypot(x,z-15)<4||Math.hypot(x,z-6)<2.7||Math.hypot(x-10,z-3)<2.7||Math.hypot(x+8,z-6)<2.7||used.some(p=>Math.hypot(p.x-x,p.z-z)<3.2))continue;spot={x:x+(Math.random()-.5)*.28,z:z+(Math.random()-.5)*.28}}if(!spot)spot={x:Math.random()<.5?-14:14,z:Math.random()<.5?-13:12};tool.slot=spot;tool.found=false;tool.group.position.set(spot.x,tool.baseY,spot.z);tool.group.rotation.set(0,Math.random()*Math.PI*2,0);tool.group.visible=true;used.push(spot)}}

const keysDown=new Set(), touch={x:0,y:0,look:false,lastX:0,lastY:0};
function isMobile(){return matchMedia('(pointer: coarse)').matches||innerWidth<760}
function setupAudio(){try{audioCtx ||= new (window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==='suspended')audioCtx.resume();if(!masterGain){masterGain=audioCtx.createGain();masterGain.gain.value=Number($('#master-volume')?.value||18)/100;masterGain.connect(audioCtx.destination);const osc=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type='sine';osc.frequency.value=48;gain.gain.value=.055;osc.connect(gain).connect(masterGain);osc.start();heartbeatOsc={gain};musicGain=audioCtx.createGain();musicGain.gain.value=.42;musicGain.connect(masterGain)}startMusic()}catch(e){}}
function playMusicNote(freq){if(!audioCtx||!musicGain)return;const now=audioCtx.currentTime,osc=audioCtx.createOscillator(),overtone=audioCtx.createOscillator(),gain=audioCtx.createGain();osc.type='sine';osc.frequency.setValueAtTime(freq,now);overtone.type='sine';overtone.frequency.setValueAtTime(freq*2.01,now);gain.gain.setValueAtTime(.0001,now);gain.gain.linearRampToValueAtTime(.075,now+.16);gain.gain.exponentialRampToValueAtTime(.0001,now+2.7);osc.connect(gain);overtone.connect(gain);gain.connect(musicGain);osc.start(now);overtone.start(now);osc.stop(now+2.8);overtone.stop(now+2.8);osc.onended=()=>{osc.disconnect();overtone.disconnect();gain.disconnect()}}
function startMusic(){if(!audioCtx||musicTimer)return;musicGain.gain.setTargetAtTime(.42,audioCtx.currentTime,.5);const notes=[196,233.08,261.63,174.61,220,293.66,261.63,164.81];playMusicNote(notes[musicStep++%notes.length]);musicTimer=setInterval(()=>playMusicNote(notes[musicStep++%notes.length]),1550)}
function stopMusic(){if(musicTimer){clearInterval(musicTimer);musicTimer=null}if(musicGain&&audioCtx)musicGain.gain.setTargetAtTime(0,audioCtx.currentTime,.25)}
function sound(freq=240,duration=.12,type='sine',volume=.2){if(!audioCtx)return;const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.type=type;o.frequency.setValueAtTime(freq,audioCtx.currentTime);o.frequency.exponentialRampToValueAtTime(Math.max(35,freq*.55),audioCtx.currentTime+duration);g.gain.setValueAtTime(volume,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+duration);o.connect(g).connect(masterGain);o.start();o.stop(audioCtx.currentTime+duration)}
function showToast(text,seconds=2.1){const el=$('#toast');el.textContent=text;el.classList.add('show');toastTimer=seconds}
function setDifficulty(name){
  difficulty=name;
  $$('.difficulty').forEach(b=>b.classList.toggle('selected',b.dataset.difficulty===name));
  const cfg=settings[name], labels={0:'NONE',1:'LOW',2:'MODERATE',3:'HIGH',4:'EXTREME'};
  const names={practice:'PRACTICE',easy:'EASY',normal:'NORMAL',hard:'HARD',extreme:'EXTREME'};
  const copy={practice:'A quiet route for learning every room. She cannot hunt you in Practice mode.',easy:'She moves slowly and has limited hearing. Take your time, but stay alert.',normal:'She searches the building when she hears you and pursues with balanced speed.',hard:'Fast movement and sharp senses make every noise dangerous.',extreme:'She has nearly perfect hearing and vision, and the lights continue to fail.'};
  const pct=v=>Math.max(0,Math.min(100,v/30*100));
  $('#threat-name').textContent=names[name];
  $('#speed-label').textContent=cfg.speed===0?'NONE':cfg.speed<1.8?'LOW':cfg.speed<2.8?'FAST':'EXTREME';
  $('#hearing-label').textContent=cfg.hearing===0?'NONE':cfg.hearing<8?'LOW':cfg.hearing<18?'SHARP':'EXTREME';
  $('#vision-label').textContent=cfg.vision===0?'NONE':cfg.vision<10?'LIMITED':cfg.vision<20?'GOOD':'PERFECT';
  $('#speed-meter').style.width=`${pct(cfg.speed*8)}%`;$('#hearing-meter').style.width=`${pct(cfg.hearing)}%`;$('#vision-meter').style.width=`${pct(cfg.vision)}%`;$('#difficulty-copy').textContent=copy[name];
}
$$('.difficulty').forEach(b=>b.addEventListener('click',()=>setDifficulty(b.dataset.difficulty)));
setDifficulty(difficulty);

function showScreen(id){$$('.screen').forEach(el=>{el.classList.remove('active');el.setAttribute('aria-hidden','true')});if(id){const screen=$(id);if(screen){screen.classList.add('active');screen.setAttribute('aria-hidden','false')}}}
$('#play-button')?.addEventListener('click',()=>showScreen('#difficulty-screen'));
$('#options-button')?.addEventListener('click',()=>showScreen('#options-screen'));
$('#difficulty-back')?.addEventListener('click',()=>showScreen('#title-screen'));
$('#options-back')?.addEventListener('click',()=>showScreen('#title-screen'));

$('#sensitivity')?.addEventListener('input',e=>{cameraSensitivity=Number(e.target.value)/100;$('#sensitivity-output').textContent=`${e.target.value}%`});
$('#master-volume')?.addEventListener('input',e=>{const volume=Number(e.target.value)/100;$('#volume-output').textContent=`${e.target.value}%`;if(masterGain)masterGain.gain.setTargetAtTime(volume,audioCtx?.currentTime||0,.04)});
$$('.quality').forEach(button=>button.addEventListener('click',()=>{selectedQuality=button.dataset.quality;$$('.quality').forEach(b=>b.classList.toggle('selected',b===button));const pixelRatio={low:.75,medium:1.65,high:2}[selectedQuality];renderer.setPixelRatio(Math.min(devicePixelRatio,pixelRatio));renderer.shadowMap.enabled=selectedQuality!=='low';renderer.toneMappingExposure={low:.92,medium:1.05,high:1.12}[selectedQuality]}));
function begin(){difficulty=$('.difficulty.selected')?.dataset.difficulty||difficulty;const cfg=settings[difficulty];mode='playing';lives=cfg.lives;keysFound=0;locksOpened=0;elapsed=0;caughtCount=0;enemyAlert=0;lastSeen=null;enemyPath=[];promptTarget=null;lastNoise=0;lastCatch=-99;stamina=100;player.x=0;player.z=8.8;player.crouch=false;player.sprint=false;stamina=100;yaw=0;pitch=0;camera.rotation.set(0,0,0);camera.position.set(0,1.65,8.8);keys.forEach(k=>{k.found=false;k.group.visible=false;k.puzzle.progress=0;k.puzzle.solved=false});inventory.clear();randomizeToolSpawns();exitLocks.forEach(lock=>{lock.opened=false;lock.group.visible=true;lock.group.position.set(-1.04+lock.index*.52,1.42,15.28);lock.group.scale.set(1,1,1);lock.group.rotation.set(0,0,0)});$('#key-count').textContent='0';$('#lock-count').textContent='0';$$('.key-pips i').forEach(el=>el.classList.remove('on'));$('#objective-text').textContent='SOLVE THE PUZZLES';$('#prompt').classList.add('hidden');$('#toast').classList.remove('show');$('#puzzle-screen').classList.remove('active');enemy.x=-10;enemy.z=-8;enemy.group.position.set(enemy.x,0,enemy.z);enemy.group.visible=cfg.speed>0;enemy.active=cfg.speed>0;showScreen(null);$('#hud').classList.remove('hidden');$('#start-overlay').classList.add('hidden');$('#audio-hint').classList.remove('hidden');
  // Extreme means the restaurant's practicals have failed; only your narrow beam remains.
  scene.fog.density=difficulty==='extreme'?.047:.025;scene.fog.color.set(difficulty==='extreme'?0x030506:0x111515);scene.background.set(difficulty==='extreme'?0x030506:0x111515);
  scene.children.forEach(o=>{if(o.isHemisphereLight)o.intensity=difficulty==='extreme'?.018:.26;if(o.isPointLight&&o.userData.emergency)o.intensity=difficulty==='extreme'?.01:.42});
  camera.userData.flash.intensity=difficulty==='extreme'?2.6:4.2;camera.userData.flash.distance=difficulty==='extreme'?11:18;
  $('#objective-text').textContent='SOLVE THE PUZZLES';updateHud();setupAudio();
  if(!isMobile()&&canvas.requestPointerLock){try{canvas.requestPointerLock()}catch(error){/* Keyboard controls remain available if pointer lock is denied. */}}
}
$('#start-button').addEventListener('click',begin);
$('#start-overlay').addEventListener('click',()=>{if(mode==='playing'&&!isMobile())canvas.requestPointerLock();else $('#start-overlay').classList.add('hidden')});
function pause(){if(mode!=='playing')return;mode='paused';$('#pause-screen').classList.add('active');if(document.pointerLockElement)document.exitPointerLock()}
function resume(){if(mode!=='paused')return;mode='playing';$('#pause-screen').classList.remove('active');if(!isMobile()&&canvas.requestPointerLock)canvas.requestPointerLock();else $('#start-overlay').classList.remove('hidden')}
$('#pause-button').addEventListener('click',pause);$('#resume-button').addEventListener('click',resume);
$('#restart-button').addEventListener('click',()=>{mode='menu';stopMusic();showScreen('#title-screen');$('#hud').classList.add('hidden');$('#start-overlay').classList.add('hidden');if(document.pointerLockElement)document.exitPointerLock()});
$('#again-button').addEventListener('click',()=>{mode='menu';stopMusic();showScreen('#title-screen');$('#hud').classList.add('hidden');$('#start-overlay').classList.add('hidden')});
document.addEventListener('pointerlockchange',()=>{if(mode==='playing'&&!document.pointerLockElement&&!isMobile()){pause()}});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas&&mode==='playing'){yaw-=e.movementX*.0022*cameraSensitivity;pitch-=e.movementY*.0022*cameraSensitivity;pitch=THREE.MathUtils.clamp(pitch,-1.18,1.18)}});
document.addEventListener('keydown',e=>{keysDown.add(e.code);if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();if(e.code==='Escape'&&mode==='playing')pause();if(e.code==='KeyE'&&mode==='playing')interact()});
document.addEventListener('keyup',e=>keysDown.delete(e.code));
canvas.addEventListener('click',()=>{if(mode==='playing'&&!isMobile()&&!document.pointerLockElement)canvas.requestPointerLock()});
const stick=$('#stick');if(stick){const knob=stick.querySelector('i');function moveStick(e){const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.min(32,Math.hypot(dx,dy)),a=Math.atan2(dy,dx);touch.x=Math.cos(a)*len/32;touch.y=Math.sin(a)*len/32;knob.style.transform=`translate(${touch.x*31}px,${touch.y*31}px)`}stick.addEventListener('pointerdown',e=>{stick.setPointerCapture(e.pointerId);moveStick(e)});stick.addEventListener('pointermove',e=>{if(stick.hasPointerCapture(e.pointerId))moveStick(e)});const resetStick=()=>{touch.x=touch.y=0;knob.style.transform=''};stick.addEventListener('pointerup',resetStick);stick.addEventListener('pointercancel',resetStick)}
$('#game-shell').addEventListener('pointerdown',e=>{if(isMobile()&&mode==='playing'&&!e.target.closest('.mobile-controls')){touch.look=true;touch.lastX=e.clientX;touch.lastY=e.clientY}});window.addEventListener('pointermove',e=>{if(touch.look&&mode==='playing'){yaw-=(e.clientX-touch.lastX)*.005;pitch=THREE.MathUtils.clamp(pitch-(e.clientY-touch.lastY)*.004,-1.15,1.15);touch.lastX=e.clientX;touch.lastY=e.clientY}});window.addEventListener('pointerup',()=>touch.look=false);
let touchCrouch=false,touchSprint=false;$('#crouch-touch').addEventListener('pointerdown',()=>touchCrouch=true);$('#crouch-touch').addEventListener('pointerup',()=>touchCrouch=false);$('#sprint-touch').addEventListener('pointerdown',()=>touchSprint=true);$('#sprint-touch').addEventListener('pointerup',()=>touchSprint=false);$('#interact-touch').addEventListener('pointerdown',interact);
const inventory=new Map();
function solidAt(x,z){const ix=Math.round(x),iz=Math.round(z);if(ix<-16||ix>16||iz<-14||iz>14)return true;return solids.has(`${ix},${iz}`)}
function movePlayer(dx,dz){const r=.25;if(!solidAt(player.x+dx+Math.sign(dx)*r,player.z))player.x+=dx;if(!solidAt(player.x,player.z+dz+Math.sign(dz)*r))player.z+=dz;player.x=THREE.MathUtils.clamp(player.x,-12.4,12.4);player.z=THREE.MathUtils.clamp(player.z,-10.4,14.35)}
function pathTo(sx,sz,gx,gz){const start=[Math.round(sx),Math.round(sz)],goal=[Math.round(gx),Math.round(gz)],id=(x,z)=>`${x},${z}`;if(solidAt(...goal))return[];const q=[start],prev=new Map([[id(...start),null]]);let found=false;for(let i=0;i<1000&&q.length;i++){const [x,z]=q.shift();if(x===goal[0]&&z===goal[1]){found=true;break}for(const [dx,dz] of [[0,-1],[1,0],[0,1],[-1,0]]){const nx=x+dx,nz=z+dz,k=id(nx,nz);if(nx<-12||nx>12||nz<-10||nz>14||solids.has(k)||prev.has(k))continue;prev.set(k,id(x,z));q.push([nx,nz])}}if(!found)return[];let out=[],cur=id(...goal);while(cur){out.push(cur.split(',').map(Number));cur=prev.get(cur)}return out.reverse().slice(1)}
function hasLineOfSight(x1,z1,x2,z2){const dx=x2-x1,dz=z2-z1,n=Math.ceil(Math.hypot(dx,dz)*5);for(let i=1;i<n;i++){const t=i/n;if(solids.has(`${Math.round(x1+dx*t)},${Math.round(z1+dz*t)}`))return false}return true}
function emitNoise(power){lastNoise=Math.max(lastNoise,power)}
function updateHud(){const hearts=$('#lives');if(lives===Infinity){hearts.innerHTML='<span class="infinite">∞</span>';return}hearts.innerHTML=Array.from({length:Math.min(lives<=10?Math.max(settings[difficulty].lives,1):10,10)},(_,i)=>`<span class="heart ${i>=lives?'lost':''}">♥</span>`).join('')}
function openPuzzle(k){mode='puzzle';promptTarget=null;$('#prompt').classList.add('hidden');$('#puzzle-screen').classList.add('active');$('#puzzle-eyebrow').textContent=k.puzzle.eyebrow;$('#puzzle-title').textContent=k.puzzle.title;$('#puzzle-clue').textContent=k.puzzle.clue;renderPuzzle(k);if(document.pointerLockElement)document.exitPointerLock()}
function renderPuzzle(k,message=''){const p=k.puzzle;$('#puzzle-progress').textContent=p.solved?'SEQUENCE ACCEPTED · KEY RELEASED':message||`SEQUENCE ${p.progress} / ${p.sequence.length}`;const buttons=$('#puzzle-buttons');buttons.replaceChildren();p.labels.forEach((label,index)=>{const b=document.createElement('button');b.type='button';b.className='puzzle-choice';b.textContent=label;b.disabled=p.solved;b.addEventListener('click',()=>choosePuzzle(k,index));buttons.append(b)})}
function choosePuzzle(k,index){const p=k.puzzle;if(p.solved)return;if(index===p.sequence[p.progress]){p.progress++;sound(300+index*90,.1,'triangle',.12);if(p.progress===p.sequence.length){p.solved=true;k.group.visible=true;renderPuzzle(k);showToast(`PUZZLE ${k.index+1} SOLVED — THE KEY IS RELEASED`,2.5);sound(620,.4,'sine',.2)}else renderPuzzle(k,`CORRECT · ${p.progress} / ${p.sequence.length}`)}else{p.progress=0;renderPuzzle(k,'WRONG ORDER · SEQUENCE RESET');sound(105,.23,'square',.14)}}
function closePuzzle(){if(mode!=='puzzle')return;$('#puzzle-screen').classList.remove('active');mode='playing';promptTarget=null;if(!isMobile()&&canvas.requestPointerLock)canvas.requestPointerLock()}
$('#puzzle-close').addEventListener('click',closePuzzle);
document.addEventListener('keydown',e=>{if(e.code==='Escape'&&mode==='puzzle')closePuzzle()});
function interact(){if(mode!=='playing')return;if(promptTarget?.type==='station'){openPuzzle(promptTarget.key);return}if(promptTarget?.type==='key'){const k=promptTarget.key;if(k.found||!k.puzzle.solved)return;k.found=true;k.group.visible=false;keysFound++;sound(620,.22,'triangle',.2);setTimeout(()=>sound(810,.23,'sine',.12),100);showToast(`KEY ${String(keysFound).padStart(2,'0')} OF 03 — DON'T STOP`,2.4);$('#key-count').textContent=keysFound;$$('.key-pips i').forEach((el,i)=>el.classList.toggle('on',i<keysFound));if(keysFound===3){$('#objective-text').textContent=locksOpened===5?'ESCAPE THE DINER':'BREAK THE EXIT LOCKS';showToast('ALL PUZZLE KEYS FOUND — FIVE LOCKS BLOCK THE EXIT',3);sound(360,.6,'sawtooth',.1)}emitNoise(difficulty==='practice'?0:5);promptTarget=null;return}if(promptTarget?.type==='tool'){const tool=promptTarget.tool;if(tool.found)return;tool.found=true;tool.group.visible=false;inventory.set(tool.type,true);emitNoise(difficulty==='practice'?0:2);sound(500,.18,'triangle',.16);showToast(`${tool.type} ACQUIRED`,2);promptTarget=null;return}if(promptTarget?.type==='lock'){const lock=promptTarget.lock;if(lock.opened)return;if(keysFound<3){showToast(`FIND ALL THREE PUZZLE KEYS — ${3-keysFound} REMAIN`);sound(105,.25,'square',.12);return}if(!inventory.has(lock.data.item)){showToast(lock.data.hint.toUpperCase(),2.2);sound(105,.25,'square',.12);return}lock.opened=true;lock.group.scale.set(.35,.35,.35);lock.group.rotation.z=(lock.index%2?-1:1)*.9;lock.group.position.z+=.18;locksOpened++;$('#lock-count').textContent=locksOpened;inventory.delete(lock.data.item);sound(180,.35,'square',.18);setTimeout(()=>sound(330,.18,'triangle',.12),180);showToast(`${lock.data.name} OPEN — ${locksOpened}/5 LOCKS BROKEN`,2.2);if(locksOpened===5){$('#objective-text').textContent='ESCAPE THE DINER';showToast('ALL LOCKS OPEN — REACH THE FRONT DOOR',3)}emitNoise(difficulty==='practice'?0:8);promptTarget=null;return}if(promptTarget?.type==='exit'){if(keysFound<3){showToast(`THE EXIT IS LOCKED — ${3-keysFound} KEY${3-keysFound===1?'':'S'} STILL MISSING`);sound(105,.25,'square',.12)}else if(locksOpened<5){showToast(`${5-locksOpened} EXIT LOCK${5-locksOpened===1?'':'S'} REMAIN`);sound(105,.25,'square',.12)}else finish(true)}}
function finish(won){if(mode!=='playing')return;mode='ended';stopMusic();finalTime=elapsed;if(document.pointerLockElement)document.exitPointerLock();$('#start-overlay').classList.add('hidden');$('#end-screen').classList.add('active');$('#end-eyebrow').textContent=won?'YOU GOT OUT':'YOU WERE CAUGHT';$('#end-title').innerHTML=won?'YOU<br><em>MADE IT.</em>':'SHE<br><em>FOUND YOU.</em>';$('#end-copy').textContent=won?'You found the keys and made it out.':'No more lives. The diner keeps what it catches.';$('#end-stats').innerHTML=`<div>KEYS<br><span>${keysFound} / 3</span></div><div>TIME<br><span>${formatTime(elapsed)}</span></div><div>CAUGHT<br><span>${caughtCount}</span></div>`;if(won)sound(500,.7,'sine',.22);else sound(70,.9,'sawtooth',.3)}
function formatTime(t){const m=Math.floor(t/60),s=Math.floor(t%60);return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`}
let lastCatch=-99;
function jumpscare(){
  let el=$('#jumpscare');
  if(!el){el=document.createElement('div');el.id='jumpscare';el.innerHTML='<div class="scare-face"><i></i><i></i><b></b></div><strong>FOUND YOU</strong>';document.body.append(el)}
  el.classList.remove('active');void el.offsetWidth;el.classList.add('active');
  sound(38,.72,'square',.5);sound(920,.18,'square',.28);setTimeout(()=>sound(760,.12,'sawtooth',.22),55);
  setTimeout(()=>el.classList.remove('active'),620);
}
function caught(){if(elapsed-lastCatch<2.4)return;lastCatch=elapsed;caughtCount++;jumpscare();sound(95,.42,'sawtooth',.35);if(lives!==Infinity)lives--;updateHud();if(lives===0){setTimeout(()=>finish(false),520);return}showToast(lives===Infinity?'SHE GOT YOU — GET BACK OUT THERE':`CAUGHT — ${lives} LIFE${lives===1?'':'S'} LEFT`,2.5);player.x=0;player.z=8.8;camera.position.set(0,1.65,player.z);enemy.x=-10;enemy.z=-8;enemy.group.position.set(enemy.x,0,enemy.z);enemyAlert=0;lastSeen=null;enemy.search=0;enemyPath=[];emitNoise(0)}
function senseEnemy(dt){if(!enemy.active)return;const cfg=settings[difficulty],dx=player.x-enemy.x,dz=player.z-enemy.z,dist=Math.hypot(dx,dz);let spotted=false;
  if(dist<cfg.vision&&hasLineOfSight(enemy.x,enemy.z,player.x,player.z)){const facing=enemy.group.rotation.y,angle=Math.atan2(-dx,-dz),delta=Math.atan2(Math.sin(angle-facing),Math.cos(angle-facing));spotted=difficulty==='extreme'||Math.abs(delta)<(difficulty==='easy'?0.52:difficulty==='normal'?0.92:1.25)}
  if(spotted){lastSeen={x:player.x,z:player.z};enemy.search=4.2;enemyAlert=Math.min(1,enemyAlert+dt*2.2)}else{enemyAlert=Math.max(0,enemyAlert-dt*.2);if(lastNoise>0&&dist<cfg.hearing){lastSeen={x:player.x,z:player.z};enemy.search=Math.max(enemy.search,2.4)}}
  lastNoise=Math.max(0,lastNoise-dt*1.7);
  const pursuing=spotted||enemy.search>0;if(enemy.search>0&&!spotted)enemy.search-=dt;
  if(elapsed>pathTimer){pathTimer=elapsed+.55;if(pursuing&&lastSeen)enemyPath=pathTo(enemy.x,enemy.z,lastSeen.x,lastSeen.z);else if(!pursuing){const patrol=[[-10,-8],[10,-7],[9,7],[-9,6]];const p=patrol[Math.floor(elapsed/10)%patrol.length];enemyPath=pathTo(enemy.x,enemy.z,p[0],p[1])}}
  let tx=enemy.x,tz=enemy.z;if(enemyPath.length){const [gx,gz]=enemyPath[0];tx=gx;tz=gz;if(Math.hypot(gx-enemy.x,gz-enemy.z)<.18)enemyPath.shift()}
  const vx=tx-enemy.x,vz=tz-enemy.z,d=Math.hypot(vx,vz);if(d>.05){const speed=cfg.speed*(pursuing?1.16:.62);enemy.x+=vx/d*speed*dt;enemy.z+=vz/d*speed*dt;enemy.group.rotation.y=Math.atan2(-vx,-vz);enemy.group.position.set(enemy.x,Math.sin(elapsed*8)*.035,enemy.z)}
  const gait=elapsed*(pursuing?9.5:6.2),stride=Math.sin(gait),sway=Math.cos(gait*.5);
   enemy.group.userData.legs.forEach((leg,i)=>leg.rotation.x=stride*(i===0?1:-1)*.34);
   enemy.group.userData.arms.forEach((arm,i)=>{arm.rotation.x=stride*(i===0?-1:1)*.24;arm.rotation.z=(i===0?1:-1)*(.08+sway*.035)});
   enemy.group.userData.torso.rotation.x=pursuing?-.035:Math.sin(elapsed*1.7)*.018;
   enemy.group.userData.head.rotation.y=Math.sin(elapsed*1.25)*.09;
   enemy.group.rotation.z=Math.sin(elapsed*2.6)*.035;if(dist<1.16)caught();
  const state=$('#threat-state');state.classList.toggle('alert',enemyAlert>.2);state.querySelector('span').textContent=spotted?'SHE SEES YOU':enemyAlert>.15?'INVESTIGATING':pursuing?'SEARCHING':'QUIET';
}
function updatePrompt(){promptTarget=null;let best=1.8;for(const k of keys){const stationDist=Math.hypot(k.station.position.x-player.x,k.station.position.z-player.z);if(stationDist<1.55&&stationDist<best){best=stationDist;promptTarget={type:'station',key:k}}if(k.puzzle.solved&&!k.found){const keyDist=Math.hypot(k.group.position.x-player.x,k.group.position.z-player.z);if(keyDist<best){best=keyDist;promptTarget={type:'key',key:k}}}}for(const tool of tools){if(tool.found)continue;const toolDist=Math.hypot(tool.group.position.x-player.x,tool.group.position.z-player.z);if(toolDist<1.15&&toolDist<best){best=toolDist;promptTarget={type:'tool',tool}}}if(keysFound>=3){for(const lock of exitLocks){if(lock.opened)continue;const lockDist=Math.hypot(lock.group.position.x-player.x,lock.group.position.z-player.z);if(lockDist<1.45&&lockDist<best){best=lockDist;promptTarget={type:'lock',lock}}}}const exitDist=Math.hypot(player.x,player.z-15.42);if((keysFound<3||locksOpened===5)&&exitDist<2&&exitDist<best){best=exitDist;promptTarget={type:'exit'}}const p=$('#prompt');if(promptTarget){p.classList.remove('hidden');let text='';if(promptTarget.type==='station')text=promptTarget.key.puzzle.solved?'PUZZLE SOLVED':'SOLVE STATION';else if(promptTarget.type==='key')text='PICK UP KEY';else if(promptTarget.type==='tool')text=`PICK UP ${promptTarget.tool.type}`;else if(promptTarget.type==='lock')text=inventory.has(promptTarget.lock.data.item)?`USE ${promptTarget.lock.data.item}`:promptTarget.lock.data.hint.toUpperCase();else text=keysFound===3?'ESCAPE THE DINER':'TRY THE LOCKED EXIT';$('#prompt-text').textContent=text}else p.classList.add('hidden')}
function updatePlayer(dt){const forward=(keysDown.has('KeyW')||keysDown.has('ArrowUp')?1:0)+(keysDown.has('KeyS')||keysDown.has('ArrowDown')?-1:0)-touch.y;const side=(keysDown.has('KeyD')||keysDown.has('ArrowRight')?1:0)-(keysDown.has('KeyA')||keysDown.has('ArrowLeft')?1:0)+touch.x;
  player.crouch=keysDown.has('ControlLeft')||keysDown.has('ControlRight')||touchCrouch;player.sprint=(keysDown.has('ShiftLeft')||keysDown.has('ShiftRight')||touchSprint)&&!player.crouch&&stamina>1;
  if(player.sprint)stamina=Math.max(0,stamina-dt*25);else stamina=Math.min(100,stamina+dt*(player.crouch?8:15));const v=player.crouch?1.25:player.sprint?5.05:3.05;
  let f=forward,s=side;const len=Math.hypot(f,s);if(len>1){f/=len;s/=len}const dx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*v*dt,dz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*v*dt;movePlayer(dx,dz);
  const moving=len>.12;camera.position.set(player.x,player.crouch?1.08:1.65,player.z);bob=moving?Math.sin(elapsed*(player.sprint?13:8))*(player.sprint?.055:.027):THREE.MathUtils.damp(bob,0,7,dt);camera.position.y+=bob;camera.rotation.set(pitch,yaw,0,'YXZ');
  if(moving&&elapsed-lastStep>(player.sprint?.34:player.crouch?.83:.58)){lastStep=elapsed;const loud=player.crouch?1.7:player.sprint?11:5.2;emitNoise(loud);if(player.sprint||Math.random()<.28)sound(player.sprint?95:70,.045,'triangle',player.sprint?.035:.016)}
  if(stamina<30&&player.sprint)showStamina();else hideStamina();
}
function showStamina(){let el=$('#stamina');if(!el){el=document.createElement('div');el.id='stamina';el.className='stamina';el.innerHTML='<span></span>';$('#hud').append(el)}el.classList.remove('hidden');el.querySelector('span').style.width=`${stamina}%`}
function hideStamina(){const el=$('#stamina');if(el&&stamina>60)el.classList.add('hidden')}
function frame(){requestAnimationFrame(frame);const dt=Math.min(clock.getDelta(),.05);if(mode==='playing'&&!$('#start-overlay').classList.contains('hidden')){}else if(mode==='playing'){elapsed+=dt;updatePlayer(dt);senseEnemy(dt);updatePrompt();
    for(const k of keys)if(!k.found){k.group.rotation.y+=dt*.8;k.group.position.y=k.baseY+Math.sin(elapsed*2.4+k.index)*.11}
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('#toast').classList.remove('show')}
    if(heartbeatOsc&&enemyAlert>.28){const target=.035+enemyAlert*.13;heartbeatOsc.gain.gain.setTargetAtTime(target,audioCtx.currentTime,.18)}else if(heartbeatOsc){heartbeatOsc.gain.gain.setTargetAtTime(.055,audioCtx.currentTime,.3)}
    if(Math.random()<.008&&difficulty!=='extreme'){for(const lamp of lamps)if(!lamp.userData.emergency&&lamp.intensity>.2){const old=lamp.intensity;lamp.intensity*=.15;setTimeout(()=>lamp.intensity=old,70)}}
  }
  renderer.render(scene,camera)}
frame();
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,1.65))});
