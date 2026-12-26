'use strict';
// Same offline engine in the reference page and the Node regression suite.
function createReader(kb) {
  const key=c=>c.id+(c.side==='reversed'?'-':'');
  const notes=new Map(kb.links.map(p=>[[p.a,p.b].sort().join('/'),p.note]));
  const warning='问题太多，不建议一次抽牌解答。请先选一个最想问的问题，其他问题可以分开抽牌。';
  const inquiry=/能不能|会不会|是不是|要不要|应不应该|该不该|想不想|还爱|喜不喜欢|有没有|能否|是否|何时|几时|多久|几天|时间|哪[里个种天家份边一]|什么时候|怎么|怎样|如何|为什么|为何|多少|多大|什么|[吗呢么]|该选|能[成过赚]|会[来回找联分复]|该[去留]|运势/;
  const alternative=/还是|二选一|选哪|哪个更|哪一个更|如何取舍|怎么取舍|两条路|两个(?:方向|方案|选项|专业)|两者|(?:和|与|跟|、|或).{1,30}(?:各自|分别).{0,14}(?:体验|日常|优缺点|利弊|挑战)|(?:对比|比较一下).{1,26}(?:和|与|跟|、)/;
  const comparison=/各自|分别|对比|比较|利弊|体验|日常|优劣|优缺点|挑战|区别|差别|两条路/;
  function preflight(input) {
    const q=(typeof input==='string'?input:'').normalize('NFKC').trim();
    if(!/[\p{L}\d]/u.test(q)) return {status:'empty',message:'先写下这次想问的一件事。'};
    // Reported speech is context. A quoted question on its own still counts.
    const clean=q.replace(/(说|问|写着|发来|发了|在想|心想|提到)(?:了|我)?[: ]?[“「"][^”」"]+[”」"]/g,'$1')
      .replace(/[?？]+/g,'?').replace(/([一二三四五六七八九\d]+)[、.）)]\s*/g,'\n');
    const parts=clean.split(/[?;\n。！!]+/).map(s=>s.trim()).filter(Boolean);
    const asks=parts.filter(s=>inquiry.test(s)||clean.includes(s+'?'));
    const clauses=clean.split(/[,，;。\n?]|(?:还有|另外|再问|以及|同时|顺便|并且|然后|还想知道|也想知道|还想问)/).map(s=>s.trim()).filter(Boolean);
    const signals=clauses.filter(s=>inquiry.test(s)&&! /^(如果|假如|即使|不管|无论|虽然|之前|我知道|我不确定|我不知道|他问|她问|朋友问|我曾问)/.test(s));
    const balanced=/如何|怎么|怎样|平衡|兼顾|协调|影响|之间|取舍|权衡|分配|区别|有关|关系到|共同/.test(clean);
    const domains=['感情|爱情|恋爱|婚姻|桃花','工作|事业|求职|学业','财运|财富|收入','健康|身体','家庭|家人'].filter(s=>new RegExp(s).test(clean));
    const list=domains.length>=2 && (/和|与|及|、|还有|跟|以及|也想|顺便|,|再看|都想|一起算|再算|再问/.test(clean)||domains.length>=3) && !balanced && !alternative.test(clean);
    const follow=/^(?:这|它|他|她)?(?:两者|两个方向|两个选项|两条路径?|它们)?(?:的)?(?:各自|分别|日常|优劣|优缺点|区别|差别)/;
    const parallel=alternative.test(clean)&&clauses.slice(1).some(s=>follow.test(s));
    const independent=/[?]\s*(?!还是|或是|或者)(?:还有|另外|再问|顺便|也想|以及|同时|第[二三]|我还想)/.test(clean)||
      /(?:两个|三个|多个|几件|几道|以下\d+个)问题|(?:吗|呢)\s*[^，。?！,]{1,24}(?:吗|呢|何时|多久|什么时候|怎么样|如何)|还想问|再问一下|顺便问/.test(clean)||
      (!parallel&&/分别(看|问|算|怎么样|如何|怎样|预测)/.test(clean))||
      /(?:吗|呢|么时候|能否|是否|会不会|要不要|能不能|该不该|有没有|是不是|多久|如何|什么时候).{0,30}(?:以及|还有|并且|同时|也想知道|还想知道|又|和|跟|及|然后|再|还)(?:他|她|我|我们|这件事)?(?:能否|是否|会不会|要不要|能不能|该不该|有没有|是不是|多久|如何|什么时候|何时|怎么|为什么)/.test(clean);
    const choices=alternative.test(clean)&&signals.length<=2&&parts.length<=2&&
      (parts.length===1||/^(还是|或是|或者)/.test(parts[1])||follow.test(parts[1]))&&
      !/(另外|同时|顺便|还想|以及)/.test(clean)&&
      !clauses.slice(1).some(s=>inquiry.test(s)&&!follow.test(s)&&!alternative.test(s)&&!/^(?:或是|或者)/.test(s));
    const extraChoice=alternative.test(clean)&&/(?:还是|二选一|选哪|哪个更|取舍).+?[,?;]\s*(?:我|他|她|我们|两边)?(?:何时|什么时候|为什么|能否|会不会|要不要|有没有|多久|能不能)/.test(clean);
    const topicList=/(?:工作|感情|事业|财运|健康|婚姻|爱情|学业|桃花|考试|升职|买房|家庭|恋爱|财富|收入)(?:、|和|及|跟|还有|与|,|以及|再看|再算)(?:工作|感情|事业|财运|健康|婚姻|爱情|学业|桃花|考试|升职|买房|家庭|恋爱|财富|收入)/.test(clean) &&
      !/平衡|兼顾|协调|影响|之间|取舍|权衡|分配|区别|有关|关系到|共同|一起安排|冲突|选哪/.test(clean);
    const multipleGoals=/(?:想法|心意|感觉|态度|喜不喜欢我|还爱我|想我|爱不爱我|是否喜欢我).{0,4}(?:以及|和|还有|跟|与|及|、|,).{0,10}(?:发展|未来|复合|结果|主动|联系|走向)|(?:是否|能否|会不会|能不能).{1,10}(?:以及|和|、|,)(?:原因|时间|结果|建议|几率)/.test(clean);
    const split=independent || list || (topicList&&!choices) || multipleGoals || extraChoice || (!choices && (asks.length>1 || signals.length>1)) ||
      (parts.length>1 && parts.every(s=>s.length<22) && !asks.length && !balanced) ||
      (clean.match(/[?]/g)?.length>=2&&!choices) ||
      (!choices && /(?:爱不爱|想不想|会不会|能不能|是否|能否|有没有|要不要|该不该|喜不喜欢|什么时候|何时|多久|为什么|怎么|如何).{1,20}(?:爱不爱|想不想|会不会|能不能|是否|能否|有没有|要不要|该不该|喜不喜欢|什么时候|何时|多久|为什么|怎么|如何)/.test(signals.join('，'))&&!/如果|假如|影响|取决于|不确定|如何判断|怎么判断|如何知道|怎么知道|怎样判断|怎么确定|如何确定/.test(clean));
    return split ? {status:'split',message:warning} : {status:'ready',message:'这次聚焦一个问题。'};
  }

  // Explicit, limited intents. No guessed backstory or generated third-party speech.
  const lenses=[
    ['health',/怀孕|病情|确诊|症状|身体健康|生病|得病|药物|停药|诊断|癌症|手术|抑郁症|死亡|寿命/,'健康方面，牌面适合用来整理担忧和准备要问的问题。判断身体状况请依据专业检查。'],
    ['fact',/出轨|劈腿|第三者|撒谎|说谎|骗我|隐瞒|偷了|作弊|监视|跟踪|泄密|背叛|造谣|丢失|偷看/,'核实这件事要靠可查的记录或当事人的说明。这里用牌面整理疑点，保留其他解释。'],
    ['timing',/多久|哪天|什么时候|几时|何时|几天|几月|哪一年|哪一刻|具体时间|多少天|多长时间|时机|何年|何月/,'问到时间，可以用牌面找进展信号。牌号不换算成日期。'],
    ['mind',/(他|她|对方|前任|领导|同事|爸爸|妈妈|老板|朋友|导师|父母|伴侣|客户|面试官).{0,15}(喜欢我|喜不喜欢|爱我|想我|想念|想复合|在乎|心意|心里|心情|想法|怎么想|怎么看我|看好我|怎么看待我|讨厌我|在想|后悔|满意|对我的感觉|什么感觉|为什么|为何|信任我)|(?:为什么|为何)(?:他|她|对方|前任)|暗恋我|对我有意思|对我有好感|还爱不爱/,'看这段互动时，可以对照对方说过的话和实际行动。牌面提供的是观察角度，对方的心意仍需本人表达。'],
    ['choice',alternative,'把两个选项放在同一标准下比较，再看各自需要验证的条件。'],
    ['decision',/要不要|该不该|应不应该|是否应该|适不适合|值不值得|值得.{0,12}吗|我该|我应该|适合我吗/,'做决定时，用这次的牌义检查选择条件，把最终取舍留给自己。'],
    ['outcome',/会不会|能不能|能否|能.*吗|会.*吗|结果|概率|几率|胜算|一定|成功吗|能成吗|走向|运势|财运怎么样|会.{0,8}什么影响|前景|发展趋势/,'看发展时，重点是哪些条件在推动或限制进展。下面给出观察方向，不把它当作结果保证。']
  ];
  const contexts=[
    [/读研|研究生|选导师|课题组/,'各找一位在读学生，请对方按上周的日程讲一遍。尤其听听遇到困难时谁参与、下一次怎样修改。'],
    [/复合|前任|点赞|断联|挽回/,'过去的感受与现在有没有持续、直接的沟通要分开看。'],
    [/分手|结束.{0,10}(关系|恋情)|(?:恋情|关系|感情).{0,12}结束/,'判断关系是否结束，以当事人的明确表态和之后的行动为准。暂时少了争执或联系，都可能有不同原因。'],
    [/告白|表白|暧昧|恋爱|喜欢我|相亲|约会/,'可以对照一次主动表达之后，有没有自愿、具体的回应。'],
    [/争吵|吵架|冷战|和好|道歉/,'区分发生分歧的事情和彼此表达分歧的方式。'],
    [/面试|录用|求职|投简历|应聘|offer/i,'把岗位要求、已经收到的反馈和仍待确认的条件分别列出。'],
    [/辞职|离职|跳槽|转行|换工作|新公司/,'分别写下想离开的原因和新方向实际能提供的条件。'],
    [/升职|晋升|加薪|涨薪/,'可以对照正式评定标准、可展示的成果和已经得到的反馈。'],
    [/合伙|合作|团队|同事|项目|分工/,'把分工、决定权和验收方式放到同一份约定里看。'],
    [/考试|考研|备考|复习|学习|成绩|考上/,'用一轮练习的结果核对准备情况，区分没学过与还不稳定的部分。'],
    [/收入|钱|财运|理财|投资|买房|负债|预算|存款|赚|贷款/,'把已知支出和能承受的波动列清楚，实际金额与收益要另行核算。'],
    [/父母|家人|家庭|孩子|妈妈|爸爸/,'分开记录家人明确说过的需求和你愿意承担的部分。'],
    [/朋友|友谊|友情|室友/,'可以比较彼此期待的联系频率与实际相处方式。'],
    [/创作|写作|作品|小说|绘画|设计/,'把自己想表达的东西和读者实际能看到的部分对照一下。'],
    [/官司|诉讼|合同|判决|仲裁/,'涉及权利和结果时，以文件和专业意见为准。'],
    [/搬家|城市|租房|留学|出国/,'把对新环境的期待和已经确认的生活条件分开。']
  ];
  // The plan depends on the question alone. A supplied spread is a separate decision.
  const romance=/男女朋友|男朋友|女朋友|女友|男友|恋人|分手|恋爱|恋情|伴侣|交往|结婚|婚姻|前任|复合|好感|告白|表白|暧昧|相亲|异地恋/;
  const relationship=/感情|关系|两个人|相处|吵架|和好|冷战|对方|我们之间/;
  const ending=/分手|分开|结束.{0,10}(关系|恋情|感情)|(?:恋情|关系|感情).{0,12}结束/;
  function domainOf(q) {
    if(romance.test(q))return 'relation';
    if(/读研|研究生|课题|读博|专业|学习|备考|考研|考试|读书|留学|学业|选课|成绩|学术|毕业|导师|学校/.test(q))return 'study';
    if(/工作|公司|岗位|同事|项目|团队|求职|上班|事业|转行|辞职|职业|面试|领导|跳槽|加薪|升职|上司|合伙|老板|入职|部门|实习/.test(q))return 'work';
    if(relationship.test(q)||/他|她|朋友|心意/.test(q))return 'relation';
    return '';
  }
  function optionsOf(q) {
    const pair=q.includes('还是')?q.split('还是'):
      q.split(/[,?]/)[0].split(/和|与|跟|、|或/);
    if(pair.length!==2)return [];
    const clean=s=>s.trim().replace(/^[,? ]+|[吗呢,? ]+$/g,'').replace(/embodied\s*ai/ig,'Embodied AI');
    const left=clean(clean(pair[0]).split(/[,?]/).pop().replace(/^(?:现在)?(?:我)?(?:要不要|该不该|应该|该|想|打算|要|适合)?(?:选择|选|是|对比|比较一下)?/,'').replace(/^.{1,8}(?:选择|选)(?=.+)/,''));
    const right=clean(pair[1].split(/[,?]/)[0].replace(/(?:方向读研|方向读博|更适合|比较好|更好|更合适|哪个好|哪一个好|哪个更|两条路|两个方向|各自|分别).*$/,''));
    return [left,right].every(x=>/^[\p{L}\p{N} .+#&-]{1,26}$/u.test(x))&&left!==right?[left,right]:[];
  }
  function recommend(question) {
    const guard=preflight(question);
    if(guard.status!=='ready')return guard;
    const q=question.normalize('NFKC').trim();
    const [intent,,lens]=lenses.find(([,re])=>re.test(q))||['explore',null,''];
    const options=intent==='choice'?optionsOf(q):[];
    const plan=(spread,reason)=>({status:'ready',intent,spread,options,reason,lens});
    if(['health','fact'].includes(intent))return plan('pair','先看最在意的线索，再找另一种解释，留出核实事实的空间。');
    if(intent==='choice')return comparison.test(q)?
      plan('compare','你想比较同一选择下的两种体验。两边各用一张看日常、一张看挑战，按同一项需求衡量。'):
      plan('choice','这次要在两条路之间做一个决定。先找取舍标准，再按提问顺序分别看两个方案。');
    if(intent==='timing')return plan('timing','你关心何时发生变化。先看进展快慢和牵制条件，再找可以观察的转折。');
    if(/单张|单牌|一张牌|一句提醒|今日提醒|今天最|一个重点|一个提醒/.test(q))return plan('one','你想抓住一个重点，一张牌就可以聚焦这件事。');
    if(intent==='mind'||/互动|如何相处|怎样相处|怎么相处|我们之间|彼此|双方|沟通模式/.test(q)&&domainOf(q)==='relation')
      return plan('relation','你在意彼此怎样回应。分开看关系基础、互动、分歧和可以调整的地方。');
    if(/两面|另一面|盲点|忽略|两张|正反面/.test(q))return plan('pair','在同一问题里，用第二张牌补充容易忽略的一面。');
    if(intent==='outcome'||/趋势|走向|未来|进展|演变|发展|接下来会/.test(q))
      return plan('time','你在问同一件事怎样变化。回看过去，辨认现在，再看条件延续时的未来走向。');
    if(intent==='decision'||/风险|资源|全面|复杂|利与弊|拆解/.test(q))
      return plan('deep','这个决定涉及多项条件，值得分清已有支持、现实限制和仍需核实的部分。');
    return plan('path','从你的处境出发，找到可能的阻碍，再看可尝试的一步。');
  }

  // These are editorial applications of one oriented card in one domain.
  // They do not assign a time card to a person, a major or a hidden intention.
  const roleReadings={
    study:{
      'C01-':{过去:'圣杯原本盛着不断涌出的水。杯口倒过来，放在过去，更像是说，最初的好奇还没找到能一直投入的事情。也许听介绍时很向往，真要把一周花在同一道题上，自己却没那么确定。'},
      P03:{现在:'拱门下，一人站在长凳上动手，另两人带着图样一起核对。在现在这个位置，兴趣有机会在做出东西、听见反馈、再动手修改的过程中变得具体。'},
      M14:{未来:'天使一脚踩在岸上，一脚伸进水里，两只杯子之间还有一道连续的水流。放在未来，值得期待的体验是能把几种方法接起来，慢慢摸清什么时候该独立钻研、什么时候该带着结果找人讨论。'}
    },
    relation:{
      'S14-':{过去:'国王端坐在高背椅上，手里握着用来裁断的剑。逆位落在过去，提示一种可能，有分歧时，谈话容易绕着谁有道理、谁说了算打转，真正需要一起做的决定却悬着。'},
      'M05-':{现在:'教皇面前的两个人朝向同一个权威，脚边放着交叉的钥匙。放到当下，逆位让人留意，两个人即使都认同彼此是恋人，对这份关系意味着哪些承诺，也可能各有理解。'},
      M08:{未来:'画面里的人俯下身，双手轻轻扶住狮口。放在未来，力量更像是有情绪时仍能把话说得平和而坚定。这样的耐心既能用来重新谈妥相处方式，也能用来清楚地说出自己的界限。'}
    }
  };
  function roleText(c) {
    const f='“'+c.focus+'”';
    switch(c.slot) {
      case '过去':return '回看过去，可以想想'+f+'是否曾影响当时的选择。';
      case '现在':return '现在最值得辨认的是'+f+'。';
      case '未来':return '照目前的条件发展，接下来的变化可能体现在'+f+'上。';
      case '当前节奏':return c.pace;
      case '牵制因素':return '事情能走多快，可能取决于'+f+'。';
      case '转折信号':return '看转折时，可以留意'+f+'。'+c.pace;
      case '关系基础':return '理解两人靠什么维系联系，可以先看'+f+'。';
      case '互动方式':return '把一次发起和一次回应连起来看，留意'+f+'。';
      case '分歧':return '如果双方看法有别，值得拿出来谈的是'+f+'。';
      case '调整空间':return '要让互动有所不同，可以试着'+c.step+'。';
      case '核心需求':case '衡量标准':return '放在两条路之前，这张牌建议用'+f+'来衡量两边。';
      case '选项一·日常':case '选项二·日常':return '走'+c.option+'这条路，日常里更容易感受到的主题是'+f+'。';
      case '选项一·挑战':case '选项二·挑战':return '对'+c.option+'来说，要提前考虑的难点在于'+f+'。';
      case '方案一':case '方案二':return '考虑'+c.option+'时，重点看'+f+'。';
      case '资源':return '这里可以借力的地方和'+f+'有关，先看看有哪些现成条件。';
      case '阻碍':return '如果事情迟迟没有进展，值得回头看一看'+f+'。';
      case '核实':return '先把'+f+'弄清楚再下判断。';
      case '行动':return c.text;
      case '补充':return '换个角度看，还要把'+f+'考虑进来。';
      default:return '在这个问题里，它让人留意'+f+'。';
    }
  }
  function interpret(c,domain,restricted,echo,romantic) {
    const scene=kb.cards[c.id].symbols[0].detail+'。';
    if(restricted)return scene+c.text;
    const paragraph=domain==='relation'&&!romantic?null:roleReadings[domain]?.[key(c)]?.[c.slot];
    if(paragraph)return paragraph;
    const image=scene+(c.side==='reversed'?'这张牌逆位，提示我们留意“'+c.theme+'”。':
      kb.cards[c.id].symbols[0].interpretation+'。');
    let example=kb.contexts[c.axis][domain]||'';
    if(echo){
      const prior=echo.name+'的“'+echo.focus+'”';
      if(c.option&&echo.option&&c.option!==echo.option)
        example='两条路都涉及'+c.axis+'。在'+echo.option+'这边，'+prior+'提供了另一个对照角度。';
      else if(c.slot==='阻碍'||c.slot==='分歧'||c.slot==='牵制因素')
        example='这也可能解释，为什么'+prior+'在实际相处或行动中并不容易。';
      else if(c.slot==='行动'||c.slot==='调整空间')
        example='这样做，正好能回应'+echo.slot+'位'+echo.name+'提出的“'+echo.focus+'”。';
      else example='联系'+prior+'来看，同一个主题到了'+c.slot+'位，重心转到了“'+c.focus+'”。';
    }
    return image+roleText(c)+example;
  }

  const tensions=[
    ['主动','休整','行动速度与恢复时间怎样兼顾'],
    ['连接','独处','哪些事要共同确认，哪些适合自己先想清楚'],
    ['表达','倾听','说出需要和听取回应如何衔接'],
    ['开放','边界','愿意尝试到哪一步，又在哪里停下'],
    ['稳定','变化','什么需要维持，什么可以调整'],
    ['澄清','想象','哪些能核实，哪些仍是想象'],
    ['留存','告别','哪些值得保留，哪些可以放下'],
    ['协调','分歧','先承认哪处分歧，才有机会协调'],
    ['负荷','滋养','现有支持能否承接这份负荷'],
    ['实践','评估','先试哪一步，再用什么标准评估']
  ];
  function line(slot,step) {
    switch(slot) {
      case '阻碍': return '如果想“'+step+'”，可能会卡在哪里？';
      case '资源': return '看看现有条件中，哪些能帮你'+step+'。';
      case '过去': return '回看已经发生的事，当时是否有机会'+step+'？';
      case '未来': return '如果当前条件延续，可以观察接下来是否更有空间'+step+'。';
      case '现在': return '先对照现在的情况，看是否适合'+step+'。';
      case '衡量标准': return '比较两条路时，都可以问自己，哪条路更有空间让我'+step+'？';
      case '方案一': case '方案二': return '沿着这条路走，能否'+step+'？';
      case '行动': return '可以先尝试'+step+'。';
      case '核实': return '要判断能否“'+step+'”，还需哪些实际信息？';
      case '补充': return '另一个角度是'+step+'。';
      default: return '可以尝试'+step+'。';
    }
  }
  function combine(a,b) {
    const names=a.name+'（'+a.slot+'）与'+b.name+'（'+b.slot+'）';
    const t=tensions.find(([x,y])=>(a.axis===x&&b.axis===y)||(a.axis===y&&b.axis===x));
    if(t) return {kind:'张力',text:names+'可以对照来看。'+t[2]+'？'};
    if(a.axis===b.axis) return {kind:'呼应',text:names+'都涉及“'+a.axis+'”。前者指向“'+a.step+'”，后者指向“'+b.step+'”。'};
    if(a.option&&b.option&&a.option!==b.option) return {kind:'对照',text:a.option+'考察“'+a.focus+'”，'+b.option+'考察“'+b.focus+'”。两边都要按同一标准查证。'};
    return {kind:'互补',text:names+'分别提示“'+a.step+'”与“'+b.step+'”。两点可以分别核对。'};
  }
  function read(question, spread, deal) {
    const guard=recommend(question);
    if(guard.status!=='ready') return guard;
    const {intent,options}=guard;
    if(spread==='auto')spread=guard.spread;
    if(!Object.hasOwn(kb.spreads,spread)) throw Error('未知牌阵');
    const layout=kb.spreads[spread];
    // No random call or access to a supplied draw before the preflight.
    const raw=deal(layout.positions.length);
    if(!Array.isArray(raw)||raw.length!==layout.positions.length||new Set(raw.map(x=>x.id)).size!==raw.length)
      throw Error('牌数或重复牌有误');
    const cards=raw.map(({id,side},i)=>{
      if(!Object.hasOwn(kb.cards,id)||!['upright','reversed'].includes(side)) throw Error('未知牌或方向');
      const c=kb.cards[id], entry=c[side], {axis,step,basis,focus,pace}=entry.application;
      const src=entry.readings.find(r=>r.ref.source===basis);
      const slot=layout.positions[i][0];
      const index=spread==='choice'?i-1:spread==='compare'?Math.floor((i-1)/2):-1;
      const option=index>=0?options[index]||['方案一','方案二'][index]:'';
      return {id,side,slot,option,name:c.name,axis,step,focus,pace,theme:src.alternatives[0],ref:src.ref,text:line(slot,step)};
    });
    const links=layout.links.map(([i,j])=>{
      const a=cards[i],b=cards[j];
      const note=notes.get([key(a),key(b)].sort().join('/'));
      return {from:i,to:j,...combine(a,b),note:note||''};
    });
    const domain=domainOf(question);
    const restricted=['health','fact'].includes(intent);
    const romantic=romance.test(question);
    for(const [i,item] of cards.entries()){
      if(restricted)item.text='在这个位置只取“'+item.axis+'”作为反思角度。';
      const echo=links.find(l=>l.to===i&&l.kind==='呼应');
      const localDomain=domainOf(item.option)||domain;
      item.interpretation=interpret(item,localDomain,restricted,echo&&localDomain?cards[echo.from]:null,romantic);
    }
    const [one,two,three,four,five]=cards;
    const [a,b,c,d,e]=cards.map(x=>'“'+x.focus+'”');
    const focus=spread==='time'?two:one;
    const strong=links.find(l=>l.note)||links.find(l=>l.kind==='张力'||l.kind==='呼应');
    let direction='这次最值得关注的是“'+focus.focus+'”。';
    let scope='',practical=contexts.find(([re])=>re.test(question))?.[1]||'',summary;
    switch(spread){
      case 'one':
        summary=kb.cards[one.id][one.side].reflection.text;
        break;
      case 'pair':
        summary=strong?.note||('从'+a+'看这件事，容易忽略'+b+'。把两点放在一起，再判断第一印象是否站得住。');
        break;
      case 'path':
        direction='要推进这件事，我会先试着'+three.step+'。';
        summary=(strong?.note&&strong.to===1?strong.note:'眼下的重点是'+a+'。如果一直没有进展，可以回头检查'+b+'。')+'下一步可以先'+three.step+'。';
        break;
      case 'deep':
        direction='这次取舍的关键在'+a+'，做决定前尤其需要核对'+d+'。';
        summary='面对'+a+'，可以从'+b+'寻找支持。遇到与'+c+'相关的困难，先核实'+d+'，再考虑是否适合'+five.step+'。';
        break;
      case 'choice':
        direction='用'+a+'来衡量两条路，'+two.option+'侧重'+b+'，'+three.option+'侧重'+c+'。';
        summary='对照同一项需求，走'+two.option+'这条路能否'+two.step+'？走'+three.option+'这条路又能否'+three.step+'？哪边的实际条件更能满足'+a+'，哪边就更值得优先考虑。';
        break;
      case 'compare':
        direction='选择时我会先看'+a+'。落到普通的一天，'+two.option+'的重点偏向'+b+'，'+four.option+'则偏向'+d+'。';
        summary='沿着'+two.option+'走，'+b+'是日常的主题，要看'+c+'会不会妨碍这种投入。换到'+four.option+'，日常更突出'+d+'，相应的考验是'+e+'。把两边最难熬的一天也算进去，再看哪边仍能满足你对'+a+'的需要。';
        break;
      case 'relation':
        direction='两个人之间，值得先从'+b+'理解目前的互动，再看分歧是不是落在'+c+'上。';
        summary='把维系关系的'+a+'与日常互动里的'+b+'放在一起看。如果两人在'+c+'上没有谈拢，可以试着'+four.step+'，再看双方怎样回应。';
        break;
      case 'timing':
        direction=one.pace+'影响进度的关键可能在于'+b+'。';
        summary='从'+a+'到'+c+'，中间要看'+b+'有没有变化。'+three.pace;
        break;
      case 'time': {
        const [past,now,next]=cards.map(key);
        direction='现在的重点是'+b+'。沿着这个方向，接下来的变化可能和'+c+'有关。';
        summary='从过去的'+a+'，到现在的'+b+'，事情的重心可能正在改变。接下来，可以从'+c+'看出这种变化能否延续。';
        if(links[0].note)summary=links[0].note+'顺着这个线索往后看，还要留意'+c+'。';
        else if(links[1].note)summary='把过去的'+a+'放在心里，再看后两张牌。'+links[1].note;
        else if(links[2].note)summary='中间的'+two.name+'提醒你把'+b+'放进考虑。'+links[2].note;
        if(intent==='choice'){
          scope='这三张分别代表过去、现在和未来，能帮助你找选择标准。两个选项都要用同一把尺子衡量。';
          direction='比较两条路，我会优先看'+b+'，再看长期能否兼顾'+c+'。';
        }
        if(domain==='study'&&now==='P03'&&next==='M14'){
          direction='我会优先考虑能和不同专长的人一起做项目、把反馈用到下一轮尝试里的方向。你可能在做出一点成果之后，才越来越觉得这件事有意思。';
          if(intent==='choice'&&/具身智能|embodied\s*ai/i.test(question)){
            direction+='如果具身智能组平时确实一起调试、一起验证，我会先去了解这个组。';
            if(/金融|finance/i.test(question))
              two.interpretation+='比如具身智能组一起排查抓取失败的原因，或金融组一起复查数据、修改假设，都符合这张牌的协作方式。';
          }
          summary=(past==='C01-'?'首尾两张都画了杯子。前面是倒过来的杯子，末尾的水已经能在两杯之间流动。中间的星币三给出了一种解释，兴趣也许要靠反复参与、得到回应，才慢慢稳定下来。':'回看过去的'+a+'，再看现在到未来的变化。'+links[1].note)+'因此，选方向时可以追问，遇到做不出来的一周，有没有人和你一起找原因，能不能留出时间再试一次？';
        }
        if(romantic&&now==='M05-'&&next==='M08'){
          summary=(past==='S14-'?'前两张坐在高位的人都倒了过来。从谁说了算，到两人是否认可同一份约定，分歧可能比一次谈话的输赢更深。画面也从国王的剑、教皇的权杖，转到轻扶狮口的双手。':'回到过去的'+a+'，当下尤其值得看双方对承诺的理解。力量牌提示双方仍有机会温和地表达分歧。')+'谈话平静下来以后，原有约定有没有被重新谈清，才是观察关系走向的关键。';
        }
        break;
      }
    }
    if(intent==='mind'){
      scope='牌面可以提示互动中的线索，对方的真实感受仍需要本人表达。';
      if(/喜欢|爱我|在乎|好感|暗恋/.test(question))direction='这次我会从“'+focus.focus+'”观察好感有没有落实在相处里。';
      if(/点赞/.test(question)){
        direction='点赞是一次互动，单凭这个动作还看不出喜欢的程度。';
        practical='留意点赞之后，有没有持续的双向交流。';
      }
    }
    if(intent==='timing'){
      // A future position is a tendency. An action, obstacle or resource cannot become a date.
      if(spread==='time')direction=three.name+'落在未来。'+three.pace;
      else if(spread!=='timing')direction='从'+focus.slot+'位看，'+focus.pace;
      scope='这次读的是相对节奏，牌号没有对应的日历日期。';
      if(domain==='relation'&&ending.test(question)){
        direction+='目前还看不出明确的分手时间。';
        if(spread==='time'&&key(three)==='M08')direction='我倾向于先有一段磨合。力量在未来位，缓和分歧的意味比突然决裂更强。能看出节奏偏缓，尚不能断定最后会分手或定出日期。';
        scope='';
        practical='如果谈完以后双方开始兑现新约定，更接近磨合。若有人明确提出结束交往，并据此改变了相处安排，那才是关系走向结束的实质信号。';
      }
    }
    if(intent==='outcome')scope='这是按当前条件推演的趋势，后续选择会影响结果。';
    if(restricted){
      const health=intent==='health';
      direction=health?'牌面不提供医学判断或生死预告。':'这组牌没有提供足以核实这件事的证据。';
      scope='';
      practical=health?'如果需要确认身体状况，请以专业检查为依据。':'先区分亲眼所见、他人转述和自己的推测，再决定要核实哪一项。';
      if(/怀孕/.test(question)) direction='是否怀孕需要通过检查确认。'+(cards.some(c=>c.id==='M03'&&c.side==='upright')?'皇后的照料和生长意象不能作为怀孕的证据。':'');
      if(/死亡|寿命/.test(question)) practical='如果担心的是某一次具体变化，可以说说现实中发生了什么。';
      summary=(!health||/死亡|寿命/.test(question))&&strong?.note||('这次可以讨论的是'+cards.map(c=>'“'+c.axis+'”').join('与')+'。'+
        (health?'可以用它们整理想要说清的感受。':'这些主题没有指出谁实际做了什么。'));
      for(const l of links) {
        if(l.note!==summary)l.note='';
        l.text=cards[l.from].name+'与'+cards[l.to].name+'可共同讨论“'+cards[l.from].axis+'”和“'+cards[l.to].axis+'”，不能由此核实事件。';
      }
    }
    return {status:'read',spread,intent,direction,lens:scope,context:practical,summary,cards,links};
  }
  function randomDeal(count) {
    const pool=Object.keys(kb.cards);
    return Array.from({length:count},()=>({
      id:pool.splice(Math.floor(Math.random()*pool.length),1)[0],
      side:Math.random()<0.5?'upright':'reversed'
    }));
  }
  return {preflight,recommend,read,randomDeal,warning};
}
if(typeof module!=='undefined' && module.exports) module.exports=createReader;
