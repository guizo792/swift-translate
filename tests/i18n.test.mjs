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
function install(reason, stored) {
  const writes = [];
  let onInstalled;
  const chrome = {
    runtime: { onInstalled: { addListener: (f) => (onInstalled = f) }, onMessage: { addListener() {} } },
    contextMenus: { create() {}, onClicked: { addListener() {} } },
    i18n: { getMessage: (key) => key },
    storage: { sync: {
      get: (key, done) => done({ ...stored }),
      set: (value) => writes.push(JSON.parse(JSON.stringify(value))),
    } },
  };
  vm.runInNewContext(source('background.js'), { chrome });
  onInstalled({ reason });
  return writes;
}

test('an update keeps English for someone who never picked a language', () => {
  assert.deepEqual(install('update', {}), [{ targetLang: 'en' }]);
  assert.deepEqual(install('update', { targetLang: 'de' }), []);
  assert.deepEqual(install('install', {}), []);
});
