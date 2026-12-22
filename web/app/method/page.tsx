"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { loadIndex } from "@/lib/data";
import type { IndexDoc, PIWinRateSide, ValidationEntry } from "@/lib/types";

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
      <text x="40" y="285" fill="#6d7889" fontSize="12">Floor-placed utility (alarm bot, turret, Shear, trip): ray meets floor at eye height ÷ −aim.z, capped at 8–10 m.</text>
      <text x="40" y="302" fill="#6d7889" fontSize="12">Thrown utility (9 abilities): ridge throw model trained on damage ground truth (5-fold game-grouped CV).</text>
    </svg>
  );
}

function ValidationChart({ rows }: { rows: ValidationEntry[] }) {
  const maxX = Math.max(28, ...rows.map((r) => r.baselineErrM));
  const rowH = 34;
  const left = 132;
  const right = 130;
  const plotW = 760 - left - right;
  const h = 54 + rows.length * rowH;
  const sx = (v: number) => left + (Math.min(v, maxX) / maxX) * plotW;

  return (
    <svg viewBox={`0 0 760 ${h}`} role="img" aria-label="Held-out landing error chart vs caster-position baseline">
      <rect x="0" y="0" width="760" height={h} fill="#0d1117" rx="8" />
      <text x={left} y="22" fill="#e8edf3" fontSize="12.5" fontWeight="600">
        Median 2D Error vs. Caster-Position Baseline (metres, lower is better)
      </text>
      {[0, 5, 10, 15, 20, 25].filter((v) => v <= maxX).map((v) => (
        <g key={v}>
          <line x1={sx(v)} y1={34} x2={sx(v)} y2={h - 14} stroke="#1f2834" strokeWidth="1" />
          <text x={sx(v)} y={h - 3} fill="#6d7889" fontSize="10" textAnchor="middle">{v}m</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const y = 48 + i * rowH;
        const barCol = r.model === "wall_ray_8m" ? "#e76624" : "#338ced";
        return (
          <g key={r.id}>
            <text x={left - 10} y={y + 4} fill="#dce5f0" fontSize="12" textAnchor="end" fontWeight="600">{r.label}</text>
            <text x={left - 10} y={y + 16} fill="#6d7889" fontSize="10" textAnchor="end">n={r.n.toLocaleString()}</text>
            {/* baseline marker */}
            <circle cx={sx(r.baselineErrM)} cy={y + 2} r="4" fill="#4b5563" stroke="#9aa6b6" strokeWidth="1" />
            <line x1={sx(r.medianErrM)} y1={y + 2} x2={sx(r.baselineErrM)} y2={y + 2} stroke="#364152" strokeWidth="1" strokeDasharray="3 3" />
            {/* IQR bar (p25 - p75) */}
            <rect x={sx(r.p25ErrM)} y={y - 5} width={Math.max(2, sx(r.p75ErrM) - sx(r.p25ErrM))} height="14" rx="3" fill={barCol} fillOpacity="0.35" />
            {/* median dot */}
            <circle cx={sx(r.medianErrM)} cy={y + 2} r="5.5" fill={barCol} stroke="#0d1117" strokeWidth="1.5" />
            <text x={760 - right + 10} y={y + 4} fill="#e8edf3" fontSize="11.5" fontWeight="600">
              {r.medianErrM.toFixed(1)}m <tspan fill="#5fd3b8">(-{Math.round(r.reductionPct)}%)</tspan>
            </text>
            <text x={760 - right + 10} y={y + 16} fill="#8b99ab" fontSize="10">
              {Math.round(r.zoneMatchPct)}% zone match
            </text>
          </g>
        );
      })}
      <g transform={`translate(${left}, ${h - 14})`} />
    </svg>
  );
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
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label="Predictability Index quartiles vs round win rate">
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
          {lbl.split("\n")[1] && <tspan x={sx(i)} dy="12" fill="#6d7889" fontSize="9.5">{lbl.split("\n")[1]}</tspan>}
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
      <g transform={`translate(${w - 230}, 16)`}>
        <circle cx="0" cy="0" r="4" fill="#e76624" />
        <text x="8" y="4" fill="#dce5f0" fontSize="11">Attack (r={atk?.r ?? "–"})</text>
        <circle cx="110" cy="0" r="4" fill="#338ced" />
        <text x="118" y="4" fill="#dce5f0" fontSize="11">Defence (r={def?.r ?? "–"})</text>
      </g>
    </svg>
  );
}

