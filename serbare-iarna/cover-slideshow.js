/* Two independent shuffled photographs, drawn without replacement from the gallery. */
(() => {
  const images = [...document.querySelectorAll('.winter-postcard img')];
  const cards = [...document.querySelectorAll('#gallery-grid .photo')];
  const control = document.querySelector('#cover-pause');
  if (images.length < 2 || cards.length < 2 || !control) return;
  const entries = cards.map(card => ({src: card.querySelector('img')?.src, groups: (card.dataset.people || '').split(' ').filter(Boolean)})).filter(e => e.src);
  const interval = 7000;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = motion.matches, timer, bag = [], current = [], changing = false;
  function shuffle() { bag = [...entries]; for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]} }
  function pull(exclude, avoidGroups=[]) {
    if (!bag.some(e=>!exclude.includes(e.src))) shuffle();
    let index=bag.findIndex(e=>!exclude.includes(e.src)&&!e.groups.some(g=>avoidGroups.includes(g)));
    if(index<0)index=bag.findIndex(e=>!exclude.includes(e.src));
    return index>=0?bag.splice(index,1)[0]:null;
  }
  function preload(src) { return new Promise(resolve=>{const img=new Image();img.onload=()=>resolve(true);img.onerror=()=>resolve(false);img.src=src;}); }
  async function rotate(initial=false) {
    if(changing || (!initial && (paused || document.hidden)))return;
    changing=true;
    const previous=current.map(e=>e.src),one=pull(previous),two=one&&pull([...previous,one.src],one.groups);
    if(!one||!two){changing=false;return;}
    const ready=await Promise.all([preload(one.src),preload(two.src)]);
    if(ready.every(Boolean)){
      const faded=!motion.matches&&!initial;
      if(faded){images.forEach(img=>img.classList.add('cover-fading'));await new Promise(r=>setTimeout(r,260));}
      images[0].src=one.src;images[1].src=two.src;current=[one,two];
      images.forEach(img=>img.classList.remove('cover-fading'));
    }
    changing=false;
  }
  function schedule(){clearInterval(timer);if(!paused&&!document.hidden)timer=setInterval(rotate,interval);}
  function sync(){control.textContent=paused?'▶':'Ⅱ';const label=paused?'Pornește animațiile și rotația fotografiilor':'Pune pe pauză animațiile și rotația fotografiilor';control.title=label;control.setAttribute('aria-label',label);control.setAttribute('aria-pressed',String(paused));schedule();}
  shuffle();rotate(true);sync();
  control.addEventListener('click',()=>{paused=!paused;sync();});
  document.addEventListener('visibilitychange',schedule);
})();
