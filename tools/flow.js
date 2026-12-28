// A reading keeps one post-shuffle deck. The cut changes only the starting index.
const $ = s => document.querySelector(s);
const kb = JSON.parse($('#data').textContent);
const engine = createReader(kb);
const flow = $('#flow'), input = $('#prompt'), select = $('#layout'), fan = $('#table-fan');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const deckFan=createDeckFan(fan);
const esc = s => String(s).replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[ch]);
const pad = n => String(n).padStart(2,'0');
const side = c => c.side==='upright' ? '正位' : '逆位';
const face = c => '<img src="assets/deck/'+c.id+'.png" class="'+c.side+'" alt="'+esc(kb.cards[c.id].name)+' · '+side(c)+'" draggable="false">';
const stage = () => flow.dataset.stage;
const stepOf = {ask:0,spread:1,shuffle:2,cut:3,cutting:3,pick:4,flip:5,read:5,result:6};
let plan, question, layout, draw, controller, reading, savedAt, deleting;
let generation=0;
const flipped = new Set();
const slots = () => kb.spreads[layout].positions;
const picked = i => draw.deck[(draw.cut + draw.picks[i]) % draw.deck.length];
const position = i => {
  const title=slots()[i][0];
  const which=layout==='choice'?i-1:layout==='compare'?Math.floor((i-1)/2):-1;
  return plan.options[which] ? title.replace(/^(方案|选项)[一二]/,plan.options[which]) : title;
};
function positionLabel(i) {
  const [name,role]=position(i).split('·');
  return role?'<span class="named">'+esc(name)+'<em>'+esc(role)+'</em></span>':esc(name);
}

// Fixed star field, independent of the random source used by the deck.
function decorate() {
  const stars=[];
  for(let i=1;i<=144;i++){
    const x=(i*103.83+Math.sin(i*23)*70+71)%720;
    const y=(i*317.13+Math.cos(i*31)*81+83)%620;
    const bright=i%7===0;
    stars.push('<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="'+(bright?1.2:.7)+'" opacity="'+(.16+(i%9)*.065)+'"/>');
  }
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="720" height="620" fill="#ffedc5">'+stars.join('')+'</svg>';
  $('#sky').style.setProperty('--stars','url("data:image/svg+xml,'+encodeURIComponent(svg)+'")');
  let ticks='';
  for(let i=0;i<180;i++){
    const rad=i*Math.PI/90;
    const point=r=>[Math.sin(rad)*r,Math.cos(rad)*r].map(n=>n.toFixed(2)).join(' ');
    ticks+='M'+point(257)+'L'+point(i%15===0?233:i%5===0?243:251);
  }
  $('#ticks').setAttribute('d',ticks);
}
decorate();

