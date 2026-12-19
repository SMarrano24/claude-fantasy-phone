/* The few formatters the page needs. Python writes every sentence; the page only turns times into the viewer's own
   clock (the phone shows its own time zone, v3 rule) and numbers into tidy text. A minus is U+2212, never "−0.0". */

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function toDate(x) {
  if (x == null || x === '') return null;
  const d = typeof x === 'number' ? new Date(x) : new Date(String(x));
  return isNaN(d.getTime()) ? null : d;
}

/* "4:05 PM" */
export function clock(x) {
  const d = toDate(x);
  if (!d) return '';
  let hr = d.getHours();
  const ap = hr >= 12 ? 'PM' : 'AM';
  hr = hr % 12 || 12;
  return `${hr}:${String(d.getMinutes()).padStart(2, '0')} ${ap}`;
}

/* "4:05 PM" today, "Yesterday 4:05 PM", "Tue 4:05 PM" this week, else "Dec 3, 4:05 PM" (v3's header time). */
export function when(x, now = new Date()) {
  const d = toDate(x);
  if (!d) return '';
  const day = t => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return clock(d);
  if (diff === 1) return 'Yesterday ' + clock(d);
  if (diff > 1 && diff < 7) return DAY[d.getDay()] + ' ' + clock(d);
  return `${MON[d.getMonth()]} ${d.getDate()}, ${clock(d)}`;
}

/* The same time inside a sentence: "at 4:05 PM", "yesterday at 4:05 PM", "on Tue at 4:05 PM", "on Dec 3 at 4:05 PM". */
export function whenIn(x, now = new Date()) {
  const s = when(x, now);
  if (!s) return '';
  const at = 'at ' + clock(x);
  if (s === clock(x)) return at;
  if (s.startsWith('Yesterday')) return 'yesterday ' + at;
  return 'on ' + s.slice(0, -clock(x).length).replace(/,?\s*$/, '') + ' ' + at;
}

/* How old the crew's last check is, by the viewer's own clock: {minutes, level, text}. "fresh" under 40 minutes, "old"
   under 3 hours, "stale" after (the same steps as fantasy/out/view.py). The page works it out itself because the view's own words
   were right only in the minute it was made. null when the view doesn't say when the crew ran. */
export function freshness(ran, now = new Date()) {
  const d = toDate(ran);
  if (!d) return null;
  const minutes = Math.max(0, Math.round((now - d) / 60000));
  const level = minutes < 40 ? 'fresh' : minutes < 180 ? 'old' : 'stale';
  const text = level === 'stale' ? `Last checked ${whenIn(d, now)}` : `Checked ${whenIn(d, now)}` + (level === 'old' ? ` (${ago(d, now)})` : '');
  return { minutes, level, text };
}

/* "5 min ago", "2 h ago", "3 days ago" */
export function ago(x, now = new Date()) {
  const d = toDate(x);
  if (!d) return '';
  const m = Math.max(0, Math.round((now - d) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const hrs = Math.round(m / 60);
  if (hrs < 36) return `${hrs} h ago`;
  return `${Math.round(hrs / 24)} days ago`;
}

/* num(3.456, 1) -> "3.5"; num(-2) -> "−2"; signed(+1.5) -> "+1.5". Never "−0". */
export function num(x, digits = 1) {
  const v = Number(x);
  if (!isFinite(v)) return '–';
  const s = Math.abs(v).toFixed(digits);
  return (v < 0 && Number(s) !== 0 ? '−' : '') + s;
}
export function signed(x, digits = 1) {
  const v = Number(x);
  if (!isFinite(v)) return '–';
  const s = num(v, digits);
  return v > 0 && Number(Math.abs(v).toFixed(digits)) !== 0 ? '+' + s : s;
}
/* pct(62.4) -> "62%" (x is already 0-100) */
export const pct = (x, digits = 0) => (x == null || x === '' || !isFinite(Number(x))) ? '–' : num(x, digits) + '%';
