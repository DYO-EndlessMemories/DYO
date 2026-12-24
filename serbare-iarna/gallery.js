function showCurrentImport() {
  const latest = document.querySelector("#nou[data-expires-at]");
  if (!latest) return;
  const link = document.querySelector('a[href="#nou"]');
  const expires = Date.parse(latest.dataset.expiresAt);
  let timeout;

  function refresh() {
    clearTimeout(timeout);
    const remaining = expires - Date.now();
    const visible = remaining > 0;
    latest.hidden = !visible;
    if (link) link.hidden = !visible;
    if (visible) timeout = setTimeout(refresh, Math.min(remaining, 2 ** 31 - 1));
  }

  refresh();
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("pageshow", refresh);
}

showCurrentImport();

let cards = [];
let activeTitle = "";
const dialog = document.querySelector("#lightbox");
const largePhoto = document.querySelector("#large-photo");
const position = document.querySelector("#position");
const singleDownload = document.querySelector("#single-download");
const stage = dialog.querySelector(".lightbox-stage");
const viewer = stage.querySelector(".lightbox-image");
const track = viewer.querySelector(".lightbox-track");
const beforePhoto = track.querySelector(".slide-before img");
const afterPhoto = track.querySelector(".slide-after img");
const filmstrip = document.querySelector("#filmstrip");
const lightboxFavorites = [document.querySelector("#lightbox-favorite"), document.querySelector("#stage-favorite")];
const mobileLayout = matchMedia("(max-width: 700px)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let current = 0;
let gesture = null;
let slideTimer;
let suppressClickUntil = 0;
let filmstripCards;
let filmstripTimer;

const usesIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const usesAndroid = /Android/i.test(navigator.userAgent);
const collections = new Map();
const favoriteStorageKey = "dyo-iarna-de-poveste-2026-favorites";
const favoriteGrid = document.querySelector("#favorite-grid");
let favorites;
try {
  const saved = JSON.parse(localStorage.getItem(favoriteStorageKey));
  favorites = new Set(Array.isArray(saved) ? saved : []);
} catch {
  favorites = new Set();
}

function renderFavorite(button, key) {
  const selected = favorites.has(key);
  button.setAttribute("aria-pressed", String(selected));
  button.setAttribute("aria-label", selected ? "Scoate din favorite" : "Adaugă la favorite");
  button.textContent = selected ? "♥" : "♡";
}

function updateFavorites() {
  const selected = [...collections.values()].flatMap(collection => collection.cards)
    .filter(card => favorites.has(card.dataset.original));
  for (const count of document.querySelectorAll("[data-favorite-count]")) {
    count.textContent = selected.length;
  }
  document.querySelector("#favorite-empty").hidden = selected.length > 0;
  document.querySelector("#favorite-download-all").hidden = selected.length === 0;

  const focused = favoriteGrid.contains(document.activeElement) ? document.activeElement : null;
  const focusIndex = focused ? [...favoriteGrid.children].indexOf(focused.closest(".photo")) : -1;
  const previews = selected.map((source, index) => {
    const card = source.cloneNode(true);
    card.hidden = false;
    card.removeAttribute("style");
    card.querySelector(".photo-actions")?.remove();
    bindPhoto(card, selected, "Favorite", index);
    addPhotoActions(card);
    return card;
  });
  favoriteGrid.replaceChildren(...previews);
  if (focused) {
    const next = previews[Math.min(focusIndex, previews.length - 1)]?.querySelector(".favorite-toggle");
    (next || document.querySelector("#favorite-title")).focus({ preventScroll: true });
  }
}

function toggleFavorite(key) {
  if (favorites.has(key)) favorites.delete(key);
  else favorites.add(key);
  try {
    localStorage.setItem(favoriteStorageKey, JSON.stringify([...favorites]));
  } catch {
    // Favorites still work for the current page when storage is unavailable.
  }
  for (const button of document.querySelectorAll("[data-favorite-key]")) {
    if (button.dataset.favoriteKey === key) renderFavorite(button, key);
  }
  if (dialog.open) {
    for (const button of lightboxFavorites) renderFavorite(button, cards[current].dataset.original);
  }
  updateFavorites();
}

function photoFile(card) {
  const href = card.dataset.original;
  const name = card.dataset.filename || decodeURIComponent(new URL(href, document.baseURI).pathname.split("/").pop());
  return { href, name };
}



function addPhotoActions(card) {
  const original = card.dataset.original;
  const file = photoFile(card);
  const actions = document.createElement("div");
  actions.className = "photo-actions";
  const download = document.createElement("a");
  download.className = "photo-download";
  download.href = file.href;
  download.download = file.name;
  download.addEventListener("click", event => openSinglePhoto(event, file));
  if (usesIOS) {
    download.setAttribute("aria-label", `Salvează în Poze: ${file.name}`);
    download.title = "Salvează în Poze";
  } else {
    download.setAttribute("aria-label", `Descarcă ${file.name}`);
  }
  const favorite = document.createElement("button");
  favorite.type = "button";
  favorite.className = "favorite-toggle";
  favorite.dataset.favoriteKey = original;
  renderFavorite(favorite, original);
  favorite.addEventListener("click", () => toggleFavorite(original));
  actions.append(download, favorite);
  card.append(actions);
}

function updateFilmstrip() {
  if (filmstripCards !== cards) {
    const thumbnails = cards.map((card, index) => {
      const image = document.createElement("img");
      image.src = card.querySelector("img").src;
      image.loading = "lazy";
      image.alt = "";
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("aria-label", `Fotografia ${index + 1}`);
      button.addEventListener("click", () => showPhoto(index));
      button.append(image);
      return button;
    });
    filmstrip.replaceChildren(...thumbnails);
    filmstripCards = cards;
  }
  filmstrip.querySelector("[aria-current]")?.removeAttribute("aria-current");
  const selected = filmstrip.children[current];
  selected.setAttribute("aria-current", "true");
  const left = selected.offsetLeft + (selected.offsetWidth - filmstrip.clientWidth) / 2;
  if (Math.abs(filmstrip.scrollLeft - left) > 2) filmstrip.scrollLeft = left;
}

filmstrip.addEventListener("scroll", () => {
  clearTimeout(filmstripTimer);
  filmstripTimer = setTimeout(() => {
    if (!dialog.open || !filmstrip.children.length || gesture?.dragging || slideTimer) return;
    const center = filmstrip.scrollLeft + filmstrip.clientWidth / 2;
    let closest = current;
    let distance = Infinity;
    for (const [index, thumbnail] of [...filmstrip.children].entries()) {
      const offset = Math.abs(thumbnail.offsetLeft + thumbnail.offsetWidth / 2 - center);
      if (offset < distance) {
        distance = offset;
        closest = index;
      }
    }
    if (closest !== current) showPhoto(closest);
  }, 120);
}, { passive: true });

function wrapIndex(index) {
  return (index + cards.length) % cards.length;
}

function setTrackOffset(offset) {
  track.style.transform = offset ? `translate3d(${offset}px, 0, 0)` : "";
}

function resetTrack() {
  clearTimeout(slideTimer);
  slideTimer = null;
  track.style.transition = "";
  setTrackOffset(0);
}

function showPhoto(index) {
  resetTrack();
  current = wrapIndex(index);
  const card = cards[current];
  largePhoto.src = card.querySelector("img").src;
  beforePhoto.hidden = afterPhoto.hidden = cards.length < 2;
  if (cards.length > 1) {
    beforePhoto.src = cards[wrapIndex(current - 1)].querySelector("img").src;
    afterPhoto.src = cards[wrapIndex(current + 1)].querySelector("img").src;
  }
  largePhoto.alt = `${activeTitle} · ${current + 1} / ${cards.length}`;
  position.textContent = `${current + 1} / ${cards.length}`;
  singleDownload.href = card.dataset.original;
  singleDownload.download = photoFile(card).name;
  for (const button of lightboxFavorites) renderFavorite(button, card.dataset.original);
  updateFilmstrip();
  if (usesIOS && hasNativePhotoShare()) scheduleOriginal(photoFile(card));
}

function settleSlide(direction, offset = 0) {
  if (slideTimer || cards.length < 2) return;
  if (reducedMotion.matches) {
    showPhoto(current + direction);
    return;
  }
  const destination = -direction * (viewer.clientWidth + 12);
  const duration = direction ? 235 : 190;
  setTrackOffset(offset);
  // Commit the drag position before changing the transform, even for a quick flick.
  track.getBoundingClientRect();
  track.style.transition = `transform ${duration}ms cubic-bezier(.2,.75,.25,1)`;
  setTrackOffset(destination);
  slideTimer = setTimeout(() => showPhoto(current + direction), duration + 16);
}
for (const button of lightboxFavorites) {
  button.addEventListener("click", () => toggleFavorite(cards[current].dataset.original));
}
document.querySelector("#close").addEventListener("click", () => dialog.close());
document.querySelector("#previous").addEventListener("click", () => settleSlide(-1));
document.querySelector("#next").addEventListener("click", () => settleSlide(1));
dialog.addEventListener("keydown", event => {
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    event.preventDefault();
    settleSlide(event.key === "ArrowRight" ? 1 : -1);
  }
});
viewer.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.pointerType === "mouse" || event.target.closest("button, a") || slideTimer || cards.length < 2) return;
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, offset: 0, dragging: false };
});
viewer.addEventListener("pointermove", event => {
  if (event.pointerId !== gesture?.id) return;
  const horizontal = event.clientX - gesture.x;
  const vertical = Math.abs(event.clientY - gesture.y);
  if (!gesture.dragging) {
    if (vertical > 12 && vertical > Math.abs(horizontal)) {
      gesture = null;
      return;
    }
    if (Math.abs(horizontal) < 8 || Math.abs(horizontal) < vertical) return;
    gesture.dragging = true;
    if (event.isTrusted) viewer.setPointerCapture(event.pointerId);
  }
  const limit = viewer.clientWidth;
  gesture.offset = Math.max(-limit, Math.min(limit, horizontal));
  setTrackOffset(gesture.offset);
});

