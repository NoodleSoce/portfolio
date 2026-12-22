const MAX_TILT_DEG = 8;
const COPY_RESET_MS = 2200;

const INTERACTIVE_SELECTOR = "a, button, input, select, textarea, summary, [data-no-flip]";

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
  const tiltLayer = root.querySelector<HTMLElement>("[data-card-tilt]");
  const frontFace = root.querySelector<HTMLElement>('[data-card-face="front"]');
  const backFace = root.querySelector<HTMLElement>('[data-card-face="back"]');
  const flipButton = root.querySelector<HTMLButtonElement>("[data-card-flip]");
  const flipLabel = root.querySelector<HTMLElement>("[data-card-flip-label]");
  const sideLabel = root.querySelector<HTMLElement>("[data-card-side-label]");
  const flipStatus = root.querySelector<HTMLElement>("[data-flip-status]");
  const copyButton = root.querySelector<HTMLButtonElement>("[data-copy-email]");
  const copyLabel = root.querySelector<HTMLElement>("[data-copy-label]");
  const copyStatus = root.querySelector<HTMLElement>("[data-copy-status]");

  if (!stage || !tiltLayer || !frontFace || !backFace || !flipButton) return;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  let flipped = root.dataset.flipped === "true";
  let rafId = 0;
  let pendingX = 0.5;
  let pendingY = 0.5;
  let copyTimerId = 0;

  const resetTilt = (): void => {
    if (rafId !== 0) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    root.dataset.pointerActive = "false";
    tiltLayer.style.setProperty("--tilt-x", "0deg");
    tiltLayer.style.setProperty("--tilt-y", "0deg");
    tiltLayer.style.setProperty("--glare-x", "50%");
    tiltLayer.style.setProperty("--glare-y", "50%");
  };

  const syncReducedMotion = (): void => {
    reducedMotion = motionQuery.matches;
    root.dataset.reducedMotion = String(reducedMotion);
    if (reducedMotion) {
      resetTilt();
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
    if (sideLabel) {
      sideLabel.textContent = flipped ? "SIDE B · SPEC" : "SIDE A · CONTACT";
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

  const flushTiltFrame = (): void => {
    rafId = 0;
    if (reducedMotion) return;

    const normX = Math.max(-1, Math.min(1, (pendingX - 0.5) * 2));
    const normY = Math.max(-1, Math.min(1, (pendingY - 0.5) * 2));
    const tiltY = normX * MAX_TILT_DEG;
    const tiltX = -normY * MAX_TILT_DEG;
    const glareX = pendingX * 100;
    const glareY = pendingY * 100;

    tiltLayer.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
    tiltLayer.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
    tiltLayer.style.setProperty("--glare-x", `${glareX.toFixed(1)}%`);
    tiltLayer.style.setProperty("--glare-y", `${glareY.toFixed(1)}%`);
  };

  stage.addEventListener("pointermove", (event: PointerEvent) => {
    if (reducedMotion || event.pointerType === "touch") return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    pendingX = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    pendingY = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    root.dataset.pointerActive = "true";

    if (rafId === 0) {
      rafId = window.requestAnimationFrame(flushTiltFrame);
    }
  });

  stage.addEventListener("pointerleave", resetTilt);
  stage.addEventListener("pointercancel", resetTilt);

  stage.addEventListener("click", (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;

    const target = event.target;
    if (target instanceof Element && target.closest(INTERACTIVE_SELECTOR)) return;

    applyFlipState(!flipped, true);
  });

  flipButton.addEventListener("click", () => {
    applyFlipState(!flipped, true);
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
