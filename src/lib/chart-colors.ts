/** Colors a chart needs beyond the ones set in its config. */
export interface ChartColors {
  dark: boolean;
  /** One hue per series or category, in a fixed order that stays distinct for color-blind readers. */
  series: string[];
  /** One hue from "near zero" to "most", for heatmaps. */
  ramp: string[];
  good: string;
  warning: string;
  critical: string;
  /** Panel background; separates touching marks. */
  surface: string;
  /** Reference lines. */
  muted: string;
}

const STATUS = { good: "#0aac23", warning: "#fbb315", critical: "#dc3c3d" };

export const LIGHT_COLORS: ChartColors = {
  dark: false,
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  ramp: ["#cce3fd", "#6aabf1", "#2370cd", "#0e3d7e"],
  ...STATUS,
  surface: "#ffffff",
  muted: "#6b7280",
};

/** The same hues, stepped for a dark background. */
export const DARK_COLORS: ChartColors = {
  dark: true,
  series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
  ramp: ["#0e3d7e", "#2370cd", "#6aabf1", "#cce3fd"],
  ...STATUS,
  surface: "#212123",
  muted: "#9c9c9c",
};

/**
 * Palettes for `config.palette`. Each is an order of the same eight hues, checked
 * so that neighbors stay distinct for color-blind readers in both themes.
 */
const ORDERS: Record<string, number[]> = {
  blue: [0, 1, 2, 3, 4, 5, 6, 7],
  orange: [1, 0, 2, 3, 4, 5, 6, 7],
  teal: [2, 1, 0, 3, 4, 5, 6, 7],
  violet: [6, 1, 0, 5, 4, 3, 2, 7],
  green: [5, 0, 1, 2, 3, 4, 6, 7],
  pink: [4, 3, 0, 1, 2, 7, 6, 5],
  red: [7, 0, 1, 2, 3, 4, 5, 6],
};
/** The colors used before 0.20.67; not checked for color-blind readers. */
const CLASSIC = ["#5470c6", "#91cc75", "#fac858", "#ee6666", "#73c0de", "#3ba272", "#fc8452", "#9a60b4"];

export const PALETTES = [
  { id: "blue", label: "Blue" }, { id: "orange", label: "Orange" }, { id: "teal", label: "Teal" },
  { id: "violet", label: "Violet" }, { id: "green", label: "Green" }, { id: "pink", label: "Pink" },
  { id: "red", label: "Red" }, { id: "classic", label: "Classic" },
];
export const DEFAULT_PALETTE = "blue";

/** Mixes a hex color with white (255) or black (0). */
function mix(hex: string, target: number, amount: number): string {
  const channel = (index: number) => {
    const value = parseInt(hex.slice(index, index + 2), 16);
    return Math.round(value + (target - value) * amount).toString(16).padStart(2, "0");
  };
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** The theme's colors in the chosen palette; an unknown palette gives the default. */
export function paletteColors(base: ChartColors, id = DEFAULT_PALETTE): ChartColors {
  if (id === DEFAULT_PALETTE || (id !== "classic" && !ORDERS[id])) return base;
  const series = id === "classic" ? CLASSIC : ORDERS[id].map((slot) => base.series[slot]);
  const ramp = [mix(series[0], 255, 0.75), mix(series[0], 255, 0.4), series[0], mix(series[0], 0, 0.5)];
  return { ...base, series, ramp: base.dark ? ramp.reverse() : ramp };
}
