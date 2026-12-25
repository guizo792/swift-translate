# Interface language setting: implementation plan

**Goal:** a customer can choose the language of Swift Translate's own buttons and labels, separately from the browser's language. "Browser default" stays the default, so nothing changes for anyone who doesn't touch it.

**Reverses:** the "Rejected" note in `2026-12-19-multi-language.md`. `chrome.i18n` cannot be switched at runtime, so we load the chosen locale's messages ourselves.

## Scope

In:
- An "Interface language" dropdown in the toolbar popup: Browser default, English, Français, Español, 简体中文, 日本語, العربية.
- It applies to the toolbar popup, selection icon, translation popup, saved words page and right-click menu, including language names, sorting, dates and right-to-left layout.

Out:
- The store listing and the description on the browser's extensions page. The browser controls those.
- New interface languages.
- The translation language. It keeps its own picker, and its default still follows the browser, not this setting.
- Updating pages live. A translation popup or saved words page that is already open changes the next time it opens.

## Design

- The choice and its text are stored together in `storage.local`: `ui: { lang, messages }`. No `ui` entry means "Browser default".
- The toolbar popup reads `_locales/<lang>/messages.json` and saves it. Content scripts read it from storage, so the locale files don't have to be exposed to web pages through `web_accessible_resources`. No new permission.
- `t()` uses the stored message, then falls back to `chrome.i18n`.
- On an extension update, `background.js` reloads the stored text, so it doesn't go stale.

**Trade-off:** `storage.local` means the choice does not sync between devices, unlike theme and translation language. Syncing it would also need the background script to fetch the text on each device when the setting arrives.

## Steps

Work on a branch `feat/interface-language`, cut from `fix/swap-position-android` (local `main` is 7 commits behind it), or from `main` once that branch is merged. One commit per step.

1. **Loader** (`i18n.js`, tests): add `loadUi()` and `uiLanguage()`, and make `t()` use the stored text.
   - Check: unit tests written first, for a stored message, a missing key, no setting, `zh_CN` giving `zh-CN`, and `$1` replaced by text that itself contains `$&`.
2. **Use it everywhere** (`content.js`, `popup.js`, `vocab.js`): load before drawing, and use `uiLanguage()` in place of `chrome.i18n.getUILanguage()`, except inside `defaultTarget(...)`.
   - Check: existing unit tests, `i18n-check.mjs` and `page-check.mjs` still pass with no setting stored.
3. **Background** (`background.js`, tests): set the menu title from the stored text, update it when the setting changes, and reload the text on update.
   - Check: unit tests with the stub browser, including one without `contextMenus` (Firefox for Android).
4. **Dropdown** (`popup.html`, `popup.js`, two new messages in all 6 `_locales`): saving reloads the toolbar popup in the new language.
   - Check: the existing test that every locale has the same messages.
5. **Browser check** (`store/i18n-check.mjs`): add an option to run with the browser in one language and the setting in another.
   - Check: English browser with French and with Arabic, French browser with English, then back to "Browser default". Look at the screenshots.

## Done when

- All unit tests and the browser checks above pass, and with no setting stored the only visible change is the new dropdown.
- Changing the interface language leaves the translation language alone.
- The Firefox build has been tried by hand on desktop and Android. The automated checks only cover a Chromium browser.
- The two new labels have been proofread in each language.

## Risks to review

- **Translation default:** passing the new setting to `defaultTarget` by mistake would silently change what people translate into. Step 2 gets a check for it.
- **Extra storage read:** the selection icon and translation popup each wait for one more local read before drawing.
- **Tabs open during an update:** the old script must still draw its open popup. `i18n-check.mjs` already covers this and will also run with the setting on.
