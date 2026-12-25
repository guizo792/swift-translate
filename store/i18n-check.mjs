// Opens every screen with the browser in another language and checks what it says: node i18n-check.mjs fr
// With --ui=ar the browser stays in the first language, and Arabic is picked in the toolbar popup.
// With --pseudo the language is a marked copy of English, so any text that bypasses _locales stands out.
// Never calls Google: the service worker's fetch is replaced. Screenshots go to .i18n/<language>/.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launch, configure, ROOT } from './launch.mjs';

const browserLang = process.argv[2] || 'en';
const picked = process.argv.find((a) => a.startsWith('--ui='))?.slice(5);
const lang = picked || browserLang; // the language everything must be shown in
const pseudo = process.argv.includes('--pseudo');
const folder = lang.replace('-', '_');
const read = (locale) => JSON.parse(fs.readFileSync(path.join(ROOT, '_locales', locale, 'messages.json'), 'utf8'));
const en = read('en');

let root = ROOT;
if (pseudo) {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'swift-translate-pseudo-'));
  for (const f of ['manifest.json', 'background.js', 'content.js', 'languages.js', 'i18n.js', 'popup.html', 'popup.js',
    'vocab.html', 'vocab.js', 'icons', '_locales']) fs.cpSync(path.join(ROOT, f), path.join(root, f), { recursive: true });
  const marked = Object.fromEntries(Object.entries(en).map(([k, v]) => [k, { message: k === 'textDirection' ? (lang === 'ar' ? 'rtl' : v.message) : `¤${v.message}` }]));
  fs.mkdirSync(path.join(root, '_locales', folder), { recursive: true });
  fs.writeFileSync(path.join(root, '_locales', folder, 'messages.json'), JSON.stringify(marked));
}
const messages = pseudo ? JSON.parse(fs.readFileSync(path.join(root, '_locales', folder, 'messages.json'), 'utf8')) : read(folder);
const msg = (key) => messages[key].message;
// Text in these languages is out of place. With one picked, that includes the browser's.
const others = picked ? [en, read(browserLang.replace('-', '_'))] : [en];
const shots = path.join(import.meta.dirname, '.i18n', picked ? `${browserLang}-picked-${lang}` : lang);
fs.mkdirSync(shots, { recursive: true });

const { context, worker, extensionId, close } = await launch({ lang: browserLang, root, viewport: { width: 900, height: 700 } });
const problems = [];

/** Every text and label on the page, shadow roots included, must not be another language's that has a translation. */
async function noEnglish(page, surface) {
  const found = await page.evaluate(() => {
    const out = [document.title];
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) out.push(node.data);
      if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;
      if (['STYLE', 'SCRIPT'].includes(node.nodeName)) return;
      for (const a of ['title', 'placeholder', 'aria-label']) if (node.getAttribute?.(a)) out.push(node.getAttribute(a));
      if (node.shadowRoot) walk(node.shadowRoot);
      node.childNodes.forEach(walk);
    };
    walk(document.body);
    return out.map((s) => s.replaceAll('Swift Translate', '').trim()).filter(Boolean);
  });
  for (const [key, { message }] of others.flatMap(Object.entries)) {
    if (msg(key) === message) continue;
    const part = message.split('$1').sort((a, b) => b.length - a.length)[0].trim();
    const bad = found.find((s) => (pseudo ? s.includes(part) && !s.includes('¤') : s === message));
    if (bad) problems.push(`${surface}: not in ${lang}: "${bad}" (${key})`);
  }
}
const expect = (ok, what) => { if (!ok) problems.push(what); };
const SEARCHES = {
  fr: [['german', 'Allemand'], ['allemand', 'Allemand'], ['francais', 'Français']],
  ar: [['german', 'الألمانية'], ['الالمانية', 'الألمانية'], ['فر', 'الفرنسية']],
}[lang] || [];
// The layout follows the interface language, never the page it is on
const direction = lang === 'ar' ? 'rtl' : 'ltr';
async function layout(page, selector, where) {
  const got = await page.locator(selector).evaluate((n) => {
    const r = n.getBoundingClientRect();
    return { dir: getComputedStyle(n).direction, inside: r.left >= 0 && r.right <= innerWidth };
  });
  expect(got.dir === direction, `${where}: direction is ${got.dir}, not ${direction}`);
  expect(got.inside, `${where}: sticks out of the window`);
}
async function searches(page, input, options, where) {
  for (const [typed, want] of SEARCHES) {
    await page.fill(input, typed);
    const got = (await page.locator(options).count()) ? await page.locator(options).first().textContent() : "nothing";
    expect(got === want, `${where}: typing "${typed}" gave "${got}", not "${want}"`);
  }
}

