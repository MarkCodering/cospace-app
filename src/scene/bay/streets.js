// Paint one high-resolution parcel under the car. The same continuous
// elevation mesh carries asphalt, crossings and sidewalks, including on
// the steep switchbacks. No coplanar quads, depth bias or tile requests.
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import { distance, heading, mix } from '../../driving/network.js';

function offsetLine(ctx, pts, offset=0) {
  for (let i=0;i<pts.length;i++) {
    const a = heading(pts[Math.max(i-1,0)],pts[Math.min(i+1,pts.length-1)]);
    const x = pts[i][0]+offset*Math.cos(a), y = pts[i][1]-offset*Math.sin(a);
    if (i===0) ctx.moveTo(x,y);
    else ctx.lineTo(x,y);
  }
}

function trim(points, trimStart, trimEnd) {
  function cut(pts, metres) {
    while (pts.length>1) {
      const l = distance(pts[0],pts[1]);
      if (l>metres) {
        pts[0] = mix(pts[0],pts[1],metres/l);
        return;
      }
      metres -= l;
      pts.shift();
    }
  }
  const result = points.slice();
  cut(result,trimStart);
  cut(result.reverse(),trimEnd);
  return result.reverse();
}

function markings(ctx, {points, name, a, b, width, length, oneWay}) {
  if (name === 'CoSpace Drive') return;
  const painted = width >= 4.2;
  const start = a.junction ? a.radius+(painted?4.8:1.5) : 0;
  const end = b.junction ? b.radius+(painted?4.8:1.5) : 0;
  if (start+end+1 > length) return;
  const pts = trim(points,start,end);
  const line = (color,w,offset) => {
    ctx.beginPath();
    offsetLine(ctx,pts,offset);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  if (!oneWay && painted) {
    for (const side of [-1,1]) line('#e7b64c',.112,side*.123);
  }
  const edge = width > 6 ? width-2.2 : width-.36;
  for (const sign of [-1,1]) {
    line('rgba(33,31,32,.23)',.36,sign*Math.min(2.45,edge-.8));
    line('rgba(33,31,32,.16)',.31,sign*.91);
    if (width > 3.6) line('#bfbdb4',.094,sign*edge);
  }
  ctx.setLineDash([2.6,5.8]);
  if (width>=8 || oneWay && width>=5) {
    if (oneWay) line('#e3dfd4',.13,0);
    else for (const sign of [-1,1]) line('#e3dfd4',.13,sign*edge*.5);
  }
  ctx.setLineDash([]);
  if (!painted || name === 'Telegraph Hill Blvd' || pts.length<2) return;
  // Stop lines and ladder crosswalks terminate at the edge of each junction.
  for (const [n, p, q] of [[a,pts[0],pts[1]],[b,pts.at(-1),pts.at(-2)]]) {
    if (!n.junction || n.links.length<3) continue;
    ctx.save();
    ctx.translate(...p);
    ctx.rotate(-heading(p,q));
    ctx.fillStyle = '#d7d5cf';
    for (let x=-width+.64; x<width-.59; x+=1.05) ctx.fillRect(x,-3.94,.5,2.83);
    ctx.fillRect(-width+.42,-.24,width-.46,.28);
    ctx.restore();
  }
}

export function streetDetail(scene,network,material) {
  const resolution = 2048, span = 250;
  const tile = new DynamicTexture('road-detail',resolution,scene,true,Texture.TRILINEAR_SAMPLINGMODE);
  tile.wrapU = tile.wrapV = Texture.CLAMP_ADDRESSMODE;
  tile.anisotropicFilteringLevel = 8;
  const ctx = tile.getContext();
  const center = new Vector3(Infinity,Infinity,span);
  const pose = new Vector4(0,0,0,0);
  material.setTexture('pavement',tile);
  function update(p,yaw,braking=false) {
    pose.set(p[0],p[1],yaw==null ? 0 : Math.sin(yaw),yaw==null ? 0 : Math.cos(yaw));
    material.setVector4('vehicle',pose);
    material.setFloat('braking',braking?1:0);
    if (Math.max(Math.abs(p[0]-center.x),Math.abs(p[1]-center.y))<46) return;
    center.set(...p,span);
    const links = network.links.filter(({points,length})=>
      distance(p,points[0]) < span*.72+length+20);
    ctx.resetTransform();
    ctx.clearRect(0,0,resolution,resolution);
    ctx.translate(resolution/2,resolution/2);
    ctx.scale(resolution/span,-resolution/span);
    ctx.translate(-p[0],-p[1]);
    ctx.lineJoin = ctx.lineCap = 'round';
    // Stroke wider layers first. Overlapping asphalt naturally erases
    // the curb at junctions, also where two oblique streets cross.
    for (const [offset,color] of [[3.65,'#8f8c84'],[3.46,'#aaa79e'],[.33,'#c5c2b9'],
      [.14,'#524f4b'],[0,'#8c8a84'],[-.37,'#515156']]) {
      for (const link of links) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2*(link.width+offset);
        ctx.beginPath();
        offsetLine(ctx,link.points);
        ctx.stroke();
      }
    }
    ctx.lineCap = 'butt';
    for (const link of links) markings(ctx,link);
    tile.update(true);
    material.setVector3('parcel',center);
  }
  update([0,0]);
  return update;
}
