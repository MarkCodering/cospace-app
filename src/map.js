// An orbit view of the same scene. It never teleports the avatar or changes
// the host's clock. Leaving restores even an in-progress seat camera glide.
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { at, SITE } from './scene/bay/projection.js';

const VIEWS = [
  ['Downtown', [-122.401,37.7932,54], [-122.3736,37.7976,1020]],
  ['Oakline Span', [-122.3777,37.7984,48], [-122.3624,37.784,550]],
  ['Golden Span', [-122.4795,37.8198,92], [-122.458,37.827,505]],
  ['The bay', [-122.412,37.812,10], [-122.405,37.748,8980]],
];

const LABELS = [
  ["Uncle Ray's Garage", SITE.lon, SITE.lat, SITE.elevation + 7],
  ['The Golden Span', -122.4795,37.8198,106],
  ['The Oakline Span', -122.3778,37.7982,87],
  ['The Unicorn Tower', -122.39691,37.78979,331],
  ['The Spire', -122.402775,37.79518,265],
  ['Ferry Hall', -122.39349,37.79553,75],
  ['Fogwatch Island', -122.423,37.827,42],
  ['Tidewater Island', -122.3705,37.824,10],
  ['Lookout Island', -122.432,37.86,225],
  ['Oakline', -122.272,37.804,75],
  ['Redwood Commons', -122.478,37.769,75],
];

