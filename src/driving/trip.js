import { HOME, along, clamp, delta, distance, navigator } from './network.js';

const approach = (v, target, amount) => v + clamp(target-v,-amount,amount);
const STEP = 1/90;

/** One local trip. Input, physics and route following do not depend on
 * Babylon, frame rate, wall clock or a connection to the multiplayer room. */
export class Trip {
  constructor(network, stop, mode, p = HOME, yaw = -Math.PI/4) {
    this.network = network;
    this.stop = stop;
    this.taxi = mode === 'waymo';
    this.auto = mode !== 'manual';
    this.p = p;
    this.yaw = yaw;
    this.speed = this.steer = this.odometer = this.brake = this.remainder = 0;
    this.arrived = this.curb = false;
    this.nav = navigator(network,stop);
    this.plan();
  }

  plan() {
    this.route = this.nav.route(this.p,this.yaw);
    this.progress = this.reroute = 0;
    this.cursor = 0;
    this.turn = this.route.turns[0];
  }

  setAuto(value) {
    if (this.taxi || this.arrived || value === this.auto) return;
    this.auto = value;
    if (value) {
      this.speed = Math.max(0,this.speed);
      this.plan();
    }
  }

  get remaining() { return Math.max(0,this.route.length-this.progress); }
  get street() { return this.network.nearest(this.p,this.yaw)?.link.name ?? ''; }

  update(dt, input = {}) {
    if (this.arrived) return;
    if (this.auto && !this.taxi && (input.pedal || input.steer || input.brake)) this.setAuto(false);
    this.remainder += dt;
    while (this.remainder >= STEP && !this.arrived) {
      this.remainder -= STEP;
      const old = this.p;
      const prior = this.speed;
      if (this.auto) this.follow(STEP);
      else this.drive(STEP,input);
      this.odometer += distance(old,this.p);
      this.nav.visit(this.p);
      this.brake = (this.speed-prior)/STEP < -1 || !!input.brake;
      this.turn = this.route.turns.find(t => t.d >= this.progress-1);
      if (this.remaining <= (this.auto ? .1 : 5) && distance(this.p,this.stop.at) < 5) {
        this.arrived = this.brake = true;
        this.speed = 0;
      }
    }
  }

  follow(dt) {
    const target = along(this.route,this.progress);
    // Bleed speed before a tight bend and allow time to turn around if
    // self-driving was engaged while facing away from the route.
    const error = delta(this.yaw,target.yaw);
    const speed = Math.abs(error) > .95 ? 0 : Math.max(.6,target.speed);
    this.speed = approach(this.speed,speed,dt*(this.speed > speed ? 4.8 : 3.7));
    this.progress = Math.min(this.route.length,this.progress+this.speed*dt);
    const at = along(this.route,this.progress);
    this.p = at.p;
    this.yaw += clamp(delta(this.yaw,at.yaw),-1.9*dt,1.9*dt);
    this.steer = clamp(error*4,-.58,.58);
    this.curb = false;
  }

  drive(dt,{ pedal = 0, steer = 0, brake = false }) {
    const limit = .59/(1+Math.abs(this.speed)*.085);
    this.steer = approach(this.steer,steer*limit,dt*(steer ? 1.9 : 2.7));
    const slowing = pedal*this.speed < 0;
    const demand = brake ? 0 : pedal > 0 ? 21 : pedal < 0 ? -5.5 : 0;
    const accel = brake ? 12 : slowing ? 9 : pedal ? 5.5 : 1.6;
    this.speed = approach(this.speed,demand,dt*accel);
    this.yaw += this.speed*Math.tan(this.steer)/2.84*dt;
    const candidate = [this.p[0]+Math.sin(this.yaw)*this.speed*dt, this.p[1]+Math.cos(this.yaw)*this.speed*dt];
    const hit = this.network.nearest(candidate,null,true);
    // A soft curb stops forward travel. A little slip parallel to the curb
    // lets players steer clear, or they can simply reverse.
    this.curb = !hit || hit.clearance < 1.12;
    if (this.curb) {
      if (hit && hit.dist > .01) {
        const side = (hit.link.width-1.12)/hit.dist;
        const slide = candidate.map((x,k) => hit.point[k]+(x-hit.point[k])*side);
        if (distance(slide,this.p) <= Math.abs(this.speed*dt)+.001) this.p = slide;
      }
      this.speed = approach(this.speed,0,dt*24);
    } else this.p = candidate;

    const samples = this.route.samples;
    let nearest = Infinity;
    const last = Math.min(samples.length-1,this.cursor+20);
    for (let i=Math.max(0,this.cursor-14);i<=last;i++) {
      const d = distance(this.p,samples[i].p);
      if (d < nearest) { nearest = d; this.cursor = i; }
    }
    this.progress = samples[this.cursor].d;
    this.reroute -= dt;
    if (nearest > 6 && this.reroute <= 0) {
      this.plan();
      this.reroute = 1.25;
    }
  }
}
