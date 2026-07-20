/* Landing — ported from the AutoCell design canvas (Downloads/web design autocell/AutoCell.dc.html).
   Live Conway Game of Life, study showcase, thesis, how-it-works, CTA, footer.
   CTAs enter the console via `up({ view: ... })`. */

import React, { useState, useEffect, useRef, useCallback } from "react";
import { C, F } from "./theme.js";

const Logo = ({ size = 22 }) => (
  <svg width={size} height={size} viewBox="0 0 22 22">
    <rect x="2.5" y="2.5" width="7" height="7" rx="1.4" fill={C.ink} />
    <rect x="12.5" y="2.5" width="7" height="7" rx="1.4" fill={C.ghost} />
    <rect x="2.5" y="12.5" width="7" height="7" rx="1.4" fill={C.ghost} />
    <rect x="12.5" y="12.5" width="7" height="7" rx="1.4" fill={C.orange} />
  </svg>
);

function GameOfLife() {
  const canvasRef = useRef(null);
  const ca = useRef(null);
  const painting = useRef(false);
  const timer = useRef(null);
  const stepN = useRef(0);
  const stale = useRef(0);

  const roundRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  const seedGrid = (cols, rows) => {
    const g = Array.from({ length: rows }, () => Array(cols).fill(0));
    const glider = [[0, 1], [1, 2], [2, 0], [2, 1], [2, 2]];
    const place = (ox, oy) => glider.forEach(([dx, dy]) => {
      const y = (oy + dy) % rows, x = (ox + dx) % cols;
      if (g[y]) g[y][x] = 1;
    });
    place(3, 3);
    place(Math.floor(cols / 2), 2);
    place(cols - 8, Math.floor(rows / 2));
    for (let i = 0; i < Math.floor(cols * rows * 0.1); i++) {
      g[(Math.random() * rows) | 0][(Math.random() * cols) | 0] = 1;
    }
    return g;
  };

  const injectLife = (cols, rows, sparse) => {
    const { grid, age } = ca.current;
    const glider = [[0, 1], [1, 2], [2, 0], [2, 1], [2, 2]];
    const ox = (Math.random() * cols) | 0, oy = (Math.random() * rows) | 0;
    glider.forEach(([dx, dy]) => {
      const y = (oy + dy) % rows, x = (ox + dx) % cols;
      if (grid[y]) { grid[y][x] = 1; age[y][x] = 0; }
    });
    const n = Math.floor(cols * rows * (sparse ? 0.06 : 0.02));
    for (let i = 0; i < n; i++) {
      const x = (Math.random() * cols) | 0, y = (Math.random() * rows) | 0;
      if (grid[y]) { grid[y][x] = 1; age[y][x] = 0; }
    }
  };

  const drawCA = useCallback(() => {
    const state = ca.current; if (!state) return;
    const { ctx, grid, age, cols, rows, cw, ch } = state;
    const W = cols * cw, H = rows * ch;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#FBF7EE"; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(179,172,151,0.16)";
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!grid[y][x]) { ctx.beginPath(); ctx.arc(x * cw + cw / 2, y * ch + ch / 2, 0.9, 0, 6.283); ctx.fill(); }
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!grid[y][x]) continue;
      const a = age[y][x];
      ctx.fillStyle = a === 0 ? "#C85D26" : (a === 1 ? "#D98A5B" : "rgba(33,28,20,0.86)");
      const s = cw * 0.74, r = 2;
      const px = x * cw + (cw - s) / 2, py = y * ch + (ch - s) / 2;
      roundRect(ctx, px, py, s, s, r); ctx.fill();
    }
  }, []);

  const stepCA = useCallback(() => {
    const state = ca.current; if (!state) return;
    const { grid, cols, rows, age } = state;
    const next = [], nage = [];
    let pop = 0, changed = false;
    for (let y = 0; y < rows; y++) {
      const row = [], arow = [];
      for (let x = 0; x < cols; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          n += grid[(y + dy + rows) % rows][(x + dx + cols) % cols];
        }
        const alive = grid[y][x];
        const live = alive ? (n === 2 || n === 3) : (n === 3);
        const lv = live ? 1 : 0;
        if (lv !== alive) changed = true;
        row.push(lv);
        arow.push(live ? (alive ? Math.min(age[y][x] + 1, 9) : 0) : 0);
        if (live) pop++;
      }
      next.push(row); nage.push(arow);
    }
    state.grid = next; state.age = nage;
    stepN.current++;
    stale.current = changed ? 0 : stale.current + 1;
    if (pop < cols * rows * 0.03 || stale.current >= 2 || stepN.current % 14 === 0) {
      injectLife(cols, rows, pop < cols * rows * 0.05);
      stale.current = 0;
    }
    drawCA();
  }, [drawCA]);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const cell = 13;
    const setup = () => {
      const cssW = canvas.clientWidth || 360;
      const cols = Math.max(8, Math.floor(cssW / cell));
      const rows = Math.round(cols * 0.86);
      const cssH = rows * cell;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = cssW * dpr; canvas.height = cssH * dpr;
      canvas.style.height = cssH + "px";
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const grid = seedGrid(cols, rows);
      ca.current = { ctx, cols, rows, cw: cssW / cols, ch: cell, grid, age: grid.map(r => r.map(v => v ? 1 : 0)) };
      drawCA();
    };
    setup();
    const onResize = () => {
      clearInterval(timer.current);
      setup();
      if (!reduce) timer.current = setInterval(stepCA, 620);
    };
    window.addEventListener("resize", onResize);
    if (!reduce) timer.current = setInterval(stepCA, 620);
    return () => {
      clearInterval(timer.current);
      window.removeEventListener("resize", onResize);
    };
  }, [drawCA, stepCA]);

  const paintAt = (e) => {
    if (!ca.current) return;
    const r = canvasRef.current.getBoundingClientRect();
    const cx = Math.floor((e.clientX - r.left) / ca.current.cw);
    const cy = Math.floor((e.clientY - r.top) / ca.current.ch);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = (cy + dy + ca.current.rows) % ca.current.rows;
      const xx = (cx + dx + ca.current.cols) % ca.current.cols;
      if (ca.current.grid[yy]) { ca.current.grid[yy][xx] = 1; ca.current.age[yy][xx] = 0; }
    }
    drawCA();
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={(e) => { painting.current = true; paintAt(e); }}
      onPointerMove={(e) => { if (painting.current) paintAt(e); }}
      onPointerUp={() => { painting.current = false; }}
      onPointerLeave={() => { painting.current = false; }}
      style={{ width: "100%", height: "auto", display: "block", borderRadius: 8, cursor: "crosshair", touchAction: "none" }}
    />
  );
}

