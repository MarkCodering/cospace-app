import { SITE, local } from '../scene/bay/projection.js';
import { makeVehicle } from '../scene/vehicle.js';
import { delta, clamp } from './network.js';

export const CAMERAS = ['Chase', 'Hood', 'Overhead'];

export function driveView(stage,house,bay) {
  const { camera,scene } = stage;
  const { height } = bay.land;
  let taxi = null, car = null, chaseYaw, slope, side, last;

  function select(cab) {
    const next = cab ? (taxi ??= makeVehicle(scene,house,true)) : house.vehicle;
    if (next === car) return;
    car?.park(true);
    car = next;
    car.park(false);
    last = 0;
  }

  function focus(x,y,z, yaw, pitch,radius) {
    camera.target.set(x,y,z);
    camera.alpha = -Math.PI/2-yaw;
    camera.beta = Math.PI/2-pitch;
    camera.radius = radius;
  }

  function place(trip, dt, view, phase, age) {
    const { root } = car;
    const snap = dt === 0;
    let [east,north] = trip.p;
    let bearing = trip.yaw, roll = trip.odometer-last;
    last = trip.odometer;
    const atHome = Math.hypot(east,north)<18;
    if (phase==='pickup' && atHome) {
      const t = clamp(age/3.8,0,1);
      const angle = Math.PI*.5*(2*t-t*t);
      const x = 7.4+4.974*Math.sin(angle), z = -8.84+3.18*Math.cos(angle);
      east = (z-x)*Math.SQRT1_2;
      north = (-x-z)*Math.SQRT1_2;
      bearing = trip.yaw-Math.PI/2+angle;
      roll = dt*3.45*(1-t);
    }
    const ux = Math.sin(bearing), uz = Math.cos(bearing);
    const yaw = bearing-SITE.bearing;
    const h = (f,r) => atHome ? 0 : height(east+ux*f+uz*r,north+uz*f-ux*r);
    const front = h(1.42,0), back = h(-1.42,0);
    const tilt = Math.atan2(front-back,2.84), bank = Math.atan2(h(0,.81)-h(0,-.81),1.62);
    const rate = snap ? 1 : 1-Math.exp(-dt*17);
    slope = (slope ?? tilt) + (tilt-(slope ?? tilt))*rate;
    side = (side ?? bank) + (bank-(side ?? bank))*rate;
    const [x,y,z] = local(east,(front+back)*.5+.015,north);
    root.position.set(x,y,z);
    root.rotation.set(-slope,yaw,side);
    car.animate(roll*Math.sign(trip.speed || 1),trip.steer,trip.brake,true);
    bay.street([east,north],bearing,trip.brake);

    const portrait = innerHeight>innerWidth;
    camera.targetScreenOffset.set(0,0);
    if (phase!=='travel') {
      const preview = phase==='plan';
      const orbit = preview ? 2.40 : -.72;
      const distance = portrait ? Math.max(6.1,4.92*innerHeight/innerWidth) : 6.65;
      camera.fov = portrait ? .97 : .79;
      focus(x,y+.82,z,yaw+orbit,.15,distance);
      if (preview && innerWidth>730) camera.targetScreenOffset.x = Math.min(2, 175*distance/innerHeight);
      else camera.targetScreenOffset.y = distance*(preview ? .255:.115);
      chaseYaw = yaw;
      return;
    }

    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (snap || chaseYaw==null) chaseYaw = yaw;
    chaseYaw += delta(chaseYaw,yaw)*(1-Math.exp(-dt*9));
    camera.fov = (portrait ? 1.04 : .91) + Math.abs(trip.speed)*.0025;
    if (view===1) {
      const r = 7;
      const pitch = .077-slope*.83;
      const d = r*Math.cos(pitch)+.71;
      focus(x+dx*d,y+1.48+.71*slope-r*Math.sin(pitch),z+dz*d,yaw,pitch,r);
    } else if (view===2) {
      focus(x+dx*6,y,z+dz*6,chaseYaw,1.19,portrait?47:36);
    } else {
      const r = (portrait ? 8.6 : 6.92)+Math.abs(trip.speed)*.039;
      focus(x+dx*.9,y+1.12,z+dz*.9,chaseYaw,.273-slope*.84,r);
      camera.targetScreenOffset.y = portrait ? -.02*r : -.056*r;
    }
  }

  function reset() {
    car?.park(true);
    car = null;
    chaseYaw = slope = side = null;
    bay.street([0,0]);
  }
  return { select, place, reset };
}
