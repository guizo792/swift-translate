// The interface text, from _locales, in the browser's language
function t(key, ...substitutions) {
  return chrome.i18n.getMessage(key, substitutions);
}

// Fills in the extension's own pages: <span data-i18n="key">, data-i18n-placeholder and data-i18n-title
function localizePage() {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  // Says which way the shown language reads. (@@bidi_dir follows the browser, even when the text falls back to English.)
  document.documentElement.dir = t("textDirection");
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.placeholder = t(node.dataset.i18nPlaceholder);
  for (const node of document.querySelectorAll("[data-i18n-title]")) node.title = t(node.dataset.i18nTitle);
}
