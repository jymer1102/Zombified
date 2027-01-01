// Per-pixel painters for the zombie skin and face. Pure functions of (u, v), so they can be previewed outside the browser; textures.js turns them into canvases.
import { tfbm, tnoise, smooth, TAU } from './util.js';
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ridge = (n) => 1 - Math.abs(n * 2 - 1);

/** rotting skin: grey-green mottling, bruises, dark veins, split wounds with raw flesh, grave dirt. u, v in 0..1 (v runs down the canvas). Returns { c: [r, g, b], h: height }. */
export function skinPixel(u, v, seed, tone, veinK = 1) {
  const mott = tfbm(u, v, 5, seed, 5), fine = tnoise(u, v, 120, seed + 3), bruise = smooth(0.55, 0.85, tfbm(u, v, 3, seed + 11, 4)), vein = smooth(0.84, 0.97, ridge(tfbm(u, v, 7, seed + 17, 3))) * smooth(0.3, 0.6, tfbm(u, v, 2, seed + 4, 2));
  const wn = tfbm(u, v, 4, seed + 31, 4), wound = smooth(0.7, 0.74, wn) * (1 - smooth(0.8, 0.86, wn)), rawc = smooth(0.8, 0.9, wn);
  let col = mix(tone[0], tone[1], mott * 0.9 + fine * 0.15); col = mix(col, [0.3, 0.17, 0.3], bruise * 0.5); col = mix(col, [0.12, 0.1, 0.22], vein * 0.8 * veinK);
  col = mix(col, [0.12, 0.02, 0.03], wound); col = mix(col, [0.45, 0.04, 0.05], rawc * 0.9); col = mix(col, [0.17, 0.12, 0.08], smooth(0.6, 0.9, tfbm(u, v, 4, seed + 41, 4)) * 0.5);
  return { c: col, h: 0.55 + 0.2 * fine - 0.35 * wound - 0.15 * vein + 0.1 * rawc };
}

/** the face, painted onto the front (u = 0.25) of the skull loft. Head space: eyes at y 0.155, nose y 0.1, mouth y 0.052; the skull loft runs y 0.04 .. 0.264 (v 0 .. 1 going UP).
 *  Sunken dark eye sockets, bags, hollow cheeks, nostrils, folds, a cracked lip line, and blood running down from the eyes and mouth. */
export function facePixel(u, vc, seed, tone) {
  const base = skinPixel(u, vc, seed, tone, 0.35); let col = base.c, h = base.h;
  const vUp = 1 - vc, Y = 0.04 + vUp * 0.224, du = ((u - 0.25 + 0.5) % 1 + 1) % 1 - 0.5, X = du * 0.66, AX = Math.abs(X);   // X, Y in metres
  const sgn = X < 0 ? -1 : 1, fineN = tnoise(u, vc, 90, seed + 7), coarse = tfbm(u, vc, 6, seed + 9, 3);
  const front = smooth(0.2, 0.06, Math.abs(du));                                                   // 1 on the face, 0 at the sides and back of the head
  // cheeks sink in below the cheekbones
  const cheek = smooth(0.02, 0.06, AX) * (1 - smooth(0.09, 0.12, AX)) * smooth(0.125, 0.095, Y) * smooth(0.05, 0.075, Y);
  col = mix(col, [col[0] * 0.55, col[1] * 0.5, col[2] * 0.6], cheek * 0.8 * front);
  // brow ridge shadow above the eyes
  const brow = Math.exp(-(((Y - 0.186) / 0.007) ** 2)) * smooth(0.075, 0.03, AX); col = mix(col, [0.08, 0.06, 0.08], brow * 0.55 * front); h -= brow * 0.15;
  // eye sockets: dark, sunken, with a bruised rim
  const ed = Math.hypot((AX - 0.052) / 0.027, (Y - 0.155) / 0.021), socket = 1 - smooth(0.55, 1.15, ed), rim = smooth(1.5, 0.9, ed) * (1 - socket);
  col = mix(col, [0.34, 0.2, 0.36], rim * 0.65 * front); col = mix(col, [0.05, 0.03, 0.05], socket * front); h -= socket * 0.4 * front;
  // heavy bags under the eyes
  const bag = Math.exp(-(((Y - 0.128) / 0.009) ** 2)) * smooth(0.085, 0.04, Math.abs(AX - 0.052)); col = mix(col, [0.22, 0.12, 0.24], bag * 0.7 * front);
  // nose: shaded sides, black nostrils
  const nose = smooth(0.034, 0.016, AX) * smooth(0.075, 0.1, Y) * smooth(0.155, 0.13, Y), sideN = Math.exp(-(((AX - 0.026) / 0.008) ** 2)) * smooth(0.08, 0.1, Y) * smooth(0.16, 0.14, Y);
  col = mix(col, [col[0] * 0.65, col[1] * 0.62, col[2] * 0.68], sideN * 0.6 * front); const nostril = 1 - smooth(0.5, 1.1, Math.hypot((AX - 0.011) / 0.007, (Y - 0.088) / 0.005)); col = mix(col, [0.03, 0.01, 0.02], nostril * front);
  // folds from the nose to the corners of the mouth
  const foldX = 0.021 + (0.1 - Y) * 0.75, fold = Math.exp(-(((AX - foldX) / 0.0045) ** 2)) * smooth(0.052, 0.07, Y) * smooth(0.1, 0.088, Y); col = mix(col, [col[0] * 0.5, col[1] * 0.45, col[2] * 0.5], fold * 0.7 * front);
  // the lips: dried, split, almost black; the line of the mouth
  const lipBand = smooth(0.0, 0.004, Y - 0.05) * smooth(0.077, 0.067, Y) * smooth(0.05, 0.03, AX), cracks = smooth(0.55, 0.75, tnoise(u, vc, 160, seed + 21));
  col = mix(col, mix([0.3, 0.12, 0.13], [0.16, 0.05, 0.06], cracks), lipBand * 0.85 * front);
  const slit = Math.exp(-(((Y - 0.0585) / 0.0024) ** 2)) * smooth(0.048, 0.03, AX) * (0.6 + 0.4 * fineN); col = mix(col, [0.02, 0.0, 0.01], slit * front); h -= slit * 0.5 * front;
  // blood: streaks running down from the eyes, a mouth full of it
  for (const eyeX of [0.052, -0.052]) {
    const dx = (X - eyeX + 0.004 * Math.sin(Y * 150 + eyeX * 90)) / 0.0075, line = Math.exp(-dx * dx) * smooth(0.152, 0.14, Y) * smooth(0.04, 0.09, Y) * smooth(0.45, 0.65, tfbm(u + eyeX, vc, 14, seed + 33, 2) + 0.35 * fineN);
    col = mix(col, [0.34, 0.02, 0.03], line * 0.8 * front);
  }
  const mouthBlood = smooth(0.35, 0.65, coarse) * smooth(0.075, 0.055, Y) * smooth(0.045, 0.02, AX) * front; col = mix(col, [0.3, 0.02, 0.03], mouthBlood * 0.75);
  // one old cut across the face on some zombies
  const sc = ((seed * 7) % 3) === 0 ? Math.exp(-((((Y - 0.12) - 0.55 * (X + 0.03)) / 0.0045) ** 2)) * smooth(0.03, 0.02, Math.abs(X + 0.01)) * (0.5 + fineN) : 0; col = mix(col, [0.4, 0.07, 0.08], sc * 0.9 * front);
  return { c: col, h: Math.max(0, h) };
}
