type WorkFilter = "all" | "project" | "lab";
type WorkView = "pills" | "grid";

const FILTER_LABELS: Readonly<Record<WorkFilter, string>> = {
  all: "all builds and labs",
  project: "projects only",
  lab: "interactive labs only",
};

function isWorkFilter(value: string | undefined): value is WorkFilter {
  return value === "all" || value === "project" || value === "lab";
}

function isWorkView(value: string | undefined): value is WorkView {
  return value === "pills" || value === "grid";
}

function initWorkSelector(root: HTMLElement): void {
  if (root.dataset.wsBound === "true") return;
  root.dataset.wsBound = "true";

  const filterButtons = Array.from(
    root.querySelectorAll<HTMLButtonElement>("[data-ws-filter-btn]"),
  );
  const viewButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-ws-view-btn]"));
  const itemButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-ws-item]"));
  const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-ws-panel]"));
  const spotlightCol = root.querySelector<HTMLElement>("[data-ws-spotlight]");
  const previewBar = root.querySelector<HTMLElement>("[data-ws-preview-bar]");
  const previewSerial = root.querySelector<HTMLElement>("[data-ws-preview-serial]");
  const previewKind = root.querySelector<HTMLElement>("[data-ws-preview-kind]");
  const previewStatus = root.querySelector<HTMLElement>("[data-ws-preview-status]");
  const previewTitle = root.querySelector<HTMLElement>("[data-ws-preview-title]");
  const previewSummary = root.querySelector<HTMLElement>("[data-ws-preview-summary]");
  const previewHighlight = root.querySelector<HTMLElement>("[data-ws-preview-highlight]");
  const previewOpenBtn = root.querySelector<HTMLButtonElement>("[data-ws-preview-open]");
  const statusRegion = root.querySelector<HTMLElement>("[data-ws-live-status]");

  if (itemButtons.length === 0 || !spotlightCol) return;

  const itemById = new Map<string, HTMLButtonElement>();
  const rowById = new Map<string, HTMLElement>();
  for (const btn of itemButtons) {
    const id = btn.dataset.wsItem;
    if (!id) continue;
    itemById.set(id, btn);
    const row = btn.closest<HTMLElement>("[data-ws-row]");
    if (row) rowById.set(id, row);
  }

  const panelById = new Map<string, HTMLElement>();
  for (const panel of panels) {
    const id = panel.dataset.wsPanel;
    if (id) panelById.set(id, panel);
  }

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const desktopQuery = window.matchMedia("(min-width: 64rem)");

  let reducedMotion = motionQuery.matches;
  let activeFilter: WorkFilter = "all";
  let activeView: WorkView = "pills";
  let selectedId: string | null = null;
  let previewId: string | null = itemButtons[0]?.dataset.wsItem ?? null;
  let lastTriggerId: string | null = null;

  const announce = (message: string): void => {
    if (statusRegion) {
      statusRegion.textContent = message;
    }
  };

  const getItemRow = (button: HTMLButtonElement): HTMLElement => {
    const id = button.dataset.wsItem;
    return (id ? rowById.get(id) : undefined) ?? button;
  };

  const getVisibleItems = (): HTMLButtonElement[] =>
    itemButtons.filter((button) => !getItemRow(button).hidden);

  const applyPreviewItem = (button: HTMLButtonElement | undefined): void => {
    if (!button || !previewBar) return;
    const id = button.dataset.wsItem ?? null;
    previewId = id;

    const inlineAccent = getItemRow(button).getAttribute("style");
    if (inlineAccent) {
      previewBar.setAttribute("style", inlineAccent);
    }
    previewBar.dataset.wsDomain = button.dataset.wsDomain ?? "";
    previewBar.dataset.wsPreviewId = id ?? "";

    if (previewSerial) previewSerial.textContent = button.dataset.wsSerial ?? "";
    if (previewKind) previewKind.textContent = button.dataset.wsKind ?? "";
    if (previewStatus) previewStatus.textContent = button.dataset.wsStatus ?? "";
    if (previewTitle) previewTitle.textContent = button.dataset.wsTitle ?? "";
    if (previewSummary) previewSummary.textContent = button.dataset.wsSummary ?? "";
    if (previewHighlight) previewHighlight.textContent = button.dataset.wsHighlight ?? "";
  };

  const syncReducedMotion = (): void => {
    reducedMotion = motionQuery.matches;
    root.dataset.reducedMotion = String(reducedMotion);
  };

  const syncDom = (announcement?: string): void => {
    for (const button of itemButtons) {
      const category = button.dataset.wsCategory;
      const isHidden = activeFilter !== "all" && category !== activeFilter;
      getItemRow(button).hidden = isHidden;
      button.hidden = isHidden;
    }

    if (selectedId !== null) {
      const activeButton = itemById.get(selectedId);
      if (!activeButton || activeButton.hidden) {
        selectedId = null;
      }
    }

    const isSelected = selectedId !== null;
    root.dataset.wsFilter = activeFilter;
    root.dataset.wsView = activeView;
    root.dataset.wsState = isSelected ? "selected" : "list";
    root.dataset.wsSelected = selectedId ?? "";

    for (const button of filterButtons) {
      const isCurrent = button.dataset.wsFilterBtn === activeFilter;
      button.setAttribute("aria-pressed", String(isCurrent));
      button.dataset.active = String(isCurrent);
    }

    for (const button of viewButtons) {
      const isCurrent = button.dataset.wsViewBtn === activeView;
      button.setAttribute("aria-pressed", String(isCurrent));
      button.dataset.active = String(isCurrent);
    }

    for (const button of itemButtons) {
      const isActive = button.dataset.wsItem === selectedId;
      button.setAttribute("aria-pressed", String(isActive));
      button.dataset.active = String(isActive);
      getItemRow(button).dataset.active = String(isActive);
    }

    spotlightCol.inert = !isSelected;
    if (isSelected) {
      spotlightCol.removeAttribute("aria-hidden");
    } else {
      spotlightCol.setAttribute("aria-hidden", "true");
    }

    for (const panel of panels) {
      const isCurrent = panel.dataset.wsPanel === selectedId;
      panel.hidden = !isCurrent;
      panel.dataset.active = String(isCurrent);
    }

    if (previewBar) {
      const showPreview = !isSelected && activeView === "grid";
      previewBar.hidden = !showPreview;
      if (showPreview) {
        const visible = getVisibleItems();
        const currentPreviewBtn = previewId ? itemById.get(previewId) : undefined;
        const target =
          currentPreviewBtn && !currentPreviewBtn.hidden ? currentPreviewBtn : visible[0];
        applyPreviewItem(target);
      }
    }

    if (announcement) {
      announce(announcement);
    }
  };

  const focusActiveBackButton = (): void => {
    if (!selectedId) return;
    const panel = panelById.get(selectedId);
    const backBtn = panel?.querySelector<HTMLButtonElement>("[data-ws-back]");
    backBtn?.focus({ preventScroll: true });
  };

  const selectItem = (id: string): void => {
    const button = itemById.get(id);
    if (!button || button.hidden) return;

    selectedId = id;
    lastTriggerId = id;
    const serial = button.dataset.wsSerial ?? "";
    const title = button.dataset.wsTitle ?? "";
    syncDom(`Inspecting unit ${serial}: ${title}.`);

    if (!desktopQuery.matches) {
      focusActiveBackButton();
      root.scrollIntoView({
        block: "nearest",
        behavior: reducedMotion ? "auto" : "smooth",
      });
    }
  };

  const collapseToList = (restoreFocus: boolean): void => {
    if (selectedId === null) return;
    const focusTargetId = lastTriggerId ?? selectedId;
    selectedId = null;
    syncDom("Returned to full work list.");

    if (restoreFocus) {
      const visible = getVisibleItems();
      const target = itemById.get(focusTargetId);
      const focusable = target && !target.hidden ? target : visible[0];
      focusable?.focus({ preventScroll: true });
    }
  };

  for (const button of filterButtons) {
    button.addEventListener("click", () => {
      const next = button.dataset.wsFilterBtn;
      if (!isWorkFilter(next) || next === activeFilter) return;
      activeFilter = next;
      const visibleCount = itemButtons.filter(
        (item) => activeFilter === "all" || item.dataset.wsCategory === activeFilter,
      ).length;
      syncDom(`Showing ${FILTER_LABELS[activeFilter]} (${visibleCount}).`);
    });
  }

  for (const button of viewButtons) {
    button.addEventListener("click", () => {
      const next = button.dataset.wsViewBtn;
      if (!isWorkView(next)) return;
      const wasSelected = selectedId !== null;
      if (!wasSelected && next === activeView) return;
      const changedView = next !== activeView;
      activeView = next;
      if (wasSelected) {
        selectedId = null;
      }
      syncDom(
        changedView
          ? `Switched work list layout to ${activeView} view.`
          : `Returned to full work list in ${activeView} view.`,
      );
    });
  }

  for (const button of itemButtons) {
    const id = button.dataset.wsItem;
    if (!id) continue;

    button.addEventListener("click", () => {
      selectItem(id);
    });

    getItemRow(button).addEventListener("pointerenter", () => {
      if (selectedId === null && activeView === "grid") {
        applyPreviewItem(button);
      }
    });

    button.addEventListener("focus", () => {
      if (selectedId === null && activeView === "grid") {
        applyPreviewItem(button);
      }
    });

    button.addEventListener("keydown", (event: KeyboardEvent) => {
      const visible = getVisibleItems();
      const index = visible.indexOf(button);
      if (index === -1 || visible.length === 0) return;

      const isGridList = selectedId === null && activeView === "grid";
      let nextIndex: number | null = null;

      if (event.key === "ArrowDown" || (isGridList && event.key === "ArrowRight")) {
        nextIndex = (index + 1) % visible.length;
      } else if (event.key === "ArrowUp" || (isGridList && event.key === "ArrowLeft")) {
        nextIndex = (index - 1 + visible.length) % visible.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = visible.length - 1;
      }

      if (nextIndex !== null) {
        event.preventDefault();
        visible[nextIndex]?.focus();
      }
    });
  }

  for (const panel of panels) {
    const backBtn = panel.querySelector<HTMLButtonElement>("[data-ws-back]");
    backBtn?.addEventListener("click", () => {
      collapseToList(true);
    });
  }

  previewOpenBtn?.addEventListener("click", () => {
    if (previewId) {
      selectItem(previewId);
    }
  });

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape" || selectedId === null) return;
    const activeEl = document.activeElement;
    const focusInsideSelector = activeEl !== null && root.contains(activeEl);
    const focusOnBody = activeEl === null || activeEl === document.body;
    if (!focusInsideSelector && !focusOnBody) return;

    event.preventDefault();
    collapseToList(true);
  });

  motionQuery.addEventListener("change", syncReducedMotion);

  desktopQuery.addEventListener("change", () => {
    if (selectedId !== null && !desktopQuery.matches) {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLElement && activeEl.hasAttribute("data-ws-item")) {
        focusActiveBackButton();
      }
    }
  });

  syncReducedMotion();
  applyPreviewItem(itemButtons[0]);
  syncDom();
  root.dataset.wsReady = "true";
}

export function mountWorkSelectors(): void {
  const roots = document.querySelectorAll<HTMLElement>("[data-work-selector]");
  for (const root of roots) {
    initWorkSelector(root);
  }
}
