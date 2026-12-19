/* Tabs (WAI-ARIA tabs pattern) and the segmented radio group.

   tabs({id, label, items:[{id, label, count?, countLabel?}], value, panel(id) -> Node, onChange(id)})
     A tablist with roving tabindex: ←/→ (and ↑/↓) move and select, Home/End jump, the panel is role=tabpanel and named
     by its tab. Only the chosen panel is drawn (panel(id) is called again on a change). The choice is remembered per
     `id`, so a re-render (new data) keeps the tab the owner picked.

   segmented({label, options:[{value, label, hint?}], value, onChange(value) -> result?, size})
     A radiogroup of pill buttons (one choice, like the fairness levels or Off/Preview/On). Arrow keys move and choose.
     A value may be '' (the league bar's "All leagues"). onChange may return a promise: while it works the group is busy;
     {cancelled:true} (the owner said no) puts the old choice back quietly; {ok:false, message} puts it back and says why
     (v3: "the page flips only its own switch, and only on ok"). Focus stays on the choice that is really on. */
import { h, uid } from './h.js';
import { toast } from './toast.js';
import { live } from './morph.js';

const chosen = new Map();

export function tabs(o = {}) {
  const id = o.id || uid('tabs');
  const ids = o.items.map(i => i.id);
  let value = chosen.has(id) && ids.includes(chosen.get(id)) ? chosen.get(id) : (ids.includes(o.value) ? o.value : ids[0]);
  const tabId = v => `${id}-tab-${v}`, panelId = `${id}-panel`;
  const list = h('div', { class: ['tabs', o.class], role: 'tablist', aria: { label: o.label } },
    o.items.map(it => h('button', {
      type: 'button', role: 'tab', id: tabId(it.id), class: 'tab', key: 'tab-' + it.id,
      aria: { selected: it.id === value ? 'true' : 'false', controls: panelId },
      tabindex: it.id === value ? '0' : '-1', data: { value: it.id },
      onclick: e => select(e.currentTarget.dataset.value, true),
      onkeydown: onKey,
    }, h('span', { class: 'tab-t' }, it.label),
    it.count ? h('span', { class: 'count' }, String(it.count), it.countLabel ? h('span', { class: 'sr' }, ' ' + it.countLabel) : null) : null)));
  const panel = h('div', { class: 'tab-panel', role: 'tabpanel', id: panelId, tabindex: '0', aria: { labelledby: tabId(value) }, key: 'panel' },
    o.panel ? o.panel(value) : null);
  const wrap = h('div', { class: 'tabs-wrap', id, key: id }, list, panel);
  wrap.__panel = o.panel;
  wrap.__onChange = o.onChange;

  function select(v, focus) {
    const w = live(wrap);
    if (v == null) return;
    chosen.set(id, v);
    for (const t of w.querySelectorAll(':scope > [role=tablist] > [role=tab]')) {
      const on = t.dataset.value === v;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    const p = w.querySelector(':scope > [role=tabpanel]');
    p.setAttribute('aria-labelledby', tabId(v));
    if (w.__panel) { p.replaceChildren(w.__panel(v) || ''); }
    if (w.__onChange) w.__onChange(v);
  }
  function onKey(e) {
    const tabsEls = [...live(wrap).querySelectorAll(':scope > [role=tablist] > [role=tab]')];
    const i = tabsEls.indexOf(e.currentTarget);
    let j = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % tabsEls.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + tabsEls.length) % tabsEls.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabsEls.length - 1;
    if (j == null) return;
    e.preventDefault();
    select(tabsEls[j].dataset.value, true);
  }
  return wrap;
}

export function segmented(o = {}) {
  const gid = o.id || uid('seg');
  let value = o.value;
  const opts = o.options || [];
  const hasValue = opts.some(x => x.value === value);
  const group = h('div', {
    class: ['seg', o.size && 'seg-' + o.size, o.class], role: 'radiogroup', id: gid, key: o.key || gid,
    aria: { label: o.label, labelledby: o.labelledBy, describedby: o.describedBy },
  }, opts.map((x, i) => h('button', {
    type: 'button', role: 'radio', class: 'seg-opt', key: 'opt-' + x.value, data: { value: x.value },
    aria: { checked: x.value === value ? 'true' : 'false', disabled: x.disabled ? 'true' : null, describedby: x.hintId },
    tabindex: (x.value === value || (!hasValue && i === 0)) ? '0' : '-1', title: x.hint || null,
    onclick: e => choose(e.currentTarget.closest('[role=radiogroup]'), e.currentTarget.dataset.value, false),
    onkeydown: onKey,
  }, x.icon || null, h('span', { class: 'seg-t' }, x.label), x.sub ? h('small', { class: 'seg-sub' }, x.sub) : null)));
  group.__onChange = o.onChange;

  async function choose(g, v, focus) {
    g = live(g);
    if (v == null || g.getAttribute('aria-busy') === 'true') return;
    const btns = [...g.querySelectorAll('[role=radio]')];
    const target = btns.find(b => b.dataset.value === v);
    if (!target || target.getAttribute('aria-disabled') === 'true') return;
    const before = (btns.find(b => b.getAttribute('aria-checked') === 'true') || {}).dataset;
    const prev = before ? before.value : null;
    if (prev === v) { if (focus) target.focus(); return; }
    mark(btns, v, focus);
    if (!g.__onChange) return;
    g.setAttribute('aria-busy', 'true');
    let res;
    try { res = await g.__onChange(v); } catch (e) { res = { ok: false, message: (e && e.message) || '' }; }
    g.removeAttribute('aria-busy');
    if (res && (res.cancelled || res.ok === false)) {
      // the old choice goes back; whoever was standing in the group stands on it (not on a choice that isn't on)
      mark(btns, prev, g.contains(document.activeElement));
      if (!res.cancelled) toast(res.message || res.said || 'That didn’t change. Try again.', { level: 'bad' });
    } else if (res && res.message) toast(res.message, { level: 'good' });
  }
  function mark(btns, v, focus) {
    const some = btns.some(b => b.dataset.value === v);   // nothing chosen yet: Tab still reaches the first one
    for (const b of btns) {
      const on = b.dataset.value === v;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on || (!some && b === btns[0]) ? 0 : -1;
      if (on && focus) b.focus();
    }
  }
  function onKey(e) {
    const g = e.currentTarget.closest('[role=radiogroup]');
    const btns = [...g.querySelectorAll('[role=radio]')].filter(b => b.getAttribute('aria-disabled') !== 'true');
    const i = btns.indexOf(e.currentTarget);
    let j = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % btns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = btns.length - 1;
    if (j == null) return;
    e.preventDefault();
    choose(g, btns[j].dataset.value, true);
  }
  return group;
}
