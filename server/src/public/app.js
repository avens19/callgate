const statusBanner = document.getElementById('status-banner');
const ipBanner = document.getElementById('ip-banner');
const deviceBanner = document.getElementById('device-banner');
const numbersBody = document.querySelector('#numbers-table tbody');
const callLogBody = document.querySelector('#call-log-table tbody');
const addForm = document.getElementById('add-form');
const addLabel = document.getElementById('add-label');
const addNumber = document.getElementById('add-number');
const addAlwaysAllowed = document.getElementById('add-always-allowed');
const syncNowBtn = document.getElementById('sync-now-btn');
const printContactsBtn = document.getElementById('print-contacts-btn');
const printContactsBody = document.querySelector('#print-contacts tbody');
const scheduleForm = document.getElementById('schedule-form');
const incomingEnabled = document.getElementById('incoming-enabled');
const incomingStart = document.getElementById('incoming-start');
const incomingEnd = document.getElementById('incoming-end');
const outgoingEnabled = document.getElementById('outgoing-enabled');
const outgoingStart = document.getElementById('outgoing-start');
const outgoingEnd = document.getElementById('outgoing-end');

const STATUS_TEXT = {
  idle: 'Up to date',
  pending: 'Saved. Sending to voip.ms and the phone shortly…',
  applying: 'Syncing…',
  waiting_for_device: 'Saved. Outgoing changes will reach the phone when the HT801 is back online',
  error: 'Saved here, but not everywhere yet',
};

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

async function api(path, options) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function formatNumber(n) {
  const digits = n.replace(/[^0-9]/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return `+1 (${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return n;
}

// Label lookup for the call log, keyed by matchKey(number). Rebuilt on every
// refreshNumbers() so renames and removals show up on the next poll.
let contactsByKey = new Map();

// Reduce a number to a comparable key: CDR caller IDs can arrive as
// `"Name" <5145551234>` or with a leading 1, while saved numbers are bare
// digits, so compare on the digits alone and drop the NANP country code.
function matchKey(n) {
  const bracketed = /<([^>]*)>/.exec(n);
  const digits = (bracketed ? bracketed[1] : n).replace(/[^0-9]/g, '');
  return digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
}

async function refreshStatus() {
  const status = await api('/api/status');
  statusBanner.className = `status status-${status.last_sync_status}`;
  let text = STATUS_TEXT[status.last_sync_status] || status.last_sync_status;
  if (status.last_sync_status === 'error') {
    const retry = status.voipms_sync && status.voipms_sync.nextRetryAt;
    if (retry) text += `. Retrying automatically at ${formatTime(retry)}`;
    if (status.last_sync_error) text += ` (${status.last_sync_error})`;
  }
  statusBanner.textContent = text;
  renderIpBanner(status.voipms_api_access);
  renderDeviceBanner(status.device);
}

function renderDeviceBanner(device) {
  if (!device || device.status !== 'offline') {
    deviceBanner.hidden = true;
    return;
  }
  const since = device.since ? ` since ${escapeHtml(new Date(device.since).toLocaleString())}` : '';
  deviceBanner.innerHTML =
    `<strong>The phone adapter (HT801) is offline${since}.</strong> ` +
    `It isn't answering on the home network, so the phone can't make or receive calls. ` +
    `Check that it's plugged in to power and the network. ` +
    `Whitelist changes are saved and it picks them up automatically when it starts back up.`;
  deviceBanner.hidden = false;
}

function renderIpBanner(access) {
  if (!access || access.status !== 'ip_not_enabled') {
    ipBanner.hidden = true;
    return;
  }
  const ip = access.publicIp
    ? `<strong>${escapeHtml(access.publicIp)}</strong>`
    : "this server's public IP (still looking it up)";
  const changed = access.lastOkIp && access.publicIp && access.lastOkIp !== access.publicIp
    ? ` It changed from ${escapeHtml(access.lastOkIp)}.`
    : '';
  const since = access.since ? ` Since ${escapeHtml(new Date(access.since).toLocaleString())}.` : '';
  ipBanner.innerHTML =
    `<strong>voip.ms is rejecting this server's API calls.</strong> ` +
    `It's calling from ${ip}, which isn't on the voip.ms API whitelist.${changed}${since} ` +
    `Add it in the voip.ms portal under Main Menu → SOAP &amp; REST/JSON API. ` +
    `Until then, whitelist edits won't reach voip.ms and the call log won't update. ` +
    `Rules already applied keep working.`;
  ipBanner.hidden = false;
}

async function refreshNumbers() {
  const numbers = await api('/api/numbers');
  contactsByKey = new Map(
    numbers.filter((n) => n.label).map((n) => [matchKey(n.number), n.label])
  );
  numbersBody.innerHTML = '';
  for (const n of numbers) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${n.label ? escapeHtml(n.label) : ''}</td>
      <td>${formatNumber(n.number)}</td>
      <td><input type="checkbox" class="always-allowed-toggle" ${n.always_allowed ? 'checked' : ''} /></td>
      <td><button class="delete-btn">Remove</button></td>
    `;
    const toggle = tr.querySelector('.always-allowed-toggle');
    toggle.dataset.id = n.id;
    toggle.dataset.number = n.number;
    toggle.dataset.label = n.label || '';
    tr.querySelector('.delete-btn').dataset.id = n.id;
    numbersBody.appendChild(tr);
  }
}

async function refreshSchedule() {
  const s = await api('/api/schedule');
  incomingEnabled.checked = Boolean(s.incoming_enabled);
  incomingStart.value = s.incoming_start;
  incomingEnd.value = s.incoming_end;
  outgoingEnabled.checked = Boolean(s.outgoing_enabled);
  outgoingStart.value = s.outgoing_start;
  outgoingEnd.value = s.outgoing_end;
}

async function refreshCallLog() {
  const rows = await api('/api/call-log?limit=50');
  callLogBody.innerHTML = '';
  for (const row of rows) {
    const tr = document.createElement('tr');
    const when = new Date(row.started_at).toLocaleString();
    const duration = row.duration_seconds != null ? `${row.duration_seconds}s` : '—';
    const allowedCell = row.was_allowed ? 'Yes' : '<span class="not-allowed">No</span>';
    const formatted = escapeHtml(formatNumber(row.other_number));
    const contact = contactsByKey.get(matchKey(row.other_number));
    const numberCell = contact
      ? `${escapeHtml(contact)} <span class="hint">${formatted}</span>`
      : formatted;
    tr.innerHTML = `
      <td>${when}</td>
      <td>${row.direction}</td>
      <td>${numberCell}</td>
      <td>${duration}</td>
      <td>${allowedCell}</td>
    `;
    callLogBody.appendChild(tr);
  }
}

function escapeHtml(s) {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}

addForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/numbers', {
      method: 'POST',
      body: JSON.stringify({
        number: addNumber.value,
        label: addLabel.value,
        alwaysAllowed: addAlwaysAllowed.checked,
      }),
    });
    addLabel.value = '';
    addNumber.value = '';
    addAlwaysAllowed.checked = false;
    await refreshNumbers();
    await refreshStatus();
  } catch (err) {
    alert(err.message);
  }
});

numbersBody.addEventListener('click', async (e) => {
  const btn = e.target.closest('.delete-btn');
  if (!btn) return;
  if (!confirm('Remove this number?')) return;
  await api(`/api/numbers/${btn.dataset.id}`, { method: 'DELETE' });
  await refreshNumbers();
  await refreshStatus();
});

numbersBody.addEventListener('change', async (e) => {
  const toggle = e.target.closest('.always-allowed-toggle');
  if (!toggle) return;
  try {
    await api(`/api/numbers/${toggle.dataset.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        number: toggle.dataset.number,
        label: toggle.dataset.label,
        alwaysAllowed: toggle.checked,
      }),
    });
    await refreshStatus();
  } catch (err) {
    alert(err.message);
    toggle.checked = !toggle.checked;
  }
});

scheduleForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/schedule', {
      method: 'PUT',
      body: JSON.stringify({
        incomingEnabled: incomingEnabled.checked,
        incomingStart: incomingStart.value,
        incomingEnd: incomingEnd.value,
        outgoingEnabled: outgoingEnabled.checked,
        outgoingStart: outgoingStart.value,
        outgoingEnd: outgoingEnd.value,
      }),
    });
    await refreshStatus();
  } catch (err) {
    alert(err.message);
  }
});

syncNowBtn.addEventListener('click', async () => {
  syncNowBtn.disabled = true;
  try {
    await api('/api/numbers/sync-now', { method: 'POST' });
  } catch (err) {
    alert(err.message);
  } finally {
    syncNowBtn.disabled = false;
    await refreshStatus();
  }
});

printContactsBtn.addEventListener('click', async () => {
  try {
    const numbers = await api('/api/numbers');
    // "Always allowed" numbers first, in bold; the API's name order is kept
    // within each group (Array.prototype.sort is stable).
    numbers.sort((a, b) => b.always_allowed - a.always_allowed);
    printContactsBody.innerHTML = '';
    for (const n of numbers) {
      const tr = document.createElement('tr');
      if (n.always_allowed) tr.className = 'always-allowed';
      tr.innerHTML = `
        <td>${n.label ? escapeHtml(n.label) : ''}</td>
        <td>${escapeHtml(formatNumber(n.number))}</td>
      `;
      printContactsBody.appendChild(tr);
    }
    document.body.classList.add('printing-contacts');
    window.print();
  } catch (err) {
    alert(err.message);
  }
});

window.addEventListener('afterprint', () => {
  document.body.classList.remove('printing-contacts');
});

let scheduleLoaded = false;

async function refreshAll() {
  // The call log resolves contact names from the numbers list, so load it first.
  const tasks = [refreshStatus(), refreshNumbers().then(refreshCallLog)];
  // Only load schedule once: re-overwriting the form on every poll would
  // clobber in-progress edits before the user hits Save.
  if (!scheduleLoaded) {
    tasks.push(refreshSchedule().then(() => { scheduleLoaded = true; }));
  }
  await Promise.all(tasks);
}

refreshAll();
setInterval(refreshAll, 10000);
