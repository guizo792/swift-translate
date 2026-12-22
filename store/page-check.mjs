// Checks the popup on test pages: where it opens, and what the swap button remembers: node page-check.mjs
// Never calls Google: the service worker's fetch is replaced. Pass a folder to check another copy of the extension.
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch } from './launch.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
const { context, worker, close } = await launch({ lang: 'en', root, viewport: { width: 1000, height: 700 } });
const problems = [];
const expect = (ok, what) => { if (!ok) problems.push(what); };

// Google answers with the text in brackets, and says it was in `detected`; with `fail` it refuses.
const google = (settings) => worker.evaluate((s) => {
  Object.assign(globalThis, { detected: 'en', fail: false, lookups: [] }, s);
  blockedUntil = 0;
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    lookups.push(`${u.searchParams.get('sl')}>${u.searchParams.get('tl')}`);
    if (fail) return { ok: false, status: 429 };
    return { ok: true, status: 200, json: async () => [[[`[${u.searchParams.get('q')}]`, u.searchParams.get('q')]], null, detected] };
  };
}, settings);
const lookups = () => worker.evaluate(() => lookups);
const stored = () => worker.evaluate(() => chrome.storage.sync.get(['sourceLang', 'targetLang']));
const reset = (settings = {}) => worker.evaluate(async (s) => {
  await chrome.storage.sync.clear();
  await chrome.storage.sync.set({ targetLang: 'fr', ...s });
}, settings);

const pages = {};
await context.route('http://**.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: pages[r.request().url()] }));
let n = 0;
async function open(style = '') {
  const url = `http://p${++n}.test/`;
  pages[url] = `<style>${style}</style><div style="height:300px"></div><p style="font:24px serif;margin:0 40px"><span id="w">Hello</span> world</p><div style="height:1500px"></div>`;
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(url);
  return page;
}
async function translate(page) {
  const b = await page.locator('#w').boundingBox();
  await page.mouse.dblclick(b.x + 12, b.y + b.height / 2);
  await page.locator('button[title="Translate"]').click();
  await page.locator('#res', { hasNotText: '...' }).waitFor();
}

try {
  // Swapping is for the text in this popup: the next one translates from "Detect Language" again
  await reset();
  await google({});
  let page = await open();
  await translate(page);
  await page.locator('#rev-btn').click();
  await page.locator('#res', { hasText: '[[Hello]]' }).waitFor();
  expect(JSON.stringify(await stored()) === '{"targetLang":"fr"}', `swap saved ${JSON.stringify(await stored())}`);
  await translate(await open());
  expect((await lookups()).join() === 'auto>fr,fr>en,auto>fr', `lookups after a swap: ${await lookups()}`);

  // With no known source language there is nothing to swap to
  for (const [why, settings] of [['the lookup failed', { fail: true }], ['the text was already French', { detected: 'fr' }]]) {
    await reset();
    await google(settings);
    page = await open();
    await translate(page);
    await page.locator('#rev-btn').click();
    await page.waitForTimeout(200);
    const languages = await page.locator('.gt-box').evaluate((b) => `${b.querySelector('#sl').dataset.value}>${b.querySelector('#tl').dataset.value}`);
    expect(languages === 'auto>fr', `swap when ${why} gave ${languages}`);
    expect(JSON.stringify(await stored()) === '{"targetLang":"fr"}', `swap when ${why} saved ${JSON.stringify(await stored())}`);
  }

  // A French to French pair left by an older version starts from "Detect Language"
  await reset({ sourceLang: 'fr' });
  await google({});
  await translate(await open());
  expect((await lookups()).join() === 'auto>fr', `stored French to French looked up ${await lookups()}`);

  // The icon and the popup open by the word on pages whose <body> or <html> is positioned, also scrolled
  for (const style of ['', 'body{position:relative;width:500px;margin:100px auto}', 'html{position:relative;margin:30px 0 0 60px} body{position:relative;margin:50px auto;width:600px}']) {
    page = await open(style);
    await page.evaluate(() => scrollTo(0, 150));
    const word = await page.locator('#w').boundingBox();
    await page.mouse.dblclick(word.x + 12, word.y + word.height / 2);
    const icon = await page.locator('button[title="Translate"]').boundingBox();
    expect(Math.abs(icon.x - (word.x + 12)) < 4 && Math.abs(icon.y - (word.y + word.height / 2 + 16)) < 4, `${style || 'plain page'}: icon at ${icon.x},${icon.y}, word at ${word.x},${word.y}`);
    await page.locator('button[title="Translate"]').click();
    await page.locator('.gt-box').evaluate((b) => Promise.all(b.getAnimations().map((a) => a.finished))); // it opens scaled down
    const box = await page.locator('.gt-box').boundingBox();
    expect(Math.abs(box.x - word.x) < 4 && box.y > word.y + word.height && box.y < word.y + word.height + 20, `${style || 'plain page'}: popup at ${box.x},${box.y}, word at ${word.x},${word.y}`);
    const button = await page.locator('#tl .lang-btn').boundingBox();
    await page.locator('#tl .lang-btn').click();
    const panel = await page.locator('.lang-panel').boundingBox();
    expect(Math.abs(panel.x - button.x) < 4 && Math.abs(panel.y - (button.y + button.height + 4)) < 4, `${style || 'plain page'}: language panel at ${panel.x},${panel.y}, button at ${button.x},${button.y}`);
  }
} finally {
  await close();
}
assert.deepEqual(problems, []);
console.log('page check: ok');
