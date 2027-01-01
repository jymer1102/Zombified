// The sewers: a network of tunnels under the streets, reached through manholes (press E: the heavy cast-iron cover scrapes and strains open, then you climb down the ladder),
// storm drains along the kerbs that spilled blood flows into, and the dying survivor you meet when the game starts.
// Everything here extends World (see installSewer at the bottom of world.js), the same way worlddecor.js does.
//   * the tunnels are built from a grid of 2 m cells (floor, walls and ceiling merged into big boxes, no overlapping faces)
//   * the sewer floor is at y = SY, the ceiling at CEIL; the surface ground slab (y -1 .. 0) sits above it, so nothing on the surface can see or hit anything down here
//   * zombies get their own path grid (Nav.bS) and a distance field to every ladder, so they can climb out of the manholes and go back down
import * as THREE from 'three';
import { clamp, TAU } from './util.js';
import { artTex, liquefy } from './art.js';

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
      M.sbrick = std(T.brick, { c: 0x6c7a66, r: 0.55, bump: 2.2 }); M.sfloor = std(T.concrete, { c: 0x4a4d44, r: 0.35, m: 0.08 }); M.sceil = std(T.concrete, { c: 0x3d403a, r: 0.9 }); M.spipe = std(T.metal, { c: 0x6a5a46, r: 0.5, m: 0.6 }); M.grate = new THREE.MeshStandardMaterial({ map: artTex('surfaces/storm_grate.png'), transparent: true, alphaTest: 0.45, roughness: 0.55, metalness: 0.55, side: THREE.DoubleSide });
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
      const lampAt = (x, z) => { this.box('bulb', x, CEIL - 0.1, z, 0.22, 0.07, 0.22, { collide: false }); this.box('dark', x, CEIL - 0.06, z, 0.34, 0.03, 0.34, { collide: false }); const l = this.lamp(x, CEIL - 0.4, z, { color: 0xffbf70, power: 0.4, range: 9, flicker: this.rng.chance(0.4) ? 'unstable' : 'subtle', glow: 0.8 }); this.sewerLamps.push(l); };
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
      this.sewerWaterTex = artTex('surfaces/sewer_water.jpg', { repeat: true }); const wmat = new THREE.MeshStandardMaterial({ map: this.sewerWaterTex, color: 0xffffff, roughness: 0.14, metalness: 0.15, transparent: true, opacity: 0.93, depthWrite: false });   // (the sewer water picture you made)
      RECTS.forEach(([x0, x1, z0, z1, kind], ri) => {
        if (kind === 'room') return; const alongX = (x1 - x0) > (z1 - z0), L = alongX ? x1 - x0 : z1 - z0, w = 1.5;
        const g = new THREE.PlaneGeometry(alongX ? L : w, alongX ? w : L); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (alongX ? L : w) / 3, uv.getY(i) * (alongX ? w : L) / 3);
        const m = new THREE.Mesh(g, wmat); m.position.set((x0 + x1) / 2, SY + 0.025, (z0 + z1) / 2); m.renderOrder = 1; this.group.add(m);
      });
      for (const [mx, mz] of MANHOLES) this.manhole(mx, mz);
      this.drainsBuild();
      this.sewerNav();
      this.buildSurvivor(); try { this.sewerDecor(); } catch (e) { console.warn('sewer decor failed', e); }
    },

    // ---------------------------------------------------------------- manholes
    manhole(x, z) {
      const id = this.manholes.length, grp = new THREE.Group(); grp.position.set(x, 0, z); this.group.add(grp);
      const iron = new THREE.MeshStandardMaterial({ map: this.ironTex || (this.ironTex = artTex('surfaces/manhole_cover.png')), roughness: 0.62, metalness: 0.45 });   // (the manhole cover picture you made)
      const rim = new THREE.Mesh(new THREE.RingGeometry(HOLE - 0.005, HOLE + 0.11, 28), new THREE.MeshStandardMaterial({ color: 0x1c1a18, roughness: 0.6, metalness: 0.7 })); rim.rotation.x = -Math.PI / 2; rim.position.y = 0.013; rim.receiveShadow = true; grp.add(rim);
      const holeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, '#000'); r.addColorStop(0.7, '#050504'); r.addColorStop(1, '#1a1814'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
      const hole = new THREE.Mesh(new THREE.CircleGeometry(HOLE, 28), new THREE.MeshBasicMaterial({ map: holeTex })); hole.rotation.x = -Math.PI / 2; hole.position.y = 0.011; grp.add(hole);
      const cover = new THREE.Mesh(new THREE.CylinderGeometry(HOLE + 0.04, HOLE + 0.04, 0.07, 30), [new THREE.MeshStandardMaterial({ color: 0x24211e, roughness: 0.6, metalness: 0.7 }), iron, new THREE.MeshStandardMaterial({ color: 0x24211e, roughness: 0.8, metalness: 0.5 })]); cover.position.y = 0.04; cover.castShadow = true; cover.receiveShadow = true; grp.add(cover);
      const m = { id, x, z, grp, cover, open: false, anim: null, prog: 0, held: false, below: false, t: 0, coverX: 0, dSew: null, dSurf: null, fast: false, sound: 0 };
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
      if (m.open || m.anim) return; m.anim = { t: 0, dur: 0.7, fast: true, below: fromBelow };   // (a zombie shoves it from below: a quick bang. The player has to hold E instead, see pushManhole)
    },
    manholeOpenAmount(m) { return m.open ? 1 : m.anim ? m.coverX / 1.05 : m.prog || 0; },
    /** the player is holding E on a shut cover (from above, or from the foot / top of the ladder below): call every frame while it is held. See updateManholes. */
    pushManhole(m, below) { if (!m.open && !m.anim) { m.held = true; m.below = below; } },
    updateManholes(dt) {
      const G = this.game, U = new THREE.Vector3(0, 1, 0);
      // cover travel against effort: three heavy pushes with the cover stuck in between (you keep holding E through the stuck bits); for a zombie it is a single shove
      const SLOW = [[0, 0], [0.1, 0], [0.22, 0.08], [0.3, 0.08], [0.45, 0.27], [0.56, 0.27], [0.62, 0.28], [0.8, 0.64], [0.88, 0.64], [1, 1]], FAST = [[0, 0], [0.25, 0.05], [0.4, 0.7], [1, 1]];
      const travel = (K, k) => { let i = 0; while (i < K.length - 2 && k > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], f = clamp((k - a[0]) / (b[0] - a[0]), 0, 1), e = f * f * (3 - 2 * f); return [a[1] + (b[1] - a[1]) * e, b[1] > a[1] + 0.001 && f < 1]; };
      const CP = [0, 0.3, 0.56, 0.88];   // once it has got past one of these it does not slide back
      const finish = (m, fast) => {
        m.anim = null; m.open = true; m.prog = 1; m.coverX = 1.05; m.cover.position.set(1.05, 0.04, 0); m.cover.rotation.set(0, 0.5, 0);
        if (G) { G.audio.play(fast ? 'crash' : 'smash', { vol: fast ? 0.7 : 0.55, pos: { x: m.x + 1, y: 0.2, z: m.z }, rate: fast ? 1.2 : 1.5 }); G.gore.dust.burst(m.x + 1.0, 0.1, m.z, U, 8, 1, 4, 80, 0.3, 0.7, 0.6, 1.4); G.zombies.noise(m.x, m.z, 14); }
        if (m.onOpen) { const f2 = m.onOpen; m.onOpen = null; f2(); }
      };
      for (const m of this.manholes) {
        if (m.open) continue;
        if (m.anim) {   // pushed open from below by a zombie
          const A = m.anim; A.t += dt; const k = clamp(A.t / A.dur, 0, 1), [p, moving] = travel(FAST, k);
          m.coverX = p * 1.05; m.cover.position.set(m.coverX, 0.04 + (moving ? 0.02 : 0), 0); m.cover.rotation.set(0, p * 0.5, 0);
          if (G && moving && Math.random() < dt * 14) G.gore.dust.burst(m.x + m.coverX - 0.3, 0.05, m.z, U, 1, 0.3, 1.4, 70, 0.12, 0.3, 0.5, 1.1);
          if (k >= 1) finish(m, true); continue;
        }
        const was = m.prog;
        if (m.held) m.prog = Math.min(1, m.prog + dt / 6.5);   // about 6.5 seconds of holding E from start to end
        else if (m.prog > 0) { let fl = 0; for (const c of CP) if (m.prog >= c) fl = c; m.prog = Math.max(fl, m.prog - dt * 0.25); }
        if (m.prog <= 0 && !m.held) continue;
        const [p, moving] = travel(SLOW, m.prog), mv = m.held && m.prog > was && moving, strain = m.held && !mv && m.prog < 0.99;
        const sh = strain ? (Math.random() - 0.5) * 0.014 : 0; m.coverX = p * 1.05;
        m.cover.position.set(m.coverX + sh, 0.04 + (mv ? 0.012 + 0.01 * Math.sin(m.prog * 40) : 0), sh * 0.6); m.cover.rotation.set(sh * 2, p * 0.5 + sh, sh * 2);
        if (G) {
          m.sndT = (m.sndT || 0) - dt; const pos = { x: m.x + m.coverX, y: 0.1, z: m.z };
          if (mv) {
            if (Math.random() < dt * 16) { G.gore.dust.burst(pos.x - 0.3, 0.05, pos.z, U, 1, 0.3, 1.4, 70, 0.12, 0.3, 0.5, 1.1); G.gore.sparks.burst(pos.x - 0.45, 0.03, pos.z, U, 1, 1, 3, 80, 0.008, 0.016, 0.1, 0.3); }
            if (m.sndT <= 0) { m.sndT = 0.9; G.audio.play('scrape', { vol: 0.85, pos, jitter: true, rate: 0.9 + Math.random() * 0.2 }); }
            if (Math.hypot(G.player.x - m.x, G.player.z - m.z) < 4) G.shake(0.08, 0.02);
          } else if (strain && m.sndT <= 0) {   // stuck: the iron groans against its seat while you push
            m.sndT = 0.7; G.audio.play('clank', { vol: 0.45, pos, jitter: true, rate: 0.55 + Math.random() * 0.15 }); if (Math.hypot(G.player.x - m.x, G.player.z - m.z) < 4) G.shake(0.2, 0.03);
            if (m.below) G.gore.dust.burst(m.x, CEIL - 0.1, m.z, new THREE.Vector3(0, -1, 0), 2, 0.2, 0.8, 60, 0.1, 0.2, 0.5, 1);   // grit falls on your face
          }
        }
        if (m.prog >= 1) finish(m, false);
      }
      for (const m of this.manholes) m.held = false;
    },
    closeManholes() { for (const m of this.manholes) { m.open = false; m.anim = null; m.prog = 0; m.coverX = 0; m.cover.position.set(0, 0.04, 0); m.cover.rotation.set(0, 0, 0); m.onOpen = null; } },

    // ---------------------------------------------------------------- storm drains
    drainsBuild() {
      // grates sit in the gutter, just off the kerb on the street side; blood that runs along the ground finds them (see Gore.flowToDrain)
      const pts = [];
      for (const z of [-36, -24, -8, 8, 24, 36]) for (const sx of [-1, 1]) { pts.push([sx * 12.85, z, 0]); pts.push([sx * 17.15, z + 5, 0]); }
      for (const x of [-36, -24, -8, 8, 24, 36]) for (const sz of [-1, 1]) { pts.push([x, sz * 12.85, 1]); pts.push([x + 5, sz * 17.15, 1]); }
      for (const [x, z, axis] of pts) {
        const hx = axis ? 0.5 : 0.34, hz = axis ? 0.34 : 0.5;
        if (this.fixtureNear(x, z, hx + 0.5, hz + 0.5) || Math.abs(x) > 44 || Math.abs(z) > 44) continue;
        if (!this.propFree(x, z, hx, hz, 0.3, 0.05, 1)) continue;
        // (the sidewalks of the blocks are 0.1 high; the grate is in the road beside them) a dark recess, and your rusty grate picture on top of it
        this.box('dark', x, 0.012, z, hx * 2 + 0.06, 0.024, hz * 2 + 0.06, { collide: false });
        const gg = new THREE.PlaneGeometry(1.0, 0.68); gg.rotateX(-Math.PI / 2); if (!axis) gg.rotateY(Math.PI / 2); gg.translate(x, 0.027, z); this.batch('grate').push(gg);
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
      const std = (c, r = 0.85, m = 0, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, ...o }), grp = new THREE.Group();
      const X = -1.1, Z = -46.85; grp.position.set(X, SY, Z); this.group.add(grp);
      const skin = std(0xa38a78, 0.55, 0, { emissive: 0x1a0a06, emissiveIntensity: 0.25 }), skinDark = std(0x7a5a4a, 0.7), veinM = std(0x2a1d33, 0.5), sweat = std(0xcfd6d8, 0.05, 0, { transparent: true, opacity: 0.45 }), jacket = std(0x2f3a2c, 0.95), jacket2 = std(0x3d4a36, 0.95), pants = std(0x4d4636, 0.95), boot = std(0x15110e, 0.55, 0.1), dark = std(0x16191a, 0.75), webbing = std(0x4a5236, 0.95), steel = std(0x555a60, 0.35, 0.9);
      const blood = std(0x4a0508, 0.18, 0, { transparent: true, opacity: 0.95 }), bloodDry = std(0x2a0304, 0.5), sclera = std(0xd9d2c4, 0.3), iris = std(0x3a2a1a, 0.3), hair = std(0x2a1d14, 0.9), lip = std(0x7a4a44, 0.5), teeth = std(0xcfc6a8, 0.4);
      const mesh = (geo, mat, x, y, z, p = grp, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; p.add(o); return o; };
      const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 5, 12), sph = (r, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 20, 16); g.scale(sx, sy, sz); return g; };
      // sitting against the wall (it is behind him, towards -z), legs stretched out in front, one knee a little bent
      mesh(cap(0.13, 0.24), pants, 0, 0.16, 0.18, grp, 0, 0, Math.PI / 2);                                              // hips
      for (const s of [-1, 1]) {
        const th = mesh(cap(0.085, 0.36), pants, 0.12 * s, 0.1, 0.55 - (s > 0 ? 0.02 : 0), grp, Math.PI / 2 - (s > 0 ? 0.18 : 0), 0, 0);   // thighs
        mesh(cap(0.07, 0.36), pants, 0.13 * s + (s > 0 ? 0.04 : 0), 0.085 + (s > 0 ? 0.05 : 0), 0.98 + (s > 0 ? 0.0 : 0.02), grp, Math.PI / 2 - (s > 0 ? 0.1 : 0), 0, 0);   // shins
        mesh(sph(0.075, 1, 0.8, 1), dark, 0.12 * s, 0.1, 0.78);   // knee pads
        mesh(new THREE.BoxGeometry(0.115, 0.1, 0.27), boot, 0.13 * s + (s > 0 ? 0.04 : 0), 0.07 + (s > 0 ? 0.05 : 0), 1.3); mesh(new THREE.BoxGeometry(0.12, 0.03, 0.29), dark, 0.13 * s + (s > 0 ? 0.04 : 0), 0.02 + (s > 0 ? 0.05 : 0), 1.3); mesh(new THREE.BoxGeometry(0.1, 0.01, 0.1), webbing, 0.13 * s + (s > 0 ? 0.04 : 0), 0.125 + (s > 0 ? 0.05 : 0), 1.22);   // boots with soles and laces
      }
      const torso = new THREE.Group(); torso.position.set(0, 0.26, 0.12); torso.rotation.x = -0.12; grp.add(torso);
      mesh(cap(0.19, 0.3), jacket, 0, 0.28, 0, torso); mesh(sph(0.21, 1.15, 0.85, 0.85), jacket, 0, 0.5, 0, torso);   // chest and shoulders
      mesh(new THREE.BoxGeometry(0.4, 0.34, 0.07), jacket2, 0, 0.36, 0.16, torso); for (const x of [-0.13, 0, 0.13]) { mesh(new THREE.BoxGeometry(0.1, 0.13, 0.05), webbing, x, 0.28, 0.21, torso); mesh(new THREE.BoxGeometry(0.1, 0.02, 0.055), dark, x, 0.345, 0.213, torso); }   // plate carrier vest with magazine pouches
      mesh(new THREE.BoxGeometry(0.36, 0.05, 0.3), webbing, 0, 0.04, 0, torso);   // belt
      mesh(new THREE.TorusGeometry(0.09, 0.03, 8, 16), jacket, 0, 0.66, 0, torso, Math.PI / 2, 0, 0);   // collar
      for (const s of [-1, 1]) mesh(sph(0.08), steel, 0.2 * s, 0.6, 0, torso).scale.set(1, 0.4, 1);     // shoulder buckles
      const wound = mesh(sph(0.13, 1, 1.25, 0.15), blood, 0.07, 0.1, 0.16, torso), gauze = mesh(new THREE.BoxGeometry(0.17, 0.15, 0.02), std(0xcfc8b8, 0.9), 0.07, 0.11, 0.185, torso, 0, 0, 0.3); mesh(new THREE.BoxGeometry(0.1, 0.1, 0.012), blood, 0.08, 0.11, 0.2, torso, 0, 0, 0.3);   // the stomach wound under a bloody dressing
      for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.012, 0.2 + Math.random() * 0.15, 0.01), blood, -0.02 + i * 0.05, -0.03, 0.2, torso);   // blood running down the front
      const neck = mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.12, 12), skin, 0, 0.7, 0.02, torso);
      const head = new THREE.Group(); head.position.set(0, 0.78, 0.03); torso.add(head); head.rotation.set(0.1, 0, 0.35);
      mesh(sph(0.108, 0.92, 1.12, 1.0), skin, 0, 0.1, 0, head); mesh(sph(0.075, 1.1, 0.65, 0.9), skin, 0, 0.0, 0.035, head);   // skull, jaw
      mesh(sph(0.02, 1, 1.2, 1.5), skin, 0, 0.075, 0.104, head, 0.5, 0, 0);       // nose
      for (const s of [-1, 1]) { mesh(sph(0.026, 0.5, 1, 0.8), skin, 0.1 * s, 0.09, 0, head); mesh(sph(0.021, 1, 0.9, 0.6), sclera, 0.04 * s, 0.115, 0.094, head); mesh(sph(0.011), iris, 0.04 * s, 0.113, 0.108, head); mesh(sph(0.026, 1.05, 0.55, 0.75), skinDark, 0.04 * s, 0.13, 0.096, head); mesh(sph(0.026, 1.1, 0.4, 0.7), skin, 0.04 * s, 0.1, 0.095, head); mesh(new THREE.BoxGeometry(0.04, 0.008, 0.01), hair, 0.04 * s, 0.15, 0.104, head, 0, 0, -0.15 * s); }   // ears, eyes (heavy lids), brows
      mesh(sph(0.1, 1.0, 0.8, 1.02), hair, 0, 0.16, -0.012, head); mesh(sph(0.105, 1, 0.5, 1), skinDark, 0, 0.0, 0.03, head).scale.set(1, 0.3, 1);                    // short hair, stubble
      mesh(new THREE.BoxGeometry(0.05, 0.01, 0.01), lip, 0, 0.02, 0.1, head); mesh(new THREE.BoxGeometry(0.03, 0.006, 0.006), teeth, 0, 0.026, 0.103, head);       // mouth, a flash of teeth
      mesh(new THREE.BoxGeometry(0.012, 0.09, 0.006), blood, 0.015, -0.03, 0.105, head); mesh(sph(0.012, 1, 1.4, 0.4), blood, 0.015, -0.075, 0.105, head);       // blood from the corner of his mouth and down his chin
      mesh(new THREE.BoxGeometry(0.05, 0.07, 0.006), blood, -0.05, 0.17, 0.092, head, 0, 0, 0.5); mesh(new THREE.BoxGeometry(0.08, 0.02, 0.008), bloodDry, 0.0, 0.17, 0.095, head);   // a cut on the forehead
      // he was bitten: a ragged bite in his neck with the infection spreading from it as black veins, sunken dark-ringed bloodshot eyes, a cold sweat
      mesh(sph(0.032, 1.4, 1, 0.45), blood, -0.055, 0.0, 0.07, head, 0, 0.5, 0); for (let i = 0; i < 6; i++) mesh(sph(0.007), bloodDry, -0.075 + Math.cos(i) * 0.03, 0.0 + Math.sin(i) * 0.025, 0.088, head);   // the bite and its tooth marks
      for (const [x, y, zz, rx, rz, l] of [[-0.06, 0.04, 0.095, 0.3, 0.6, 0.09], [-0.075, 0.075, 0.085, 0.2, 0.25, 0.07], [-0.03, 0.015, 0.1, 0.4, 1.0, 0.06], [-0.09, 0.1, 0.07, 0.0, 0.1, 0.05]]) mesh(new THREE.BoxGeometry(0.005, l, 0.004), veinM, x, y, zz, head, rx, 0, rz);    // black veins up the cheek
      for (const [x, y, l, rz] of [[-0.03, -0.035, 0.1, 0.4], [-0.07, -0.025, 0.12, 0.8], [-0.01, -0.05, 0.07, 0.1]]) mesh(new THREE.BoxGeometry(0.005, l, 0.004), veinM, x, y - 0.11, 0.056, neck.parent === head ? head : torso, 0, 0, rz).position.set(x, 0.66 + y, 0.08);   // and down the neck
      for (const s of [-1, 1]) { mesh(sph(0.032, 1.25, 0.6, 0.5), std(0x4a2f3a, 0.8), 0.04 * s, 0.105, 0.088, head); for (let i = 0; i < 3; i++) mesh(new THREE.BoxGeometry(0.004, 0.012, 0.003), std(0xa01010, 0.5), 0.04 * s + (i - 1) * 0.012, 0.115, 0.1, head, 0, 0, (i - 1) * 0.5); }   // dark rings under the eyes, bloodshot
      for (let i = 0; i < 6; i++) mesh(sph(0.006, 1, 1.3, 0.7), sweat, -0.05 + i * 0.02, 0.17 - (i % 2) * 0.012, 0.095, head);   // sweat on his forehead
      const eyes = head.children.filter((c) => c.material === iris || c.material === sclera);
      const mkArm = (s) => {
        const arm = new THREE.Group(); arm.position.set(0.28 * s, 0.56, 0); torso.add(arm); mesh(cap(0.058, 0.26), jacket, 0, -0.17, 0, arm); mesh(sph(0.065), jacket, 0, 0.0, 0, arm);
        const fore = new THREE.Group(); fore.position.set(0, -0.34, 0); arm.add(fore); mesh(cap(0.05, 0.22), jacket, 0, -0.13, 0, fore); mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.03, 12), webbing, 0, -0.27, 0, fore);   // forearm and a cuff
        mesh(sph(0.052, 1, 0.9, 1.1), skin, 0, -0.34, 0, fore);   // the hand: palm + four fingers + thumb
        for (let i = 0; i < 4; i++) mesh(cap(0.011, 0.045), skin, (i - 1.5) * 0.019, -0.4, 0.008, fore, 0.2 + (i === 1 ? -0.05 : 0), 0, 0); mesh(cap(0.012, 0.04), skin, 0.045 * s, -0.33, 0.015, fore, 0, 0, 0.6 * s);
        return { arm, fore };
      };
      const L = mkArm(-1), R = mkArm(1), armL = L.arm, foreL = L.fore, armR = R.arm, foreR = R.fore;
      mesh(sph(0.05, 1, 0.7, 1), blood, 0, -0.34, 0.02, foreL);
      mesh(new THREE.BoxGeometry(0.1, 0.12, 0.012), skin, 0.0, -0.1, 0.052, foreR); mesh(sph(0.032, 1.3, 1, 0.4), blood, 0.0, -0.1, 0.058, foreR); for (let i = 0; i < 4; i++) mesh(new THREE.BoxGeometry(0.004, 0.05, 0.004), veinM, -0.03 + i * 0.02, -0.16 - (i % 2) * 0.03, 0.058, foreR, 0, 0, 0.2 * (i - 1.5));   // a second bite, on the right forearm, the sleeve torn off
      mesh(new THREE.TorusGeometry(0.07, 0.004, 6, 16), steel, 0, 0.62, 0.1, torso, Math.PI / 2 - 0.3, 0, 0); mesh(new THREE.BoxGeometry(0.035, 0.05, 0.004), steel, 0.0, 0.52, 0.19, torso);   // dog tags on a chain   // his left hand is pressed over the wound and is covered in blood
      armL.rotation.set(-0.7, 0, 0.2); foreL.rotation.set(-1.9, 0.5, 0);      // the left hand is pressed against the stomach
      armR.rotation.set(0.1, 0, -0.35); foreR.rotation.set(-0.15, 0, 0);      // the right arm hangs beside him on the floor
      // his things: a dropped pistol, a helmet, a canvas pack, an empty magazine, a dead torch
      const gun = new THREE.Group(); gun.position.set(0.55, 0.0, 0.55); gun.rotation.y = 0.6; grp.add(gun); mesh(new THREE.BoxGeometry(0.2, 0.045, 0.034), dark, 0, 0.03, 0, gun); mesh(new THREE.BoxGeometry(0.04, 0.1, 0.03), dark, -0.07, -0.01, 0, gun, 0, 0, 0.2); mesh(new THREE.BoxGeometry(0.1, 0.012, 0.03), steel, 0.02, 0.058, 0, gun);
      mesh(sph(0.15, 1, 0.75, 1.1), std(0x3d4636, 0.7, 0.1), 0.95, 0.1, -0.15).rotation.y = 0.4; mesh(new THREE.BoxGeometry(0.4, 0.22, 0.3), std(0x3e4a34, 1), -0.8, 0.11, 0.2); mesh(new THREE.BoxGeometry(0.36, 0.03, 0.26), webbing, -0.8, 0.23, 0.2);
      mesh(new THREE.BoxGeometry(0.06, 0.1, 0.03), dark, 0.75, 0.03, 0.8, grp, 0, 1.1, 0); mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), steel, -0.6, 0.03, 0.6, grp, 0, 0, Math.PI / 2);
      // blood: a pool that keeps growing and a long smear where he dragged himself to the wall
      const poolMat = new THREE.MeshStandardMaterial({ map: artTex('decals/blood_pool.webp'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.1, metalness: 0 }); liquefy(poolMat, 1.4);
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMat); pool.rotation.x = -Math.PI / 2; pool.position.set(X + 0.15, SY + 0.03, Z + 0.55); pool.scale.set(0.9, 0.9, 1); pool.renderOrder = 2; this.group.add(pool);
      const smearMat = new THREE.MeshStandardMaterial({ map: artTex('decals/blood_smear_0.webp'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.2 });
      for (const [dx, dz, w, rot] of [[0.6, 2.6, 2.6, 1.57 + 0.1], [-0.2, 3.2, 1.8, 1.57 - 0.15]]) { const sm = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.7), smearMat); sm.rotation.set(-Math.PI / 2, 0, rot); sm.position.set(X + dx, SY + 0.032, Z + dz - 0.6); sm.renderOrder = 2; this.group.add(sm); }
      const lamp = this.lamp(X + 0.9, SY + 0.35, Z + 1.0, { color: 0xffb060, power: 0.35, range: 7, flicker: 'dying', glow: 0.7 });
      mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.2, 10), std(0x3a2e1c, 0.6, 0.5), 0.9, 0.1, 1.0); mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), 0.9, 0.22, 1.0);
      this.survivor = { grp, torso, head, armL, armR, foreL, foreR, eyes, pool, state: 'alive', t: 0, talked: false, x: X, z: Z + 0.7, lamp, breath: 0, poolK: 0.7, dlg: null };
      // (the voice: see loadVoice - audio/survivor.mp3, played through the game's own audio engine)
      this.fixture(X, Z + 1, 1.8);
    },
    survivorInteractable(P) { const S = this.survivor; return S && S.state === 'alive' && !S.dlg && P.y < -2 && Math.hypot(P.x - S.x, P.z - S.z) < 3.2 ? S : null; },
    startDialogue() {
      const S = this.survivor, G = this.game; if (!S || S.dlg || S.state !== 'alive') return;
      S.dlg = { i: 0, k: 0, wait: 0.6, html: '', done: false, skip: false, after: 0, voiceWait: 3, started: false }; S.talked = true; G.player.frozenT = 1e6; G.player.faceTarget = { x: S.x, z: S.z, y: SY + 0.8 };
    },
    /** The survivor's voice is a recording (audio/survivor.mp3, made with ElevenLabs). The game never talks to ElevenLabs: it only loads this file, once, and plays it through its own audio engine. Without the file he coughs through the typed lines. */
    loadVoice() {
      const G = this.game; if (this.voiceState || !G || !G.audio || !G.audio.ctx) return; this.voiceState = 'loading';
      G.audio.loadFile('audio/survivor.mp3').then((b) => { this.voiceBuf = b; this.voiceState = b ? 'ready' : 'missing'; console.info(b ? '[survivor voice] audio/survivor.mp3 loaded: he will speak it' : '[survivor voice] audio/survivor.mp3 was not found or could not be decoded: he will cough through the typed lines instead'); });
    },
    skipDialogue() { const S = this.survivor; if (S && S.dlg && !S.dlg.done) S.dlg.skip = true; },
    updateSurvivor(dt, t) {
      const S = this.survivor; if (!S) return; const G = this.game; S.t += dt;
      // he is still breathing: slow, ragged breaths, and the head rolls a little
      if (S.state === 'alive') { const br = Math.sin(S.t * 2.2) * 0.5 + 0.5; S.torso.scale.set(1, 1 + br * 0.025, 1 + br * 0.03); S.torso.rotation.z = Math.sin(S.t * 0.43) * 0.025; S.head.rotation.z = 0.35 + Math.sin(S.t * 0.7) * 0.05; S.head.rotation.y = Math.sin(S.t * 0.31) * 0.22 + Math.sin(S.t * 0.83) * 0.06; S.head.rotation.x = 0.08 - br * 0.07; S.foreR.rotation.x = -0.15 + Math.sin(S.t * 17) * 0.025 * Math.max(0, Math.sin(S.t * 0.9)); S.armR.rotation.x = 0.1 + br * 0.03; const blink = S.t % 3.7 < 0.14 ? 0.1 : 1; for (const e of S.eyes) e.scale.y = (e.userData.sy ??= e.scale.y) * blink; S.armL.rotation.x = -0.7 + br * 0.04; S.poolK = Math.min(1.9, S.poolK + dt * 0.012); }
      else if (S.state === 'dead') { S.poolK = Math.min(3.2, S.poolK + dt * 0.12); S.head.rotation.z = lerpTo(S.head.rotation.z, 0.75, dt * 1.5); S.head.rotation.x = lerpTo(S.head.rotation.x, 0.55, dt * 1.5); S.armL.rotation.x = lerpTo(S.armL.rotation.x, 0.05, dt * 1.2); S.foreL.rotation.x = lerpTo(S.foreL.rotation.x, -0.2, dt * 1.2); S.torso.scale.set(1, 1, 1); S.lamp.flicker = 'dying'; }
      S.pool.scale.set(S.poolK, S.poolK, 1);
      const D = S.dlg; if (!D) { return; }
      if (D.done) { D.after -= dt; if (D.after <= 0) { G.hud.subtitle('', ''); S.dlg = null; } return; }
      this.loadVoice();
      if (this.voiceState === 'loading' && !D.started && D.voiceWait > 0) { D.voiceWait -= dt; return; }   // (still loading the recording: a moment)
      if (this.voiceState === 'ready' && !D.noVoice) {   // the real voice: the subtitles follow the recording, character by character, and he dies when it ends
        if (!D.started) { D.started = true; D.play = G.audio.playFile(this.voiceBuf, 1.25); }
        const el = G.audio.ctx.currentTime - D.play.startedAt, dur = D.play.duration;
        if (D.skip && !D.stopped) { D.stopped = true; D.play.stop(); }
        const prog = D.skip ? 1 : clamp(el / dur * 1.06, 0, 1), FULL = SURVIVOR_SCRIPT.map((t) => t.t || t.note || '').join(''), n = Math.floor(prog * FULL.length);
        let html = '', used = 0; for (const tk of SURVIVOR_SCRIPT) { const str = tk.t || tk.note; if (!str) continue; const take = Math.max(0, Math.min(str.length, n - used)); if (take <= 0) break; html += tk.note ? '<i style="color:#9a8a6a;font-size:24px">' + str.slice(0, take) + '</i>' : str.slice(0, take); used += str.length; }
        if (S.state === 'alive' && Math.sin(S.t * 6) > 0.97) S.torso.rotation.x = -0.25;   // each cough and breath shakes him
        G.hud.subtitle('DYING SURVIVOR', html); S.torso.rotation.x = lerpTo(S.torso.rotation.x, -0.12, dt * 3);
        if (D.skip || el >= dur - 0.05) { D.done = true; D.after = 3.2; S.state = 'dead'; G.hud.subtitle('', '<i style="color:#9a8a6a;font-size:24px">He is gone.</i>'); G.player.frozenT = 0.6; G.onSurvivorDied && G.onSurvivorDied(); }
        return;
      }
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

    // ---------------------------------------------------------------- atmosphere: blood and graffiti on the walls, bones, a body bag, rats, drips and distant groans
    sewerDecor() {
      const cx = 2, cz = -42, N = { x: 0, y: 0, z: 1 }, Sn = { x: 0, y: 0, z: -1 }, Wn = { x: 1, y: 0, z: 0 }, En = { x: -1, y: 0, z: 0 }, FL = { x: 0, y: 1, z: 0 }, r = this.rng;
      const decal = (key, x, y, z, n, w, h, roll = 0) => { try { this.addDecal(key, x, y, z, n, w, h, roll, null, null); } catch (e) { /* skipped */ } };
      // behind the survivor: where he dragged himself, a big blood splatter on the wall, handprints, drips
      decal('blood_wall_1', -1.1, SY + 1.15, -47, N, 2.0, 2.0); decal('blood_wall_2', -2.7, SY + 1.4, -47, N, 1.1, 1.1, 0.3); decal('blood_drip_0', -0.2, SY + 0.7, -47, N, 0.35, 1.6); decal('blood_drip_1', -1.9, SY + 0.6, -47, N, 0.3, 1.4);
      for (const [x, y, rr] of [[-1.7, 0.95, 0.2], [-1.35, 0.62, -0.25], [-0.55, 0.78, 0.1], [-0.2, 0.45, -0.3]]) decal('blood_hand_0', x, SY + y, -47, N, 0.34, 0.34, rr);   // bloody handprints sliding down the wall
      for (let i = 0; i < 7; i++) decal('blood_' + (i % 5), -2.8 + r.range(-0.5, 5.8), SY, -45.8 + r.range(-0.4, 4.2), FL, r.range(0.5, 1.2), r.range(0.5, 1.2), 0);   // splashes and a trail across the floor
      // writing on the walls: someone was here before him
      decal('g_help_us', -4, SY + 1.6, -41.2, Wn, 2.4, 2.4 / 1.796); decal('g_dont_open', 6.6, SY + 1.5, -47, N, 1.9, 1.9 / 1.332); decal('g_skull', 8, SY + 1.4, -40.2, En, 1.5, 1.5 / 0.831); decal('g_theyre_here', 0.5, SY + 1.7, -37, Sn, 3.0, 3.0 / 2.207);
      for (let i = 0; i < 12; i++) { const north = r.chance(0.5), x = r.chance(0.5) ? r.range(-15, -6) : r.range(9, 15); decal('blood_wall_' + (i % 3), x, SY + r.range(0.8, 1.9), north ? -45 : -41, north ? N : Sn, r.range(0.8, 1.5), r.range(0.8, 1.5), r.range(-0.3, 0.3)); }   // blood along the tunnel
      // what is left of the ones who did not make it: a heap of bones with a skull, and a ripped body bag with a pale foot sticking out
      const bone = new THREE.MeshStandardMaterial({ color: 0xd6cfb4, roughness: 0.6 }), bagM = new THREE.MeshStandardMaterial({ color: 0x14181b, roughness: 0.22, metalness: 0.05 }), pale = new THREE.MeshStandardMaterial({ color: 0xa89a8a, roughness: 0.5 }), bl = new THREE.MeshStandardMaterial({ color: 0x4a0508, roughness: 0.2 });
      const g = new THREE.Group(); g.position.set(6.6, SY, -45.6); this.group.add(g); const put = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
      for (let i = 0; i < 9; i++) put(new THREE.CapsuleGeometry(0.018, 0.22 + r.range(0, 0.2), 4, 8), bone, r.range(-0.5, 0.5), 0.03 + (i % 3) * 0.025, r.range(-0.4, 0.4), 0, r.range(0, 3), Math.PI / 2 + r.range(-0.3, 0.3));
      for (let i = 0; i < 5; i++) put(new THREE.TorusGeometry(0.1 - i * 0.008, 0.008, 5, 12, Math.PI), bone, -0.2 + i * 0.04, 0.1, 0.2, 0, 0.4, Math.PI * 0.5);
      put(new THREE.SphereGeometry(0.1, 14, 12), bone, 0.15, 0.1, -0.1).scale.set(0.9, 1.0, 1.1); put(new THREE.SphereGeometry(0.06, 10, 8), bone, 0.15, 0.04, 0.0).scale.set(1.1, 0.6, 0.9); for (const s of [-1, 1]) put(new THREE.SphereGeometry(0.028, 8, 6), new THREE.MeshBasicMaterial({ color: 0x050505 }), 0.15 + 0.035 * s, 0.115, -0.185);
      const bag = new THREE.Group(); bag.position.set(-3.0, SY, -39.6); bag.rotation.y = 0.35; this.group.add(bag);
      const bm = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.35, 6, 14), bagM); bm.rotation.z = Math.PI / 2; bm.rotation.y = Math.PI / 2; bm.scale.set(1, 1, 0.6); bm.position.set(0, 0.17, 0); bm.castShadow = true; bag.add(bm);
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.18, 4, 8), pale); foot.rotation.x = Math.PI / 2; foot.position.set(0.1, 0.1, 0.95); bag.add(foot); const foot2 = foot.clone(); foot2.position.set(-0.07, 0.09, 0.97); bag.add(foot2);
      const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 4, 8), pale); hand.rotation.set(0.2, 0.3, Math.PI / 2); hand.position.set(0.28, 0.14, -0.2); bag.add(hand);
      const stain = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), bl); stain.rotation.x = -Math.PI / 2; stain.position.set(0.05, 0.012, 0.6); stain.scale.set(1.1, 1.5, 1); bag.add(stain);
      this.fixture(6.6, -45.6, 1.0); this.fixture(-3.0, -39.6, 1.2);
      // rats
      const ratM = new THREE.MeshStandardMaterial({ color: 0x3a2f28, roughness: 0.9 }), tailM = new THREE.MeshStandardMaterial({ color: 0x8a6a62, roughness: 0.8 }), eyeM = new THREE.MeshBasicMaterial({ color: 0xff3a20 }); this.rats = [];
      for (let i = 0; i < 10; i++) {
        const m = new THREE.Group(), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), ratM); body.rotation.x = Math.PI / 2; body.position.y = 0.04; m.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), ratM); head.position.set(0, 0.045, 0.1); head.scale.set(0.9, 0.85, 1.3); m.add(head);
        for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), tailM); ear.position.set(0.02 * s, 0.07, 0.085); ear.scale.set(1, 1, 0.4); m.add(ear); const eye = new THREE.Mesh(new THREE.SphereGeometry(0.006, 5, 4), eyeM); eye.position.set(0.015 * s, 0.055, 0.125); m.add(eye); }
        const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.008, 0.2, 5), tailM); tail.rotation.x = Math.PI / 2; tail.position.set(0, 0.03, -0.2); m.add(tail);
        const x = i < 6 ? r.range(-3.5, 7.5) : r.range(-16, 16), z = i < 6 ? r.range(-46, -38) : -43 + r.range(-1.5, 1.5); m.position.set(x, SY + 0.0, z); this.group.add(m); this.rats.push({ m, x, z, tx: x, tz: z, wait: r.range(0, 3), a: r.range(0, 6) });
      }
      this.ambT = 4.5; this.ambFirst = true;
    },
    updateRats(dt, t) {
      const G = this.game, P = G && G.player; if (!this.rats || !P || P.y > -2) return;
      for (const q of this.rats) {
        const dp = Math.hypot(P.x - q.x, P.z - q.z); if (dp > 28) continue;
        let sp = 0;
        if (dp < 2.6) { const ax = q.x - P.x, az = q.z - P.z, l = Math.hypot(ax, az) || 1; q.tx = q.x + ax / l * 3 + (Math.random() - 0.5) * 2; q.tz = q.z + az / l * 3 + (Math.random() - 0.5) * 2; sp = 4.6; q.wait = 0; }   // they run from you
        else if (q.wait > 0) q.wait -= dt;
        else { const d = Math.hypot(q.tx - q.x, q.tz - q.z); if (d < 0.2) { q.wait = 0.5 + Math.random() * 3; q.tx = q.x + (Math.random() - 0.5) * 5; q.tz = q.z + (Math.random() - 0.5) * 5; } else sp = 1.5; }
        if (sp > 0) { const dx = q.tx - q.x, dz = q.tz - q.z, l = Math.hypot(dx, dz) || 1, nx = q.x + dx / l * sp * dt, nz = q.z + dz / l * sp * dt; if (this.sewerOpen(nx, nz) && this.sewerOpen(nx + dx / l * 0.15, nz + dz / l * 0.15)) { q.x = nx; q.z = nz; q.a = Math.atan2(dx, dz); } else { q.tx = q.x; q.tz = q.z; q.wait = 0.3; } }
        q.m.position.set(q.x, SY + 0.02 + (sp > 0 ? Math.abs(Math.sin(t * 22 + q.x)) * 0.012 : 0), q.z); q.m.rotation.y = q.a;
      }
    },
    /** drips, a pipe knocking somewhere, and now and then a groan from far down the tunnels: the sound of a place where something is wrong */
    updateAmbience(dt) {
      const G = this.game; if (!G || !G.underground || G.over) return; this.ambT = (this.ambT === undefined ? 4.5 : this.ambT) - dt; if (this.ambT > 0) return;
      const P = G.player, a = Math.random() * TAU; this.ambT = 2.2 + Math.random() * 4.5;
      if (this.ambFirst) { this.ambFirst = false; this.ambT = 5; G.audio.play('groan', { vol: 0.5, pos: { x: P.x + Math.cos(a) * 30, y: P.y + 1, z: P.z + Math.sin(a) * 30 }, rate: 0.62, jitter: false }); return; }   // the very first sound you hear: something far away
      const k = Math.random();
      if (k < 0.6) G.audio.play('drip', { vol: 0.55, pos: { x: P.x + Math.cos(a) * (2 + Math.random() * 7), y: P.y + 0.2, z: P.z + Math.sin(a) * (2 + Math.random() * 7) }, jitter: true });
      else if (k < 0.82) G.audio.play('clank', { vol: 0.16, pos: { x: P.x + Math.cos(a) * 14, y: P.y + 2, z: P.z + Math.sin(a) * 14 }, rate: 0.5 + Math.random() * 0.2, jitter: true });
      else G.audio.play('groan', { vol: 0.28, pos: { x: P.x + Math.cos(a) * 34, y: P.y + 1, z: P.z + Math.sin(a) * 34 }, rate: 0.55 + Math.random() * 0.15, jitter: false });
    },

    // ---------------------------------------------------------------- per frame
    updateSewer(dt, t) {
      if (this.sewerWaterTex) { this.sewerWaterTex.offset.x = (t * 0.03) % 1; this.sewerWaterTex.offset.y = (t * 0.012) % 1; }
      this.loadVoice(); this.updateManholes(dt); this.updateSurvivor(dt, t); this.updateRats(dt, t); this.updateAmbience(dt);
    },
  });
}
function lerpTo(a, b, k) { return a + (b - a) * Math.min(1, k); }
