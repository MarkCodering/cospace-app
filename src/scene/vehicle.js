// An original electric fastback, shared by the garage and the drive.
// All sections are in metres. The nose points along local +Z.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Builder, unlit } from './builder.js';
import { CAR } from './layout.js';

const axle = 1.42;
const wheelRadius = .355;

// Close a series of cross-sections into a smooth surface with separate
// end faces. A second, inset skin forms the panoramic glass and pillars.
function loft(b, rows, material) {
  const mesh = new Mesh('coachwork', b.scene);
  const data = new VertexData();
  const n = rows[0].length;
  const positions = rows.flat(2), indices = [];
  for (let i=0;i<rows.length-1;i++) for (let j=0;j<n;j++) {
    const a = i*n+j, next = i*n+(j+1)%n;
    indices.push(a,next,a+n, next,next+n,a+n);
  }
  for (const end of [0,rows.length-1]) {
    const k = positions.length/3;
    positions.push(...rows[end].flat());
    for (let i=1;i<n-1;i++) {
      if (end) indices.push(k,k+i,k+i+1);
      else indices.push(k,k+i+1,k+i);
    }
  }
  data.positions = positions;
  data.indices = indices;
  data.normals = [];
  VertexData.ComputeNormals(positions,indices,data.normals);
  data.uvs = new Float32Array(positions.length/3*2);
  data.applyToMesh(mesh);
  b.add(mesh,material,0,0,0);
}

function profile(z, points) {
  const right = points.map(([x,y]) => [x,y,z]);
  return [...right.slice().reverse().map(([x,y]) => [-x,y,z]), ...right];
}

