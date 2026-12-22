// Shapes of the JSON aggregates written by pipeline/tells/analyze.py.

export type Side = "attacker" | "defender";

export interface Evidence {
  rounds: number;
  wins?: number;
  games: number;
  matches: number;
}

export interface Plausibility {
  label: string;
  agent: string;
  kind: "wall" | "floor" | "thrown";
  category?: "placeable" | "thrown";
  n: number;
  hitWall: number;
  nearWall: number;
  walkable: number;
  wired: number;
  medianRangeM: number;
}

export interface Placeable {
  id: string;
  label: string;
  agent: string;
  kind: "wall" | "floor" | "thrown";
  category: "placeable" | "thrown";
  max_range: number;
  plausibility?: Plausibility;
}

export interface ValidationEntry {
  id: string;
  label: string;
  agent: string;
  category: "placeable" | "thrown";
  model: string;
  n: number;
  games: number;
  medianErrM: number;
  p25ErrM: number;
  p75ErrM: number;
  baselineErrM: number;
  reductionPct: number;
  zoneMatchPct: number;
  bins: { label: string; count: number }[];
}

export interface BacktestStat {
  cards: number;
  k: number;
  n: number;
  rate: number;
}

export interface PIQuartile {
  label: string;
  piMin: number;
  piMax: number;
  profiles: number;
  rounds: number;
  winRate: number;
}

export interface PIWinRateSide {
  profiles: number;
  r: number;
  quartiles: PIQuartile[];
}

export interface TeamRef {
  id: string;
  name: string;
  isC9: boolean;
  gc: boolean;
  lowRateShare: number;
  maps: Record<string, number>;
  c9gcOpponent: boolean;
}

export interface IndexDoc {
  generated: string;
  dataset: {
    matches: number;
    maps: number;
    rounds: number;
    casts: number;
    placements: number;
    events: [string, number][];
  };
  maps: { name: string; games: number; sites: string[] }[];
  placeables: Placeable[];
  validation?: ValidationEntry[];
  backtest?: { placeable?: BacktestStat; tell?: BacktestStat };
  predictabilityVsWinRate?: Partial<Record<Side, PIWinRateSide>>;
  teams: TeamRef[];
  c9gcOpponents: string[];
}

export interface MapDoc {
  map: string;
  games: number;
  cell: number;
  x0: number;
  y0: number;
  w: number;
  h: number;
  density: string;
  mask: string;
  zoneGrid: string;
  zones: { id: number; name: string; x: number; y: number }[];
  sites: { name: string; x: number; y: number }[];
  spawns: { attacker: [number, number]; defender: [number, number] };
}

export interface DecodedMap extends MapDoc {
  densityArr: Uint8Array;
  maskArr: Uint8Array;
  zoneArr: Int16Array;
}

// [ability, side(0 atk / 1 def), t, player, lx, ly, x2, y2, zone, px, py, roundKey, won, patchIdx?, compIdx?]
export type PlacementRow = [
  number, number, number, number, number, number, number | null, number | null, number, number, number, number, number, number?, number?,
];

export interface OpWindow {
  window: string;
  rounds: number;
  aggressive: number;
  zones: { zone: number; k: number }[];
  points: [number, number, number][];
}

export interface OpSide {
  byBuy: Record<string, { rounds: number; op: number }>;
  opRounds: number;
  holders: { player: number; rounds: number }[];
  windows: OpWindow[];
  firstDuels: { n: number; won: number };
  kills: [number, number, number][];
}

export interface ReplayEvent {
  t: number;
  side: 0 | 1;
  agent: string;
  x: number;
  y: number;
  kind: "pos" | "cast" | "cue" | "plant" | "kill";
  label: string;
}

export interface ReplayClip {
  round: string;
  won: boolean;
  events: ReplayEvent[];
}

export interface Tell {
  agent: string;
  ability: string;
  zone: number;
  site: number;
  k: number;
  n: number;
  base: number;
  strength: number;
  text: string;
  replayId?: string;
}

export interface Habit {
  kind: "setup" | "placeable" | "plant";
  player: number;
  agent: string | null;
  ability: string | null;
  top: number;
  k: number;
  n: number;
  hNorm: number;
}

export interface PI {
  value: number;
  channels: Habit[];
  rounds: number;
  percentile?: number;
  of?: number;
}

export interface Card {
  type: "placeable" | "antistrat" | "op_setup" | "op_ownership" | "op_duel" | "tell" | "predictability" | "self_scout";
  side: Side;
  text: string;
  k: number;
  n: number;
  strength: number;
  zone?: number | null;
  site?: number;
  ability?: string;
  point?: [number, number];
  pi?: number;
  percentile?: number;
  games?: number;
  backtest?: { k: number; n: number; rate: number };
  replayId?: string;
}

export interface TeamMap {
  evidence: { all: Evidence; attacker: Evidence; defender: Evidence };
  agents: [string, number][];
  patches?: string[];
  comps?: string[];
  placements: PlacementRow[];
  op: { sides: Partial<Record<Side, OpSide>> };
  tells: { tells?: Tell[]; plants?: Record<string, number>; rounds?: number; replays?: Record<string, ReplayClip[]> };
  habits: Partial<Record<Side, Habit[]>>;
  pi: Partial<Record<Side, PI>>;
  cards: Card[];
}

export interface TeamDoc {
  id: string;
  name: string;
  isC9: boolean;
  gc: boolean;
  lowRateShare: number;
  players: { name: string; rounds: number; agents: string[] }[];
  maps: Record<string, TeamMap>;
}