function enter(name) {
  const old=stage(), step=stepOf[name];
  flow.dataset.stage=name;
  const target=['ask','spread','stock','stock','table','table','result'][step];
  document.querySelectorAll('.page').forEach(el=>{el.hidden=el.id!==target;});
  $('#progress').hidden=step===0;
  $('#subject').hidden=step===0 || step===6;
  $('#subject').textContent=step && step!==6 ? question : '';
  $('#subject').classList.toggle('long',question?.length>85);
  $('#history').hidden=step!==0 && step!==6;
  $('#new-reading').hidden=step<2 || step===6;
  $('#progress').querySelectorAll('li').forEach((el,i)=>{
    el.classList.toggle('done',i<step);
    if(i===step)el.setAttribute('aria-current','step');
    else el.removeAttribute('aria-current');
  });
  document.title='星图塔罗 · '+$('#progress').children[step].textContent;
  if(stepOf[old]!==step) {
    window.scrollTo(0,0);
    $('#'+target+' h1')?.focus({preventScroll:true});
  }
}
function cancelAnimation() {
  generation++;
  controller?.destroy();
  controller=null;
}
function updateInput() {
  $('#guard').hidden=true;
  input.removeAttribute('aria-invalid');
  $('#counter').textContent=input.value.length+' / 500';
  $('#erase').hidden=!input.value;
  $('#daily').hidden=!!input.value.trim();
}
function fill(text) {
  input.value=text;
  updateInput();
  input.focus();
}
function reset() {
  cancelAnimation();
  question='';
  plan=layout=draw=reading=savedAt=null;
  input.value='';
  updateInput();
  flipped.clear();
  for (const id of ['out','slots','table-fan','table-chosen','past-list']) $('#'+id).replaceChildren();
  enter('ask');
}
input.oninput=updateInput;
input.onkeydown=e=>{
  if(!e.isComposing && e.key==='Enter' && (e.ctrlKey||e.metaKey)){e.preventDefault();prepare();}
};
$('#erase').onclick=()=>fill('');
document.querySelectorAll('[data-example]').forEach(b=>b.onclick=()=>fill(b.dataset.example));
$('#daily').onclick=()=>{
  input.value='今天最值得我留意的一件事是什么？';
  updateInput();
  prepare();
};
$('#next-spread').onclick=prepare;
$('#edit-question').onclick=()=>{enter('ask');input.focus({preventScroll:true});};
select.onchange=showPlan;
function prepare() {
  if(stage()!=='ask')return;
  question=input.value.trim();
  plan=engine.recommend(question);
  if(plan.status!=='ready'){
    $('#guard').textContent=plan.message;
    $('#guard').hidden=false;
    input.setAttribute('aria-invalid','true');
    input.focus();
    return;
  }
  select.replaceChildren();
  const label=id=>kb.spreads[id].name+' · '+kb.spreads[id].positions.length+' 张';
  select.add(new Option('推荐 · '+label(plan.spread),'auto'));
  for(const id of Object.keys(kb.spreads))select.add(new Option(label(id),id));
  select.value='auto';
  showPlan();
  enter('spread');
}
function showPlan() {
  layout=select.value==='auto'?plan.spread:select.value;
  $('#reason').textContent=layout===plan.spread?plan.reason:kb.spreads[layout].purpose;
  $('#slots').innerHTML=slots().map(([name,hint],i)=>
    '<li data-slot="'+esc(name)+'"><div class="mini"><span>'+pad(i+1)+'</span></div><b>'+
    esc(position(i))+'</b><p>'+esc(hint)+'</p></li>').join('');
}

// The Blender controller owns the animation only. Finishing or aborting it never deals cards.
function fallback() {
  controller?.destroy();
  controller=null;
  $('#ritual').hidden=true;
  $('#still').hidden=false;
}
function stockScreen(name,title,hint) {
  $('#ritual-title').textContent=title;
  $('#ritual-hint').textContent=hint;
  $('#skip-shuffle').hidden=name!=='shuffle';
  $('#cut-controls').hidden=name!=='cut';
  enter(name);
}
async function start(quick) {
  if(stage()!=='spread'||engine.preflight(question).status!=='ready')return;
  cancelAnimation();
  const token=generation;
  savedAt=null;
  flipped.clear();
  draw={version:1,deck:engine.randomDeal(78),cut:39,picks:[],slots:slots().map(s=>s[0])};
  if(quick){
    draw.picks=draw.slots.map((_,i)=>i);
    interpret();
    return;
  }
  $('#ritual').hidden=false;
  $('#still').hidden=true;
  stockScreen('shuffle','正在洗牌','在心里默念你的问题，让 78 张牌重新交错。');
  try {
    controller=createRitual($('#ritual'),rig,$('#still'));
    await controller.shuffle();
  }catch(err){if(token===generation)fallback();}
  if(token!==generation)return;
  stockScreen('cut','在哪里切牌？','拖动滑块选择切口，上方的牌会移到整副牌的下方。');
  $('#cut-depth').value=39;
  preview();
}
function preview() {
  const n=Number($('#cut-depth').value);
  $('#cut-value').value=n;
  $('#cut-depth').setAttribute('aria-valuetext','拿起 '+n+' 张，留下 '+(78-n)+' 张');
  try{controller?.preview(n);}catch(err){fallback();}
}
$('#begin').onclick=()=>start(false);
$('#quick').onclick=()=>start(true);
$('#skip-shuffle').onclick=()=>controller?.finish();
$('#cut-depth').oninput=preview;
$('#table-cut').onclick=async()=>{
  if(stage()!=='cut')return;
  const token=generation;
  draw.cut=Number($('#cut-depth').value);
  stockScreen('cutting','正在切牌','将上方 '+draw.cut+' 张牌移到底部。');
  try{await controller?.cut(draw.cut);}catch(err){if(token===generation)fallback();}
  if(token!==generation)return;
  cancelAnimation();
  tableScreen('pick');
  deckFan.open();
};
$('#new-reading').onclick=()=>$('#reset-dialog').showModal();
$('#confirm-reset').onclick=()=>{$('#reset-dialog').close();reset();};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());

