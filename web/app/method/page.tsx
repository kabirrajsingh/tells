"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadIndex } from "@/lib/data";
import type { IndexDoc, PIWinRateSide, ValidationEntry } from "@/lib/types";

function fmtSigned(n: number): string {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}

function fmtErrorCutPct(reductionPct: number): string {
  const rounded = Math.round(reductionPct);
  if (!Number.isFinite(rounded) || rounded === 0) return "0%";
  return rounded > 0 ? `−${rounded}%` : `+${Math.abs(rounded)}%`;
}

function RayDiagram() {
  return (
    <svg viewBox="0 0 760 320" role="img" aria-label="Top-down view: a cast point, its aim ray reaching a wall at the anchor, and the trapwire spanning to the opposite wall">
      <rect x="0" y="0" width="760" height="320" fill="#0d1117" />
      <rect x="40" y="60" width="680" height="170" fill="#1f2834" />
      <rect x="470" y="60" width="120" height="170" fill="#263141" />
      <line x1="40" y1="60" x2="720" y2="60" stroke="#96a4b8" strokeWidth="3" />
      <line x1="40" y1="230" x2="720" y2="230" stroke="#96a4b8" strokeWidth="3" />
      <text x="48" y="50" fill="#9aa6b6" fontSize="12">wall = edge of the cells players have stood in (50 cm grid)</text>
      <circle cx="150" cy="185" r="9" fill="#338ced" stroke="#0d1117" strokeWidth="2" />
      <text x="128" y="215" fill="#cfe3ff" fontSize="13" fontWeight="600">cast point</text>
      <text x="118" y="250" fill="#9aa6b6" fontSize="12">(x, y, z) + aim vector, from the supplement</text>
      <line x1="150" y1="185" x2="540" y2="64" stroke="#338ced" strokeWidth="2" strokeDasharray="6 5" />
      <text x="200" y="158" fill="#8fbaf0" fontSize="12.5">aim ray (10 cm steps, 8 m cap)</text>
      <circle cx="540" cy="64" r="7" fill="#e76624" stroke="#0d1117" strokeWidth="2" />
      <text x="555" y="86" fill="#f0a67e" fontSize="13" fontWeight="600">anchor (first wall hit)</text>
      <line x1="540" y1="64" x2="540" y2="227" stroke="#e76624" strokeWidth="3" />
      <circle cx="540" cy="227" r="5" fill="#e76624" />
      <text x="555" y="165" fill="#f0a67e" fontSize="13">wire follows the wall normal</text>
      <text x="555" y="182" fill="#f0a67e" fontSize="13">to the opposite wall</text>
      <text x="40" y="285" fill="#8794a6" fontSize="11.5">Floor placeables (alarm bot, turret, Shear, trip): floor hit at eye height ÷ −aim.z × horiz, capped at 8–10 m.</text>
      <text x="40" y="302" fill="#8794a6" fontSize="11.5">Thrown utility (9 abilities): ridge throw model trained on damage ground truth (5-fold game-grouped CV).</text>
    </svg>
  );
}