function endSwipe(event) {
  if (event.pointerId !== gesture?.id) return;
  const { offset, time, dragging } = gesture;
  gesture = null;
  if (!dragging) return;
  suppressClickUntil = performance.now() + 350;
  const distance = Math.abs(offset);
  const flick = distance > 24 && distance / Math.max(1, event.timeStamp - time) > .4;
  const advances = event.type === "pointerup" && (distance > Math.min(90, viewer.clientWidth * .24) || flick);
  settleSlide(advances ? -Math.sign(offset) : 0, offset);
}
viewer.addEventListener("pointerup", endSwipe);
viewer.addEventListener("pointercancel", endSwipe);
viewer.addEventListener("lostpointercapture", event => {
  if (event.target === viewer) endSwipe(event);
});
dialog.addEventListener("click", event => {
  if ((event.target === stage || event.target === dialog || event.target.matches(".lightbox-image, .lightbox-slide")) && performance.now() > suppressClickUntil) dialog.close();
});
dialog.addEventListener("close", () => {
  clearTimeout(filmstripTimer);
  clearTimeout(originalTimer);
  if (!singleSaving) forgetOriginal();
  resetTrack();
  gesture = null;
  suppressClickUntil = 0;
});
mobileLayout.addEventListener("change", () => {
  if (dialog.open) updateFilmstrip();
});


const clips = Array.isArray(window.winterVideos) ? window.winterVideos : [];
if (clips.length) {
  const grid = document.querySelector("#video-grid");
  for (const clip of clips) {
    const card = document.createElement("article");
    const title = document.createElement("h3");
    title.textContent = clip.title;
    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "none";
    video.src = clip.src;
    if (clip.poster) video.poster = clip.poster;
    video.setAttribute("aria-label", clip.title);
    const download = document.createElement("a");
    download.className = "button outline";
    download.href = clip.download || clip.src;
    download.download = "";
    download.textContent = "Descarcă clipul";
    card.append(video, title, download);
    grid.append(card);
  }
  document.querySelector("#videouri").hidden = false;
  document.querySelector("#video-link").hidden = false;
}


