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

import { HALF, ROOM } from './layout.js';

// Establishing shot: outside the open south side of the set, looking in. The
// screen offset slides the room to the right so the lobby card does not cover it.
const LOBBY_VIEW = { alpha: -Math.PI / 2 + 0.22, beta: 1.4, radius: 11.4, target: new Vector3(0, 1.75, 0.2), offset: 2.9 };
const FOLLOW_VIEW = { alpha: -Math.PI / 2, beta: 1.22, radius: 5.4 };
// How far outside the south wall the camera may pull back.
const SOUTH_REACH = 6.5;

/**
 * @param {HTMLCanvasElement} canvas
 * @param {'auto' | 'high' | 'low'} quality  'high' never sheds effects, 'low' starts without them
 */
export function createStage(canvas, quality = 'auto') {
  const engine = new Engine(canvas, true, { stencil: false, powerPreference: 'high-performance' }, false);
  // Render at up to 1.5x CSS pixels: sharp on retina without quadrupling the fill cost.
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.02, 0.012, 0.01, 1);
  scene.ambientColor = new Color3(0.2, 0.15, 0.12);
  scene.skipPointerMovePicking = true;
  scene.autoClear = true;

  const camera = new ArcRotateCamera('camera', LOBBY_VIEW.alpha, LOBBY_VIEW.beta, LOBBY_VIEW.radius, LOBBY_VIEW.target.clone(), scene);
  camera.fov = 0.92;
  camera.minZ = 0.08;
  camera.maxZ = 80;
  camera.lowerRadiusLimit = 1.6;
  camera.upperRadiusLimit = 10;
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

  // --- Grade: filmic tone curve, warm highlights over cool shadows, vignette, grain.
  const pipeline = new DefaultRenderingPipeline('cine', true, scene, [camera]);
  pipeline.samples = 4;
  pipeline.fxaaEnabled = true;
  pipeline.bloomEnabled = true;
  // Threshold sits just above a full-white shared screen (see Monitor), so documents
  // on the big monitor stay crisp while lamps, sky and neon still bloom.
  pipeline.bloomThreshold = 1.15;
  pipeline.bloomWeight = 0.5;
  pipeline.bloomKernel = 72;
  pipeline.bloomScale = 0.5;
  pipeline.chromaticAberrationEnabled = true;
  pipeline.chromaticAberration.aberrationAmount = 6;
  pipeline.chromaticAberration.radialIntensity = 0.9;
  pipeline.grainEnabled = true;
  pipeline.grain.intensity = 7;
  pipeline.grain.animated = true;

  const ip = pipeline.imageProcessing;
  ip.toneMappingEnabled = true;
  ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  ip.exposure = 1.45;
  ip.contrast = 1.18;
  ip.vignetteEnabled = true;
  ip.vignetteWeight = 2.6;
  ip.vignetteStretch = 0.4;
  ip.vignetteColor = new Color4(0.05, 0.02, 0.01, 1);
  ip.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
  const curves = new ColorCurves();
  curves.globalSaturation = 18;
  curves.highlightsHue = 32;
  curves.highlightsDensity = 38;
  curves.highlightsSaturation = 20;
  curves.shadowsHue = 205;
  curves.shadowsDensity = 34;
  curves.shadowsSaturation = 16;
  ip.colorCurvesEnabled = true;
  ip.colorCurves = curves;

  // --- Contact shadows. Optional: dropped automatically on slow machines.
  let ssao = null;
  try {
    if (SSAO2RenderingPipeline.IsSupported) {
      ssao = new SSAO2RenderingPipeline('ssao', scene, { ssaoRatio: 0.5, blurRatio: 1 }, [camera]);
      ssao.radius = 1.1;
      ssao.totalStrength = 1.15;
      ssao.base = 0.12;
      ssao.samples = 12;
      ssao.maxZ = 40;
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
    followTarget: new Vector3(0, 1.3, -3.6),
    desiredRadius: FOLLOW_VIEW.radius,
    appliedRadius: FOLLOW_VIEW.radius,
    southDecor: [],
    decorVisibility: 1,
    time: 0,
    transition: null,
    qualityTier: 0,
  };

  /** Longest boom arm that keeps the camera inside the walls. */
  function maxRadius(target, alpha, beta) {
    const dx = Math.cos(alpha) * Math.sin(beta);
    const dy = Math.cos(beta);
    const dz = Math.sin(alpha) * Math.sin(beta);
    const limit = (p, d, lo, hi) => (d > 1e-5 ? (hi - p) / d : d < -1e-5 ? (lo - p) / d : Infinity);
    return Math.max(
      0.6,
      Math.min(
        limit(target.x, dx, -HALF.x + 0.35, HALF.x - 0.35),
        limit(target.y, dy, 0.25, ROOM.h - 0.45),
        limit(target.z, dz, -HALF.z - SOUTH_REACH, HALF.z - 0.35),
      ),
    );
  }

  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  scene.onBeforeRenderObservable.add(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    stage.time += dt;

    // Anything hanging on the south wall gets out of the way once the camera is behind it.
    const decor = camera.position.z > -HALF.z + 0.1 ? 1 : 0;
    if (stage.decorVisibility !== decor) {
      const v = stage.decorVisibility + Math.sign(decor - stage.decorVisibility) * dt * 5;
      stage.decorVisibility = Math.min(1, Math.max(0, v));
      for (const mesh of stage.southDecor) {
        mesh.visibility = stage.decorVisibility;
        mesh.setEnabled(stage.decorVisibility > 0.01);
      }
    }

    if (stage.mode === 'free') return; // debugging: leave the camera alone

    if (stage.mode === 'lobby') {
      // A slow, breathing drift while people are at the door.
      camera.alpha = LOBBY_VIEW.alpha + Math.sin(stage.time * 0.1) * 0.13;
      camera.beta = LOBBY_VIEW.beta + Math.sin(stage.time * 0.07) * 0.03;
      camera.radius = LOBBY_VIEW.radius + Math.sin(stage.time * 0.085) * 0.35;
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

    // Follow the player, and shorten the boom when a wall is in the way.
    const follow = 1 - Math.exp(-dt * 9);
    Vector3.LerpToRef(camera.target, stage.followTarget, follow, camera.target);
    if (Math.abs(camera.radius - stage.appliedRadius) > 1e-4) {
      // The user zoomed: carry that over to the radius they actually asked for.
      stage.desiredRadius = Math.min(camera.upperRadiusLimit, Math.max(camera.lowerRadiusLimit, stage.desiredRadius + (camera.radius - stage.appliedRadius)));
    }
    const allowed = Math.min(stage.desiredRadius, maxRadius(camera.target, camera.alpha, camera.beta));
    stage.appliedRadius += (allowed - stage.appliedRadius) * (1 - Math.exp(-dt * 12));
    camera.radius = stage.appliedRadius;
  });

  /** Dolly from the lobby view to a spot behind the player. */
  stage.enterRoom = (done) => {
    stage.mode = 'room';
    const alpha = camera.alpha;
    stage.transition = {
      t: 0,
      duration: 2.8,
      from: { alpha, beta: camera.beta, radius: camera.radius, target: camera.target.clone(), offset: camera.targetScreenOffset.x },
      to: FOLLOW_VIEW,
      done,
    };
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
