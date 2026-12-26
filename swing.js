// Pure maths for the game: no camera, no screen. Used by laptop.html and test.mjs.
// Game space: distances are in shoulder widths, so standing nearer or farther changes nothing.
// x grows to the right of the screen (mirrored, like a mirror), y grows down, 0,0 is between the shoulders at the hold-up pose.

// Tuned on one phone. Change these first if the game feels wrong.
export const TUNE = {
  swingSpeed: 8,    // Blade tip, shoulder widths per second. Still hands stay under about 6.
  holdMs: 1500,     // How long to hold the object up.
  holdWander: 0.5,  // How much the hand may drift while holding.
  bladeLength: 0.9, // Used when the object's colour is too hard to see.
  maxGapMs: 400,    // A longer pause between two updates is not a swing.
};

const ARMS = [{ wrist: 15, elbow: 13 }, { wrist: 16, elbow: 14 }];
const UP = -Math.PI / 2;
const mean = list => list.reduce((sum, n) => sum + n, 0) / list.length;
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Body point in mirrored picture space, in picture heights.
const flat = (p, i) => ({ x: (0.5 - p.body[i][0]) * p.w / p.h, y: p.body[i][1] });
const between = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Shoulders look narrow when the player turns, so the body's height helps.
export function shoulderWidth(p) {
  const shoulders = between(flat(p, 11), flat(p, 12));
  return Math.max(apart(flat(p, 11), flat(p, 12)), 0.6 * apart(shoulders, between(flat(p, 23), flat(p, 24))));
}

// Looks at the newest updates. ms: how long one hand is held up and still.
// aim: what the game needs to place the blade, once ms reaches TUNE.holdMs.
export function holdUp(updates) {
  const last = updates.at(-1);
  if (!last?.body) return { ms: 0, aim: null };
  const unit = shoulderWidth(last);
  const arm = ARMS.reduce((a, b) => flat(last, a.wrist).y < flat(last, b.wrist).y ? a : b);
  const home = flat(last, arm.wrist);
  const held = [];
  for (let i = updates.length - 1; i >= 0; i--) {
    const p = updates[i];
    if (!p.body || (held.length && held.at(-1).at - p.at > TUNE.maxGapMs)) break;
    const wrist = flat(p, arm.wrist);
    if (flat(p, arm.elbow).y - wrist.y < 0.3 * unit || apart(wrist, home) > TUNE.holdWander * unit) break;
    held.push(p);
    if (last.at - p.at >= TUNE.holdMs) break;
  }
  const ms = held.length ? last.at - held.at(-1).at : 0;
  if (ms < TUNE.holdMs) return { ms, aim: null };

  const size = middle(held.map(shoulderWidth));
  const forearm = { x: mean(held.map(p => flat(p, arm.wrist).x - flat(p, arm.elbow).x)), y: mean(held.map(p => flat(p, arm.wrist).y - flat(p, arm.elbow).y)) };
  const colour = held.map(p => p.match?.[arm.wrist]).filter(Boolean);
  const hit = colour.length ? middle(colour.map(c => c.hit)) : 0;
  const seen = colour.length ? middle(colour.map(c => c.up)) : 0;
  return {
    ms,
    aim: {
      ...arm, unit: size,
      origin: { x: mean(held.map(p => between(flat(p, 11), flat(p, 12)).x)), y: mean(held.map(p => between(flat(p, 11), flat(p, 12)).y)) },
      turn: turnBetween(Math.atan2(forearm.y, forearm.x), UP), // The object points straight up in this pose.
      length: seen >= 0.4 ? seen : TUNE.bladeLength,
      hit: hit >= 0.04 ? hit : null, // null: too little colour to tell if the object is still in the hand.
    },
  };
}

// Enough to draw the player before the hold-up pose is done.
export const roughAim = p => ({ origin: between(flat(p, 11), flat(p, 12)), unit: shoulderWidth(p) });

// A body point in game space.
export function place(p, i, aim) {
  const q = flat(p, i);
  return { x: (q.x - aim.origin.x) / aim.unit, y: (q.y - aim.origin.y) / aim.unit };
}

// Where the object is now: from hand (x, y) to tip, at an angle.
export function blade(p, aim) {
  if (!p?.body) return null;
  const wrist = place(p, aim.wrist, aim), elbow = place(p, aim.elbow, aim);
  return withTip({
    at: p.at,
    x: wrist.x + (wrist.x - elbow.x) * 0.25, y: wrist.y + (wrist.y - elbow.y) * 0.25, // Middle of the hand.
    angle: Math.atan2(wrist.y - elbow.y, wrist.x - elbow.x) + aim.turn, length: aim.length,
  });
}
const withTip = b => ({ ...b, tip: { x: b.x + b.length * Math.cos(b.angle), y: b.y + b.length * Math.sin(b.angle) } });

// The blade part of the way (0 to 1) between two updates. Above 1 it looks ahead.
export function partWay(a, b, share) {
  return withTip({ ...b, x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share, angle: a.angle + turnBetween(a.angle, b.angle) * share });
}

export const tipSpeed = (a, b) => apart(a.tip, b.tip) / ((b.at - a.at) / 1000);

export const isSwing = (a, b) => Boolean(a && b) && b.at > a.at && b.at - a.at <= TUNE.maxGapMs && tipSpeed(a, b) >= TUNE.swingSpeed;

// Few updates arrive during a fast swing, so check the whole path between two of them.
export function cuts(a, b, fruit) {
  for (let i = 0; i <= 12; i++) {
    const { x, y, tip } = partWay(a, b, i / 12);
    const share = Math.max(0, Math.min(1, ((fruit.x - x) * (tip.x - x) + (fruit.y - y) * (tip.y - y)) / ((tip.x - x) ** 2 + (tip.y - y) ** 2)));
    if (Math.hypot(x + (tip.x - x) * share - fruit.x, y + (tip.y - y) * share - fruit.y) <= fruit.r) return true;
  }
  return false;
}
