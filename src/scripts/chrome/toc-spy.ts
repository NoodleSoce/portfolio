function parseCssLengthPx(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return null;
  if (value.endsWith("rem")) {
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    return parsed * (Number.isFinite(rootFontSize) && rootFontSize > 0 ? rootFontSize : 16);
  }
  return parsed;
}

function measureNavHeightPx(): number {
  const header = document.querySelector("header");
  if (header instanceof HTMLElement) {
    const height = header.getBoundingClientRect().height;
    if (height > 0) return Math.ceil(height);
  }
  const token = getComputedStyle(document.documentElement).getPropertyValue("--nav-height");
  const parsed = parseCssLengthPx(token);
  return parsed !== null && parsed > 0 ? Math.ceil(parsed) : 60;
}

function setActiveHeading(links: readonly HTMLAnchorElement[], slug: string): void {
  for (const link of links) {
    const href = link.getAttribute("href");
    if (href === `#${slug}`) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }
}

export function initTocSpy(): void {
  if (typeof IntersectionObserver === "undefined") return;

  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[data-toc-link]"));
  if (links.length === 0) return;

  const slugSet = new Set<string>();
  const headings: HTMLElement[] = [];

  for (const link of links) {
    if (link.dataset.tocBound === "true") continue;
    link.dataset.tocBound = "true";

    const href = link.getAttribute("href");
    if (!href?.startsWith("#")) continue;

    const slug = href.slice(1);
    if (!slug || slugSet.has(slug)) continue;

    const heading = document.getElementById(slug);
    if (!heading) continue;

    slugSet.add(slug);
    headings.push(heading);
  }

  if (headings.length === 0) return;

  const firstHeading = headings[0];
  if (firstHeading) {
    setActiveHeading(links, firstHeading.id);
  }

  const visibleIds = new Set<string>();
  let currentOffset = measureNavHeightPx() + 20;
  let observer: IntersectionObserver | null = null;

  const updateFromViewport = (): void => {
    for (const heading of headings) {
      if (visibleIds.has(heading.id)) {
        setActiveHeading(links, heading.id);
        return;
      }
    }

    const thresholdTop = currentOffset + 40;
    let lastPassed = headings[0];
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= thresholdTop) {
        lastPassed = heading;
      } else {
        break;
      }
    }

    if (lastPassed) {
      setActiveHeading(links, lastPassed.id);
    }
  };

  const connectObserver = (): void => {
    observer?.disconnect();
    visibleIds.clear();
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.id;
          if (!id) continue;
          if (entry.isIntersecting) {
            visibleIds.add(id);
          } else {
            visibleIds.delete(id);
          }
        }
        updateFromViewport();
      },
      {
        rootMargin: `-${currentOffset}px 0px -65% 0px`,
        threshold: [0, 1],
      },
    );

    for (const heading of headings) {
      observer.observe(heading);
    }
  };

  connectObserver();

  let resizeRafId: number | null = null;
  const handleResize = (): void => {
    if (resizeRafId !== null) return;
    resizeRafId = window.requestAnimationFrame(() => {
      resizeRafId = null;
      const nextOffset = measureNavHeightPx() + 20;
      if (nextOffset !== currentOffset) {
        currentOffset = nextOffset;
        connectObserver();
      }
    });
  };

  window.addEventListener("resize", handleResize, { passive: true });
}
