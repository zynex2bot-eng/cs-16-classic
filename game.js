'use strict';
const $ = id => document.getElementById(id);
const W = 34, H = 26, S = 3, NAMES = ['RED', 'BLUE'], COLORS = [0xc0392b, 0x2866c7];
const HEIGHT = [0, 3.2, 5.5, 1];
const DIFF = [
  { react: .8, acc: .25, dmg: 8, cool: .75, speed: 3.6 },
  { react: .45, acc: .42, dmg: 11, cool: .52, speed: 4.3 },
  { react: .22, acc: .6, dmg: 13, cool: .38, speed: 5 }
];
// [x, y, width, depth, type] for the left half; the right half is mirrored for fairness
const MAPS = [
  [[6,8,1,4,1],[6,15,1,4,1],[8,2,4,4,2],[9,19,4,5,2],[11,8,3,3,2],[11,16,3,2,1],[15,10,1,2,3],[14,14,2,1,3],[14,1,1,3,1],[3,4,2,2,3],[3,20,2,2,3]],
  [[5,5,4,1,1],[5,20,4,1,1],[6,10,2,6,2],[11,3,2,6,1],[11,17,2,6,1],[12,12,2,2,3],[15,7,2,2,2],[15,17,2,2,2]]
];
const POINTS = [['A', 17, 4], ['B', 17, 13], ['C', 17, 22]];
const BOT_NAMES = ['Viper', 'Moss', 'Tango', 'Brick', 'Nomad', 'Ash', 'Pixel', 'Rook', 'Jinx', 'Cobalt', 'Dingo', 'Flint'];

// ---------- settings and sound ----------
for (const id of ['sens', 'vol', 'fov', 'wins2', 'diff', 'map', 'team']) {
  try { const v = localStorage.getItem('arena_' + id); if (v !== null) $(id).value = v; } catch (e) {}
  $(id).onchange = () => { try { localStorage.setItem('arena_' + id, $(id).value); } catch (e) {} };
}
let audio;
function beep(freq, end, dur, type = 'square', gain = 1) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  const v = Math.max(.0001, .15 * gain * +$('vol').value);
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(end, t + dur);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g); g.connect(audio.destination);
  o.start(t); o.stop(t + dur);
}

// ---------- renderer and world ----------
const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(.7);
$('view').appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(78, 1, .05, 300);
camera.rotation.order = 'YXZ';
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

function texture(base, mortar, bw, bh) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 700; i++) {
    x.fillStyle = Math.random() < .5 ? '#0002' : '#fff2';
    x.fillRect(Math.random() * 64 | 0, Math.random() * 64 | 0, 2, 2);
  }
  x.fillStyle = mortar;
  if (bw) for (let y = 0, r = 0; y < 64; y += bh, r++) {
    x.fillRect(0, y, 64, 2);
    for (let i = (r % 2) * bw / 2; i < 64; i += bw) x.fillRect(i, y, 2, bh);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}
const TEX = [texture('#c9a66b'), texture('#b98d55', '#7d5c36', 32, 16), texture('#d3b98a', '#9b805a', 64, 32), texture('#8a5a2b', '#4d2f12', 32, 32)];
const box = new THREE.BoxGeometry(1, 1, 1);
const mat = color => new THREE.MeshLambertMaterial({ color });
function part(parent, color, w, h, d, x, y, z) {
  const m = new THREE.Mesh(box, mat(color));
  m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m);
  return m;
}
function label(text, color) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 32;
  const x = c.getContext('2d');
  x.font = 'bold 22px Verdana'; x.textAlign = 'center'; x.fillStyle = color; x.fillText(text, 64, 24);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) }));
  s.scale.set(1.8, .45, 1);
  return s;
}

let scene, grid, points, actors, player, gun, beams = [];
const height = (x, z) => {
  const i = Math.floor(x / S), j = Math.floor(z / S);
  return i < 0 || j < 0 || i >= W || j >= H ? 9 : HEIGHT[grid[j][i]];
};

