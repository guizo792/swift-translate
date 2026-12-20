# Multi-language support: implementation plan

**Goal:** Swift Translate's own interface in French, Spanish, Simplified Chinese and Japanese (step 1, version 1.4.0), then Arabic with a right-to-left layout (step 2, version 1.5.0). New users translate into their browser's language by default.

**Approach:** the browser's built-in localization (`_locales/<code>/messages.json` and `chrome.i18n`), English as the fallback. It works in Chrome and Firefox and lets both stores show a listing per language.

**Rejected:** a language setting inside the extension. It would let someone choose an interface language different from the browser's, but needs its own loader, a new setting, and separate handling for the right-click menu and store listing.

**Stack:** plain JavaScript, no new dependencies. Unit tests with `node --test`; browser checks with the existing `store/launch.mjs`.

## Rules for every task

- The English interface reads exactly as it does today.
- The name "Swift Translate" is never translated.
- Each language's `extDescription` is at most 132 characters.
- Translated text goes in through `textContent`, `title`, `placeholder` or `aria-label`, never `innerHTML`.
- Users who already have a translation language, or have been translating into English by default, keep it.
- Console warnings and CSV column headers stay in English.
- Translations are drafts until a native speaker has proofread them. Do not release a language that has not been checked.
- Start from `main` after pull request 1 is merged, on a branch `feat/multi-language` (step 2: `feat/arabic`).

## Review focus

1. Browser language with a region or an old code (`fr-CA`, `zh-TW`, `zh-HK`, `nb`, `iw`): maps to a listed language, never to a blank picker (test in Task 1).
2. Existing user who never picked a language, on a French browser: still gets English after updating (test in Task 1).
3. Chinese or Japanese interface on a page in the other language: the popup uses the interface language's character shapes, so it sets its own `lang` (check in Task 3).
4. Extension updated while a tab is open with the popup showing: toggling the theme must not blank the labels or throw (manual check in Task 7).
5. Typing a language name without accents (`francais`, `espanol`) or in English while the interface is French: still finds it (test in Task 4).

## Files

| File | Change |
|---|---|
| `_locales/{en,fr,es,zh_CN,ja,ar}/messages.json` | New: all interface text |
| `i18n.js` | New: `t()` and filling of HTML pages |
| `languages.js` | Add `defaultTarget`, `languageName`, `foldName` |
| `content.js`, `popup.html`, `popup.js`, `vocab.html`, `vocab.js`, `background.js` | Use the above |
| `manifest.json` | `default_locale`, translated description, load `i18n.js` |
| `firefox/build.mjs` | Copy `_locales` and `i18n.js` |
| `store/launch.mjs` | `lang` option |
| `tests/i18n.test.mjs`, `store/i18n-check.mjs` | New tests |

---

# Step 1: French, Spanish, Chinese, Japanese (1.4.0)

## Task 1: Default translation language follows the browser

**Files:** `languages.js`, `content.js`, `popup.js`, `background.js`, `tests/i18n.test.mjs`

**Produces:** `defaultTarget(uiLanguage: string): string`, a key of `LANGUAGES`, never `"auto"`.

- [ ] Write the failing tests. Load `languages.js` with `vm` (it is a classic script, not a module):

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const load = (names) => vm.runInNewContext(
  fs.readFileSync(new URL('../languages.js', import.meta.url), 'utf8') + `;({${names}})`, { Intl });

test('defaultTarget', () => {
  const { defaultTarget } = load('defaultTarget');
  const cases = { 'fr': 'fr', 'fr-CA': 'fr', 'es-419': 'es', 'ja': 'ja', 'zh': 'zh-CN', 'zh-CN': 'zh-CN',
    'zh-TW': 'zh-TW', 'zh-HK': 'zh-TW', 'nb': 'no', 'iw': 'he', 'xx': 'en', '': 'en' };
  for (const [ui, want] of Object.entries(cases)) assert.equal(defaultTarget(ui), want, ui);
});
```

- [ ] Run `node --test tests/`. Expected: FAIL, `defaultTarget is not defined`.
- [ ] Implement `defaultTarget` in `languages.js`.
- [ ] Use `defaultTarget(chrome.i18n.getUILanguage())` in place of the `"en"` defaults: `startTranslation` and the swap button's fallback in `content.js`; the initial value and storage default in `popup.js`.
- [ ] In `background.js`, on `onInstalled` with `reason === "update"`, if `storage.sync` has no `targetLang`, store `"en"`. This keeps existing users where they are.
- [ ] Add a test in the same file that runs `background.js` in `vm` with a stub `chrome`, fires `onInstalled`, and asserts: `update` with empty storage writes `{ targetLang: "en" }`; `update` with `targetLang: "de"` writes nothing; `install` writes nothing.
- [ ] Run `node --test tests/`. Expected: PASS.
- [ ] Commit: `Translate into the browser's language by default`

## Task 2: Localization base and English text

