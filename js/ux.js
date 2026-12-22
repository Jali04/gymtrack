/* =============================================
   GYMTRACK — UX helpers
   Less scrolling: sticky headers/footers, floating
   "add exercise" button, auto-scroll to new items.
   ============================================= */

(function () {
  // Expose the sticky app header height as a CSS variable so other
  // sticky elements (e.g. the active-workout bar) can sit right below it.
  function setHeaderVar() {
    const h = document.querySelector('.header');
    if (!h) return;
    document.documentElement.style.setProperty('--app-header-h', h.offsetHeight + 'px');
  }

  // Hide the floating "+ Übung" button while the regular in-list
  // button is already visible, so the two never compete.
  function initFabVisibility() {
    const fab = document.getElementById('fabAddExercise');
    const inlineBtn = document.getElementById('btnAddExercise');
    if (!fab || !inlineBtn || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        fab.classList.toggle('fab-hidden', entry.isIntersecting);
      });
    }, { threshold: 0.6, rootMargin: '0px 0px -130px 0px' });
    io.observe(inlineBtn);
  }

  window.addEventListener('resize', setHeaderVar);
  document.addEventListener('DOMContentLoaded', () => {
    setHeaderVar();
    const h = document.querySelector('.header');
    if (h && 'ResizeObserver' in window) new ResizeObserver(setHeaderVar).observe(h);
    initFabVisibility();
  });
})();

/* After "+ Satz": bring the new row into view and focus its first input. */
function scrollLastSetIntoView() {
  setTimeout(() => {
    const c = document.getElementById('setsContainer');
    const last = c && c.lastElementChild;
    if (!last) return;
    last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const inp = last.querySelector('input:not(.set-rpe)');
    if (inp) inp.focus({ preventScroll: true });
  }, 30);
}

/* Legal pages open inside the app. As separate pages they left the installed
   app without a way back (no browser buttons there) and reloaded it. */
let _legalOpener = null;

function openLegalPage(href, opener) {
  const box = document.getElementById('legalFrame');
  const frame = document.createElement('iframe');
  frame.title = document.getElementById('legalModalTitle').textContent;
  // A fresh frame per open adds no history entry, so Back closes the overlay.
  frame.src = href + (lang === 'en' && !href.includes('#') ? '#en' : '');
  box.replaceChildren(frame);
  _legalOpener = opener || null;
  openModal('legalModal');
  document.getElementById('legalBackBtn').focus({ preventScroll: true });
}

/* Called by closeModal(), so it also runs for the phone's Back button. */
function onLegalClosed() {
  if (_legalOpener) _legalOpener.focus({ preventScroll: true });
  _legalOpener = null;
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('legalModal').classList.contains('open')) closeModal('legalModal');
});

document.addEventListener('click', e => {
  if (e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const a = e.target.closest && e.target.closest('a[href^="legal/"]');
  if (!a) return;
  e.preventDefault();
  openLegalPage(a.getAttribute('href'), a);
});
