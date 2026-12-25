await new Promise(loadUi);
localizePage();
const input = document.getElementById("lang");
const list = document.getElementById("list");
const icon = document.getElementById("icon");
const ui = uiLanguage();
const collator = new Intl.Collator(ui);
const languages = Object.keys(LANGUAGES)
  .filter((code) => code !== "auto")
  .map((code) => [code, languageName(code, ui)])
  .sort((a, b) => collator.compare(a[1], b[1]));
// What text is translated into follows the browser, not the interface language
const fallback = defaultTarget(chrome.i18n.getUILanguage());
let current = fallback;
let shown = [];
let active = 0;

// Names that start with the typed text come first, then names that contain it
function matches(query) {
  const q = foldName(query.trim());
  if (!q) return languages;
  const starts = [], contains = [];
  for (const entry of languages) {
    const names = searchNames(entry[1], LANGUAGES[entry[0]]); // the name shown, and the English one
    if (names.some((name) => name.startsWith(q)) || entry[0].toLowerCase() === q) starts.push(entry);
    else if (names.some((name) => name.includes(q))) contains.push(entry);
  }
  return [...starts, ...contains];
}

function render(query = "") {
  shown = matches(query);
  active = Math.max(0, shown.findIndex(([code]) => code === current));
  if (query.trim()) active = 0;
  list.replaceChildren();
  if (!shown.length) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = t("noLanguageFound");
    list.append(li);
  }
  shown.forEach(([code, name], i) => {
    const li = document.createElement("li");
    li.textContent = name;
    if (i === active) li.className = "active";
    // mousedown, so the input doesn't lose focus (and close the list) first
    li.onmousedown = (e) => { e.preventDefault(); choose(code); };
    list.append(li);
  });
  list.hidden = false;
  list.querySelector(".active")?.scrollIntoView({ block: "nearest" });
}

function setActive(i) {
  list.children[active]?.classList.remove("active");
  active = i;
  list.children[active].classList.add("active");
  list.children[active].scrollIntoView({ block: "nearest" });
}

function choose(code) {
  current = code;
  chrome.storage.sync.set({ targetLang: code });
  input.value = languageName(code, ui);
  list.hidden = true;
  input.blur();
}

input.onfocus = () => { input.select(); render(); };
input.onblur = () => { list.hidden = true; input.value = languageName(current, ui); };
input.oninput = () => render(input.value);
input.onkeydown = (e) => {
  if (e.key === "ArrowDown" && shown.length) { e.preventDefault(); setActive((active + 1) % shown.length); }
  else if (e.key === "ArrowUp" && shown.length) { e.preventDefault(); setActive((active - 1 + shown.length) % shown.length); }
  else if (e.key === "Enter" && shown[active]) { e.preventDefault(); choose(shown[active][0]); }
  else if (e.key === "Escape") { e.stopPropagation(); input.blur(); }
};

chrome.storage.sync.get(
  { targetLang: fallback, showIcon: true, theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" },
  (data) => {
    current = LANGUAGES[data.targetLang] ? data.targetLang : fallback;
    input.value = languageName(current, ui);
    icon.checked = data.showIcon;
    document.documentElement.dataset.theme = data.theme;
  },
);

icon.onchange = () => chrome.storage.sync.set({ showIcon: icon.checked });
// Links in a popup open in a new tab, then the popup should close
document.getElementById("vocab").addEventListener("click", () => setTimeout(close, 50));

// How many words are saved
chrome.storage.local.get({ vocab: [] }, ({ vocab }) => {
  document.getElementById("count").textContent = vocab.length ? String(vocab.length) : "";
});
