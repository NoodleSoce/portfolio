import { createTopDownCamera, ShadowSpriteCache } from "./geometry";
import { renderStaticMatLayer } from "./mat";
import { renderWorkbenchProps } from "./props";
import {
  computePropLayouts,
  isWorkbenchPropId,
  type PropAnimState,
  type PropLayouts,
  readWorkbenchPalette,
  WORKBENCH_PROP_IDS,
  type WorkbenchEngineHandle,
  type WorkbenchEngineOptions,
  type WorkbenchPalette,
  type WorkbenchPropId,
} from "./types";

const MAX_DPR = 2;
const SETTLE_EPSILON = 0.001;
const SELECT_SPRING_OMEGA = 19;
const SELECT_SETTLE_EPSILON = 0.0015;
const SELECT_VEL_EPSILON = 0.02;
const POINTER_DEADBAND = 0.00025;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function stepCriticallyDamped(
  current: number,
  target: number,
  velocity: number,
  omega: number,
  dt: number,
): { readonly value: number; readonly velocity: number } {
  const delta = current - target;
  const coeff = velocity + omega * delta;
  const exp = Math.exp(-omega * dt);
  return {
    value: target + (delta + coeff * dt) * exp,
    velocity: (velocity - coeff * omega * dt) * exp,
  };
}

