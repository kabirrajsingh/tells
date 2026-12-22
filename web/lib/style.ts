// Validated dark palette slots paired with shapes so identity never rests on colour alone.
const PALETTE = ["#338ced", "#e76624", "#00a888", "#d28e05", "#9887ef", "#e15b79", "#4bb8e8", "#a8c63f"];
const SHAPES = ["dot", "ring", "diamond", "dot", "diamond", "ring", "dot", "diamond"] as const;

export const ABILITY_COLOURS = Array.from({ length: 20 }, (_, i) => PALETTE[i % PALETTE.length]);
export const ABILITY_SHAPES = Array.from({ length: 20 }, (_, i) => SHAPES[i % SHAPES.length]);
export const WINDOW_COLOURS = ["#338ced", "#e76624"]; // Operator 0–20 s, 20–40 s
export const KILL_COLOUR = "#00a888";
export const HEAT_RGB: [number, number, number] = [152, 135, 239]; // single-hue sequential (violet)
