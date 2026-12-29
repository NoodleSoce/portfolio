export type WorkbenchPropId = "robot-car" | "stm32-env-monitor" | "debian-home-server" | "cv-about";
export type WorkbenchCorner = "tl" | "tr" | "bl" | "br";

export const WORKBENCH_PROP_IDS: readonly WorkbenchPropId[] = [
  "robot-car",
  "stm32-env-monitor",
  "debian-home-server",
  "cv-about",
];

export const WORKBENCH_PALETTE_KEYS = [
  "matBg",
  "matVignette",
  "matHighlight",
  "matGridMinor",
  "matGridMajor",
  "matRulerTick",
  "matStencil",
  "shadowAmbient",
  "shadowCast",
  "inkPrimary",
  "inkSecondary",
  "accentOrange",
  "accentTeal",
  "accentCobalt",
  "metalTop",
  "metalSide",
  "metalHighlight",
  "darkChassisTop",
  "darkChassisSide",
  "rubberTire",
  "rubberTread",
  "pcbTop",
  "pcbSide",
  "pcbCopper",
  "lcdBezel",
  "lcdScreen",
  "lcdInk",
  "lipoBody",
  "lipoStripe",
  "paperTop",
  "paperSide",
  "paperLine",
  "ledGreen",
  "ledAmber",
  "dmmScreen",
  "dmmInk",
  "wireRed",
  "wireBlack",
] as const;

type WorkbenchPaletteKey = (typeof WORKBENCH_PALETTE_KEYS)[number];
export type WorkbenchPalette = Readonly<Record<WorkbenchPaletteKey, string>>;

export interface PropLayout {
  readonly id: WorkbenchPropId;
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly h: number;
  readonly angle: number;
  readonly scale: number;
  readonly accentKey: "accentOrange" | "accentTeal" | "accentCobalt";
  readonly serial: string;
  readonly shortLabel: string;
}

export type PropLayouts = Readonly<Record<WorkbenchPropId, PropLayout>>;

export interface PropAnimState {
  hover: number;
  select: number;
  selectVelocity: number;
}

export interface WorkbenchRenderState {
  readonly width: number;
  readonly height: number;
  readonly hoveredId: WorkbenchPropId | null;
  readonly selectedId: WorkbenchPropId | null;
  readonly reducedMotion: boolean;
  readonly anims: Readonly<Record<WorkbenchPropId, PropAnimState>>;
}

export interface WorkbenchEngineOptions {
  readonly root: HTMLElement;
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly desktopHotspots: readonly HTMLButtonElement[];
  readonly initialHoveredId: WorkbenchPropId | null;
  readonly initialSelectedId: WorkbenchPropId | null;
  readonly initialReducedMotion: boolean;
}

export interface WorkbenchEngineHandle {
  setInteractionState(hoveredId: WorkbenchPropId | null, selectedId: WorkbenchPropId | null): void;
  setReducedMotion(reducedMotion: boolean): void;
  setDesktop(isDesktop: boolean): void;
  pause(): void;
  resume(): void;
  dispose(): void;
}

export function isWorkbenchPropId(value: string | undefined): value is WorkbenchPropId {
  return (
    value === "robot-car" ||
    value === "stm32-env-monitor" ||
    value === "debian-home-server" ||
    value === "cv-about"
  );
}

export function computePropLayouts(width: number, height: number): PropLayouts {
  const unit = Math.max(0.56, Math.min(1.12, Math.min(width / 1440, height / 900)));

  const leftX = width * (width < 1024 ? 0.165 : 0.172);
  const rightX = width * (width < 1024 ? 0.835 : 0.828);
  const topY = height * 0.235;
  const botY = height * 0.745;

  return {
    "robot-car": {
      id: "robot-car",
      cx: leftX,
      cy: topY,
      w: 272 * unit,
      h: 194 * unit,
      angle: (-7 * Math.PI) / 180,
      scale: unit,
      accentKey: "accentOrange",
      serial: "01",
      shortLabel: "ROBOT CAR",
    },
    "stm32-env-monitor": {
      id: "stm32-env-monitor",
      cx: rightX,
      cy: topY,
      w: 282 * unit,
      h: 196 * unit,
      angle: (4 * Math.PI) / 180,
      scale: unit,
      accentKey: "accentTeal",
      serial: "02",
      shortLabel: "STM32L476RG",
    },
    "debian-home-server": {
      id: "debian-home-server",
      cx: leftX,
      cy: botY,
      w: 286 * unit,
      h: 202 * unit,
      angle: (5 * Math.PI) / 180,
      scale: unit,
      accentKey: "accentCobalt",
      serial: "03",
      shortLabel: "DEBIAN SERVER",
    },
    "cv-about": {
      id: "cv-about",
      cx: rightX,
      cy: botY,
      w: 224 * unit,
      h: 248 * unit,
      angle: (-5 * Math.PI) / 180,
      scale: unit,
      accentKey: "accentOrange",
      serial: "04",
      shortLabel: "CV & ABOUT",
    },
  };
}

export function readWorkbenchPalette(root: HTMLElement): WorkbenchPalette {
  const palette: Record<string, string> = {};
  for (const key of WORKBENCH_PALETTE_KEYS) {
    const probe = root.querySelector<HTMLElement>(`[data-wb-token="${key}"]`);
    palette[key] = probe ? getComputedStyle(probe).color : "currentColor";
  }
  return palette as unknown as WorkbenchPalette;
}