export default function Method() {
  const [index, setIndex] = useState<IndexDoc | null>(null);
  useEffect(() => {
    loadIndex().then(setIndex).catch(() => null);
  }, []);
  const valRows = index?.validation ?? [];
  const totalValN = valRows.reduce((s, r) => s + r.n, 0);
  const bt = index?.backtest;

  return (
    <div className="doc">
      <Link href="/">← Back to the scouting view</Link>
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
        every bomb plant on the map, and spawns are where players stand when each round starts. Callout zones are
        generated (18 areas per map) and can be renamed to real VALORANT callouts via the built-in{" "}
        <Link href="/label">Callout Labeller</Link>.
      </p>

      <h2>2 · Estimating where utility lands (8 Sentinel + 7 Thrown)</h2>
      <p>
        The Cloud9 ability supplement gives each cast’s 3D position, unit aim vector, and velocity interpolated from
        5 Hz movement samples. We use the physical model that matches each ability:
      </p>
      <div className="diagram"><RayDiagram /></div>
      <p>
        <b>Wall placeables</b> (Cypher <i>Trapwire</i>, <i>Spycam</i>) march the 2D aim ray to the first wall (tuned to
        an 8 m cap for Trapwire, which cut p75 tail error against damage ground truth from 10.2 m down to 7.0 m).{" "}
        <b>Floor placeables</b> (<i>Alarm bot</i>, <i>Turret</i>, <i>Shear</i>, <i>Trademark</i>) intersect the 3D aim
        ray with the floor. <b>Thrown utility</b> (9 damaging abilities including Sentinel <i>Nanoswarm</i> and{" "}
        <i>Razorvine</i>) uses a standardized ridge regression model on <code>(dz, dz², dz³, v_fwd, vz, dz·v_fwd,
        wall_dist)</code> fitted to damage events and evaluated with <b>5-fold cross-validation grouped by match</b>.
      </p>

      {valRows.length > 0 && (
        <>
          <h3>Ground-truth validation ({totalValN.toLocaleString()} held-out damage events)</h3>
          <div className="diagram"><ValidationChart rows={valRows} /></div>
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
                  <td>{r.model === "wall_ray_8m" ? "wall ray (8m)" : "ridge throw CV"}</td>
                  <td>{r.n.toLocaleString()} <small>({r.games})</small></td>
                  <td><strong>{r.medianErrM.toFixed(2)} m</strong></td>
                  <td>{r.p25ErrM.toFixed(1)}–{r.p75ErrM.toFixed(1)} m</td>
                  <td>{r.baselineErrM.toFixed(1)} m</td>
                  <td style={{ color: "#5fd3b8" }}>−{r.reductionPct.toFixed(1)}%</td>
                  <td><strong>{r.zoneMatchPct.toFixed(1)}%</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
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
                <div className="stat-v">{(bt.placeable.rate * 100).toFixed(1)}%</div>
                <div className="stat-sub">{bt.placeable.k.toLocaleString()} / {bt.placeable.n.toLocaleString()} future rounds · {bt.placeable.cards} patterns</div>
              </div>
            )}
            {bt.tell && (
              <div className="stat-box">
                <div className="stat-k">Attack tells held later</div>
                <div className="stat-v">{(bt.tell.rate * 100).toFixed(1)}%</div>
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
      {index?.predictabilityVsWinRate && (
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
        <li><b>2D round replays:</b> compact event-based playback (−3 s to 65 s) strictly gated behind the judge login; hidden in <code>?demo=1</code> public mode.</li>
      </ul>

      <h2>6 · Data &amp; licence</h2>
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
    </div>
  );
}