function applyMasonry(cards, aspectRatios, width, gap) {
  const columnWidth = (width - gap) / 2;
  const heights = [1, 1];

  cards.forEach((card, index) => {
    const column = heights[0] <= heights[1] ? 0 : 1;
    const height = Math.ceil(columnWidth / aspectRatios[index]);
    card.style.width = "";
    card.style.gridColumnStart = column + 1;
    card.style.gridRowStart = heights[column];
    card.style.gridRowEnd = "span " + height;
    heights[column] += height + gap;
  });
}

function applyJustified(cards, aspectRatios, width, gap) {
  const preferredHeight = Math.max(190, Math.min(310, width / 4.4));
  let rowStart = 0;
  let rowRatio = 0;

  function finishRow(rowEnd, height, fill) {
    let remaining = width - (rowEnd - rowStart - 1) * gap;
    for (let index = rowStart; index < rowEnd; index++) {
      const card = cards[index];
      const cardWidth = fill && index === rowEnd - 1
        ? remaining
        : Math.floor(aspectRatios[index] * height * 64) / 64;
      card.style.width = cardWidth + "px";
      card.style.gridArea = "";
      remaining -= cardWidth;
    }
    rowStart = rowEnd;
    rowRatio = 0;
  }

  aspectRatios.forEach((ratio, index) => {
    const count = index - rowStart + 1;
    rowRatio += ratio;
    const rowHeight = (width - (count - 1) * gap) / rowRatio;
    if (rowHeight <= preferredHeight) finishRow(index + 1, rowHeight, true);
  });

  if (rowStart < cards.length) finishRow(cards.length, preferredHeight, false);
}

function openLightbox(groupCards, title, index) {
  cards = groupCards;
  activeTitle = title;
  dialog.showModal();
  showPhoto(index);
  document.querySelector("#close").focus();
}

function bindPhoto(card, groupCards, title, index) {
  card.querySelector(".view").addEventListener("click", () => openLightbox(groupCards, title, index));
}