const stub = (status) => worker.evaluate((status) => {
  globalThis.fetch = async () => ({
    ok: status === 200, status,
    json: async () => [[['Hallo', 'Hello']], [['noun', ['Gruß']]], 'en', null, null, null, null, null, null, null, null,
      [['noun', [[['hi', 'howdy']]]]], [['noun', [['a greeting', null, 'hello there']]]]],
  });
}, status);

try {
  await stub(200);
  const ui = picked || (await worker.evaluate(() => chrome.i18n.getUILanguage()));
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.emulateMedia({ reducedMotion: 'reduce' }); // no half-faded screenshots
  const ext = (file) => `chrome-extension://${extensionId}/${file}`;

  // The pages fill in their text after reading storage
  const openExt = async (file, filled) => { await page.goto(ext(file)); await page.waitForSelector(filled); };

  await openExt('popup.html', 'html[lang]');
  const pick = async (popup, code) => {
    await Promise.all([popup.waitForEvent('load'), popup.selectOption('#ui-lang', code)]);
    await popup.waitForSelector('html[lang]');
  };
  if (picked) {
    await pick(page, picked);
    expect((await page.locator('#ui-lang').inputValue()) === picked, 'the dropdown does not show the picked language');
    // Nobody picked a translation language here, so it must still be the browser's
    const [shown, want] = await page.evaluate((code) => [document.getElementById('lang').value,
      languageName(defaultTarget(code), document.documentElement.lang)], browserLang);
    expect(shown === want, `picking an interface language changed the translation language to ${shown}, not ${want}`);
    expect(!(await worker.evaluate(() => chrome.storage.sync.get('targetLang'))).targetLang, 'picking an interface language stored a translation language');
  }
  await configure(worker, { targetLang: 'de', theme: 'light', recentLangs: ['fr'] });
  await page.reload();
  await page.waitForSelector('html[lang]');
  await noEnglish(page, 'toolbar popup');
  await layout(page, 'body', 'toolbar popup');
  const knob = await page.evaluate(() => {
    const track = document.querySelector('.switch span');
    const s = getComputedStyle(track, '::after');
    return { left: parseFloat(s.left) + new DOMMatrix(s.transform).m41, width: track.clientWidth };
  });
  expect(knob.left >= 0 && knob.left + 16 <= knob.width, `toolbar popup: the switch knob is outside its track (${knob.left})`);
  await page.screenshot({ path: path.join(shots, 'popup.png') });
  await searches(page, '#lang', '#list li', 'toolbar popup');
  await page.fill('#lang', 'zzzz');
  await noEnglish(page, 'toolbar popup, no match');

  await openExt('vocab.html', '#empty:not(:empty)');
  await noEnglish(page, 'saved words, empty');
  await worker.evaluate(() => chrome.storage.local.set({ vocab: [{ id: 1, text: 'Hello', translation: 'Hallo', sl: 'en', tl: 'de', savedAt: 1 }] }));
  await page.waitForSelector('.card');
  await noEnglish(page, 'saved words');
  await layout(page, 'main', 'saved words');
  await page.screenshot({ path: path.join(shots, 'vocab.png') });
  await page.fill('#search', 'zzzz');
  await noEnglish(page, 'saved words, no match');

  await context.route('http://i18n.test/', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: `<html dir="${direction === 'rtl' ? 'ltr' : 'rtl'}"><p dir="ltr" style="font:30px serif;margin:40px;text-align:left">Hello world</p>` }));
  await page.goto('http://i18n.test/');
  await page.mouse.dblclick(70, 57);
  const icon = page.locator(`button[title="${msg('translate')}"], button[title="Translate"]`);
  await icon.waitFor();
  await noEnglish(page, 'selection icon');
  await icon.click();
  await page.locator('#res', { hasText: 'Hallo' }).waitFor();
  await page.locator('.dict-toggle').click();
  await noEnglish(page, 'translation popup');
  await layout(page, '.gt-box', 'translation popup');
  // A list number sits in the margin on the side its own text starts from, which needs room there
  const room = await page.locator('.dict li').first().evaluate((li) => {
    const [item, list] = [li, li.closest('.dict')].map((n) => n.getBoundingClientRect());
    return li.matches(':dir(rtl)') ? list.right - item.right : item.left - list.left;
  });
  expect(room >= 18, `translation popup: the list number has ${room}px of room`);
  expect((await page.locator('.gt-box').getAttribute('lang')) === ui, `popup lang is not ${ui}`);
  expect((await page.locator('#res').getAttribute('lang')) === 'de', 'result lang is not the target language');
  await page.screenshot({ path: path.join(shots, 'translation.png') });
  await page.locator('#theme-btn').click();
  expect((await page.locator('#res').getAttribute('lang')) === 'de', 'result lang lost on theme change');
  await noEnglish(page, 'translation popup after theme change');

  await page.locator('#sl .lang-btn').click();
  await noEnglish(page, 'language panel');
  await layout(page, '.lang-panel', 'language panel');
  expect((await page.locator('.lang-panel').getAttribute('lang')) === ui, `language panel lang is not ${ui}`);
  await page.screenshot({ path: path.join(shots, 'picker.png') });
  await searches(page, '.lang-search', '.lang-option', 'language panel');
  await page.fill('.lang-search', 'zzzz');
  await noEnglish(page, 'language panel, no match');
  await page.keyboard.press('Escape');

  await stub(429);
  await page.locator('#rev-btn').click();
  await page.locator('#res', { hasNotText: '...' }).waitFor({ timeout: 15000 });
  await noEnglish(page, 'refused lookup');

  if (picked) {
    // Without a stored translation language, the popup on a page also follows the browser, not the picked language
    await worker.evaluate(() => chrome.storage.sync.remove('targetLang'));
    const settings = await context.newPage();
    await settings.goto('http://i18n.test/');
    await settings.mouse.dblclick(70, 57);
    await settings.locator(`button[title="${msg('translate')}"]`).click();
    const target = await settings.locator('#tl').evaluate((n) => n.dataset.value);
    expect(target === browserLang, `with ${picked} picked, a page translates into ${target}, not ${browserLang}`);
    await settings.goto(ext('popup.html'));
    await settings.waitForSelector('html[lang]');
    await pick(settings, '');
    const label = await settings.locator('[data-i18n="interfaceLanguage"]').textContent();
    expect(label === read(browserLang.replace('-', '_')).interfaceLanguage.message, `"Browser default" gave "${label}"`);
    await settings.close();
  }

  // The tab keeps the old script when the extension updates: the picker must still open
  await worker.evaluate(() => setTimeout(() => chrome.runtime.reload(), 50));
  await page.waitForTimeout(1500);
  await page.locator('#sl .lang-btn').click();
  expect((await page.locator('.lang-panel').count()) === 1, 'language panel does not open after an extension reload');
} finally {
  await close();
  if (pseudo) fs.rmSync(root, { recursive: true, force: true });
}
assert.deepEqual(problems, []);
console.log(`${browserLang}${picked ? ` with ${picked} picked` : ''}${pseudo ? ' (pseudo)' : ''}: ok`);