function describeTable(name) {
  const count=draw.picks.length;
  const title=name==='pick'?'选出第 '+(count+1)+' 张牌':name==='flip'?'翻开你的牌':'你的牌阵';
  const hint=name==='pick'?'这一张代表「'+position(count)+'」　'+count+' / '+slots().length:
    name==='flip'?'轻触牌背逐张翻开，也可以一次翻开全部。':
    kb.spreads[layout].name+' · 共 '+draw.picks.length+' 张，按抽取顺序排列。';
  $('#table-title').textContent=title;
  $('#table-hint').textContent=hint;
  $('#table-picking').hidden=name!=='pick';
  $('#table-flip').hidden=name!=='flip';
  $('#table-read').hidden=name!=='read';
}
function tableScreen(name) {
  describeTable(name);
  $('#table-chosen').innerHTML=slots().map((_,i)=>{
    const label=name==='pick'?esc(draw.slots[i]):positionLabel(i);
    const card=name==='flip'?'<button class="drawn turn-card" data-turn="'+i+'" aria-label="翻开'+esc(position(i))+'"></button>':
      i<draw.picks.length?'<div class="drawn"></div>':'<div class="empty-slot">'+pad(i+1)+'</div>';
    return '<li class="'+(i===draw.picks.length?'pending':'')+'">'+card+'<div class="position">'+label+'</div></li>';
  }).join('');
  enter(name);
}
function moveCard(card,from) {
  if(reduced.matches || !card.animate)return;
  const to=card.getBoundingClientRect();
  const x=from.x+from.width/2-to.x-to.width/2;
  const y=from.y+from.height/2-to.y-to.height/2;
  card.animate([{transform:'translate('+x+'px,'+y+'px) scale('+(from.width/to.width)+')'},
    {transform:'none'}],{duration:420,easing:'cubic-bezier(.2,.74,.24,1)'});
}
fan.onclick=e=>{
  const btn=e.target.closest('[data-pick]');
  if(!btn||stage()!=='pick'||e.detail>1)return;
  const index=Number(btn.dataset.pick);
  if(draw.picks.includes(index))return;
  const keyboard=e.detail===0;
  draw.picks.push(index);
  const preload=new Image();
  preload.src='assets/deck/'+picked(draw.picks.length-1).id+'.png';
  if(draw.picks.length===slots().length){
    const origins=Array.from(document.querySelectorAll('#table-chosen .drawn'),el=>el.getBoundingClientRect());
    origins.push(btn.firstElementChild.getBoundingClientRect());
    tableScreen('flip');
    fan.replaceChildren();
    document.querySelectorAll('.turn-card').forEach((el,i)=>moveCard(el,origins[i]));
    if(keyboard)$('#table-chosen .turn-card').focus();
    return;
  }
  const item=$('#table-chosen .pending');
  item.classList.remove('pending');
  item.nextElementSibling.classList.add('pending');
  const card=item.firstElementChild;
  card.className='drawn';
  card.replaceChildren();
  moveCard(card,btn.firstElementChild.getBoundingClientRect());
  deckFan.take(btn,keyboard);
  describeTable('pick');
};
function turnCard(btn) {
  if(stage()!=='flip')return;
  const i=Number(btn.dataset.turn);
  if(flipped.has(i))return;
  flipped.add(i);
  const card=picked(i), item=btn.parentNode;
  const front=document.createElement('div');
  front.className='turned';
  front.innerHTML=face(card);
  btn.replaceWith(front);
  item.insertAdjacentHTML('beforeend','<div class="cardname">'+esc(kb.cards[card.id].name)+'</div><div class="side">'+side(card)+'</div>');
  if(flipped.size===draw.picks.length){
    describeTable('read');
    enter('read');
  }else $('#table-hint').textContent='已翻开 '+flipped.size+' / '+draw.picks.length+' 张，继续轻触剩下的牌背。';
}
$('#table-chosen').onclick=e=>{
  const btn=e.target.closest('[data-turn]');
  if(!btn)return;
  turnCard(btn);
  if(e.detail===0)($('#table-chosen .turn-card')||$('#table-read')).focus();
};
$('#table-flip').onclick=()=>{
  document.querySelectorAll('.turn-card').forEach(turnCard);
  $('#table-read').focus({preventScroll:true});
};
$('#table-read').onclick=()=>{if(stage()==='read')interpret();};

