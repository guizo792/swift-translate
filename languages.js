const LANGUAGES = {
  auto: "Detect Language",
  af: "Afrikaans",
  sq: "Albanian",
  am: "Amharic",
  ar: "Arabic",
  hy: "Armenian",
  az: "Azerbaijani",
  eu: "Basque",
  be: "Belarusian",
  bn: "Bengali",
  bs: "Bosnian",
  bg: "Bulgarian",
  ca: "Catalan",
  "zh-CN": "Chinese (Simplified)",
  "zh-TW": "Chinese (Traditional)",
  hr: "Croatian",
  cs: "Czech",
  da: "Danish",
  nl: "Dutch",
  en: "English",
  et: "Estonian",
  fi: "Finnish",
  fr: "French",
  gl: "Galician",
  ka: "Georgian",
  de: "German",
  el: "Greek",
  gu: "Gujarati",
  he: "Hebrew",
  hi: "Hindi",
  hu: "Hungarian",
  is: "Icelandic",
  id: "Indonesian",
  it: "Italian",
  ja: "Japanese",
  kn: "Kannada",
  kk: "Kazakh",
  km: "Khmer",
  ko: "Korean",
  lo: "Lao",
  lv: "Latvian",
  lt: "Lithuanian",
  mk: "Macedonian",
  ms: "Malay",
  ml: "Malayalam",
  mr: "Marathi",
  mn: "Mongolian",
  my: "Myanmar (Burmese)",
  ne: "Nepali",
  no: "Norwegian",
  ps: "Pashto",
  fa: "Persian",
  pl: "Polish",
  pt: "Portuguese",
  pa: "Punjabi",
  ro: "Romanian",
  ru: "Russian",
  sr: "Serbian",
  si: "Sinhala",
  sk: "Slovak",
  sl: "Slovenian",
  es: "Spanish",
  sw: "Swahili",
  sv: "Swedish",
  ta: "Tamil",
  te: "Telugu",
  th: "Thai",
  tr: "Turkish",
  uk: "Ukrainian",
  ur: "Urdu",
  uz: "Uzbek",
  vi: "Vietnamese",
};

// The language to translate into for someone who has not picked one: the browser's, if we list it
function defaultTarget(uiLanguage) {
  const [base, region] = String(uiLanguage).split("-");
  if (base === "zh") return region === "TW" || region === "HK" ? "zh-TW" : "zh-CN";
  const code = { nb: "no", iw: "he" }[base] || base;
  return code !== "auto" && Object.hasOwn(LANGUAGES, code) ? code : "en";
}

// The languages after the swap button: the old target becomes the source, and the old source (with "Detect
// Language", the one Google detected) the target. Null when there is nothing to swap to: the source is unknown,
// or is already the target.
function swapLanguages(sl, tl, detected) {
  const source = sl === "auto" ? ({ iw: "he" }[detected] || detected) : sl;
  if (!source || source === "auto" || source === tl || !Object.hasOwn(LANGUAGES, source)) return null;
  return { sl: tl, tl: source };
}

// The source language a popup opens with. A stored pair like French to French (left by older versions'
// swap button) would only give back the text it was given.
function startingSource(sl, tl) {
  return sl === tl ? "auto" : sl;
}

// A language's name in the interface language. English keeps the names listed above.
function languageName(code, ui) {
  if (ui.startsWith("en")) return LANGUAGES[code];
  try {
    const tag = { "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" }[code] || code;
    const name = new Intl.DisplayNames([ui], { type: "language", fallback: "none" }).of(tag);
    return name ? name.charAt(0).toLocaleUpperCase(ui) + name.slice(1) : LANGUAGES[code];
  } catch {
    return LANGUAGES[code];
  }
}

// For searching: lower case, without Latin accents or Arabic hamza and vowel marks, so "francais" finds "Français"
function foldName(text) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\u064b-\u0655]/g, "").normalize("NFC");
}

// What a search is matched against: the name shown and the English one. Arabic names all begin with "ال"
// ("the"), which people leave out, so each is also listed without it.
function searchNames(shown, english) {
  return [shown, english].map(foldName).flatMap((name) => (name.startsWith("ال") ? [name, name.slice(2)] : [name]));
}
