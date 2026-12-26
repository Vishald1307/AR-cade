// Pure colour maths for the scanned object: no camera, no screen. Used by phone.html and test.mjs.

// Sorts one pixel into a colour group: 0 to 11 are hues, 12 dark, 13 grey, 14 white.
export function group(r, g, b) {
  const max = Math.max(r, g, b), spread = max - Math.min(r, g, b);
  if (max < 50) return 12;
  if (spread / max < 0.25) return max < 170 ? 13 : 14;
  const hue = max === r ? (g - b) / spread : max === g ? 2 + (b - r) / spread : 4 + (r - g) / spread; // -1 to 5
  return Math.round(hue * 2 + 12) % 12;
}

// The groups that make up most of the object. Hues also bring their neighbours, because light changes them a little.
// pixels: RGBA bytes, see-through pixels do not count.
export function mainColours(pixels) {
  const count = new Array(15).fill(0);
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 128) { count[group(pixels[i], pixels[i + 1], pixels[i + 2])]++; total++; }
  const colours = new Set();
  let covered = 0;
  for (const g of [...count.keys()].sort((a, b) => count[b] - count[a])) {
    if (!total || covered / total >= 0.7) break;
    covered += count[g];
    colours.add(g);
    if (g < 12) { colours.add((g + 1) % 12); colours.add((g + 11) % 12); }
  }
  return colours;
}

// Looks for the object in a square picture with the wrist in the middle.
// hit: share of the square in the object's colours. up: how far those colours reach straight up from the wrist, in squares (0 to 0.5).
export function lookNear(pixels, size, colours) {
  const at = (x, y) => { const i = (y * size + x) * 4; return pixels[i + 3] > 128 ? colours.has(group(pixels[i], pixels[i + 1], pixels[i + 2])) : null; };
  let hits = 0, all = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const m = at(x, y); if (m !== null) { all++; hits += m; } }
  const half = size >> 1, reach = Math.round(size * 0.12);
  let top = half, missed = 0;
  for (let y = half; y >= 0 && missed <= size * 0.1; y--) {
    let row = 0;
    for (let x = half - reach; x <= half + reach; x++) row += at(x, y) === true;
    if (row >= (2 * reach + 1) * 0.25) { top = y; missed = 0; } else missed++;
  }
  return { hit: all ? hits / all : 0, up: (half - top) / size };
}
