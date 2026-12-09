/* =============================================
   DSCPLN — HTML escaping helpers
   Loaded first. Every user- or Claude-provided string (exercise,
   category, template, program, supplement and food names, notes, …)
   that goes into innerHTML must pass through esc(). Values that go
   into an inline handler as a JS string argument use jsArg().
   ============================================= */

const _ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

// Text or attribute value inside HTML.
function esc(v) {
  return v == null ? '' : String(v).replace(/[&<>"'`]/g, c => _ESC_MAP[c]);
}

// A quoted JS string literal for an inline handler attribute:
// onclick="openThing(${jsArg(id)})". JSON.stringify makes it a valid JS
// string, esc() keeps it from closing the HTML attribute.
function jsArg(v) {
  return esc(JSON.stringify(v == null ? '' : String(v)));
}
