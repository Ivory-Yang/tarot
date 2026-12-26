// Run with Node 18+. Fixed, ordered inputs make every example exactly replayable.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const lines=name=>fs.readFileSync(path.join(root,'data',name),'utf8').trim().split(/\r?\n/);
const kb=require('../data/tarot.json');
const reader=require('./reader.js')(kb);
const marks=new Set(), questions=new Set(), pairs=new Set(), sections=new Set();
const labels={mind:'心意',fact:'事实核对',outcome:'发展',decision:'决定',timing:'时间',choice:'取舍',explore:'探索',health:'健康'};
const report=['# 100 道单题与多题拦截报告','',
  '固定牌序用于隔离问题、方向和牌位。每题核查预期提问类型、出牌次数、牌位、来源、主题、组合及反例隔离。通过指程序符合这些条件，不表示占卜结果得到验证。下文是实际引擎输出。',''];
const fixture=code=>code.split(' ').map(x=>({id:x.slice(0,3),side:x.endsWith('-')?'reversed':'upright'}));
function testRow(row,n) {
  const [spread,code,intent,question]=row.split('|');
  assert(!questions.has(question)); questions.add(question);
  const draw=fixture(code), layout=kb.spreads[spread];
  let calls=0;
  const r=reader.read(question,spread,count=>{calls++;assert.equal(count,draw.length);return draw});
  assert.equal(calls,1,question); assert.equal(r.status,'read',question); assert.equal(r.intent,intent,question);
  assert.equal(r.cards.length,layout.positions.length);
  assert.deepEqual(r.links.map(l=>[l.from,l.to]),layout.links);
  assert.ok(r.summary&&r.direction);
  const prose=[r.lens,r.direction,r.context,r.summary,...r.links.map(l=>l.text),...r.cards.flatMap(c=>[c.text,c.interpretation]),...r.links.map(l=>l.note)].join('');
  assert.doesNotMatch(prose,/undefined|null|一定会|必然|注定|肯定会|百分之|已经出轨|会死|保证成功|对方爱你|[0-9]+天后|无法回答|不能回答/);
  report.push('## '+String(n).padStart(3,'0')+'　'+question,'',layout.name+' · '+labels[intent],'',r.direction+r.lens,'');
  for(const [i,x] of r.cards.entries()){
    const {id,side}=draw[i], card=kb.cards[id], entry=card[side];
    assert.equal(x.slot,layout.positions[i][0]);assert.equal(x.id,id);assert.equal(x.side,side);
    assert.equal(x.ref.source,side==='upright'?'B':'D');
    assert.deepEqual(x.ref,entry.readings[1].ref);
    assert.equal(x.theme,entry.readings[1].alternatives[0]);assert.equal(x.axis,entry.application.axis);
    assert(x.interpretation&&x.focus&&x.pace);
    assert(x.text.includes(['fact','health'].includes(intent)?x.axis:entry.application.step));
    assert(!prose.includes(card.review_only.unsupported_example));
    assert(!JSON.stringify(r).includes('review_only'));
    marks.add(id+'_'+side);
    report.push('- **'+x.slot+' · '+card.name+(side==='upright'?'正位':'逆位')+'**　'+x.interpretation+' [释义出处]('+x.ref.url+')');
  }
  report.push('');
  for(const l of r.links){
    pairs.add(l.kind);
    assert(l.text.includes(r.cards[l.from].name)||l.kind==='对照');
    assert(l.text.includes(r.cards[l.to].name)||l.kind==='对照');
    if(l.note && !r.summary.includes(l.note)) report.push('- '+r.cards[l.from].name+' × '+r.cards[l.to].name+'　'+l.note);
    if(!l.note && l.kind!=='互补' && !['health','fact'].includes(intent)) report.push('- '+l.kind+'　'+l.text);
  }
  sections.add(spread);
  report.push('','**综合**　'+r.summary,'');
  if(r.context)report.push('**现实核对**　'+r.context,'');
}
lines('questions.psv').slice(1).forEach((line,i)=>testRow(line,i+1));
assert.equal(questions.size,100);assert.equal(marks.size,156);assert.equal(sections.size,6);
assert.equal(pairs.size,4);
report.push('## 多题检查','',reader.warning,'','以下输入都在抽牌之前返回提示，抽牌调用均为零。','');
const multi=lines('multi.txt');
for(const q of multi) {
  assert(!questions.has(q));questions.add(q);
  const r=reader.read(q,'path',()=>assert.fail('抽牌前漏拦 '+q));
  assert.deepEqual(r,{status:'split',message:reader.warning},q);
  report.push('- '+q);
}
for(const q of ['','？？','   ',null]) assert.equal(reader.read(q,'one',()=>assert.fail()).status,'empty');
for(const q of ['我应该如何判断我是否适合转行','我该辞职吗？还是再等等？','他问我“你还好吗？”我该怎么回？','工作和家庭怎样兼顾？','我和她还有没有机会复合？'])
  assert.equal(reader.preflight(q).status,'ready',q);
