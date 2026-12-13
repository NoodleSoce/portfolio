type NiriBenchMode = "adc" | "bus" | "net";

const VALID_MODES: readonly NiriBenchMode[] = ["adc", "bus", "net"];

function isNiriBenchMode(value: unknown): value is NiriBenchMode {
  return typeof value === "string" && (VALID_MODES as readonly string[]).includes(value);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

class NiriStripController {
  private readonly rootEl: HTMLElement;
  private readonly viewport: HTMLElement;
  private readonly windows: readonly HTMLElement[];
  private readonly counterEl: HTMLElement | null;
  private readonly benchLabelEl: HTMLElement | null;
  private readonly prevBtn: HTMLButtonElement | null;
  private readonly nextBtn: HTMLButtonElement | null;
  private readonly overviewBtn: HTMLButtonElement | null;

  private activeIndex = 0;
  private overview = false;
  private prefersReducedMotion = false;
  private programmaticScrollTimer: number | null = null;
  private scrollRafId: number | null = null;

  constructor(rootEl: HTMLElement, viewport: HTMLElement, windows: readonly HTMLElement[]) {
    this.rootEl = rootEl;
    this.viewport = viewport;
    this.windows = windows;

    const counter = rootEl.querySelector("[data-niri-counter]");
    this.counterEl = counter instanceof HTMLElement ? counter : null;

    const benchLabel = rootEl.querySelector("[data-niri-bench-label]");
    this.benchLabelEl = benchLabel instanceof HTMLElement ? benchLabel : null;

    const prev = rootEl.querySelector("[data-niri-prev]");
    this.prevBtn = prev instanceof HTMLButtonElement ? prev : null;

    const next = rootEl.querySelector("[data-niri-next]");
    this.nextBtn = next instanceof HTMLButtonElement ? next : null;

    const overview = rootEl.querySelector("[data-niri-overview]");
    this.overviewBtn = overview instanceof HTMLButtonElement ? overview : null;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    this.prefersReducedMotion = motionQuery.matches;

    const initial = Number(rootEl.dataset.activeIndex ?? "0");
    if (Number.isInteger(initial) && initial >= 0 && initial < windows.length) {
      this.activeIndex = initial;
    }

    this.overview = rootEl.dataset.overview === "true";

    this.bindEvents(motionQuery);
    this.activateWindow(this.activeIndex, { scroll: false, dispatch: false });
    this.syncOverviewUI();
  }

  private bindEvents(motionQuery: MediaQueryList): void {
    motionQuery.addEventListener("change", (event) => {
      this.prefersReducedMotion = event.matches;
    });

    if (this.prevBtn) {
      this.prevBtn.addEventListener("click", () => {
        this.step(-1, false);
      });
    }

    if (this.nextBtn) {
      this.nextBtn.addEventListener("click", () => {
        this.step(1, false);
      });
    }

    if (this.overviewBtn) {
      this.overviewBtn.addEventListener("click", () => {
        this.toggleOverview();
      });
    }

    for (let idx = 0; idx < this.windows.length; idx += 1) {
      const win = this.windows[idx];
      if (!win) continue;

      win.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest("a")) {
          return;
        }
        this.activateWindow(idx, { scroll: !this.overview, dispatch: true });
      });

      win.addEventListener("focusin", () => {
        this.activateWindow(idx, { scroll: !this.overview, dispatch: true });
      });

      win.addEventListener("pointerenter", (event) => {
        if (event.pointerType !== "mouse") return;
        if (this.programmaticScrollTimer !== null) return;
        this.activateWindow(idx, { scroll: false, dispatch: true });
      });
    }

    this.viewport.addEventListener(
      "scroll",
      () => {
        if (this.overview || this.programmaticScrollTimer !== null) return;
        if (this.scrollRafId !== null) return;
        this.scrollRafId = window.requestAnimationFrame(() => {
          this.scrollRafId = null;
          this.syncFromScroll();
        });
      },
      { passive: true },
    );

    this.viewport.addEventListener("scrollend", () => {
      this.clearProgrammaticScrollTimer();
      if (!this.overview) {
        this.syncFromScroll();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;

      const key = event.key;
      if (key === "h" || key === "H" || key === "ArrowLeft") {
        event.preventDefault();
        const keepFocus = this.rootEl.contains(document.activeElement);
        this.step(-1, keepFocus);
      } else if (key === "l" || key === "L" || key === "ArrowRight") {
        event.preventDefault();
        const keepFocus = this.rootEl.contains(document.activeElement);
        this.step(1, keepFocus);
      } else if (key === "o" || key === "O") {
        event.preventDefault();
        this.toggleOverview();
      } else if (key === "Enter") {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return;
        if (active.matches("[data-niri-window], [data-niri-viewport]")) {
          const targetWin = active.matches("[data-niri-window]")
            ? active
            : this.windows[this.activeIndex];
          const link = targetWin?.querySelector("[data-niri-link]");
          if (link instanceof HTMLAnchorElement) {
            event.preventDefault();
            link.click();
          }
        }
      }
    });
  }

  private step(delta: number, moveFocus: boolean): void {
    const nextIndex = clamp(this.activeIndex + delta, 0, this.windows.length - 1);
    this.activateWindow(nextIndex, {
      scroll: !this.overview,
      dispatch: true,
      focus: moveFocus,
    });
  }

  private toggleOverview(): void {
    this.overview = !this.overview;
    this.syncOverviewUI();
    if (!this.overview) {
      window.requestAnimationFrame(() => {
        this.scrollToWindow(this.activeIndex);
      });
    }
  }

  private syncOverviewUI(): void {
    this.rootEl.dataset.overview = String(this.overview);
    if (this.overviewBtn) {
      this.overviewBtn.setAttribute("aria-pressed", String(this.overview));
    }
  }

  private activateWindow(
    index: number,
    options: { readonly scroll: boolean; readonly dispatch: boolean; readonly focus?: boolean },
  ): void {
    if (this.windows.length === 0) return;
    const nextIndex = clamp(index, 0, this.windows.length - 1);
    const changed = nextIndex !== this.activeIndex;
    this.activeIndex = nextIndex;
    this.rootEl.dataset.activeIndex = String(nextIndex);

    for (let i = 0; i < this.windows.length; i += 1) {
      const win = this.windows[i];
      if (!win) continue;
      win.dataset.active = i === nextIndex ? "true" : "false";
    }

    const total = String(this.windows.length).padStart(2, "0");
    const current = String(nextIndex + 1).padStart(2, "0");
    if (this.counterEl) {
      this.counterEl.textContent = `${current} / ${total}`;
    }

    const activeWin = this.windows[nextIndex];
    if (this.benchLabelEl && activeWin) {
      const label = activeWin.dataset.benchLabel;
      if (label) {
        this.benchLabelEl.textContent = `PROBE → ${label}`;
      }
    }

    if (this.prevBtn) {
      this.prevBtn.disabled = nextIndex <= 0;
    }
    if (this.nextBtn) {
      this.nextBtn.disabled = nextIndex >= this.windows.length - 1;
    }

    if (options.dispatch && activeWin && changed) {
      const mode = activeWin.dataset.benchMode;
      if (isNiriBenchMode(mode)) {
        window.dispatchEvent(new CustomEvent("bench:set-mode", { detail: { mode } }));
      }
    }

    if (options.scroll && !this.overview) {
      this.scrollToWindow(nextIndex);
    }

    if (options.focus && activeWin) {
      const link = activeWin.querySelector("[data-niri-link]");
      if (link instanceof HTMLElement) {
        link.focus({ preventScroll: true });
      }
    }
  }

  private scrollToWindow(index: number): void {
    const win = this.windows[index];
    if (!win) return;

    const maxScroll = Math.max(0, this.viewport.scrollWidth - this.viewport.clientWidth);
    if (maxScroll <= 1) return;

    const targetLeft = win.offsetLeft - (this.viewport.clientWidth - win.offsetWidth) / 2;
    const clampedLeft = clamp(targetLeft, 0, maxScroll);

    this.markProgrammaticScroll();
    this.viewport.scrollTo({
      left: clampedLeft,
      behavior: this.prefersReducedMotion ? "auto" : "smooth",
    });
  }

  private markProgrammaticScroll(): void {
    this.clearProgrammaticScrollTimer();
    const delayMs = this.prefersReducedMotion ? 60 : 420;
    this.programmaticScrollTimer = window.setTimeout(() => {
      this.programmaticScrollTimer = null;
    }, delayMs);
  }

  private clearProgrammaticScrollTimer(): void {
    if (this.programmaticScrollTimer !== null) {
      window.clearTimeout(this.programmaticScrollTimer);
      this.programmaticScrollTimer = null;
    }
  }

  private syncFromScroll(): void {
    const maxScroll = this.viewport.scrollWidth - this.viewport.clientWidth;
    if (maxScroll <= 1 || this.windows.length === 0) return;

    let bestIdx = this.activeIndex;
    if (this.viewport.scrollLeft <= 2) {
      bestIdx = 0;
    } else if (this.viewport.scrollLeft >= maxScroll - 2) {
      bestIdx = this.windows.length - 1;
    } else {
      const viewportCenter = this.viewport.scrollLeft + this.viewport.clientWidth * 0.5;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < this.windows.length; i += 1) {
        const win = this.windows[i];
        if (!win) continue;
        const winCenter = win.offsetLeft + win.offsetWidth * 0.5;
        const dist = Math.abs(winCenter - viewportCenter);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }

    if (bestIdx !== this.activeIndex) {
      this.activateWindow(bestIdx, { scroll: false, dispatch: true });
    }
  }
}

export function initNiriStrip(): void {
  const roots = document.querySelectorAll("[data-niri-strip]");
  for (const el of roots) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.dataset.niriBound === "true") continue;

    const viewport = el.querySelector("[data-niri-viewport]");
    if (!(viewport instanceof HTMLElement)) continue;

    const windows: HTMLElement[] = [];
    for (const candidate of el.querySelectorAll("[data-niri-window]")) {
      if (candidate instanceof HTMLElement) {
        windows.push(candidate);
      }
    }
    if (windows.length === 0) continue;

    el.dataset.niriBound = "true";
    new NiriStripController(el, viewport, windows);
  }
}
