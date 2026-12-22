const MAX_HOVER_TILT_DEG = 5;
const MAX_DRAG_ROT_X_DEG = 13;
const DRAG_THRESHOLD_PX = 6;
const COPY_RESET_MS = 2200;

const SPRING_STIFFNESS_Y = 140;
const SPRING_DAMPING_Y = 20;
const SPRING_STIFFNESS_X = 180;
const SPRING_DAMPING_X = 24;

const VELOCITY_WINDOW_MS = 110;
const MOMENTUM_TIME_S = 0.14;
const MAX_MOMENTUM_CARRY_DEG = 85;
const MAX_RELEASE_VEL_DEG_S = 720;

const POS_EPS_DEG = 0.05;
const VEL_EPS_DEG_S = 0.15;

const INTERACTIVE_SELECTOR = "a, button, input, select, textarea, summary, [data-no-flip]";

interface VelocitySample {
  time: number;
  angle: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to selection-based fallback when Clipboard API is denied or unavailable.
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.className = "sr-only";
    document.body.append(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

function initBusinessCard(root: HTMLElement): void {
  if (root.dataset.cardBound === "true") return;
  root.dataset.cardBound = "true";

  const stage = root.querySelector<HTMLElement>("[data-card-stage]");
  const rotator = root.querySelector<HTMLElement>("[data-card-rotator]");
  const shadow = root.querySelector<HTMLElement>("[data-card-shadow]");
  const frontFace = root.querySelector<HTMLElement>('[data-card-face="front"]');
  const backFace = root.querySelector<HTMLElement>('[data-card-face="back"]');
  const flipButton = root.querySelector<HTMLButtonElement>("[data-card-flip]");
  const flipLabel = root.querySelector<HTMLElement>("[data-card-flip-label]");
  const flipStatus = root.querySelector<HTMLElement>("[data-flip-status]");
  const copyButton = root.querySelector<HTMLButtonElement>("[data-copy-email]");
  const copyLabel = root.querySelector<HTMLElement>("[data-copy-label]");
  const copyStatus = root.querySelector<HTMLElement>("[data-copy-status]");

  if (!stage || !rotator || !frontFace || !backFace || !flipButton) return;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  let flipped = root.dataset.flipped === "true";

  // Continuous 3D physics state
  let baseY = flipped ? 180 : 0;
  let rotY = baseY;
  let rotX = 0;
  let velY = 0;
  let velX = 0;
  let hoverY = 0;
  let hoverX = 0;

  // Pointer drag state
  let activePointerId: number | null = null;
  let pointerType = "mouse";
  let dragStarted = false;
  let startClientX = 0;
  let startClientY = 0;
  let startRotY = 0;
  let startRotX = 0;
  let dragDegPerPx = 0.5;
  let dragTargetY = 0;
  let dragTargetX = 0;
  let suppressNextClick = false;
  let suppressResetTimerId = 0;
  const velocitySamples: VelocitySample[] = [];

  let rafId = 0;
  let lastFrameTime = 0;
  let copyTimerId = 0;

  const stopLoop = (): void => {
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastFrameTime = 0;
  };

  const renderPose = (): void => {
    if (reducedMotion) {
      rotator.style.setProperty("--card-rx", "0deg");
      rotator.style.setProperty("--card-ry", "0deg");
      rotator.style.setProperty("--sheen-shift", "0%");
      rotator.style.setProperty("--sheen-opacity", "0");
      if (shadow) {
        shadow.style.setProperty("--shadow-x", "0px");
        shadow.style.setProperty("--shadow-y", "0px");
        shadow.style.setProperty("--shadow-scale-x", "1");
        shadow.style.setProperty("--shadow-scale-y", "1");
        shadow.style.setProperty("--shadow-opacity", "0.72");
      }
      return;
    }

    rotator.style.setProperty("--card-rx", `${rotX.toFixed(2)}deg`);
    rotator.style.setProperty("--card-ry", `${rotY.toFixed(2)}deg`);

    const radY = (rotY * Math.PI) / 180;
    const radX = (rotX * Math.PI) / 180;
    const sinY = Math.sin(radY);
    const cosY = Math.abs(Math.cos(radY));
    const sinX = Math.sin(radX);

    // Subtle neutral specular light band driven by slab rotation angle
    const sheenShift = clamp(sinY * 34 + sinX * 16, -38, 38);
    const tiltEnergy = clamp(Math.abs(sinY) * 1.35 + Math.abs(sinX) * 1.9, 0, 1);
    const sheenOpacity = 0.22 + 0.78 * tiltEnergy;
    rotator.style.setProperty("--sheen-shift", `${sheenShift.toFixed(2)}%`);
    rotator.style.setProperty("--sheen-opacity", sheenOpacity.toFixed(3));

    // Angle-responsive grounded drop shadow (narrows cleanly at 90deg edge-on)
    if (shadow) {
      const scaleX = 0.24 + 0.76 * cosY;
      const scaleY = 0.84 + 0.16 * cosY + Math.abs(rotX) * 0.006;
      const offsetX = clamp(-sinY * 18, -18, 18);
      const offsetY = clamp(rotX * 0.35, -6, 9);
      const shadowOpacity = 0.45 + 0.45 * cosY;

      shadow.style.setProperty("--shadow-x", `${offsetX.toFixed(1)}px`);
      shadow.style.setProperty("--shadow-y", `${offsetY.toFixed(1)}px`);
      shadow.style.setProperty("--shadow-scale-x", scaleX.toFixed(3));
      shadow.style.setProperty("--shadow-scale-y", scaleY.toFixed(3));
      shadow.style.setProperty("--shadow-opacity", shadowOpacity.toFixed(3));
    }
  };

  const applyFlipState = (nextFlipped: boolean, announce: boolean): void => {
    flipped = nextFlipped;
    root.dataset.flipped = String(flipped);
    flipButton.setAttribute("aria-pressed", String(flipped));

    const hiddenFace = flipped ? frontFace : backFace;
    const activeElement = document.activeElement;
    const focusWasInHiddenFace = activeElement !== null && hiddenFace.contains(activeElement);

    frontFace.inert = flipped;
    backFace.inert = !flipped;

    if (flipped) {
      frontFace.setAttribute("aria-hidden", "true");
      backFace.removeAttribute("aria-hidden");
    } else {
      backFace.setAttribute("aria-hidden", "true");
      frontFace.removeAttribute("aria-hidden");
    }

    if (flipLabel) {
      flipLabel.textContent = flipped ? "Flip Back" : "Flip Card";
    }
    if (announce && flipStatus) {
      flipStatus.textContent = flipped
        ? "Showing hardware spec back side of business card."
        : "Showing contact front side of business card.";
    }
    if (focusWasInHiddenFace) {
      flipButton.focus();
    }
  };

  const stepPhysics = (now: number): void => {
    rafId = 0;
    if (reducedMotion) {
      root.dataset.cardSettled = "true";
      renderPose();
      return;
    }

    const rawDt = lastFrameTime > 0 ? (now - lastFrameTime) / 1000 : 1 / 60;
    lastFrameTime = now;
    const totalDt = clamp(rawDt, 0.001, 0.05);

    if (dragStarted) {
      rotY = dragTargetY;
      rotX = dragTargetX;
      velY = 0;
      velX = 0;
      root.dataset.cardSettled = "false";
      renderPose();
      return;
    }

    const targetY = baseY + hoverY;
    const targetX = hoverX;

    // Substep semi-implicit Euler integration for stability at any refresh rate
    const substeps = totalDt > 0.02 ? 2 : 1;
    const dt = totalDt / substeps;

    for (let i = 0; i < substeps; i++) {
      const accelY = SPRING_STIFFNESS_Y * (targetY - rotY) - SPRING_DAMPING_Y * velY;
      velY += accelY * dt;
      rotY += velY * dt;

      const accelX = SPRING_STIFFNESS_X * (targetX - rotX) - SPRING_DAMPING_X * velX;
      velX += accelX * dt;
      rotX += velX * dt;
    }

    const settledY = Math.abs(targetY - rotY) < POS_EPS_DEG && Math.abs(velY) < VEL_EPS_DEG_S;
    const settledX = Math.abs(targetX - rotX) < POS_EPS_DEG && Math.abs(velX) < VEL_EPS_DEG_S;

    if (settledY && settledX) {
      rotY = targetY;
      rotX = targetX;
      velY = 0;
      velX = 0;

      // Normalize angle cleanly at rest so repeated flips never accumulate large degree values
      const normalizedBase = flipped ? 180 : 0;
      const shift = normalizedBase - baseY;
      if (shift !== 0) {
        baseY = normalizedBase;
        rotY += shift;
      }

      root.dataset.cardSettled = "true";
      lastFrameTime = 0;
      renderPose();
      return;
    }

    root.dataset.cardSettled = "false";
    renderPose();
    rafId = window.requestAnimationFrame(stepPhysics);
  };

  const ensureLoop = (): void => {
    if (reducedMotion) return;
    if (rafId === 0) {
      root.dataset.cardSettled = "false";
      lastFrameTime = performance.now();
      rafId = window.requestAnimationFrame(stepPhysics);
    }
  };

  const triggerSpringFlip = (deltaDeg = 180): void => {
    if (reducedMotion) {
      baseY = flipped ? 0 : 180;
      rotY = baseY;
      rotX = 0;
      velY = 0;
      velX = 0;
      applyFlipState(!flipped, true);
      root.dataset.cardSettled = "true";
      renderPose();
      return;
    }

    baseY += deltaDeg;
    const halfTurns = Math.round(baseY / 180);
    const nextFlipped = Math.abs(halfTurns) % 2 === 1;
    applyFlipState(nextFlipped, true);
    ensureLoop();
  };

  const recordVelocitySample = (time: number, angle: number): void => {
    velocitySamples.push({ time, angle });
    const cutoff = time - VELOCITY_WINDOW_MS;
    while (velocitySamples.length > 2) {
      const oldest = velocitySamples[0];
      if (!oldest || oldest.time >= cutoff) break;
      velocitySamples.shift();
    }
  };

  const computeReleaseVelocity = (now: number): number => {
    const newest = velocitySamples.at(-1);
    const oldest = velocitySamples[0];
    if (!newest || !oldest) return 0;

    // If pointer paused before release, bleed off momentum cleanly
    if (now - newest.time > VELOCITY_WINDOW_MS) return 0;

    const dtMs = newest.time - oldest.time;
    if (dtMs < 8) return 0;

    return ((newest.angle - oldest.angle) / dtMs) * 1000;
  };

  const finishDrag = (event: PointerEvent, cancelled: boolean): void => {
    if (activePointerId === null || event.pointerId !== activePointerId) return;

    const wasDragging = dragStarted;
    activePointerId = null;
    dragStarted = false;
    root.dataset.dragging = "false";

    try {
      if (stage.hasPointerCapture(event.pointerId)) {
        stage.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors when pointer capture was already dropped by the browser.
    }

    if (!wasDragging) {
      velocitySamples.length = 0;
      return;
    }

    // Ensure physics state reflects the latest pointermove even if pointerup fires within the same frame
    rotY = dragTargetY;
    rotX = dragTargetX;

    // Clear click suppression after the current event turn so future clicks always work
    if (suppressResetTimerId !== 0) {
      window.clearTimeout(suppressResetTimerId);
    }
    suppressResetTimerId = window.setTimeout(() => {
      suppressResetTimerId = 0;
      suppressNextClick = false;
    }, 0);

    const releaseVelY = cancelled ? 0 : computeReleaseVelocity(performance.now());
    velocitySamples.length = 0;

    const carryDeg = clamp(
      releaseVelY * MOMENTUM_TIME_S,
      -MAX_MOMENTUM_CARRY_DEG,
      MAX_MOMENTUM_CARRY_DEG,
    );
    const projectedY = rotY + carryDeg;
    const snapHalfTurns = Math.round(projectedY / 180);
    const snapY = snapHalfTurns * 180;
    const nextFlipped = Math.abs(snapHalfTurns) % 2 === 1;

    baseY = snapY;
    hoverY = 0;
    hoverX = 0;
    velY = clamp(releaseVelY * 0.45, -MAX_RELEASE_VEL_DEG_S, MAX_RELEASE_VEL_DEG_S);
    velX = 0;
    root.dataset.pointerActive = "false";

    applyFlipState(nextFlipped, nextFlipped !== flipped);
    ensureLoop();
  };

  const resetHover = (): void => {
    if (dragStarted) return;
    root.dataset.pointerActive = "false";
    if (hoverX === 0 && hoverY === 0) return;
    hoverX = 0;
    hoverY = 0;
    if (reducedMotion) {
      renderPose();
      return;
    }
    ensureLoop();
  };

  const syncReducedMotion = (): void => {
    reducedMotion = motionQuery.matches;
    root.dataset.reducedMotion = String(reducedMotion);

    if (reducedMotion) {
      stopLoop();
      activePointerId = null;
      dragStarted = false;
      root.dataset.dragging = "false";
      root.dataset.pointerActive = "false";
      hoverX = 0;
      hoverY = 0;
      velX = 0;
      velY = 0;
      baseY = flipped ? 180 : 0;
      rotY = baseY;
      rotX = 0;
      root.dataset.cardSettled = "true";
      renderPose();
    } else {
      baseY = flipped ? 180 : 0;
      rotY = baseY;
      rotX = 0;
      root.dataset.cardSettled = "true";
      renderPose();
    }
  };

  stage.addEventListener("pointerdown", (event: PointerEvent) => {
    suppressNextClick = false;
    if (reducedMotion) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const target = event.target;
    if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) return;

    const rect = stage.getBoundingClientRect();
    activePointerId = event.pointerId;
    pointerType = event.pointerType;
    dragStarted = false;
    startClientX = event.clientX;
    startClientY = event.clientY;
    startRotY = rotY;
    startRotX = rotX;
    dragDegPerPx = clamp(300 / Math.max(rect.width, 320), 0.34, 0.68);
    velocitySamples.length = 0;
    recordVelocitySample(performance.now(), rotY);
  });

  stage.addEventListener("pointermove", (event: PointerEvent) => {
    if (reducedMotion) return;

    // Active press / drag handling
    if (activePointerId !== null && event.pointerId === activePointerId) {
      const dx = event.clientX - startClientX;
      const dy = event.clientY - startClientY;

      if (!dragStarted) {
        if (Math.hypot(dx, dy) <= DRAG_THRESHOLD_PX) return;

        // Preserve natural vertical page scrolling on touch devices
        if (pointerType === "touch" && Math.abs(dy) > Math.abs(dx)) {
          activePointerId = null;
          velocitySamples.length = 0;
          return;
        }

        dragStarted = true;
        suppressNextClick = true;
        startRotY = rotY;
        startRotX = rotX;
        dragTargetY = rotY;
        dragTargetX = rotX;
        hoverX = 0;
        hoverY = 0;
        root.dataset.pointerActive = "false";
        root.dataset.dragging = "true";
        root.dataset.cardSettled = "false";

        try {
          stage.setPointerCapture(event.pointerId);
        } catch {
          // Proceed gracefully if synthetic pointer events cannot be captured.
        }
      }

      const rawRotX = startRotX - dy * 0.14;
      dragTargetY = startRotY + dx * dragDegPerPx;
      dragTargetX = MAX_DRAG_ROT_X_DEG * Math.tanh(rawRotX / MAX_DRAG_ROT_X_DEG);

      recordVelocitySample(performance.now(), dragTargetY);

      // Update smoothly on next frame without running spring overshoot during drag
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(stepPhysics);
      }
      return;
    }

    // Idle subtle hover parallax (desktop / fine pointers only)
    if (event.pointerType === "touch") return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const normX = clamp(((event.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
    const normY = clamp(((event.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);

    hoverY = normX * MAX_HOVER_TILT_DEG;
    hoverX = -normY * MAX_HOVER_TILT_DEG;
    root.dataset.pointerActive = "true";
    ensureLoop();
  });

  stage.addEventListener("pointerup", (event: PointerEvent) => {
    finishDrag(event, false);
  });

  stage.addEventListener("pointercancel", (event: PointerEvent) => {
    finishDrag(event, true);
    resetHover();
  });

  stage.addEventListener("pointerleave", resetHover);

  stage.addEventListener("click", (event: MouseEvent) => {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    if (event.defaultPrevented) return;

    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;

    const target = event.target;
    if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) return;

    triggerSpringFlip(180);
  });

  flipButton.addEventListener("click", () => {
    triggerSpringFlip(180);
  });

  if (copyButton) {
    const defaultCopyText = copyLabel?.textContent?.trim() || "Copy Email";

    copyButton.addEventListener("click", async (event: MouseEvent) => {
      event.stopPropagation();
      const email = copyButton.dataset.copyEmail;
      if (!email) return;

      const copied = await copyTextWithFallback(email);
      copyButton.focus();

      if (copyTimerId !== 0) {
        window.clearTimeout(copyTimerId);
      }

      if (copied) {
        copyButton.dataset.copied = "true";
        if (copyLabel) {
          copyLabel.textContent = "Copied";
        }
        if (copyStatus) {
          copyStatus.textContent = `Copied ${email} to clipboard.`;
        }
      } else {
        copyButton.dataset.copied = "false";
        if (copyLabel) {
          copyLabel.textContent = "Copy unavailable";
        }
        if (copyStatus) {
          copyStatus.textContent = `Clipboard unavailable. Email address: ${email}`;
        }
      }

      copyTimerId = window.setTimeout(() => {
        copyTimerId = 0;
        delete copyButton.dataset.copied;
        if (copyLabel) {
          copyLabel.textContent = defaultCopyText;
        }
      }, COPY_RESET_MS);
    });
  }

  motionQuery.addEventListener("change", syncReducedMotion);

  syncReducedMotion();
  applyFlipState(flipped, false);
  root.dataset.cardState = "ready";
}

export function mountBusinessCards(): void {
  const roots = document.querySelectorAll<HTMLElement>("[data-business-card]");
  for (const root of roots) {
    initBusinessCard(root);
  }
}
