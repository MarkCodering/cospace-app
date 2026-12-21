// The distant city has one sun and a sky fill. The house's spotlights,
// shadow pass and short-range exponential fog never need to process it.
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SITE, EAST_M, NORTH_M } from './projection.js';

const vertex = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
uniform mat4 worldViewProjection;
varying vec3 vPosition;
varying vec3 vNormal;
#ifdef CITY
attribute vec2 uv;
attribute vec4 color;
varying vec2 vUV;
varying vec4 vFacade;
#endif
void main() {
  vPosition = position;
  vNormal = normal;
  #ifdef CITY
    vUV = uv;
    vFacade = color;
  #endif
  gl_Position = worldViewProjection * vec4(position, 1.);
}`;

const common = `
precision highp float;
varying vec3 vPosition;
varying vec3 vNormal;
uniform vec3 eye;
uniform vec3 sun;
uniform vec3 sunColor;
uniform vec3 haze;
uniform vec3 sky;
uniform float daylight;
uniform float dusk;
uniform float windows;
uniform float time;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec3 atmosphere(vec3 col, vec3 delta) {
  float dist = length(delta);
  float forward = pow(max(0., dot(normalize(delta),sun)), 6.);
  vec3 air = haze + sunColor * forward * .24;
  float t = 1. - exp(-dist * mix(.000096, .000129, daylight));
  return mix(col, air, t);
}

