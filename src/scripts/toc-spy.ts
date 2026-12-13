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

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const firstHeading = headings[0];
  if (firstHeading) {
    setActiveHeading(links, firstHeading.id);
  }
  if (prefersReducedMotion) return;

  const visibleIds = new Set<string>();

  const updateFromViewport = (): void => {
    for (const heading of headings) {
      if (visibleIds.has(heading.id)) {
        setActiveHeading(links, heading.id);
        return;
      }
    }

    let lastPassed = headings[0];
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= 120) {
        lastPassed = heading;
      } else {
        break;
      }
    }

    if (lastPassed) {
      setActiveHeading(links, lastPassed.id);
    }
  };

  const observer = new IntersectionObserver(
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
      rootMargin: "-80px 0px -65% 0px",
      threshold: [0, 1],
    },
  );

  for (const heading of headings) {
    observer.observe(heading);
  }
}