function body(b,m,taxi) {
  const rows = [];
  for (let i=0;i<=128;i++) {
    const z = (i-64)*2.36/64;
    const edge = Math.max(0,Math.abs(z)-1.76)/.6;
    const fender = Math.exp(-((Math.abs(z)-axle)**2)/.22);
    const w = .938 + .035*fender - .099*edge**2 - .117*edge**8;
    const shoulder = .941 - .045*z - (z>0 ? .107 : .057)*edge + .014*fender;
    const arch = Math.abs(Math.abs(z)-axle);
    const floor = arch < .404 ? .36 + Math.sqrt(.404**2-arch**2) : .207 + .047*edge;
    const mid = (floor+shoulder)/2;
    rows.push(profile(z,[
      [.28,shoulder+.028], [w*.74,shoulder+.015], [w*.88,shoulder+.019*fender],
      [w*.972,shoulder-.017], [w,shoulder-.067], [w*.993,mid+.035], [w*.978,mid],
      [w*.991,floor+.055], [w*.965,floor], [w*.78,floor-.012], [.58,.186],
    ]));
  }
  loft(b,rows,m.paint);
  b.box(1.44,.17,4.42,0,.235,0,m.trim);
  // Fastback roofline. The taxi has a taller rear compartment.
  const roof = [
    [-1.92,1.018,.776],[-1.76,1.075,.808],[-1.43,1.223,.83],[-1.12,1.362,.833],
    [-.78,1.452,.832],[-.44,1.492,.835],[-.16,1.495,.85],[.14,1.464,.854],
    [.37,1.402,.862],[.69,1.233,.861],[1.03,1.016,.846],[1.21,.891,.82],
  ].map(([z,y,w])=>[z,y+(taxi ? .145*Math.max(0,1-((z+.62)/1.44)**2) : 0),w]);
  const belt = z => .905-.05*z;
  const cabin = roof.map(([z,y,w])=>profile(z,[
    [.29,y], [.575,y-.014],[.656,y-.035],[.694,y-.062],
    [w-.036,belt(z)+(y-belt(z))*.28],[w,belt(z)],[w-.014,belt(z)-.053],[.52,belt(z)-.07],
  ]));
  loft(b,cabin,m.glass);
  for (const side of [-1,1]) {
    // Roof rails, window seals, pillars, door cuts and retracting handles.
    b.tube(roof.map(([z,y])=>[side*.676,y-.035,z]),.028,m.paint);
    b.tube(roof.slice(1,-1).map(([z,,w])=>[side*w,belt(z)+.014,z]),.014,m.alloy);
    for (const i of [2,5,9]) {
      const [z,y,w] = roof[i];
      b.tube([[side*w,belt(z),z+.08],[side*(w-.06),belt(z)+.175,z+.025],[side*.689,y-.045,z]],i===5?.039:.024,i===5?m.trim:m.paint);
    }
    for (const z of [-.99,-.37,.925]) {
      b.tube([[side*.857,belt(z),z],[side*.946,.891-.045*z,z],[side*.925,.54,z-.04],[side*.932,.256,z-.06]],.005,m.trim);
    }
    for (const z of [-.85,-.21]) b.box(.021,.032,.165,side*.94,.809-.042*z,z,m.trim);
    b.tube([[side*.87,.96,.82],[side*.99,1.01,.8]],.027,m.trim);
    b.ball(.3,side*1.028,1.036,.787,m.paint,{ scale:[.92,.39,.62] });
    b.ball(.24,side*1.046,1.036,.733,m.glass,{ scale:[.88,.4,.34] });
    b.box(.065,.066,2.02,side*.898,.207,0,m.trim);
    for (const z of [-axle,axle]) {
      const arch = [];
      for (let j=0;j<=24;j++) {
        const a = Math.PI*j/24;
        arch.push([side*(.948+.012*Math.sin(a)),.36+.397*Math.sin(a),z+.397*Math.cos(a)]);
      }
      b.tube(arch,.019,m.trim);
    }
    // Swept daylight running lights, main projectors and rear light blades.
    const reflect = points => points.map(([x,y,z])=>[x*side,y,z]);
    b.tube(reflect([[.412,.619,2.36],[.66,.644,2.352],[.803,.683,2.285],[.891,.744,2.106]]),.05,m.trim);
    b.tube(reflect([[.405,.652,2.386],[.663,.675,2.383],[.824,.713,2.301],[.906,.769,2.108]]),.015,m.head);
    b.ball(.096,side*.711,.646,2.364,m.head,{scale:[1.56,.54,.43]});
    b.tube(reflect([[.46,.819,-2.367],[.717,.84,-2.354],[.858,.862,-2.209],[.927,.882,-2.055]]),.052,m.trim);
    b.tube(reflect([[.465,.819,-2.406],[.737,.842,-2.395],[.902,.873,-2.218],[.943,.885,-2.055]]),.026,m.tail);
    b.tube(reflect([[.614,.352,-2.364],[.779,.36,-2.343],[.853,.384,-2.237]]),.016,m.tail);
    b.box(.03,.085,.18,side*.668,.222,-2.268,m.trim);
    for (let j=0;j<3;j++) b.box(.021,.106,.25,side*(.25+j*.105),.213,-2.22,m.trim);
  }
  b.box(1.29,.17,.046,0,.351,2.353,m.trim);
  for (let i=0;i<4;i++) b.box(1.22,.009,.015,0,.3+i*.032,2.381,m.alloy);
  b.box(1.54,.066,.153,0,.246,2.293,m.trim);
  b.box(1.55,.115,.14,0,.272,-2.302,m.trim);
  b.box(1.25,.08,.044,0,.822,-2.36,m.trim);
  b.box(1.28,.024,.034,0,.831,-2.386,m.tail);
  b.box(.55,.018,.022,0,1.084,-1.762,m.tail);
  b.box(.49,.219,.038,0,.571,-2.369,m.trim);
  b.plane(.438,.19,0,.571,-2.39,m.plate);
  b.tube([[-.785,.918,-2.248],[-.65,.98,-2.334],[0,.981,-2.364],[.65,.98,-2.334],[.785,.918,-2.248]],.023,m.paint);
  if (taxi) {
    // A lidar puck, panoramic camera crown and corner sensor pods.
    b.ball(.82,0,1.634,-.22,m.paint,{ scale:[1.2,.26,1.52] });
    b.cyl(.62,.72,.11,0,1.752,-.2,m.glass,{ tess:40 });
    b.cyl(.57,.65,.04,0,1.825,-.2,m.paint,{ tess:40 });
    b.cyl(.34,.39,.16,0,1.909,-.2,m.glass,{ tess:40 });
    b.cyl(.315,.36,.042,0,1.994,-.2,m.sensor);
    for (const x of [-.84,.84]) for (const z of [-1.65,1.65]) {
      b.ball(.31,x,.967-.053*z,z,m.paint,{ scale:[.78,.64,1.05] });
      b.cyl(.176,.204,.091,x,1.027-.053*z,z,m.glass);
    }
    for (const side of [-1,1]) b.box(.014,.062,1.86,.939*side,.436,0,m.sensor);
  }
}

