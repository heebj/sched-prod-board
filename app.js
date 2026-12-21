import { fetchIncidents, ack } from './api.js';

const REFRESH_MS = 2000; // R4
const board = document.querySelector('[data-testid="board"]');
const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');

const rows = new Map(); // incident id -> <li>, so a refresh never rebuilds a row
const acked = new Set();

// R5: the viewer's own zone and order (en-GB, de-DE … give dd/mm; en-US gives mm/dd).
const timeFormat = new Intl.DateTimeFormat(navigator.languages?.[0] || navigator.language, {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZoneName: 'short',
});
const localTime = (iso) => timeFormat.format(new Date(iso));

function el(tag, attrs = {}, text) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

function markAcked(li) {
  li.classList.add('is-acked');
  li.querySelector('[data-testid="ack"]')?.remove();
  if (!li.querySelector('[data-testid="acked"]')) {
    li.querySelector('.action').append(el('span', { 'data-testid': 'acked', class: 'acked' }, 'acked'));
  }
}

function buildRow(i) {
  const li = el('li', { 'data-testid': 'incident-row', 'data-id': i.id, class: `row ${i.severity}` });
  li.append(
    el('span', { class: 'id' }, i.id),
    el('span', { class: 'sev' }, i.severity),
    el('span', { class: 'what' }, `${i.service} · ${i.region} · ${i.summary}`),
    el('time', { datetime: i.openedAt, title: i.openedAt }, localTime(i.openedAt)),
  );
  const action = el('span', { class: 'action' });
  const button = el('button', { type: 'button', 'data-testid': 'ack' }, 'Ack');
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      await ack(i.id); // R2
      acked.add(i.id);
      markAcked(li);
    } catch (err) {
      console.error(err);
      button.disabled = false;
    }
  });
  action.append(button);
  li.append(action);
  if (acked.has(i.id)) markAcked(li);
  return li;
}

// R1 (product's decision, 2026-12-21): the list holds still while it is on screen. New incidents wait
// behind the "N new" bar and come in at the top, newest first, when on-call clicks it. Rows on screen are
// never moved or removed by a refresh.
const pending = new Map(); // incident id -> incident, held until on-call takes them in
const newBar = document.querySelector('[data-testid="new-bar"]');

function updateTime(li, i) {
  const t = li.querySelector('time');
  if (t.getAttribute('datetime') !== i.openedAt) {
    t.setAttribute('datetime', i.openedAt);
    t.title = i.openedAt;
    t.textContent = localTime(i.openedAt);
  }
}

function insertAtTop(incidents) {
  const sorted = [...incidents].sort((a, b) => a.openedAt.localeCompare(b.openedAt)); // oldest first …
  for (const i of sorted) {
    const li = buildRow(i);
    rows.set(i.id, li);
    list.insertBefore(li, list.firstChild); // … so the newest ends on top
  }
}

function showBar() {
  newBar.hidden = pending.size === 0;
  newBar.textContent = `${pending.size} new incident${pending.size === 1 ? '' : 's'} · show`;
}

newBar.addEventListener('click', () => {
  insertAtTop([...pending.values()]);
  pending.clear();
  showBar();
  empty.hidden = rows.size > 0;
});

function render(incidents) {
  for (const i of incidents) {
    const li = rows.get(i.id);
    if (li) updateTime(li, i);
    else pending.set(i.id, i);
  }
  if (rows.size === 0 && pending.size > 0) {
    // Nothing on screen yet (first load): nothing can move under the pointer.
    insertAtTop([...pending.values()]);
    pending.clear();
  }
  showBar();
  empty.hidden = rows.size > 0 || pending.size > 0;
}

async function refresh() {
  try {
    const page = await fetchIncidents();
    render(page.incidents);
    loader.hidden = true; // R3: gone once incidents load
    loader.remove();
    board.setAttribute('aria-busy', 'false');
  } catch (err) {
    console.error(err);
  } finally {
    setTimeout(refresh, REFRESH_MS); // R4
  }
}

refresh();
