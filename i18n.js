// The interface language picked in the toolbar popup, with its text: { lang, messages }. Without one, the
// interface is in the browser's language. chrome.i18n can't be switched, so the picked text is kept in storage.
let pickedUi = null;

// Call before drawing anything that uses t() or uiLanguage()
function loadUi(done) {
  chrome.storage.local.get("ui", ({ ui }) => {
    pickedUi = ui || null;
    done();
  });
}

function uiLanguage() {
  return pickedUi ? pickedUi.lang : chrome.i18n.getUILanguage();
}

// The interface text, from _locales
function t(key, ...substitutions) {
  const picked = pickedUi?.messages[key]?.message;
  if (!picked) return chrome.i18n.getMessage(key, substitutions);
  return picked.replace(/\$(\d)/g, (_, n) => substitutions[n - 1] ?? "");
}

// Fills in the extension's own pages: <span data-i18n="key">, data-i18n-placeholder and data-i18n-title
function localizePage() {
  document.documentElement.lang = uiLanguage();
  // Says which way the shown language reads. (@@bidi_dir follows the browser, even when the text falls back to English.)
  document.documentElement.dir = t("textDirection");
  for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) node.placeholder = t(node.dataset.i18nPlaceholder);
  for (const node of document.querySelectorAll("[data-i18n-title]")) node.title = t(node.dataset.i18nTitle);
}
