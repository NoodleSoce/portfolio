import { createTopDownCamera } from "./workbench/geometry";
import { renderStaticMatLayer } from "./workbench/mat";
import { renderWorkbenchProps } from "./workbench/props";
import {
  computePropLayouts,
  isWorkbenchPropId,
  type PropAnimState,
  readWorkbenchPalette,
  WORKBENCH_PROP_IDS,
  type WorkbenchPalette,
  type WorkbenchPropId,
} from "./workbench/types";

const MAX_DPR = 2;
const DESKTOP_MEDIA = "(min-width: 768px)";
const REDUCED_MOTION_MEDIA = "(prefers-reduced-motion: reduce)";

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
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
  const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

  let isDesktop = desktopQuery.matches;
  let reducedMotion = motionQuery.matches;
  let isIntersecting = true;
  let isDocumentVisible = !document.hidden;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let palette: WorkbenchPalette = readWorkbenchPalette(root);
  let matDirty = true;
  let matCache: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;

  let hoveredId: WorkbenchPropId | null = null;
  let selectedId: WorkbenchPropId | null = null;
  let lastTriggerButton: HTMLButtonElement | null = null;

  let targetParallaxX = 0;
  let targetParallaxY = 0;
  let parallaxX = 0;
  let parallaxY = 0;

  let rafId = 0;
  let startTimeMs = 0;
  let lastFrameMs = 0;

  const anims: Record<WorkbenchPropId, PropAnimState> = {
    "robot-car": { hover: 0, select: 0 },
    "stm32-env-monitor": { hover: 0, select: 0 },
    "debian-home-server": { hover: 0, select: 0 },
    "cv-about": { hover: 0, select: 0 },
  };

  const announce = (text: string): void => {
    if (liveStatus) {
      liveStatus.textContent = text;
    }
  };

  const stopLoop = (): void => {
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameMs = 0;
    root.dataset.wbRafActive = "false";
  };

  const disposeCanvasBuffers = (): void => {
    stopLoop();
    if (matCache) {
      matCache.width = 0;
      matCache.height = 0;
      matCache = null;
    }
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    ctx = null;
    width = 0;
    height = 0;
    matDirty = true;
  };

  const syncHotspotPositions = (): void => {
    if (!isDesktop || width <= 0 || height <= 0) return;
    const layouts = computePropLayouts(width, height);
    for (const btn of desktopHotspots) {
      const id = btn.dataset.wbProp;
      if (!isWorkbenchPropId(id)) continue;
      const layout = layouts[id];
      const padX = 14;
      const padY = 14;
      const boxW = Math.max(44, Math.round(layout.w + padX * 2));
      const boxH = Math.max(44, Math.round(layout.h + padY * 2));
      const left = Math.round(layout.cx - boxW * 0.5);
      const top = Math.round(layout.cy - boxH * 0.5);
      btn.style.setProperty("--prop-x", `${left}px`);
      btn.style.setProperty("--prop-y", `${top}px`);
      btn.style.setProperty("--prop-w", `${boxW}px`);
      btn.style.setProperty("--prop-h", `${boxH}px`);
    }
  };

  const ensureCanvasSize = (): boolean => {
    if (!isDesktop || !canvas) return false;
    const rect = stage.getBoundingClientRect();
    const nextW = Math.round(rect.width);
    const nextH = Math.round(rect.height);
    if (nextW <= 0 || nextH <= 0) return false;

    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (nextW !== width || nextH !== height || nextDpr !== dpr || !ctx) {
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx = canvas.getContext("2d", { alpha: false });
      matDirty = true;
      syncHotspotPositions();
    }
    return ctx !== null;
  };

  const ensureMatCache = (): void => {
    if (!matDirty || width <= 0 || height <= 0) return;
    if (!matCache) {
      matCache = document.createElement("canvas");
    }
    matCache.width = Math.round(width * dpr);
    matCache.height = Math.round(height * dpr);
    const cacheCtx = matCache.getContext("2d", { alpha: false });
    if (!cacheCtx) return;

    cacheCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    renderStaticMatLayer(cacheCtx, width, height, palette);
    matDirty = false;
  };

  const renderFrame = (timeSec: number): void => {
    if (!isDesktop || !ensureCanvasSize() || !ctx) return;
    ensureMatCache();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (matCache) {
      ctx.drawImage(matCache, 0, 0, width, height);
    }

    const layouts = computePropLayouts(width, height);
    const cam = createTopDownCamera(
      width,
      height,
      reducedMotion ? 0 : parallaxX,
      reducedMotion ? 0 : parallaxY,
    );

    renderWorkbenchProps(ctx, cam, layouts, palette, {
      width,
      height,
      time: reducedMotion ? 0 : timeSec,
      parallaxX: reducedMotion ? 0 : parallaxX,
      parallaxY: reducedMotion ? 0 : parallaxY,
      hoveredId,
      selectedId,
      reducedMotion,
      anims,
    });
  };

  const snapAnimsImmediate = (): void => {
    parallaxX = 0;
    parallaxY = 0;
    for (const id of WORKBENCH_PROP_IDS) {
      anims[id].hover = hoveredId === id ? 1 : 0;
      anims[id].select = selectedId === id ? 1 : 0;
    }
  };

  const tick = (now: number): void => {
    rafId = 0;
    if (reducedMotion || !isDesktop || !isIntersecting || !isDocumentVisible) {
      root.dataset.wbRafActive = "false";
      return;
    }

    if (startTimeMs === 0) startTimeMs = now;
    const rawDt = lastFrameMs > 0 ? (now - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = now;
    const dt = clamp(rawDt, 0.001, 0.05);
    const lerp = 1 - Math.exp(-12 * dt);

    parallaxX += (targetParallaxX - parallaxX) * lerp;
    parallaxY += (targetParallaxY - parallaxY) * lerp;

    for (const id of WORKBENCH_PROP_IDS) {
      const targetHover = hoveredId === id ? 1 : 0;
      const targetSelect = selectedId === id ? 1 : 0;
      anims[id].hover += (targetHover - anims[id].hover) * lerp;
      anims[id].select += (targetSelect - anims[id].select) * lerp;
    }

    renderFrame((now - startTimeMs) / 1000);
    rafId = window.requestAnimationFrame(tick);
    root.dataset.wbRafActive = "true";
  };

  const syncLoopState = (): void => {
    root.dataset.wbMode = isDesktop ? "workbench-3d" : "mobile-grid";
    root.dataset.reducedMotion = String(reducedMotion);

    if (!isDesktop) {
      disposeCanvasBuffers();
      return;
    }

    if (reducedMotion) {
      stopLoop();
      snapAnimsImmediate();
      renderFrame(0);
      return;
    }

    if (!isIntersecting || !isDocumentVisible) {
      stopLoop();
      return;
    }

    if (rafId === 0) {
      lastFrameMs = performance.now();
      rafId = window.requestAnimationFrame(tick);
      root.dataset.wbRafActive = "true";
    }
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
      const match = panel.dataset.wbDetail === selectedId;
      panel.hidden = !match;
    }

    if (isInspecting && moveFocusToInspector) {
      const activePanel = detailPanels.find((panel) => panel.dataset.wbDetail === selectedId);
      const closeBtn = activePanel?.querySelector<HTMLButtonElement>("[data-wb-close]");
      closeBtn?.focus({ preventScroll: true });
    }

    if (reducedMotion && isDesktop) {
      snapAnimsImmediate();
      renderFrame(0);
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

  const refreshTheme = (): void => {
    palette = readWorkbenchPalette(root);
    matDirty = true;
    if (isDesktop) {
      renderFrame(startTimeMs > 0 ? (performance.now() - startTimeMs) / 1000 : 0);
    }
  };

  // Bind prop trigger interactions (shared across desktop hotspots and mobile 2x2 cards)
  for (const btn of propTriggers) {
    const id = btn.dataset.wbProp;
    if (!isWorkbenchPropId(id)) continue;

    btn.addEventListener("click", (event: MouseEvent) => {
      event.stopPropagation();
      selectProp(id, btn);
    });

    btn.addEventListener("pointerenter", () => {
      hoveredId = id;
      if (reducedMotion && isDesktop) {
        snapAnimsImmediate();
        renderFrame(0);
      }
    });

    btn.addEventListener("pointerleave", () => {
      if (hoveredId === id) {
        hoveredId = null;
        if (reducedMotion && isDesktop) {
          snapAnimsImmediate();
          renderFrame(0);
        }
      }
    });

    btn.addEventListener("focus", () => {
      hoveredId = id;
      if (reducedMotion && isDesktop) {
        snapAnimsImmediate();
        renderFrame(0);
      }
    });

    btn.addEventListener("blur", () => {
      if (hoveredId === id) {
        hoveredId = null;
        if (reducedMotion && isDesktop) {
          snapAnimsImmediate();
          renderFrame(0);
        }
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

  // Subtle overhead camera parallax on desktop fine pointers
  stage.addEventListener("pointermove", (event: PointerEvent) => {
    if (!isDesktop || reducedMotion || event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    targetParallaxX = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    targetParallaxY = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
  });

  stage.addEventListener("pointerleave", () => {
    targetParallaxX = 0;
    targetParallaxY = 0;
  });

  // Esc dismisses active inspection panel
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || selectedId === null) return;
    event.preventDefault();
    dismissInspector(true);
  };
  document.addEventListener("keydown", onKeyDown);

  const onVisibilityChange = (): void => {
    isDocumentVisible = !document.hidden;
    syncLoopState();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);

  const onDesktopChange = (): void => {
    isDesktop = desktopQuery.matches;
    syncSelectionDom(false);
    syncLoopState();
  };
  desktopQuery.addEventListener("change", onDesktopChange);

  const onMotionChange = (): void => {
    reducedMotion = motionQuery.matches;
    syncLoopState();
  };
  motionQuery.addEventListener("change", onMotionChange);

  const onColorSchemeChange = (): void => {
    refreshTheme();
  };
  colorSchemeQuery.addEventListener("change", onColorSchemeChange);

  const themeObserver = new MutationObserver(() => {
    refreshTheme();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  const resizeObserver = new ResizeObserver(() => {
    if (!isDesktop) return;
    matDirty = true;
    ensureCanvasSize();
    if (reducedMotion || !isIntersecting || !isDocumentVisible) {
      renderFrame(0);
    }
  });
  resizeObserver.observe(stage);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      isIntersecting = entry.isIntersecting;
      syncLoopState();
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(root);

  window.addEventListener(
    "pagehide",
    () => {
      disposeCanvasBuffers();
      themeObserver.disconnect();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      desktopQuery.removeEventListener("change", onDesktopChange);
      motionQuery.removeEventListener("change", onMotionChange);
      colorSchemeQuery.removeEventListener("change", onColorSchemeChange);
    },
    { once: true },
  );

  // Initial synchronous render so first paint is immediate & deterministic
  syncSelectionDom(false);
  if (isDesktop) {
    snapAnimsImmediate();
    renderFrame(0);
  }
  syncLoopState();
  root.dataset.wbState = "ready";
}

export function mountWorkbenchHeroes(): void {
  const roots = document.querySelectorAll<HTMLElement>("[data-workbench-hero]");
  for (const root of roots) {
    initWorkbenchHero(root);
  }
}