vec3 lit(vec3 surface, vec3 n) {
  float direct = max(0., dot(n,sun));
  float ambient = (.58 + .35 * n.y) * daylight;
  vec3 bounce = mix(vec3(.028,.042,.085), vec3(.67,.80,1.), daylight);
  return surface * (bounce * (.34 + ambient) + sunColor * direct * .89);
}`;

const terrain = `
uniform sampler2D aerial;
uniform sampler2D streets;
uniform sampler2D town;
uniform sampler2D pavement;
uniform vec3 parcel;
uniform vec4 vehicle;
uniform float braking;
void main() {
  vec3 delta = vPosition - eye;
  // Undo the site's rotation to register the aerial and road layers.
  vec2 en = mat2(${Math.cos(SITE.bearing)}, ${-Math.sin(SITE.bearing)}, ${Math.sin(SITE.bearing)}, ${Math.cos(SITE.bearing)}) * vPosition.xz;
  vec2 ll = vec2(${SITE.lon},${SITE.lat}) + en / vec2(${EAST_M}.0, ${NORTH_M}.0);
  vec2 uv = (ll - vec2(-122.57,37.64)) / vec2(.34,.34);
  vec2 sf = (ll - vec2(-122.45,37.7529974)) / vec2(.08,.0670052);
  vec3 albedo = texture2D(aerial, uv).rgb;
  float regional = 1. - smoothstep(.465,.498,max(abs(uv.x-.5),abs(uv.y-.5)));
  albedo = mix(vec3(.32,.39,.29), albedo, regional);
  float blend = 1. - smoothstep(.468,.5,max(abs(sf.x-.5),abs(sf.y-.5)));
  albedo = mix(albedo, texture2D(town,sf).rgb,blend);
  vec2 network = texture2D(streets, en / 24576. + .5).rg;
  float local = smoothstep(26.,90.,length(en));
  albedo = mix(vec3(.23,.31,.17), albedo, local);
  albedo *= 1. - network.r * .31;
  vec2 tile = (en-parcel.xy)/parcel.z;
  vec4 road = texture2D(pavement,tile+.5);
  float nearRoad = (1.-smoothstep(.40,.49,max(abs(tile.x),abs(tile.y))))*road.a;
  float close = 1.-smoothstep(25.,100.,length(delta));
  float grit = hash(floor(en*46.))-.5;
  float mottling = hash(floor(en*6.))-.5;
  vec3 asphalt = road.rgb+vec3(.018,.008,0.);
  asphalt += close*(grit*.075+mottling*.045);
  vec2 joint = smoothstep(.466,.493,abs(fract(en*.49)-.5));
  asphalt *= 1.-max(joint.x,joint.y)*.17*close*smoothstep(.51,.66,road.g);
  albedo = mix(albedo,asphalt,nearRoad);
  vec3 col = lit(pow(albedo,vec3(2.2)),normalize(vNormal));
  // Lit streets and widely scattered windows in the neighbouring towns.
  vec2 cell = floor(en / 14.);
  float settlement = smoothstep(.33,.67,albedo.r) * smoothstep(.26,.62,albedo.b);
  float lights = settlement * smoothstep(.73,.97, hash(cell));
  float traffic = network.g * (.24 + .76 * hash(cell));
  col += windows * vec3(1.,.49,.18) * (.62 * lights + traffic) * local * (1.-nearRoad);
  col += windows * nearRoad * (albedo*.082+vec3(.004,.006,.012));
  if (dot(vehicle.zw,vehicle.zw) > .1) {
    vec2 rel = en-vehicle.xy;
    float forward = dot(rel,vehicle.zw);
    float side = abs(dot(rel,vec2(vehicle.w,-vehicle.z)));
    vec2 edge = max(vec2(0.),vec2(side-.8,abs(forward)-1.96));
    col *= .22+.78*smoothstep(.02,.78,length(edge));
    float beam = (1.-smoothstep(3.,32.,forward))*smoothstep(1.9,4.,forward);
    float cone = 1.-smoothstep(.14,.46,abs(side-.7)/max(.5,forward));
    float back = smoothstep(2.,2.5,-forward)*(1.-smoothstep(2.5,4.6,-forward));
    col += windows*albedo*(beam*cone*vec3(.92,.97,1.12)
      +back*(1.-smoothstep(.1,1.,abs(side-.62)))*vec3(.46+.65*braking,.001,0.));
  }
  gl_FragColor = vec4(atmosphere(col,delta),1.);
}`;

const facade = `
varying vec2 vUV;
varying vec4 vFacade;
void main() {
  vec3 n = normalize(vNormal);
  vec3 delta = vPosition - eye;
  vec3 surface = vFacade.rgb * vFacade.rgb;
  float kind = floor(vFacade.a);
  float seed = fract(vFacade.a);
  vec3 col = lit(surface, n);
  if (kind == 1. || kind == 2.) {
    bool tower = kind == 2.;
    vec2 cells = vUV / (tower ? vec2(2.5,3.85) : vec2(3.2,3.15));
    vec2 pixel = max(fwidth(cells), vec2(.002));
    vec2 grid = floor(cells);
    vec2 frame = abs(fract(cells) - .5);
    vec2 width = tower ? vec2(.435,.34) : vec2(.245,.28);
    vec2 opening = 1. - smoothstep(width - pixel*.48, width + pixel*.48, frame);
    float detail = 1. - smoothstep(.42,1.4,max(pixel.x,pixel.y));
    float glazing = mix(4.*width.x*width.y, opening.x*opening.y, detail);
    float pane = hash(grid + seed * 815.);
    float band = hash(vec2(grid.y,seed * 96.));
    vec3 r = reflect(normalize(delta),n);
    float glint = pow(max(0.,dot(r, sun)), 52.);
    float horizon = smoothstep(-.10,.29,r.y + .025 * (pane-.5));
    vec3 reflected = mix(haze*.27,sky,horizon) * (.29 + .5*seed + .19*band);
    vec3 glass = reflected * (tower ? .74 : .32) + sunColor * glint * .8;
    vec3 warm = mix(vec3(1.,.51,.19),vec3(1.,.85,.60),hash(grid+13.37));
    float occupied = smoothstep(.66,.78, pane*.62 + band*.38);
    glass += warm * occupied * windows * (1.2 + 1.8 * band);
    col = mix(col,glass,glazing);
    col *= .66 + .34 * smoothstep(-.4,11.,vUV.y);
  } else if (kind == 3.) {
    // Beacons, bridge lamps and the Ferry Building clock.
    col = surface * (.8 + 4.2 * windows);
  } else if (vFacade.a == .5) {
    // Gravel roof membranes with seams, skylights and mechanical equipment.
    vec2 q = vUV / 6.;
    float unit = hash(floor(q));
    vec2 r = abs(fract(q)-.5);
    col *= (.82 + .3*unit) * (unit > .82 && max(r.x,r.y)<.28 ? 1.55 : 1.);
  }
  gl_FragColor = vec4(atmosphere(col,delta),1.);
}`;

const water = `
void main(){
  vec3 delta = vPosition-eye;
  vec3 v = normalize(-delta);
  vec2 p = vPosition.xz * .043;
  float wind = sin(p.y*1.14 + .6*sin(p.x*.7) + time*.47)
    + .61*sin(p.y*2.8 + p.x*.44 - time*.61)
    + .47*sin(p.x*1.37 - p.y*3.56 + time*.48);
  float small = sin(p.x*2.4 + p.y*5.3 + wind - time*.8);
  vec3 n = normalize(vec3(.019*small,1.,.035*wind));
  float fresnel = pow(1.-clamp(dot(n,v),0.,1.),4.);
  vec3 color = mix(vec3(.002,.009,.023),vec3(.027,.157,.198),daylight);
  vec3 reflected = mix(haze, sky, clamp(v.y*1.45,0.,1.));
  color = mix(color,reflected,.10+.54*fresnel);
  color *= 1. + wind*.038 + small*.029;
  vec3 r = reflect(-v,n);
  color += sunColor * (2.7*pow(max(0.,dot(r,sun)),380.) + .32*pow(max(0.,dot(r,sun)),12.));
  gl_FragColor = vec4(atmosphere(color,delta),1.);
}`;

export function makeBayShaders(scene) {
  const make = (name, fragment, samplers = [], city = false) => {
    const shader = new ShaderMaterial('bay-' + name, scene, {
      vertexSource: vertex, fragmentSource: common + fragment,
    }, {
      attributes: city ? ['position','normal','uv','color'] : ['position','normal'],
      uniforms: ['worldViewProjection','eye','sun','sunColor','haze','sky','daylight','dusk','windows','time',
        'vehicle','parcel','braking'],
      defines: city ? ['#define CITY'] : [], samplers,
    });
    shader.backFaceCulling = !city;
    return shader;
  };
  const ground = make('ground', terrain, ['aerial','town','streets','pavement']);
  const city = make('city', facade, [], true);
  const sea = make('water', water);
  const materials = [ground, city, sea];
  const light = new Vector3(), air = new Vector3(), sun = new Vector3(), zenith = new Vector3();

  function update(look, time) {
    const daylight = Math.max(0,Math.min(1,(look.alt + 9) / 18));
    const dusk = Math.max(0,1-Math.abs(look.alt+1)/11);
    light.set(...look.lightColor).scaleInPlace(look.lightI * .52);
    sun.set(...look.lightDir).scaleInPlace(-1).normalize();
    air.set(...look.horizon.map(v => v ** 2.2));
    zenith.set(...look.zenith.map(v => v ** 2.2));
    for (const mat of materials) {
      mat.setVector3('eye',scene.activeCamera.position);
      mat.setVector3('sun',sun);
      mat.setVector3('sunColor',light);
      mat.setVector3('haze',air);
      mat.setVector3('sky',zenith);
      mat.setFloat('daylight',daylight);
      mat.setFloat('dusk',dusk);
      mat.setFloat('windows',look.town);
      mat.setFloat('time',time);
    }
  }
  return { ground, sea, city, update };
}