// The reader receives exactly the cards shown on the table, in position order.
function interpret() {
  reading=engine.read(question,layout,()=>draw.picks.map((_,i)=>picked(i)));
  if(reading.status!=='read'){
    const message=reading.message;
    reset();
    $('#guard').textContent=message;
    $('#guard').hidden=false;
    return;
  }
  renderReading();
}
function renderReading() {
  const {cards,links,direction,summary,lens,context}=reading;
  const top=cards.map((c,i)=>'<button data-go="'+i+'">'+face(c)+'<span>'+positionLabel(i)+
    '</span><span>'+esc(c.name)+' · '+side(c)+'</span></button>').join('');
  const items=cards.map((c,i)=>
    '<section class="item" id="card-'+i+'" tabindex="-1" data-id="'+c.id+'" data-side="'+c.side+'" data-slot="'+esc(c.slot)+'">'+
    '<p class="eyebrow">'+pad(i+1)+'　'+esc(position(i))+' · '+esc(slots()[i][1])+'</p>'+
    '<h3>'+esc(c.name)+'<span>'+side(c)+'</span></h3><p class="interpretation">'+esc(c.interpretation)+'</p>'+
    '<a href="library.html?card='+c.id+'&amp;side='+c.side+'" rel="noopener" target="_blank">查看图鉴与出处 ↗</a></section>').join('');
  const connections=links.length?'<details class="sources"><summary>这些牌之间有什么联系？</summary>'+
    links.map(l=>'<p><b>'+esc(cards[l.from].name+' × '+cards[l.to].name)+'</b>　'+esc(l.note||l.text)+'</p>').join('')+'</details>':'';
  $('#out').innerHTML='<p class="eyebrow">'+esc(kb.spreads[layout].name)+' · '+cards.length+' 张牌</p>'+
    '<h1 tabindex="-1">'+esc(question)+'</h1><div class="result-cards">'+top+'</div>'+
    '<article><div class="overview"><h2>回应你的问题</h2><p class="direction">'+esc(direction)+'</p>'+
    (lens?'<p class="tiny">'+esc(lens)+'</p>':'')+'</div>'+
    '<p class="tiny">牌面采用星图版插画。下文的画面细节来自韦特塔罗（RWS）原版图像。</p>'+
    items+'<div class="closing"><h2>'+(cards.length===1?'给你的提醒':'把这些牌连起来看')+'</h2>'+
    '<p class="summary">'+esc(summary)+'</p>'+(context?'<p>'+esc(context)+'</p>':'')+'</div>'+connections+'</article>';
  showSaved();
  enter('result');
}
$('#out').onclick=e=>{
  const button=e.target.closest('[data-go]');
  if(!button)return;
  const item=$('#card-'+button.dataset.go);
  item.focus({preventScroll:true});
  item.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'start'});
};
$('#again').onclick=reset;
function download(name,text,mime) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:mime+';charset=utf-8'}));
  a.download=name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
$('#export-deck').onclick=()=>download('tarot-draw.json',JSON.stringify(draw,null,2),'application/json');
$('#export-text').onclick=()=>{
  const lines=['星图塔罗 · '+kb.spreads[layout].name,question,reading.direction,reading.lens,
    ...reading.cards.map((c,i)=>pad(i+1)+' '+position(i)+' · '+c.name+' '+side(c)+'\n'+c.interpretation),
    reading.summary,reading.context,'解读仅供自我探索，图像细节参考韦特塔罗（RWS）。'];
  download('tarot-reading.txt',lines.filter(Boolean).join('\n\n'),'text/plain');
};

