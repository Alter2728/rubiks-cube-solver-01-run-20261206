// Rubik's Cube solver for make.fun rubiks-cube-solver-01-run-20261206.
// Kociemba two-phase solver (min2phase style), written fresh for this run.
// Phase-1 enumerates paths into the subgroup H (twist=0, flip=0, slice solved)
// by increasing depth; each H state is finished with an optimal phase-2 search
// (memoised per H state), keeping the shortest total found. The phase-2 cap
// tightens as the best improves. Search is budgeted by a deterministic node
// counter per cube (never by the clock), so repeated runs produce
// byte-identical output.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const fIdx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fIdx('U', 9), fIdx('R', 1), fIdx('F', 3)], [fIdx('U', 7), fIdx('F', 1), fIdx('L', 3)],
  [fIdx('U', 1), fIdx('L', 1), fIdx('B', 3)], [fIdx('U', 3), fIdx('B', 1), fIdx('R', 3)],
  [fIdx('D', 3), fIdx('F', 9), fIdx('R', 7)], [fIdx('D', 1), fIdx('L', 9), fIdx('F', 7)],
  [fIdx('D', 7), fIdx('B', 9), fIdx('L', 7)], [fIdx('D', 9), fIdx('R', 9), fIdx('B', 7)],
];
const EDGE_FACELET = [
  [fIdx('U', 6), fIdx('R', 2)], [fIdx('U', 8), fIdx('F', 2)], [fIdx('U', 4), fIdx('L', 2)], [fIdx('U', 2), fIdx('B', 2)],
  [fIdx('D', 6), fIdx('R', 8)], [fIdx('D', 2), fIdx('F', 8)], [fIdx('D', 4), fIdx('L', 8)], [fIdx('D', 8), fIdx('B', 8)],
  [fIdx('F', 6), fIdx('R', 4)], [fIdx('F', 4), fIdx('L', 6)], [fIdx('B', 6), fIdx('L', 4)], [fIdx('B', 4), fIdx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Basic face turns (U R F D L B) as cubie permutations + orientation deltas.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

function parseFacelets(s) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]], c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    let j = -1;
    for (let k = 0; k < 8; k++) if (CORNER_COLOR[k][0] === s[CORNER_FACELET[i][ori]] && CORNER_COLOR[k][1] === c1 && CORNER_COLOR[k][2] === c2) j = k;
    cp[i] = j; co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = -1, o = 0;
    for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === a && EDGE_COLOR[k][1] === b) j = k;
    if (j < 0) { o = 1; for (let k = 0; k < 12; k++) if (EDGE_COLOR[k][0] === b && EDGE_COLOR[k][1] === a) j = k; }
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// ---- coordinates ----
const BINOM = [];
for (let n = 0; n < 13; n++) { BINOM.push(new Array(13).fill(0)); BINOM[n][0] = 1; for (let k = 1; k <= n; k++) BINOM[n][k] = (BINOM[n - 1]?.[k - 1] ?? 0) + (BINOM[n - 1]?.[k] ?? 0); }
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function twistOf(co) { let t = 0; for (let i = 6; i >= 0; i--) t = t * 3 + co[i]; return t; }
function flipOf(eo) { let t = 0; for (let i = 10; i >= 0; i--) t = t * 2 + eo[i]; return t; }
function sliceOf(ep) {
  const p = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) p.push(i);
  return BINOM[p[0]][1] + BINOM[p[1]][2] + BINOM[p[2]][3] + BINOM[p[3]][4];
}
const SLICE_GOAL = 494;
function permOf(arr, off, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (arr[off + j] < arr[off + i]) cnt++;
    idx += cnt * FACT[n - 1 - i];
  }
  return idx;
}
function setTwist(t, co) { let s = 0; for (let i = 0; i < 7; i++) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; } co[7] = (3 - (s % 3)) % 3; }
function setFlip(t, eo) { let s = 0; for (let i = 0; i < 11; i++) { eo[i] = t % 2; s += eo[i]; t = (t / 2) | 0; } eo[11] = s % 2; }
function setSlice(idx, ep) {
  const p = [0, 0, 0, 0];
  let rem = idx;
  for (let k = 3; k >= 0; k--) {
    let v = k;
    while (BINOM[v + 1][k + 1] <= rem) v++;
    p[k] = v; rem -= BINOM[v][k + 1];
  }
  let ud = 0;
  for (let i = 0; i < 12; i++) ep[i] = -1;
  for (let k = 0; k < 4; k++) ep[p[k]] = 8 + k;
  for (let i = 0; i < 12; i++) if (ep[i] < 0) ep[i] = ud++;
}
function setPerm(idx, arr, off, n, base) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(base + i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (idx / f) | 0;
    idx -= k * f;
    arr[off + i] = avail[k];
    avail.splice(k, 1);
  }
}

