// BEARY AI — Interactive Frontend Controller
// Zero build steps. Reads data/sample-lexicon.json, so the site must be served over HTTP.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let lexiconData = [];
let loadState = 'loading';  // 'loading' | 'ready' | 'failed'
let activeCategory = 'All';

/* ---------- Photographs not yet on disk: collapse the slot, no placeholder boxes ---------- */
$$('img[src^="assets/"]').forEach(img => {
  const mark = () => img.closest('[data-img]')?.classList.add('missing');
  img.addEventListener('error', mark);
  if (img.complete && img.naturalWidth === 0) mark();
});

/* ---------- Scroll reveals (staggered, no springs) ---------- */
$$('.needs-cols, .timeline').forEach(group => {
  $$(':scope > .reveal', group).forEach((el, i) => el.style.setProperty('--d', `${i * 120}ms`));
});
if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visible'); revealObserver.unobserve(e.target); } });
  }, { threshold: 0.1 });
  $$('.reveal').forEach(el => revealObserver.observe(el));
} else {
  $$('.reveal').forEach(el => el.classList.add('visible'));
}

/* ---------- Scroll-linked: hero parallax, roadmap rail (navbar is static inside the hero) ---------- */
const parallax = $$('[data-speed]');
const timeline = $('#timeline');
const railFill = $('#railFill');
const nodes = $$('.node');
let ticking = false;

function onScroll() {
  const y = window.scrollY;
  const vh = window.innerHeight;
  if (!reduceMotion && y < vh * 1.3) {
    parallax.forEach(el => { el.style.transform = `translate3d(0, ${(y * parseFloat(el.dataset.speed)).toFixed(1)}px, 0)`; });
  }
  if (timeline && railFill) {
    const r = timeline.getBoundingClientRect();
    railFill.style.setProperty('--p', Math.min(1, Math.max(0, (vh * 0.6 - r.top) / r.height)).toFixed(4));
    nodes.forEach(n => n.classList.toggle('reached', $('.dot', n).getBoundingClientRect().top < vh * 0.6));
  }
  ticking = false;
}
window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
window.addEventListener('resize', onScroll);
onScroll();

/* ---------- Quote switcher (crossfade) ---------- */
const qTabs = $$('.q-tab');
const qPanels = $$('.q-panel');
qTabs.forEach(t => t.addEventListener('click', () => {
  qTabs.forEach(x => { const on = x === t; x.classList.toggle('active', on); x.setAttribute('aria-selected', on); });
  qPanels.forEach(p => p.classList.toggle('active', p.dataset.idx === t.dataset.idx));
}));

/* ---------- Lexicon: specimen plate + ruled ledger ---------- */
const TOTAL_COMPILED = 20000;
const ledgerList = $('#ledgerList');
const specimen = $('#specimen');
const specInner = $('#specInner');
const searchInput = $('#lexiconSearch');
const filtersEl = $('#dividers');
const lexCount = $('#lexCount');
const moreCount = $('#moreCount');
let activeIndex = 0;      // index into lexiconData
let visible = [];         // indices currently listed
let fadeTimer = null;

const catNo = (i) => `№ ${String(i + 1).padStart(4, '0')}`;
const dialectOf = (item) => item.dialect && item.dialect !== 'Not recorded' ? item.dialect : '';
// Lets plain typing match the romanisation: "e" finds ē and ϵ, "t" finds ṭ. Kannada is unaffected.
const fold = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ϵ/g, 'e').toLowerCase();