**Files:** `_locales/en/messages.json`, `i18n.js`, `manifest.json`, `background.js`, `firefox/build.mjs`, `tests/i18n.test.mjs`

**Produces:** `t(key: string, ...substitutions: string[]): string` and `localizePage(): void`. `localizePage` fills `[data-i18n]` (text), `[data-i18n-placeholder]`, `[data-i18n-title]`, and sets `<html lang>` to the UI language.

- [ ] Write the failing test: every key in the table exists in `en` with that exact message, and every other `_locales` folder has the same keys and the same `$1` placeholders as `en`.
- [ ] Run `node --test tests/`. Expected: FAIL, no `_locales/en/messages.json`.
- [ ] Create `_locales/en/messages.json` with:

| Key | English |
|---|---|
| `extDescription` | Select text on any page to translate it instantly, with meanings, examples, voice, 80+ languages and a saved-words list. |
| `menuTranslate` | Translate Selection |
| `translate` | Translate |
| `tagline` | Select. Translate. Listen. |
| `translateInto` | Translate into |
| `searchLanguages` | Search languages |
| `noLanguageFound` | No language found |
| `recent` | Recent |
| `allLanguages` | All languages |
| `detectLanguage` | Detect Language |
| `selectionIcon` | Selection icon |
| `selectionIconHint` | Off: right-click a selection and choose Translate Selection |
| `editText` | Edit text |
| `speak` | Speak |
| `copy` | Copy |
| `saveWord` | Save to vocabulary |
| `removeWord` | Remove from vocabulary |
| `seeDictionary` | See dictionary |
| `hideDictionary` | Hide dictionary |
| `similarWords` | Similar: $1 |
| `rateLimited` | Google is limiting requests right now. Try again in about 30 seconds. |
| `translateFailed` | Translation failed. Please try again. |
| `onDevice` | Translated on this device (Google was unavailable) |
| `voiceFailed` | Google voice failed ($1). Using this device's voice. |
| `savedWords` | Saved words |
| `savedCount` | $1 saved |
| `searchSaved` | Search words and translations |
| `exportCsv` | Export CSV |
| `remove` | Remove |
| `noMatches` | No saved words match your search. |
| `nothingSaved` | Nothing saved yet. Select a word on any page, translate it, and click the star. |

- [ ] Create `i18n.js`. In `manifest.json`: `"default_locale": "en"`, `"description": "__MSG_extDescription__"`, content scripts `["languages.js", "i18n.js", "content.js"]`.
- [ ] Context menu title in `background.js`: `chrome.i18n.getMessage("menuTranslate")`.
- [ ] Add `_locales` and `i18n.js` to `FILES` in `firefox/build.mjs`.
- [ ] Run `node --test tests/` (PASS), then `cd firefox && npm run build && npm run lint` (0 errors).
- [ ] Commit: `Move the interface text into locale files`

## Task 3: Use the messages everywhere

**Files:** `content.js`, `popup.html`, `popup.js`, `vocab.html`, `vocab.js`, `store/launch.mjs`, `store/i18n-check.mjs`

**Consumes:** `t`, `localizePage`. **Produces:** `launch({ lang })`, which passes `--lang=<lang>` to the browser.

- [ ] Add the `lang` option. Write `store/i18n-check.mjs`: for `lang` given on the command line, open `popup.html` and `vocab.html`, translate a selection on a local page served with `context.route`, and fail if any English message from `en` (other than identical ones in the target language) is visible or in a `title`/`placeholder`. Also assert the popup's `.gt-box` has `lang` equal to the UI language and `#res` has `lang` equal to the target language. Save a screenshot of each surface. So the run never calls Google (and cannot be rate limited), replace `fetch` inside the service worker with `worker.evaluate`, returning a fixed translation and dictionary.
- [ ] Run `node store/i18n-check.mjs en`. Expected: FAIL on the missing `lang` attributes.
- [ ] Replace every literal in the table with `t()` or `data-i18n*`. Load `i18n.js` in both HTML pages before their scripts. Set `lang` on `.gt-box`, `.lang-panel` and `#res`. `vocab.js` uses the UI language for `toLocaleDateString` and `Intl.DisplayNames`.
- [ ] Run the check for `en`. Expected: PASS, and the screenshots look the same as before.
- [ ] Commit: `Show the interface through the locale files`

## Task 4: Language names in the user's language

**Files:** `languages.js`, `content.js`, `popup.js`, `tests/i18n.test.mjs`

**Produces:** `languageName(code: string, ui: string): string` and `foldName(text: string): string` (lower case, Latin accents removed).

- [ ] Write the failing tests:

```js
test('languageName and foldName', () => {
  const { languageName, foldName, LANGUAGES } = load('languageName, foldName, LANGUAGES');
  for (const code of Object.keys(LANGUAGES).filter((c) => c !== 'auto'))
    assert.equal(languageName(code, 'en'), LANGUAGES[code]);          // English is unchanged
  assert.equal(foldName(languageName('de', 'fr')), 'allemand');
  assert.equal(foldName('Français'), 'francais');
  assert.equal(foldName('Español'), 'espanol');
  assert.notEqual(languageName('zh-CN', 'ja'), languageName('zh-TW', 'ja'));
});
```