function StepFig({ kind }) {
  const P = "#211C14", Faint = "#DED4C1", O = "#C85D26";
  const patterns = {
    one: [[0, 0, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]],
    many: [[0, 1, 0, 1, 0], [1, 1, 0, 1, 1], [0, 1, 1, 1, 0], [1, 0, 1, 0, 1]],
    curated: [[0, 1, 0, 2, 0], [1, 1, 0, 1, 0], [0, 2, 1, 1, 0], [1, 0, 1, 0, 2]],
  };
  const pattern = patterns[kind] || patterns.one;
  const els = [];
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 5; gx++) {
    const v = pattern[gy][gx];
    els.push(<rect key={`${gx}-${gy}`} x={gx * 22} y={gy * 22} width={17} height={17} rx={3.5} fill={v === 2 ? O : (v === 1 ? P : Faint)} />);
  }
  return <svg viewBox="0 0 105 83" style={{ width: 150, height: 119, display: "block", margin: "0 auto" }}>{els}</svg>;
}

const CAST = [
  { role: "Architecture", status: "running", dot: "#7A9B6B", model: "qwen3.7-max", last: "cross-cell sharing · +0.05", contrib: "+0.16" },
  { role: "Features", status: "running", dot: "#7A9B6B", model: "qwen3.7-plus", last: "TF-motif features · +0.04", contrib: "+0.09" },
  { role: "Loss", status: "idle", dot: "#C4BAA6", model: "qwen3.6-flash", last: "ranking loss on top-DE genes · +0.04", contrib: "+0.05" },
  { role: "Optimization", status: "running", dot: "#7A9B6B", model: "qwen3.7-plus", last: "cosine schedule + warmup · +0.04", contrib: "+0.04" },
  { role: "Reviewer", status: "auditing #45", dot: "#C85D26", model: "qwen3.7-max", last: "checking the held-out split for leakage", contrib: "audit", italic: true },
];

