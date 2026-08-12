// Pure 2x2 linear-algebra helpers for the eigshow scope.
// Ported 1:1 from the original vanilla-JS implementation.

export type Vec = { x: number; y: number };
export type Mat2 = { a: number; b: number; c: number; d: number };

export const V = (x: number, y: number): Vec => ({ x, y });

export function apply(A: Mat2, v: Vec): Vec {
  return V(A.a * v.x + A.b * v.y, A.c * v.x + A.d * v.y);
}

export function len(v: Vec): number {
  return Math.hypot(v.x, v.y);
}

export function fmt(n: number, p = 2): string {
  if (!isFinite(n)) return '∞';
  const s = n.toFixed(p);
  return s === '-0.00' ? '0.00' : s;
}

export type Eigen =
  | { real: false; tr: number; det: number }
  | {
      real: true;
      tr: number;
      det: number;
      l1: number;
      l2: number;
      v1: Vec;
      v2: Vec;
      defective: boolean;
    };

export function eigen(A: Mat2): Eigen {
  const { a, b, c, d } = A;
  const tr = a + d;
  const det = a * d - b * c;
  const disc = tr * tr - 4 * det;
  if (disc < -1e-12) return { real: false, tr, det };
  const s = Math.sqrt(Math.max(disc, 0));
  const l1 = (tr + s) / 2;
  const l2 = (tr - s) / 2;
  const vecFor = (l: number): Vec => {
    let v: Vec;
    if (Math.abs(b) > 1e-9) v = V(b, l - a);
    else if (Math.abs(c) > 1e-9) v = V(l - d, c);
    else v = Math.abs(l - a) < 1e-9 ? V(1, 0) : V(0, 1);
    const L = len(v) || 1;
    return V(v.x / L, v.y / L);
  };
  return {
    real: true,
    tr,
    det,
    l1,
    l2,
    v1: vecFor(l1),
    v2: vecFor(l2),
    defective: Math.abs(disc) < 1e-9,
  };
}

export type Svd = {
  s1: number;
  s2: number;
  v1: Vec;
  v2: Vec;
  u1: Vec;
  u2: Vec;
  kappa: number;
};

export function svd(A: Mat2): Svd {
  const { a, b, c, d } = A;
  const p = a * a + c * c;
  const q = a * b + c * d;
  const r = b * b + d * d; // A^T A entries
  const m = (p + r) / 2;
  const diff = Math.sqrt(((p - r) / 2) ** 2 + q * q);
  const mu1 = m + diff;
  const mu2 = Math.max(m - diff, 0);
  const s1 = Math.sqrt(mu1);
  const s2 = Math.sqrt(mu2);
  // right singular vec for mu1 (eigenvector of A^T A)
  let v1: Vec;
  if (Math.abs(q) > 1e-9) v1 = V(mu1 - r, q);
  else v1 = p >= r ? V(1, 0) : V(0, 1);
  const L = len(v1) || 1;
  v1 = V(v1.x / L, v1.y / L);
  const v2 = V(-v1.y, v1.x);
  const u1 =
    s1 > 1e-9
      ? (() => {
          const u = apply(A, v1);
          const l = len(u) || 1;
          return V(u.x / l, u.y / l);
        })()
      : V(0, 0);
  const u2 =
    s2 > 1e-9
      ? (() => {
          const u = apply(A, v2);
          const l = len(u) || 1;
          return V(u.x / l, u.y / l);
        })()
      : V(0, 0);
  return { s1, s2, v1, v2, u1, u2, kappa: s2 > 1e-12 ? s1 / s2 : Infinity };
}
