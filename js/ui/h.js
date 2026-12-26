/* h(): the one way the front end makes elements. No HTML strings anywhere (nothing to escape, nothing to inject).

   h('button', {class: 'btn', type: 'button', onclick: fn, aria: {pressed: 'true'}, data: {id: 'x'}}, 'Label', icon('check'))
   - props: class (string or array, falsy entries dropped), style (object), aria / data (objects), on<event> (function),
     any other key is set as an attribute (true -> "", false/null/undefined -> left out). `key` becomes data-key, which the
     re-render (morph in app.js) uses to match elements between renders.
   - children: strings, numbers, nodes, arrays (flattened), null/false/undefined (skipped). */

export const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) {
    kids.unshift(props);
    props = {};
  }
  const svg = tag === 'svg' || props.svg === true;
  const el = svg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  setProps(el, props);
  append(el, kids);
  return el;
}

export function setProps(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false || k === 'svg') continue;
    if (k === 'class' || k === 'className') {
      const c = Array.isArray(v) ? v.filter(Boolean).join(' ') : String(v);
      if (c) el.setAttribute('class', c);
    } else if (k === 'style' && typeof v === 'object') {
      for (const [p, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (p.startsWith('--')) el.style.setProperty(p, String(sv));
        else el.style[p] = sv;
      }
    } else if (k === 'aria' && typeof v === 'object') {
      for (const [a, av] of Object.entries(v)) if (av != null && av !== false) el.setAttribute('aria-' + a, av === true ? 'true' : String(av));
    } else if (k === 'data' && typeof v === 'object') {
      for (const [d, dv] of Object.entries(v)) if (dv != null && dv !== false) el.setAttribute('data-' + d, String(dv));
    } else if (k === 'key') {
      el.setAttribute('data-key', String(v));
    } else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v);
      // remember the handler so a re-render (morph) can move it onto the element that stays on screen
      (el.__on || (el.__on = {}))[k.slice(2).toLowerCase()] = v;
    } else if (k === 'text') {
      el.textContent = String(v);
    } else if (k === 'value' && 'value' in el) {
      el.value = String(v);
      el.setAttribute('value', String(v));
    } else if (k === 'checked' && 'checked' in el) {
      el.checked = !!v;
      if (v) el.setAttribute('checked', '');
    } else {
      el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  return el;
}

export function append(el, kids) {
  for (const k of flat(kids)) el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}

function flat(kids, out = []) {
  for (const k of kids) {
    if (k == null || k === false || k === true) continue;
    if (Array.isArray(k)) flat(k, out);
    else if (typeof NodeList !== 'undefined' && k instanceof NodeList) flat([...k], out);
    else out.push(k);
  }
  return out;
}

export const frag = (...kids) => append(document.createDocumentFragment(), kids);
export const text = s => document.createTextNode(String(s == null ? '' : s));

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

/* A unique id for aria-labelledby / aria-controls pairs. Stable per prefix+key when a key is given, so a re-render keeps
   the same ids (focus and aria links survive the morph). */
let n = 0;
export function uid(prefix = 'cf', key) {
  return key != null ? `${prefix}-${String(key).replace(/[^A-Za-z0-9_-]/g, '_')}` : `${prefix}-${++n}`;
}

/* Visually hidden text for screen readers (a dot that means "needs you", a count's meaning, …). */
export const sr = s => h('span', { class: 'sr' }, s);