const LEDGER = [
  { id: 46, agent: "Arch", hyp: "Deeper residual decoder", d: "+.03", arrow: "▲", color: "#C85D26", hc: "#211C14" },
  { id: 44, agent: "Loss", hyp: "Focal reweighting", d: "-.01", arrow: "▽", color: "#B7AC97", hc: "#8A8071" },
  { id: 41, agent: "Feat", hyp: "TF-motif features", d: "+.04", arrow: "▲", color: "#C85D26", hc: "#211C14" },
  { id: 36, agent: "Opt", hyp: "Cosine + warmup", d: "+.04", arrow: "▲", color: "#C85D26", hc: "#211C14" },
  { id: 29, agent: "Arch", hyp: "Cross-cell sharing", d: "+.05", arrow: "▲", color: "#C85D26", hc: "#211C14" },
  { id: 22, agent: "Loss", hyp: "Ranking loss on top-DE", d: "+.04", arrow: "▲", color: "#C85D26", hc: "#211C14" },
  { id: 15, agent: "Arch", hyp: "FiLM on dosage", d: "+.04", arrow: "▲", color: "#C85D26", hc: "#211C14" },
];

const STEPS = [
  { fig: "FIG.01", kind: "one", title: "Point it at your model", body: "Connect a repo or upload a model with a scoring function. AutoCell reads the objective, the direction, and the baseline to beat." },
  { fig: "FIG.02", kind: "many", title: "A society searches in parallel", body: "Specialist agents for features, architecture, loss, and optimization propose and score changes at once, building on each other's wins." },
  { fig: "FIG.03", kind: "curated", title: "You steer, and decide what's real", body: "Every attempt is a reviewable artifact. Promote it, revert it, or send a too-good result to review. You're the PI." },
];

