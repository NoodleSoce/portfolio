const THEME_STORAGE_KEY = "drafting-bench-theme";
const SNAP_STORAGE_KEY = "drafting-bench-snap";
const REDUCED_MOTION_MEDIA = "(prefers-reduced-motion: reduce)";

type Theme = "light" | "dark";

export const THEME_INIT_SCRIPT = `(function(){try{var k="${THEME_STORAGE_KEY}";var s=localStorage.getItem(k);var t=s==="light"||s==="dark"?s:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t;}catch(e){}})();`;

let mediaListenerBound = false;
let snapMediaListenerBound = false;

function getResolvedTheme(): Theme {
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "light" || explicit === "dark") {
    return explicit;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme: Theme, persist = true): void {
  document.documentElement.dataset.theme = theme;
  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors in restricted browser contexts.
    }
  }
  syncToggleUI(theme);
}

function syncToggleUI(theme: Theme): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]");
  for (const button of buttons) {
    const isDark = theme === "dark";
    button.setAttribute("aria-pressed", String(isDark));
    const label = button.querySelector<HTMLElement>("[data-theme-label]");
    if (label) {
      label.textContent = isDark ? "CARBON" : "PAPER";
    }
  }
}

function toggleTheme(): Theme {
  const next: Theme = getResolvedTheme() === "dark" ? "light" : "dark";
  applyTheme(next, true);
  return next;
}

function initThemeToggle(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]");
  if (buttons.length === 0) return;

  syncToggleUI(getResolvedTheme());

  for (const button of buttons) {
    if (button.dataset.themeBound === "true") continue;
    button.dataset.themeBound = "true";
    button.addEventListener("click", () => {
      toggleTheme();
    });
  }

  if (mediaListenerBound) return;
  mediaListenerBound = true;

  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  mediaQuery.addEventListener("change", (event) => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "light" || stored === "dark") return;
    } catch {
      // Continue with media fallback if localStorage is unavailable.
    }
    applyTheme(event.matches ? "dark" : "light", false);
  });
}

function readStoredSnapPreference(): boolean {
  try {
    return localStorage.getItem(SNAP_STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

function writeStoredSnapPreference(enabled: boolean): void {
  try {
    localStorage.setItem(SNAP_STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}

function syncSnapUI(preferredOn: boolean, reducedMotion: boolean): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-snap-toggle]");
  const active = buttons.length > 0 && preferredOn && !reducedMotion;
  document.documentElement.classList.toggle("home-snap", active);

  for (const button of buttons) {
    button.disabled = reducedMotion;
    button.setAttribute("aria-pressed", String(active));
    button.dataset.snapReduced = String(reducedMotion);
    button.title = reducedMotion
      ? "Scroll snap is disabled when reduced motion is enabled"
      : "Toggle desktop section scroll snap";
    const label = button.querySelector<HTMLElement>("[data-snap-label]");
    if (label) {
      label.textContent = active ? "Snap: ON" : "Snap: OFF";
    }
  }
}

function initSnapToggle(): void {
  const buttons = document.querySelectorAll<HTMLButtonElement>("[data-snap-toggle]");
  if (buttons.length === 0) {
    document.documentElement.classList.remove("home-snap");
    return;
  }

  const motionQuery = window.matchMedia(REDUCED_MOTION_MEDIA);
  syncSnapUI(readStoredSnapPreference(), motionQuery.matches);

  for (const button of buttons) {
    if (button.dataset.snapBound === "true") continue;
    button.dataset.snapBound = "true";
    button.addEventListener("click", () => {
      if (motionQuery.matches) {
        syncSnapUI(false, true);
        return;
      }
      const next = !readStoredSnapPreference();
      writeStoredSnapPreference(next);
      syncSnapUI(next, false);
    });
  }

  if (snapMediaListenerBound) return;
  snapMediaListenerBound = true;
  motionQuery.addEventListener("change", (event) => {
    syncSnapUI(readStoredSnapPreference(), event.matches);
  });
}

export function initChrome(): void {
  initThemeToggle();
  initSnapToggle();
}