function buildWorld(mapIndex) {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9fc4e0);
  scene.fog = new THREE.Fog(0xd8c9a0, 35, 110);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a6a40, .85));
  const sun = new THREE.DirectionalLight(0xfff0cc, .5); sun.position.set(3, 8, 5); scene.add(sun);
  grid = Array.from({ length: H }, (_, j) => Array.from({ length: W }, (_, i) => +(!i || !j || i === W - 1 || j === H - 1)));
  for (const [x, y, w, d, t] of MAPS[mapIndex])
    for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) grid[j][i] = grid[j][W - 1 - i] = t;

  TEX[0].wrapS = TEX[0].wrapT = THREE.RepeatWrapping; TEX[0].repeat.set(W, H);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * S, H * S), new THREE.MeshLambertMaterial({ map: TEX[0] }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(W * S / 2, 0, H * S / 2); scene.add(floor);
  const o = new THREE.Object3D();
  for (const type of [1, 2, 3]) {
    const cells = [];
    grid.forEach((row, j) => row.forEach((t, i) => { if (t === type) cells.push([i, j]); }));
    const mesh = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ map: TEX[type] }), cells.length);
    cells.forEach(([i, j], n) => {
      o.position.set((i + .5) * S, HEIGHT[type] / 2, (j + .5) * S);
      o.scale.set(S, HEIGHT[type], S); o.updateMatrix(); mesh.setMatrixAt(n, o.matrix);
    });
    scene.add(mesh);
  }
  points = POINTS.map(([name, i, j]) => {
    const p = { name, x: i * S, z: j * S, cap: 0, owner: -1 };
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.5, 5, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, .03, p.z); scene.add(ring);
    part(scene, 0x444444, .15, 4, .15, p.x, 2, p.z);
    p.flag = part(scene, 0xffffff, 1.3, .8, .08, p.x + .7, 3.5, p.z);
    p.ring = ring;
    const tag = label(name, '#fff'); tag.position.set(p.x, 4.6, p.z); tag.scale.set(5, 1.25, 1); scene.add(tag);
    return p;
  });
}

// ---------- characters ----------
function makeModel(a, i) {
  const g = new THREE.Group(), c = COLORS[a.team], skin = [0xe0ac7e, 0xa8724a, 0xf1c7a0][i % 3];
  a.legs = [-.18, .18].map(x => {
    const hip = new THREE.Group(); hip.position.set(x, .8, 0); g.add(hip);
    part(hip, 0x3b3a30, .26, .8, .28, 0, -.4, 0);
    return hip;
  });
  part(g, c, .7, .7, .4, 0, 1.15, 0);
  part(g, [0x2f3326, 0x6b5b3e, 0x222222][i % 3], .5, .42, .5, 0, 1.15, 0);
  part(g, skin, .36, .36, .36, 0, 1.68, 0);
  const hat = i % 3;
  part(g, hat === 2 ? c : 0x4d5540, .42, hat === 1 ? .1 : .18, .42, 0, 1.9, 0);
  if (hat === 1) part(g, 0x4d5540, .3, .05, .2, 0, 1.86, .28);
  for (const x of [-.43, .43]) part(g, c, .16, .55, .18, x, 1.15, .1);
  part(g, 0x222222, .14, .16, .8, .25, 1.05, .45);
  part(g, 0x44ffee, .08, .08, .1, .25, 1.05, .9);
  if (player && a.team === player.team) {
    const t = label(a.name, a.team ? '#8cc4ff' : '#ff9a8c'); t.position.y = 2.3; g.add(t);
  }
  scene.add(g);
  return g;
}
function spawn(a) {
  const x = (1.5 + a.slot % 2) * S;
  Object.assign(a, { x: a.team ? W * S - x : x, z: (10.6 + a.slot) * S, y: 0, vy: 0, hp: 100, dead: 0, cool: 1, seen: 0, target: null, alert: null, path: [], think: 0, spot: 0 });
  if (a.isPlayer) { a.yaw = a.team ? Math.PI / 2 : -Math.PI / 2; a.pitch = 0; a.ammo = 30; a.reload = 0; a.stam = 100; }
  else { a.model.visible = true; a.model.rotation.set(0, a.team ? -Math.PI / 2 : Math.PI / 2, 0); a.model.position.set(a.x, 0, a.z); }
}

