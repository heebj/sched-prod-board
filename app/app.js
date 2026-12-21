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

// R1: newest first; new incidents go in at the top. Rows that already exist are kept as they are.
function render(incidents) {
  const sorted = [...incidents].sort((a, b) => b.openedAt.localeCompare(a.openedAt));
  const seen = new Set();
  let before = list.firstChild;
  for (const i of sorted) {
    seen.add(i.id);
    let li = rows.get(i.id);
    if (!li) {
      li = buildRow(i);
      rows.set(i.id, li);
    } else {
      const t = li.querySelector('time');
      if (t.getAttribute('datetime') !== i.openedAt) {
        t.setAttribute('datetime', i.openedAt);
        t.title = i.openedAt;
        t.textContent = localTime(i.openedAt);
      }
    }
    if (li !== before) list.insertBefore(li, before);
    before = li.nextSibling;
  }
  for (const [id, li] of rows) {
    if (!seen.has(id)) {
      li.remove();
      rows.delete(id);
    }
  }
  empty.hidden = sorted.length > 0;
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
