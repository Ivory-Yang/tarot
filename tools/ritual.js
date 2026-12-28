// Orthographic projection of the Blender stock. World units, including the
// paper pitch, are shared with motion.py. This player only sees card backs.
function createRitual(canvas, rig, print) {
  const ctx = canvas.getContext('2d');
  const {count, width, height, thick, floor, pitch, back, rim, frames, quant} = rig;
  const {sin, cos, PI} = Math;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mix = (a,b,t) => a+(b-a)*t;
  const ease = (v,a,b) => {
    const x = Math.max(0,Math.min(1,(v-a)/(b-a)));
    return x*x*x*(10+x*(6*x-15));
  };
  function polygon(c, ring) {
    c.beginPath();
    for (const [x,y] of ring) c.lineTo(x,y);
    c.closePath();
  }
  const layer = i => floor+(count-1-i)*pitch;
  const texture = new Image();
  const paint = document.createElement('canvas');
  const shadow = document.createElement('canvas');
  let disposed = false, current = null;
  let shot = {kind:'shuffle', t:0, cut:39};
  // The top face is a planar affine UV chart. Clip it once, even during a
  // weave where 78 different surfaces pass through the screen every frame.
  function mapBack(source) {
    paint.width = 560;
    paint.height = 960;
    const c = paint.getContext('2d');
    c.scale(paint.width/width,paint.height/height);
    c.translate(width/2,height/2);
    polygon(c,back);
    c.clip();
    if (source) {
      c.drawImage(source,-width/2,-height/2,width,height);
    } else {
      // Opaque enamel until the local print has decoded.
      c.fillStyle = '#132642';
      c.fillRect(-width/2,-height/2,width,height);
      c.strokeStyle = '#c2a373';
      c.lineWidth = .012;
      c.strokeRect(-width*.46,-height*.47,width*.92,height*.94);
      c.beginPath(); c.arc(0,0,.48,0,2*PI); c.stroke();
    }
  }
  mapBack(print?.naturalWidth ? print : null);
  // A soft reusable contact shadow, rendered in the plane of the cloth.
  const pad = .38;
  shadow.width = Math.ceil((width+2*pad)*150);
  shadow.height = Math.ceil((height+2*pad)*150);
  {
    const c = shadow.getContext('2d');
    c.translate(shadow.width/2,shadow.height/2);
    c.scale(150,150);
    c.fillStyle='#010410';
    // Feathered, precomputed outline. Avoid device-dependent shadowBlur
    // and prevent a second solid card silhouette as the packet rises.
    for (let i=0;i<24;i++) {
      const gap=(i-12)*.025;
      c.save();
      c.scale(1+gap*2/width,1+gap*2/height);
      c.globalAlpha=.14*(1-i/24);
      polygon(c,rim);
      c.fill();
      c.restore();
    }
  }

  texture.onload = () => {
    if (!disposed) {mapBack(texture); draw();}
  };
  texture.src = 'assets/deck/back.png';

  function poses(kind,t,n) {
    const out = [];
    if (kind==='shuffle') {
      const f = t*(frames.length-1), k = Math.floor(f);
      const a = frames[k], b = frames[k+1] || a;
      const read = j => mix(a[j],b[j],f-k)/quant;
      for (let i=0;i<count;i++) {
        out.push({x:read(3*i), y:0, z:read(3*i+1), angle:read(3*i+2), i});
      }
    } else {
      // Same variable cut as the .blend replay. Stop at the opening seam
      // for the depth preview; the lower packet crosses over the upper one.
      const f = kind==='preview' ? mix(76,83,t) : mix(83,126,t);
      const delta = ease(f,77,95)-ease(f,104,121);
      const rank = ease(f,91,105);
      for (let i=0;i<count;i++) {
        const upper = i<n, d = upper ? -delta : delta;
        const lift = .37*sin(PI*(upper ? ease(f,76,103) : ease(f,93,125)));
        out.push({x:d*1.38,y:d*.29,angle:-d*.09,i,
          z:mix(layer(i),layer((i+count-n)%count),rank)+lift});
      }
    }
    out.sort((a,b) => a.z-b.z);
    return out;
  }

  // Skip fully occluded backs only when the sheets are aligned and touching.
  // Every exposed back, including the two staggered streams, stays independent.
  function packets(cards) {
    const runs = [];
    let last;
    for (const card of cards) {
      if (last && last.x===card.x && last.y===card.y && last.angle===card.angle &&
          Math.abs(last.z+pitch-card.z)<.00003) {
        last.z = card.z;
        last.size++;
      } else {
        last = {...card,bottom:card.z-thick/2,size:1};
        runs.push(last);
      }
    }
    return runs;
  }

  function project(list,az,tilt) {
    const a = cos(az), b = sin(az), v = cos(tilt), drop = sin(tilt);
    let left=Infinity, right=-Infinity, top=Infinity, base=-Infinity;
    for (const c of list) {
      const theta=c.angle-az;
      c.u=cos(theta); c.v=sin(theta);
      c.sx=c.x*a+c.y*b;
      c.sy=(b*c.x-a*c.y)*v-(c.z+thick/2)*drop;
      c.depth=(c.z+thick/2-c.bottom)*drop;
      const dx=(Math.abs(c.u)*width+Math.abs(c.v)*height)/2;
      const dy=(Math.abs(c.u)*height+Math.abs(c.v)*width)*v/2;
      left=Math.min(left,c.sx-dx); right=Math.max(right,c.sx+dx);
      top=Math.min(top,c.sy-dy); base=Math.max(base,c.sy+dy+c.depth+.45*c.bottom*drop);
    }
    const scale=Math.min(canvas.width*.926/(right-left),canvas.height*.863/(base-top));
    ctx.setTransform(scale,0,0,scale,
      canvas.width/2-scale*(left+right)/2,canvas.height*.484-scale*(top+base)/2);
    return {v,drop,scale,ratio:canvas.width/canvas.clientWidth};
  }

  function stamp(c,y,v,alpha,spread) {
    ctx.save();
    ctx.transform(c.u,-c.v*v,c.v,c.u*v,c.sx+.047,y+.045);
    ctx.globalAlpha=alpha;
    const w=width+2*pad+spread, h=height+2*pad+spread;
    ctx.drawImage(shadow,-w/2,-h/2,w,h);
    ctx.restore();
  }

  function stock(c,v,scale,ratio) {
    // Clip to the extruded profile, following the actual 36-vertex bevel.
    // In this orthographic view, the front edge starts at the rightmost rim
    // vertex and traverses clockwise to the leftmost one.
    const ring = rim.map(([x,y])=>[x*c.u+y*c.v,(y*c.u-x*c.v)*v]);
    let l=0,r=0;
    for(let i=1;i<ring.length;i++) {
      if(ring[i][0]<ring[l][0]) l=i;
      if(ring[i][0]>ring[r][0]) r=i;
    }
    const side=[];
    for(let i=r; ; i=(i+1)%ring.length) {
      side.push(ring[i]);
      if(i===l)break;
    }
    const foil=ctx.createLinearGradient(ring[l][0],0,ring[r][0],0);
    // A broad cool fill and a narrow warm reflection at the leading corner.
    const light=.51+.22*Math.sin(c.v*6+c.x*.9);
    for(const [t,k] of [[0,'#795135'],[.027,'#facd82'],[.08,'#c98748'],
      [light-.17,'#db9a53'],[light-.036,'#f3c680'],[light,'#ffe5ad'],
      [light+.095,'#d59e5a'],[.91,'#ab6336'],[.974,'#efbd79'],[1,'#72472d']]) {
      foil.addColorStop(t,k);
    }
    ctx.save();
    ctx.translate(c.sx,c.sy);
    polygon(ctx,ring);
    ctx.fillStyle = foil;
    ctx.fill();
    const line=(y)=>{
      ctx.moveTo(side[0][0],side[0][1]+y);
      for(let j=1;j<side.length;j++)ctx.lineTo(side[j][0],side[j][1]+y);
    };
    ctx.beginPath();
    line(-.28/scale);
    for(let j=side.length-1;j>=0;j--)ctx.lineTo(side[j][0],side[j][1]+c.depth);
    ctx.closePath();
    ctx.fill();
    if(c.size>1) {
      const spacing=c.depth/c.size;
      // Cluster separators when single leaves would fall below a pixel.
      // This keeps the individual height of every sheet in the mesh.
      const step=Math.max(1,Math.round(1.9*ratio/(spacing*scale)));
      ctx.beginPath();
      for(let k=step;k<=c.size;k+=step)line(spacing*k);
      ctx.lineWidth=.68*ratio/scale;
      ctx.strokeStyle='rgba(51,18,8,.61)';
      ctx.stroke();
      ctx.beginPath();
      for(let k=step;k<=c.size;k+=step)line(spacing*k-.68*ratio/scale);
      ctx.lineWidth=.5*ratio/scale;
      ctx.strokeStyle='rgba(255,249,183,.45)';
      ctx.stroke();
      const ao=ctx.createLinearGradient(0,0,0,height*v/2+c.depth);
      ao.addColorStop(0,'#f3cd8a16');ao.addColorStop(.66,'#00000000');ao.addColorStop(1,'#290f0850');
      ctx.beginPath(); line(0);
      for(let j=side.length-1;j>=0;j--)ctx.lineTo(side[j][0],side[j][1]+c.depth);
      ctx.fillStyle=ao;ctx.fill();
    }
    ctx.restore();
  }

  function surface(c,v,scale,phase,bright) {
    ctx.save();
    ctx.transform(c.u,-c.v*v,c.v,c.u*v,c.sx,c.sy);
    ctx.drawImage(paint,-width/2,-height/2,width,height);
    if (bright) {
      polygon(ctx,back);
      const gleam=ctx.createLinearGradient(-1.5,-1.2,1.5,1.2);
      const glow=.45+Math.sin(phase+c.angle)*.14+c.x*.06;
      for (const [t,k] of [[0,'#e9d8b634'],[glow-.18,'#e0e6ff05'],
        [glow,'#f5d9a72b'],[glow+.18,'#dfdeff03'],[1,'#0c102957']])gleam.addColorStop(t,k);
      ctx.fillStyle=gleam;ctx.fill();
      ctx.lineWidth=Math.max(.005,.72/scale);
      ctx.strokeStyle='#f9d796ce';ctx.stroke();
    }
    ctx.restore();
  }
  function draw() {
    if (disposed) return;
    const dpr=Math.min(3, Math.max(1.5,window.devicePixelRatio || 1));
    const w=Math.round(canvas.clientWidth*dpr), h=Math.round(canvas.clientHeight*dpr);
    if(!w||!h)return;
    if(canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h;}
    ctx.resetTransform();
    ctx.clearRect(0,0,w,h);
    const {kind,t,cut}=shot, washing=kind==='shuffle';
    const list=packets(poses(kind,t,cut));
    const progress=kind==='preview' ? 0 : t;
    const az= washing ? mix(-.29,.19,ease(t,0,mix(.59,1,ease(w/h,1.32,1.93)))) : .19-.32*ease(progress,0,1);
    const tilt= washing ? .65-.10*sin(t*PI) : .65+.062*sin(progress*PI);
    const {v,drop,scale,ratio}=project(list,az,tilt);
    ctx.imageSmoothingEnabled=true;
    ctx.imageSmoothingQuality = list.length<10?'high':'medium';
    // One floor shadow for each packet in contact with the table.
    const packetsOnTable=[];
    for(const c of list) {
      if(packetsOnTable.some(s=>Math.abs(s.sx-c.sx)<.69))continue;
      packetsOnTable.push(c);
      stamp(c,c.sy+(c.z+thick/2)*drop,v,.70-.38*c.bottom,.09+c.bottom*.27);
    }
    for(const c of list) {
      if(c.bottom>.03 && list.length<=3 && Math.abs(c.x)<.82)stamp(c,c.sy+c.depth,v,.48,.03);
      stock(c,v,scale,ratio);
      surface(c,v,scale,washing?t*PI*1.7:(1.7+progress)*PI,
        list.length<10 || c.i<2);
    }
  }

  function settle(end) {
    const action=current;
    if(!action)return;
    current=null;
    cancelAnimationFrame(action.id);
    if(end)shot.t=1;
    try {if(!disposed)draw();} finally {action.resolve();}
  }
  function play(kind,n,ms) {
    if (disposed) return Promise.resolve();
    settle(false);
    shot={kind,t:0,cut:n};
    return new Promise(resolve=>{
      const start=performance.now();
      const step=now=>{
        if(disposed || !current)return;
        shot.t=Math.max(0,(now-start)/ms);
        if(shot.t>=1 || reduced.matches) {settle(true);return;}
        draw();
        current.id=requestAnimationFrame(step);
      };
      current={resolve,id:0};
      step(start);
    });
  }
  function finish(){settle(true);}
  function motionPreference(){if(reduced.matches)finish();}
  reduced.addEventListener?.('change', motionPreference);
  const observer=new ResizeObserver(()=>draw());
  observer.observe(canvas);
  window.addEventListener('resize',draw);
  return {
    shuffle:()=>play('shuffle',39,2600),
    preview(n) {
      if(disposed)return;
      if(shot.kind==='shuffle' && shot.t===1 && !reduced.matches) {
        play('preview',n,185);
        return;
      }
      settle(false);
      shot={kind:'cut',t:0,cut:n};
      draw();
    },
    cut:n=>play('cut',n,1300),
    finish,
    destroy(){
      if(disposed)return;
      disposed=true;
      settle(false);
      observer.disconnect();
      window.removeEventListener('resize',draw);
      reduced.removeEventListener?.('change',motionPreference);
      texture.onload=null;
      paint.width=shadow.width=0;
      ctx.resetTransform();
      ctx.clearRect(0,0,canvas.width,canvas.height);
    }
  };
}
