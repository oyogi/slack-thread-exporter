/* Firefox supplies the catalogs; no network or locale-file fetching is needed. */
(() => {
  "use strict";
  if (globalThis.SlackExportI18n) return;
  const api = globalThis.browser || globalThis.chrome;
  const values = substitutions => (Array.isArray(substitutions) ? substitutions : [substitutions]).map(value => String(value ?? ""));

  function t(key, fallbackEnglish, substitutions = []) {
    const strings = values(substitutions);
    try {
      const translated = api?.i18n?.getMessage(key, strings);
      if (translated) return translated;
    } catch (_) { /* Standalone tests and missing messages use the literal fallback. */ }
    return String(fallbackEnglish ?? key).replace(/\$(\d+)/g, (match, index) => strings[Number(index) - 1] ?? match);
  }

  function localize(root) {
    const attributes = { "data-i18n": null, "data-i18n-title": "title", "data-i18n-aria-label": "aria-label", "data-i18n-placeholder": "placeholder" };
    const selector = Object.keys(attributes).map(name => `[${name}]`).join(",");
    const nodes = [...(root.querySelectorAll?.(selector) || [])];
    if (root.matches?.(selector)) nodes.unshift(root);
    for (const node of nodes) {
      for (const [marker, attribute] of Object.entries(attributes)) {
        const key = node.getAttribute(marker);
        if (!key) continue;
        const fallback = attribute ? node.getAttribute(attribute) || "" : node.textContent;
        const translated = t(key, fallback);
        if (attribute) node.setAttribute(attribute, translated);
        else node.textContent = translated;
      }
    }
  }

  let language = "en";
  try { language = api?.i18n?.getUILanguage?.() || "en"; } catch (_) { /* English fallback. */ }
  globalThis.SlackExportI18n = Object.freeze({ t, localize, language });
})();
