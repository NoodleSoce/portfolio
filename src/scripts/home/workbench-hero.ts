import type { WorkbenchEngineHandle, WorkbenchPropId } from "../workbench/types";

const DESKTOP_MEDIA = "(min-width: 768px)";
const REDUCED_MOTION_MEDIA = "(prefers-reduced-motion: reduce)";

function isPropId(value: string | undefined): value is WorkbenchPropId {
  return (
    value === "robot-car" ||
    value === "stm32-env-monitor" ||
    value === "debian-home-server" ||
    value === "cv-about"
  );
}

function initWorkbenchHero(root: HTMLElement): void {
  if (root.dataset.wbBound === "true") return;
  root.dataset.wbBound = "true";

  const canvas = root.querySelector<HTMLCanvasElement>("[data-wb-canvas]");
  const stage = root.querySelector<HTMLElement>("[data-wb-stage]");
  const centerIntro = root.querySelector<HTMLElement>("[data-wb-center]");
  const inspector = root.querySelector<HTMLElement>("[data-wb-inspector]");
  const liveStatus = root.querySelector<HTMLElement>("[data-wb-live-status]");

  const desktopHotspots = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-wb-hotspot]"));
  const propTriggers = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-wb-prop]"));
  const detailPanels = Array.from(root.querySelectorAll<HTMLElement>("[data-wb-detail]"));
  const closeButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-wb-close]"));

  if (!stage || !inspector) return;

  const desktopQuery = window.matchMedia(DESKTOP_MEDIA);
  const motionQuery = window.matchMedia(REDUCED_MOTION_MEDIA);

  let isDesktop = desktopQuery.matches;
  let reducedMotion = motionQuery.matches;
  let disposed = false;

  let hoveredId: WorkbenchPropId | null = null;
  let selectedId: WorkbenchPropId | null = null;
  let lastTriggerButton: HTMLButtonElement | null = null;

  let engine: WorkbenchEngineHandle | null = null;
  let engineLoadPromise: Promise<void> | null = null;

  const announce = (text: string): void => {
    if (liveStatus) {
      liveStatus.textContent = text;
    }
  };

  const syncModeAttributes = (): void => {
    root.dataset.wbMode = isDesktop ? "workbench-3d" : "mobile-grid";
    root.dataset.reducedMotion = String(reducedMotion);
  };

  const ensureDesktopEngine = (): Promise<void> => {
    if (disposed || !isDesktop || !canvas) return Promise.resolve();
    if (engine) {
      engine.setDesktop(true);
      engine.setReducedMotion(reducedMotion);
      engine.setInteractionState(hoveredId, selectedId);
      return Promise.resolve();
    }

    if (!engineLoadPromise) {
      engineLoadPromise = import("../workbench/engine")
        .then((mod) => {
          if (disposed || !isDesktop) return;
          engine = mod.createWorkbenchEngine({
            root,
            stage,
            canvas,
            desktopHotspots,
            initialHoveredId: hoveredId,
            initialSelectedId: selectedId,
            initialReducedMotion: reducedMotion,
          });
        })
        .catch(() => {
          // Keep non-canvas UI responsive if dynamic chunk fails to load
        })
        .finally(() => {
          engineLoadPromise = null;
        });
    }

    return engineLoadPromise;
  };

  const syncSelectionDom = (moveFocusToInspector: boolean): void => {
    const isInspecting = selectedId !== null;
    root.dataset.wbSelected = selectedId ?? "";
    root.dataset.wbInspecting = String(isInspecting);

    for (const btn of propTriggers) {
      const active = btn.dataset.wbProp === selectedId;
      btn.setAttribute("aria-pressed", String(active));
      btn.setAttribute("aria-expanded", String(active));
      btn.dataset.active = String(active);
    }

    if (centerIntro) {
      const hideCenterOnDesktop = isDesktop && isInspecting;
      centerIntro.inert = hideCenterOnDesktop;
      if (hideCenterOnDesktop) {
        centerIntro.setAttribute("aria-hidden", "true");
      } else {
        centerIntro.removeAttribute("aria-hidden");
      }
    }

    inspector.hidden = !isInspecting;
    inspector.inert = !isInspecting;
    if (isInspecting) {
      inspector.removeAttribute("aria-hidden");
    } else {
      inspector.setAttribute("aria-hidden", "true");
    }

    for (const panel of detailPanels) {
      panel.hidden = panel.dataset.wbDetail !== selectedId;
    }

    if (isInspecting && moveFocusToInspector) {
      const activePanel = detailPanels.find((panel) => panel.dataset.wbDetail === selectedId);
      const closeBtn = activePanel?.querySelector<HTMLButtonElement>("[data-wb-close]");
      closeBtn?.focus({ preventScroll: true });
    }

    engine?.setInteractionState(hoveredId, selectedId);
  };

  const dismissInspector = (restoreFocus: boolean): void => {
    if (selectedId === null) return;
    const prevId = selectedId;
    selectedId = null;
    syncSelectionDom(false);
    announce("Closed workbench inspection panel.");

    if (restoreFocus) {
      const candidate =
        lastTriggerButton && lastTriggerButton.offsetParent !== null
          ? lastTriggerButton
          : propTriggers.find((btn) => btn.dataset.wbProp === prevId && btn.offsetParent !== null);
      candidate?.focus({ preventScroll: true });
    }
  };

  const selectProp = (id: WorkbenchPropId, triggerButton?: HTMLButtonElement): void => {
    if (triggerButton) {
      lastTriggerButton = triggerButton;
    }
    if (selectedId === id) {
      dismissInspector(true);
      return;
    }
    selectedId = id;
    const title = triggerButton?.dataset.wbTitle ?? id;
    syncSelectionDom(true);
    announce(`Inspecting ${title}. Press Escape or Close to return to bench.`);
  };

  // Bind lightweight prop trigger interactions (shared across desktop hotspots and mobile 2x2 cards)
  for (const btn of propTriggers) {
    const id = btn.dataset.wbProp;
    if (!isPropId(id)) continue;

    btn.addEventListener("click", (event: MouseEvent) => {
      event.stopPropagation();
      selectProp(id, btn);
    });

    btn.addEventListener("pointerenter", () => {
      hoveredId = id;
      engine?.setInteractionState(hoveredId, selectedId);
    });

    btn.addEventListener("pointerleave", () => {
      if (hoveredId === id) {
        hoveredId = null;
        engine?.setInteractionState(hoveredId, selectedId);
      }
    });

    btn.addEventListener("focus", () => {
      hoveredId = id;
      engine?.setInteractionState(hoveredId, selectedId);
    });

    btn.addEventListener("blur", () => {
      if (hoveredId === id) {
        hoveredId = null;
        engine?.setInteractionState(hoveredId, selectedId);
      }
    });
  }

  for (const closeBtn of closeButtons) {
    closeBtn.addEventListener("click", () => {
      dismissInspector(true);
    });
  }

  // Click on empty ESD mat dismisses open inspection panel
  stage.addEventListener("click", (event: MouseEvent) => {
    if (selectedId === null) return;
    const target = event.target;
    if (target instanceof Element && target.closest("[data-wb-inspector], [data-wb-prop], a")) {
      return;
    }
    dismissInspector(false);
  });

  // Esc dismisses active inspection panel
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || selectedId === null) return;
    event.preventDefault();
    dismissInspector(true);
  };
  document.addEventListener("keydown", onKeyDown);

  const onDesktopChange = (): void => {
    isDesktop = desktopQuery.matches;
    syncModeAttributes();
    syncSelectionDom(false);
    if (isDesktop) {
      void ensureDesktopEngine();
    } else {
      engine?.setDesktop(false);
      root.dataset.wbRafActive = "false";
    }
  };
  desktopQuery.addEventListener("change", onDesktopChange);

  const onMotionChange = (): void => {
    reducedMotion = motionQuery.matches;
    syncModeAttributes();
    engine?.setReducedMotion(reducedMotion);
  };
  motionQuery.addEventListener("change", onMotionChange);

  const teardown = (): void => {
    if (disposed) return;
    disposed = true;
    engine?.dispose();
    engine = null;
    document.removeEventListener("keydown", onKeyDown);
    desktopQuery.removeEventListener("change", onDesktopChange);
    motionQuery.removeEventListener("change", onMotionChange);
    window.removeEventListener("pagehide", onPageHide);
    window.removeEventListener("pageshow", onPageShow);
  };

  const onPageHide = (event: PageTransitionEvent): void => {
    if (event.persisted) {
      engine?.pause();
      root.dataset.wbRafActive = "false";
      return;
    }
    teardown();
  };

  const onPageShow = (event: PageTransitionEvent): void => {
    if (!event.persisted || disposed) return;
    isDesktop = desktopQuery.matches;
    reducedMotion = motionQuery.matches;
    hoveredId = null;
    syncModeAttributes();
    syncSelectionDom(false);
    if (isDesktop) {
      if (engine) {
        engine.setDesktop(true);
        engine.setReducedMotion(reducedMotion);
        engine.setInteractionState(hoveredId, selectedId);
        engine.resume();
        root.dataset.wbState = "ready";
      } else {
        void ensureDesktopEngine().finally(() => {
          if (!disposed) {
            root.dataset.wbState = "ready";
          }
        });
      }
    } else {
      engine?.setDesktop(false);
      root.dataset.wbRafActive = "false";
      root.dataset.wbState = "ready";
    }
  };

  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("pageshow", onPageShow);

  syncModeAttributes();
  syncSelectionDom(false);

  if (isDesktop) {
    void ensureDesktopEngine().finally(() => {
      if (!disposed) {
        root.dataset.wbState = "ready";
      }
    });
  } else {
    root.dataset.wbRafActive = "false";
    root.dataset.wbState = "ready";
  }
}

export function mountWorkbenchHeroes(): void {
  const roots = document.querySelectorAll<HTMLElement>("[data-workbench-hero]");
  for (const root of roots) {
    initWorkbenchHero(root);
  }
}
