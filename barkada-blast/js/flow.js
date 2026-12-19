// Barkada Blast - reading the phone's turn from the camera picture itself.
// Some phones have no gyroscope or compass, so their motion sensor reports tilt but not left/right turning.
// The camera picture always slides when the phone turns, so we measure that slide and turn the game view with it.

// Finds how far the picture slid between two small grayscale frames (Uint8 arrays, w x h).
// Returns { dx, dy } in pixels (content that was at x is now at x + dx), or null for a blank or unclear picture.
export function estimateShift(prev, cur, w, h, maxDx = 8, maxDy = 5) {
  let mean = 0;
  for (let i = 0; i < cur.length; i += 3) mean += cur[i];
  mean /= Math.ceil(cur.length / 3);
  let spread = 0;
  for (let i = 0; i < cur.length; i += 3) spread += Math.abs(cur[i] - mean);
  spread /= Math.ceil(cur.length / 3);
  if (spread < 6) return null; // too plain (a blank wall, a covered lens): can't tell

  const cost = (dx, dy) => {
    let sum = 0, n = 0;
    const x0 = Math.max(0, -dx) + 1, x1 = Math.min(w, w - dx) - 1;
    const y0 = Math.max(0, -dy) + 1, y1 = Math.min(h, h - dy) - 1;
    for (let y = y0; y < y1; y += 2) {
      const r1 = y * w, r2 = (y + dy) * w + dx;
      for (let x = x0; x < x1; x += 2) { sum += Math.abs(cur[r2 + x] - prev[r1 + x]); n++; }
    }
    return n ? sum / n : Infinity;
  };
  let best = Infinity, bx = 0, by = 0, worst = 0;
  const table = new Map();
  for (let dy = -maxDy; dy <= maxDy; dy++) {
    for (let dx = -maxDx; dx <= maxDx; dx++) {
      const c = cost(dx, dy);
      table.set(dx + ',' + dy, c);
      if (c < best) { best = c; bx = dx; by = dy; }
      if (c > worst) worst = c;
    }
  }
  if (!(worst > best * 1.15)) return null; // no clear match (repeating pattern, motion blur)
  // Sub-pixel refinement with a parabola through the neighbours.
  const sub = (a, b, c) => { const d = a - 2 * b + c; return d > 0 ? (a - c) / (2 * d) : 0; };
  const cx = sub(table.get(bx - 1 + ',' + by) ?? best, best, table.get(bx + 1 + ',' + by) ?? best);
  const cy = sub(table.get(bx + ',' + (by - 1)) ?? best, best, table.get(bx + ',' + (by + 1)) ?? best);
  return { dx: bx + Math.max(-0.5, Math.min(0.5, cx)), dy: by + Math.max(-0.5, Math.min(0.5, cy)), err: best };
}

// Decides whether the motion sensor's left/right turning can be trusted, by comparing it with the camera slide.
// Both inputs are heading changes in radians (clockwise positive). Once the sensor is caught out, the camera wins for good.
export class YawJudge {
  constructor() { this.source = 'sensor'; this.ff = 0; this.sf = 0; this.moved = 0; }
  add(sensorDelta, cameraDelta) {
    if (this.source === 'camera') return this.source;
    this.ff += cameraDelta * cameraDelta;
    this.sf += sensorDelta * cameraDelta;
    this.moved += Math.abs(cameraDelta);
    if (this.moved > 0.4) { // about 23 degrees of turning seen by the camera
      const agree = this.sf / this.ff; // about 1 when the sensor turns with the picture
      if (agree < 0.35) this.source = 'camera';
      this.ff = this.sf = this.moved = 0;
    }
    return this.source;
  }
}
