// A canvas does not see CSS, so whatever draws on one reads the tokens' colours here, resolved
// from light-dark() and color-mix() to plain colours, and reads them again when the mode changes
// (docs/plan.md, Mode and skins).

/** Each token's colour as it resolves at `where`. */
export function resolveColours<T extends string>(
  where: Element,
  tokens: readonly T[]
): Record<T, string> {
  const probe = document.createElement('span');
  probe.style.display = 'none';
  where.append(probe);
  const colours = {} as Record<T, string>;
  for (const token of tokens) {
    probe.style.color = `var(${token})`;
    colours[token] = getComputedStyle(probe).color;
  }
  probe.remove();
  return colours;
}

/** Calls `changed` whenever the mode may have changed the colours: the system's scheme, or the
 * mode or skin chosen on the page. Returns what stops it. */
export function onColoursChange(changed: () => void): () => void {
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  scheme.addEventListener('change', changed);
  const observer = new MutationObserver(changed);
  observer.observe(document.documentElement, { attributeFilter: ['data-mode', 'data-skin'] });
  return () => {
    scheme.removeEventListener('change', changed);
    observer.disconnect();
  };
}
