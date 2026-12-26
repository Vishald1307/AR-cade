// Run: npm test. Checks swing.js and object.js with made-up players and pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blade, cuts, holdUp, isSwing, partWay, TUNE } from './swing.js';
import { group, lookNear, mainColours } from './object.js';

const near = (a, b, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

// A player in a 480 x 640 picture. Points in picture heights from the middle, x to the player's right. The camera sees them unmirrored.
function player(at, { wrist = [0.2, -0.3], elbow = [0.2, -0.1], other = [-0.15, 0.2], scale = 1, match } = {}) {
  const put = ([x, y]) => [0.5 - x * scale * 640 / 480, 0.5 + y * scale, 0.9];
  return { at, w: 480, h: 640, match, body: { 0: put([0, -0.2]), 11: put([-0.1, 0]), 12: put([0.1, 0]), 13: put([-0.15, 0.1]), 14: put(elbow), 15: put(other), 16: put(wrist), 23: put([-0.07, 0.3]), 24: put([0.07, 0.3]) } };
}
const times = (from, to, step = 70) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const hold = options => times(0, 2100).map(at => player(at, options));

test('holding the object up finds the hand, and points the blade straight up', () => {
  const { aim } = holdUp(hold());
  assert.equal(aim.wrist, 16);
  near(aim.unit, 0.2);
  const b = blade(player(0), aim);
  near(b.tip.x, b.x); // Straight up on the screen.
  near(b.y - b.tip.y, TUNE.bladeLength);
  assert.ok(b.x > 0, 'the right hand is on the right side of the screen');
});

test('a bent wrist in the hold-up pose is kept: the blade turns with the forearm', () => {
  const { aim } = holdUp(hold({ elbow: [0.05, -0.15] }));
  const up = blade(player(0, { elbow: [0.05, -0.15] }), aim);
  near(up.angle, -Math.PI / 2);
  const lowered = blade(player(0, { wrist: [0.35, -0.1], elbow: [0.2, -0.1] }), aim); // Forearm now flat, to the right.
  near(lowered.angle, -Math.PI / 4);
});

test('distance to the camera does not change the blade', () => {
  const a = blade(player(0), holdUp(hold()).aim), b = blade(player(0, { scale: 0.5 }), holdUp(hold({ scale: 0.5 })).aim);
  near(a.tip.x, b.tip.x); near(a.tip.y, b.tip.y);
});

test('no aim while hands hang, move, or are held too short', () => {
  const down = { wrist: [0.15, 0.2], elbow: [0.15, 0.1] };
  assert.equal(holdUp(hold(down)).aim, null);
  assert.equal(holdUp(times(0, TUNE.holdMs - 200).map(at => player(at))).aim, null);
  assert.equal(holdUp(times(0, 2100).map(at => player(at, { wrist: [0.2 + at / 5000, -0.3] }))).aim, null);
  assert.equal(holdUp([]).aim, null);
  assert.equal(holdUp([...hold(), { at: 2200, body: null }]).aim, null);
});

test('object colour sets the length, and weak colour is not trusted', () => {
  const seen = holdUp(hold({ match: { 16: { hit: 0.2, up: 1.3 } } })).aim;
  near(seen.length, 1.3); near(seen.hit, 0.2);
  const weak = holdUp(hold({ match: { 16: { hit: 0.01, up: 0.1 } } })).aim;
  near(weak.length, TUNE.bladeLength); assert.equal(weak.hit, null);
});

test('a fast swing between two updates cuts what lies on its path, and nothing else', () => {
  const { aim } = holdUp(hold());
  const from = blade(player(0, { wrist: [0.35, -0.1], elbow: [0.2, -0.1] }), aim);
  const to = blade(player(70, { wrist: [0.05, -0.1], elbow: [0.2, -0.1] }), aim);
  assert.ok(isSwing(from, to));
  const { tip } = partWay(from, to, 0.5);
  assert.ok(cuts(from, to, { ...tip, r: 0.3 }));
  assert.ok(!cuts(from, to, { x: tip.x, y: tip.y + 9, r: 0.3 }));
});

test('slow moves and lost updates are not swings', () => {
  const { aim } = holdUp(hold());
  const a = blade(player(0), aim), slow = blade(player(70, { wrist: [0.22, -0.3] }), aim);
  assert.ok(!isSwing(a, slow));
  const late = blade(player(900, { wrist: [-0.3, 0.1] }), aim);
  assert.ok(!isSwing(a, late));
  assert.ok(!isSwing(null, a)); assert.equal(blade({ body: null }, aim), null);
});

test('colours sort into groups, red on both ends of the circle included', () => {
  assert.equal(group(255, 0, 0), 0); assert.equal(group(255, 0, 20), 0); assert.equal(group(0, 255, 0), 4); assert.equal(group(0, 0, 255), 8);
  assert.equal(group(20, 20, 20), 12); assert.equal(group(120, 120, 120), 13); assert.equal(group(250, 250, 250), 14);
});

// size x size picture, grey, with a blue bar straight up from the middle.
function picture(size, barHeight) {
  const p = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const blue = Math.abs(x - size / 2) <= 3 && y <= size / 2 && y >= size / 2 - barHeight;
    p.set(blue ? [20, 60, 220] : [120, 120, 120], (y * size + x) * 4);
  }
  return p;
}
test('finds how far the object reaches up from the hand, and notices when it is gone', () => {
  const colours = mainColours(Uint8ClampedArray.from([20, 60, 220, 255, 25, 70, 230, 255, 255, 0, 0, 0])); // The last pixel is see-through.
  assert.ok(colours.has(8) && !colours.has(0) && !colours.has(13));
  const held = lookNear(picture(40, 14), 40, colours), empty = lookNear(picture(40, -1), 40, colours);
  near(held.up, 14 / 40, 0.03); assert.ok(held.hit > 0.05);
  assert.deepEqual(empty, { hit: 0, up: 0 });
});
