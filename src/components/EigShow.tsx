import { useEffect, useMemo, useRef, useState } from 'react';
import { type Mat2, type Vec, V, apply, len, fmt, eigen, svd } from '../lib/linalg';

const PRESETS: { label: string; m: Mat2 }[] = [
  { label: 'symmetric', m: { a: 2, b: 1, c: 1, d: 2 } },
  { label: 'shear', m: { a: 1, b: 1, c: 0, d: 1 } },
  { label: 'rotation', m: { a: 0, b: -1, c: 1, d: 0 } },
  { label: 'near-singular', m: { a: 1, b: 0.99, c: 0.99, d: 1 } },
  { label: 'stretch', m: { a: 2, b: 0, c: 0, d: 0.5 } },
  { label: 'reflection', m: { a: 1, b: 0, c: 0, d: -1 } },
];

const START_THETA = Math.PI * 0.18;

export default function EigShow() {
  const cvRef = useRef<HTMLCanvasElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const statusRef = useRef<HTMLSpanElement>(null);
  const sweepBtnRef = useRef<HTMLButtonElement>(null);

  const [A, setA] = useState<Mat2>({ a: 2, b: 1, c: 1, d: 2 });
  const [mode, setMode] = useState<'eig' | 'svd'>('eig');
  const [reveal, setReveal] = useState(false);
  const [sweeping, setSweeping] = useState(false);

  // Mutable render state that changes every frame — kept out of React state
  // to avoid a re-render for every pointer move / animation tick, mirroring
  // the original imperative implementation.
  const thetaRef = useRef(START_THETA);
  const ARef = useRef(A);
  const modeRef = useRef(mode);
  const revealRef = useRef(reveal);
  const sweepingRef = useRef(sweeping);
  const draggingRef = useRef(false);
  const sizeRef = useRef({ W: 0, H: 0, cx: 0, cy: 0, scale: 110, dpr: 1 });
  const rafRef = useRef<number | null>(null);

  useEffect(() => { ARef.current = A; render(); }, [A]);
  useEffect(() => { modeRef.current = mode; render(); }, [mode]);
  useEffect(() => { revealRef.current = reveal; render(); }, [reveal]);
  useEffect(() => { sweepingRef.current = sweeping; }, [sweeping]);

  function getVar(n: string): string {
    return getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  }
  function S(v: Vec) {
    const { cx, cy, scale } = sizeRef.current;
    return { x: cx + v.x * scale, y: cy - v.y * scale };
  }

  function arrow(ctx: CanvasRenderingContext2D, from: Vec, to: Vec, color: string, width = 2.5, head = 11, glow = 0) {
    const A_ = S(from), B_ = S(to);
    ctx.save();
    if (glow > 0) { ctx.shadowColor = color; ctx.shadowBlur = glow; }
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(A_.x, A_.y); ctx.lineTo(B_.x, B_.y); ctx.stroke();
    const ang = Math.atan2(B_.y - A_.y, B_.x - A_.x);
    ctx.beginPath();
    ctx.moveTo(B_.x, B_.y);
    ctx.lineTo(B_.x - head * Math.cos(ang - 0.4), B_.y - head * Math.sin(ang - 0.4));
    ctx.lineTo(B_.x - head * Math.cos(ang + 0.4), B_.y - head * Math.sin(ang + 0.4));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function dashedLineDir(ctx: CanvasRenderingContext2D, dir: Vec, color: string) {
    const big = 12;
    const p1 = S(V(-dir.x * big, -dir.y * big)), p2 = S(V(dir.x * big, dir.y * big));
    ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.globalAlpha = .7;
    ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); ctx.restore();
  }
  function label(ctx: CanvasRenderingContext2D, v: Vec, text: string, color: string, dx = 8, dy = -8) {
    const p = S(v);
    ctx.save(); ctx.fillStyle = color; ctx.font = '13px ' + getComputedStyle(document.body).fontFamily;
    ctx.fillText(text, p.x + dx, p.y + dy); ctx.restore();
  }
  function grid(ctx: CanvasRenderingContext2D) {
    const { W, H, cx, cy, scale } = sizeRef.current;
    ctx.clearRect(0, 0, W, H);
    ctx.lineWidth = 1;
    const span = Math.ceil(Math.max(W, H) / scale / 2) + 1;
    for (let i = -span; i <= span; i++) {
      ctx.strokeStyle = i === 0 ? getVar('--grid-strong') : getVar('--grid');
      ctx.beginPath(); const vx = S(V(i, 0)).x; ctx.moveTo(vx, 0); ctx.lineTo(vx, H); ctx.stroke();
      ctx.beginPath(); const hy = S(V(0, i)).y; ctx.moveTo(0, hy); ctx.lineTo(W, hy); ctx.stroke();
    }
    ctx.strokeStyle = getVar('--grid-strong'); ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(W, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
  }
  function unitCircle(ctx: CanvasRenderingContext2D) {
    const { cx, cy, scale } = sizeRef.current;
    ctx.save(); ctx.strokeStyle = getVar('--x-col'); ctx.globalAlpha = .28; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, scale, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  function ellipseTrace(ctx: CanvasRenderingContext2D) {
    const Amat = ARef.current;
    ctx.save();
    ctx.strokeStyle = getVar('--trace'); ctx.lineWidth = 1.8; ctx.globalAlpha = .85;
    ctx.shadowColor = getVar('--trace'); ctx.shadowBlur = 7;
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const t = (i / 180) * Math.PI * 2;
      const p = S(apply(Amat, V(Math.cos(t), Math.sin(t))));
      i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.globalAlpha = .06; ctx.fillStyle = getVar('--trace'); ctx.fill();
    ctx.restore();
  }

  function render() {
    const cv = cvRef.current;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const Amat = ARef.current;
    const theta = thetaRef.current;
    const md = modeRef.current;

    grid(ctx); unitCircle(ctx); ellipseTrace(ctx);

    const x = V(Math.cos(theta), Math.sin(theta));
    const Ax = apply(Amat, x);
    const badge = badgeRef.current;

    if (md === 'eig') {
      const e = eigen(Amat);
      const cross = x.x * Ax.y - x.y * Ax.x;
      const sinang = Math.abs(cross) / (len(x) * len(Ax) || 1);
      const closeness = Math.max(0, 1 - sinang / 0.5);
      const locked = sinang < 0.02 && len(Ax) > 1e-6;

      if (revealRef.current && e.real) {
        dashedLineDir(ctx, e.v1, getVar('--lock'));
        if (!e.defective) dashedLineDir(ctx, e.v2, getVar('--lock'));
      }

      const glowX = 4 + closeness * 22;
      arrow(ctx, V(0, 0), x, getVar('--x-col'), 3, 12, glowX);
      arrow(ctx, V(0, 0), Ax, getVar('--ax-col'), 3, 12, locked ? 24 : 4);
      label(ctx, x, 'x', getVar('--x-col'));
      label(ctx, Ax, 'Ax', getVar('--ax-col'));

      if (badge) {
        if (locked) {
          const lam = (Ax.x * x.x + Ax.y * x.y) / (x.x * x.x + x.y * x.y);
          badge.textContent = 'λ = ' + fmt(lam, 3);
          badge.classList.add('hot');
          ctx.save(); ctx.strokeStyle = getVar('--lock'); ctx.globalAlpha = .5; ctx.setLineDash([3, 4]);
          const a1 = S(x), a2 = S(Ax); ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.stroke();
          ctx.restore();
        } else {
          badge.textContent = e.real ? 'searching' : 'no real eigenvector';
          badge.classList.remove('hot');
        }
      }
    } else {
      const s = svd(Amat);
      dashedLineDir(ctx, s.v1, getVar('--sv1'));
      dashedLineDir(ctx, s.v2, getVar('--sv2'));
      arrow(ctx, V(0, 0), s.v1, getVar('--sv1'), 2, 10, 3);
      arrow(ctx, V(0, 0), s.v2, getVar('--sv2'), 2, 10, 3);
      const img1 = V(s.u1.x * s.s1, s.u1.y * s.s1);
      const img2 = V(s.u2.x * s.s2, s.u2.y * s.s2);
      arrow(ctx, V(0, 0), img1, getVar('--sv1'), 3.5, 13, 14);
      arrow(ctx, V(0, 0), img2, getVar('--sv2'), 3.5, 13, 14);
      label(ctx, V(s.v1.x, s.v1.y), 'v₁', getVar('--sv1'));
      label(ctx, V(s.v2.x, s.v2.y), 'v₂', getVar('--sv2'));
      label(ctx, img1, 'σ₁u₁', getVar('--sv1'));
      label(ctx, img2, 'σ₂u₂', getVar('--sv2'));

      const x2 = V(Math.cos(theta), Math.sin(theta)), Ax2 = apply(Amat, x2);
      ctx.save(); ctx.globalAlpha = .35;
      arrow(ctx, V(0, 0), x2, getVar('--x-col'), 1.5, 8);
      arrow(ctx, V(0, 0), Ax2, getVar('--ax-col'), 1.5, 8);
      ctx.restore();

      if (badge) {
        badge.textContent = 'κ = ' + (isFinite(s.kappa) ? fmt(s.kappa, s.kappa > 100 ? 0 : 2) : '∞');
        badge.classList.toggle('hot', s.kappa > 50);
      }
    }
  }

  // ---- side-panel readouts (depend only on A, not theta) ----
  const e = useMemo(() => eigen(A), [A]);
  const s = useMemo(() => svd(A), [A]);
  const det = fmt(A.a * A.d - A.b * A.c);
  const tr = fmt(A.a + A.d);
  const eigText = e.real
    ? fmt(e.l1) + ' , ' + fmt(e.l2) + (e.defective ? '  (defective)' : '')
    : fmt(e.tr / 2) + ' ± ' + fmt(Math.sqrt(4 * e.det - e.tr * e.tr) / 2) + 'i';
  const sigText = fmt(s.s1) + ' , ' + fmt(s.s2);
  const kapText = isFinite(s.kappa) ? fmt(s.kappa, s.kappa > 100 ? 0 : 2) : '∞';
  const kapWarn = s.kappa > 50;
  const kapNote =
    !isFinite(s.kappa) || s.kappa > 1e6
      ? { __html: '<b>singular.</b> the ellipse collapses to a segment — one direction is annihilated. inverse is infinite.' }
      : s.kappa > 50
      ? { __html: '<b>ill-conditioned.</b> the ellipse is nearly flat; solving Ax=b amplifies error ~κ×. this is the regime where normal equations die.' }
      : s.kappa > 8
      ? { __html: 'moderate stretch between the two singular directions.' }
      : { __html: 'well-conditioned — the map treats all directions comparably.' };

  const hint = useMemo(() => {
    if (mode === 'eig') {
      return {
        __html:
          '<b>Hunt for an eigenvector.</b> Drag <code>x</code> around the unit circle and watch <code>Ax</code>. ' +
          'Almost everywhere the two arrows point in <i>different</i> directions — the map rotates as well as stretches. ' +
          'An <b>eigenvector</b> is a direction where <code>Ax</code> is perfectly parallel (or anti-parallel) to <code>x</code>: the arrows line up, no rotation, pure scaling. ' +
          'That scale factor is the <b>eigenvalue</b> — the Rayleigh quotient x·Ax / x·x, shown the instant you lock on. ' +
          'The green ellipse is the image of the whole circle; its two "flattest/fattest" directions are where eigen-alignment tends to live for symmetric A.',
      };
    }
    return {
      __html:
        '<b>See the SVD geometrically.</b> Every A maps the unit circle to an ellipse. ' +
        'The <span style="color:var(--sv1)">v₁</span>,<span style="color:var(--sv2)">v₂</span> are an <i>orthonormal</i> frame in the input that maps to the <b>ellipse\'s principal axes</b> ' +
        'σ₁u₁, σ₂u₂ — which stay orthogonal. The axis lengths are the singular values σ₁ ≥ σ₂. ' +
        'The condition number <b>κ = σ₁/σ₂</b> is literally how elongated the ellipse is: a circle → κ=1, a flat sliver → κ huge. ' +
        'Try <code>near-singular</code> and watch the ellipse squash — that\'s ill-conditioning you can see.',
    };
  }, [mode]);

  // ---- interaction ----
  function setLive(v: boolean) {
    dotRef.current?.classList.toggle('live', v);
    if (statusRef.current) statusRef.current.textContent = v ? 'live' : 'steer x';
  }
  function pointerAngle(ev: React.PointerEvent<HTMLCanvasElement>) {
    const cv = cvRef.current!;
    const rect = cv.getBoundingClientRect();
    const { W, H, cx, cy } = sizeRef.current;
    const px = (ev.clientX - rect.left) * (W / rect.width);
    const py = (ev.clientY - rect.top) * (H / rect.height);
    return Math.atan2(cy - py, px - cx);
  }
  function onPointerDown(ev: React.PointerEvent<HTMLCanvasElement>) {
    draggingRef.current = true;
    stopSweep();
    thetaRef.current = pointerAngle(ev);
    cvRef.current?.setPointerCapture(ev.pointerId);
    render();
    setLive(true);
  }
  function onPointerMove(ev: React.PointerEvent<HTMLCanvasElement>) {
    if (draggingRef.current) { thetaRef.current = pointerAngle(ev); render(); }
  }
  function onPointerUp() { draggingRef.current = false; setLive(false); }
  function onPointerLeave() { if (!sweepingRef.current) setLive(false); }

  function loadMatrix(m: Mat2) { setA(m); }

  function switchMode(m: 'eig' | 'svd') {
    setMode(m);
    badgeRef.current?.classList.remove('hot');
  }

  function startSweep() {
    setSweeping(true);
    sweepingRef.current = true;
    if (sweepBtnRef.current) { sweepBtnRef.current.textContent = 'pause ▪'; sweepBtnRef.current.classList.add('active'); }
    setLive(true);
    const step = () => {
      if (!sweepingRef.current) return;
      thetaRef.current += 0.012;
      if (modeRef.current === 'eig') {
        const x = V(Math.cos(thetaRef.current), Math.sin(thetaRef.current));
        const Ax = apply(ARef.current, x);
        const sinang = Math.abs(x.x * Ax.y - x.y * Ax.x) / (len(x) * len(Ax) || 1);
        if (sinang < 0.05) thetaRef.current -= 0.009;
      }
      render();
      rafRef.current = requestAnimationFrame(step);
    };
    step();
  }
  function stopSweep() {
    setSweeping(false);
    sweepingRef.current = false;
    if (sweepBtnRef.current) { sweepBtnRef.current.textContent = 'sweep ▸'; sweepBtnRef.current.classList.remove('active'); }
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setLive(false);
  }
  function toggleSweep() { sweepingRef.current ? stopSweep() : startSweep(); }
  function resetX() { thetaRef.current = START_THETA; render(); }

  // ---- resize / mount ----
  useEffect(() => {
    function resize() {
      const cv = cvRef.current;
      if (!cv) return;
      const rect = cv.parentElement!.getBoundingClientRect();
      const cssW = rect.width, cssH = Math.min(rect.width, 560);
      const dpr = window.devicePixelRatio || 1;
      cv.width = cssW * dpr; cv.height = cssH * dpr;
      cv.style.height = cssH + 'px';
      const ctx = cv.getContext('2d');
      ctx?.setTransform(1, 0, 0, 1, 0, 0);
      const W = cv.width, H = cv.height;
      sizeRef.current = { W, H, cx: W / 2, cy: H / 2, scale: Math.min(W, H) / 4.4, dpr };
      render();
    }
    resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="wrap">
      <header>
        <h1 className="brand">eig<span className="beam">show</span></h1>
        <p className="tag">a scope for linear maps</p>
        <div className="status">
          <span className="dot" ref={dotRef}></span>
          <span ref={statusRef}>steer x</span>
        </div>
        <a
          className="gh-link"
          href="https://github.com/cecinuga/eigshow/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="View eigshow on GitHub"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38
              0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13
              -.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07
              -1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12
              0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27
              1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15
              0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48
              0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          GitHub
        </a>
      </header>

      <p className="intro">
        <b>eigshow</b> is a free, interactive visualizer for <b>eigenvectors</b>, <b>eigenvalues</b>, and the{' '}
        <b>singular value decomposition (SVD)</b> of 2×2 matrices — steer a probe vector on the unit circle and watch
        its eigenvalues, singular values, and condition number update live.
      </p>

      <div className="stage">
        <div className="scope">
          <div className="modepill">
            <button className={mode === 'eig' ? 'on' : ''} onClick={() => switchMode('eig')}>eig</button>
            <button className={mode === 'svd' ? 'on' : ''} onClick={() => switchMode('svd')}>svd</button>
          </div>
          <div className="lockbadge" ref={badgeRef}>searching</div>
          <canvas
            ref={cvRef}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={onPointerLeave}
          />
        </div>

        <div className="side">
          <div className="card">
            <h3>Matrix A</h3>
            <div className="matgrid">
              <input type="number" step="0.1" value={A.a}
                onChange={(ev) => { const v = parseFloat(ev.target.value); if (!isNaN(v)) setA({ ...A, a: v }); }} />
              <input type="number" step="0.1" value={A.b}
                onChange={(ev) => { const v = parseFloat(ev.target.value); if (!isNaN(v)) setA({ ...A, b: v }); }} />
              <input type="number" step="0.1" value={A.c}
                onChange={(ev) => { const v = parseFloat(ev.target.value); if (!isNaN(v)) setA({ ...A, c: v }); }} />
              <input type="number" step="0.1" value={A.d}
                onChange={(ev) => { const v = parseFloat(ev.target.value); if (!isNaN(v)) setA({ ...A, d: v }); }} />
            </div>
            <div className="presets">
              {PRESETS.map((p) => (
                <button key={p.label} onClick={() => loadMatrix(p.m)}>{p.label}</button>
              ))}
            </div>
          </div>

          <div className="card">
            <h3>Readout</h3>
            <div className="row"><span className="k">det</span><span className="v">{det}</span></div>
            <div className="row"><span className="k">trace</span><span className="v">{tr}</span></div>
            <div className="row"><span className="k">eigenvalues</span>
              <span className={'v' + (e.real ? ' eig' : ' warnv')}>{eigText}</span></div>
            <div className="row"><span className="k">σ₁ , σ₂</span><span className="v sig">{sigText}</span></div>
            <div className="row"><span className="k">κ = σ₁/σ₂</span>
              <span className={'v' + (kapWarn ? ' warnv' : '')}>{kapText}</span></div>
            <div className="kappa-note" dangerouslySetInnerHTML={kapNote}></div>
          </div>

          <div className="card">
            <h3>Controls</h3>
            <div className="controls">
              <button ref={sweepBtnRef} onClick={toggleSweep}>{sweeping ? 'pause ▪' : 'sweep ▸'}</button>
              <button onClick={resetX}>reset x</button>
            </div>
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 9 }}>
              <label className="tog">
                <input type="checkbox" checked={reveal} onChange={(ev) => setReveal(ev.target.checked)} />
                reveal eigenvector axes
              </label>
            </div>
          </div>
        </div>
      </div>

      <div className="legend">
        <span><i className="swatch" style={{ background: 'var(--x-col)' }}></i> x — the probe you steer (on the unit circle)</span>
        <span><i className="swatch" style={{ background: 'var(--ax-col)' }}></i> Ax — the response</span>
        <span><i className="swatch" style={{ background: 'var(--trace)' }}></i> locus of Ax (image of the circle)</span>
      </div>

      <div className="hint" dangerouslySetInnerHTML={hint}></div>
    </div>
  );
}