function setupGallery(section) {
  const groupCards = [...section.querySelectorAll(".photo")];
  const title = section.querySelector("h2").textContent;
  const rest = section.querySelector(".gallery-rest");
  const sample = section.querySelector(".sample-grid");
  const grid = rest?.querySelector(".grid");

  groupCards.forEach((card, index) => bindPhoto(card, groupCards, title, index));
  if (!grid) {
    groupCards.forEach(addPhotoActions);
    return;
  }

  let customPreview = false;
  if (sample && section.dataset.previewFrames) {
    const byFrame = new Map(groupCards.map((card, index) => {
      const filename = card.dataset.filename || card.dataset.original.split("/").pop();
      const frame = filename.match(/^DYO_POT2_O-(\d+)\.jpe?g$/i)?.[1];
      return [frame, { card, index }];
    }));
    const selected = section.dataset.previewFrames.split(/\s+/).map(frame => byFrame.get(frame));
    if (selected.every(Boolean)) {
      grid.prepend(...sample.children);
      for (const { card, index } of selected) {
        const preview = card.cloneNode(true);
        bindPhoto(preview, groupCards, title, index);
        addPhotoActions(preview);
        sample.append(preview);
      }
      customPreview = true;
    }
  }
  groupCards.forEach(addPhotoActions);

  const toggle = section.querySelector(".gallery-toggle");
  const collapse = section.querySelector(".collapse-gallery");
  const sampleCards = customPreview ? [] : [...sample.children];
  const fullGridCards = [...sampleCards, ...grid.children];
  const shown = new Set([...sample.children].map(card => card.dataset.original));
  const teaser = document.createElement("div");
  teaser.className = "gallery-teaser sample-grid";
  teaser.setAttribute("aria-hidden", "true");
  for (const card of fullGridCards.filter(card => !shown.has(card.dataset.original)).slice(0, 4)) {
    const thumb = card.querySelector("img").cloneNode();
    thumb.alt = "";
    teaser.append(thumb);
  }
  const more = document.createElement("div");
  more.className = "gallery-more";
  more.append(teaser, toggle);
  sample.after(more);
  const aspectRatios = fullGridCards.map(card => {
    const img = card.querySelector("img");
    return Number(img.getAttribute("width")) / Number(img.getAttribute("height"));
  });
  let lastWidth = 0;

  function layout() {
    if (rest.hidden) return;
    const width = Math.floor(grid.getBoundingClientRect().width * 64) / 64;
    if (!width || width === lastWidth) return;
    lastWidth = width;
    const gap = parseFloat(getComputedStyle(grid).columnGap);
    grid.classList.toggle("is-masonry", mobileLayout.matches);
    grid.classList.toggle("is-justified", !mobileLayout.matches);
    if (mobileLayout.matches) {
      applyMasonry(fullGridCards, aspectRatios, width, gap);
    } else {
      applyJustified(fullGridCards, aspectRatios, width, gap);
    }
  }

  function setExpanded(expanded) {
    rest.hidden = !expanded;
    sample.hidden = expanded;
    if (expanded) {
      grid.prepend(...sampleCards);
    } else {
      for (const card of sampleCards) {
        card.style.width = "";
        card.style.gridArea = "";
      }
      sample.append(...sampleCards);
      lastWidth = 0;
    }
    teaser.hidden = expanded;
    more.classList.toggle("is-expanded", expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.firstChild.textContent = expanded ? "Restrânge " : "Vezi toate ";
    toggle.querySelector("span").textContent = expanded ? "−" : "+";
    if (expanded) layout();
  }

  toggle.hidden = false;
  collapse.hidden = false;
  setExpanded(false);
  toggle.addEventListener("click", () => setExpanded(rest.hidden));
  collapse.addEventListener("click", () => {
    setExpanded(false);
    toggle.focus({ preventScroll: true });
    section.scrollIntoView({ block: "start" });
  });

  if ("ResizeObserver" in window) {
    new ResizeObserver(layout).observe(grid);
  } else {
    addEventListener("resize", layout);
  }
}

const downloadDialog = document.querySelector("#downloads");
const downloadTitle = document.querySelector("#downloads-title");
const downloadCount = document.querySelector("#downloads-count");
const downloadArchive = document.querySelector("#download-archive");
const prepareDownloadZip = document.querySelector("#prepare-download-zip");
const downloadBatch = document.querySelector("#download-batch");
const downloadPhotos = document.querySelector("#download-photos");
const downloadPhotosHelp = document.querySelector("#download-photos-help");
const downloadFiles = document.querySelector("#download-files");
const downloadHelp = document.querySelector("#download-help");
const downloadStatus = document.querySelector("#download-status");
const zipHelp = document.querySelector("#zip-help");
let activeDownloads = [];
let batchController;
let archiveFilename;
let archiveCleanup;
let fallbackPhotoUrl;
let galleryZipController;
let galleryZipUrl;
let galleryZipStarted = false;

function setDownloadLink(link, file) {
  link.href = file.href;
  link.download = file.name;
}

function dispatchDownload(photo) {
  const url = URL.createObjectURL(photo);
  const link = document.createElement("a");
  setDownloadLink(link, { href: url, name: photo.name });
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

downloadBatch.addEventListener("click", async () => {
  const rows = [...downloadFiles.children];
  const files = activeDownloads;
  if (!files.length || batchController) return;
  const controller = new AbortController();
  batchController = controller;
  const date = new Date();
  downloadBatch.disabled = true;
  let sent = 0;
  for (const [index, file] of files.entries()) {
    if (controller.signal.aborted) return;
    const status = rows[index].lastElementChild;
    status.textContent = "Se pregătește";
    try {
      const original = await readDatedPhoto(file, controller.signal);
      if (controller.signal.aborted) return;
      dispatchDownload(original.stamp(date));
      status.textContent = "Trimis browserului";
      sent++;
    } catch {
      if (controller.signal.aborted) return;
      status.textContent = "Nu s-a descărcat";
    }
    downloadStatus.textContent = sent + " din " + files.length + " trimise browserului.";
  }
  batchController = null;
  downloadBatch.disabled = false;
});
function resetGalleryZip() {
  galleryZipController?.abort();
  galleryZipController = null;
  if (galleryZipUrl) {
    const url = galleryZipUrl;
    const cleanup = archiveCleanup;
    const release = () => {
      URL.revokeObjectURL(url);
      cleanup?.();
    };
    if (galleryZipStarted) setTimeout(release, 60000);
    else release();
    archiveCleanup = null;
    galleryZipUrl = null;
  }
  galleryZipStarted = false;
}

downloadDialog.addEventListener("close", () => {
  if (downloadDialog.open) return;
  batchController?.abort();
  batchController = null;
  resetGalleryZip();
});

downloadArchive.addEventListener("click", () => {
  if (galleryZipUrl) galleryZipStarted = true;
});

prepareDownloadZip.addEventListener("click", async () => {
  if (prepareDownloadZip.disabled) return;
  const files = activeDownloads;
  const controller = new AbortController();
  galleryZipController = controller;
  prepareDownloadZip.disabled = true;
  downloadStatus.textContent = "Se pregătește arhiva ZIP…";
  const date = new Date();
  try {
    const { makePhotoZip, temporaryZipFile } = await import("./favorite-zip.js?v=2");
    const output = files.length > 24 ? await temporaryZipFile() : null;
    let archive;
    try {
      const load = (file, signal) => readOriginal(file, signal);
      archive = await makePhotoZip(files, load, controller.signal, done => {
        if (!controller.signal.aborted) downloadStatus.textContent = done + " din " + files.length + " fotografii pregătite pentru ZIP.";
      }, output, date);
      if (controller.signal.aborted || !downloadDialog.open) {
        await output?.cleanup();
        return;
      }
      galleryZipUrl = URL.createObjectURL(archive);
      archiveCleanup = output?.cleanup;
    } catch (error) {
      await output?.cleanup();
      throw error;
    }
    setDownloadLink(downloadArchive, { href: galleryZipUrl, name: archiveFilename });
    prepareDownloadZip.hidden = true;
    downloadArchive.hidden = false;
    if (navigator.userActivation?.isActive) {
      downloadStatus.textContent = "Arhiva ZIP este gata.";
      downloadArchive.click();
    } else {
      downloadStatus.textContent = "Arhiva este gata. Apasă „Descarcă ZIP”.";
    }
  } catch {
    if (!controller.signal.aborted) downloadStatus.textContent = "Arhiva ZIP nu s-a putut pregăti. Încearcă din nou.";
  } finally {
    if (galleryZipController === controller) {
      prepareDownloadZip.disabled = false;
      galleryZipController = null;
    }
  }
});
downloadPhotos.addEventListener("click", () => openPhotos(activeDownloads));

function openDownloads(key) {
  resetGalleryZip();
  const allCards = [...collections.values()].flatMap(collection => collection.cards);
  const collection = key === "all" ? { title: "Toate galeriile", cards: allCards }
    : key === "favorites" ? { title: "Favorite", cards: allCards.filter(card => favorites.has(card.dataset.original)) }
    : key === "selection" ? { title: "Fotografii selectate", cards: filteredCards }
    : collections.get(key);
  const groupCards = collection.cards;
  activeDownloads = groupCards.map(photoFile);
  const zipNames = { all: "Complet", fotografii: "Fotografii", selection: "Selectie", favorites: "Favorite" };
  archiveFilename = "O-iarna-de-poveste-" + zipNames[key] + ".zip";
  downloadTitle.textContent = collection.title;
  downloadCount.textContent = activeDownloads.length
    ? activeDownloads.length === 1 ? "1 fișier în format original" : `${activeDownloads.length} fișiere în format original`
    : "Apasă pe o inimă din galerie pentru a adăuga fotografii aici.";
  downloadArchive.hidden = true;
  downloadArchive.removeAttribute("download");
  zipHelp.hidden = true;
  zipHelp.open = false;
  const hasFiles = activeDownloads.length > 0;
  const favoritesDownload = key === "favorites";
  if ((key === "all" || key === "fotografii") && window.winterArchive) {
    setDownloadLink(downloadArchive, { href: window.winterArchive, name: archiveFilename });
    downloadArchive.hidden = false;
    prepareDownloadZip.hidden = true;
  }
  prepareDownloadZip.hidden = !hasFiles || ((key === "all" || key === "fotografii") && !!window.winterArchive);
  prepareDownloadZip.disabled = false;
  downloadBatch.hidden = !hasFiles || favoritesDownload || usesIOS;
  zipHelp.hidden = !hasFiles;
  const androidShare = usesAndroid && hasNativePhotoShare();
  downloadPhotos.hidden = !hasFiles || !(usesIOS || androidShare);
  downloadPhotos.textContent = usesIOS ? "Salvează în Poze" : "Partajează fotografiile";
  downloadPhotosHelp.textContent = usesIOS
    ? "Salvează originalele din meniul iPhone-ului."
    : "Destinațiile disponibile apar în meniul de partajare al telefonului.";
  downloadPhotosHelp.hidden = downloadPhotos.hidden;
  downloadHelp.hidden = downloadBatch.hidden;
  downloadStatus.textContent = "";
  downloadBatch.disabled = false;
  downloadBatch.textContent = activeDownloads.every(file => /\.jpe?g$/i.test(file.name))
    ? "Descarcă toate JPG-urile" : "Descarcă toate separat";
  downloadFiles.replaceChildren(...activeDownloads.map((file, index) => {
    const item = document.createElement("li");
    const view = document.createElement("button");
    view.type = "button";
    view.className = "download-photo-view";
    const thumb = document.createElement("img");
    thumb.src = groupCards[index].querySelector("img").src;
    thumb.alt = "";
    thumb.loading = "lazy";
    const name = document.createElement("strong");
    name.textContent = file.name;
    view.append(thumb, name);
    view.addEventListener("click", () => openLightbox(groupCards, collection.title, index));
    item.append(view, document.createElement("span"));
    return item;
  }));
  downloadDialog.showModal();

}

const photosDialog = document.querySelector("#save-photos");
const photoStatus = document.querySelector("#save-photos-status");
const photoProgress = document.querySelector("#save-photos-progress");
const originalPhoto = document.querySelector("#save-photos-original");
const originalDownload = document.querySelector("#save-photos-download");
const sharePhotos = document.querySelector("#save-photos-share");
const previousPhotos = document.querySelector("#save-photos-previous");
const nextPhotos = document.querySelector("#save-photos-next");
const showOriginal = document.querySelector("#save-photos-show-original");
// Limit the amount of original image data handed to the browser at once.
const shareByteBudget = (usesAndroid ? 48 : 96) * 1024 * 1024;
const shareFileLimit = usesAndroid ? 10 : Infinity;

let photoSession;
let singleOriginal;
let originalTimer;
let singleSaving = false;
let saveFeedbackTimer;

function originalShareUrl(file) { return file.href; }

function openSinglePhoto(event, file) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (usesIOS && hasNativePhotoShare()) shareSinglePhoto(file);
  else downloadSinglePhoto(file);
}

function forgetOriginal() {
  singleOriginal?.controller.abort();
  singleOriginal = null;
}

function prepareOriginal(file) {
  if (singleOriginal?.href === file.href) return singleOriginal;
  forgetOriginal();
  const controller = new AbortController();
  const entry = { href: file.href, controller };
  entry.pending = readDatedPhoto(file, controller.signal).then(original => {
    entry.original = original;
    return original;
  }).catch(() => {
    if (singleOriginal === entry) singleOriginal = null;
    return null;
  });
  singleOriginal = entry;
  return entry;
}

function scheduleOriginal(file) {
  clearTimeout(originalTimer);
  originalTimer = setTimeout(() => {
    if (dialog.open && !singleSaving) prepareOriginal(file);
  }, 240);
}

function showSaveFeedback(text, persistent = false) {
  clearTimeout(saveFeedbackTimer);
  const message = document.querySelector(dialog.open ? "#lightbox-save-status" : "#page-save-status");
  const other = document.querySelector(dialog.open ? "#page-save-status" : "#lightbox-save-status");
  other.textContent = "";
  message.textContent = text;
  if (text && !persistent) saveFeedbackTimer = setTimeout(() => { message.textContent = ""; }, 4500);
}

async function downloadSinglePhoto(file) {
  if (singleSaving) return;
  const date = new Date();
  singleSaving = true;
  try {
    showSaveFeedback("Se pregătește fotografia…", true);
    const original = await readDatedPhoto(file);
    dispatchDownload(original.stamp(date));
    showSaveFeedback("");
  } catch {
    showSaveFeedback("Fotografia nu s-a putut pregăti. Încearcă din nou.");
  } finally {
    singleSaving = false;
  }
}

async function shareSinglePhoto(file) {
  if (singleSaving) return;
  if (!hasNativePhotoShare()) {
    openPhotos([file]);
    return;
  }
  singleSaving = true;
  try {
    const entry = prepareOriginal(file);
    if (!entry.original) showSaveFeedback("Se încarcă fotografia originală…", true);
    const original = entry.original || await entry.pending;
    const payload = original && { files: [original.stamp(new Date())] };
    if (!payload || !navigator.canShare(payload)) {
      showSaveFeedback("Originalul nu s-a încărcat pentru salvare. Încearcă din nou.");
      return;
    }
    if (navigator.userActivation?.isActive === false) {
      showSaveFeedback("Fotografia e gata. Apasă din nou săgeata de descărcare.");
      return;
    }
    showSaveFeedback("");
    await navigator.share(payload);
  } catch (error) {
    if (error.name !== "AbortError") {
      showSaveFeedback("Meniul de salvare nu s-a deschis. Apasă din nou săgeata de descărcare.");
    }
  } finally {
    singleSaving = false;
  }
}

function individualPhotoGroups(files) {
  return files.map(file => ({ files: [file], share: false }));
}

function hasNativePhotoShare() {
  return typeof navigator.share === "function" && typeof navigator.canShare === "function";
}

function openPhotos(files) {
  if (!files.length || photosDialog.open) return;
  const groups = hasNativePhotoShare() ? [] : individualPhotoGroups(files);
  if (hasNativePhotoShare()) {
    for (let start = 0; start < files.length; start += shareFileLimit) {
      groups.push({ files: files.slice(start, start + shareFileLimit), share: true });
    }
  }
  photoSession = { groups, total: files.length, index: 0 };
  document.querySelector("#save-photos-title").textContent = usesIOS ? "Salvează în Poze" : "Partajează fotografiile";
  photosDialog.showModal();
  preparePhotos(photoSession);
}

function resetPhotoPanel() {
  sharePhotos.hidden = nextPhotos.hidden = showOriginal.hidden = originalPhoto.hidden = originalDownload.hidden = true;
  originalPhoto.onload = originalPhoto.onerror = null;
  originalPhoto.removeAttribute("src");
  if (fallbackPhotoUrl) {
    const url = fallbackPhotoUrl;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    fallbackPhotoUrl = null;
  }
  originalPhoto.alt = "";
}

async function showFullPhoto(file, signal) {
  sharePhotos.hidden = true;
  showOriginal.hidden = true;
  originalPhoto.hidden = true;
  originalPhoto.alt = file.name;
  photoStatus.textContent = "Se încarcă fotografia originală…";
  originalPhoto.onload = () => {
    originalPhoto.hidden = false;
    photoStatus.textContent = "Ține apăsat pe original, apoi alege „Salvează în Poze”.";
  };
  originalPhoto.onerror = () => {
    photoStatus.textContent = "Originalul nu s-a afișat. Îl poți descărca și importa în Poze din Fișiere.";
  };
  try {
    const original = await readDatedPhoto(file, signal);
    if (signal.aborted) return;
    const photo = original.stamp(new Date());
    fallbackPhotoUrl = URL.createObjectURL(photo);
    originalPhoto.src = fallbackPhotoUrl;
    setDownloadLink(originalDownload, { href: fallbackPhotoUrl, name: photo.name });
    originalDownload.hidden = false;
  } catch {
    if (!signal.aborted) photoStatus.textContent = "Fotografia nu s-a putut pregăti. Revino la galerie și încearcă din nou.";
  }
}

async function readOriginal(file, signal) {
  const response = await fetch(originalShareUrl(file), { signal });
  if (!response.ok) throw new Error("Original unavailable");
  const blob = await response.blob();
  const extension = file.name.split(".").pop().toLowerCase();
  const types = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
  const type = blob.type.startsWith("image/") ? blob.type : types[extension];
  if (!blob.size || !type || (blob.type && blob.type !== "application/octet-stream" && !blob.type.startsWith("image/"))) {
    throw new Error("Invalid image response");
  }
  return new File([blob], file.name, { type });
}

async function readDatedPhoto(file, signal) {
  const original = await readOriginal(file, signal);
  const { prepareDatedPhoto } = await import("./photo-date.js?v=1");
  return prepareDatedPhoto(original);
}

function renderPhotoProgress(session) {
  const count = session.groups[session.index].files.length;
  const first = 1 + session.groups.slice(0, session.index).reduce((total, group) => total + group.files.length, 0);
  const last = first + count - 1;
  const range = count === 1 ? first : first + "–" + last;
  photoProgress.textContent = session.total === 1 ? "" : range + " din " + session.total + " fotografii";
  previousPhotos.hidden = session.index === 0;
  nextPhotos.hidden = session.index + 1 >= session.groups.length;
}

async function preparePhotos(session) {
  session.controller?.abort();
  const controller = new AbortController();
  session.controller = controller;
  resetPhotoPanel();
  session.ready = null;
  const { files, share } = session.groups[session.index];
  renderPhotoProgress(session);
  if (!share) {
    showFullPhoto(files[0], controller.signal);
    return;
  }

  nextPhotos.hidden = true;
  photoStatus.textContent = files.length === 1 ? "Se încarcă fotografia originală…" : "Se încarcă fotografiile originale…";
  const originals = [];
  const loaded = [];
  const failed = [];
  let size = 0;
  let remaining = [];
  for (const [index, file] of files.entries()) {
    if (controller.signal.aborted) return;
    try {
      const cached = session.deferred?.href === file.href ? session.deferred : null;
      const original = cached?.original || await readDatedPhoto(file, controller.signal);
      if (controller.signal.aborted) return;
      if (cached) session.deferred = null;
      if (originals.length && size + original.size > shareByteBudget) {
        session.deferred = { href: file.href, original };
        remaining = files.slice(index);
        break;
      }
      size += original.size;
      originals.push(original);
      loaded.push(file);
    } catch {
      failed.push(file);
    }
  }
  if (controller.signal.aborted || photoSession !== session || !photosDialog.open) return;

  const followUp = remaining.length ? [{ files: remaining, share: true }] : [];
  const payload = { files: originals.map(original => original.file) };
  if (!originals.length || !navigator.canShare(payload)) {
    session.groups.splice(session.index, 1, ...individualPhotoGroups([...loaded, ...failed]), ...followUp);
    preparePhotos(session);
    return;
  }

  session.groups.splice(session.index, 1, { files: loaded, share: true }, ...individualPhotoGroups(failed), ...followUp);
  session.ready = originals;
  sharePhotos.hidden = false;
  const count = originals.length;
  sharePhotos.textContent = usesIOS ? (count === 1 ? "Salvează în Poze" : "Salvează " + count + " în Poze") : "Partajează " + count;
  photoStatus.textContent = usesIOS ? (count === 1
    ? "Alege „Salvează imaginea” din meniul iPhone-ului."
    : "Alege „Salvează imaginile” din meniul iPhone-ului.") : "Alege destinația din meniul telefonului.";
  if (session.index + 1 < session.groups.length) {
    photoStatus.textContent += " Apoi continuă cu următoarele fotografii.";
  }
  showOriginal.textContent = originals.length === 1 ? "Deschide originalul" : "Deschide originalele pe rând";
  renderPhotoProgress(session);
}

async function sharePreparedPhotos() {
  const session = photoSession;
  const originals = session?.ready;
  if (!originals || sharePhotos.disabled) return;
  sharePhotos.disabled = previousPhotos.disabled = nextPhotos.disabled = showOriginal.disabled = true;
  try {
    const date = new Date();
    await navigator.share({ files: originals.map(original => original.stamp(date)) });
  } catch (error) {
    if (error.name !== "AbortError" && photoSession === session && session.ready === originals && photosDialog.open) {
      photoStatus.textContent = "Meniul de salvare nu s-a deschis. Încearcă din nou sau deschide originalul.";
      showOriginal.hidden = false;
    }
  } finally {
    sharePhotos.disabled = previousPhotos.disabled = nextPhotos.disabled = showOriginal.disabled = false;
  }
}

sharePhotos.addEventListener("click", sharePreparedPhotos);
showOriginal.addEventListener("click", () => {
  const session = photoSession;
  if (!session?.ready) return;
  const { files } = session.groups[session.index];
  session.groups.splice(session.index, 1, ...individualPhotoGroups(files));
  preparePhotos(session);
});
function movePhotoBatch(direction, button) {
  const session = photoSession;
  if (!session || button.hidden || button.disabled) return;
  session.index += direction;
  preparePhotos(session);
}

previousPhotos.addEventListener("click", () => movePhotoBatch(-1, previousPhotos));
nextPhotos.addEventListener("click", () => movePhotoBatch(1, nextPhotos));
photosDialog.addEventListener("close", () => {
  if (photosDialog.open) return;
  photoSession?.controller?.abort();
  photoSession = null;
  resetPhotoPanel();
});

singleDownload.addEventListener("click", event => openSinglePhoto(event, photoFile(cards[current])));
if (usesIOS) {
  singleDownload.setAttribute("aria-label", "Salvează fotografia în Poze");
  singleDownload.title = "Salvează în Poze";
}

if (usesIOS && hasNativePhotoShare()) {
  document.documentElement.classList.add("ios-photo-save");
  let press;
  let preventPreviewClick = false;

  function previewCard(target) {
    if (target === largePhoto) return cards[current];
    return target.closest(".view img")?.closest(".photo");
  }

  function cancelPress() {
    clearTimeout(press?.timer);
    press = null;
  }

  document.addEventListener("pointerdown", event => {
    cancelPress();
    preventPreviewClick = false;
    if (!event.isPrimary || event.pointerType !== "touch") return;
    const card = previewCard(event.target);
    if (!card) return;
    press = {
      id: event.pointerId, x: event.clientX, y: event.clientY, started: event.timeStamp, file: photoFile(card),
      timer: setTimeout(() => { if (!singleSaving) prepareOriginal(photoFile(card)); }, 425)
    };
  }, true);

  document.addEventListener("pointermove", event => {
    if (press?.id === event.pointerId &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 8) cancelPress();
  }, true);
  document.addEventListener("pointerup", event => {
    if (press?.id !== event.pointerId) return;
    const held = press.contextMenu || event.timeStamp - press.started >= 550;
    const { file } = press;
    cancelPress();
    if (!held || gesture?.dragging) return;
    preventPreviewClick = true;
    gesture = null;
    shareSinglePhoto(file);
  }, true);
  for (const event of ["pointercancel", "scroll"]) {
    document.addEventListener(event, cancelPress, { capture: true, passive: true });
  }
  document.addEventListener("contextmenu", event => {
    const card = previewCard(event.target);
    if (!card) return;
    event.preventDefault();
    if (press) press.contextMenu = true;
  });
  document.addEventListener("click", event => {
    if (!preventPreviewClick || !previewCard(event.target)) return;
    preventPreviewClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}


/* Event gallery: one canonical collection, multi-person filters, progressive display. */
const gallerySection = document.querySelector("#fotografii");
const galleryGrid = document.querySelector("#gallery-grid");
const allGalleryCards = [...galleryGrid.querySelectorAll(".photo")];
let filteredCards = [...allGalleryCards];
const pageSize = Number(document.body.dataset.pageSize) || 48;
let pageTarget = pageSize;
let pageLimit = 0;
let lastEventLayout = null;
const selectedPeople = new Set();
const filterButtons = [...document.querySelectorAll("[data-person]")];
const matchMode = document.querySelector("#match-mode");
const resultCount = document.querySelector("#results-count");
const loadMore = document.querySelector("#load-more");
const loadMoreArea = document.querySelector(".load-more-area");
const galleryMorePreview = document.querySelector("#gallery-more-preview");
const clearFilter = document.querySelector("#clear-filter");
const galleryEmpty = document.querySelector("#gallery-empty");
const selectDownload = document.querySelector("#download-selection");
collections.set("fotografii", { title: "Fotografii", cards: allGalleryCards });

/* Plan the complete rows before choosing the display cutoff. A batch ends
   at a row boundary, not at an arbitrary number of pictures. */
function planEventRows(ratios, width, gap, mobile) {
  const preferred = Math.max(190, Math.min(310, width / 4.4));
  const rows = [];
  let start = 0, sum = 0;
  for (let index = 0; index < ratios.length; index++) {
    sum += ratios[index];
    const count = index - start + 1;
    const height = (width - (count - 1) * gap) / sum;
    // Two-photo mobile rows avoid uneven masonry columns at the blur boundary.
    if (mobile ? count === 2 : height <= preferred) {
      rows.push({start, end:index + 1, height, fill:true});
      start = index + 1;
      sum = 0;
    }
  }
  if (start < ratios.length) {
    // Only the very last row of the complete result set may be incomplete.
    const count = ratios.length - start;
    const fitted = (width - (count - 1) * gap) / sum;
    const height = mobile ? Math.min(fitted, width * .66) : Math.min(preferred, fitted);
    rows.push({start, end:ratios.length, height, fill:height === fitted});
  }
  return rows;
}

function layoutEventGallery() {
  const width = Math.floor(galleryGrid.getBoundingClientRect().width);
  if (!width) return;
  const gap = parseFloat(getComputedStyle(galleryGrid).columnGap) || 9;
  const mobile = mobileLayout.matches;
  if (lastEventLayout?.cards === filteredCards && lastEventLayout.width === width &&
      lastEventLayout.gap === gap && lastEventLayout.mobile === mobile &&
      lastEventLayout.target === pageTarget) return;
  lastEventLayout = {cards:filteredCards, width, gap, mobile, target:pageTarget};
  const ratios = filteredCards.map(card => {
    const img = card.querySelector("img");
    const ratio = Number(img.getAttribute("width")) / Number(img.getAttribute("height"));
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 1.5;
  });
  const rows = planEventRows(ratios, width, gap, mobile);
  const target = Math.min(pageTarget, filteredCards.length);
  pageLimit = target ? (rows.find(row=>row.end >= target)?.end ?? filteredCards.length) : 0;
  const shown = new Set(filteredCards.slice(0, pageLimit));
  allGalleryCards.forEach(card => {
    card.hidden = !shown.has(card);
    if (card.hidden) {card.style.gridArea = "";card.style.width = "";}
  });
  galleryGrid.classList.remove("is-masonry");
  galleryGrid.classList.add("is-justified");
  for (const row of rows) {
    if (row.end > pageLimit) break;
    let remaining = width - (row.end - row.start - 1) * gap;
    for (let index = row.start; index < row.end; index++) {
      const card = filteredCards[index];
      const cardWidth = row.fill && index === row.end - 1
        ? remaining : Math.floor(ratios[index] * row.height * 64) / 64;
      card.style.width = cardWidth + "px";
      card.style.gridArea = "";
      remaining -= cardWidth;
    }
  }
  resultCount.textContent = filteredCards.length + (filteredCards.length === 1 ? " fotografie" : " fotografii") +
    (filteredCards.length > pageLimit ? " · " + pageLimit + " afișate" : "");
  refreshMorePreview();
}
function refreshMorePreview() {
  const next = filteredCards.slice(pageLimit, pageLimit + 4);
  const hasMore = next.length > 0;
  loadMore.hidden = !hasMore;
  if (loadMoreArea) loadMoreArea.hidden = !hasMore;
  if (!galleryMorePreview) return;
  const key = next.map(card=>card.dataset.id).join("|");
  if (galleryMorePreview.dataset.key === key) return;
  galleryMorePreview.dataset.key = key;
  galleryMorePreview.replaceChildren();
  if (!hasMore) return;
  galleryMorePreview.dataset.count = String(next.length);
  for (const card of next) {
    const source = card.querySelector(".view img");
    if (!source) continue;
    const image = document.createElement("img");
    image.src = source.getAttribute("src");
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.draggable = false;
    galleryMorePreview.append(image);
  }
}
function refreshEventGallery(reset = false) {
  if (reset) pageTarget = pageSize;
  filteredCards = allGalleryCards.filter(card => {
    if (!selectedPeople.size) return true;
    const people = new Set((card.dataset.people || "").split(" ").filter(Boolean));
    const selected = [...selectedPeople];
    return matchMode?.value === "all" ? selected.every(p => people.has(p)) : selected.some(p => people.has(p));
  });
  for (const button of filterButtons) button.setAttribute("aria-pressed", String(selectedPeople.has(button.dataset.person)));
  if (clearFilter) clearFilter.setAttribute("aria-pressed", String(!selectedPeople.size));
  galleryEmpty.hidden = filteredCards.length > 0;
  selectDownload.hidden = !selectedPeople.size || !filteredCards.length;
  layoutEventGallery();
}
for (const card of allGalleryCards) {
  addPhotoActions(card);
  card.querySelector(".view").addEventListener("click", () => {
    const index = filteredCards.indexOf(card);
    if (index >= 0) openLightbox(filteredCards, "O iarnă de poveste", index);
  });
}
filterButtons.forEach(button => button.addEventListener("click", () => {
  const person = button.dataset.person;
  if (selectedPeople.has(person)) selectedPeople.delete(person);
  else selectedPeople.add(person);
  refreshEventGallery(true);
}));
clearFilter?.addEventListener("click", () => {
  selectedPeople.clear(); refreshEventGallery(true);
});
matchMode?.addEventListener("change", () => refreshEventGallery(true));
loadMore.addEventListener("click", () => {
  const firstNew = filteredCards[pageLimit];
  if (!firstNew) return;
  pageTarget = pageLimit + pageSize;
  refreshEventGallery();
  requestAnimationFrame(() => {
    firstNew.querySelector(".view")?.focus({preventScroll:true});
    firstNew.scrollIntoView({block:"start",behavior:"auto"});
  });
});
if ("ResizeObserver" in window) new ResizeObserver(layoutEventGallery).observe(galleryGrid);
else addEventListener("resize", layoutEventGallery);
document.querySelectorAll("[data-download-set]").forEach(button => {
  if (button.id !== "download-selection") button.hidden = false;
  button.addEventListener("click", () => openDownloads(button.dataset.downloadSet));
});
document.querySelector(".intro-favorites").hidden = false;
document.querySelector("#favorite").hidden = false;
updateFavorites();
refreshEventGallery(true);