export function createWorkbenchEngine(options: WorkbenchEngineOptions): WorkbenchEngineHandle {
  const { root, stage, canvas, desktopHotspots } = options;

  const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const shadowCache = new ShadowSpriteCache();

  let disposed = false;
  let isDesktop = true;
  let reducedMotion = options.initialReducedMotion;
  let isDocumentVisible = !document.hidden;

  const computeIsIntersecting = (): boolean => {
    const rect = root.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.top < window.innerHeight &&
      rect.right > 0 &&
      rect.left < window.innerWidth
    );
  };

  let isIntersecting = computeIsIntersecting();

  let width = 0;
  let height = 0;
  let dpr = 1;
  let ctx: CanvasRenderingContext2D | null = null;
  let matCache: HTMLCanvasElement | null = null;
  let cachedLayouts: PropLayouts | null = null;

  let palette: WorkbenchPalette = readWorkbenchPalette(root);
  let paletteDirty = false;
  let matDirty = true;
  let sizeDirty = true;
  let needsPaint = true;

  let hoveredId: WorkbenchPropId | null = options.initialHoveredId;
  let selectedId: WorkbenchPropId | null = options.initialSelectedId;

  let targetParallaxX = 0;
  let targetParallaxY = 0;
  let parallaxX = 0;
  let parallaxY = 0;

  let rafId = 0;
  let lastFrameMs = 0;
  let dprMediaQuery: MediaQueryList | null = null;

  const anims: Record<WorkbenchPropId, PropAnimState> = {
    "robot-car": { hover: 0, select: 0, selectVelocity: 0 },
    "stm32-env-monitor": { hover: 0, select: 0, selectVelocity: 0 },
    "debian-home-server": { hover: 0, select: 0, selectVelocity: 0 },
    "cv-about": { hover: 0, select: 0, selectVelocity: 0 },
  };

  shadowCache.setColors(palette.shadowCast, palette.inkPrimary);

  const stopLoop = (): void => {
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameMs = 0;
    root.dataset.wbRafActive = "false";
  };

  const disposeBuffers = (): void => {
    stopLoop();
    shadowCache.clear();
    if (matCache) {
      matCache.width = 0;
      matCache.height = 0;
      matCache = null;
    }
    canvas.width = 0;
    canvas.height = 0;
    ctx = null;
    cachedLayouts = null;
    width = 0;
    height = 0;
    dpr = 1;
    matDirty = true;
    sizeDirty = true;
    needsPaint = true;
  };

  const syncHotspotPositions = (layouts: PropLayouts): void => {
    if (!isDesktop || width <= 0 || height <= 0) return;
    const centerX = width * 0.5;
    const centerY = height * 0.5;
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
      const dx = Math.round(centerX - layout.cx);
      const dy = Math.round(centerY - layout.cy);
      btn.style.setProperty("--prop-x", `${left}px`);
      btn.style.setProperty("--prop-y", `${top}px`);
      btn.style.setProperty("--prop-w", `${boxW}px`);
      btn.style.setProperty("--prop-h", `${boxH}px`);
      btn.style.setProperty("--prop-dx", `${dx}px`);
      btn.style.setProperty("--prop-dy", `${dy}px`);
    }
  };

  /**
   * Recomputes canvas backing size, cached prop layouts, and hotspot bounds.
   * Called strictly on initial mount, desktop transition, ResizeObserver, or DPR change —
   * never inside the per-frame render or pointer-move hot path.
   */
  const updateCanvasMetrics = (): boolean => {
    if (!isDesktop || disposed) return false;
    const rect = stage.getBoundingClientRect();
    const nextW = Math.round(rect.width);
    const nextH = Math.round(rect.height);
    if (nextW <= 0 || nextH <= 0) return false;

    const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const targetBufW = Math.round(nextW * nextDpr);
    const targetBufH = Math.round(nextH * nextDpr);
    const sizeChanged = nextW !== width || nextH !== height;
    const dprChanged = nextDpr !== dpr;
    const bufferMismatch = canvas.width !== targetBufW || canvas.height !== targetBufH;

    if (sizeChanged || dprChanged || bufferMismatch || !ctx || !cachedLayouts) {
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      canvas.width = targetBufW;
      canvas.height = targetBufH;
      ctx = canvas.getContext("2d", { alpha: false });
      cachedLayouts = computePropLayouts(width, height);
      matDirty = true;
      shadowCache.clear();
      shadowCache.setColors(palette.shadowCast, palette.inkPrimary);
      syncHotspotPositions(cachedLayouts);
    }

    sizeDirty = false;
    return ctx !== null && cachedLayouts !== null;
  };

  const ensurePaletteFresh = (): void => {
    if (!paletteDirty) return;
    palette = readWorkbenchPalette(root);
    paletteDirty = false;
    matDirty = true;
    shadowCache.setColors(palette.shadowCast, palette.inkPrimary);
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

  const isSettled = (): boolean => {
    if (
      Math.abs(targetParallaxX - parallaxX) >= SETTLE_EPSILON ||
      Math.abs(targetParallaxY - parallaxY) >= SETTLE_EPSILON
    ) {
      return false;
    }
    for (const id of WORKBENCH_PROP_IDS) {
      const targetHover = hoveredId === id ? 1 : 0;
      const targetSelect = selectedId === id ? 1 : 0;
      const anim = anims[id];
      if (
        Math.abs(targetHover - anim.hover) >= SETTLE_EPSILON ||
        Math.abs(targetSelect - anim.select) >= SELECT_SETTLE_EPSILON ||
        Math.abs(anim.selectVelocity) >= SELECT_VEL_EPSILON
      ) {
        return false;
      }
    }
    return true;
  };

  const snapAnimsImmediate = (): void => {
    if (reducedMotion) {
      targetParallaxX = 0;
      targetParallaxY = 0;
      parallaxX = 0;
      parallaxY = 0;
    } else {
      parallaxX = targetParallaxX;
      parallaxY = targetParallaxY;
    }
    for (const id of WORKBENCH_PROP_IDS) {
      anims[id].hover = hoveredId === id ? 1 : 0;
      anims[id].select = selectedId === id ? 1 : 0;
      anims[id].selectVelocity = 0;
    }
  };

  const renderFrame = (): void => {
    if (!isDesktop || disposed) return;
    ensurePaletteFresh();
    if (sizeDirty || !ctx || !cachedLayouts) {
      if (!updateCanvasMetrics()) return;
    }
    if (!ctx || !cachedLayouts) return;

    ensureMatCache();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (matCache) {
      ctx.drawImage(matCache, 0, 0, width, height);
    }

    const cam = createTopDownCamera(
      width,
      height,
      reducedMotion ? 0 : parallaxX,
      reducedMotion ? 0 : parallaxY,
    );

    renderWorkbenchProps(ctx, cam, cachedLayouts, palette, shadowCache, {
      width,
      height,
      hoveredId,
      selectedId,
      reducedMotion,
      anims,
    });
    shadowCache.releaseScratch();
    needsPaint = false;
  };

  const tick = (now: number): void => {
    rafId = 0;
    if (disposed || !isDesktop || !isIntersecting || !isDocumentVisible) {
      lastFrameMs = 0;
      root.dataset.wbRafActive = "false";
      return;
    }

    if (reducedMotion) {
      snapAnimsImmediate();
      renderFrame();
      lastFrameMs = 0;
      root.dataset.wbRafActive = "false";
      return;
    }

    const rawDt = lastFrameMs > 0 ? (now - lastFrameMs) / 1000 : 1 / 60;
    lastFrameMs = now;
    const dt = clamp(rawDt, 0.001, 0.05);
    const lerp = 1 - Math.exp(-12 * dt);

    parallaxX += (targetParallaxX - parallaxX) * lerp;
    parallaxY += (targetParallaxY - parallaxY) * lerp;

    let settled = true;
    if (Math.abs(targetParallaxX - parallaxX) < SETTLE_EPSILON) {
      parallaxX = targetParallaxX;
    } else {
      settled = false;
    }

    if (Math.abs(targetParallaxY - parallaxY) < SETTLE_EPSILON) {
      parallaxY = targetParallaxY;
    } else {
      settled = false;
    }

    for (const id of WORKBENCH_PROP_IDS) {
      const targetHover = hoveredId === id ? 1 : 0;
      const targetSelect = selectedId === id ? 1 : 0;
      const anim = anims[id];
      anim.hover += (targetHover - anim.hover) * lerp;

      const stepped = stepCriticallyDamped(
        anim.select,
        targetSelect,
        anim.selectVelocity,
        SELECT_SPRING_OMEGA,
        dt,
      );
      anim.select = stepped.value;
      anim.selectVelocity = stepped.velocity;

      if (Math.abs(targetHover - anim.hover) < SETTLE_EPSILON) {
        anim.hover = targetHover;
      } else {
        settled = false;
      }

      if (
        Math.abs(targetSelect - anim.select) < SELECT_SETTLE_EPSILON &&
        Math.abs(anim.selectVelocity) < SELECT_VEL_EPSILON
      ) {
        anim.select = targetSelect;
        anim.selectVelocity = 0;
      } else {
        settled = false;
      }
    }

    renderFrame();

    if (settled) {
      lastFrameMs = 0;
      root.dataset.wbRafActive = "false";
    } else {
      rafId = window.requestAnimationFrame(tick);
      root.dataset.wbRafActive = "true";
    }
  };

  const scheduleFrame = (): void => {
    if (disposed || !isDesktop) return;
    if (!isIntersecting || !isDocumentVisible) {
      stopLoop();
      return;
    }

    if (reducedMotion) {
      stopLoop();
      if (needsPaint || !isSettled()) {
        snapAnimsImmediate();
        renderFrame();
      }
      return;
    }

    if (!needsPaint && isSettled()) return;

    if (rafId === 0) {
      lastFrameMs = performance.now();
      rafId = window.requestAnimationFrame(tick);
      root.dataset.wbRafActive = "true";
    }
  };

  const updatePointerTarget = (event: PointerEvent): void => {
    if (!isDesktop || reducedMotion || event.pointerType === "touch") return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const nextX = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    const nextY = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);

    if (
      Math.abs(nextX - targetParallaxX) < POINTER_DEADBAND &&
      Math.abs(nextY - targetParallaxY) < POINTER_DEADBAND
    ) {
      return;
    }

    targetParallaxX = nextX;
    targetParallaxY = nextY;
    scheduleFrame();
  };

  const onPointerMove = (event: PointerEvent): void => {
    updatePointerTarget(event);
  };

  const onPointerEnter = (event: PointerEvent): void => {
    updatePointerTarget(event);
  };

  const onPointerDown = (event: PointerEvent): void => {
    updatePointerTarget(event);
  };

  const onPointerLeave = (): void => {
    if (!isDesktop || reducedMotion) return;
    targetParallaxX = 0;
    targetParallaxY = 0;
    scheduleFrame();
  };

  const refreshTheme = (): void => {
    paletteDirty = true;
    matDirty = true;
    shadowCache.clear();
    needsPaint = true;
    if (!isDesktop || !isIntersecting || !isDocumentVisible) return;
    scheduleFrame();
  };

  const onVisibilityChange = (): void => {
    isDocumentVisible = !document.hidden;
    if (!isDocumentVisible) {
      stopLoop();
      return;
    }
    scheduleFrame();
  };

  const onColorSchemeChange = (): void => {
    refreshTheme();
  };

  const handleViewportMetricsChange = (): void => {
    if (!isDesktop || disposed) return;
    sizeDirty = true;
    needsPaint = true;
    if (updateCanvasMetrics()) {
      if (isIntersecting && isDocumentVisible) {
        if (reducedMotion) {
          snapAnimsImmediate();
          renderFrame();
        } else {
          // Paint synchronously after canvas resize clears the bitmap, then continue any active motion
          renderFrame();
          if (!isSettled()) {
            scheduleFrame();
          }
        }
      }
    }
  };

  const onDprChange = (): void => {
    watchDpr();
    handleViewportMetricsChange();
  };

  const watchDpr = (): void => {
    if (dprMediaQuery) {
      dprMediaQuery.removeEventListener("change", onDprChange);
      dprMediaQuery = null;
    }
    if (disposed) return;
    const currentDpr = window.devicePixelRatio || 1;
    dprMediaQuery = window.matchMedia(`(resolution: ${currentDpr}dppx)`);
    dprMediaQuery.addEventListener("change", onDprChange, { once: true });
  };

  stage.addEventListener("pointermove", onPointerMove);
  stage.addEventListener("pointerenter", onPointerEnter);
  stage.addEventListener("pointerdown", onPointerDown);
  stage.addEventListener("pointerleave", onPointerLeave);
  document.addEventListener("visibilitychange", onVisibilityChange);
  colorSchemeQuery.addEventListener("change", onColorSchemeChange);
  watchDpr();

  const themeObserver = new MutationObserver(() => {
    refreshTheme();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  const resizeObserver = new ResizeObserver(() => {
    handleViewportMetricsChange();
  });
  resizeObserver.observe(stage);

  const intersectionObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      const nextIntersecting = entry.isIntersecting;
      isIntersecting = nextIntersecting;
      if (!isIntersecting) {
        stopLoop();
        return;
      }
      scheduleFrame();
    },
    { threshold: 0.02 },
  );
  intersectionObserver.observe(root);

  // Initial synchronous layout + settled first paint (leaves rAF idle at 0 FPS)
  snapAnimsImmediate();
  updateCanvasMetrics();
  if (isIntersecting && isDocumentVisible) {
    renderFrame();
  }
  root.dataset.wbRafActive = "false";

  return {
    setInteractionState(nextHoveredId, nextSelectedId) {
      if (disposed) return;
      const changed = hoveredId !== nextHoveredId || selectedId !== nextSelectedId;
      hoveredId = nextHoveredId;
      selectedId = nextSelectedId;
      if (!changed) return;
      needsPaint = true;
      scheduleFrame();
    },

    setReducedMotion(nextReducedMotion) {
      if (disposed || reducedMotion === nextReducedMotion) return;
      reducedMotion = nextReducedMotion;
      if (reducedMotion) {
        stopLoop();
        snapAnimsImmediate();
        needsPaint = true;
        if (isDesktop && isIntersecting && isDocumentVisible) {
          renderFrame();
        }
      } else {
        needsPaint = true;
        scheduleFrame();
      }
    },

    setDesktop(nextDesktop) {
      if (disposed || isDesktop === nextDesktop) return;
      isDesktop = nextDesktop;
      if (!isDesktop) {
        disposeBuffers();
        return;
      }
      paletteDirty = true;
      matDirty = true;
      sizeDirty = true;
      needsPaint = true;
      snapAnimsImmediate();
      updateCanvasMetrics();
      if (isIntersecting && isDocumentVisible) {
        renderFrame();
        if (!isSettled()) {
          scheduleFrame();
        }
      }
    },

    pause() {
      if (disposed) return;
      stopLoop();
    },

    resume() {
      if (disposed) return;
      stopLoop();
      isDocumentVisible = !document.hidden;
      isIntersecting = computeIsIntersecting();
      targetParallaxX = 0;
      targetParallaxY = 0;
      parallaxX = 0;
      parallaxY = 0;
      paletteDirty = true;
      matDirty = true;
      sizeDirty = true;
      needsPaint = true;
      shadowCache.clear();
      watchDpr();
      if (!isDesktop) {
        root.dataset.wbRafActive = "false";
        return;
      }
      snapAnimsImmediate();
      if (updateCanvasMetrics() && isIntersecting && isDocumentVisible) {
        renderFrame();
        if (!reducedMotion && !isSettled()) {
          scheduleFrame();
        }
      }
      if (rafId === 0) {
        root.dataset.wbRafActive = "false";
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      disposeBuffers();
      themeObserver.disconnect();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerenter", onPointerEnter);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      colorSchemeQuery.removeEventListener("change", onColorSchemeChange);
      if (dprMediaQuery) {
        dprMediaQuery.removeEventListener("change", onDprChange);
        dprMediaQuery = null;
      }
    },
  };
}
