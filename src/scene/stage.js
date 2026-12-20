// Engine, scene, camera and the "cinematic" post-processing stack.

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Vector2, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { SSAO2RenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline';
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent';
import '@babylonjs/core/Rendering/prePassRendererSceneComponent';
import '@babylonjs/core/Rendering/geometryBufferRendererSceneComponent';
import '@babylonjs/core/Materials/Textures/baseTexture.polynomial';
import '@babylonjs/core/Culling/ray';

import { cameraBlocked, cameraAwkward, onStairs } from './layout.js';

// Establishing shot: the whole house from across the forecourt, a little to
// the west, the way the drawings show it. The screen offset slides the house
// to the right so the lobby card does not cover it.
const LOBBY_VIEW = { alpha: -Math.PI / 2 - 0.36, beta: 1.39, radius: 33, target: new Vector3(-0.5, 3.1, -1.5), offset: 7 };
const FOLLOW_VIEW = { alpha: -Math.PI / 2, beta: 1.26, radius: 6.4 };
const BOOM_MIN = 0.8;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {'auto' | 'high' | 'low'} quality  'high' never sheds effects, 'low' starts without them
 */
export function createStage(canvas, quality = 'auto') {
  const engine = new Engine(canvas, true, { stencil: false, powerPreference: 'high-performance' }, false);
  // Render at up to 1.5x CSS pixels: sharp on retina without quadrupling the fill cost.
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.03, 0.025, 0.05, 1);
  scene.ambientColor = new Color3(0.16, 0.14, 0.2);
  scene.skipPointerMovePicking = true;
  scene.autoClear = true;

  const camera = new ArcRotateCamera('camera', LOBBY_VIEW.alpha, LOBBY_VIEW.beta, LOBBY_VIEW.radius, LOBBY_VIEW.target.clone(), scene);
  camera.fov = 0.92;
  camera.minZ = 0.08;
  camera.maxZ = 320;
  camera.lowerRadiusLimit = 1.6;
  camera.upperRadiusLimit = 16;
  camera.lowerBetaLimit = 0.5;
  camera.upperBetaLimit = 1.56;
  camera.wheelDeltaPercentage = 0.012;
  camera.pinchDeltaPercentage = 0.012;
  camera.angularSensibilityX = 2600;
  camera.angularSensibilityY = 2600;
  camera.panningSensibility = 0;
  camera.inertia = 0.86;
  camera.inputs.removeByType('ArcRotateCameraKeyboardMoveInput');
  camera.targetScreenOffset = new Vector2(LOBBY_VIEW.offset, 0);

  // --- Grade: filmic tone curve, amber highlights over violet shadows, vignette, grain.
  const pipeline = new DefaultRenderingPipeline('cine', true, scene, [camera]);
  pipeline.samples = 4;
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  // Threshold sits just above a full-white shared screen (see Monitor), so documents
  // on the big screen stay crisp while the strips of light and the sky still bloom.
  pipeline.bloomThreshold = 1.15;
  pipeline.bloomWeight = 0.55;
  pipeline.bloomKernel = 72;
  pipeline.bloomScale = 0.5;
  pipeline.chromaticAberrationEnabled = true;
  pipeline.chromaticAberration.aberrationAmount = 5;
  pipeline.chromaticAberration.radialIntensity = 0.9;
  pipeline.grainEnabled = true;
  pipeline.grain.intensity = 6;
  pipeline.grain.animated = true;

  const ip = pipeline.imageProcessing;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.4;
  ip.contrast = 1.16;
  ip.vignetteEnabled = true;
  ip.vignetteWeight = 2.2;
  ip.vignetteStretch = 0.4;
  ip.vignetteColor = new Color4(0.03, 0.01, 0.06, 1);
  ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
  const curves = new ColorCurves();
  curves.globalSaturation = 16;
  curves.highlightsHue = 30;
  curves.highlightsDensity = 30;
  curves.highlightsSaturation = 16;
  curves.shadowsHue = 262;
  curves.shadowsDensity = 30;
  curves.shadowsSaturation = 14;
  ip.colorCurvesEnabled = true;
  ip.colorCurves = curves;

  // --- Contact shadows. Optional: dropped automatically on slow machines.
  let ssao = null;
  try {
    if (SSAO2RenderingPipeline.IsSupported) {
      ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camera]);
      ssao.radius = 1.1;
      ssao.totalStrength = 1.1;
      ssao.base = 0.12;
      ssao.samples = 12;
      ssao.maxZ = 60;
      ssao.minZAspect = 0.4;
      ssao.expensiveBlur = true;
    }
  } catch (err) {
    console.warn('[cospace] SSAO unavailable', err);
    ssao = null;
  }

  const stage = {
    engine,
    scene,
    camera,
    pipeline,
    ssao,
    mode: 'lobby',
    followTarget: new Vector3(7, 1.3, -9.4),
    /** Which floor the player is on: decides what the camera may not pass through. */
    level: 0,
    desiredRadius: FOLLOW_VIEW.radius,
    appliedRadius: FOLLOW_VIEW.radius,
    time: 0,
    transition: null,
    glide: null,
    qualityTier: 0,
  };

  /** Longest boom arm, up to `want`, that keeps the camera out of walls, slabs and the roof. */
  function maxRadius(target, alpha, beta, want) {
    const dx = Math.cos(alpha) * Math.sin(beta);
    const dy = Math.cos(beta);
    const dz = Math.sin(alpha) * Math.sin(beta);
    const level = onStairs(target.x, target.z) ? null : stage.level;
    let clear = BOOM_MIN;
    let comfy = 0; // the furthest clear spot that is not in line with the window posts
    for (let r = BOOM_MIN + 0.2; ; r += 0.2) {
      const at = Math.min(r, want);
      const x = target.x + dx * at;
      const z = target.z + dz * at;
      if (cameraBlocked(x, target.y + dy * at, z, level)) break;
      clear = at;
      if (!cameraAwkward(x, z)) comfy = at;
      if (at >= want) break;
    }
    return comfy >= 1.8 ? comfy : clear;
  }

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const turn = (from, to, k) => {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return from + d * k;
  };

  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    stage.time += dt;

    if (stage.mode === 'free') return; // debugging: leave the camera alone

    if (stage.mode === 'lobby') {
      // A slow, breathing drift while people are at the door.
      camera.alpha = LOBBY_VIEW.alpha + Math.sin(stage.time * 0.1) * 0.12;
      camera.beta = LOBBY_VIEW.beta + Math.sin(stage.time * 0.07) * 0.025;
      camera.radius = LOBBY_VIEW.radius + Math.sin(stage.time * 0.085) * 0.8;
      return;
    }

    if (stage.transition) {
      const tr = stage.transition;
      tr.t = Math.min(1, tr.t + dt / tr.duration);
      const k = ease(tr.t);
      camera.alpha = tr.from.alpha + (tr.to.alpha - tr.from.alpha) * k;
      camera.beta = tr.from.beta + (tr.to.beta - tr.from.beta) * k;
      camera.radius = tr.from.radius + (tr.to.radius - tr.from.radius) * k;
      Vector3.LerpToRef(tr.from.target, stage.followTarget, k, camera.target);
      camera.targetScreenOffset.x = tr.from.offset * (1 - k);
      if (tr.t >= 1) {
        stage.transition = null;
        stage.appliedRadius = camera.radius;
        stage.desiredRadius = camera.radius;
        camera.attachControl(true);
        tr.done?.();
      }
      return;
    }

    // A short, gentle swing to a new angle (sitting down in front of the screen).
    if (stage.glide) {
      const g = stage.glide;
      g.t = Math.min(1, g.t + dt / 1.1);
      const k = ease(g.t);
      camera.alpha = turn(g.alpha, g.to.alpha, k);
      camera.beta = g.beta + (g.to.beta - g.beta) * k;
      stage.desiredRadius = g.radius + (g.to.radius - g.radius) * k;
      camera.inertialAlphaOffset = camera.inertialBetaOffset = camera.inertialRadiusOffset = 0;
      if (g.t >= 1) stage.glide = null;
    }

    // Follow the player, and shorten the boom when the house is in the way.
    const follow = 1 - Math.exp(-dt * 9);
    Vector3.LerpToRef(camera.target, stage.followTarget, follow, camera.target);
    if (!stage.glide && Math.abs(camera.radius - stage.appliedRadius) > 1e-4) {
      // The user zoomed: carry that over to the radius they actually asked for.
      stage.desiredRadius = Math.min(camera.upperRadiusLimit, Math.max(camera.lowerRadiusLimit, stage.desiredRadius + (camera.radius - stage.appliedRadius)));
    }
    const allowed = maxRadius(camera.target, camera.alpha, camera.beta, stage.desiredRadius);
    // Pull in at once (never show the inside of a wall), ease back out.
    const rate = allowed < stage.appliedRadius ? 26 : 5;
    stage.appliedRadius += (allowed - stage.appliedRadius) * (1 - Math.exp(-dt * rate));
    camera.radius = stage.appliedRadius;
  });

  /** Dolly from the lobby view to a spot behind the player. */
  stage.enterRoom = (done) => {
    stage.mode = 'room';
    const alpha = camera.alpha;
    stage.transition = {
      t: 0,
      duration: 3.2,
      from: { alpha, beta: camera.beta, radius: camera.radius, target: camera.target.clone(), offset: camera.targetScreenOffset.x },
      to: FOLLOW_VIEW,
      done,
    };
  };

  /** Swing the camera round to a given angle, unless it is busy with something else. */
  stage.glideTo = (to) => {
    if (stage.mode !== 'room' || stage.transition) return;
    stage.glide = { t: 0, alpha: camera.alpha, beta: camera.beta, radius: stage.desiredRadius, to };
  };

  /** Step the effects down a notch. Returns false when there is nothing left to drop. */
  stage.lowerQuality = () => {
    stage.qualityTier += 1;
    if (stage.qualityTier === 1 && stage.ssao) {
      scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('ssao', [camera]);
      stage.ssao.dispose();
      stage.ssao = null;
      return true;
    }
    if (stage.qualityTier <= 2) {
      stage.qualityTier = 2;
      pipeline.chromaticAberrationEnabled = false;
      pipeline.samples = 1;
      engine.setHardwareScalingLevel(1);
      return true;
    }
    if (stage.qualityTier === 3) {
      pipeline.grainEnabled = false;
      pipeline.bloomScale = 0.25;
      engine.setHardwareScalingLevel(1.3);
      return true;
    }
    return false;
  };

  stage.quality = quality;
  if (quality === 'low') while (stage.lowerQuality());

  window.addEventListener('resize', () => engine.resize());
  return stage;
}
