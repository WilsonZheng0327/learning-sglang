// A marker puts the arrow's tip at the line's end, so the line's stroke runs on under the head and shows beside it
// where the head narrows, and on a curve beside the whole head. This hides the stroke under each head, so a line
// stops at its head's base. Use it on a viz's <svg>: `<svg use:arrowheads>`. It keeps a line's own dash pattern,
// and refits when a line moves or a new one appears.
export function arrowheads(svg: SVGSVGElement) {
  // how far the head reaches back from the line's end: refX in the marker's units, scaled to the stroke
  const head = (el: SVGGeometryElement, attr: string) => {
    const id = el.getAttribute(attr)?.match(/url\(#(.+)\)/)?.[1];
    const m = id ? svg.querySelector<SVGMarkerElement>(`marker#${CSS.escape(id)}`) : null;
    if (!m) return 0;
    const vb = m.viewBox.baseVal;
    const sw = m.markerUnits.baseVal === SVGMarkerElement.SVG_MARKERUNITS_USERSPACEONUSE ? 1 : parseFloat(getComputedStyle(el).strokeWidth) || 1;
    return ((m.refX.baseVal.value - vb.x) / vb.width) * m.markerWidth.baseVal.value * sw;
  };

  const fit = (el: SVGGeometryElement) => {
    const now = el.getAttribute('stroke-dasharray') ?? '';
    if (now !== el.dataset.fitted) el.dataset.dash = now;   // set by the component, not by us: it is the line's own
    const a = head(el, 'marker-start'), b = head(el, 'marker-end');
    if (!a && !b) return;
    const L = el.getTotalLength(), len = Math.max(0, L - a - b);
    const pat = (el.dataset.dash ?? '').split(/[\s,]+/).map(Number).filter((n) => n > 0);
    const list = [0, a];                                     // no stroke under the start's head
    if (!pat.length) list.push(len);
    else for (let t = 0, i = 0; t < len; i++) { const d = Math.min(pat[i % pat.length], len - t); list.push(d); t += d; }
    if (list.length % 2) list.push(L); else list.push(0, L); // then none under the end's head
    const v = list.map((n) => +n.toFixed(2)).join(' ');
    el.dataset.fitted = v;
    el.setAttribute('stroke-dasharray', v);
  };

  const all = () => svg.querySelectorAll<SVGGeometryElement>('[marker-end], [marker-start]').forEach(fit);
  all();
  const obs = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'childList') { all(); return; }
      const el = r.target as SVGGeometryElement;
      if (r.attributeName === 'stroke-dasharray' && el.getAttribute('stroke-dasharray') === el.dataset.fitted) continue;
      if (el.hasAttribute('marker-end') || el.hasAttribute('marker-start')) fit(el);
    }
  });
  obs.observe(svg, { subtree: true, childList: true, attributes: true, attributeFilter: ['d', 'x1', 'y1', 'x2', 'y2', 'points', 'marker-start', 'marker-end', 'stroke-width', 'stroke-dasharray'] });
  return { destroy: () => obs.disconnect() };
}
