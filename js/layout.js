// World geometry: where plots, the fountain, and the gate sit for each level.
// Shared by the renderer (drawing) and main (hit-testing), so it lives alone.

export const W = 960;   // logical canvas size; scaled to fit the window
export const H = 600;

const GRID = [
  { cols: 3, rows: 2 }, // courtyard, 6
  { cols: 5, rows: 2 }, // backyard, 10
  { cols: 7, rows: 2 }, // church, 14
  { cols: 6, rows: 3 }, // community, 18
];

export function plotPositions(levelIdx) {
  const { cols, rows } = GRID[levelIdx];
  const areaX0 = 200, areaX1 = 790;
  const areaY0 = 240, areaY1 = rows === 3 ? 540 : 500;
  const pts = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      pts.push({
        x: areaX0 + ((c + 0.5) / cols) * (areaX1 - areaX0),
        y: areaY0 + ((r + 0.5) / rows) * (areaY1 - areaY0),
      });
    }
  }
  return pts;
}

export function fountainPos() { return { x: 880, y: 350 }; }
export function gatePos() { return { x: 72, y: 330 }; }

// ladies line up at the gate, queueing down the path
export function ladyPos(i) { return { x: 62 + (i % 2) * 16, y: 306 + i * 60 }; }

export function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

// how close Roxanne must be to act on something
export const REACH = 56;

// Roxanne can walk anywhere in the garden band
export function clampWalk(p) {
  return { x: Math.min(W - 30, Math.max(30, p.x)), y: Math.min(H - 40, Math.max(215, p.y)) };
}
