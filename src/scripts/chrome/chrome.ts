const THEME_STORAGE_KEY = "drafting-bench-theme";

type Theme = "light" | "dark";

export const THEME_INIT_SCRIPT = `(function(){try{var k="${THEME_STORAGE_KEY}";var s=localStorage.getItem(k);var t=s==="light"||s==="dark"?s:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t;}catch(e){}})();`;

let mediaListenerBound = false;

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
      label.textContent = isDark ? "DARK" : "LIGHT";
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

export function initChrome(): void {
  initThemeToggle();
}
