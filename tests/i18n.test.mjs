import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const load = (names) => vm.runInNewContext(source('languages.js') + `;({${names}})`, { Intl });

test('defaultTarget', () => {
  const { defaultTarget } = load('defaultTarget');
  const cases = { 'fr': 'fr', 'fr-CA': 'fr', 'es-419': 'es', 'ja': 'ja', 'zh': 'zh-CN', 'zh-CN': 'zh-CN',
    'zh-TW': 'zh-TW', 'zh-HK': 'zh-TW', 'nb': 'no', 'iw': 'he', 'xx': 'en', '': 'en' };
  for (const [ui, want] of Object.entries(cases)) assert.equal(defaultTarget(ui), want, ui);
});

// Runs background.js against a stub browser, fires onInstalled, and returns what it wrote to storage.sync
function install(reason, stored, previousVersion) {
  const writes = [];
  let onInstalled;
  const chrome = {
    runtime: { onInstalled: { addListener: (f) => (onInstalled = f) }, onMessage: { addListener() {} } },
    contextMenus: { create() {}, onClicked: { addListener() {} } },
    i18n: { getMessage: (key) => key },
    storage: { sync: {
      get: (key, done) => done({ ...stored }),
      set: (value) => writes.push(JSON.parse(JSON.stringify(value))),
    }, local: { get: (key, done) => done({}) }, onChanged: { addListener() {} } },
  };
  vm.runInNewContext(source('background.js'), { chrome });
  onInstalled({ reason, previousVersion });
  return writes;
}

test('an update keeps English for someone who never picked a language', () => {
  assert.deepEqual(install('update', {}, '1.3.3'), [{ targetLang: 'en' }]);
  assert.deepEqual(install('update', { targetLang: 'de' }, '1.3.3'), []);
  // From 1.4.0 on, no stored language means "follow the browser", and later updates leave it so
  assert.deepEqual(install('update', {}, '1.4.0'), []);
  assert.deepEqual(install('update', {}, '1.10.0'), []);
  assert.deepEqual(install('install', {}), []);
});

const LOCALES = new URL('../_locales/', import.meta.url);
const messages = (locale) => JSON.parse(source(`_locales/${locale}/messages.json`));
const placeholders = (text) => (text.match(/\$\d/g) || []).sort().join();