function buildFilters() {
  if (!filtersEl) return;
  const cats = ['All', ...new Set(lexiconData.map(d => d.category).filter(Boolean))];
  filtersEl.innerHTML = cats.map(c => `<button class="filter${c === activeCategory ? ' active' : ''}" role="tab" aria-selected="${c === activeCategory}" data-category="${esc(c)}">${esc(c)}</button>`).join('');
}
filtersEl?.addEventListener('click', e => {
  const b = e.target.closest('.filter');
  if (!b) return;
  activeCategory = b.dataset.category;
  $$('.filter', filtersEl).forEach(x => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', on); });
  renderLedger();
});

function specimenHTML(item, i) {
  return `
    <div class="spec-top"><span><b>${catNo(i)}</b></span><span>${esc(dialectOf(item))}</span></div>
    <h3 class="spec-word">${esc(item.word)}</h3>
    <p class="spec-kn" lang="kn">${esc(item.kannada)}</p>
    ${item.phonetic ? `<p class="spec-phon">/${esc(item.phonetic)}/</p>` : ''}
    <p class="spec-meaning">${esc(item.meaning)}</p>
    ${item.example ? `<p class="spec-ex">“${esc(item.example)}”</p>` : ''}
    ${item.category ? `<p class="spec-cat">Filed under ${esc(item.category)}</p>` : ''}
    <div class="spec-actions">
      <button class="btn btn-cream" type="button" data-act="edit">Suggest Edit</button>
      <button class="btn btn-ghost" type="button" data-act="voice">Record Voice</button>
    </div>`;
}

function showSpecimen(i, { animate = true, flash = false } = {}) {
  const item = lexiconData[i];
  if (!item || !specInner) return;
  activeIndex = i;
  $$('.row', ledgerList).forEach(r => { const on = +r.dataset.i === i; r.classList.toggle('active', on); r.setAttribute('aria-current', on ? 'true' : 'false'); });
  clearTimeout(fadeTimer);
  if (!animate || reduceMotion) { specInner.innerHTML = specimenHTML(item, i); specInner.classList.remove('fading'); }
  else {
    specInner.classList.add('fading');
    fadeTimer = setTimeout(() => { specInner.innerHTML = specimenHTML(item, i); specInner.classList.remove('fading'); }, 230);
  }
  if (flash) { specimen.classList.remove('flash'); void specimen.offsetWidth; specimen.classList.add('flash'); }
}

function renderLedger() {
  if (!ledgerList) return;
  if (loadState !== 'ready') {
    const text = loadState === 'loading' ? 'Loading the preview…' : 'The preview could not be loaded. Please refresh the page.';
    ledgerList.innerHTML = `<li class="ledger-empty">${text}</li>`;
    return;
  }
  const q = (searchInput?.value || '').trim().toLowerCase();
  visible = lexiconData.map((_, i) => i).filter(i => {
    const item = lexiconData[i];
    const okCat = activeCategory === 'All' || item.category === activeCategory;
    const okQ = !q || [item.word, item.meaning, item.kannada, dialectOf(item), item.example].some(v => fold(v).includes(fold(q)));
    return okCat && okQ;
  });
  const filtered = q || activeCategory !== 'All';
  if (lexCount) lexCount.textContent = filtered
    ? `${visible.length} matching · 20,000+ compiled`
    : `Preview · ${lexiconData.length} of 20,000+ entries`;
  if (moreCount) moreCount.textContent = `+ ${Math.max(0, TOTAL_COMPILED - lexiconData.length).toLocaleString('en-US')}`;

  if (!visible.length) {
    ledgerList.innerHTML = `<li class="ledger-empty">No preview entry matches “${esc(q || activeCategory)}”. The full 20,000-word compilation will be searchable here once it is connected.</li>`;
    return;
  }
  ledgerList.innerHTML = visible.map(i => {
    const item = lexiconData[i];
    return `<li><button class="row${i === activeIndex ? ' active' : ''}" type="button" data-i="${i}" aria-current="${i === activeIndex}">
      <span class="r-no">${catNo(i)}</span>
      <span class="r-word"><b>${esc(item.word)}</b><span lang="kn">${esc(item.kannada)}</span></span>
      <span class="r-mean">${esc(item.meaning)}</span>
      <span class="r-dia">${esc(dialectOf(item))}</span>
    </button></li>`;
  }).join('');
  if (!visible.includes(activeIndex)) showSpecimen(visible[0]);
}

const isNarrow = () => window.matchMedia('(max-width: 900px)').matches;
function bringSpecimenIntoView() {
  if (isNarrow()) specimen.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

ledgerList?.addEventListener('click', e => {
  const row = e.target.closest('.row');
  if (!row) return;
  const i = +row.dataset.i;
  if (i !== activeIndex) showSpecimen(i);
  bringSpecimenIntoView();
});

$('#lexRandom')?.addEventListener('click', () => {
  if (!lexiconData.length) return;
  let pool = visible.length ? visible : lexiconData.map((_, i) => i);
  if (pool.length > 1) pool = pool.filter(i => i !== activeIndex);
  const i = pool[Math.floor(Math.random() * pool.length)];
  showSpecimen(i, { flash: true });
  const row = $(`.row[data-i="${i}"]`, ledgerList);
  if (row && !isNarrow()) row.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' });
  bringSpecimenIntoView();
});

specimen?.addEventListener('click', e => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const item = lexiconData[activeIndex];
  if (!item) return;
  const label = `${catNo(activeIndex)} · ${item.word} (${item.kannada})`;
  if (btn.dataset.act === 'edit') {
    openModal('Suggest an Edit', `Help refine “${item.word}”: spelling variants, dialect notes, meaning or example sentences.`, 'Volunteer',
      `Entry ${label}\nSuggested correction: `);
  } else {
    openModal('Record Your Voice', `Pledge a 15-second recording pronouncing “${item.word}” as it is spoken in your hometown. We will follow up with a simple recording link.`, 'Volunteer',
      `Voice pledge: 15-second pronunciation clip of ${label}\nMy hometown / dialect: `);
  }
});

searchInput?.addEventListener('input', renderLedger);
renderLedger();

fetch('data/sample-lexicon.json')
  .then(res => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  })
  .then(data => {
    if (!Array.isArray(data) || !data.length) throw new Error('empty preview');
    lexiconData = data;
    loadState = 'ready';
    activeIndex = 0;
    buildFilters();
    renderLedger();
    showSpecimen(visible.length ? visible[0] : 0, { animate: false });
  })
  .catch(err => {
    loadState = 'failed';
    renderLedger();
    console.error('Lexicon preview failed to load:', err.message);
  });

/* ---------- Intake modal ---------- */
const modalBackdrop = $('#intakeModal');
const modalTitle = $('#modalTitle');
const modalDesc = $('#modalDesc');
const modalRole = $('#modalRole');
const intakeForm = $('#intakeForm');
const toast = $('#toast');

function openModal(title, desc, role = 'Volunteer', notes = '') {
  modalTitle.textContent = title;
  modalDesc.textContent = desc;
  if (modalRole) modalRole.value = role;
  const notesEl = $('#notes');
  if (notesEl) notesEl.value = notes;
  modalBackdrop.classList.add('open');
  setTimeout(() => $('#fullName')?.focus(), 50);
}
function closeModal() { modalBackdrop.classList.remove('open'); }
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3400);
}

$$('[data-open-modal]').forEach(btn => btn.addEventListener('click', () => openModal(btn.dataset.title, btn.dataset.desc, btn.dataset.role || 'Volunteer')));
$('#modalClose')?.addEventListener('click', closeModal);
modalBackdrop?.addEventListener('click', e => { if (e.target === modalBackdrop) closeModal(); });
intakeForm?.addEventListener('submit', e => {
  e.preventDefault();
  closeModal();
  intakeForm.reset();
  showToast('Response recorded (frontend demo mode — connect Supabase/Forms to persist).');
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