function run(code,spread='path',q='怎样看待这件事？') {return reader.read(q,spread,()=>fixture(code))}
assert.throws(()=>run('C06 C06 M09'));
assert.throws(()=>run('M99 C06 M09'));
assert.throws(()=>run('C06 M09'));
assert.throws(()=>run('C06','constructor'));
assert.throws(()=>reader.read('这件事如何？','one',()=>[{id:'M00',side:'unknown'}]));
// Counterfactual tests. Only the selected branch and actual pair may shape a result.
const a=run('C06 S02 M09'), b=run('C06- S02 M09'), c=run('M09 S02 C06');
assert.equal(a.cards[0].ref.source,'B');assert.equal(b.cards[0].ref.source,'D');
assert.notEqual(a.summary,b.summary);
assert.deepEqual(a.cards.slice(1),b.cards.slice(1));
assert.notEqual(a.cards[0].text,c.cards[2].text);
assert.equal(a.cards[0].theme,c.cards[2].theme);
assert.equal(run('M09 S04','pair').links[0].kind,'互补');
assert.equal(run('W08 S04','pair').links[0].kind,'张力');
assert.equal(run('P03 C02','pair').links[0].kind,'呼应');
assert(!JSON.stringify(run('S02 M09','pair')).includes('圣杯六'));
assert.notEqual(run('C06 S02 M09','path','前任还喜欢我吗').context,run('C06 S02 M09','path','回到原团队怎么谈分工').context);
// Check all editorial pair rules in both orders and flip either side.
const flip=x=>x.endsWith('-')?x.slice(0,-1):x+'-';
for(const {a,b,note} of kb.links) {
  for(const [x,y] of [[a,b],[b,a]]) {
    assert.equal(run(x+' '+y,'pair').links[0].note,note);
    assert.notEqual(run(flip(x)+' '+y,'pair').links[0].note,note);
  }
}
for(const [spread,layout] of Object.entries(kb.spreads)) {
  for(let i=0;i<30;i++){
    const r=reader.read('如何整理思路？',spread,reader.randomDeal);
    assert.equal(new Set(r.cards.map(c=>c.id)).size,layout.positions.length);
  }
}
// Labels already supplied by a reader take precedence over a fresh recommendation.
const study='我该选择Finance还是EmbodiedAI方向读研，各自会带来怎么样的日常体验？';
const end='这段男女朋友关系什么时候可能结束？';
const checks=[
  ['one','给我一个提醒，今天最值得留意什么？','C01'],
  ['pair','这件事还有什么盲点？','M09 S04'],
  ['path','怎样重新开始写作？','C06 S02 M09'],
  ['choice','去北京还是留在上海？','M06 M07 S04'],
  ['compare',study,'M14 C01- S02 P03 W10'],
  ['compare','读研和工作，两条路各自的日常有什么不同？','S04 P03 P08 M14 M00'],
  ['time','这段关系接下来的走向如何？','M10 C02 C10'],
  ['timing',end,'S14- M05- M08'],
  ['relation','我们之间现在的互动有什么值得留意的地方？','M06 C02 M05- M08'],
  ['deep','我该不该辞职？','S02 P03 W10 M11 M09']
];
const automated=new Set();
for(const [id,q,code] of checks) {
  const plan=reader.recommend(q);
  assert.equal(plan.spread,id,q);
  const r=run(code,'auto',q);
  assert.equal(r.spread,id); automated.add(id);
  assert.deepEqual(r.cards.map(c=>c.slot),kb.spreads[id].positions.map(p=>p[0]));
  assert(r.cards.every(c=>c.interpretation&&c.focus&&c.pace));
  assert.doesNotMatch(JSON.stringify(r),/undefined|注定|保证成功|百分之百|无法回答|一定会/);
}
assert.equal(automated.size,Object.keys(kb.spreads).length);
assert.deepEqual(reader.recommend(study).options,['Finance','Embodied AI']);
assert.deepEqual(reader.recommend(checks[5][1]).options,['读研','工作']);
assert.deepEqual(reader.recommend('甲和乙，哪个更适合读研？').options,['甲','乙']);
const compareDraw=checks[4][2], compare=run(compareDraw,'auto',study);
assert.deepEqual(compare.cards.map(c=>c.option),['','Finance','Finance','Embodied AI','Embodied AI']);
const swapped=run(compareDraw,'auto','我该选择Embodied AI还是Finance方向读研，各自的日常体验如何？');
assert.deepEqual(swapped.cards.map(c=>c.option),['','Embodied AI','Embodied AI','Finance','Finance']);
assert.notEqual(swapped.summary,compare.summary);
for(const q of ['我该读研还是工作，什么时候会录取？','选A还是B？我会升职吗？','他什么时候会分手，然后他会不会联系我？']){
  assert.equal(reader.read(q,'auto',()=>assert.fail('不得发牌')).status,'split',q);
}
const fixedStudy=run('C01- P03 M14','time',study);
const fixedEnd=run('S14- M05- M08','time',end);
for(const r of [fixedStudy,fixedEnd]){
  assert.equal(r.spread,'time');
  assert.deepEqual(r.cards.map(c=>c.slot),['过去','现在','未来']);
  assert(r.cards.every(c=>!c.option));
  assert(r.links.every(l=>l.note));
  assert.doesNotMatch(JSON.stringify(r),/冷暴力|名存实亡|内心空虚|注定|已经决定分手|[0-9]+[天周月]后/);
}
assert.match(fixedStudy.summary,/杯子.*星币三/);
assert.match(fixedEnd.summary,/高位.*剑.*狮口/);
assert.match(fixedEnd.direction,/偏缓/);
assert.doesNotMatch(run('C01 P03 M14','time',study).summary,/倒过来/);
assert.doesNotMatch(run('S14 M05- M08','time',end).summary,/前两张.*倒|国王的剑/);
assert.doesNotMatch(run('S14- M05- M08-','time',end).direction,/先有一段磨合/);
assert.doesNotMatch(run('M08 M05- S14-','time',end).direction,/力量在未来/);
assert.doesNotMatch(run('C01- P03 M14','time','我和他相处的走向如何？').direction,/具身智能|研究生/);
assert.notEqual(run('S14- M05- M08','timing',end).summary,fixedEnd.summary);
const repeat=run('M08 S05 C14','path','吵架后如何重新展开对话？');
assert.match(repeat.cards[2].interpretation,/现状位力量/);
assert.equal(repeat.cards.filter(c=>c.interpretation.includes(kb.contexts['协调'].relation)).length,1);
assert.doesNotMatch(run('S14- M05- M08','time','我和同事的关系将怎样变化？').cards[1].interpretation,/恋人/);
const cases=['# 从问题选阵，从原牌位解读','','以下两个例子保留了提问中的关键信息、牌序和方向，省略人名。正文由本地引擎输出。新抽建议只说明再问时适合哪种布局。',''];
for(const [q,r] of [[study,fixedStudy],[end,fixedEnd]]){
  const chosen=kb.spreads[reader.recommend(q).spread];
  cases.push('## '+q,'','原阵用过去、现在、未来。若重新提问，建议用 **'+chosen.name+'**，依次看'+chosen.positions.map(([s])=>s).join('、')+'。','','**'+r.direction+'**','');
  for(const c of r.cards)cases.push('### '+c.slot+' · '+c.name+(c.side==='reversed'?'逆位':'正位'),'',c.interpretation,'');
  cases.push('**合起来看**　'+r.summary,'');
  if(r.lens)cases.push(r.lens,'');
  cases.push('**现实核对**　'+r.context,'');
}
fs.writeFileSync(path.join(root,'docs','cases.md'),cases.join('\n'));
report.splice(2,0,'已通过 100 道单题和 '+multi.length+' 道多题。覆盖 78 张牌的全部正逆位、6 种牌阵、4 种组合关系。另测 '+kb.links.length+' 条专属组合说明的顺序互换和方向失配，'+automated.size+' 种牌阵的自动推荐、'+automated.size*30+' 次随机抽牌的数量和去重、3 道含选择或时间的多题拦截，以及[两组保留原牌位的试读](cases.md)。','');
fs.writeFileSync(path.join(root,'docs','test-report.md'),report.join('\n')+'\n');
console.log('PASS: 100 unique readings, '+multi.length+' split before draw, '+marks.size+' card orientations, '+sections.size+' fixed spreads, '+automated.size+' recommended spreads, '+pairs.size+' relations + counterfactual and random-deal checks');