// apply one basic face turn (face 0..5) to cubie arrays in place
function applyFace(cp, co, ep, eo, face) {
  const m = BASIC[face];
  const ncp = new Array(8), nco = new Array(8), nep = new Array(12), neo = new Array(12);
  for (let to = 0; to < 8; to++) { const fr = m.cp[to]; ncp[to] = cp[fr]; nco[to] = (co[fr] + m.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const fr = m.ep[to]; nep[to] = ep[fr]; neo[to] = (eo[fr] + m.eo[to]) % 2; }
  for (let i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
}
function applyMove(cp, co, ep, eo, move) {
  const face = (move / 3) | 0, times = (move % 3) + 1;
  for (let k = 0; k < times; k++) applyFace(cp, co, ep, eo, face);
}

// ---- move tables ----
const PHASE2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
const twistMove = new Int16Array(2187 * 18);
const flipMove = new Int16Array(2048 * 18);
const sliceMove = new Int16Array(495 * 18);
const cornerMove = new Int32Array(40320 * 18);
const edgeMove = new Int32Array(40320 * 18);
const slicePermMove = new Int16Array(24 * 18);
{
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  const cp2 = new Array(8), co2 = new Array(8), ep2 = new Array(12), eo2 = new Array(12);
  const ident = () => { for (let i = 0; i < 8; i++) { cp[i] = i; co[i] = 0; } for (let i = 0; i < 12; i++) { ep[i] = i; eo[i] = 0; } };
  const copyTo2 = () => { for (let i = 0; i < 8; i++) { cp2[i] = cp[i]; co2[i] = co[i]; } for (let i = 0; i < 12; i++) { ep2[i] = ep[i]; eo2[i] = eo[i]; } };
  for (let t = 0; t < 2187; t++) { ident(); setTwist(t, co); for (let mv = 0; mv < 18; mv++) { copyTo2(); applyMove(cp2, co2, ep2, eo2, mv); twistMove[t * 18 + mv] = twistOf(co2); } }
  for (let t = 0; t < 2048; t++) { ident(); setFlip(t, eo); for (let mv = 0; mv < 18; mv++) { copyTo2(); applyMove(cp2, co2, ep2, eo2, mv); flipMove[t * 18 + mv] = flipOf(eo2); } }
  for (let t = 0; t < 495; t++) { ident(); setSlice(t, ep); for (let mv = 0; mv < 18; mv++) { copyTo2(); applyMove(cp2, co2, ep2, eo2, mv); sliceMove[t * 18 + mv] = sliceOf(ep2); } }
  for (let t = 0; t < 40320; t++) { ident(); setPerm(t, cp, 0, 8, 0); for (let mv = 0; mv < 18; mv++) { copyTo2(); applyMove(cp2, co2, ep2, eo2, mv); cornerMove[t * 18 + mv] = permOf(cp2, 0, 8); } }
  for (let t = 0; t < 40320; t++) { ident(); setPerm(t, ep, 0, 8, 0); for (const mv of PHASE2_MOVES) { copyTo2(); applyMove(cp2, co2, ep2, eo2, mv); edgeMove[t * 18 + mv] = permOf(ep2, 0, 8); } }
  for (let t = 0; t < 24; t++) { ident(); setPerm(t, ep, 8, 4, 8); for (const mv of PHASE2_MOVES) { copyTo2(); applyMove(cp2, co2, ep2, eo2, mv); slicePermMove[t * 18 + mv] = permOf(ep2, 8, 4); } }
}

// ---- pruning tables (BFS) ----
function bfs(sizeA, sizeB, goalA, goalB, moveA, moveB, moves) {
  const dist = new Int8Array(sizeA * sizeB).fill(-1);
  const q = new Int32Array(sizeA * sizeB);
  let qh = 0, qt = 0;
  const start = goalA * sizeB + goalB;
  dist[start] = 0; q[qt++] = start;
  while (qh < qt) {
    const cur = q[qh++];
    const a = (cur / sizeB) | 0, b = cur % sizeB;
    const d = dist[cur] + 1;
    for (let mi = 0; mi < moves.length; mi++) {
      const mv = moves[mi];
      const nIdx = moveA[a * 18 + mv] * sizeB + moveB[b * 18 + mv];
      if (dist[nIdx] < 0) { dist[nIdx] = d; q[qt++] = nIdx; }
    }
  }
  return dist;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, i) => i);
const pruneTwistSlice = bfs(2187, 495, 0, SLICE_GOAL, twistMove, sliceMove, ALL_MOVES);
const pruneFlipSlice = bfs(2048, 495, 0, SLICE_GOAL, flipMove, sliceMove, ALL_MOVES);
const pruneCorner = bfs(40320, 24, 0, 0, cornerMove, slicePermMove, PHASE2_MOVES);
const pruneEdge = bfs(40320, 24, 0, 0, edgeMove, slicePermMove, PHASE2_MOVES);
const pruneTwistFlip = bfs(2187, 2048, 0, 0, twistMove, flipMove, ALL_MOVES);

// ---- search ----
// Per-cube deterministic node budget (reset for every cube): the best solution
// is usually found early in the phase-1 enumeration, and the deep limits
// mostly confirm that nothing shorter exists, so a per-cube cap keeps the
// whole set inside the wall budget while keeping the best found so far.
const NODE_BUDGET = 1000000;
let nodes = 0;
let budgetHit = false;
let bestTotal = Infinity;
let bestMoves = null;
const axisOf = (face) => face % 3; // U0 D3 -> 0, R1 L4 -> 1, F2 B5 -> 2

// Cache of optimal phase-2 completions: key (corner, edge, sliceP) -> moves array.
// The optimal completion does not depend on the cap, so it is reusable.
const p2Cache = new Map();
const p2Key = (c, e, sp) => (c * 40320 + e) * 24 + sp;

function phase2Search(corner, edge, sliceP, maxDepth) {
  const key = p2Key(corner, edge, sliceP);
  const hit = p2Cache.get(key);
  if (hit && hit.length <= maxDepth) return hit;
  const h0 = Math.max(pruneCorner[corner * 24 + sliceP], pruneEdge[edge * 24 + sliceP]);
  if (h0 > maxDepth) return null;
  const path = new Int8Array(24);
  let found = null;
  function dfs(c, e, sp, depth, limit, prevFace) {
    if (found) return;
    if (++nodes > NODE_BUDGET && bestMoves) { budgetHit = true; return; }
    if (c === 0 && e === 0 && sp === 0) {
      if (depth === limit) found = Array.from(path.subarray(0, depth));
      return;
    }
    if (depth === limit) return;
    const rem = limit - depth - 1;
    for (let mi = 0; mi < PHASE2_MOVES.length; mi++) {
      const mv = PHASE2_MOVES[mi];
      const face = (mv / 3) | 0;
      if (prevFace >= 0) {
        if (face === prevFace) continue;
        if (axisOf(face) === axisOf(prevFace) && face < prevFace) continue;
      }
      const nc = cornerMove[c * 18 + mv], ne = edgeMove[e * 18 + mv], nsp = slicePermMove[sp * 18 + mv];
      const h = Math.max(pruneCorner[nc * 24 + nsp], pruneEdge[ne * 24 + nsp]);
      if (h > rem) continue;
      path[depth] = mv;
      dfs(nc, ne, nsp, depth + 1, limit, face);
      if (found || budgetHit) return;
    }
  }
  for (let limit = h0; limit <= maxDepth; limit++) {
    dfs(corner, edge, sliceP, 0, limit, -1);
    if (found || budgetHit) break;
  }
  if (found) p2Cache.set(key, found);
  return found;
}

function mergeMoves(a, b) {
  const out = a.concat(b);
  // merge adjacent same-face moves (only possible at the phase boundary)
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 1 < out.length; i++) {
      const f1 = (out[i] / 3) | 0, f2 = (out[i + 1] / 3) | 0;
      if (f1 === f2) {
        const p = ((out[i] % 3) + 1 + (out[i + 1] % 3) + 1) % 4;
        if (p === 0) out.splice(i, 2); else out.splice(i, 2, f1 * 3 + (p - 1));
        changed = true;
        break;
      }
    }
  }
  return out;
}