function ValidationChart({ rows }: { rows: ValidationEntry[] }) {
  const maxX = Math.max(28, ...rows.map((r) => r.baselineErrM));
  const rowH = 34;
  const left = 132;
  const right = 130;
  const plotW = 760 - left - right;
  const h = 84 + rows.length * rowH;
  const sx = (v: number) => left + (Math.min(v, maxX) / maxX) * plotW;

  return (
    <svg viewBox={`0 0 760 ${h}`} role="img" aria-label="Held-out landing error chart vs caster-position baseline">
      <rect x="0" y="0" width="760" height={h} fill="#0d1117" rx="8" />
      <text x={left} y="22" fill="#e8edf3" fontSize="12.5" fontWeight="600">
        Median 2D Error vs. Caster-Position Baseline (metres, lower is better)
      </text>
      <g transform={`translate(${left}, 38)`} fontSize="10" fill="#9aa6b6">
        <circle cx="4" cy="0" r="4" fill="#e76624" />
        <text x="12" y="3.5">Wall ray median</text>
        <circle cx="104" cy="0" r="4" fill="#338ced" />
        <text x="112" y="3.5">Ridge throw CV median</text>
        <rect x="236" y="-4" width="18" height="8" rx="2" fill="#338ced" fillOpacity="0.4" />
        <text x="260" y="3.5">IQR (p25–p75)</text>
        <circle cx="348" cy="0" r="3.5" fill="#4b5563" stroke="#9aa6b6" strokeWidth="1" />
        <text x="356" y="3.5">Caster-pos baseline</text>
      </g>
      {Array.from({ length: Math.floor(maxX / 5) + 1 }, (_, i) => i * 5).map((v) => (
        <g key={v}>
          <line x1={sx(v)} y1={52} x2={sx(v)} y2={h - 22} stroke="#1f2834" strokeWidth="1" />
          <text x={sx(v)} y={h - 7} fill="#8794a6" fontSize="10" textAnchor="middle">{v}m</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const y = 66 + i * rowH;
        const barCol = r.model === "wall_ray_8m" ? "#e76624" : "#338ced";
        return (
          <g key={r.id}>
            <text x={left - 10} y={y + 4} fill="#dce5f0" fontSize="12" textAnchor="end" fontWeight="600">{r.label}</text>
            <text x={left - 10} y={y + 16} fill="#8794a6" fontSize="10" textAnchor="end">n={r.n.toLocaleString()}</text>
            {/* baseline marker */}
            <circle cx={sx(r.baselineErrM)} cy={y + 2} r="4" fill="#4b5563" stroke="#9aa6b6" strokeWidth="1" />
            <line x1={sx(r.medianErrM)} y1={y + 2} x2={sx(r.baselineErrM)} y2={y + 2} stroke="#364152" strokeWidth="1" strokeDasharray="3 3" />
            {/* IQR bar (p25 - p75) */}
            <rect x={sx(r.p25ErrM)} y={y - 5} width={Math.max(2, sx(r.p75ErrM) - sx(r.p25ErrM))} height="14" rx="3" fill={barCol} fillOpacity="0.35" />
            {/* median dot */}
            <circle cx={sx(r.medianErrM)} cy={y + 2} r="5.5" fill={barCol} stroke="#0d1117" strokeWidth="1.5" />
            <text x={760 - right + 10} y={y + 4} fill="#e8edf3" fontSize="11.5" fontWeight="600">
              {r.medianErrM.toFixed(1)}m <tspan fill="#5fd3b8">({fmtErrorCutPct(r.reductionPct)})</tspan>
            </text>
            <text x={760 - right + 10} y={y + 16} fill="#8b99ab" fontSize="10">
              {Math.round(r.zoneMatchPct)}% zone match
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const BIN_SERIES = [
  { key: "0-3 m", label: "0–3 m", color: "#5fd3b8", text: "#0b0f14" },
  { key: "3-6 m", label: "3–6 m", color: "#338ced", text: "#ffffff" },
  { key: "6-10 m", label: "6–10 m", color: "#d28e05", text: "#0b0f14" },
  { key: "10 m+", label: "10 m+", color: "#e15b79", text: "#ffffff" },
] as const;

function ErrorBinsChart({ rows }: { rows: ValidationEntry[] }) {
  const rowH = 30;
  const left = 132;
  const right = 92;
  const plotW = 760 - left - right;
  const h = 76 + rows.length * rowH;

  return (
    <svg viewBox={`0 0 760 ${h}`} role="group" aria-label="Stacked horizontal error distribution bins normalized to 100% per ability">
      <rect x="0" y="0" width="760" height={h} fill="#0d1117" rx="8" />
      <text x={left} y="22" fill="#e8edf3" fontSize="12.5" fontWeight="600">
        Error Distribution by Distance Bucket (% of held-out events)
      </text>
      <g transform={`translate(${left}, 38)`} fontSize="10.5" fill="#9aa6b6">
        {BIN_SERIES.map((b, i) => (
          <g key={b.key} transform={`translate(${i * 86}, 0)`}>
            <rect x="0" y="-5" width="12" height="9" rx="2" fill={b.color} />
            <text x="17" y="3">{b.label}</text>
          </g>
        ))}
      </g>
      {rows.map((r, i) => {
        const y = 56 + i * rowH;
        const binMap = new Map(r.bins.map((b) => [b.label, b.count]));
        const total = r.bins.reduce((s, b) => s + b.count, 0) || r.n || 1;
        const within6 = ((binMap.get("0-3 m") ?? 0) + (binMap.get("3-6 m") ?? 0)) / total * 100;
        let x = left;
        return (
          <g key={r.id}>
            <text x={left - 10} y={y + 10} fill="#dce5f0" fontSize="11.5" textAnchor="end" fontWeight="600">{r.label}</text>
            <text x={left - 10} y={y + 21} fill="#8794a6" fontSize="9.5" textAnchor="end">n={r.n.toLocaleString()}</text>
            <rect x={left} y={y + 2} width={plotW} height="18" rx="3" fill="#18202b" />
            {BIN_SERIES.map((b) => {
              const count = binMap.get(b.key) ?? 0;
              const pct = (count / total) * 100;
              const segW = (count / total) * plotW;
              const segX = x;
              x += segW;
              if (segW <= 0) return null;
              return (
                <g key={b.key}>
                  <rect x={segX} y={y + 2} width={segW} height="18" fill={b.color}>
                    <title>{`${r.label} · ${b.label}: ${count.toLocaleString()} (${pct.toFixed(1)}%)`}</title>
                  </rect>
                  {pct >= 10 && (
                    <text
                      x={segX + segW / 2}
                      y={y + 14.5}
                      fill={b.text}
                      fontSize="10"
                      fontWeight="700"
                      textAnchor="middle"
                    >
                      {Math.round(pct)}%
                    </text>
                  )}
                </g>
              );
            })}
            <text x={left + plotW + 10} y={y + 14.5} fill="#c9d2dd" fontSize="10.5" fontWeight="600">
              {Math.round(within6)}% ≤6 m
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function modelLabel(kind: "wall" | "floor" | "thrown", maxRangeCm: number): string {
  const m = Math.round(maxRangeCm / 100);
  if (kind === "wall") return `wall ray (${m} m)`;
  if (kind === "floor") return `floor ray (${m} m)`;
  return "ridge throw";
}

function eventBucket(name: string): "vct" | "gc25" | "gc26" | "other" {
  if (/VCT|Masters/i.test(name)) return "vct";
  if (/Game Changers/i.test(name) && name.includes("2025")) return "gc25";
  if (/Game Changers/i.test(name) && name.includes("2026")) return "gc26";
  return "other";
}

function PIWinRateChart({ data }: { data: Partial<Record<"attacker" | "defender", PIWinRateSide>> }) {
  const atk = data.attacker;
  const def = data.defender;
  const sides = ([["Attack", atk, "#e76624"], ["Defence", def, "#338ced"]] as const).filter((s) => s[1]);
  const w = 760;
  const h = 230;
  const padL = 54;
  const padR = 30;
  const padT = 46;
  const padB = 42;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minY = 0.42;
  const maxY = 0.58;
  const sy = (wr: number) => padT + (1 - (Math.max(minY, Math.min(maxY, wr)) - minY) / (maxY - minY)) * plotH;
  const sx = (qi: number) => padL + (qi + 0.5) * (plotW / 4);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="group" aria-label="Predictability Index quartiles vs round win rate">
      <rect x="0" y="0" width={w} height={h} fill="#0d1117" rx="8" />
      <text x={padL} y="22" fill="#e8edf3" fontSize="12.5" fontWeight="600">
        Round Win Rate by Predictability Quartile (≥20 rounds)
      </text>
      {[0.45, 0.50, 0.55].map((wr) => (
        <g key={wr}>
          <line x1={padL} y1={sy(wr)} x2={w - padR} y2={sy(wr)} stroke={wr === 0.5 ? "#3b4758" : "#1c2430"} strokeDasharray={wr === 0.5 ? "4 4" : undefined} />
          <text x={padL - 8} y={sy(wr) + 4} fill="#8b99ab" fontSize="10.5" textAnchor="end">{Math.round(wr * 100)}%</text>
        </g>
      ))}
      {["Q1\n(unpredictable)", "Q2", "Q3", "Q4\n(most predictable)"].map((lbl, i) => (
        <text key={lbl} x={sx(i)} y={h - 20} fill="#9aa6b6" fontSize="10.5" textAnchor="middle">
          {lbl.split("\n")[0]}
          {lbl.split("\n")[1] && <tspan x={sx(i)} dy="12" fill="#8794a6" fontSize="9.5">{lbl.split("\n")[1]}</tspan>}
        </text>
      ))}
      {sides.map(([name, sData, col]) => {
        if (!sData) return null;
        const pts = sData.quartiles.map((q, i) => `${sx(i)},${sy(q.winRate)}`).join(" ");
        return (
          <g key={name}>
            <polyline fill="none" stroke={col} strokeWidth="2.5" points={pts} />
            {sData.quartiles.map((q, i) => (
              <g key={q.label}>
                <circle cx={sx(i)} cy={sy(q.winRate)} r="5" fill={col} stroke="#0d1117" strokeWidth="1.5" />
                <text x={sx(i)} y={sy(q.winRate) + (name === "Attack" ? -10 : 17)} fill={col} fontSize="10.5" fontWeight="600" textAnchor="middle">
                  {(q.winRate * 100).toFixed(1)}%
                </text>
              </g>
            ))}
          </g>
        );
      })}
      <g transform={`translate(${w - 262}, 16)`}>
        <circle cx="0" cy="0" r="4" fill="#e76624" />
        <text x="8" y="4" fill="#dce5f0" fontSize="11">Attack (r={atk ? fmtSigned(atk.r) : "–"})</text>
        <circle cx="132" cy="0" r="4" fill="#338ced" />
        <text x="140" y="4" fill="#dce5f0" fontSize="11">Defence (r={def ? fmtSigned(def.r) : "–"})</text>
      </g>
    </svg>
  );
}

export default function Method() {
  const [index, setIndex] = useState<IndexDoc | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    document.title = "How TELLS works · TELLS";
    setDemo(new URLSearchParams(window.location.search).get("demo") === "1");
    loadIndex().then(setIndex).catch(() => setLoadFailed(true));
  }, []);
  const valRows = index?.validation ?? [];
  const totalValN = valRows.reduce((s, r) => s + r.n, 0);
  const plausRows = (index?.placeables ?? []).filter((p) => p.plausibility);
  const totalPlausN = plausRows.reduce((s, p) => s + (p.plausibility?.n ?? 0), 0);
  const bt = index?.backtest;
  const events = index?.dataset.events ?? [];
  const totalEventMatches = events.reduce((s, [, n]) => s + n, 0);
  const vctStats = events.filter(([name]) => eventBucket(name) === "vct");
  const gc25Stats = events.filter(([name]) => eventBucket(name) === "gc25");
  const gc26Stats = events.filter(([name]) => eventBucket(name) === "gc26");
  const sumMatches = (list: [string, number][]) => list.reduce((s, [, n]) => s + n, 0);

  return (
    <main className="doc">
      <Link href={demo ? "/?demo=1" : "/"}>← Back to the scouting view</Link>
      <h1>How TELLS works</h1>
      <p className="lede">
        GRID tells us <em>that</em> an ability was cast. It doesn’t tell us <em>where it landed</em>. TELLS estimates
        landings for 8 Sentinel placeables and 7 thrown utilities, validates 10 abilities against ground-truth damage
        events, backtests every habit on future matches, and never shows a stat without its sample size.
      </p>

      <h2>1 · Maps drawn from footsteps</h2>
      <p>
        There’s no Riot map art anywhere in TELLS. For each map we drop every recorded player position (about 4
        million samples from ability casts, damage and kill events, and freeze-end snapshots) onto a 50 cm grid. The
        cells people have stood in are the floor, and the edge of that area is the wall. Sites are the centres of
        every bomb plant on the map, and spawns are where players stand when each round starts. All 12 maps already ship
        with official descriptive callouts (<code>pipeline/tells/callouts/*.json</code>, 18 zones per map), which you
        can customize in the built-in{" "}
        <Link href={demo ? "/label?demo=1" : "/label"}>Callout Labeller</Link>.
      </p>

      <h2>2 · Estimating where utility lands (8 Sentinel + 7 Thrown)</h2>
      <p>
        The Cloud9 ability supplement gives each cast’s 3D position, unit aim vector, and velocity interpolated from
        5 Hz movement samples (1 Hz for VCT Americas 2025). We use the physical model that matches each ability:
      </p>
      <div className="diagram"><RayDiagram /></div>
      <p>
        <b>Wall placeables</b> (Cypher <i>Trapwire</i>, <i>Spycam</i>) march the 2D aim ray to the first wall (tuned to
        an 8 m cap for Trapwire, which cut p75 tail error against damage ground truth from 10.2 m down to 7.0 m).{" "}
        <b>Floor placeables</b> (<i>Alarm bot</i>, <i>Turret</i>, <i>Shear</i>, <i>Trademark</i>) intersect the 3D aim
        ray with the floor. <b>Thrown utility</b> (9 damaging abilities including Sentinel <i>Nanoswarm</i> and{" "}
        <i>Razorvine</i>) uses a standardized ridge regression model on <code>(dz, dz², dz³, v_fwd, vz, dz·v_fwd,
        min(wall_dist, 25))</code> fitted to damage events and evaluated with <b>5-fold cross-validation grouped by match</b>.
      </p>

      {loadFailed && (
        <div className="error-banner" role="alert">
          Aggregate metrics JSON is not loaded yet (run the pipeline or view behind the judge login to display live validation charts).
        </div>
      )}

      {valRows.length > 0 && (
        <>
          <h3>Ground-truth validation ({totalValN.toLocaleString()} held-out damage events)</h3>
          <div className="diagram"><ValidationChart rows={valRows} /></div>
          <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Ability</th><th>Model</th><th>n (games)</th><th>Median error</th>
                <th>IQR (p25–p75)</th><th>Baseline</th><th>Error cut</th><th>Exact zone match</th>
              </tr>
            </thead>
            <tbody>
              {valRows.map((r) => (
                <tr key={r.id}>
                  <td>{r.label} <small>({r.agent})</small></td>
                  <td>{r.model === "wall_ray_8m" ? "wall ray (8 m)" : "ridge throw CV"}</td>
                  <td>{r.n.toLocaleString()} <small>({r.games})</small></td>
                  <td><strong>{r.medianErrM.toFixed(2)} m</strong></td>
                  <td>{r.p25ErrM.toFixed(1)}–{r.p75ErrM.toFixed(1)} m</td>
                  <td>{r.baselineErrM.toFixed(1)} m</td>
                  <td className="err-cut">
                    {(() => {
                      const red = Math.round(r.reductionPct * 10) / 10;
                      return red > 0
                        ? `−${red.toFixed(1)}%`
                        : red < 0
                          ? `+${Math.abs(red).toFixed(1)}%`
                          : "0.0%";
                    })()}
                  </td>
                  <td><strong>{r.zoneMatchPct.toFixed(1)}%</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <div className="diagram"><ErrorBinsChart rows={valRows} /></div>
        </>
      )}

      {plausRows.length > 0 && (
        <>
          <h3>Geometric Plausibility Summary (All {plausRows.length} Abilities · {totalPlausN.toLocaleString()} casts)</h3>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Ability</th><th>Model</th><th>n</th><th>Valid ray / throw</th>
                  <th>Near wall (≤1.5 m)</th><th>Walkable</th><th>Median range</th>
                </tr>
              </thead>
              <tbody>
                {plausRows.map((p) => {
                  const pl = p.plausibility!;
                  return (
                    <tr key={p.id}>
                      <td>
                        {p.label} <small>({p.agent})</small>
                        {p.category === "placeable" && <span className="pill" style={{ marginLeft: 6, fontSize: 10, fontWeight: 500 }}>Sentinel</span>}
                      </td>
                      <td>{modelLabel(p.kind, p.max_range)}</td>
                      <td>{pl.n.toLocaleString()}</td>
                      <td>{(pl.hitWall * 100).toFixed(1)}%</td>
                      <td>{(pl.nearWall * 100).toFixed(1)}%</td>
                      <td>{(pl.walkable * 100).toFixed(1)}%</td>
                      <td>{pl.medianRangeM.toFixed(1)} m</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="fine">
            <strong>Valid ray / throw</strong> reports the model&apos;s geometry flag per cast: for <em>wall rays</em>,
            the share reaching a wall before the 8 m / 15 m cap (remaining rays stop at the cap); for <em>floor rays</em>,
            eye-height floor intersection (clipped at walls if reached first); for <em>ridge throws</em>, casts with a
            non-degenerate horizontal aim vector clamped to map bounds (accuracy for the 9 throw-modelled abilities (7 thrown/stall + Nanoswarm &amp; Razorvine) is evaluated
            by 5-fold game-grouped CV above). Thrown utilities land on boxes, ledges, or mask edges more often than
            placed gear, explaining their 69%–87% walkable share vs. 99.8%–100.0% for wall/floor placements.
          </p>
        </>
      )}

      {bt && (bt.placeable || bt.tell) && (
        <>
          <h2>3 · Chronological backtest (do habits hold in future matches?)</h2>
          <p>
            For every team-map with at least 4 games ordered by match timestamp, we discover top placeable hotspots and
            attack tells using only the <b>early half</b> of matches, then measure how often they actually hold in the{" "}
            <b>late half</b> (never seen during discovery).
          </p>
          <div className="stat-grid">
            {bt.placeable && (
              <div className="stat-box">
                <div className="stat-k">Placeable hotspots held later</div>
                <div className="stat-v doc-stat-val">{(bt.placeable.rate * 100).toFixed(1)}%</div>
                <div className="stat-sub">{bt.placeable.k.toLocaleString()} / {bt.placeable.n.toLocaleString()} future rounds · {bt.placeable.cards} patterns</div>
              </div>
            )}
            {bt.tell && (
              <div className="stat-box">
                <div className="stat-k">Attack tells held later</div>
                <div className="stat-v doc-stat-val">{(bt.tell.rate * 100).toFixed(1)}%</div>
                <div className="stat-sub">{bt.tell.k.toLocaleString()} / {bt.tell.n.toLocaleString()} future rounds · {bt.tell.cards} patterns</div>
              </div>
            )}
          </div>
        </>
      )}

      <h2>4 · Predictability Index vs. round win rate</h2>
      <p>
        For each team, map and side we measure Predictability = 1 − sample-weighted normalised entropy (Miller–Madow
        corrected) across player early set-ups, Sentinel placeable zones, and plant sites. Checking whether
        predictability hurts real match outcomes across all profiles with ≥20 rounds:
      </p>
      {index?.predictabilityVsWinRate && Boolean(index.predictabilityVsWinRate.attacker || index.predictabilityVsWinRate.defender) && (
        <div className="diagram"><PIWinRateChart data={index.predictabilityVsWinRate} /></div>
      )}
      <p>
        On <b>attack</b>, predictable teams measurably lose more rounds (Q1 least predictable vs. Q4 most predictable).
        On <b>defence</b>, structure alone shows a weaker raw correlation — defensive setups stay strong <i>until</i>{" "}
        an opponent scouts the anchor pattern and builds an anti-strat around it.
      </p>

      <h2>5 · Operator profile, Tells &amp; Anti-strats</h2>
      <ul>
        <li><b>Operator profile:</b> holder carries an Operator at barrier drop; first sighting in 0–20 s vs 20–40 s; aggressive = forwardness &gt; 75th percentile for that map/side/window.</li>
        <li><b>Tells:</b> early cast cue (−3 s to 15 s) predicting plant site (n ≥ 6, ≥ 60%, ≥ 1.25× base rate), ranked by 90% Wilson lower bound.</li>
        <li><b>Anti-strat cards:</b> for heavily trapped defence zones (≥ 35%, n ≥ 8), compares attacker win rate hitting the nearest site vs. avoiding it, and surfaces the top clearing/info utility used in won rounds.</li>
        <li><b>2D round replays:</b> compact event-based playback (−3 s to 65 s) strictly gated behind the judge login; <code>?demo=1</code> plays a 100%-synthetic demo preview interpolated from public aggregate map coordinates (zero raw GRID data).</li>
      </ul>

      {events.length > 0 && (
        <>
          <h2>6 · Dataset &amp; Tournament Coverage</h2>
          <div className="stat-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
            <div className="stat-box">
              <div className="stat-k">VCT Americas / Masters</div>
              <div className="stat-v doc-stat-val">{sumMatches(vctStats).toLocaleString()}</div>
              <div className="stat-sub">{vctStats.length} events · main team (1 Hz)</div>
            </div>
            <div className="stat-box">
              <div className="stat-k">Game Changers 2025</div>
              <div className="stat-v doc-stat-val">{sumMatches(gc25Stats).toLocaleString()}</div>
              <div className="stat-sub">{gc25Stats.length} events · 5 Hz positional feed</div>
            </div>
            <div className="stat-box">
              <div className="stat-k">Game Changers 2026</div>
              <div className="stat-v doc-stat-val">{sumMatches(gc26Stats).toLocaleString()}</div>
              <div className="stat-sub">{gc26Stats.length} events · 5 Hz positional feed</div>
            </div>
          </div>
          <details style={{ marginTop: 10 }}>
            <summary className="accent-blue" style={{ cursor: "pointer", fontSize: 13.5 }}>
              View all {events.length} tournaments ({totalEventMatches.toLocaleString()} series entries)
            </summary>
            <div className="table-scroll" style={{ marginTop: 8 }}>
              <table>
                <thead>
                  <tr>
                    <th>Tournament</th><th>Circuit</th><th>Matches</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map(([name, count]) => {
                    const bucket = eventBucket(name);
                    const tag = bucket === "vct" ? "VCT / Masters" : bucket === "gc25" ? "GC 2025" : bucket === "gc26" ? "GC 2026" : "Other";
                    return (
                      <tr key={name}>
                        <td>{name}</td>
                        <td><span className="pill" style={{ fontSize: 10.5, fontWeight: 500 }}>{tag}</span></td>
                        <td>{count.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {index && totalEventMatches !== index.dataset.matches && (
              <p className="fine">
                Lists {totalEventMatches.toLocaleString()} series records across {events.length} events;{" "}
                {index.dataset.matches.toLocaleString()} matches contain played map data in the scouting index.
              </p>
            )}
          </details>
        </>
      )}

      <h2>7 · Data &amp; licence</h2>
      <p>
        Match data © GRID eSports GmbH and Riot Games; ability supplement © Cloud9 Esports. Read from a local clone at
        build time, never committed, and deployed behind HTTP Basic Auth (Cloudflare Pages Function reading{" "}
        <code>JUDGE_USER</code> / <code>JUDGE_PASS</code> env vars). VALORANT is a trademark of Riot Games, Inc. TELLS
        isn’t endorsed by Riot Games.
      </p>
      {index && (
        <p className="fine">
          Dataset: {index.dataset.matches} matches, {index.dataset.maps.toLocaleString()} maps,{" "}
          {index.dataset.rounds.toLocaleString()} rounds, {index.dataset.casts.toLocaleString()} ability casts,{" "}
          {index.dataset.placements.toLocaleString()} modeled landings. Generated {index.generated}.
        </p>
      )}
    </main>
  );
}