// Save only on request. Saved text is a snapshot so later edits to the reader
// won't silently change an earlier answer. Rebuild all identifiers from the draw.
const historyKey='astra.readings.v1';
function getHistory() {
  const entries=JSON.parse(localStorage.getItem(historyKey)||'[]');
  if(!Array.isArray(entries))throw Error('Invalid history');
  return entries;
}
function showSaved() {
  $('#save-reading').disabled=!!savedAt;
  $('#save-reading span').textContent=savedAt?'已保存':'保存解读';
  $('#save-status').textContent=savedAt?'已于 '+new Date(savedAt).toLocaleString('zh-CN')+' 保存在本机。':'保存后，可在「我的解读」中回看。';
}
$('#save-reading').onclick=()=>{
  if(savedAt||stage()!=='result')return;
  try{
    const time=Date.now();
    const previous=getHistory();
    const {direction,summary,lens,context,cards,links}=reading;
    const text={direction,summary,lens,context,interpretations:cards.map(c=>c.interpretation),pairs:links.map(l=>l.note||l.text)};
    previous.unshift({time,question,layout,draw,text,options:plan.options});
    localStorage.setItem(historyKey,JSON.stringify(previous));
    savedAt=time;
    showSaved();
  }catch(err){$('#save-status').textContent='浏览器暂时无法保存，请先下载文字和牌序。';}
};
function restore(entry) {
  const {draw:d,layout:id,question:q,text,options,time}=entry;
  const positions=kb.spreads[id].positions;
  const n=positions.length;
  const valid=d.version===1 && d.deck.length===78 && new Set(d.deck.map(c=>c.id)).size===78 &&
    d.deck.every(c=>Object.hasOwn(kb.cards,c.id) && ['upright','reversed'].includes(c.side)) &&
    Number.isInteger(d.cut) && d.cut>0 && d.cut<78 && d.picks.length===n && new Set(d.picks).size===n &&
    d.picks.every(i=>Number.isInteger(i) && i>=0 && i<78) &&
    d.slots.length===n && d.slots.every((slot,i)=>slot===positions[i][0]) && text.interpretations.length===n;
  if(!valid)throw Error('Invalid draw');
  const cards=d.picks.map((index,i)=>{
    const {id:cid,side}=d.deck[(d.cut+index)%78];
    return {id:cid,name:kb.cards[cid].name,side,slot:d.slots[i],interpretation:text.interpretations[i]};
  });
  const links=kb.spreads[id].links.map(([from,to],i)=>({from,to,text:text.pairs[i]}));
  plan={options};
  question=q;
  layout=id;
  draw=d;
  reading={...text,cards,links};
  savedAt=time;
  $('#past').close();
  renderReading();
}
function listHistory() {
  const list=$('#past-list');
  list.replaceChildren();
  try{
    const saved=getHistory();
    if(!saved.length)list.textContent='还没有保存过解读。完成抽牌后，点「保存解读」就能在这里找到它。';
    for(const entry of saved){
      const row=document.createElement('div');
      row.innerHTML='<button class="open-reading"><small>'+esc(new Date(entry.time).toLocaleString('zh-CN'))+' · '+
        esc(kb.spreads[entry.layout]?.name||'已保存')+'</small>'+esc(entry.question)+'</button><button class="delete-reading">删除</button>';
      row.firstElementChild.onclick=()=>{
        try{restore(entry);}catch(err){row.firstElementChild.textContent='这条记录不完整，无法打开。';}
      };
      row.lastElementChild.onclick=()=>{deleting=entry.time;$('#delete-dialog').showModal();};
      list.append(row);
    }
  }catch(err){list.textContent='无法读取本地记录，请检查浏览器的存储设置。';}
}
$('#history').onclick=()=>{listHistory();$('#past').showModal();};
$('#delete-reading').onclick=()=>{
  $('#delete-dialog').close();
  try{
    const rest=getHistory().filter(entry=>entry.time!==deleting);
    localStorage.setItem(historyKey,JSON.stringify(rest));
    if(savedAt===deleting){savedAt=null;showSaved();}
    listHistory();
  }catch(err){$('#past-list').textContent='删除失败，请检查浏览器的存储设置。';}
};
$('#watch').onclick=()=>{
  $('#film').showModal();
  $('#film video').play().catch(()=>{});
};
$('#film').onclose=()=>$('#film video').pause();