// ---------- physics and sight ----------
function ground(x, z, y) {
  let top = 0;
  for (const dx of [-.4, .4]) for (const dz of [-.4, .4]) {
    const h = height(x + dx, z + dz);
    if (h <= y + .15) top = Math.max(top, h);
  }
  return top;
}
function free(x, z, y) {
  return [-.4, .4].every(dx => [-.4, .4].every(dz => height(x + dx, z + dz) <= y + .15));
}
function move(a, dx, dz) {
  if (free(a.x + dx, a.z, a.y)) a.x += dx;
  if (free(a.x, a.z + dz, a.y)) a.z += dz;
}
// distance travelled along a unit ray before hitting the world
function reach(o, d, max) {
  for (let t = .3; t < max; t += .25) {
    const y = o.y + d.y * t;
    if (y < 0 || height(o.x + d.x * t, o.z + d.z * t) > y) return t;
  }
  return max;
}
const eye = a => new THREE.Vector3(a.x, a.y + 1.6, a.z);
function sees(a, b) {
  const o = eye(a), d = eye(b).sub(o), len = d.length();
  return reach(o, d.normalize(), len) >= len;
}

// ---------- combat ----------
function beam(from, to, team) {
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), new THREE.LineBasicMaterial({ color: team ? 0x66ddff : 0xff8844, transparent: true }));
  scene.add(line); beams.push({ line, life: .12 });
}
function damage(v, n, by) {
  if (v.dead || state !== 'playing') return;
  v.hp -= n; v.alert = { x: by.x, z: by.z, t: 4 };
  for (const m of actors) if (m.team === v.team && !m.dead && Math.hypot(m.x - v.x, m.z - v.z) < 20) m.alert = v.alert && { ...v.alert };
  if (v.isPlayer) { hurt = .8; beep(160, 60, .15, 'sawtooth'); }
  if (v.hp > 0) return;
  v.hp = 0; v.dead = 5; v.deaths++; by.kills++;
  feed.unshift({ html: `<span class="${NAMES[by.team].toLowerCase()}">${by.name}</span> ▸ <span class="${NAMES[v.team].toLowerCase()}">${v.name}</span>`, t: 4 });
  if (by.isPlayer) beep(600, 1200, .2);
}
function fire(charged) {
  const cost = charged ? 6 : 1;
  if (player.dead || player.cool > 0 || player.reload > 0 || freeze > 0) return;
  if (player.ammo < cost) return recharge();
  player.ammo -= cost; player.cool = charged ? .8 : .14; gun.position.z = -.4; player.spot = 1;
  beep(charged ? 300 : 900, charged ? 50 : 150, charged ? .35 : .09);
  const o = camera.position.clone(), d = camera.getWorldDirection(new THREE.Vector3());
  let best = reach(o, d, 90), hit = null, head = false;
  for (const a of actors) {
    if (a.team === player.team || a.dead) continue;
    for (const [h, r, isHead] of [[.55, .45, false], [1.15, .5, false], [1.7, .28, true]]) {
      const c = new THREE.Vector3(a.x, a.y + h, a.z).sub(o), t = c.dot(d);
      if (t > 0 && t < best && c.lengthSq() - t * t < r * r) { best = t; hit = a; head = isHead; }
    }
  }
  const end = o.clone().addScaledVector(d, best);
  beam(gun.localToWorld(new THREE.Vector3(0, 0, -.5)), end, player.team);
  if (hit) { damage(hit, (charged ? 70 : 18) * (head ? 2 : 1), player); marker = .12; beep(1400, 1400, .05, 'sine'); }
}
function recharge() {
  if (player.ammo < 30 && player.reload <= 0) { player.reload = 1.4; beep(200, 800, .5, 'triangle'); }
}

