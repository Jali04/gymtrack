/* Legal pages: only needed when the app shows them in its own overlay (js/ux.js).
   Without JS or opened directly they are plain pages with a link back to the app. */
(function () {
  if (window.self === window.top) return;
  document.documentElement.classList.add('embedded');

  // Key presses in here do not reach the app.
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { try { parent.closeModal('legalModal'); } catch (err) {} }
  });

  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href');
    if (/^https?:/.test(href)) { a.target = '_blank'; return; }
    // No history entries inside the frame: the app's Back button has to close
    // the overlay, not step through the pages.
    e.preventDefault();
    if (href[0] === '#') {
      const t = document.getElementById(href.slice(1));
      if (t) t.scrollIntoView();
    } else {
      location.replace(a.href);
    }
  });
})();
