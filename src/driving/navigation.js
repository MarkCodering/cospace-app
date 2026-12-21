import { SITE } from '../scene/bay/projection.js';
import { clamp } from './network.js';

export const miles = metres => (metres/1609.344).toFixed(1)+' mi';
export const eta = seconds => seconds<60 ? Math.ceil(seconds)+' sec' : Math.ceil(seconds/60)+' min';

// Cache a north-up map for the two navigation canvases. The street
// geometry, land mask, car and polyline all use the game's metre grid.
export function navigationMap(network,land) {
  const atlas = document.createElement('canvas');
  atlas.width = 2048;
  atlas.height = 1792;
  const g = atlas.getContext('2d');
  const scale = .5;
  g.translate(1024,768);
  g.scale(scale,-scale);
  g.fillStyle = '#275666';
  g.fillRect(-2048,-2048,4096,3584);
  g.fillStyle = '#373735';
  for (let x=-2048;x<2048;x+=12) for (let y=-2048;y<1536;y+=12) {
    if (land.height(x,y)+SITE.elevation>0) g.fillRect(x,y,12,12);
  }
  for (const [x,y,r] of [[-21,93,92],[-392,-114,49],[-789,-1370,55]]) {
    g.beginPath();
    g.arc(x,y,r,0,Math.PI*2);
    g.fillStyle = '#3b5b4a';
    g.fill();
  }
  g.strokeStyle = '#66645f';
  g.lineCap = 'round';
  for (const { points,width } of network.links) {
    g.beginPath();
    g.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) g.lineTo(...points[i]);
    g.lineWidth = width*1.55;
    g.stroke();
  }

  return function draw(canvas, trip, full) {
    const { width:w, height:h } = canvas;
    const { samples } = trip.route;
    const ctx = canvas.getContext('2d');
    const pos = trip.p;
    let size = w/345, x = pos[0], y = pos[1];
    if (full) {
      let x0=x,x1=x,y0=y,y1=y;
      for (const {p} of samples) {
        x0 = Math.min(x0,p[0]); x1 = Math.max(x1,p[0]);
        y0 = Math.min(y0,p[1]); y1 = Math.max(y1,p[1]);
      }
      x = (x0+x1)*.5;
      y = (y0+y1)*.5;
      size = Math.min((w-100)/(x1-x0+20),(h-78)/(y1-y0+20),1.1);
    }
    ctx.save();
    ctx.fillStyle = '#275666';
    ctx.fillRect(0,0,w,h);
    ctx.translate(w*.5,h*(full?.5:.68));
    if (!full) ctx.rotate(-trip.yaw);
    ctx.scale(size,size);
    ctx.translate(-x,y);
    ctx.drawImage(atlas,-2048,-1536,4096,3584);
    ctx.lineCap = ctx.lineJoin = 'round';
    let from = 0;
    while (from+1<samples.length && samples[from+1].d<trip.progress) from++;
    ctx.beginPath();
    ctx.moveTo(pos[0],-pos[1]);
    for (let i=from;i<samples.length;i+=full ? 3:1) ctx.lineTo(samples[i].p[0],-samples[i].p[1]);
    ctx.lineTo(trip.stop.at[0],-trip.stop.at[1]);
    ctx.lineWidth = 15/size;
    ctx.strokeStyle = '#372317';
    ctx.stroke();
    ctx.lineWidth = 8/size;
    ctx.strokeStyle = '#ffb96d';
    ctx.stroke();
    ctx.lineWidth = 5/size;
    ctx.fillStyle = '#ffb96d';
    ctx.strokeStyle = '#fff8ed';
    ctx.beginPath();
    ctx.arc(trip.stop.at[0],-trip.stop.at[1],11/size,0,Math.PI*2);
    ctx.stroke(); ctx.fill();
    if (full) {
      ctx.font = '600 '+Math.ceil(17/size)+'px system-ui';
      ctx.fillStyle = '#b6d6df';
      ctx.textAlign = 'center';
      ctx.fillText('SAN FRANCISCO BAY',clamp(x+400,-100,1100),-862);
    }
    ctx.translate(pos[0],-pos[1]);
    ctx.rotate(trip.yaw);
    ctx.scale(1/size,1/size);
    ctx.beginPath();
    ctx.moveTo(0,-20);
    ctx.lineTo(14,15);
    ctx.lineTo(0,10);
    ctx.lineTo(-14,15);
    ctx.closePath();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#302217';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
  };
}
