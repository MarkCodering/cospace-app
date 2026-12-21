import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { rng } from '../textures.js';
import { SITE } from './projection.js';
import { readBay } from './data.js';
import { surface } from './surface.js';
import { makeNetwork } from '../../driving/network.js';
import { streetDetail } from './streets.js';
import { cityBlocks, terrain } from './geometry.js';
import { landmarks } from './landmarks.js';
import { makeBayShaders } from './shaders.js';
import regionURL from './region.jpg';
import townURL from './town.jpg';
import mapURL from './bay.bin?url';

function streetMap(scene, roads) {
  const size = 2048;
  const texture = new DynamicTexture('bay-streets', size, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  const ctx = texture.getContext();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  ctx.scale(size / 24576, -size / 24576);
  ctx.lineCap = 'round';
  for (const kind of [5,4,3,6,2,1]) {
    ctx.strokeStyle = kind === 5 ? '#9f2400' : kind === 4 ? '#b54100' : '#ff8900';
    ctx.lineWidth = [0,28,20,16,13,10,12][kind];
    ctx.beginPath();
    for (const road of roads) {
      if (road.kind !== kind) continue;
      const p = road.points;
      ctx.moveTo(p[0],p[1]);
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i],p[i+1]);
    }
    ctx.stroke();
  }
  texture.update(true);
  texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return texture;
}

/** Build the map independently of room startup. A failed map download
 * leaves the old procedural horizon and the playable house in place. */
export async function buildBay(stage, sky) {
  const { scene } = stage;
  const response = await fetch(mapURL);
  if (!response.ok) throw new Error('Could not load the Bay Area map');
  const { axis, heights, roads, buildings } = readBay(await response.arrayBuffer());
  const texture = (url) => new Promise((resolve, reject) => {
    const image = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE,
      () => resolve(image), () => reject(new Error('Missing Bay Area terrain imagery')));
    image.wrapU = image.wrapV = Texture.CLAMP_ADDRESSMODE;
    image.anisotropicFilteringLevel = 4;
  });
  const [region, town] = await Promise.all([texture(regionURL),texture(townURL)]);
  const shaders = makeBayShaders(scene);
  shaders.ground.setTexture('aerial',region);
  shaders.ground.setTexture('town',town);
  shaders.ground.setTexture('streets',streetMap(scene,roads));
  const land = surface(axis,heights);
  const network = makeNetwork();
  const street = streetDetail(scene,network,shaders.ground);
  terrain(scene,shaders.ground,land);
  cityBlocks(scene,shaders.city,buildings,rng(310));
  landmarks(scene,shaders.city);

  const water = CreateGround('bay-water',{ width: 65000, height: 65000 },scene);
  water.position.y = -SITE.elevation;
  water.bakeCurrentTransformIntoVertices();
  water.material = shaders.sea;
  water.isPickable = false;
  water.applyFog = false;
  water.metadata = { bay: true };
  water.freezeWorldMatrix();

  sky.material.setFloat('mapped',1);
  scene.onBeforeCameraRenderObservable.add(() => shaders.update(sky.look,stage.time));
  return { shaders, land, street, network };
}
