import type { PresetConfig } from "./types";

export const PRESETS: Readonly<Record<string, PresetConfig>> = {
  "startup-sweep": {
    id: "startup-sweep",
    tempC: 25.0,
    rhPct: 45.0,
    lightV: 2.0,
    selector: 0,
    replayStartup: true,
  },
  "normal-25c": {
    id: "normal-25c",
    tempC: 25.0,
    rhPct: 45.0,
    lightV: 2.0,
    selector: 0,
  },
  "rh-30-edge": {
    id: "rh-30-edge",
    tempC: 25.0,
    rhPct: 30.0,
    lightV: 2.0,
    selector: 1,
  },
  "rh-60-edge": {
    id: "rh-60-edge",
    tempC: 25.0,
    rhPct: 60.0,
    lightV: 2.0,
    selector: 1,
  },
  "dark-hot-light": {
    id: "dark-hot-light",
    tempC: 46.0,
    rhPct: 75.0,
    lightV: 3.29,
    selector: 2,
  },
  "hot-humid-f": {
    id: "hot-humid-f",
    tempC: 46.0,
    rhPct: 75.0,
    lightV: 2.0,
    selector: 3,
  },
};
