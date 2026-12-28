// Shared by the reading page and library. Positions refer to the cut deck,
// including the empty spaces left by previously drawn cards.
function createDeckFan(fan) {
  const count=78;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let positions=[];

  function layout(opening=false) {
    const w=fan.clientWidth, h=fan.clientHeight;
    if(!w||!h||!fan.childElementCount)return;
    // Find the largest card size that fits, reserving room for the arc,
    // a small gap between rows, and the tilted corners of the outside cards.
    let size=0, rows=0, cols=0;
    for(let r=2;r<=11;r++){
      const c=Math.ceil(count/r);
      const candidate=Math.min(w/(c*1.06+.36),h/(r*1.92+.52),90);
      if(candidate>size){size=candidate;rows=r;cols=c;}
    }
    const step=Math.min((w-.36*size)/cols,size*1.36);
    const pitch=Math.min((h-.52*size)/rows,size*2.14);
    const bow=Math.min(size*.39,w*.048);
    const top=(h-bow-pitch*rows)/2;
    const short=rows*cols-count;
    const tilt=Math.atan(4*bow/((cols-1)*step));
    positions=[];
    for(let row=0;row<rows;row++){
      const n=cols-Number(row<Math.floor(short/2)||row>=rows-Math.ceil(short/2));
      for(let col=0;col<n;col++){
        const d=(2*col-n+1)/(cols-1);
        positions.push({row,x:w/2+(col-(n-1)/2)*step,y:top+(row+.5)*pitch+bow*d*d,angle:d*tilt});
      }
    }
    fan.style.setProperty('--card-size',size+'px');
    fan.style.setProperty('--cell-width',step+'px');
    fan.style.setProperty('--cell-height',pitch+'px');
    for(const button of fan.children){
      const i=Number(button.dataset.pick);
      const {x,y,angle}=positions[i];
      button.style.left=x+'px';
      button.style.top=y+'px';
      button.style.setProperty('--angle',angle+'rad');
      if(opening&&!reduced.matches&&button.animate){
        button.firstElementChild.animate([
          {translate:(w/2-x)+'px '+(h/2-y)+'px',scale:.82,rotate:(-angle)+'rad'},
          {translate:'0px 0px',scale:1,rotate:'0rad'}
        ],{duration:440,delay:i*2,fill:'backwards',easing:'cubic-bezier(.18,.65,.28,1)'});
      }
    }
  }
  new ResizeObserver(()=>layout()).observe(fan);

  function open() {
    const cards=document.createDocumentFragment();
    for(let i=0;i<count;i++){
      const button=document.createElement('button');
      button.type='button';
      button.dataset.pick=i;
      button.tabIndex=i===0?0:-1;
      button.setAttribute('aria-label','抽取第 '+(i+1)+' 张牌');
      button.innerHTML='<span class="fan-back"><i>'+String(i+1).padStart(2,'0')+'</i></span>';
      cards.append(button);
    }
    fan.replaceChildren(cards);
    layout(true);
  }
  function pointTo(button) {
    const old=fan.querySelector('[tabindex="0"]');
    if(old)old.tabIndex=-1;
    if(button)button.tabIndex=0;
  }
  fan.onfocusin=event=>pointTo(event.target);
  fan.onkeydown=event=>{
    const {key,target}=event;
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(key))return;
    event.preventDefault();
    let next;
    if(key==='Home')next=fan.firstElementChild;
    if(key==='End')next=fan.lastElementChild;
    if(key==='ArrowLeft')next=target.previousElementSibling;
    if(key==='ArrowRight')next=target.nextElementSibling;
    if(key==='ArrowUp'||key==='ArrowDown'){
      const {x,row}=positions[target.dataset.pick];
      const dest=row+(key==='ArrowDown'?1:-1);
      let distance=Infinity;
      for(const button of fan.children){
        const p=positions[button.dataset.pick];
        if(p.row===dest && Math.abs(p.x-x)<distance){
          distance=Math.abs(p.x-x);
          next=button;
        }
      }
    }
    next?.focus({preventScroll:true});
  };
  function take(button,keyboard) {
    const next=button.nextElementSibling||button.previousElementSibling;
    button.remove();
    pointTo(next);
    if(keyboard)next?.focus({preventScroll:true});
  }
  return {open,take};
}
