// Run after building the site, with Playwright and local Chrome installed.
'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const kb = require('../data/tarot.json');
const reader = require('./reader.js')(kb);
const {assertDeckVisible} = require('./test_table.cjs');
const url = pathToFileURL(path.resolve(__dirname, '../index.html')).href;
const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'tarot-flow-'));
console.log('Artifacts', dst);

const questions = {
  one:'给我一个提醒，今天最值得留意什么？',
  pair:'这件事还有什么盲点？',
  path:'怎样重新开始写作？',
  choice:'去北京还是留在上海？',
  compare:'我该选择 Finance 还是 Embodied AI 方向读研，各自会带来怎么样的日常体验？',
  time:'这段关系接下来的走向如何？',
  timing:'这段男女朋友关系什么时候可能结束？',
  relation:'我们之间现在的互动有什么值得留意的地方？',
  deep:'我该不该辞职？'
};
const multiple = '我应该换工作吗？他什么时候联系我？';
const slots = id => kb.spreads[id].positions.map(([name]) => name);
assert.deepEqual(new Set(Object.keys(questions)), new Set(Object.keys(kb.spreads)));
for (const [id, q] of Object.entries(questions)) assert.equal(reader.recommend(q).spread, id, q);

// Independently replay the Blender contract. The recorded picks are fixed indices
// into the cut deck. Previously drawn positions must never slide to the left.
function replay(draw, id, question) {
  assert.deepEqual(Object.keys(draw).sort(), ['cut','deck','picks','slots','version']);
  assert.equal(draw.version, 1);
  const {deck, cut, picks} = draw;
  assert.equal(deck.length, 78);
  assert.deepEqual(new Set(deck.map(c => c.id)), new Set(Object.keys(kb.cards)));
  for (const card of deck) {
    assert.deepEqual(Object.keys(card).sort(), ['id','side']);
    assert(['upright','reversed'].includes(card.side));
  }
  assert(Number.isInteger(cut) && cut >= 1 && cut <= 77);
  assert.deepEqual(draw.slots, slots(id));
  assert.equal(picks.length, slots(id).length);
  assert.equal(picks.length, new Set(picks).size);
  assert(picks.every(i => Number.isInteger(i) && i >= 0 && i < 78));
  const selected = picks.map(i => deck[(i + cut) % deck.length]);
  const result = reader.read(question, id, n => {
    assert.equal(n, selected.length);
    return selected;
  });
  assert.equal(result.status, 'read');
  assert.deepEqual(result.cards.map(c => c.slot), slots(id));
  return result;
}