const $ = (id) => document.getElementById(id);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export function initMap(stage, controls) {
  const { camera, scene } = stage;
  const panel = $('map');
  const openers = [$('map-lobby'), $('btn-map')];
  let previous = null;
  let activeView = 0;
  let flight = null;
  const presets = VIEWS.map(([name], i) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.addEventListener('click', () => show(i));
    $('map-views').append(button);
    return button;
  });
  const labels = LABELS.map(([text, ...point]) => {
    const node = document.createElement('span');
    node.textContent = text;
    $('map-labels').append(node);
    return { node, point: Vector3.FromArray(at(...point)) };
  });
  const stop = () => {
    camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
    camera.inertialPanningX = camera.inertialPanningY = 0;
  };

  function show(index, snap = false) {
    activeView = index;
    stop();
    presets.forEach((button, i) => button.setAttribute('aria-pressed', i === index));
    const [, target, from] = VIEWS[index];
    const center = Vector3.FromArray(at(...target));
    const arm = Vector3.FromArray(at(...from)).subtract(center);
    const radius = Math.min(camera.upperRadiusLimit, arm.length() * Math.max(1, Math.min(1.65, innerHeight / innerWidth)));
    const alpha = Math.atan2(arm.z, arm.x);
    const delta = alpha - camera.alpha;
    flight = {
      start: stage.time,
      duration: snap || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1.1,
      from: camera.target.clone(), center, alpha: camera.alpha, turn: Math.atan2(Math.sin(delta), Math.cos(delta)),
      beta: camera.beta, tilt: Math.acos(arm.y / arm.length()), distance: camera.radius, radius,
    };
    if (!flight.duration) updateCamera();
  }

  function updateCamera() {
    if (flight) {
      const f = flight;
      const t = f.duration ? Math.min(1, (stage.time - f.start) / f.duration) : 1;
      const s = t*t*(3-2*t);
      Vector3.LerpToRef(f.from, f.center, s, camera.target);
      camera.alpha = f.alpha + f.turn * s;
      camera.beta = f.beta + (f.tilt - f.beta) * s;
      // Pull up over the city while crossing from one viewpoint to another.
      camera.radius = f.distance + (f.radius - f.distance)*s + Math.sin(s*Math.PI) * Vector3.Distance(f.from, f.center) * .46;
      if (t >= 1) flight = null;
    }
    camera.panningSensibility = Math.max(.04, 840 / camera.radius);
    camera.target.x = clamp(camera.target.x, -7500, 7500);
    camera.target.z = clamp(camera.target.z, -8500, 7000);
    camera.target.y = clamp(camera.target.y, -78, 60);
  }

  // Keep pins away from the controls and suppress overlapping labels.
  scene.onAfterRenderObservable.add(() => {
    if (!previous || $('map-labels').hidden) return;
    const viewport = camera.viewport.toGlobal(innerWidth, innerHeight);
    const placed = [];
    for (const { node, point } of labels) {
      const { x, y, z } = Vector3.Project(point, Matrix.IdentityReadOnly, scene.getTransformMatrix(), viewport);
      const half = node.textContent.length * 3.5 + 15;
      const show = z > 0 && z < 1 && x > half + 14 && x < innerWidth - half - 16 && y > 136 && y < innerHeight - 104
        && !(x > innerWidth - 80 - half && Math.abs(y - innerHeight / 2) < 130)
        && placed.every(r => Math.abs(r.x-x) > r.half + half || Math.abs(r.y-y) > 66);
      node.hidden = !show;
      if (show) {
        node.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`;
        placed.push({ x, y, half });
      }
    }
    $('map-north').style.transform = `rotate(${camera.alpha + Math.PI / 2 - SITE.bearing}rad)`;
  });

  const params = ['alpha','beta','radius','lowerRadiusLimit','upperRadiusLimit','lowerBetaLimit','upperBetaLimit',
    'minZ','fov','panningSensibility','angularSensibilityX','angularSensibilityY','wheelDeltaPercentage','pinchDeltaPercentage'];
  function open(button) {
    if (previous || stage.mode === 'drive' || stage.transition || (stage.mode === 'lobby' && $('join').disabled) ||
        document.body.classList.contains('tv-theater') || !$('theater').hidden) return;
    previous = { button, mode: stage.mode, enabled: controls.enabled, target: camera.target.clone(),
      offset: camera.targetScreenOffset.clone(), params: Object.fromEntries(params.map(k => [k,camera[k]])) };
    stage.mode = 'map';
    controls.enabled = false;
    controls.held.clear();
    controls.destination = null;
    if (previous.mode === 'lobby') camera.attachControl(true);
    camera.targetScreenOffset.set(0,0);
    Object.assign(camera, { lowerRadiusLimit: 720, upperRadiusLimit: 15200, lowerBetaLimit: .055,
      upperBetaLimit: 1.4, minZ: 3, fov: .83, angularSensibilityX: 1040, angularSensibilityY: 1100,
      wheelDeltaPercentage: .025, pinchDeltaPercentage: .006 });
    document.body.classList.add('mapping');
    $('lobby').inert = $('hud').inert = true;
    panel.hidden = false;
    $('map-close').textContent = previous.mode === 'lobby' ? 'Back to lobby' : "Back to Ray's";
    show(0, true);
    $('map-close').focus({ preventScroll: true });
  }

  function close() {
    if (!previous) return;
    const { button, mode, enabled, target, offset, params } = previous;
    previous = flight = null;
    stop();
    if (mode === 'lobby') camera.detachControl();
    Object.assign(camera, params);
    camera.target.copyFrom(target);
    camera.targetScreenOffset.copyFrom(offset);
    stage.mode = mode;
    controls.enabled = enabled;
    document.body.classList.remove('mapping');
    $('lobby').inert = $('hud').inert = false;
    panel.hidden = true;
    (mode === 'room' ? $('stage') : button).focus({ preventScroll: true });
  }

  scene.onBeforeRenderObservable.add(() => { if (previous) updateCamera(); });
  const zoom = (k) => {
    flight = null;
    camera.inertialRadiusOffset = 0;
    camera.radius = clamp(camera.radius * k, camera.lowerRadiusLimit, camera.upperRadiusLimit);
  };
  $('map-zoom-in').onclick = () => zoom(.74);
  $('map-zoom-out').onclick = () => zoom(1/.74);
  $('map-reset').onclick = () => show(activeView);
  $('map-close').onclick = close;
  $('map-pins').onclick = () => {
    $('map-labels').hidden = !$('map-labels').hidden;
    $('map-pins').setAttribute('aria-pressed', !$('map-labels').hidden);
  };
  for (const button of openers) {
    button.hidden = false;
    button.onclick = () => open(button);
  }
  for (const event of ['wheel', 'pointerdown']) $('stage').addEventListener(event, () => { flight = null; });
  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.altKey || event.ctrlKey || event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    if (!previous) {
      if (key === 'g' && !event.repeat) open(openers[stage.mode === 'lobby' ? 0 : 1]);
      return;
    }
    // Capture room shortcuts before they reach the TV, chat or movement controls.
    event.stopPropagation();
    if (key === 'escape' || (key === 'g' && !event.repeat)) close();
    else if (key === '+' || key === '=') zoom(.86);
    else if (key === '-') zoom(1/.86);
    else if (key === 'home') show(activeView);
    else if (key.startsWith('arrow')) {
      flight = null;
      event.preventDefault();
      if (key === 'arrowleft' || key === 'arrowright') camera.alpha += key === 'arrowleft' ? -.08 : .08;
      else camera.beta += key === 'arrowup' ? -.05 : .05;
    }
  }, true);
  return { close };
}
