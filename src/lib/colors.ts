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
 * Soft enough to stay calm on warm paper while clearly separating topics at a glance.
 */
export const BLOCK_PALETTES: BlockPalette[] = [
  {
    key: "pearl",
    label: "素白",
    accent: "#9C968F",
    swatchBgLight: "#F5F4F1",
    accentSoftLight: "rgba(120, 113, 108, 0.09)",
    accentSoftDark: "rgba(214, 211, 209, 0.11)",
    cardBgLight: "#FCFBF9",
    cardBgDark: "#1E1E21",
    borderLight: "rgba(28, 25, 23, 0.09)",
    borderDark: "rgba(255, 255, 255, 0.09)",
    headerInkLight: "#3F3B37",
    headerInkDark: "#E4E2DC",
  },
  {
    key: "oat",
    label: "燕麦浅",
    accent: "#B39F82",
    swatchBgLight: "#F2ECE0",
    accentSoftLight: "rgba(179, 159, 130, 0.14)",
    accentSoftDark: "rgba(206, 189, 162, 0.13)",
    cardBgLight: "#F8F4EC",
    cardBgDark: "#22201C",
    borderLight: "rgba(173, 151, 119, 0.18)",
    borderDark: "rgba(206, 189, 162, 0.15)",
    headerInkLight: "#5D5140",
    headerInkDark: "#D6C8B2",
  },
  {
    key: "sky",
    label: "晴雾蓝",
    accent: "#7393BA",
    swatchBgLight: "#E6EEF7",
    accentSoftLight: "rgba(115, 147, 186, 0.12)",
    accentSoftDark: "rgba(147, 178, 214, 0.14)",
    cardBgLight: "#F3F6FA",
    cardBgDark: "#1B2028",
    borderLight: "rgba(115, 147, 186, 0.18)",
    borderDark: "rgba(147, 178, 214, 0.16)",
    headerInkLight: "#3D5675",
    headerInkDark: "#B7CCE6",
  },
  {
    key: "sage",
    label: "青瓷绿",
    accent: "#6FA38A",
    swatchBgLight: "#E4F0EA",
    accentSoftLight: "rgba(111, 163, 138, 0.12)",
    accentSoftDark: "rgba(138, 191, 165, 0.14)",
    cardBgLight: "#F2F7F4",
    cardBgDark: "#19221E",
    borderLight: "rgba(111, 163, 138, 0.18)",
    borderDark: "rgba(138, 191, 165, 0.16)",
    headerInkLight: "#385E4B",
    headerInkDark: "#AED4C1",
  },
  {
    key: "amber",
    label: "浅杏奶",
    accent: "#C79C5E",
    swatchBgLight: "#F6EBD8",
    accentSoftLight: "rgba(199, 156, 94, 0.13)",
    accentSoftDark: "rgba(219, 183, 127, 0.14)",
    cardBgLight: "#FAF6EE",
    cardBgDark: "#242019",
    borderLight: "rgba(199, 156, 94, 0.20)",
    borderDark: "rgba(219, 183, 127, 0.16)",
    headerInkLight: "#73562B",
    headerInkDark: "#DFC397",
  },
  {
    key: "rose",
    label: "烟花粉",
    accent: "#C68392",
    swatchBgLight: "#F5E6EA",
    accentSoftLight: "rgba(198, 131, 146, 0.12)",
    accentSoftDark: "rgba(219, 160, 173, 0.14)",
    cardBgLight: "#FAF3F5",
    cardBgDark: "#251D20",
    borderLight: "rgba(198, 131, 146, 0.18)",
    borderDark: "rgba(219, 160, 173, 0.16)",
    headerInkLight: "#784552",
    headerInkDark: "#E0B4BF",
  },
  {
    key: "violet",
    label: "淡丁香",
    accent: "#9484BA",
    swatchBgLight: "#ECE8F6",
    accentSoftLight: "rgba(148, 132, 186, 0.12)",
    accentSoftDark: "rgba(176, 162, 212, 0.14)",
    cardBgLight: "#F6F4FA",
    cardBgDark: "#201D28",
    borderLight: "rgba(148, 132, 186, 0.18)",
    borderDark: "rgba(176, 162, 212, 0.16)",
    headerInkLight: "#534673",
    headerInkDark: "#C6BBE0",
  },
  {
    key: "teal",
    label: "浅湖青",
    accent: "#6BA1A3",
    swatchBgLight: "#E4F0F1",
    accentSoftLight: "rgba(107, 161, 163, 0.12)",
    accentSoftDark: "rgba(136, 191, 194, 0.14)",
    cardBgLight: "#F2F7F7",
    cardBgDark: "#192223",
    borderLight: "rgba(107, 161, 163, 0.18)",
    borderDark: "rgba(136, 191, 194, 0.16)",
    headerInkLight: "#365E60",
    headerInkDark: "#A9D2D4",
  },
  {
    key: "coral",
    label: "浅陶橘",
    accent: "#C78E70",
    swatchBgLight: "#F5E9E1",
    accentSoftLight: "rgba(199, 142, 112, 0.12)",
    accentSoftDark: "rgba(219, 168, 140, 0.14)",
    cardBgLight: "#FAF4F0",
    cardBgDark: "#251F1B",
    borderLight: "rgba(199, 142, 112, 0.19)",
    borderDark: "rgba(219, 168, 140, 0.16)",
    headerInkLight: "#7B4D35",
    headerInkDark: "#DFB8A4",
  },
  {
    key: "stone",
    label: "素暖灰",
    accent: "#8E8780",
    swatchBgLight: "#ECEAE5",
    accentSoftLight: "rgba(142, 135, 128, 0.12)",
    accentSoftDark: "rgba(173, 167, 161, 0.14)",
    cardBgLight: "#F4F3EF",
    cardBgDark: "#202023",
    borderLight: "rgba(142, 135, 128, 0.17)",
    borderDark: "rgba(173, 167, 161, 0.15)",
    headerInkLight: "#504B46",
    headerInkDark: "#C7C3BD",
  },
];

const paletteMap = new Map<string, BlockPalette>(
  BLOCK_PALETTES.map((p) => [p.key, p]),
);

export function getPalette(key: string): BlockPalette {
  return paletteMap.get(key) ?? BLOCK_PALETTES[2]!;
}
