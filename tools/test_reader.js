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
for(const draw of ['C10- P03 M14','C09- P03 M14','C01- P03- M14','C01- P03 M14-','C01- C02 M14','C01- P03 C14'])
  assert.doesNotMatch(run(draw,'time',study).summary,/倒过来的杯子|末尾的水已经能在两杯之间流动/);
for(const draw of ['S13- M05- M08','S14- M05 M08','S14- M05- M08-','S14- M05- C14'])
  assert.doesNotMatch(run(draw,'time',end).summary,/前两张坐在高位的人都倒了过来/);
assert.doesNotMatch(run('S14 M05- M08','time',end).summary,/前两张.*倒|国王的剑/);
assert.doesNotMatch(run('S14- M05- M08-','time',end).direction,/先有一段磨合/);
assert.doesNotMatch(run('M08 M05- S14-','time',end).direction,/力量在未来/);
assert.doesNotMatch(run('C01- P03 M14','time','我和他相处的走向如何？').direction,/具身智能|研究生/);
assert.notEqual(run('S14- M05- M08','timing',end).summary,fixedEnd.summary);
const repeat=run('M08 S05 C14','path','吵架后如何重新展开对话？');
assert.match(repeat.cards[2].interpretation,/现状位力量/);
assert.equal(repeat.cards.filter(c=>c.interpretation.includes(kb.contexts['协调'].relation)).length,1);
assert.doesNotMatch(run('S14- M05- M08','time','我和同事的关系将怎样变化？').cards[1].interpretation,/恋人/);
// Extra preflights combine missing punctuation, compact noun phrases and
// speech reported as background. No rejected request may consume a draw.
const bundledQuestions=[
  "他对我的想法，我们还有机会吗",
  "我想知道这段关系的发展和他对我的想法",
  "他喜欢我吗什么时候找我",
  "他怎么看我 以后会在一起吗",
  "我想知道工作怎么样 还有什么时候脱单",
  "他会来找我吗 为什么不理我",
  "他会不会跟我复合以及我该怎么做",
  "他对我是什么感觉会主动联系吗",
  "他现在对我的看法和我们未来走向",
  "他对我的感情 什么时候会来找我",
  "我的情感、事业和财运怎么样",
  "我和他能不能复合 大概什么时候",
  "他还爱我吗，如果爱还会回来吗",
  "我该读研还是工作，什么时候会录取？",
  "我想知道他的想法以及我们还有没有可能",
  "我会拿到offer吗薪资怎么样",
  "我和前任有机会吗多久会复合",
  "她对我有好感吗 我需要主动追吗",
  "近期爱情事业学业怎么样",
  "爱情、事业运如何",
  "他爱我吗，他的想法是什么",
  "他对我的感觉和他接下来的行动",
  "他还会回来找我嘛我该怎么办",
  "我该怎么做他才会回来，他还想我吗",
  "我想问工作和情感近况",
  "想看近期财运跟事业运",
  "我和前任未来走向 还有新桃花吗",
  "他什么时候找我，我要不要主动",
  "他对我的想法和未来会不会有发展",
  "他爱我吗还会回来吗",
  "我能不能和他复合，他现在什么想法",
  "他是否爱我 什么时候结婚",
  "想知道他到底在不在乎我，会不会回头",
  "他还喜欢我吗？如果喜欢我为什么不联系我？"
];
for(const q of bundledQuestions) {
  assert.deepEqual(reader.read(q,'auto',()=>assert.fail('预检漏拦 '+q)),{status:'split',message:reader.warning},q);
}
for(const q of [
  "我最近的情感状况",
  "最近的情感状态怎么样",
  "我想看看自己的桃花运如何",
  "我们还有复合的可能吗",
  "他想不想和我复合",
  "我和前任分开半年了，还可以复合吗",
  "他会回来找我复合吗",
  "如果他联系我，我该怎么回",
  "他最近不回消息，我该怎么理解",
  "我和他未来三个月感情如何",
  "我们还有没有可能在一起",
  "我会遇到正缘吗",
  "什么时候能脱单",
  "我和他适合在一起吗",
  "想请问TA怎么看我",
  "他对我是否有感觉",
  "他还想着我吗",
  "我想知道他为什么不回我消息",
  "怎样知道他是不是喜欢我",
  "我该如何判断自己是否适合转行",
  "换工作会影响我的感情吗",
  "我想看看工作和家庭怎么平衡",
  "我该去北京还是上海，两边的日常有什么区别？",
  "考研和考公，哪一个更适合我",
  "读研还是工作，哪个更适合我？",
  "考虑到他的想法，我该怎么和他聊",
  "最近分手后情绪很低落，怎么调整",
  "他以前说喜欢我，我们还会复合吗",
  "他说喜欢我，我该信吗",
  "看一下我最近的情感状态和未来的走向",
  "上次他来找我后，我们还有机会吗",
  "我和他以后能不能走到一起",
  "我没想好是辞职还是再等一等，这两条路各有什么利弊",
  "我跟他最近的感情状态怎么样",
  "如何判断对方有没有好感",
  "我想知道这份工作适不适合我",
  "我为什么总是先想他会不会离开我",
  "他是不是还是喜欢我",
  "他还喜欢我吗",
  "我们关系未来的走向是什么",
  "未来三个月的求职运势怎么样",
  "我这场面试有机会过吗",
  "我想知道最近的情感状况",
  "我还会有新感情吗",
  "你怎么看我和TA的关系？",
  "他对我什么感觉",
  "我想知道我们关系的现状和走向",
  "她对我到底是什么态度",
  "他会不会主动找我和好",
  "上海vs北京，哪一个适合我",
  "他对我是不是有好感"
])assert.equal(reader.preflight(q).status,'ready',q);
for(const [spread,q] of [
  ['time','我最近的情感状况'],['time','我想看看自己的桃花运如何'],['time','我和她最近的感情状态怎么样'],
  ['time','我和前任分开半年了，还可以复合吗'],['relation','TA对我到底是什么想法？'],
  ['time','我会拿到这份offer吗'],['time','我能考上吗'],['timing','什么时候能收到面试结果？'],
  ['compare','我该去北京还是上海，两边的日常有什么区别？'],['choice','读研和工作，哪个更适合我？']
])assert.equal(reader.recommend(q).spread,spread,q);
for(const q of ['我的身体怎么样？','我最近的健康状况','我这次体检会有问题吗？']){
  const r=run('M13 M16','pair',q);
  assert.equal(r.intent,'health');
  assert.match(r.direction,/医学判断/);
}
const mood='我最近的情感状况', moodDraw='S03 S07- C14-';
const recent=run(moodDraw,'auto',mood);
assert.match(recent.direction,/身不由己|回应.*距离/);
assert.match(recent.summary,/失望|受伤/);
assert.doesNotMatch(recent.direction,/复合|心动|有人追|分手/);
assert.notEqual(recent.direction,run('S03 S07 C14-','auto',mood).direction);
assert.notEqual(recent.direction,run('S03 S07- C14','auto',mood).direction);
assert.notEqual(recent.summary,run('S03- S07- C14-','auto',mood).summary);
assert.notEqual(recent.summary,run('S03 C14- S07-','auto',mood).summary);
const byTopic=['我最近的情感状况','我们还能复合吗','他还会联系我吗','我和他现在的感情状态如何','我会拿到这份offer吗','我能考上吗']
  .map(q=>run('C04 W08 P12','auto',q));