test('every message the code asks for exists in English', () => {
  const en = messages('en');
  const code = ['content.js', 'popup.html', 'popup.js', 'vocab.html', 'vocab.js', 'background.js', 'manifest.json']
    .map(source).join('\n');
  const used = [...code.matchAll(/(?:\bt\(|getMessage\(|data-i18n(?:-[a-z]+)?=)["'](\w+)["']|__MSG_(\w+)__/g)]
    .map((m) => m[1] || m[2]);
  assert.ok(used.length, 'no messages used');
  assert.deepEqual(used.filter((key) => !en[key]), []);
});

test('every language has the same messages and placeholders as English', () => {
  const en = messages('en');
  for (const locale of fs.readdirSync(LOCALES)) {
    const other = messages(locale);
    assert.deepEqual(Object.keys(other).sort(), Object.keys(en).sort(), locale);
    for (const key of Object.keys(en)) {
      assert.ok(other[key].message.trim(), `${locale} ${key} is empty`);
      assert.equal(placeholders(other[key].message), placeholders(en[key].message), `${locale} ${key}`);
    }
    assert.ok([...other.extDescription.message].length <= 132, `${locale} description is over 132 characters`);
  }
});

test('languageName and foldName', () => {
  const { languageName, foldName, LANGUAGES } = load('languageName, foldName, LANGUAGES');
  for (const code of Object.keys(LANGUAGES).filter((c) => c !== 'auto'))
    assert.equal(languageName(code, 'en'), LANGUAGES[code]); // English is unchanged
  assert.equal(foldName(languageName('de', 'fr')), 'allemand');
  assert.equal(foldName('Français'), 'francais');
  assert.equal(foldName('Español'), 'espanol');
  assert.equal(foldName('ドイツ語'), 'ドイツ語'); // only Latin accents are dropped
  assert.notEqual(languageName('zh-CN', 'ja'), languageName('zh-TW', 'ja'));
});

test('French, Spanish, Chinese and Japanese are there', () => {
  for (const locale of ['fr', 'es', 'zh_CN', 'ja', 'ar']) assert.ok(messages(locale).extDescription.message, locale);
});

test('Arabic is there, reads right to left, and can be searched without hamza or vowel marks', () => {
  const { foldName, defaultTarget } = load('foldName, defaultTarget');
  assert.equal(defaultTarget('ar-EG'), 'ar');
  assert.equal(foldName('الإنجليزية'), foldName('الانجليزية'));
  assert.equal(foldName('أَلمانية'), 'المانية');
  assert.equal(foldName('ドイツ語'), 'ドイツ語');
  assert.equal(messages('ar').textDirection.message, 'rtl');
  for (const locale of ['en', 'fr', 'es', 'zh_CN', 'ja']) assert.equal(messages(locale).textDirection.message, 'ltr', locale);
});

test('Arabic names are found without their "the"', () => {
  const { searchNames } = load('searchNames');
  const names = (shown, english) => [...searchNames(shown, english)];
  assert.ok(names('الفرنسية', 'French').some((n) => n.startsWith('فر')));
  assert.ok(names('الفرنسية', 'French').some((n) => n.startsWith('الفر')));
  assert.deepEqual(names('Français', 'French'), ['francais', 'french']);
});

test('swapping uses the detected language, and never gives a pair that translates into itself', () => {
  const { swapLanguages } = load('swapLanguages');
  const pair = (...args) => JSON.parse(JSON.stringify(swapLanguages(...args)));
  assert.deepEqual(pair('auto', 'fr', 'en'), { sl: 'fr', tl: 'en' });
  assert.deepEqual(pair('de', 'fr', 'de'), { sl: 'fr', tl: 'de' });
  assert.deepEqual(pair('auto', 'fr', 'iw'), { sl: 'fr', tl: 'he' }); // Google's old code for Hebrew
  assert.equal(swapLanguages('auto', 'fr', ''), null); // nothing detected: the lookup failed or is still loading
  assert.equal(swapLanguages('auto', 'fr', 'fr'), null); // the text was already in the target language
  assert.equal(swapLanguages('auto', 'fr', 'xx'), null); // a language we don't list
});

test('a stored pair that translates into itself starts from "Detect Language"', () => {
  const { startingSource } = load('startingSource');
  assert.equal(startingSource('fr', 'fr'), 'auto');
  assert.equal(startingSource('de', 'fr'), 'de');
  assert.equal(startingSource('auto', 'fr'), 'auto');
});

test('background.js still translates where there is no right-click menu (Firefox for Android)', () => {
  const listeners = [];
  const chrome = {
    runtime: { onInstalled: { addListener: (f) => listeners.push(f) }, onMessage: { addListener: (f) => listeners.push(f) } },
    i18n: { getMessage: (key) => key },
    storage: { sync: { get() {}, set() {} }, local: { get: (key, done) => done({}) }, onChanged: { addListener: (f) => listeners.push(f) } },
  };
  vm.runInNewContext(source('background.js'), { chrome });
  assert.equal(listeners.length, 3);
  listeners[0]({ reason: 'install' }); // creating the menu must not throw either
  listeners[1]({ ui: {} }, 'local'); // nor renaming it
});

// Runs i18n.js in a browser set to German, with this in storage.local
function interfaceText(stored) {
  const chrome = {
    i18n: { getUILanguage: () => 'de', getMessage: (key, subs) => `browser ${key} ${subs}` },
    storage: { local: { get: (key, done) => done({ ...stored }) } },
  };
  const page = vm.runInNewContext(source('i18n.js') + ';({ t, uiLanguage, loadUi })', { chrome });
  page.loadUi(() => {});
  return page;
}

test('the interface follows the browser until a language is picked', () => {
  const { t, uiLanguage } = interfaceText({});
  assert.equal(uiLanguage(), 'de');
  assert.equal(t('savedCount', '3'), 'browser savedCount 3');
});

test('a picked interface language replaces the browser\'s', () => {
  const { t, uiLanguage } = interfaceText({ ui: { lang: 'zh-CN', messages: messages('zh_CN') } });
  assert.equal(uiLanguage(), 'zh-CN');
  assert.equal(t('translate'), messages('zh_CN').translate.message);
  // The text put in is not itself read as a pattern
  assert.equal(t('savedCount', '$& $1'), messages('zh_CN').savedCount.message.replace('$1', () => '$& $1'));
  assert.equal(t('notThereYet'), 'browser notThereYet '); // text saved by an older version
});

// Runs background.js with `ui` in storage.local, fires onInstalled, and returns the menu's titles and what was stored
async function menu(ui, reason) {
  const local = { ...(ui && { ui }) };
  const titles = [];
  let onInstalled, onChanged;
  const chrome = {
    runtime: { getURL: (file) => file, onInstalled: { addListener: (f) => (onInstalled = f) }, onMessage: { addListener() {} } },
    contextMenus: { create: ({ title }) => titles.push(title), update: (id, { title }) => titles.push(title), onClicked: { addListener() {} } },
    i18n: { getMessage: (key) => `browser ${key}` },
    storage: {
      sync: { get() {}, set() {} },
      local: { get: (key, done) => done({ ...local }), set: (value) => Object.assign(local, value) },
      onChanged: { addListener: (f) => (onChanged = f) },
    },
  };
  const fetch = async (file) => ({ json: async () => JSON.parse(source(file)) });
  vm.runInNewContext(source('background.js'), { chrome, fetch });
  onInstalled({ reason, previousVersion: '1.5.1' });
  await new Promise((done) => setTimeout(done));
  return { titles, local, change: (newValue, area = 'local') => onChanged({ ui: { newValue } }, area) };
}

test('the right-click menu is in the picked interface language', async () => {
  const french = { lang: 'fr', messages: messages('fr') };
  assert.deepEqual((await menu(french, 'install')).titles, [french.messages.menuTranslate.message]);
  const { titles, change } = await menu(undefined, 'install');
  change(french);
  change(undefined); // back to "Browser default"
  assert.deepEqual(titles, ['browser menuTranslate', french.messages.menuTranslate.message, 'browser menuTranslate']);
});

test('an update refreshes the stored interface text, and stores none for someone who picked no language', async () => {
  const { local } = await menu({ lang: 'zh-CN', messages: {} }, 'update');
  assert.deepEqual(JSON.parse(JSON.stringify(local.ui)), { lang: 'zh-CN', messages: messages('zh_CN') });
  assert.deepEqual((await menu(undefined, 'update')).local, {});
});

test('the interface language dropdown lists every language in _locales', () => {
  const listed = vm.runInNewContext(`(${source('popup.js').match(/INTERFACE_LANGUAGES = ({.*?});/)[1]})`);
  assert.deepEqual(Object.keys(listed).map((code) => code.replace('-', '_')).sort(), fs.readdirSync(LOCALES).sort());
});