function solveCube(cube) {
  nodes = 0; budgetHit = false; bestTotal = Infinity; bestMoves = null;
  const t0 = twistOf(cube.co), f0 = flipOf(cube.eo), s0 = sliceOf(cube.ep);
  const c0 = permOf(cube.cp, 0, 8);
  const h1 = Math.max(pruneTwistSlice[t0 * 495 + s0], pruneFlipSlice[f0 * 495 + s0], pruneTwistFlip[t0 * 2048 + f0]);
  const path = [];
  const ep = new Int8Array(12);
  for (let i = 0; i < 12; i++) ep[i] = cube.ep[i];
  const scratch = new Int8Array(12);
  function epApplyInPlace(mv) {
    const perm = BASIC[(mv / 3) | 0].ep;
    const times = (mv % 3) + 1;
    for (let k = 0; k < times; k++) {
      for (let i = 0; i < 12; i++) scratch[i] = ep[perm[i]];
      for (let i = 0; i < 12; i++) ep[i] = scratch[i];
    }
  }
  const invMove = (mv) => ((mv / 3) | 0) * 3 + (2 - (mv % 3));

  function evaluatePhase1(corner, depth) {
    const edge = permOf(ep, 0, 8);
    const sliceP = permOf(ep, 8, 4);
    const h2 = Math.max(pruneCorner[corner * 24 + sliceP], pruneEdge[edge * 24 + sliceP]);
    if (depth + h2 > bestTotal) return;
    const maxD2 = bestTotal === Infinity ? 20 : bestTotal - depth;
    const sol2 = phase2Search(corner, edge, sliceP, maxD2);
    if (sol2) {
      const combined = mergeMoves(path.slice(), sol2);
      if (combined.length < bestTotal) { bestTotal = combined.length; bestMoves = combined; }
    }
  }

  // Phase-1 DFS to exactly `limit` depth; at H states, finish with an
  // optimal phase-2 search capped by the best total found so far.
  function dfs1(tw, fl, sl, corner, depth, limit, prevFace) {
    if (budgetHit) return;
    if (++nodes > NODE_BUDGET && bestMoves) { budgetHit = true; return; }
    if (tw === 0 && fl === 0 && sl === SLICE_GOAL) {
      if (depth === limit) evaluatePhase1(corner, depth);
      return;
    }
    if (depth === limit) return;
    const rem = limit - depth - 1;
    for (let mv = 0; mv < 18; mv++) {
      const face = (mv / 3) | 0;
      if (prevFace >= 0) {
        if (face === prevFace) continue;
        if (axisOf(face) === axisOf(prevFace) && face < prevFace) continue;
      }
      const ntw = twistMove[tw * 18 + mv], nfl = flipMove[fl * 18 + mv], nsl = sliceMove[sl * 18 + mv];
      const h = Math.max(pruneTwistSlice[ntw * 495 + nsl], pruneFlipSlice[nfl * 495 + nsl], pruneTwistFlip[ntw * 2048 + nfl]);
      if (h > rem) continue;
      epApplyInPlace(mv);
      path.push(mv);
      dfs1(ntw, nfl, nsl, cornerMove[corner * 18 + mv], depth + 1, limit, face);
      path.pop();
      epApplyInPlace(invMove(mv));
      if (budgetHit) return;
    }
  }

  // Enumerate phase-1 depths from the phase-1 distance upward, keeping the
  // shortest total found; the phase-2 cap tightens as the best improves.
  for (let limit = h1; limit < bestTotal && !budgetHit && limit <= h1 + 6; limit++) {
    dfs1(t0, f0, s0, c0, 0, limit, -1);
  }
  return bestMoves ?? [];
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
for (const id of readdirSync(I).sort()) {
  const text = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  const cube = parseFacelets(text);
  const sol = solveCube(cube);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), sol.map(moveName).join(' ') + '\n');
}