assert.equal(new Set(byTopic.map(r=>r.direction)).size,byTopic.length);
assert.equal(new Set(byTopic.map(r=>r.context)).size,byTopic.length);
assert.match(byTopic[1].direction,/复合|重建/);
assert.match(byTopic[2].direction,/联系/);
assert.match(byTopic[4].context,/面试|录用|岗位/);
assert.match(byTopic[5].context,/限时|练习|考试/);
for (const [i,id] of Object.keys(kb.cards).entries()){
  const ids=Object.keys(kb.cards);
  const pair=['','-'].map(s=>run(ids[(i+1)%ids.length]+' '+id+s+' '+ids[(i+2)%ids.length],'time',mood));
  assert.notEqual(pair[0].direction,pair[1].direction,id);
  assert.notEqual(pair[0].cards[1].interpretation,pair[1].cards[1].interpretation,id);
  for(const r of pair)assert.doesNotMatch(JSON.stringify(r),/undefined|null|注定|肯定会|一定会|无法回答|百分之百/);
}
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
report.splice(2,0,'已通过 100 道单题和 '+multi.length+' 道多题，另测 '+bundledQuestions.length+' 道口语化多题及 78 张牌正逆位在近期情感问题中的差异。覆盖 78 张牌的全部正逆位、6 种牌阵、4 种组合关系。另测 '+kb.links.length+' 条专属组合说明的顺序互换和方向失配，'+automated.size+' 种牌阵的自动推荐、'+automated.size*30+' 次随机抽牌的数量和去重、3 道含选择或时间的多题拦截，以及[两组保留原牌位的试读](cases.md)。','');
fs.writeFileSync(path.join(root,'docs','test-report.md'),report.join('\n')+'\n');
console.log('PASS: 100 unique readings, '+multi.length+' split before draw, '+marks.size+' card orientations, '+sections.size+' fixed spreads, '+automated.size+' recommended spreads, '+pairs.size+' relations + counterfactual and random-deal checks');
