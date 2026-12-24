/* Remote data stays in the link-protected photo store. */
(() => {
  const base=window.winterRemoteBase;
  if(!base) return;
  const resolve=value => new URL(value,base).href;
  function download(value){const url=new URL(value,base);url.searchParams.set('download','1');return url.href;}
  if(window.winterArchive)window.winterArchive=download(window.winterArchive);
  if(Array.isArray(window.winterVideos))window.winterVideos=window.winterVideos.map(clip=>({...clip,src:resolve(clip.src),download:download(clip.download||clip.src)}));
  // Keep the private fragment intact when navigating within the gallery.
  document.addEventListener('click',event=>{
    let link=event.target.closest('a[href^="#"]');
    if(!link||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey) return;
    const target=link.getAttribute('href').slice(1);
    event.preventDefault();
    if(!target)window.scrollTo({top:0,behavior:'smooth'});
    else document.getElementById(target)?.scrollIntoView({behavior:'smooth',block:'start'});
  });
})();