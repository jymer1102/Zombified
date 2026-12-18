// The sewers: a network of tunnels under the streets, reached through manholes (press E: the heavy cast-iron cover scrapes and strains open, then you climb down the ladder),
// storm drains along the kerbs that spilled blood flows into, and the dying survivor you meet when the game starts.
// Everything here extends World (see installSewer at the bottom of world.js), the same way worlddecor.js does.
//   * the tunnels are built from a grid of 2 m cells (floor, walls and ceiling merged into big boxes, no overlapping faces)
//   * the sewer floor is at y = SY, the ceiling at CEIL; the surface ground slab (y -1 .. 0) sits above it, so nothing on the surface can see or hit anything down here
//   * zombies get their own path grid (Nav.bS) and a distance field to every ladder, so they can climb out of the manholes and go back down
import * as THREE from 'three';
import { clamp, TAU } from './util.js';
import { artTex } from './art.js';

export const SY = -5.2;       // the sewer floor
export const CEIL = -1.25;    // underside of the sewer ceiling
const CS = 2, C0 = -47, CN = 47;                 // the cell grid: 47 x 47 cells of 2 m, boundaries on odd numbers
const NAV_N = 200, NAV_CELL = 0.5, NAV_O = -50;   // (same numbers as Nav in world.js)
const HOLE = 0.42;                                // half width of a manhole shaft

// open areas of the sewer (x0, x1, z0, z1): every boundary is an odd number so they line up with the cells
const RECTS = [
  [-3, 5, -47, -39, 'room'],          // the chamber you wake up in
  [-17, 17, -45, -41, 'tunnel'],      // the tunnel under the north street
  [-17, -13, -45, 45, 'tunnel'], [13, 17, -45, 45, 'tunnel'],      // under the two long streets
  [-45, 45, -17, -13, 'tunnel'], [-45, 45, 13, 17, 'tunnel'],      // under the two cross streets
  [-1, 3, -41, -17, 'tunnel'],        // the link from the chamber to the plaza street
];
// manholes: x, z are cell centres (even numbers). The first one is right next to where you start on the surface.
const MANHOLES = [[4, -44], [-16, -30], [14, -28], [-14, 28], [16, 30], [-30, -16], [30, 14], [-30, 14], [30, -16], [2, -16], [0, 14]];

export const SURVIVOR_SCRIPT = [
  { t: 'The zombies...' }, { pause: 1.0 }, { t: ' they ' }, { note: '*cough*', sfx: 'cough', d: 1.3 }, { t: ' killed us all...' }, { pause: 1.2 },
  { t: ' I was the last survivor...' }, { pause: 1.3 }, { t: ' Make me ' }, { note: '*sputter*', sfx: 'sputter', d: 1.5 }, { t: ' proud and kill them all...' }, { pause: 1.3 },
  { t: ' I believe in you.' },
];

function ironTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#2a2623'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#161412'; g.lineWidth = 6; for (const r of [118, 100, 56]) { g.beginPath(); g.arc(128, 128, r, 0, TAU); g.stroke(); }
  g.fillStyle = '#3a342f'; for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { const x = 38 + i * 15, y = 38 + j * 15; if (Math.hypot(x - 128, y - 128) < 52) { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.fill(); } }
  g.save(); g.translate(128, 128); g.fillStyle = '#4a423a'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText('CITY SEWER', 0, -66); g.fillText('DEPT. OF WORKS', 0, 80); g.restore();
  for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(' + (90 + Math.random() * 60 | 0) + ',' + (50 + Math.random() * 30 | 0) + ',20,' + Math.random() * 0.12 + ')'; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }   // rust
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function waterTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#34402c'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) { const x = Math.random() * 128, y = Math.random() * 128; g.strokeStyle = 'rgba(' + (120 + Math.random() * 60 | 0) + ',' + (150 + Math.random() * 50 | 0) + ',110,' + (0.12 + Math.random() * 0.2) + ')'; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + 14, y - 5, x + 26, y + 5, x + 44, y); g.stroke(); g.beginPath(); g.moveTo(x - 128, y); g.bezierCurveTo(x - 114, y - 5, x - 102, y + 5, x - 84, y); g.stroke(); }
  for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(30,24,16,' + Math.random() * 0.35 + ')'; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 7, 0, TAU); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function installSewer(World) {
  Object.assign(World.prototype, {
    // ---------------------------------------------------------------- the grid
    sewerOpen(x, z) { const i = Math.floor((x - C0) / CS), j = Math.floor((z - C0) / CS); return i >= 0 && j >= 0 && i < CN && j < CN && this.sewerGrid[j * CN + i] === 1; },
    /** the world is registered as having fixtures (manholes, drains) that cars and props must stay clear of */
    fixture(x, z, r) { this.fixtures.push({ x, z, r }); },
    fixtureNear(x, z, hx, hz) { for (const f of this.fixtures) if (Math.abs(f.x - x) < f.r + hx && Math.abs(f.z - z) < f.r + hz) return true; return false; },

    buildSewer() {
      const T = this.T, M = this.mats, std = (t, o) => new THREE.MeshStandardMaterial({ map: t ? t.map : null, bumpMap: t ? t.bump : null, bumpScale: o.bump ?? 1.5, roughness: o.r ?? 0.8, metalness: o.m ?? 0, color: o.c ?? 0xffffff });
      M.sbrick = std(T.brick, { c: 0x6c7a66, r: 0.55, bump: 2.2 }); M.sfloor = std(T.concrete, { c: 0x4a4d44, r: 0.35, m: 0.08 }); M.sceil = std(T.concrete, { c: 0x3d403a, r: 0.9 }); M.spipe = std(T.metal, { c: 0x6a5a46, r: 0.5, m: 0.6 });
      this.fixtures = this.fixtures || []; this.manholes = []; this.drains = []; this.sewerSpawn = []; this.sewerLamps = [];
      const grid = new Uint8Array(CN * CN); this.sewerGrid = grid;
      for (const [x0, x1, z0, z1] of RECTS) for (let j = Math.round((z0 - C0) / CS); j < Math.round((z1 - C0) / CS); j++) for (let i = Math.round((x0 - C0) / CS); i < Math.round((x1 - C0) / CS); i++) grid[j * CN + i] = 1;
      const open = (i, j) => i >= 0 && j >= 0 && i < CN && j < CN && grid[j * CN + i] === 1, cx = (i) => C0 + i * CS, H = CEIL - (SY - 0.4);
      const holeCell = new Set(MANHOLES.map(([x, z]) => Math.floor((z - C0) / CS) * CN + Math.floor((x - C0) / CS)));
      // floor and ceiling: one box per run of open cells in a row
      for (let j = 0; j < CN; j++) {
        let i = 0;
        while (i < CN) {
          if (!open(i, j)) { i++; continue; } let k = i; while (k < CN && open(k, j)) k++;
          const x0 = cx(i), x1 = cx(k), z0 = cx(j), z1 = cx(j + 1);
          this.box('sfloor', (x0 + x1) / 2, SY - 0.2, (z0 + z1) / 2, x1 - x0, 0.4, z1 - z0, { uv: 2, surf: 'concrete' });
          // ceiling: the cells with a manhole in them get a square hole
          let a = i; for (let q = i; q <= k; q++) {
            if (q === k || holeCell.has(j * CN + q)) {
              if (q > a) { const xa = cx(a), xb = cx(q); this.box('sceil', (xa + xb) / 2, CEIL + 0.2, (z0 + z1) / 2, xb - xa, 0.4, z1 - z0, { uv: 2 }); }
              if (q < k) a = q + 1;
            }
          }
          i = k;
        }
      }
      // walls: one box per run of cells whose neighbour on that side is solid
      const wall = (alongX, fixed, a, b, dir) => {   // a..b along the wall, `fixed` = the wall plane, dir = which side the solid is on
        const w = b - a, mid = (a + b) / 2, y = (SY - 0.4 + CEIL) / 2, off = fixed + dir * 0.2;
        if (alongX) this.box('sbrick', mid, y, off, w, H, 0.4, { uv: 2, surf: 'concrete' }); else this.box('sbrick', off, y, mid, 0.4, H, w, { uv: 2, surf: 'concrete' });
      };
      for (let j = 0; j < CN; j++) for (const dj of [-1, 1]) { let i = 0; while (i < CN) { if (!(open(i, j) && !open(i, j + dj))) { i++; continue; } let k = i; while (k < CN && open(k, j) && !open(k, j + dj)) k++; wall(true, dj < 0 ? cx(j) : cx(j + 1), cx(i), cx(k), dj); i = k; } }
      for (let i = 0; i < CN; i++) for (const di of [-1, 1]) { let j = 0; while (j < CN) { if (!(open(i, j) && !open(i + di, j))) { j++; continue; } let k = j; while (k < CN && open(i, k) && !open(i + di, k)) k++; wall(false, di < 0 ? cx(i) : cx(i + 1), cx(j), cx(k), di); j = k; } }
      // ceiling ribs, pipes along the walls, and the cage lamps
      const pipe = (x, y, z, len, alongX, r = 0.11) => { const g = new THREE.CylinderGeometry(r, r, len, 10); if (alongX) g.rotateZ(Math.PI / 2); else g.rotateX(Math.PI / 2); g.translate(x, y, z); this.batch('spipe').push(g); };
      const lampAt = (x, z) => { this.box('bulb', x, CEIL - 0.1, z, 0.22, 0.07, 0.22, { collide: false }); this.box('dark', x, CEIL - 0.06, z, 0.34, 0.03, 0.34, { collide: false }); const l = this.lamp(x, CEIL - 0.4, z, { color: 0xffbf70, power: 0.8, range: 11, flicker: this.rng.chance(0.4) ? 'unstable' : 'subtle', glow: 0.8 }); this.sewerLamps.push(l); };
      for (const [x0, x1, z0, z1, kind] of RECTS) {
        const alongX = (x1 - x0) > (z1 - z0), L = alongX ? x1 - x0 : z1 - z0, midx = (x0 + x1) / 2, midz = (z0 + z1) / 2, wd = alongX ? z1 - z0 : x1 - x0;
        if (kind === 'room') { lampAt(midx - 2, midz + 2); lampAt(midx + 2, midz + 2); continue; }
        for (let t = -L / 2 + 4; t < L / 2 - 2; t += 8) { const x = alongX ? midx + t : midx, z = alongX ? midz : midz + t; lampAt(x, z); this.sewerSpawn.push({ x: x + (alongX ? 3 : 0), z: z + (alongX ? 0 : 3) }); }
        for (const side of [-1, 1]) { const off = side * (wd / 2 - 0.35); if (alongX) pipe(midx, CEIL - 0.4, midz + off, L, true); else pipe(midx + off, CEIL - 0.4, midz, L, false); }
        for (let t = -L / 2 + 2; t < L / 2; t += 4) { if (alongX) this.box('sbrick', midx + t, CEIL - 0.1, midz, 0.35, 0.22, wd, { collide: false }); else this.box('sbrick', midx, CEIL - 0.1, midz + t, wd, 0.22, 0.35, { collide: false }); }   // arch ribs
      }
      // keep the sewer spawn points that are really open and not in the start chamber
      this.sewerSpawn = this.sewerSpawn.filter((p) => this.sewerOpen(p.x, p.z) && Math.hypot(p.x - 1, p.z + 43) > 14);
      // the murky water running down the middle of every tunnel (it scrolls, see updateSewer)
      this.sewerWaterTex = waterTexture(); const wmat = new THREE.MeshStandardMaterial({ map: this.sewerWaterTex, color: 0x9aa890, roughness: 0.08, metalness: 0.25, transparent: true, opacity: 0.8, depthWrite: false });
      RECTS.forEach(([x0, x1, z0, z1, kind], ri) => {
        if (kind === 'room') return; const alongX = (x1 - x0) > (z1 - z0), L = alongX ? x1 - x0 : z1 - z0, w = 1.5;
        const g = new THREE.PlaneGeometry(alongX ? L : w, alongX ? w : L); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (alongX ? L : w) / 3, uv.getY(i) * (alongX ? w : L) / 3);
        const m = new THREE.Mesh(g, wmat); m.position.set((x0 + x1) / 2, SY + 0.025, (z0 + z1) / 2); m.renderOrder = 1; this.group.add(m);
      });
      for (const [mx, mz] of MANHOLES) this.manhole(mx, mz);
      this.drainsBuild();
      this.sewerNav();
      this.buildSurvivor();
    },

    // ---------------------------------------------------------------- manholes
    manhole(x, z) {
      const id = this.manholes.length, grp = new THREE.Group(); grp.position.set(x, 0, z); this.group.add(grp);
      const iron = new THREE.MeshStandardMaterial({ map: this.ironTex || (this.ironTex = ironTexture()), roughness: 0.55, metalness: 0.7 });
      const rim = new THREE.Mesh(new THREE.RingGeometry(HOLE - 0.005, HOLE + 0.11, 28), new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.6, metalness: 0.7 })); rim.rotation.x = -Math.PI / 2; rim.position.y = 0.013; rim.receiveShadow = true; grp.add(rim);
      const holeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, '#000'); r.addColorStop(0.7, '#050504'); r.addColorStop(1, '#1a1814'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
      const hole = new THREE.Mesh(new THREE.CircleGeometry(HOLE, 28), new THREE.MeshBasicMaterial({ map: holeTex })); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.011; grp.add(hole);
      const cover = new THREE.Mesh(new THREE.CylinderGeometry(HOLE + 0.04, HOLE + 0.04, 0.07, 30), [new THREE.MeshStandardMaterial({ color: 0x24211e, roughness: 0.6, metalness: 0.7 }), iron, new THREE.MeshStandardMaterial({ color: 0x24211e, roughness: 0.8, metalness: 0.5 })]); cover.position.y = 0.04; cover.castShadow = true; cover.receiveShadow = true; grp.add(cover);
      const m = { id, x, z, grp, cover, open: false, anim: null, t: 0, coverX: 0, dSew: null, dSurf: null, fast: false, sound: 0 };
      this.manholes.push(m); this.fixture(x, z, 1.1);
      // the ceiling around the hole (the cell has no ceiling of its own)
      for (const [x0, x1, z0, z1] of [[x - 1, x - HOLE, z - 1, z + 1], [x + HOLE, x + 1, z - 1, z + 1], [x - HOLE, x + HOLE, z - 1, z - HOLE], [x - HOLE, x + HOLE, z + HOLE, z + 1]]) this.box('sceil', (x0 + x1) / 2, CEIL + 0.2, (z0 + z1) / 2, x1 - x0, 0.4, z1 - z0, { uv: 1 });
      // the shaft: a square tube from the ceiling of the tunnel up to the street, with the ladder on its north wall
      const T = 0.2, hs = HOLE + T / 2, top = 0.0, bot = CEIL - 0.4, mid = (top + bot) / 2, hh = top - bot;
      this.box('sbrick', x, mid, z - hs, 2 * HOLE + 2 * T, hh, T, { collide: false, uv: 1 }); this.box('sbrick', x, mid, z + hs, 2 * HOLE + 2 * T, hh, T, { collide: false, uv: 1 });
      this.box('sbrick', x - hs, mid, z, T, hh, 2 * HOLE, { collide: false, uv: 1 }); this.box('sbrick', x + hs, mid, z, T, hh, 2 * HOLE, { collide: false, uv: 1 });
      const lz = z - HOLE + 0.04; for (const sx of [-0.2, 0.2]) this.box('metal', x + sx, (SY + 0.2 + top) / 2, lz, 0.04, top - SY - 0.2, 0.05, { collide: false });
      for (let y = SY + 0.4; y < -0.1; y += 0.3) this.box('metal', x, y, lz + 0.01, 0.44, 0.035, 0.04, { collide: false });
      // (the floor under the shaft is wet: a little puddle of light from the hole when it is open is done by the lamp below)
      return m;
    },
    /** the manhole you could use from here: above ground within 2.4 m, or at the foot of its ladder in the sewer */
    manholeNear(x, z, y) {
      const under = y < -2; let best = null, bd = 2.4;
      for (const m of this.manholes) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; best = m; } }
      return best ? { m: best, under } : null;
    },
    /** start the cover sliding. `fast` = something is pushing it from below (a zombie): a quick bang instead of the slow struggle */
    openManhole(m, fast = false, fromBelow = false) {
      if (m.open || m.anim) return; m.anim = { t: 0, dur: fast ? 0.7 : fromBelow ? 3.6 : 3.2, fast, below: fromBelow, push: -1 }; const G = this.game;
      if (G && !fast) G.audio.play('scrape', { vol: 0.9, pos: { x: m.x, y: 0.2, z: m.z }, jitter: false });
    },
    manholeOpenAmount(m) { return m.open ? 1 : m.anim ? m.coverX / 1.05 : 0; },
    updateManholes(dt) {
      const G = this.game, U = new THREE.Vector3(0, 1, 0);
      // progress against time: three heavy pushes with the cover stuck in between (the slow version); a single shove for the fast one
      const SLOW = [[0, 0], [0.1, 0], [0.22, 0.08], [0.3, 0.08], [0.45, 0.27], [0.56, 0.27], [0.62, 0.28], [0.8, 0.64], [0.88, 0.64], [1, 1]], FAST = [[0, 0], [0.25, 0.05], [0.4, 0.7], [1, 1]];
      for (const m of this.manholes) {
        if (!m.anim) continue; const A = m.anim; A.t += dt; const k = clamp(A.t / A.dur, 0, 1), K = A.fast ? FAST : SLOW; let i = 0; while (i < K.length - 2 && k > K[i + 1][0]) i++;
        const a = K[i], b = K[i + 1], f = clamp((k - a[0]) / (b[0] - a[0]), 0, 1), e = f * f * (3 - 2 * f), p = a[1] + (b[1] - a[1]) * e, moving = b[1] > a[1] + 0.001 && f < 1;
        // strain: while it is stuck the cover shakes in its seat; while it moves it grinds, lifts a little and turns
        const strain = !moving && k < 0.95 ? 1 : 0, sh = (Math.random() - 0.5) * 0.012 * strain;
        m.coverX = p * 1.05; m.cover.position.set(m.coverX + sh, 0.04 + (moving ? 0.012 + 0.012 * Math.sin(f * Math.PI) : 0), sh * 0.6); m.cover.rotation.set(sh * 2, p * 0.5 + sh, sh * 2);
        if (G) {
          const pos = { x: m.x + m.coverX, y: 0.1, z: m.z };
          if (moving && Math.random() < dt * 14) { G.gore.dust.burst(pos.x - 0.3, 0.05, pos.z, U, 1, 0.3, 1.4, 70, 0.12, 0.3, 0.5, 1.1); G.gore.sparks.burst(pos.x - 0.45, 0.03, pos.z, U, 1, 1, 3, 80, 0.008, 0.016, 0.1, 0.3); }
          const pushIdx = k < 0.1 ? 0 : k < 0.3 ? 1 : k < 0.56 ? 2 : k < 0.88 ? 3 : 4;   // the start of each new push: a grinding sound, a jolt, a grunt of effort
          if (!A.fast && pushIdx !== A.push) { A.push = pushIdx; if (pushIdx > 0) { G.audio.play('scrape', { vol: 0.8, pos, jitter: true, rate: 0.9 + Math.random() * 0.2 }); const d = Math.hypot(G.player.x - m.x, G.player.z - m.z); if (d < 4) G.shake(0.35, 0.03); } }
          if (A.below && A.push === 0 && Math.random() < dt * 6) G.gore.dust.burst(m.x, CEIL - 0.1, m.z, new THREE.Vector3(0, -1, 0), 1, 0.2, 0.8, 60, 0.1, 0.2, 0.5, 1);   // grit falls on you while you push from below
        }
        if (k >= 1) {
          m.anim = null; m.open = true; m.coverX = 1.05; m.cover.position.set(1.05, 0.04, 0); m.cover.rotation.set(0, 0.5, 0);
          if (G) { G.audio.play(A.fast ? 'crash' : 'smash', { vol: A.fast ? 0.7 : 0.55, pos: { x: m.x + 1, y: 0.2, z: m.z }, rate: A.fast ? 1.2 : 1.5 }); G.gore.dust.burst(m.x + 1.0, 0.1, m.z, U, 8, 1, 4, 80, 0.3, 0.7, 0.6, 1.4); G.zombies.noise(m.x, m.z, 14); }
          if (m.onOpen) { const f2 = m.onOpen; m.onOpen = null; f2(); }
        }
      }
    },
    closeManholes() { for (const m of this.manholes) { m.open = false; m.anim = null; m.coverX = 0; m.cover.position.set(0, 0.04, 0); m.cover.rotation.set(0, 0, 0); m.onOpen = null; } },

    // ---------------------------------------------------------------- storm drains
    drainsBuild() {
      // grates sit in the gutter, just off the kerb on the street side; blood that runs along the ground finds them (see Gore.flowToDrain)
      const pts = [];
      for (const z of [-36, -24, -8, 8, 24, 36]) for (const sx of [-1, 1]) { pts.push([sx * 12.85, z, 0]); pts.push([sx * 17.15, z + 5, 0]); }
      for (const x of [-36, -24, -8, 8, 24, 36]) for (const sz of [-1, 1]) { pts.push([x, sz * 12.85, 1]); pts.push([x + 5, sz * 17.15, 1]); }
      for (const [x, z, axis] of pts) {
        const hx = axis ? 0.5 : 0.28, hz = axis ? 0.28 : 0.5;
        if (this.fixtureNear(x, z, hx + 0.5, hz + 0.5) || Math.abs(x) > 44 || Math.abs(z) > 44) continue;
        if (!this.propFree(x, z, hx, hz, 0.3, 0.05, 1)) continue;
        // (the sidewalks of the blocks are 0.1 high; the grate is in the road beside them)
        this.box('dark', x, 0.012, z, hx * 2 + 0.06, 0.024, hz * 2 + 0.06, { collide: false });
        for (let i = -3; i <= 3; i++) { if (axis) this.box('metal', x + i * 0.14, 0.02, z, 0.045, 0.02, hz * 2, { collide: false }); else this.box('metal', x, 0.02, z + i * 0.14, hx * 2, 0.02, 0.045, { collide: false }); }
        this.box('metal', x, 0.017, z, axis ? hx * 2 + 0.08 : 0.04, 0.012, axis ? 0.04 : hz * 2 + 0.08, { collide: false });
        this.drains.push({ x, z, axis, wet: 0 }); this.fixture(x, z, 0.8);
      }
    },
    /** the nearest storm drain to a point (within `max` m) or null */
    drainNear(x, z, max = 5.5) { let best = null, bd = max; for (const d of this.drains) { const h = Math.hypot(d.x - x, d.z - z); if (h < bd) { bd = h; best = d; } } return best; },

    // ---------------------------------------------------------------- navigation under the street
    sewerNav() {
      const nav = this.nav; nav.bS = new Uint8Array(NAV_N * NAV_N).fill(1); const PAD = 0.4;
      for (let j = 0; j < NAV_N; j++) for (let i = 0; i < NAV_N; i++) {
        const x = NAV_O + (i + 0.5) * NAV_CELL, z = NAV_O + (j + 0.5) * NAV_CELL;
        if (this.sewerOpen(x, z) && this.sewerOpen(x - PAD, z - PAD) && this.sewerOpen(x + PAD, z - PAD) && this.sewerOpen(x - PAD, z + PAD) && this.sewerOpen(x + PAD, z + PAD) && this.sewerOpen(x - PAD, z) && this.sewerOpen(x + PAD, z) && this.sewerOpen(x, z - PAD) && this.sewerOpen(x, z + PAD)) nav.bS[j * NAV_N + i] = 0;
      }
      for (const m of this.manholes) m.dSew = nav.bfs(nav.bS, nav.freeNear(nav.bS, m.x, m.z + 0.8));   // the way to the foot of each ladder
      this.manholeSurface();
    },
    /** distance fields over the street to each manhole (they change when a car moves, so this is redone with the rest of the navigation) */
    manholeSurface() { const nav = this.nav; for (const m of this.manholes) m.dSurf = nav.bfs(nav.bz, nav.freeNear(nav.bz, m.x + 0.3, m.z + 1.2)); },
    nearestOpenManhole(x, z, needOpen = true) { let best = null, bd = 1e9; for (const m of this.manholes) { if (needOpen && !m.open) continue; const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; best = m; } } return best; },

    // ---------------------------------------------------------------- the dying survivor
    buildSurvivor() {
      const std = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }), grp = new THREE.Group();
      const X = -1.1, Z = -46.85; grp.position.set(X, SY, Z); this.group.add(grp);
      const skin = std(0xb98e72, 0.7), jacket = std(0x3b4a34, 0.95), pants = std(0x5a5240, 0.95), boot = std(0x1a1512, 0.7), dark = std(0x171a18, 0.8), blood = new THREE.MeshStandardMaterial({ color: 0x4a0508, roughness: 0.25, metalness: 0 });
      const mesh = (geo, mat, x, y, z, p = grp) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };
      // sitting against the wall (the wall is behind him, towards -z), legs stretched out in front
      mesh(new THREE.BoxGeometry(0.46, 0.2, 0.3), pants, 0, 0.16, 0.2);                                              // hips
      for (const s of [-1, 1]) { mesh(new THREE.BoxGeometry(0.17, 0.17, 0.52), pants, 0.12 * s, 0.1, 0.58); mesh(new THREE.BoxGeometry(0.15, 0.15, 0.5), pants, 0.12 * s + 0.03 * s, 0.09, 1.06); mesh(new THREE.BoxGeometry(0.17, 0.12, 0.3), boot, 0.15 * s, 0.08, 1.4); }
      const torso = new THREE.Group(); torso.position.set(0, 0.26, 0.12); torso.rotation.x = -0.12; grp.add(torso);
      mesh(new THREE.BoxGeometry(0.5, 0.6, 0.28), jacket, 0, 0.3, 0, torso); mesh(new THREE.BoxGeometry(0.46, 0.34, 0.06), dark, 0, 0.34, 0.16, torso);   // chest rig
      for (const x of [-0.12, 0, 0.12]) mesh(new THREE.BoxGeometry(0.08, 0.12, 0.05), std(0x2a2c22), x, 0.28, 0.2, torso);
      const wound = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), blood); wound.position.set(0.06, 0.08, 0.146); wound.scale.set(1.1, 1.3, 1); torso.add(wound);   // the stomach wound, soaked through the jacket
      const head = new THREE.Group(); head.position.set(0, 0.7, 0.02); torso.add(head); head.rotation.set(0.1, 0, 0.35);
      mesh(new THREE.SphereGeometry(0.115, 14, 12), skin, 0, 0.1, 0, head); mesh(new THREE.SphereGeometry(0.12, 14, 8, 0, TAU, 0, 1.2), std(0x2a1c12, 0.95), 0, 0.12, -0.012, head);   // head + short hair
      mesh(new THREE.BoxGeometry(0.06, 0.07, 0.05), skin, 0, -0.01, 0.0, head); mesh(new THREE.BoxGeometry(0.22, 0.02, 0.01), blood, 0, 0.0, 0.106, head); mesh(new THREE.BoxGeometry(0.03, 0.12, 0.012), blood, 0.04, 0.0, 0.11, head);   // neck, blood on the mouth / chin
      const eyes = []; for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.013, 8, 6), dark, 0.04 * s, 0.12, 0.106, head); eyes.push(e); }
      const armL = new THREE.Group(); armL.position.set(-0.3, 0.52, 0); torso.add(armL); mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), jacket, 0, -0.18, 0, armL); const foreL = new THREE.Group(); foreL.position.set(0, -0.36, 0); armL.add(foreL); mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), jacket, 0, -0.15, 0, foreL); mesh(new THREE.BoxGeometry(0.09, 0.09, 0.07), skin, 0, -0.33, 0, foreL);
      const armR = new THREE.Group(); armR.position.set(0.3, 0.52, 0); torso.add(armR); mesh(new THREE.BoxGeometry(0.12, 0.36, 0.12), jacket, 0, -0.18, 0, armR); const foreR = new THREE.Group(); foreR.position.set(0, -0.36, 0); armR.add(foreR); mesh(new THREE.BoxGeometry(0.1, 0.3, 0.1), jacket, 0, -0.15, 0, foreR); mesh(new THREE.BoxGeometry(0.09, 0.09, 0.07), skin, 0, -0.33, 0, foreR);
      armL.rotation.set(-0.7, 0, 0.2); foreL.rotation.set(-1.9, 0.5, 0);      // the left hand is pressed against the stomach
      armR.rotation.set(0.1, 0, -0.35); foreR.rotation.set(-0.15, 0, 0);      // the right arm hangs beside him on the floor
      // what he left lying around: a pistol, an empty magazine, a dead torch with a cracked lens, a canvas bag
      mesh(new THREE.BoxGeometry(0.2, 0.05, 0.1), dark, 0.55, 0.03, 0.55).rotation.y = 0.6; mesh(new THREE.BoxGeometry(0.06, 0.1, 0.03), dark, 0.75, 0.03, 0.8).rotation.y = 1.1;
      mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8), std(0x2a2a2e, 0.4, 0.6), -0.6, 0.03, 0.6).rotation.z = Math.PI / 2; mesh(new THREE.BoxGeometry(0.4, 0.18, 0.28), std(0x4a4a34, 1), -0.75, 0.09, 0.2);
      // blood: a pool that keeps growing and a long smear where he dragged himself to the wall
      const poolMat = new THREE.MeshStandardMaterial({ map: artTex('decals/blood_pool.webp'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.1, metalness: 0 });
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat); pool.rotation.x = -Math.PI / 2; pool.position.set(X + 0.15, SY + 0.03, Z + 0.55); pool.scale.set(0.9, 0.9, 1); pool.renderOrder = 2; this.group.add(pool);
      const smearMat = new THREE.MeshStandardMaterial({ map: artTex('decals/blood_smear_0.webp'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.2 });
      for (const [dx, dz, w, rot] of [[0.6, 2.6, 2.6, 1.57 + 0.1], [-0.2, 3.2, 1.8, 1.57 - 0.15]]) { const sm = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.7), smearMat); sm.rotation.set(-Math.PI / 2, 0, rot); sm.position.set(X + dx, SY + 0.032, Z + dz - 0.6); sm.renderOrder = 2; this.group.add(sm); }
      const lamp = this.lamp(X + 0.9, SY + 0.35, Z + 1.0, { color: 0xffb060, power: 0.6, range: 9, flicker: 'dying', glow: 0.9 });
      // (the torch is the light source: a lantern on the floor beside him)
      mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 10), std(0x3a2e1c, 0.6, 0.5), 0.9, 0.1, 1.0); mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), 0.9, 0.22, 1.0);
      this.survivor = { grp, torso, head, armL, armR, foreL, foreR, eyes, pool, state: 'alive', t: 0, talked: false, x: X, z: Z + 0.7, lamp, breath: 0, poolK: 0.7, dlg: null };
      this.fixture(X, Z + 1, 1.8);
    },
    survivorInteractable(P) { const S = this.survivor; return S && S.state === 'alive' && !S.dlg && P.y < -2 && Math.hypot(P.x - S.x, P.z - S.z) < 3.2 ? S : null; },
    startDialogue() {
      const S = this.survivor, G = this.game; if (!S || S.dlg || S.state !== 'alive') return;
      S.dlg = { i: 0, k: 0, wait: 0.6, html: '', done: false, skip: false, after: 0 }; S.talked = true; G.player.frozenT = 1e6; G.player.faceTarget = { x: S.x, z: S.z, y: SY + 0.8 };
    },
    skipDialogue() { const S = this.survivor; if (S && S.dlg && !S.dlg.done) S.dlg.skip = true; },
    updateSurvivor(dt, t) {
      const S = this.survivor; if (!S) return; const G = this.game; S.t += dt;
      // he is still breathing: slow, ragged breaths, and the head rolls a little
      if (S.state === 'alive') { const br = Math.sin(S.t * 2.2) * 0.5 + 0.5; S.torso.scale.set(1, 1 + br * 0.025, 1 + br * 0.03); S.head.rotation.z = 0.35 + Math.sin(S.t * 0.7) * 0.05; S.armL.rotation.x = -0.7 + br * 0.04; S.poolK = Math.min(1.9, S.poolK + dt * 0.012); }
      else if (S.state === 'dead') { S.poolK = Math.min(3.2, S.poolK + dt * 0.12); S.head.rotation.z = lerpTo(S.head.rotation.z, 0.75, dt * 1.5); S.head.rotation.x = lerpTo(S.head.rotation.x, 0.55, dt * 1.5); S.armL.rotation.x = lerpTo(S.armL.rotation.x, 0.05, dt * 1.2); S.foreL.rotation.x = lerpTo(S.foreL.rotation.x, -0.2, dt * 1.2); S.torso.scale.set(1, 1, 1); S.lamp.flicker = 'dying'; }
      S.pool.scale.set(S.poolK, S.poolK, 1);
      const D = S.dlg; if (!D) { return; }
      if (D.done) { D.after -= dt; if (D.after <= 0) { G.hud.subtitle('', ''); S.dlg = null; } return; }
      const SC = SURVIVOR_SCRIPT;
      if (D.wait > 0) { D.wait -= dt; } else if (D.i >= SC.length) {   // the last word is out: a long breath, and he is gone
        D.done = true; D.after = 3.2; S.state = 'dead'; G.audio.play('lastbreath', { vol: 0.8, jitter: false, pos: { x: S.x, y: SY + 0.6, z: S.z }, ref: 6 });
        G.hud.subtitle('', '<i style="color:#9a8a6a;font-size:24px">He is gone.</i>'); G.player.frozenT = 0.6; G.onSurvivorDied && G.onSurvivorDied(); return;
      } else {
        const tk = SC[D.i];
        if (tk.pause) { D.wait = D.skip ? 0 : tk.pause; D.i++; }
        else if (tk.note) { D.html += '<i style="color:#9a8a6a;font-size:24px">' + tk.note + '</i>'; if (tk.sfx) G.audio.play(tk.sfx, { vol: 0.9, jitter: true, pos: { x: S.x, y: SY + 0.8, z: S.z }, ref: 6 }); S.torso.rotation.x = -0.3; D.wait = D.skip ? 0.05 : tk.d; D.i++; D.k = 0; }
        else { const s = tk.t; if (D.skip) { D.html += s.slice(D.k); D.k = s.length; } else if (D.k < s.length) { const ch = s[D.k++]; D.html += ch; D.wait = (0.05 + Math.random() * 0.07) * (D.i > 9 ? 1.5 : 1) * (ch === '.' ? 3 : ch === ' ' ? 0.6 : 1); } if (D.k >= s.length) { D.i++; D.k = 0; } }
      }
      S.torso.rotation.x = lerpTo(S.torso.rotation.x, -0.12, dt * 3);
      G.hud.subtitle('DYING SURVIVOR', D.html);
    },

    // ---------------------------------------------------------------- per frame
    updateSewer(dt, t) {
      if (this.sewerWaterTex) { this.sewerWaterTex.offset.x = (t * 0.03) % 1; this.sewerWaterTex.offset.y = (t * 0.012) % 1; }
      this.updateManholes(dt); this.updateSurvivor(dt, t);
    },
  });
}
function lerpTo(a, b, k) { return a + (b - a) * Math.min(1, k); }
