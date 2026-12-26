/* actionButton(action, opts): the button for a view Action {kind, args, label, cmd?, confirm?, danger?, done_text?,
   wait_text?}. Pressing it asks the confirm box first when the Action carries one (the words come from Python), then
   runs it through the app's one act() (Mac bridge, phone GitHub issue, or the stub) with busy / done / failed states.
   Buttons for the same thing share a group (args.id), so every copy of an idea's buttons is held at once.
   setActor(fn) is called once by app.js; places normally use ctx.actionButton, which is this. */
import { button, linkButton } from './button.js';
import { confirmBox } from './confirm.js';

let actor = async () => ({ ok: false, message: 'The app isn’t ready yet.' });
export function setActor(fn) { actor = fn; }
export const act = (action, opts) => actor(action, opts);

/* The phone can only send what has a crew command (Python's cmd / cmd_form), open a link, or do what the page does itself.
   What it can't send isn't a button there: the Action's own line (mac: "Open the app on your Mac to connect Yahoo.") says
   where it is done. One rule for the banners and every place. */
const opt = (o, k) => (o !== null && typeof o === 'object' && k in o ? o[k] : undefined);
const HERE = /^(open|open_url|go|refresh|counter|rework|load_builder)$/;
export const canSend = (ctx, a) => !!a && (!(ctx && ctx.isPhone) || !!opt(a, 'cmd') || !!opt(a, 'cmd_form') || HERE.test(a.kind));
export const macLine = a => (a && opt(a, 'mac')) || '';
/* What an Action is about, as the phone's "sent" marks know it: every button of one idea or one offer shares it. */
export const markId = a => { const g = opt(a, 'args') || {}; return String(opt(g, 'mark') || opt(g, 'id') || opt(g, 'offer_id') || opt(a, 'id') || opt(a, 'cmd') || ''); };

const OPEN = new Set(['open', 'open_url']);

export function actionButton(action, opts = {}) {
  if (!action) return null;
  const isOpen = OPEN.has(action.kind);
  const group = opts.group || (action.args && (action.args.group || action.args.id)) || null;
  return button({
    label: action.label || opts.label || 'Do it',
    kind: opts.kind || (action.danger ? 'danger' : action.primary || opts.primary ? 'primary' : 'ghost'),
    size: opts.size, icon: opts.icon || (isOpen ? 'external' : null), key: opts.key, class: opts.class,
    group, waitText: action.wait_text || opts.waitText, doneText: action.done_text || opts.doneText,
    once: opts.once !== undefined ? opts.once : !isOpen, quiet: opts.quiet,
    state: action.state || null,
    data: { kind: action.kind, cmd: action.cmd || null },
    before: action.confirm ? (() => {
      const c = action.confirm;
      return confirmBox({ title: c.title, text: c.text, yes: c.yes, no: c.no, danger: !!(action.danger || c.danger), careful: !!(action.careful || c.careful) });
    }) : null,
    onClick: async () => {
      const res = await actor(action, Object.assign({}, opts, { confirmed: !!action.confirm }));
      if (opts.after) { try { opts.after(res); } catch (e) { /* the result still shows */ } }
      return res;
    },
  });
}

/* A row of Actions (an item's buttons): the first non-danger one is primary unless told otherwise (primary false: quiet). */
export function actionRow(actions, opts = {}) {
  const list = (actions || []).filter(Boolean);
  let primaryGiven = list.some(a => a.primary);
  return list.map((a, i) => actionButton(a, Object.assign({}, opts, {
    primary: a.primary || (a.primary !== false && !primaryGiven && !a.danger && i === 0 && opts.firstPrimary !== false),
    key: (opts.keyPrefix || '') + (a.kind || 'a') + '-' + i,
  })));
}

export { linkButton };
