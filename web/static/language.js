// On an English address, before the page draws, goes to the same page in the visitor's language
// (docs/plan.md, Translations from day one): the one the language picker saved, or the first in
// the browser's list padbench has, in the same script, so zh-CN gets zh-Hans, zh-TW zh-Hant and
// ja-JP ja.
// app.html loads it as a file, so the security policy needs no hash for it. src/lib/languages.test.ts
// holds its languages and addresses to Paraglide's.
{
  const languages = ['en', 'zh-Hans', 'zh-Hant', 'ja'];
  const script = (/** @type {string} */ tag) => {
    try {
      const { language, script } = new Intl.Locale(tag).maximize();
      return `${language}-${script}`;
    } catch {
      return undefined;
    }
  };
  const ours = (/** @type {string} */ tag) =>
    languages.find((language) => language.toLowerCase() === tag.toLowerCase()) ??
    languages.find((language) => script(language) === script(tag));
  let saved = null;
  try {
    saved = localStorage.getItem('PARAGLIDE_LOCALE');
  } catch {
    // Storage can be blocked; the browser's list decides.
  }
  if (document.documentElement.lang === languages[0]) {
    const chosen = (saved && languages.includes(saved) ? [saved] : navigator.languages)
      .map(ours)
      .find(Boolean);
    if (chosen && chosen !== languages[0]) {
      const { pathname, search, hash } = location;
      try {
        // The page gone to learns no referrer, as padbench's pages send none: the tab keeps this
        // one for it, for what padbench.com records of the controllers it sees
        // (src/lib/input/seen.ts).
        if (document.referrer) sessionStorage.setItem('padbench-referrer', document.referrer);
      } catch {
        // Storage can be blocked; the page goes on without it.
      }
      location.replace(`/${chosen}${pathname === '/' ? '' : pathname}${search}${hash}`);
    }
  }
}