- [ ] Run `node --test tests/`. Expected: FAIL.
- [ ] Implement. For `en` return `LANGUAGES[code]`. Otherwise use `Intl.DisplayNames`, asking for `zh-Hans` and `zh-Hant`, with the first letter capitalized and the English name as fallback. `auto` is `t("detectLanguage")`, handled by the callers.
- [ ] In both pickers, show localized names sorted with `Intl.Collator(ui)`. Search matches the localized name, the English name or the code, all through `foldName`, keeping each picker's current ranking.
- [ ] Add to `store/i18n-check.mjs`: with `lang=fr`, typing `german`, `allemand` and `francais` in each picker finds the expected language first.
- [ ] Run both. Expected: PASS.
- [ ] Commit: `Name languages in the user's own language`

## Task 5: Dictionary labels

**Files:** `background.js`

The dictionary's part-of-speech labels ("noun", "verb") come from Google, not from our files.

- [ ] In a browser, compare the translation request for `run` with and without `&hl=fr`. Wait if Google answers with its "Sorry" page (it did on 2026-12-19).
- [ ] If `hl` translates the labels, add `&hl=` with the UI language to the request, and check the translation and romanization are unchanged. If it does not, leave the request alone and note that labels stay English.
- [ ] Commit (if changed): `Ask for dictionary labels in the user's language`

## Task 6: French, Spanish, Chinese and Japanese

**Files:** `_locales/{fr,es,zh_CN,ja}/messages.json`, `store/description-{fr,es,zh_CN,ja}.md`

- [ ] Add a failing test: these four folders exist and each `extDescription` is at most 132 characters.
- [ ] Draft the four message files and four store descriptions from the English ones. Keep the wording short for buttons and labels.
- [ ] Run `node --test tests/`, then `node store/i18n-check.mjs <lang>` for each. Expected: PASS.
- [ ] Look at every screenshot: nothing cut off, wrapped badly or overlapping in the 320px toolbar popup and 460px translation popup.
- [ ] **Stop for proofreading.** Send each native speaker their message file, store text and screenshots. Apply corrections. A language with no reviewer is left out of this release.
- [ ] Commit: `Add French, Spanish, Chinese and Japanese`

## Task 7: Release 1.4.0

- [ ] Set `"version": "1.4.0"` in `manifest.json`.
- [ ] Build `dist/swift-translate-v1.4.0.zip` with the same files as 1.3.3 plus `i18n.js` and `_locales/`. Build Firefox with `cd firefox && npm run build && npm run lint && npx web-ext build -s build -a ../dist -n swift-translate-firefox-v1.4.0.zip`.
- [ ] Load each package by hand in Chrome and Firefox with the browser set to French. Check the popup, right-click menu and saved words. With the popup open on a page, reload the extension and toggle the theme: labels stay and the console shows no error.
- [ ] Commit: `Bump to 1.4.0`
- [ ] You upload both zips and paste each language's description in both stores.

---

# Step 2: Arabic and right-to-left (1.5.0)

## Task 8: Mirror the layout

**Files:** `content.js`, `popup.html`, `vocab.html`, `i18n.js`, `store/i18n-check.mjs`

Direction comes from the interface language, `chrome.i18n.getMessage("@@bidi_dir")`, never from the web page.

- [ ] Extend the check: with `lang=ar`, `popup.html`, `vocab.html`, `.gt-box` and `.lang-panel` have computed `direction: rtl`; with `lang=en` on a page with `<html dir="rtl">` they stay `ltr`; in both, the popup and panel are fully inside the window.
- [ ] Run for `ar`. Expected: FAIL.
- [ ] `localizePage` sets `<html dir>`. In `content.js`, `.gt-box` and `.lang-panel` take that direction in place of the fixed `ltr`.
- [ ] Replace left/right CSS with logical properties: `.logo-icon` and the header icon's inline margin, `#spk` `margin-right`, `.dict ol` `padding-left`, and in `popup.html` the search field's padding, its arrow's `right` and the switch knob's `left` (its `translateX` must be negated).
- [ ] Mirror the "Saved words" row arrow, and align the language panel to the button's right edge in RTL.
- [ ] Run for `ar` and `en`. Expected: PASS, with the English screenshots unchanged.
- [ ] Commit: `Mirror the interface for right-to-left languages`

## Task 9: Arabic and release 1.5.0

- [ ] Add `_locales/ar/messages.json` and `store/description-ar.md`; `defaultTarget('ar')` already returns `ar`.
- [ ] Run the tests and the `ar` check, including Arabic source text translated into English and the reverse.
- [ ] **Stop for proofreading** by a native speaker, with screenshots.
- [ ] Commit, bump to 1.5.0, and release as in Task 7.
