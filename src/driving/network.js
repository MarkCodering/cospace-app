// All game logic uses metres east/north relative to the plot and clockwise
// headings from north. Renderer coordinates are confined to scene/.
import streets from '../scene/bay/district.json' with { type: 'json' };

export const HOME = [-15, -2.5];
export const STOPS = [
  { name: 'Pier 39', at: [-322, 717] },
  { name: 'Ferry Building', at: [1069, -824] },
  { name: 'Transamerica Pyramid', at: [192, -731] },
  { name: 'Washington Square', at: [-350, -31] },
  { name: 'Lombard switchbacks', at: [-1107, 61], via: [-1252, 38] },
  { name: 'CoSpace', at: HOME },
];
export const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
export const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
export const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

function reachable(start, reverse) {
  const seen = new Set([start]);
  for (const node of seen) {
    for (const edge of reverse ? node.in : node.out) seen.add(reverse ? edge.from : edge.to);
  }
  return seen;
}

function projection(p, a, b) {
  const x = b[0] - a[0], y = b[1] - a[1];
  const f = clamp(((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x*x + y*y), 0, 1);
  const point = mix(a, b, f);
  return { point, f, dist: distance(p, point) };
}

export function makeNetwork() {
  const nodes = new Map();
  const links = [];
  function node(p) {
    const key = p.join();
    if (!nodes.has(key)) nodes.set(key, { p, out: [], in: [], links: [] });
    return nodes.get(key);
  }
  function connect([name, width, oneWay, path]) {
    const points = path.filter((p, i) => !i || distance(p, path[i-1]) > .001);
    if (points.length < 2) return;
    const a = node(points[0]), b = node(points.at(-1));
    if (a === b) return;
    const length = points.reduce((s, p, i) => i ? s + distance(points[i-1], p) : 0, 0);
    const link = { name, width, oneWay, points, a, b, length };
    links.push(link);
    for (const [from, to] of [[a,b],[b,a]]) {
      from.links.push(link);
      if (oneWay && from === b) continue;
      const edge = { from, to, link, points: from === a ? points : [...points].reverse() };
      from.out.push(edge);
      to.in.push(edge);
    }
  }
  streets.forEach(connect);
  connect(['CoSpace Drive', 2.56, 0, [HOME, [-22.5, 5], [-24.8, 8.4], [-26.5, 12], [-27, 15]]]);

  // Clip to the connected district. A one-way exit at the edge of the
  // survey must never strand a player without a way back to the house.
  const start = node(HOME);
  const outward = reachable(start, false), inward = reachable(start, true);
  for (const [key, n] of nodes) if (!outward.has(n) || !inward.has(n)) nodes.delete(key);
  const network = links.filter(({ a,b }) => nodes.has(a.p.join()) && nodes.has(b.p.join()));
  const allowed = new Set(network);
  for (const n of nodes.values()) {
    n.out = n.out.filter(e => allowed.has(e.link));
    n.in = n.in.filter(e => allowed.has(e.link));
    n.links = n.links.filter(l => allowed.has(l));
    n.radius = Math.max(...n.links.map(l => l.width));
    n.junction = n.links.length > 2 || n.links.some(l => l.name !== n.links[0].name);
  }

  // Bucket the segments so steering and curb tests have a small, local cost.
  const grid = new Map();
  const tile = v => Math.floor(v / 50);
  for (const link of network) {
    for (let i = 1; i < link.points.length; i++) {
      const a = link.points[i-1], b = link.points[i];
      const segment = { link, a, b, i };
      for (let x = tile(Math.min(a[0],b[0])-14); x <= tile(Math.max(a[0],b[0])+14); x++) {
        for (let z = tile(Math.min(a[1],b[1])-14); z <= tile(Math.max(a[1],b[1])+14); z++) {
          const key = x*512+z;
          if (!grid.has(key)) grid.set(key, []);
          grid.get(key).push(segment);
        }
      }
    }
  }
  function nearest(p, bearing, byCurb = false) {
    const candidates = grid.get(tile(p[0])*512+tile(p[1])) ?? [];
    let hit, best = Infinity;
    for (const seg of candidates) {
      const test = projection(p, seg.a, seg.b);
      const turn = bearing == null ? 0 : Math.abs(delta(bearing, heading(seg.a,seg.b)));
      const score = test.dist - (byCurb ? seg.link.width : 0) + .9 * Math.min(turn, Math.PI-turn);
      if (score < best) {
        hit = { ...test, ...seg, clearance: seg.link.width-test.dist };
        best = score;
      }
    }
    return hit;
  }
  return { nodes, links: network, nearest };
}

// One reverse search gives the cost home from every junction, including
// from a side road the driver might choose after taking over.
function directions(network, end) {
  const target = network.nodes.get(end.join());
  const next = new Map(), cost = new Map([[target, 0]]);
  const queue = new Set([target]);
  while (queue.size) {
    let here;
    for (const n of queue) if (!here || cost.get(n) < cost.get(here)) here = n;
    queue.delete(here);
    for (const edge of here.in) {
      const link = edge.link;
      const turn = next.get(here)?.link.name !== link.name;
      const estimate = cost.get(here) + link.length * (link.width < 6 ? 1.14 : 1) + (turn ? 23 : 0);
      if ((cost.get(edge.from) ?? Infinity) <= estimate) continue;
      cost.set(edge.from, estimate);
      next.set(edge.from, edge);
      queue.add(edge.from);
    }
  }
  return { target, cost, next };
}

export function navigator(network, stop) {
  const finish = directions(network, stop.at);
  const via = stop.via && directions(network, stop.via);
  let visited = !via;
  function route(p, yaw) {
    if (via && distance(p, stop.via) < 14) visited = true;
    const first = visited ? finish : via;
    const hit = network.nearest(p,yaw);
    const { link, i, point } = hit;
    const towardB = [point, ...link.points.slice(i)];
    const towardA = [point, ...link.points.slice(0,i).reverse()];
    function score(path, end, sign) {
      const turn = Math.abs(delta(yaw, heading(hit.a,hit.b) + sign));
      return path.reduce((s,v,k) => k ? s + distance(path[k-1],v) : 0, 0)
        + first.cost.get(end) + Math.max(0,turn-1.5)*18;
    }
    const forward = link.oneWay || score(towardB,link.b,0) <= score(towardA,link.a,Math.PI);
    let n = forward ? link.b : link.a;
    const sections = [{ link, points: forward ? towardB : towardA }];
    for (const nav of visited ? [finish] : [via,finish]) {
      while (n !== nav.target) {
        const edge = nav.next.get(n);
        sections.push(edge);
        n = edge.to;
      }
    }
    return smoothRoute(p,sections);
  }
  return { route, visit(p) { if (via && distance(p,stop.via) < 14) visited = true; } };
}

// Round corners inside intersections with quadratic fillets. Short spans
// on the crooked block get proportionally smaller radii.
function smoothRoute(origin, sections) {
  const raw = [{ p: origin, link: sections[0].link }];
  for (const { points, link } of sections) {
    for (const p of points.slice(1)) if (distance(raw.at(-1).p,p) > .08) raw.push({ p, link });
  }
  const samples = [raw[0]], turns = [];
  const line = (to, link) => {
    const from = samples.at(-1).p;
    const steps = Math.ceil(distance(from,to));
    for (let j=1;j<=steps;j++) samples.push({ p: mix(from,to,j/steps), link });
  };
  for (let i=1; i<raw.length-1; i++) {
    const { p, link } = raw[i], next = raw[i+1];
    const a = raw[i-1].p, b = next.p;
    const deflect = delta(heading(a,p), heading(p,b));
    const r = Math.min(distance(a,p)*.46, distance(p,b)*.46, link.width*1.55, next.link.width*1.55);
    const start = mix(p,a,r/distance(a,p)), end = mix(p,b,r/distance(p,b));
    line(start,link);
    const steps = Math.ceil(r*2);
    for (let j=1; j<=steps; j++) {
      const t = j/steps;
      if (j === Math.ceil(steps/2) && link.name !== next.link.name && Math.abs(deflect)>.45) {
        turns.push({ at: samples.length, name: next.link.name, right: deflect > 0 });
      }
      samples.push({ p: mix(mix(start,p,t),mix(p,end,t),t), link: t < .5 ? link : next.link });
    }
  }
  line(raw.at(-1).p, raw.at(-1).link);
  const center = samples.map(s => s.p);
  let length = 0;
  for (let i=0; i<samples.length; i++) {
    const s = samples[i];
    const yaw = heading(center[Math.max(0,i-2)],center[Math.min(samples.length-1,i+2)]);
    let width = 0;
    for (let j=i-4;j<=i+4;j++) {
      const { link } = samples[clamp(j,0,samples.length-1)];
      if (!link.oneWay && link.width > 3) width += Math.min(1.8,link.width*.35)/9;
    }
    const offset = width * Math.min(1,i/12,(samples.length-1-i)/6);
    s.p = [s.p[0]+offset*Math.cos(yaw), s.p[1]-offset*Math.sin(yaw)];
    if (i) length += distance(s.p,samples[i-1].p);
    s.d = length;
  }
  for (const t of turns) t.d = samples[t.at].d;
  let duration = 0;
  for (let i=samples.length-1;i>=0;i--) {
    const s = samples[i];
    const before = samples[Math.max(0,i-3)], after = samples[Math.min(samples.length-1,i+3)];
    s.yaw = heading(before.p,after.p);
    const bend = Math.abs(delta(heading(before.p,s.p),heading(s.p,after.p)));
    const turnSpeed = Math.sqrt(10 / Math.max(.02,bend));
    const limit = s.link.width < 3 ? 4 : s.link.width < 6 ? 11.2 : 15.6;
    const next = samples[i+1];
    s.speed = next ? Math.min(limit, Math.max(3,turnSpeed), Math.sqrt(next.speed**2 + 6.6*(next.d-s.d))) : 0;
    if (next) duration += (next.d-s.d)/Math.max(1,s.speed);
  }
  return { samples, length, turns, duration };
}

// Binary search lets the HUD and vehicle sample ahead independently.
export function along(path, d) {
  const s = path.samples;
  let lo = 0, hi = s.length - 1;
  while (hi-lo > 1) {
    const i = (lo+hi)>>1;
    if (s[i].d < d) lo = i;
    else hi = i;
  }
  const a = s[lo], b = s[hi];
  const f = clamp((d-a.d)/Math.max(.001,b.d-a.d),0,1);
  return { p: mix(a.p,b.p,f), yaw: a.yaw + delta(a.yaw,b.yaw)*f, speed:a.speed+(b.speed-a.speed)*f,
    name: a.link.name, i:lo };
}
