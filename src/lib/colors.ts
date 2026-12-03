export type PaletteKey =
  | "pearl"
  | "oat"
  | "sky"
  | "sage"
  | "amber"
  | "rose"
  | "violet"
  | "teal"
  | "coral"
  | "stone";

export interface BlockPalette {
  key: PaletteKey;
  label: string;
  accent: string;
  swatchBgLight: string;
  accentSoftLight: string;
  accentSoftDark: string;
  cardBgLight: string;
  cardBgDark: string;
  borderLight: string;
  borderDark: string;
  headerInkLight: string;
  headerInkDark: string;
}

/**
 * Curated low-saturation Morandi / stationery pastel palettes.
 * Tuned to sit like tactile index cards on warm ivory paper (light)
 * and deep obsidian surfaces (dark) with crisp contrast.
 */
export const BLOCK_PALETTES: BlockPalette[] = [
  {
    key: "pearl",
    label: "素白",
    accent: "#918B83",
    swatchBgLight: "#F5F3EE",
    accentSoftLight: "rgba(120, 113, 108, 0.10)",
    accentSoftDark: "rgba(214, 211, 209, 0.12)",
    cardBgLight: "#FDFCFA",
    cardBgDark: "#1B1B1F",
    borderLight: "rgba(26, 24, 21, 0.095)",
    borderDark: "rgba(255, 255, 255, 0.095)",
    headerInkLight: "#3B3733",
    headerInkDark: "#E6E4DE",
  },
  {
    key: "oat",
    label: "燕麦浅",
    accent: "#AF9878",
    swatchBgLight: "#F2EBDD",
    accentSoftLight: "rgba(175, 152, 120, 0.15)",
    accentSoftDark: "rgba(206, 189, 162, 0.14)",
    cardBgLight: "#FAF6EE",
    cardBgDark: "#1F1D19",
    borderLight: "rgba(166, 142, 108, 0.21)",
    borderDark: "rgba(206, 189, 162, 0.16)",
    headerInkLight: "#594C3A",
    headerInkDark: "#DACBB4",
  },
  {
    key: "sky",
    label: "晴雾蓝",
    accent: "#6489B5",
    swatchBgLight: "#E5EEF8",
    accentSoftLight: "rgba(100, 137, 181, 0.13)",
    accentSoftDark: "rgba(147, 178, 214, 0.15)",
    cardBgLight: "#F4F7FB",
    cardBgDark: "#171C24",
    borderLight: "rgba(100, 137, 181, 0.21)",
    borderDark: "rgba(147, 178, 214, 0.17)",
    headerInkLight: "#344E6E",
    headerInkDark: "#BDD1EB",
  },
  {
    key: "sage",
    label: "青瓷绿",
    accent: "#60997E",
    swatchBgLight: "#E3F0E9",
    accentSoftLight: "rgba(96, 153, 126, 0.13)",
    accentSoftDark: "rgba(138, 191, 165, 0.15)",
    cardBgLight: "#F3F8F5",
    cardBgDark: "#161F1B",
    borderLight: "rgba(96, 153, 126, 0.21)",
    borderDark: "rgba(138, 191, 165, 0.17)",
    headerInkLight: "#2F5644",
    headerInkDark: "#B2D8C5",
  },
  {
    key: "amber",
    label: "浅杏奶",
    accent: "#C2924E",
    swatchBgLight: "#F7EBD6",
    accentSoftLight: "rgba(194, 146, 78, 0.14)",
    accentSoftDark: "rgba(219, 183, 127, 0.15)",
    cardBgLight: "#FBF7EE",
    cardBgDark: "#211D16",
    borderLight: "rgba(194, 146, 78, 0.22)",
    borderDark: "rgba(219, 183, 127, 0.17)",
    headerInkLight: "#6E5025",
    headerInkDark: "#E4C79B",
  },
  {
    key: "rose",
    label: "烟花粉",
    accent: "#C27A8A",
    swatchBgLight: "#F6E5EA",
    accentSoftLight: "rgba(194, 122, 138, 0.13)",
    accentSoftDark: "rgba(219, 160, 173, 0.15)",
    cardBgLight: "#FBF4F6",
    cardBgDark: "#221A1D",
    borderLight: "rgba(194, 122, 138, 0.21)",
    borderDark: "rgba(219, 160, 173, 0.17)",
    headerInkLight: "#733F4D",
    headerInkDark: "#E4B7C2",
  },
  {
    key: "violet",
    label: "淡丁香",
    accent: "#8A79B5",
    swatchBgLight: "#ECE7F7",
    accentSoftLight: "rgba(138, 121, 181, 0.13)",
    accentSoftDark: "rgba(176, 162, 212, 0.15)",
    cardBgLight: "#F7F5FB",
    cardBgDark: "#1D1A25",
    borderLight: "rgba(138, 121, 181, 0.21)",
    borderDark: "rgba(176, 162, 212, 0.17)",
    headerInkLight: "#4D406E",
    headerInkDark: "#CABFE4",
  },
  {
    key: "teal",
    label: "浅湖青",
    accent: "#5C9799",
    swatchBgLight: "#E2F0F1",
    accentSoftLight: "rgba(92, 151, 153, 0.13)",
    accentSoftDark: "rgba(136, 191, 194, 0.15)",
    cardBgLight: "#F2F8F8",
    cardBgDark: "#161F20",
    borderLight: "rgba(92, 151, 153, 0.21)",
    borderDark: "rgba(136, 191, 194, 0.17)",
    headerInkLight: "#2F585A",
    headerInkDark: "#ADD6D8",
  },
  {
    key: "coral",
    label: "浅陶橘",
    accent: "#C48464",
    swatchBgLight: "#F6E8DF",
    accentSoftLight: "rgba(196, 132, 100, 0.13)",
    accentSoftDark: "rgba(219, 168, 140, 0.15)",
    cardBgLight: "#FBF5F1",
    cardBgDark: "#221C18",
    borderLight: "rgba(196, 132, 100, 0.22)",
    borderDark: "rgba(219, 168, 140, 0.17)",
    headerInkLight: "#764730",
    headerInkDark: "#E3BCAA",
  },
  {
    key: "stone",
    label: "素暖灰",
    accent: "#867F78",
    swatchBgLight: "#ECE9E3",
    accentSoftLight: "rgba(134, 127, 120, 0.13)",
    accentSoftDark: "rgba(173, 167, 161, 0.15)",
    cardBgLight: "#F5F3EF",
    cardBgDark: "#1D1D20",
    borderLight: "rgba(134, 127, 120, 0.20)",
    borderDark: "rgba(173, 167, 161, 0.16)",
    headerInkLight: "#4B4641",
    headerInkDark: "#CBC7C1",
  },
];

const paletteMap = new Map<string, BlockPalette>(
  BLOCK_PALETTES.map((p) => [p.key, p]),
);

export function getPalette(key: string): BlockPalette {
  return paletteMap.get(key) ?? BLOCK_PALETTES[2]!;
}
