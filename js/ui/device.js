/* Settings pieces about this device (not the crew): the look (light/dark), the phone's GitHub key, and Lock this iPhone.
   The Settings place puts these where it wants: ctx.ui.device.githubKey(ctx), ctx.ui.device.lockPhone(ctx). */
import { h } from './h.js';
import { button } from './button.js';
import { card } from './card.js';
import { confirmBox } from './confirm.js';
import { live } from './morph.js';
import { themePicker, themeNote } from './theme.js';

export function appearance() {
  return card({ title: 'Appearance', key: 'dev-appearance', h: 2 }, themePicker(), themeNote());
}

/* Sam's own limited GitHub key: pasted once, kept encrypted on this phone, used only to make crew-command issues. */
export function githubKey(ctx) {
  const gh = ctx.source && ctx.source.gh;
  if (!gh) return null;
  const st = gh.state();
  const words = st === 'saved'
    ? 'Your taps go straight to your crew (a GitHub issue made for you). The key is kept on this iPhone, locked with your phone code.'
    : st === 'stale'
      ? 'Your phone code changed, so the saved key can’t be opened. Paste it again.'
      : 'Without a key, each tap opens GitHub and you press Create. With one, taps go straight to your crew.';
  const field = h('input', { id: 'ghkey', type: 'password', class: 'field', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
    aria: { describedby: 'ghkey-h' }, placeholder: 'github_pat_…' });
  const save = button({ label: 'Save key', kind: 'primary', waitText: 'Saving…', doneText: 'Saved', once: false,
    onClick: async () => {
      const f = live(field);  // the one on screen (new data may have redrawn this card since)
      if (!f.value.trim()) { f.focus(); return { ok: false, message: 'Paste your GitHub key first.' }; }
      const r = await gh.save(f.value);
      if (r.ok) { f.value = ''; f.removeAttribute('aria-invalid'); delete f.dataset.dirty; ctx.rerender(); }
      else { f.setAttribute('aria-invalid', 'true'); f.focus(); }
      return r;
    } });
  const check = st === 'saved' ? button({ label: 'Check it', waitText: 'Checking…', doneText: 'It works', once: false, onClick: () => gh.check() }) : null;
  const forget = st !== 'none' ? button({ label: 'Remove key', kind: 'quiet', once: false,
    before: () => confirmBox({ title: 'Remove the GitHub key?', text: 'Taps will open GitHub again, and you press Create each time.', yes: 'Remove', no: 'Keep it', danger: true }),
    onClick: () => { const r = gh.forget(); ctx.rerender(); return r; } }) : null;
  return card({ title: 'Send taps straight to your crew', key: 'dev-gh', h: 2 },
    h('p', { id: 'ghkey-h', class: 'hint' }, words, ' Make a fine-grained key on github.com for the claude-fantasy repo with Issues: Read and write, and nothing else.'),
    h('label', { class: 'label', for: 'ghkey' }, 'GitHub key'),
    h('div', { class: 'field-row' }, field, save), h('div', { class: 'btn-row' }, check, forget));
}

/* "Lock this iPhone": forgets the key; the Home Screen link no longer opens the app (until the code is typed again). */
export function lockPhone(ctx) {
  if (!ctx.source || !ctx.source.lock) return null;
  return button({ label: 'Lock this iPhone', icon: 'lock', kind: 'ghost', once: false, key: 'lock-phone',
    before: () => confirmBox({ title: 'Lock this iPhone?', text: 'You’ll need your phone code to open the app again.', yes: 'Lock it', no: 'Cancel', danger: true }),
    onClick: () => { ctx.lockNow(); return { ok: true }; } });
}