function wheel(scene, m, x, z) {
  const b = new Builder(scene);
  const side = Math.sign(x);
  const axis = { rot:[0,0,Math.PI/2], tess:40 };
  b.cyl(.707,.707,.218,0,0,0,m.rubber,axis);
  b.cyl(.613,.613,.032,.118*side,0,0,m.rubber,axis);
  b.cyl(.537,.537,.033,.122*side,0,0,m.trim,axis);
  b.cyl(.423,.423,.018,.134*side,0,0,m.rotor,axis);
  b.cyl(.116,.116,.021,.153*side,0,0,m.trim,axis);
  b.torus(.516,.015,.147*side,0,0,m.alloy,axis);
  b.torus(.619,.068,.095*side,0,0,m.rubber,axis);
  for (let i=0;i<10;i++) {
    const a = Math.PI*i/5;
    b.box(.027,.209,.033,.15*side,.15*Math.cos(a),.15*Math.sin(a),m.alloy,{rot:[a+.21,0,0]});
    if (!(i%2)) b.cyl(.014,.014,.02,.165*side,.042*Math.cos(a),.042*Math.sin(a),m.alloy,axis);
  }
  const joint = new TransformNode('wheel',scene);
  joint.position.set(x,wheelRadius,z);
  const hub = new TransformNode('hub',scene);
  hub.parent = joint;
  b.finalize(null,hub);
  return { joint, hub, front:z>0 };
}

export function makeVehicle(scene,house,taxi = false) {
  const { pbr, rubber, glow } = house.materials;
  const plate = new DynamicTexture('registration',{width:512,height:224},scene,true);
  const ctx = plate.getContext();
  ctx.fillStyle = '#e4e5df';
  ctx.fillRect(0,0,512,224);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c73a31';
  ctx.font = 'italic bold 52px Georgia';
  ctx.fillText('San Venturo',256,56);
  ctx.fillStyle = '#162d4e';
  ctx.font = 'bold 117px monospace';
  ctx.fillText(taxi?'7BAY104':'8ROU360',256,178);
  plate.update(true);
  const m = {
    rubber,
    paint:pbr('clearcoat',{color:taxi?'#e8eeee':'#ae2334',metal:taxi?.22:.49,rough:.25,env:1.1}),
    glass:pbr('panorama',{color:'#162635',metal:.54,rough:.1,env:1.2}),
    trim:pbr('graphite',{color:'#17191b',metal:.3,rough:.39,env:1}),
    rotor:pbr('rotor',{color:'#6c6d6f',metal:.8,rough:.56,env:1}),
    alloy:pbr('brushed',{color:'#b9bdc2',metal:.76,rough:.28,env:1.2}),
    head:glow('projectors',new Color3(.77,.9,1),4),
    tail:glow('rear-lights',new Color3(1,.009,.008),1.7),
    sensor:taxi ? glow('sensor',new Color3(.02,.64,.76),1.1) : null,
    plate:unlit(scene,'registration',plate,.55),
  };
  m.paint.clearCoat.isEnabled = true;
  m.paint.clearCoat.roughness = .18;
  const root = new TransformNode(taxi?'cab':'ev',scene);
  const b = new Builder(scene);
  body(b,m,taxi);
  const bodyMeshes = b.finalize(null,root);
  const wheels = [];
  for (const x of [-.826,.826]) for (const z of [-axle,axle]) {
    const w = wheel(scene,m,x,z);
    w.joint.parent = root;
    wheels.push(w);
  }
  for (const mesh of root.getChildMeshes()) house.adopt(mesh,'garage');
  function park(value) {
    if (taxi) { root.setEnabled(!value); return; }
    // The sun shadow map covers the house. Avoid fitting it to kilometres
    // of driving distance when the sedan leaves the garage.
    for (const mesh of bodyMeshes) {
      if (value) house.shadow.addShadowCaster(mesh);
      else house.shadow.removeShadowCaster(mesh);
    }
    if (value) {
      root.position.set(CAR.x,0,CAR.z);
      root.rotation.set(0,Math.PI,0);
      animate(0,0,false,false);
    }
  }
  function animate(metres,steering,brake,lights) {
    for (const { hub,joint,front } of wheels) {
      hub.rotation.x += metres/wheelRadius;
      if (front) joint.rotation.y = steering;
    }
    m.tail.emissiveColor.set(brake?5:1.44,.006,.003);
    m.head.emissiveColor.set(.64,.83,1).scaleInPlace(lights?4.5:1.5);
  }
  park(true);
  return { root, animate, park };
}
