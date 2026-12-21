import { HOME, STOPS, distance } from './network.js';
import { Trip } from './trip.js';
import { CAMERAS, driveView } from './view.js';
import { navigationMap, miles, eta } from './navigation.js';
import './ride.css';

const $ = id => document.getElementById(id);
const modes = {
  manual: ['Start driving', 'Steer the electric fastback with A and D. Hold W to accelerate or S to brake and reverse.'],
  auto: ['Start self-driving', 'The electric fastback follows your route. Take the wheel at any time.'],
  waymo: ['Call a Nova Cab', 'Ride as a passenger in a simulated robotaxi. Free in-game pickup.'],
};
const keys = ['w','s','a','d','arrowup','arrowdown','arrowleft','arrowright',' '];
const cameraKeys = ['alpha','beta','radius','minZ','fov','lowerBetaLimit','upperBetaLimit',
  'lowerRadiusLimit','upperRadiusLimit'];

export function initDrive(stage,controls,house,bay,map) {
  const { scene,camera } = stage;
  const view = driveView(stage,house,bay);
  const held = new Set();
  const buttons = Array.from($('ride-modes').children);
  let previous, trip, drawMap, origin, originYaw;
  let phase = 'idle', mode = 'auto', paused, rate, cameraMode, age, nextMap;
  const openers = [$('drive-lobby'),$('btn-drive'),$('map-drive')];

  function change(next) {
    phase = next;
    age = nextMap = 0;
    held.clear();
    $('drive').dataset.phase = phase;
    $('ride-card').hidden = phase!=='plan';
    $('ride-hud').hidden = phase!=='travel';
    $('ride-status').hidden = phase==='plan' || phase==='travel';
    if (trip && phase !== 'idle') view.place(trip,0,cameraMode,phase,age);
  }

  function preview() {
    const stop = STOPS[Number($('ride-to').value)];
    trip = new Trip(bay.network,stop,mode,origin,originYaw);
    $('estimate').textContent = miles(trip.remaining)+' · About '+eta(trip.route.duration);
    $('ride-start').textContent = modes[mode][0];
    $('ride-copy').textContent = modes[mode][1];
    buttons.forEach(button => button.setAttribute('aria-pressed',button.dataset.mode===mode));
    view.select(trip.taxi);
    view.place(trip,0,cameraMode,phase,0);
    drawMap($('route-preview'),trip,true);
  }

  function plan(from) {
    origin = from?.at ?? HOME;
    originYaw = from ? trip.yaw : -Math.PI/4;
    if (from) mode = trip.taxi ? 'waymo' : trip.auto ? 'auto':'manual';
    $('ride-from').textContent = from?.name ?? "Uncle Ray's Garage, Beacon Hill";
    const to = $('ride-to');
    to.replaceChildren();
    STOPS.forEach((stop,i) => {
      if (distance(origin,stop.at) > 2) to.add(new Option(stop.name,i));
    });
    if (from && origin!==HOME) to.value = String(STOPS.length-1);
    change('plan');
    preview();
    to.focus({preventScroll:true});
  }

  function open(button) {
    if (previous || stage.transition || (stage.mode==='lobby' && $('join').disabled) ||
        !$('theater').hidden || document.body.classList.contains('tv-theater')) return;
    if (stage.mode==='map') {
      map.close();
      button = stage.mode==='room' ? $('btn-drive') : $('drive-lobby');
    }
    previous = { button, mode:stage.mode, enabled:controls.enabled, target:camera.target.clone(),
      offset:camera.targetScreenOffset.clone(), params:Object.fromEntries(cameraKeys.map(k=>[k,camera[k]])) };
    controls.enabled = false;
    controls.held.clear();
    controls.destination = null;
    stage.mode = 'drive';
    camera.detachControl();
    camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
    Object.assign(camera,{ lowerBetaLimit:.02,upperBetaLimit:2.35,lowerRadiusLimit:.1,upperRadiusLimit:100,minZ:.14 });
    document.body.classList.add('driving');
    $('lobby').inert = $('hud').inert = true;
    $('drive').hidden = false;
    $('drive-exit').textContent = previous.mode==='lobby'?'Back to lobby':"Back to Ray's";
    drawMap ??= navigationMap(bay.network,bay.land);
    cameraMode = 0;
    plan();
  }

  function close() {
    if (!previous) return;
    const { button,mode,enabled,target,offset,params } = previous;
    previous = trip = null;
    view.reset();
    change('idle');
    Object.assign(camera,params);
    camera.target.copyFrom(target);
    camera.targetScreenOffset.copyFrom(offset);
    if (mode==='room') camera.attachControl(true);
    controls.enabled = enabled;
    stage.mode = mode;
    document.body.classList.remove('driving');
    $('lobby').inert = $('hud').inert = false;
    $('drive').hidden = true;
    (mode==='room' ? $('stage') : button).focus({preventScroll:true});
  }

  function status(title,heading,message,action,callback) {
    $('ride-state').textContent = title;
    $('ride-heading').textContent = heading;
    $('ride-message').textContent = message;
    $('ride-next').textContent = action;
    $('ride-next').onclick = callback;
  }
  function start() {
    if (mode!=='waymo') return depart();
    change('pickup');
    status('Nova Cab · In-game ride','On the way', 'Your robotaxi is pulling up to the pickup point.',
      'Cancel pickup',() => { change('plan'); preview(); });
  }
  function board() {
    change('board');
    status('Nova Cab · In-game ride','Your ride is here', 'Next stop · '+trip.stop.name,'Get in',depart);
    $('ride-next').focus({preventScroll:true});
  }
  function depart() {
    change('travel');
    paused = false;
    $('drive-pause').textContent = 'Pause';
    $('drive-camera').textContent = CAMERAS[cameraMode];
    $('drive-map').setAttribute('aria-pressed','false');
    $('drive-auto').hidden = trip.taxi;
    $('drive-taxi').hidden = !trip.taxi;
    $('dest-name').textContent = trip.stop.name;
    updateMode();
    hud();
    $('stage').focus({preventScroll:true});
  }
  function arrive() {
    change('arrived');
    status('Arrived · '+miles(trip.odometer),trip.stop.name,"Choose another destination or head back to Uncle Ray's.",
      'Plan another ride',()=>plan(trip.stop));
    $('ride-next').focus({preventScroll:true});
  }
  function updateMode() {
    rate = 1;
    $('drive-rate').textContent = '1×';
    $('drive-rate').hidden = !trip.auto;
    $('drive-auto').setAttribute('aria-pressed',trip.auto);
    $('drive-auto').textContent = trip.auto ? 'Take over' : 'Self-driving';
    $('pedals').hidden = trip.auto;
    $('drive').classList.toggle('manual',!trip.auto);
    nextMap = 0;
  }
  function toggleAuto() {
    trip.setAuto(!trip.auto);
    updateMode();
  }
  function pause(value) {
    paused = value;
    held.clear();
    $('drive-pause').textContent = paused ? 'Resume':'Pause';
    nextMap = 0;
  }
  function switchView() {
    cameraMode = (cameraMode+1)%CAMERAS.length;
    $('drive-camera').textContent = CAMERAS[cameraMode];
  }
  function hud() {
    const turn = trip.turn;
    const metres = turn ? turn.d-trip.progress : trip.remaining;
    const away = metres<160 ? Math.max(0,Math.round(metres*3.28084/10)*10)+' ft' : miles(metres);
    $('direction').textContent = !turn ? '◎' : turn.right?'↱':'↰';
    $('next-turn').textContent = away+' · '+(turn ? turn.name:trip.stop.name);
    $('current-street').textContent = trip.street;
    $('mph').textContent = Math.round(Math.abs(trip.speed)*2.23694);
    const full = $('drive-map').getAttribute('aria-pressed')==='true';
    drawMap($('navigation'),trip,full);
    $('remaining').textContent = miles(trip.remaining)+' left';
    let hint;
    if (paused) hint = 'Paused';
    else if (trip.curb) hint = 'Curb · Reverse to get back on the road';
    else if (trip.auto) hint = trip.taxi ? 'Passenger · Nova Cab simulation':'Self-driving on';
    else hint = matchMedia('(pointer:coarse)').matches?'Manual drive':'W / S  Gas & brake   ·   A / D  Steer   ·   F  Self-driving';
    $('drive-hint').textContent = hint;
  }
  const down = (a,b) => held.has(a)||held.has(b) ? 1 : 0;
  scene.onBeforeRenderObservable.add(()=>{
    if (!previous) return;
    const dt = Math.min(.1,stage.engine.getDeltaTime()/1000);
    age += dt;
    if (phase==='pickup' && age>=3.8) board();
    if (phase==='travel') {
      if (!paused) {
        const input = { pedal:down('w','arrowup')-down('s','arrowdown'),
          steer:down('d','arrowright')-down('a','arrowleft'),brake:held.has(' ') };
        const auto = trip.auto;
        if (!trip.taxi && (input.pedal||input.steer||input.brake)) rate = 1;
        trip.update(dt*rate,input);
        if (trip.auto!==auto) updateMode();
        if (trip.arrived) return arrive();
      }
      nextMap -= dt;
      if (nextMap<=0) { hud(); nextMap=.095; }
    }
    view.place(trip,dt,cameraMode,phase,age);
  });

  for (const button of openers) {
    button.hidden = false;
    button.onclick = ()=>open(button);
  }
  buttons.forEach(button=>button.onclick=()=>{ mode = button.dataset.mode; preview(); });
  $('ride-to').onchange = preview;
  $('ride-start').onclick = start;
  $('drive-exit').onclick = close;
  $('drive-auto').onclick = toggleAuto;
  $('drive-camera').onclick = switchView;
  $('drive-pause').onclick = ()=>pause(!paused);
  $('drive-rate').onclick = ()=>{
    rate = rate===4 ? 1 : rate*2;
    $('drive-rate').textContent = rate+'×';
  };
  $('drive-map').onclick = ()=>{
    const button = $('drive-map');
    button.setAttribute('aria-pressed',button.getAttribute('aria-pressed')!=='true');
    nextMap = 0;
  };
  for (const button of $('pedals').querySelectorAll('button')) {
    const key = button.dataset.control;
    button.onpointerdown = event=>{
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.add(key);
    };
    button.onlostpointercapture = button.onpointerup = button.onpointercancel = ()=>held.delete(key);
    button.oncontextmenu = event=>event.preventDefault();
  }
  window.addEventListener('keydown',event=>{
    if (event.metaKey||event.altKey||event.ctrlKey||event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    if (!previous) {
      if (key==='r'&&!event.repeat) open(openers[stage.mode==='lobby'?0:1]);
      return;
    }
    event.stopPropagation();
    if (key==='escape') { event.preventDefault(); close(); return; }
    if (phase!=='travel') return;
    if (keys.includes(key)) {
      event.preventDefault();
      if (!paused && !trip.taxi) held.add(key);
    } else if (!event.repeat) {
      if (key==='p') pause(!paused);
      if (key==='c') switchView();
      if (key==='f'&&!trip.taxi) toggleAuto();
    }
  },true);
  window.addEventListener('keyup',event=>held.delete(event.key.toLowerCase()));
  window.addEventListener('blur',()=>{
    held.clear();
    if (phase==='travel') pause(true);
  });
  return { get trip(){return trip;}, get phase(){return phase;} };
}