// ---------- bot AI ----------
function findPath(a, tx, tz) {
  const cell = (x, z) => Math.floor(z / S) * W + Math.floor(x / S);
  const start = cell(a.x, a.z), goal = cell(tx, tz), from = new Map([[start, start]]), queue = [start];
  for (let k = 0; k < queue.length && !from.has(goal); k++) {
    const c = queue[k];
    for (const n of [c + 1, c - 1, c + W, c - W])
      if (!from.has(n) && grid[n / W | 0] && grid[n / W | 0][n % W] === 0) { from.set(n, c); queue.push(n); }
  }
  const path = [];
  for (let c = goal; from.has(c) && c !== start; c = from.get(c)) path.unshift({ x: (c % W + .5) * S, z: ((c / W | 0) + .5) * S });
  path.push({ x: tx, z: tz });
  return path;
}
function chooseGoal(a) {
  let best, bestScore = -1e9;
  for (const p of points) {
    const mates = actors.filter(m => m !== a && !m.isPlayer && m.team === a.team && m.goal === p).length;
    const threatened = actors.some(m => m.team !== a.team && !m.dead && Math.hypot(m.x - p.x, m.z - p.z) < 10);
    let score = -Math.hypot(a.x - p.x, a.z - p.z) * .4 - mates * 18 + Math.random() * 12;
    if (p.owner !== a.team) score += 30;
    else if (threatened) score += 35;
    else if (a.slot === 4) score += 20; // one bot prefers to guard
    if (score > bestScore) { best = p; bestScore = score; }
  }
  return best;
}
function updateBot(a, dt) {
  const d = DIFF[level];
  a.think -= dt; a.cool -= dt; a.spot -= dt;
  if (a.alert && (a.alert.t -= dt) <= 0) a.alert = null;
  if (a.think <= 0) {
    a.think = 1 + Math.random() * .5;
    a.goal = chooseGoal(a);
    const help = a.alert && a.slot % 2 === 0 ? a.alert : null;
    a.path = findPath(a, help ? help.x : a.goal.x + Math.random() * 5 - 2.5, help ? help.z : a.goal.z + Math.random() * 5 - 2.5);
  }
  const fx = Math.sin(a.model.rotation.y), fz = Math.cos(a.model.rotation.y);
  let target = null, near = 45;
  for (const e of actors) {
    if (e.team === a.team || e.dead) continue;
    const dx = e.x - a.x, dz = e.z - a.z, dist = Math.hypot(dx, dz);
    const inView = (dx * fx + dz * fz) / dist > .2 || dist < 10 || a.alert;
    if (dist < near && inView && sees(a, e)) { target = e; near = dist; }
  }
  if (target !== a.target) { a.target = target; a.seen = 0; }
  let mx = 0, mz = 0, look = null;
  const next = a.path[0];
  if (next) {
    const dx = next.x - a.x, dz = next.z - a.z, l = Math.hypot(dx, dz);
    if (l < .7) a.path.shift(); else { mx = dx / l; mz = dz / l; look = Math.atan2(mx, mz); }
  }
  if (target) {
    a.seen += dt;
    const dx = target.x - a.x, dz = target.z - a.z;
    look = Math.atan2(dx, dz);
    const side = Math.sin(clock * 2 + a.slot * 2) > 0 ? 1 : -1;
    mx = mx * .35 - dz / near * side * .6; mz = mz * .35 + dx / near * side * .6;
    if (a.seen > d.react && a.cool <= 0) {
      a.cool = d.cool * (.8 + Math.random() * .5); a.spot = 1.5;
      const hit = Math.random() < d.acc * Math.min(1.3, 14 / (near + 4));
      const from = eye(a); from.y -= .4;
      const to = eye(target); to.y -= .4;
      if (!hit) to.add(new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(3));
      beam(from, to, a.team);
      beep(700, 120, .08, 'square', Math.max(0, .6 - Math.hypot(a.x - player.x, a.z - player.z) / 80));
      if (hit) damage(target, d.dmg, a);
    }
  } else if (a.alert) look = Math.atan2(a.alert.x - a.x, a.alert.z - a.z);
  move(a, mx * d.speed * dt, mz * d.speed * dt);
  if (look !== null) {
    const turn = Math.atan2(Math.sin(look - a.model.rotation.y), Math.cos(look - a.model.rotation.y));
    a.model.rotation.y += turn * Math.min(1, dt * 10);
  }
  const swing = Math.hypot(mx, mz) > .1 ? Math.sin(clock * 10 + a.slot) * .6 : 0;
  a.legs[0].rotation.x = swing; a.legs[1].rotation.x = -swing;
  a.model.position.set(a.x, a.y, a.z);
}