export default function Landing({ up }) {
  const [openAgents, setOpenAgents] = useState({ Features: true, Loss: true });
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [requested, setRequested] = useState(false);

  const goLive = () => up({ view: "home" });
  const goStudy = () => up({ view: "study", activeId: "vc" });
  const goSetup = () => up({ view: "setup" });
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  const ledgerVisible = ledgerOpen ? LEDGER : LEDGER.slice(0, 3);

  return (
    <div style={{ flex: 1, overflowY: "auto", background: "#F4EFE6", fontFamily: F.sans, color: C.ink, WebkitFontSmoothing: "antialiased" }}>
      <style>{`
        @keyframes acFadeUp{0%{opacity:0;transform:translateY(10px)}100%{opacity:1;transform:translateY(0)}}
        @keyframes acPulse{0%,100%{opacity:1}50%{opacity:.25}}
        .ac-lnk{color:#C85D26;cursor:pointer}
        .ac-lnk:hover{color:#E07C38}
      `}</style>

      {/* nav */}
      <div style={{ position: "sticky", top: 0, zIndex: 20, background: "rgba(244,239,230,0.82)", backdropFilter: "blur(10px)", borderBottom: "1px solid #E7DECB" }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", padding: "15px 32px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer" }} onClick={() => scrollTo("top")}>
            <Logo size={22} />
            <span style={{ font: `500 20px ${F.serif}`, letterSpacing: "-0.01em" }}>AutoCell</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 30, flexWrap: "wrap" }}>
            <span onClick={() => scrollTo("how")} style={{ fontSize: 13.5, color: "#6B6353", cursor: "pointer" }}>How it works</span>
            <span onClick={() => scrollTo("study")} style={{ fontSize: 13.5, color: "#6B6353", cursor: "pointer" }}>The virtual cell</span>
            <span onClick={() => scrollTo("approach")} style={{ fontSize: 13.5, color: "#6B6353", cursor: "pointer" }}>Approach</span>
            <span style={{ width: 1, height: 16, background: "#DED3BF" }} />
            <button onClick={goLive} style={{ font: `600 13px ${F.sans}`, color: "#FDFBF7", background: C.orange, border: "none", borderRadius: 8, padding: "8px 16px", cursor: "pointer" }}>See it live →</button>
          </div>
        </div>
      </div>

      {/* hero */}
      <div id="top" style={{ maxWidth: 1240, margin: "0 auto", padding: "clamp(56px,9vh,110px) 32px clamp(48px,7vh,88px)" }}>
        <div style={{ display: "flex", gap: 56, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 300, animation: "acFadeUp .6s ease both" }}>
            <h1 style={{ font: `500 clamp(40px,5.6vw,80px)/1.02 ${F.serif}`, letterSpacing: "-0.022em", margin: "0 0 26px", maxWidth: "16ch" }}>
              A society of agents, searching for a better <em style={{ fontStyle: "italic", color: C.orange }}>model</em>.
            </h1>
            <p style={{ fontSize: "clamp(16px,1.4vw,19px)", lineHeight: 1.6, color: C.body, margin: "0 0 34px", maxWidth: "52ch" }}>
              Point it at a model and a score. A colony of specialist agents rewrites the code in parallel, keeping only what beats the baseline and flagging what looks too good to be true. You decide what to trust.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <button onClick={goSetup} style={{ font: `600 15px ${F.sans}`, color: "#FDFBF7", background: C.orange, border: "none", borderRadius: 10, padding: "13px 26px", cursor: "pointer", boxShadow: "0 2px 8px rgba(150,75,30,.22)" }}>Start a study</button>
              <button onClick={goLive} style={{ font: `500 15px ${F.sans}`, color: C.ink, border: "1px solid #D6CBB5", background: "#FCFAF4", borderRadius: 10, padding: "13px 24px", cursor: "pointer" }}>See it live →</button>
            </div>
          </div>
          <div style={{ flex: "none", width: "clamp(280px,34vw,392px)", animation: "acFadeUp .8s ease both" }}>
            <div style={{ position: "relative", border: "1px solid #E4DBC9", background: "#FBF7EE", borderRadius: 16, padding: 16, boxShadow: "0 1px 3px rgba(90,70,40,.05)" }}>
              <GameOfLife />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 12 }}>
                <span style={{ font: `400 10px ${F.mono}`, letterSpacing: ".12em", color: C.faint }}>Conway's Game of Life</span>
                <span style={{ font: `400 10px ${F.mono}`, color: C.orange }}>✛ drag to seed cells</span>
              </div>
            </div>
            <p style={{ fontSize: 12.5, lineHeight: 1.65, color: "#6B6353", margin: "14px 4px 0" }}>
              A cellular automaton: many cells, each following one simple local rule, together doing what no cell could alone. In the 1940s von Neumann showed such systems could compute, and even build better versions of themselves. AutoCell runs on the same idea.
            </p>
          </div>
        </div>
      </div>

      {/* study showcase */}
      <div id="study" style={{ maxWidth: 1240, margin: "0 auto", padding: "clamp(40px,6vh,80px) 32px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 16, marginBottom: 26 }}>
          <div>
            <div style={{ font: `400 11px ${F.mono}`, letterSpacing: ".18em", textTransform: "uppercase", color: C.faint, marginBottom: 12 }}>The first study we ran</div>
            <h2 style={{ font: `500 clamp(28px,3.4vw,44px)/1.1 ${F.serif}`, letterSpacing: "-0.015em", margin: "0 0 12px", maxWidth: "20ch" }}>Watching a society improve a virtual cell.</h2>
          </div>
          <span onClick={goStudy} className="ac-lnk" style={{ font: `400 12px ${F.mono}`, whiteSpace: "nowrap" }}>open the live study →</span>
        </div>

        <div style={{ border: "1px solid #E1D8C6", borderRadius: 16, overflow: "hidden", background: "#F1EADD", boxShadow: "0 24px 60px rgba(60,42,20,.10),0 2px 6px rgba(60,42,20,.05)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "11px 16px", borderBottom: "1px solid #E1D8C6", background: "#EFE8DA" }}>
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#D9CDB7" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#D9CDB7" }} />
            <span style={{ width: 11, height: 11, borderRadius: "50%", background: "#D9CDB7" }} />
            <span style={{ font: `400 11px ${F.mono}`, color: C.faint, marginLeft: 12 }}>autocell.run / studies / virtual-cell</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "18px 22px 16px", background: "#F3EBDC", borderBottom: "1px solid #E1D8C6", flexWrap: "wrap", gap: 14 }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 9, font: `400 10.5px ${F.mono}`, color: C.faint, marginBottom: 6 }}>
                <span style={{ border: "1px solid #DED4C1", borderRadius: 5, padding: "1px 7px", color: "#8A8071" }}>MAXIMIZE</span>
                <span>single-cell genomics</span>
              </div>
              <div style={{ font: `500 22px ${F.serif}`, letterSpacing: "-0.01em" }}>Virtual Cell: perturbation response</div>
              <div style={{ font: `400 11px ${F.mono}`, color: "#8A8071", marginTop: 4 }}>held-out Pearson r · expression after genetic perturbation</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ font: `400 10px ${F.mono}`, letterSpacing: ".08em", color: C.faint }}>BEST · r</div>
              <div style={{ font: `500 40px/1.05 ${F.serif}` }}>0.79</div>
              <div style={{ font: `400 11.5px ${F.mono}`, color: C.orange }}>▲ 0.13 over lone agent</div>
            </div>
          </div>
          <div style={{ display: "flex", background: "#FCFAF4", flexWrap: "wrap" }}>
            <div style={{ width: 192, flex: "none", borderRight: "1px solid #EDE6D6", padding: "15px 12px", background: "#F3EBDC" }}>
              <div style={{ font: `400 9px ${F.mono}`, letterSpacing: ".14em", color: "#8A8071", marginBottom: 12 }}>THE SOCIETY</div>
              {CAST.map((a) => {
                const open = !!openAgents[a.role];
                return (
                  <div key={a.role} onClick={() => setOpenAgents((p) => ({ ...p, [a.role]: !p[a.role] }))}
                    style={{ cursor: "pointer", borderLeft: `2px solid ${open ? C.orange : (a.role === "Reviewer" ? "#DAC9A9" : "#E1D8C6")}`, background: open ? "#FBEEE2" : "transparent", borderRadius: "0 7px 7px 0", padding: "6px 8px 7px 9px", marginBottom: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                      <span style={{ font: `${a.italic ? "italic " : ""}500 13.5px ${F.serif}`, color: a.italic ? "#6B6353" : C.ink }}>{a.role}</span>
                      <span style={{ font: `400 9px ${F.mono}`, color: a.contrib === "audit" ? C.faint : C.orange }}>{a.contrib}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 3 }}>
                      <span style={{ width: 4, height: 4, borderRadius: "50%", background: a.dot, display: "inline-block" }} />
                      <span style={{ font: `400 8.5px ${F.mono}`, color: C.faint }}>{a.status}</span>
                    </div>
                    {open && (
                      <div style={{ marginTop: 7, paddingTop: 7, borderTop: "1px solid #E7E0D2", animation: "acFadeUp .2s ease both" }}>
                        <div style={{ font: `400 8.5px ${F.mono}`, color: "#B7AC97", marginBottom: 3 }}>{a.model}</div>
                        <div style={{ fontSize: 10.5, color: C.body, lineHeight: 1.35 }}>{a.last}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div style={{ flex: 1, minWidth: 260, padding: "18px 20px" }}>
              <div style={{ font: `500 15px ${F.serif}`, marginBottom: 3 }}>Optimization history</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "5px 14px", marginBottom: 8 }}>
                <span style={{ font: `400 9px ${F.mono}`, color: C.orange }}>━ best value</span>
                <span style={{ font: `400 9px ${F.mono}`, color: "#97A6B2" }}>• trials</span>
                <span style={{ font: `400 9px ${F.mono}`, color: "#B7AC97" }}>╌ lone agent</span>
              </div>
              <svg viewBox="0 0 620 300" style={{ width: "100%", height: "auto", display: "block" }}>
                <line x1="44" y1="20" x2="44" y2="250" stroke="#DED4C1" />
                <line x1="44" y1="250" x2="602" y2="250" stroke="#DED4C1" />
                <line x1="44" y1="192" x2="602" y2="192" stroke="#EDE6D6" /><line x1="44" y1="134" x2="602" y2="134" stroke="#EDE6D6" /><line x1="44" y1="76" x2="602" y2="76" stroke="#EDE6D6" />
                <text x="38" y="253" textAnchor="end" fontFamily="IBM Plex Mono,monospace" fontSize="9" fill="#B0A691">.5</text>
                <text x="38" y="195" textAnchor="end" fontFamily="IBM Plex Mono,monospace" fontSize="9" fill="#B0A691">.65</text>
                <text x="38" y="137" textAnchor="end" fontFamily="IBM Plex Mono,monospace" fontSize="9" fill="#B0A691">.75</text>
                <text x="38" y="79" textAnchor="end" fontFamily="IBM Plex Mono,monospace" fontSize="9" fill="#B0A691">.85</text>
                <polyline points="44,232 130,232 130,208 250,208 250,150 360,150 360,116 470,116 470,92 560,92 560,74 602,74" fill="none" stroke="#B7AC97" strokeWidth="1.6" strokeDasharray="5 4" opacity="0.55" />
                <polyline points="44,178 90,178 90,150 150,150 150,134 235,134 235,110 300,110 300,96 380,96 380,80 470,80 470,64 560,64 560,52 602,52" fill="none" stroke="#B7AC97" strokeWidth="2" strokeDasharray="5 4" />
                <g fill="#5E7488" opacity="0.72"><circle cx="60" cy="196" r="3" /><circle cx="84" cy="182" r="3" /><circle cx="104" cy="204" r="3" /><circle cx="128" cy="160" r="3" /><circle cx="150" cy="176" r="3" /><circle cx="176" cy="150" r="3" /><circle cx="198" cy="168" r="3" /><circle cx="222" cy="138" r="3" /><circle cx="250" cy="158" r="3" /><circle cx="278" cy="120" r="3" /><circle cx="300" cy="146" r="3" /><circle cx="330" cy="112" r="3" /><circle cx="360" cy="128" r="3" /><circle cx="392" cy="98" r="3" /><circle cx="424" cy="118" r="3" /><circle cx="456" cy="90" r="3" /><circle cx="490" cy="104" r="3" /><circle cx="524" cy="80" r="3" /><circle cx="560" cy="94" r="3" /><circle cx="588" cy="70" r="3" /></g>
                <line x1="278" y1="120" x2="300" y2="44" stroke="#D3C6AE" /><rect x="238" y="30" width="124" height="16" rx="4" fill="#FBF3E7" stroke="#E9D9BE" /><text x="245" y="42" fontFamily="IBM Plex Mono,monospace" fontSize="9" fill="#8A6A3A">pathway embeddings</text>
                <line x1="456" y1="90" x2="486" y2="34" stroke="#D3C6AE" /><rect x="452" y="20" width="120" height="16" rx="4" fill="#FBF3E7" stroke="#E9D9BE" /><text x="459" y="32" fontFamily="IBM Plex Mono,monospace" fontSize="9" fill="#8A6A3A">cross-cell sharing</text>
                <polyline points="44,178 90,178 90,150 150,150 150,134 235,134 235,110 300,110 300,96 380,96 380,80 470,80 470,64 560,64 560,52 602,52" fill="none" stroke="#C85D26" strokeWidth="2.6" strokeLinejoin="round" />
                <circle cx="602" cy="52" r="4.4" fill="#C85D26" /><circle cx="602" cy="52" r="8" fill="none" stroke="#C85D26" strokeWidth="1" opacity="0.35" />
                <text x="56" y="266" fontFamily="IBM Plex Mono,monospace" fontSize="9" letterSpacing=".08em" fill="#B0A691">46 EXPERIMENTS →</text>
              </svg>
            </div>
            <div style={{ width: 192, flex: "none", borderLeft: "1px solid #EDE6D6", padding: "15px 12px", background: "#F3EBDC" }}>
              <div style={{ font: `400 9px ${F.mono}`, letterSpacing: ".14em", color: "#8A8071", marginBottom: 12 }}>TRIAL LEDGER</div>
              {ledgerVisible.map((r) => (
                <div key={r.id} style={{ borderBottom: "1px solid #E7E0D2", padding: "7px 0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ font: `400 8.5px ${F.mono}`, color: C.faint }}>#{r.id} · {r.agent}</span>
                    <span style={{ font: `400 9.5px ${F.mono}`, color: r.color }}>{r.arrow} {r.d}</span>
                  </div>
                  <div style={{ fontSize: 11, color: r.hc, lineHeight: 1.3, marginTop: 2 }}>{r.hyp}</div>
                </div>
              ))}
              <div onClick={() => setLedgerOpen((v) => !v)} style={{ cursor: "pointer", textAlign: "center", font: `400 10px ${F.mono}`, color: C.orange, padding: "10px 0 2px" }}>
                {ledgerOpen ? "↑ see less" : `↓ see ${LEDGER.length - 3} more`}
              </div>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "16px 4px 0", font: `400 11px ${F.mono}`, color: C.faint }}>
          <span style={{ width: 5, height: 5, borderRadius: "50%", background: C.orange, display: "inline-block", animation: "acPulse 1.7s ease-in-out infinite" }} />
          live study · click any agent, or expand the ledger
        </div>
      </div>

      {/* thesis */}
      <div id="approach" style={{ borderTop: "1px solid #E7DECB", borderBottom: "1px solid #E7DECB", background: "#F1EADD" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", padding: "clamp(56px,9vh,104px) 32px" }}>
          <div style={{ font: `400 11px ${F.mono}`, letterSpacing: ".2em", textTransform: "uppercase", color: C.faint, marginBottom: 26 }}>The idea</div>
          <p style={{ font: `400 clamp(24px,3vw,40px)/1.28 ${F.serif}`, letterSpacing: "-0.015em", margin: 0, maxWidth: "26ch" }}>
            <span style={{ color: C.ink }}>A lone agent explores one path.</span>{" "}
            <span style={{ color: C.faint }}>A society explores thousands at once, following simple rules and keeping only what survives, until a better model emerges. It's how a single cell becomes something complex.</span>
          </p>
        </div>
      </div>

      {/* how it works */}
      <div id="how" style={{ maxWidth: 1240, margin: "0 auto", padding: "clamp(56px,9vh,100px) 32px" }}>
        <h2 style={{ font: `500 clamp(28px,3.4vw,44px)/1.1 ${F.serif}`, letterSpacing: "-0.015em", margin: "0 0 8px" }}>How it works</h2>
        <div style={{ marginTop: "clamp(14px,2vh,26px)" }}>
          {STEPS.map((s) => (
            <div key={s.fig} style={{ display: "flex", gap: "clamp(26px,4vw,58px)", alignItems: "center", padding: "clamp(26px,4vh,42px) 0", borderTop: "1px solid #E7DECB", flexWrap: "wrap" }}>
              <div style={{ flex: "none", border: "1px solid #E4DBC9", background: "#FBF7EE", borderRadius: 14, width: "clamp(200px,22vw,264px)", height: 152, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <StepFig kind={s.kind} />
              </div>
              <div style={{ flex: 1, minWidth: 258 }}>
                <div style={{ font: `400 11px ${F.mono}`, letterSpacing: ".14em", color: C.orange, marginBottom: 10 }}>{s.fig}</div>
                <h3 style={{ font: `500 clamp(21px,2.2vw,27px) ${F.serif}`, margin: "0 0 10px", letterSpacing: "-0.01em" }}>{s.title}</h3>
                <p style={{ fontSize: 15, lineHeight: 1.65, color: "#5A5344", margin: 0, maxWidth: "54ch" }}>{s.body}</p>
              </div>
            </div>
          ))}
          <div style={{ borderTop: "1px solid #E7DECB", padding: "clamp(26px,4vh,42px) 0 0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 26, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 16, flexWrap: "wrap", flex: 1, minWidth: 260 }}>
              <span style={{ font: `400 11px ${F.mono}`, letterSpacing: ".16em", color: C.faint, whiteSpace: "nowrap" }}>THE RESULT</span>
              <span style={{ font: `italic 500 clamp(19px,2.2vw,27px)/1.25 ${F.serif}`, color: C.ink, letterSpacing: "-0.01em" }}>a better model, and the exact trail of discoveries that produced it.</span>
            </div>
            <svg viewBox="0 0 156 46" style={{ width: 156, height: 46, flex: "none" }}><polyline points="4,40 30,40 30,31 64,31 64,23 98,23 98,15 130,15 130,8 152,8" fill="none" stroke="#C85D26" strokeWidth="2.4" strokeLinejoin="round" /><circle cx="152" cy="8" r="3.4" fill="#C85D26" /></svg>
          </div>
        </div>
      </div>

      {/* CTA */}
      <div id="access" style={{ maxWidth: 1240, margin: "0 auto", padding: "0 32px clamp(64px,10vh,110px)" }}>
        <div style={{ border: "1px solid #E9CBB0", background: "#FCF1E7", borderRadius: 20, padding: "clamp(40px,6vw,72px)", textAlign: "center", position: "relative", overflow: "hidden" }}>
          <div style={{ font: `400 11px ${F.mono}`, letterSpacing: ".2em", textTransform: "uppercase", color: C.orange, marginBottom: 20 }}>Private beta</div>
          <h2 style={{ font: `500 clamp(30px,4vw,54px)/1.08 ${F.serif}`, letterSpacing: "-0.02em", margin: "0 auto 20px", maxWidth: "18ch" }}>Put a society to work on your model.</h2>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: "#5A5344", margin: "0 auto 32px", maxWidth: "46ch" }}>AutoCell is in private beta with a handful of labs. Tell us what you're trying to improve — or just open the live console.</p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 13, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", background: "#FCFAF4", border: "1px solid #E1C4A9", borderRadius: 11, padding: "5px 5px 5px 16px", gap: 8, maxWidth: "100%" }}>
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@lab.edu" style={{ border: "none", background: "transparent", fontSize: 14.5, color: C.ink, width: 200, outline: "none", fontFamily: F.sans }} />
              <button onClick={() => setRequested(true)} style={{ font: `600 14px ${F.sans}`, color: "#FDFBF7", background: C.orange, border: "none", borderRadius: 8, padding: "10px 20px", cursor: "pointer", whiteSpace: "nowrap" }}>{requested ? "✓ On the list" : "Request access"}</button>
            </div>
            <button onClick={goLive} style={{ font: `500 14.5px ${F.sans}`, color: C.ink, border: "1px solid #D6CBB5", background: "#FCFAF4", borderRadius: 11, padding: "12px 22px", cursor: "pointer" }}>See it live →</button>
          </div>
        </div>
      </div>

      {/* footer */}
      <div style={{ borderTop: "1px solid #E7DECB", background: "#EFE8DA" }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", padding: "44px 32px 40px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 28, marginBottom: 34 }}>
            <div style={{ maxWidth: 360 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                <Logo size={20} />
                <span style={{ font: `500 18px ${F.serif}` }}>AutoCell</span>
              </div>
              <p style={{ font: `400 11px/1.7 ${F.mono}`, color: "#8A8071", margin: 0 }}>Autoresearch for any model you can score. Powered by Qwen Cloud.</p>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16 }}>
                <img src="/assets/samarth.png" alt="Samarth" width={36} height={36} style={{ borderRadius: 36, objectFit: "cover", border: `1px solid ${C.orange}55` }} />
                <div>
                  <div style={{ font: `600 13px ${F.sans}` }}>Samarth</div>
                  <div style={{ font: `400 11px ${F.mono}`, color: C.faint }}>@sxmarthx</div>
                </div>
              </div>
            </div>
            <div style={{ display: "flex", gap: 60, flexWrap: "wrap" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                <span style={{ font: `400 9.5px ${F.mono}`, letterSpacing: ".14em", color: "#B0A691", marginBottom: 2 }}>PRODUCT</span>
                <span onClick={() => scrollTo("how")} style={{ fontSize: 13, color: "#6B6353", cursor: "pointer" }}>How it works</span>
                <span onClick={() => scrollTo("study")} style={{ fontSize: 13, color: "#6B6353", cursor: "pointer" }}>The virtual cell</span>
                <span onClick={goLive} style={{ fontSize: 13, color: "#6B6353", cursor: "pointer" }}>Launch app</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
                <span style={{ font: `400 9.5px ${F.mono}`, letterSpacing: ".14em", color: "#B0A691", marginBottom: 2 }}>LAB</span>
                <span onClick={() => scrollTo("approach")} style={{ fontSize: 13, color: "#6B6353", cursor: "pointer" }}>Approach</span>
                <span onClick={() => scrollTo("access")} style={{ fontSize: 13, color: "#6B6353", cursor: "pointer" }}>Request access</span>
                <span onClick={goSetup} style={{ fontSize: 13, color: "#6B6353", cursor: "pointer" }}>New study</span>
              </div>
            </div>
          </div>
          <div style={{ borderTop: "1px solid #E1D8C6", paddingTop: 20, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <span style={{ font: `400 10.5px ${F.mono}`, color: C.faint }}>© 2026 AutoCell</span>
            <span style={{ font: `400 10.5px ${F.mono}`, color: C.faint }}>Private beta</span>
          </div>
        </div>
      </div>
    </div>
  );
}