async function exercise(browser, width, mobile) {
  const page = await browser.newPage({
    viewport:{width, height:mobile ? 844 : 920}, isMobile:mobile, hasTouch:mobile,
    reducedMotion:mobile ? 'reduce' : 'no-preference', acceptDownloads:true
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.setDefaultTimeout(8000);
  const output = filename => path.join(dst, width+'-'+filename);
  const el = selector => page.locator(selector);
  const click = selector => mobile ? el(selector).tap() : el(selector).click();
  const visible = selector => el(selector).waitFor({state:'visible'});
  const text = selector => el(selector).textContent();
  const capture = async (name, fullPage = false) => {
    if (name === 'shuffle') await page.waitForTimeout(1250);
    else await page.evaluate(async () => {
      const active = document.querySelector('main .page:not([hidden])');
      await Promise.allSettled(active.getAnimations({subtree:true}).map(a=>a.finished));
      await Promise.all([...active.querySelectorAll('img')].map(img=>img.decode()));
    });
    await page.screenshot({path:output(name+'.png'), fullPage});
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(extra <= 2, name+': horizontal overflow by '+extra+'px');
    assert.deepEqual(errors, [], name);
  };
  async function download(selector, tag) {
    const [file] = await Promise.all([page.waitForEvent('download'), click(selector)]);
    assert.equal(file.suggestedFilename(), 'tarot-draw.json');
    const dest = output(tag+'.json');
    await file.saveAs(dest);
    return JSON.parse(fs.readFileSync(dest, 'utf8'));
  }
  const stage = name => el('#flow[data-stage="'+name+'"]').waitFor({state:'attached'});
  const pick = i => '#table-fan button[data-pick="'+i+'"]';
  let draws = 0;
  const audit = async () => {
    const trace = await page.evaluate(() => window.__flowDeals);
    assert.equal(trace.length, draws, 'unexpected re-deal');
    return trace.at(-1);
  };
  async function checkSlots(id) {
    assert.deepEqual(await el('#slots li').evaluateAll(nodes => nodes.map(li => li.dataset.slot)), slots(id), id);
  }
  async function plan(id) {
    await stage('ask');
    await page.fill('#prompt', questions[id]);
    await click('#next-spread');
    await stage('spread');
    assert.equal(await page.inputValue('#layout'), 'auto');
    await checkSlots(id);
    await audit();
  }
  async function again() {
    await click('#again');
    await stage('ask');
    assert.equal(await page.inputValue('#prompt'), '');
    await audit();
  }
  async function begin(skip) {
    await click('#begin');
    draws++;
    if (!mobile) {
      await stage('shuffle');
      await visible('#ritual');
      assert(await el('#ritual').evaluate(c => c instanceof HTMLCanvasElement && c.width > 0 && c.height > 0));
      if (skip) await click('#skip-shuffle');
      else await capture('shuffle');
    }
    await stage('cut');
    const locked = await audit();
    assert.equal(locked.length, 78);
    return locked;
  }
  async function cut(depth) {
    await el('#cut-depth').fill(String(depth));
    assert.equal(await page.inputValue('#cut-depth'), String(depth));
    if (depth === 27) await capture('cut');
    await click('#table-cut');
    if (!mobile) await stage('cutting');
    await stage('pick');
    await audit();
    return assertDeckVisible(page);
  }
  async function verifyResult(expected) {
    await stage('result');
    await visible('#out .direction');
    const cards = await el('#out .item').evaluateAll(nodes =>
      nodes.map(({dataset}) => [dataset.id, dataset.side, dataset.slot]));
    assert.deepEqual(cards, expected.cards.map(c => [c.id, c.side, c.slot]));
    assert.equal((await text('#out .direction')).trim(), expected.direction);
    assert.deepEqual((await el('#out .interpretation').allTextContents()).map(s => s.trim()),
      expected.cards.map(c => c.interpretation));
    assert.equal((await text('#out .summary')).trim(), expected.summary);
    await audit();
  }
  async function verifyDraw(tag, id, question, locked, cut, picks) {
    await stage('result');
    const draw = await download('#export-deck', tag);
    const result = replay(draw, id, question);
    assert.deepEqual(draw.deck, locked, 'export differs from the originally shuffled deck');
    assert.equal(draw.cut, cut);
    assert.deepEqual(draw.picks, picks);
    await verifyResult(result);
    console.log(width, tag, 'cut', cut, 'picks', picks.join(), result.cards.map(c => c.id+(c.side==='upright'?'+':'-')).join(' '));
    return result;
  }
  async function history(result) {
    await click('#save-reading');
    await again();
    await click('#history');
    await visible('#past');
    assert.equal(await el('#past .open-reading').count(), 1);
    await click('#past .open-reading');
    await verifyResult(result);
    await again();
    await click('#history');
    await visible('#past');
    await click('#past .delete-reading');
    await visible('#delete-dialog');
    await click('#delete-reading');
    await el('#delete-dialog').waitFor({state:'hidden'});
    assert.equal(await el('#past .open-reading').count(), 0);
    if (await el('#past').isVisible()) await page.keyboard.press('Escape');
    await stage('ask');
    await audit();
  }
  let step = 'load';
  try {
    await page.goto(url);
    await stage('ask');
    await page.evaluate(() => {
      // Observe, without substituting a seeded deck or consuming extra randomness.
      const original = engine.randomDeal;
      window.__flowDeals = [];
      engine.randomDeal = function(...args) {
        const deal = original.apply(this, args);
        window.__flowDeals.push(deal.map(({id, side}) => ({id, side})));
        return deal;
      };
    });
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), mobile);
    await capture('ask');

    step = 'preflight';
    await click('#next-spread');
    assert((await text('#guard')).trim());
    await page.fill('#prompt', multiple);
    await click('#next-spread');
    await stage('ask');
    assert.match(await text('#guard'), /问题太多，不建议一次抽牌解答/);
    await audit();

    step = 'edit and cancel';
    await plan('compare');
    await capture('spread');
    const layouts = await el('#layout option').evaluateAll(options => options.map(o => o.value));
    assert.deepEqual(new Set(layouts), new Set(['auto', ...Object.keys(kb.spreads)]));
    await click('#edit-question');
    await stage('ask');
    assert.equal(await page.inputValue('#prompt'), questions.compare);
    await audit();
    await plan('one');
    await begin(true);
    await click('#new-reading');
    await visible('#reset-dialog');
    await click('#confirm-reset');
    await stage('ask');
    await audit();

    step = 'manual time spread with a timing question';
    await plan('timing');
    await page.selectOption('#layout', 'time');
    await checkSlots('time');
    await audit();
    const first = await begin(false);
    const original = await cut(27);
    await capture('pick');
    await click(pick(0));
    await assertDeckVisible(page, [0], original);
    const screen=page.viewportSize();
    await page.setViewportSize({width:screen.height,height:screen.width});
    await assertDeckVisible(page,[0]);
    await page.setViewportSize(screen);
    await assertDeckVisible(page,[0],original);
    await audit();
    await click(pick(38));
    await assertDeckVisible(page, [0,38], original);
    await el(pick(37)).press('ArrowRight');
    const focused = () => el('#table-fan :focus').getAttribute('data-pick');
    assert.equal(await focused(), '39');
    await page.keyboard.press('Home');
    assert.equal(await focused(), '1');
    await page.keyboard.press('ArrowDown');
    assert(Number(await focused())>1);
    await page.keyboard.press('End');
    assert.equal(await focused(), '77');
    await page.keyboard.press('Enter');
    await stage('flip');
    assert.equal(await el('#table-chosen .turn-card').count(), 3);
    await el('#table-chosen .turn-card').first().click();
    await page.waitForFunction(() => document.querySelectorAll('#table-chosen .turn-card').length === 2);
    await click('#table-flip');
    await stage('read');
    await capture('read');
    await audit();
    await click('#table-read');
    const result = await verifyDraw('manual-time', 'time', questions.timing, first, 27, [0, 38, 77]);
    const [documentFile] = await Promise.all([page.waitForEvent('download'), click('#export-text')]);
    const fullText = fs.readFileSync(await documentFile.path(), 'utf8');
    for(const line of [questions.timing,result.direction,result.summary,...result.cards.map(c=>c.interpretation)])
      assert(fullText.includes(line));
    const [library] = await Promise.all([page.waitForEvent('popup'),click('#out .item:first-of-type a')]);
    assert.equal(await library.locator('article h2').textContent(), result.cards[0].name);
    assert.equal(await library.locator('article [aria-pressed="true"]').getAttribute('data-side'),result.cards[0].side);
    await library.close();
    await capture('result', true);
    step = 'save, reopen and delete';
    await history(result);

    step = 'five cards, wrap around at the last cut';
    await plan('compare');
    const five = await begin(true);
    await cut(77);
    const picks = [77, 1, 56, 23, 44];
    for (const i of picks) await click(pick(i));
    await stage('flip');
    await click('#table-flip');
    await stage('read');
    await capture('five');
    await click('#table-read');
    await verifyDraw('compare', 'compare', questions.compare, five, 77, picks);
    await again();

    for (const [id, question] of Object.entries(questions)) {
      step = 'auto and quick: ' + id;
      await plan(id);
      await click('#quick');
      draws++;
      await stage('result');
      const locked = await audit();
      await verifyDraw('quick-'+id, id, question, locked, 39, slots(id).map((_, i) => i));
      await again();
    }
    step = 'daily reading and persistent history';
    await click('#daily');
    await stage('spread');
    await checkSlots('one');
    await audit();
    await click('#quick');
    draws++;
    await stage('result');
    await audit();
    const saved = await text('#out .interpretation');
    await click('#save-reading');
    await page.reload();
    await click('#history');
    await click('#past .open-reading');
    assert.equal(await text('#out .interpretation'), saved);
    await click('#again');
    step = 'literal display of question text';
    const question='心情怎么样？<b id="tag">文字</b>';
    await page.fill('#prompt', question);
    await click('#next-spread');
    await stage('spread');
    await click('#quick');
    await stage('result');
    assert.equal(await text('#out h1'), question);
    assert.equal(await el('#tag').count(), 0);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(width, step, errors);
    await page.screenshot({path:output('failure.png')}).catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({channel:'chrome', headless:true});
  try {
    await exercise(browser, 390, true);
    await exercise(browser, 1280, false);
    console.log('PASS: preflight, 9 spreads, editing, deck locking, 78 single-screen targets, picking, replay, history and reset');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