// ---------- match flow ----------
let state = 'menu', level = 1, round, wins, score, time, freeze, between, clock = 0, hurt = 0, marker = 0, feed = [], keys = {}, mouse = [false, false];
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.hidden = s.id !== id);
  const b = document.querySelector(`#${id || 'none'} button`); if (b) b.focus();
}
function lock() {
  if (!audio && window.AudioContext) audio = new AudioContext();
  if (audio) audio.resume();
  const fail = () => { $('pauseNote').textContent = 'The browser did not capture the mouse. Wait a second, then press Resume.'; };
  try { const p = renderer.domElement.requestPointerLock(); if (p) p.catch(fail); } catch (e) { fail(); }
}
function startMatch() {
  level = +$('diff').value;
  buildWorld(+$('map').value);
  const team = +$('team').value, names = [...BOT_NAMES].sort(() => Math.random() - .5);
  actors = []; player = null; beams = []; feed = [];
  player = { isPlayer: true, name: 'You', team, slot: 2, kills: 0, deaths: 0 };
  actors.push(player);
  for (let t = 0; t < 2; t++) for (let s = 0; s < 5; s++) {
    if (t === team && s === 2) continue;
    const a = { name: names.pop(), team: t, slot: s, kills: 0, deaths: 0 };
    a.model = makeModel(a, s + t); actors.push(a);
  }
  gun = new THREE.Group();
  part(gun, 0x34383c, .09, .11, .5, 0, 0, 0);
  part(gun, 0x22ddcc, .04, .04, .2, 0, .07, -.15);
  part(gun, COLORS[team], .1, .08, .14, 0, -.02, .1);
  part(gun, 0x6b4a2b, .07, .18, .09, 0, -.12, .15);
  camera.add(gun); scene.add(camera);
  round = 1; wins = [0, 0];
  startRound();
  state = 'paused'; $('pauseTitle').textContent = 'Ready'; $('resume').textContent = 'Enter arena';
  $('hud').hidden = false; show('pause'); lock();
}
function startRound() {
  score = [0, 0]; time = 120; freeze = 3; between = 0;
  for (const p of points) { p.cap = 0; p.owner = -1; }
  actors.forEach(spawn);
  updatePoints(0);
}
function updatePoints(dt) {
  for (const p of points) {
    const n = [0, 0];
    for (const a of actors) if (!a.dead && Math.hypot(a.x - p.x, a.z - p.z) < 5) n[a.team]++;
    if (dt && !!n[0] !== !!n[1]) {
      const before = p.owner;
      p.cap = Math.max(-1, Math.min(1, p.cap + (n[0] ? 1 : -1) * Math.min(3, n[0] + n[1]) * .2 * dt));
      if (p.cap === 1) p.owner = 0; else if (p.cap === -1) p.owner = 1;
      else if ((p.owner === 0 && p.cap <= 0) || (p.owner === 1 && p.cap >= 0)) p.owner = -1;
      if (p.owner !== before && p.owner >= 0) beep(500, 1000, .3, 'triangle');
    }
    const color = p.owner < 0 ? 0xffffff : COLORS[p.owner];
    p.flag.material.color.setHex(color); p.ring.material.color.setHex(color);
    if (p.owner >= 0) score[p.owner] = Math.min(100, score[p.owner] + .8 * dt);
  }
}
function endRound() {
  const a = Math.floor(score[0]), b = Math.floor(score[1]), w = a === b ? -1 : a > b ? 0 : 1;
  if (w >= 0) wins[w]++;
  between = 4;
  $('msg').textContent = w < 0 ? 'Round drawn' : NAMES[w] + ' wins the round';
  if (w === player.team) beep(400, 900, .6, 'triangle'); else beep(300, 80, .6, 'sawtooth');
}
function table() {
  const rows = [...actors].sort((a, b) => a.team - b.team || b.kills - a.kills);
  return '<tr><th>Player</th><th>Team</th><th>Tags</th><th>Downs</th></tr>' + rows.map(a => `<tr class="${a.team ? 'blue' : 'red'}"><td>${a.name}</td><td>${NAMES[a.team]}</td><td>${a.kills}</td><td>${a.deaths}</td></tr>`).join('');
}
function finishMatch() {
  state = 'over';
  const won = wins[player.team] > wins[1 - player.team];
  $('endTitle').textContent = `${won ? 'Victory' : 'Defeat'}: RED ${wins[0]}, BLUE ${wins[1]}`;
  $('endBoard').innerHTML = table();
  $('hud').hidden = true; show('end');
  document.exitPointerLock();
}

