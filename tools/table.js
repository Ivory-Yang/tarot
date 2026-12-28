// The shuffled deck runs top to bottom. Picks retain their original, post-cut
// indices even after a neighbouring card has been lifted out of the fan.
function createTarotTable(engine, kb, onRead, onExit) {
  const get = id => document.getElementById(id);
  const table = get('table'), dialog = get('practice'), stock = get('table-stock');
  const chosen = get('table-chosen'), fan = get('table-fan'), depth = get('cut-depth');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Set();
  const pad = n => String(n).padStart(2, '0');
  const afterCut = ({deck, cut}) => deck.slice(cut).concat(deck.slice(0, cut));
  function selected(draw) {
    const order = afterCut(draw);
    return draw.picks.map(i => order[i]);
  }
  let draw, question, spread, page, pageSize, fanWidth, run = 0;
  const phase = () => table.dataset.phase;
  const focus = control => {
    if (dialog.open) control?.focus({preventScroll:true});
  };
  function stage(name, step, title, hint) {
    table.dataset.phase = name;
    get('table-step').textContent = title;
    get('table-hint').textContent = hint;
    Array.from(get('table-steps').children).forEach((item, i) => {
      item.classList.toggle('complete', i < step);
      if (i === step) item.setAttribute('aria-current','step');
      else item.removeAttribute('aria-current');
    });
    stock.hidden = step > 1;
    chosen.hidden = step < 2;
    get('table-skip').hidden = name !== 'shuffle';
    get('table-cutter').hidden = name !== 'cut';
    get('table-picking').hidden = name !== 'pick';
    get('table-flip').hidden = name !== 'flip';
    get('table-read').hidden = name !== 'read';
  }

  function motion(node, frames, duration) {
    if (reduced.matches || !node.animate) return;
    const animation = node.animate(frames, {duration, easing:'cubic-bezier(.33,.06,.22,1)'});
    active.add(animation);
    return animation.finished.catch(() => {}).finally(() => active.delete(animation));
  }
  function skipMotion() {
    active.forEach(animation => animation.finish());
  }
  get('table-skip').onclick = skipMotion;
  reduced.addEventListener?.('change', () => { if (reduced.matches) skipMotion(); });

  // Each card has its own edge, shadow, pitch and trajectory. Rank 0 is on top.
  function pose(rank, x = 0, y = 0, turn = 0, pitch = 25, yaw = 0) {
    return 'translate(-50%,-50%) translate('+x+'%,'+(y+(rank-38.5)*.154)+'%) '+
      'perspective(780px) rotateX('+pitch+'deg) rotateZ('+turn+'deg) rotateY('+yaw+'deg)';
  }
  async function shuffle() {
    const token = run;
    stage('shuffle', 0, '交错洗牌', '两叠各 39 张，依次交织成一副。');
    focus(get('table-skip'));
    const motions = draw.deck.map((_, i) => {
      const card = document.createElement('div');
      card.className = 'packet-card table-back';
      stock.append(card);
      const left = i % 2 === 0, d = left ? -1 : 1;
      const start = Math.floor(i/2) + (left ? 0 : 39);
      const edge = Math.floor(i/2) + 19;
      const drop = .29 + (77-i)/78 * .34;
      const split = pose(edge, d*70, -3, d*9, 30, -d*17);
      const bottom = pose(i, d*13, -1, d*2);
      const resting = pose(i);
      card.style.zIndex = 78-i;
      card.style.transform = resting;
      return motion(card, [
        {offset:0, transform:pose(start), zIndex:78-start},
        {offset:.12, transform:pose(start,d*40,left?-10:4,d*5,28,-d*10), zIndex:78-start},
        {offset:.24, transform:split, zIndex:78-i},
        {offset:drop, transform:split},
        {offset:drop+.095, transform:pose(i,d*38,-7,d*4,23,d*15)},
        {offset:drop+.19, transform:bottom},
        {offset:.84, transform:bottom},
        {offset:1, transform:resting}
      ], 2600);
    });
    await Promise.all(motions);
    if (run !== token) return;
    stage('cut', 1, '切开牌堆', '移动刻度选定位置，下叠将移到上方。');
    depth.value = draw.cut;
    previewCut();
    focus(depth);
  }
  function previewCut() {
    if (phase() !== 'cut') return;
    draw.cut = Number(depth.value);
    get('cut-label').textContent = '上叠 '+draw.cut+' 张　下叠 '+(78-draw.cut)+' 张';
    depth.setAttribute('aria-valuetext', get('cut-label').textContent);
    depth.style.setProperty('--fraction', (draw.cut-1)/76*100+'%');
    Array.from(stock.children).forEach((card,i) => {
      card.style.transform = i < draw.cut ? pose(i,-6,-1.9,-2) : pose(i,6,1.9,2);
    });
  }
  depth.oninput = previewCut;
  get('table-cut').onclick = async () => {
    if (phase() !== 'cut') return;
    const token = run;
    previewCut();
    stage('cutting', 1, '交换两叠牌', '切口下方的牌将成为新的顶牌。');
    const motions = Array.from(stock.children, (card,i) => {
      const d = i < draw.cut ? -1 : 1;
      const dest = (i - draw.cut + 78) % 78;
      const before = card.style.transform;
      const side = pose(i,d*65,6*d,9*d,25,d*8);
      card.style.zIndex = 78-dest;
      card.style.transform = pose(dest);
      return motion(card, [
        {offset:0, transform:before, zIndex:78-i},
        {offset:.38, transform:side, zIndex:78-i},
        {offset:.46, transform:side, zIndex:78-dest},
        {offset:.68, transform:pose(dest,d*43,-7*d,d*6,28,-d*8)},
        {offset:1, transform:pose(dest)}
      ], 1150);
    });
    await Promise.all(motions);
    if (token !== run) return;
    stock.replaceChildren();
    prepareSlots();
    picking();
    showPage(0, true);
    focus(fan.querySelector('button'));
  };

  function prepareSlots() {
    chosen.style.setProperty('--count',draw.slots.length);
    chosen.dataset.count = draw.slots.length;
    draw.slots.forEach((slot, i) => {
      const cell = document.createElement('div');
      cell.className = 'table-slot';
      cell.innerHTML = '<div class="slot-frame"><span class="slot-number">'+pad(i+1)+'</span></div>'+
        '<span class="slot-label"></span><div class="slot-name"></div>';
      cell.querySelector('.slot-label').textContent = slot;
      chosen.append(cell);
    });
  }
  function picking() {
    const n = draw.picks.length;
    stage('pick', 2, '第 '+(n+1)+' 张 · '+draw.slots[n], '已选 '+n+' / '+draw.slots.length+' 张。点选一张牌，可左右换组。');
    Array.from(chosen.children).forEach((cell, i) => cell.classList.toggle('current',i===n));
  }
  function hasCard(i) {
    return i >= 0 && i < 78 && !draw.picks.includes(i);
  }
  // Page the same unchanging fan so a touch target never shrinks to a sliver.
  function showPage(which, animate = false) {
    const width = fan.clientWidth;
    // The dialog can be closed while the two packets are still moving.
    // On reopening, layout is recalculated before taking any more picks.
    fanWidth = width;
    if (!width) return;
    pageSize = width >= 630 ? 13 : 6;
    page = Math.max(0, Math.min(which, 78/pageSize-1));
    const from = page * pageSize, to = from + pageSize;
    const size = Math.min(pageSize === 6 ? 102 : 113, width/(pageSize*.52+1.12));
    const step = (width-size*1.58)/(pageSize-1);
    const height = size*12/7;
    fan.style.height = Math.ceil(height+size*.64+18)+'px';
    fan.style.setProperty('--face',size+'px');
    fan.replaceChildren();
    for (let i = from; i < to; i++) {
      if (!hasCard(i)) continue;
      const x = i-from;
      const t = 2*x/(pageSize-1)-1;
      const angle = t*19;
      const button = document.createElement('button');
      button.dataset.pick = i;
      button.setAttribute('aria-label','抽取第 '+(i+1)+' 张牌');
      button.innerHTML = '<span class="table-back"></span>';
      button.style.left = (size*.29 + step*x)+'px';
      button.style.width = (i===to-1 ? size : step)+'px';
      button.style.top = (18+size*(.06+t*t*.39))+'px';
      button.style.setProperty('--angle',angle+'deg');
      fan.append(button);
      if (animate) motion(button, [
        {transform:'translate('+(width/2-size*.79-step*x)+'px,-25px) scale(.85)',opacity:.1},
        {transform:'translate(0,0) scale(1)',opacity:1}
      ], 400+x*12);
    }
    get('table-range').textContent = pad(from+1)+' – '+pad(to)+'　/　78';
    get('table-prev').disabled = from === 0;
    get('table-next').disabled = to === 78;
  }
  function changePage(delta) {
    if (phase() !== 'pick') return;
    const trigger = document.activeElement;
    showPage(page+delta, true);
    if (trigger.disabled) focus(fan.querySelector('button'));
  }
  get('table-prev').onclick = () => changePage(-1);
  get('table-next').onclick = () => changePage(1);
  new ResizeObserver(() => requestAnimationFrame(() => {
    if (phase() !== 'pick' || !dialog.open || fan.clientWidth === fanWidth) return;
    const pos = document.activeElement.dataset.pick;
    const index = pos === undefined ? (page*pageSize || 0) : Number(pos);
    showPage(Math.floor(index/(fan.clientWidth >= 630 ? 13 : 6)));
    if (pos !== undefined) focus(fan.querySelector('[data-pick="'+pos+'"]'));
  })).observe(fan);
  fan.onkeydown = event => {
    const i = Number(event.target.dataset.pick);
    const keys = {ArrowRight:i+1, ArrowLeft:i-1, Home:0, End:77, PageUp:i-pageSize, PageDown:i+pageSize};
    if (!Object.hasOwn(keys,event.key)) return;
    event.preventDefault();
    const delta = ['ArrowLeft','End','PageUp'].includes(event.key) ? -1 : 1;
    let index = keys[event.key];
    while (index >= 0 && index < 78 && !hasCard(index)) index+=delta;
    if (!hasCard(index)) return;
    if (Math.floor(index/pageSize) !== page) showPage(Math.floor(index/pageSize));
    focus(fan.querySelector('[data-pick="'+index+'"]'));
  };
  fan.onclick = event => {
    const source = event.target.closest('button[data-pick]');
    if (!source || phase() !== 'pick') return;
    const index = Number(source.dataset.pick);
    if (!hasCard(index)) return;
    const start = source.firstElementChild.getBoundingClientRect();
    const next = source.nextElementSibling || source.previousElementSibling;
    source.remove();
    const n = draw.picks.length;
    draw.picks.push(index);
    const card = selected(draw)[n], cell = chosen.children[n];
    const button = document.createElement('button');
    button.className = 'turn-card';
    button.innerHTML = '<span class="table-back"></span><span class="turn-front"><img alt=""></span>';
    const face = button.querySelector('img');
    face.src = 'assets/deck/'+card.id+'.png';
    if (card.side === 'reversed') face.className = 'inverted';
    button.setAttribute('aria-label','翻开第 '+(n+1)+' 张 · '+draw.slots[n]);
    button.disabled = true;
    cell.classList.remove('current');
    cell.querySelector('.slot-frame').replaceChildren(button);
    if (draw.picks.length === draw.slots.length) {
      stage('flip', 3, '翻开你的牌', '可逐张翻开，也可以一次翻开全部。');
      chosen.querySelectorAll('button').forEach(b => b.disabled = false);
      focus(get('table-flip'));
    } else {
      picking();
      focus(next);
    }
    const dest = button.getBoundingClientRect(), scale = start.width/dest.width*.86;
    const dx = start.left-dest.left+(start.width-dest.width)/2;
    const dy = start.top-dest.top+(start.height-dest.height)/2;
    motion(button.parentElement, [
      {transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')'},
      {transform:'translate('+(dx*.5)+'px,'+(dy*.35)+'px) scale(1.18)',offset:.54},
      {transform:'none'}
    ], 510);
  };

  async function flip(buttons) {
    if (phase() !== 'flip') return;
    const token = run, cards = selected(draw);
    const motions = buttons.map((button, j) => {
      const cell = button.closest('.table-slot');
      const n = Array.from(chosen.children).indexOf(cell);
      const item = cards[n];
      const name = kb.cards[item.id].name;
      const side = item.side === 'reversed' ? '逆位' : '正位';
      button.classList.add('open');
      button.disabled = true;
      button.setAttribute('aria-label',draw.slots[n]+' · '+name+' · '+side);
      const label = cell.querySelector('.slot-name');
      label.textContent = name;
      const tag = document.createElement('span');
      tag.textContent = side;
      label.append(tag);
      const pause = .075*j;
      motion(label, [{opacity:0},{opacity:0,offset:.55+pause},{opacity:1}],610+j*85);
      return motion(button, [
        {transform:'rotateY(0)'},
        {transform:'rotateY(0)',offset:pause},
        {transform:'translateY(-8%) rotateY(90deg) scale(1.08)',offset:.47+pause},
        {transform:'rotateY(180deg)'}
      ],610+j*85);
    });
    if (!chosen.querySelector('button:not(.open)')) {
      get('table-flip').disabled = true;
      await Promise.all(motions);
      if (token !== run) return;
      stage('read', 3, '牌阵已展开', '从左到右，按照抽取顺序对应各个牌位。');
      focus(get('table-read'));
    } else {
      focus(chosen.querySelector('button:not(.open)'));
    }
  }
  chosen.onclick = event => {
    const button = event.target.closest('button:not(.open)');
    if (button) flip([button]);
  };
  get('table-flip').onclick = () => flip(Array.from(chosen.querySelectorAll('button:not(.open)')));

  function close() {
    run++;
    active.forEach(animation => animation.cancel());
    chosen.replaceChildren();
    stock.replaceChildren();
    fan.replaceChildren();
    table.hidden = true;
    delete table.dataset.phase;
    dialog.classList.remove('on-table');
    get('table-exit').hidden = true;
    get('ptitle').textContent = '试读牌阵';
    get('trial-editor').hidden = false;
    get('table-question').textContent = '';
    draw = question = spread = null;
  }
  get('table-exit').onclick = () => { close(); onExit(); };
  get('table-read').onclick = () => {
    if (phase() !== 'read') return;
    const args = [question, spread, draw];
    close();
    onRead(...args);
  };
  function start(q, id, quick) {
    const layout = kb.spreads[id];
    const slots = layout.positions.map(position => position[0]);
    // Generate the complete order and orientations exactly once, for either mode.
    const record = {version:1, deck:engine.randomDeal(78), cut:39, picks:[], slots};
    if (quick) {
      record.picks = slots.map((_,i) => i);
      onRead(q,id,record);
      return;
    }
    draw = record;
    page = 0;
    question = q;
    spread = id;
    get('trial-editor').hidden = true;
    get('ptitle').textContent = layout.name;
    get('table-question').textContent = q;
    get('table-flip').disabled = false;
    get('table-exit').hidden = false;
    dialog.classList.add('on-table');
    dialog.scrollTop = 0;
    table.hidden = false;
    shuffle();
  }
  function download(record) {
    const blob = new Blob([JSON.stringify(record,null,2)],{type:'application/json'});
    const link = document.createElement('a');
    link.download = 'tarot-draw.json';
    link.href = URL.createObjectURL(blob);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href),30000);
  }
  return {start, selected, download};
}
