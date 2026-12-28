// Optional UI integration tests. Run with Playwright and local Chrome installed.
'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const kb=require('../data/tarot.json');
const url=pathToFileURL(path.resolve(__dirname,'../library.html')).href;
// Both entry points must expose the whole cut deck in a single viewport.
// Test hit targets before Playwright can scroll a button into view for a click.
async function assertDeckVisible(page, removed=[], original=null){
  assert.equal(await page.locator('#table-next, #table-prev').count(),0);
  const cards=await page.locator('#table-fan').evaluate(async fan=>{
    await document.fonts.ready;
    // Allow ResizeObserver to lay out the full fan after a viewport change.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const animations=document.querySelector('#table').getAnimations({subtree:true});
    await Promise.allSettled(animations.filter(a=>Number.isFinite(a.effect.getComputedTiming().endTime)).map(a=>a.finished));
    const origin=fan.getBoundingClientRect();
    return Array.from(fan.querySelectorAll('button[data-pick]'),button=>{
      const box=button.getBoundingClientRect();
      const face=button.firstElementChild.getBoundingClientRect();
      const x=box.left+box.width/2, y=box.top+box.height/2;
      const target=document.elementFromPoint(x,y)?.closest('button[data-pick]');
      return {i:Number(button.dataset.pick), x:x-origin.left, y:y-origin.top,
        visible:face.width>0 && face.height>0 && face.left>=0 && face.right<=innerWidth &&
          face.top>=0 && face.bottom<=innerHeight && x>=0 && x<innerWidth && y>=0 && y<innerHeight,
        hit:target?.dataset.pick};
    });
  });
  assert.deepEqual(cards.map(card=>card.i),Array.from({length:78},(_,i)=>i).filter(i=>!removed.includes(i)));
  for(const card of cards){
    assert(card.visible,'card '+(card.i+1)+' outside viewport');
    assert.equal(card.hit,String(card.i),'wrong hit target at card '+(card.i+1));
    if(original){
      const before=original[card.i];
      assert(Math.abs(card.x-before.x)<1 && Math.abs(card.y-before.y)<1,'card '+(card.i+1)+' moved after a pick');
    }
  }
  return cards;
}
module.exports={assertDeckVisible};
async function exercise(browser,width,reduce,dst){
  const page=await browser.newPage({viewport:{width,height:width<500?844:920},
    reducedMotion:reduce?'reduce':'no-preference',acceptDownloads:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
  page.setDefaultTimeout(6000);
  const click=sel=>page.locator(sel).click();
  const phase=name=>page.locator('#table[data-phase='+name+']').waitFor({state:'visible'});
  const capture=async section=>{
    await page.locator('#practice').screenshot({path:path.join(dst,width+'-'+section+'.png')});
    const overflow=await page.evaluate(()=>['body','#practice','#table','#table-chosen','#table-fan'].filter(id=>{
      const e=document.querySelector(id);
      return e.clientWidth&&e.scrollWidth>e.clientWidth+2;
    }));
    assert.deepEqual(overflow,[],section);
    assert.deepEqual(errors,[]);
  };
  async function go(layout,question) {
    await page.fill('#prompt',question);
    await page.selectOption('#layout',layout);
    await click('#deal');
    assert.equal(await page.locator('#table').isVisible(),false);
    await click('#deal');
  }
  async function record(tag){
    const downloading=page.waitForEvent('download');
    await click('#export-deck');
    const dl=await downloading;
    const file=path.join(dst,width+'-'+tag+'.json');
    await dl.saveAs(file);
    const parsed=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.deepEqual(Object.keys(parsed).sort(),['cut','deck','picks','slots','version']);
    const {deck,picks,cut}=parsed;
    assert.equal(deck.length,78);
    assert.deepEqual(new Set(deck.map(c=>c.id)),new Set(Object.keys(kb.cards)));
    assert(deck.every(c=>['upright','reversed'].includes(c.side)));
    assert.equal(picks.length,new Set(picks).size);
    const result=picks.map(i=>deck[(cut+i)%78]);
    assert.deepEqual(await page.locator('#out .item h3').allTextContents(),result.map(c=>kb.cards[c.id].name+(c.side==='upright'?'正位':'逆位')));
    assert.deepEqual(await page.locator('#out .reading-card').evaluateAll(els=>els.map(i=>i.getAttribute('src'))),result.map(c=>'assets/deck/'+c.id+'.png'));
    console.log(width,tag,'cut',cut,'picks',picks.join(),result.map(c=>c.id+(c.side==='upright'?'+':'-')).join(' '));
    return parsed;
  }
  try{
    await page.goto(url);
    await click('#try');
    await page.fill('#prompt','我应该换工作吗？他什么时候联系我？');
    await click('#deal');
    assert.match(await page.textContent('#guard'),/问题太多/);
    assert.equal(await page.locator('#table').isVisible(),false);
    await go('time','这段关系会如何发展？');
    if(!reduce){
      await phase('shuffle');assert.equal(await page.locator('.packet-card').count(),78);
    }
    await phase('cut');
    await page.locator('#cut-depth').fill('27');
    assert.match(await page.textContent('#cut-label'),/27.*51/);
    await capture('cut');
    await click('#table-cut');
    await phase('pick');
    const original=await assertDeckVisible(page);
    await capture('pick');
    await click('[data-pick="0"]');
    await click('[data-pick="38"]');
    await assertDeckVisible(page,[0,38],original);
    await page.locator('#table-fan button').first().press('End');
    assert.equal(await page.locator('#table-fan :focus').getAttribute('data-pick'),'77');
    await page.keyboard.press('Enter');
    await phase('flip');
    await page.locator('.turn-card').first().click();
    await click('#table-flip');
    await phase('read');
    await page.locator('.turn-front img').evaluateAll(els=>Promise.all(els.map(img=>img.decode())));
    await capture('flip');
    const faces=await page.locator('.turn-front img').evaluateAll(els=>els.map(img=>[img.getAttribute('src'),img.classList.contains('inverted')]));
    await click('#table-read');
    const draw=await record('three');
    assert.equal(draw.cut,27);
    assert.deepEqual(draw.slots,['过去','现在','未来']);
    assert.deepEqual(draw.picks,[0,38,77]);
    assert.deepEqual(faces,draw.picks.map(i=>{const c=draw.deck[(draw.cut+i)%78]; return ['assets/deck/'+c.id+'.png',c.side==='reversed']}));
    await click('#again');
    await page.emulateMedia({reducedMotion:'reduce'});
    await go('compare','读研还是工作，各自的日常体验如何？');
    await phase('cut');
    await page.locator('#cut-depth').fill('77');
    await click('#table-cut');
    await phase('pick');
    await assertDeckVisible(page);
    const picks=[77,1,56,23,44];
    for(const i of picks)await click('[data-pick="'+i+'"]');
    await phase('flip');
    await click('#table-flip');
    await phase('read');
    await capture('five');
    await click('#table-read');
    const five=await record('five');
    assert.equal(five.cut,77);
    assert.deepEqual(five.picks,picks);
    await click('#again');
    await go('one','今天最值得注意什么？');
    await phase('cut');
    await click('#table-exit');
    assert.equal(await page.locator('#table').isVisible(),false);
    assert.equal(await page.locator('#out .item').count(),0);
    await page.check('#mode-quick');
    await go('one','给我一个提醒');
    const quick=await record('quick');
    assert.deepEqual(quick.picks,[0]);
    assert.equal(quick.cut,39);
    await click('#again');
    await click('#trialbox summary');await click('[data-sample="3"]');
    await click('#deal');await click('#deal');
    assert.equal(await page.locator('#export-deck').count(),0);
    assert.equal(await page.locator('#out .item').count(),3);
    assert.deepEqual(errors,[]);
  }catch(e){
    await page.screenshot({path:path.join(dst,width+'-failure.png')});
    console.error(errors);
    throw e;
  }finally{await page.close()}
}
if(require.main===module)(async()=>{
  const dst=fs.mkdtempSync(path.join(os.tmpdir(),'tarot-e2e-'));
  console.log('Artifacts',dst);
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    await exercise(browser,390,true,dst);
    await exercise(browser,1280,false,dst);
    console.log('PASS: shuffle, cut, single-screen deck, select, flip, JSON export, reading, reset, multi-question guard and fixed examples');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