// ---------- input ----------
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { state = 'menu'; $('hud').hidden = true; show(b.dataset.go); });
$('play').onclick = $('start').onclick = $('again').onclick = startMatch;
$('resume').onclick = lock;
$('quit').onclick = () => { state = 'menu'; $('hud').hidden = true; show('menu'); };
document.addEventListener('pointerlockchange', () => {
  keys = {}; mouse = [false, false];
  if (document.pointerLockElement) {
    if (state === 'paused') { state = 'playing'; show(''); }
  } else if (state === 'playing') {
    state = 'paused'; $('pauseTitle').textContent = 'Paused'; $('resume').textContent = 'Resume'; show('pause');
  }
});
addEventListener('keydown', e => {
  if (state !== 'playing') return;
  e.preventDefault(); keys[e.code] = true;
  if (e.code === 'KeyR') recharge();
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('mousedown', e => { if (state === 'playing') mouse[e.button === 2 ? 1 : 0] = true; });
addEventListener('mouseup', e => mouse[e.button === 2 ? 1 : 0] = false);
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => {
  if (state !== 'playing') return;
  const k = .0022 * +$('sens').value;
  player.yaw -= e.movementX * k;
  player.pitch = Math.max(-1.5, Math.min(1.5, player.pitch - e.movementY * k));
});

// ---------- update loop ----------
function updatePlayer(dt) {
  const p = player;
  p.cool -= dt; p.spot -= dt;
  if (p.reload > 0 && (p.reload -= dt) <= 0) p.ammo = 30;
  let f = !!keys.KeyW - !!keys.KeyS, r = !!keys.KeyD - !!keys.KeyA;
  const l = Math.hypot(f, r) || 1; f /= l; r /= l;
  const sprint = (keys.ShiftLeft || keys.ShiftRight) && p.stam > 1 && (f || r);
  p.stam = Math.max(0, Math.min(100, p.stam + (sprint ? -22 : 14) * dt));
  const speed = (sprint ? 8 : 5) * dt, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
  move(p, (-s * f + c * r) * speed, (-c * f - s * r) * speed);
  if (keys.Space && p.y <= ground(p.x, p.z, p.y) + .01) p.vy = 6;
  if (mouse[1]) fire(true); else if (mouse[0]) fire(false);
  return f || r ? (sprint ? 14 : 9) : 0;
}
function step(dt) {
  clock += dt;
  let bob = 0;
  if (between > 0) {
    between -= dt;
    if (between <= 0) {
      if (Math.max(...wins) >= +$('wins2').value) return finishMatch();
      round++; startRound();
    }
  } else if (freeze > 0) {
    freeze -= dt;
    $('msg').textContent = freeze > 0 ? `Round ${round} starts in ${Math.ceil(freeze)}` : '';
  } else {
    time -= dt;
    for (const a of actors) {
      if (a.dead) {
        a.dead -= dt;
        if (a.model) { a.model.rotation.x = Math.max(-1.5, a.model.rotation.x - dt * 5); a.model.visible = a.dead > 3; }
        if (a.dead <= 0) spawn(a);
        continue;
      }
      if (a.isPlayer) bob = updatePlayer(dt); else updateBot(a, dt);
      const g = ground(a.x, a.z, a.y);
      a.vy -= 16 * dt; a.y += a.vy * dt;
      if (a.y <= g) { a.y = g; a.vy = 0; }
    }
    updatePoints(dt);
    $('msg').textContent = player.dead ? `Tagged out. Respawn in ${Math.ceil(player.dead)}` : '';
    if (time <= 0 || Math.max(...score) >= 100) endRound();
  }
  for (const b of beams) { b.life -= dt; b.line.material.opacity = Math.max(0, b.life * 8); if (b.life <= 0) { scene.remove(b.line); b.line.geometry.dispose(); b.line.material.dispose(); } }
  beams = beams.filter(b => b.life > 0);
  gun.visible = !player.dead;
  gun.position.set(.22 + Math.sin(clock * bob) * .008, -.2 + Math.abs(Math.cos(clock * bob)) * (bob ? .012 : 0) - (player.reload > 0 ? .15 : 0), gun.position.z + (-.5 - gun.position.z) * Math.min(1, dt * 12));
  hurt = Math.max(0, hurt - dt * 2); marker -= dt;
  feed = feed.filter(f => (f.t -= dt) > 0).slice(0, 5);
  hud();
}
function hud() {
  const t = Math.max(0, Math.ceil(time));
  $('timer').textContent = `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`;
  $('rScore').textContent = 'RED ' + Math.floor(score[0]);
  $('bScore').textContent = Math.floor(score[1]) + ' BLUE';
  $('wins').textContent = `Round ${round}. Wins ${wins[0]} to ${wins[1]}. You are ${NAMES[player.team]}.`;
  $('points').innerHTML = points.map(p => `<span class="${p.owner < 0 ? '' : p.owner ? 'blue' : 'red'}">${p.name} ${Math.round(Math.abs(p.cap) * 100)}%</span>`).join('');
  $('hp').textContent = Math.ceil(player.hp); $('hpBar').style.width = player.hp + '%';
  $('stam').textContent = Math.ceil(player.stam); $('stBar').style.width = player.stam + '%';
  $('ammo').textContent = player.reload > 0 ? 'Recharging' : `${player.ammo} / 30 ▮`;
  $('feed').innerHTML = feed.map(f => `<div>${f.html}</div>`).join('');
  $('hurt').style.opacity = hurt;
  $('cross').className = marker > 0 ? 'hit' : '';
  $('board').hidden = !keys.Tab;
  if (keys.Tab) $('board').innerHTML = table();
  const x = $('radar').getContext('2d'), k = 4 / S;
  x.clearRect(0, 0, 136, 104);
  x.fillStyle = '#a98';
  grid.forEach((row, j) => row.forEach((v, i) => { if (v) x.fillRect(i * 4, j * 4, 4, 4); }));
  x.fillStyle = '#fff';
  for (const p of points) x.fillText(p.name, p.x * k - 3, p.z * k + 3);
  for (const a of actors) {
    if (a.dead || (a.team !== player.team && !(a.spot > 0))) continue;
    x.fillStyle = a.isPlayer ? '#3f3' : a.team ? '#57a6ff' : '#ff5a47';
    x.fillRect(a.x * k - 2, a.z * k - 2, 4, 4);
  }
}

buildWorld(0);
let last = 0;
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now;
  if (state === 'playing') step(dt);
  if (state === 'menu') {
    clock += dt;
    camera.position.set(W * S / 2 + Math.cos(clock * .08) * 40, 24, H * S / 2 + Math.sin(clock * .08) * 40);
    camera.lookAt(W * S / 2, 0, H * S / 2);
    if (gun) gun.visible = false;
  } else {
    camera.position.set(player.x, player.y + (player.dead ? .5 : 1.6), player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
  }
  if (camera.fov !== +$('fov').value) { camera.fov = +$('fov').value; camera.updateProjectionMatrix(); }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
