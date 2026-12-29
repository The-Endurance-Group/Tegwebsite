// POST /api/book-call: the 998 sales page calendar. Checks the chosen slot, then hands it to
// the n8n booking flow, which creates the calendar event for whoever is free.

const WEBHOOK_URL = process.env.BOOKING_WEBHOOK_URL || 'https://n8n.theendurancegroup.com/webhook/teg-booking';
const SLOT_MINUTES = 30;
const hits = new Map();

const eastern = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
});

// Weekdays, 9:00am to 5:00pm Eastern, starting on the half hour, up to 60 days out.
function validSlot(start, now, length) {
  if (isNaN(start) || start.getTime() <= now || start.getTime() > now + 60 * 86400000) return false;
  if (start.getUTCSeconds() || start.getUTCMilliseconds()) return false;
  const p = {};
  eastern.formatToParts(start).forEach(function (x) { p[x.type] = x.value; });
  const hour = Number(p.hour), minute = Number(p.minute);
  return p.weekday !== 'Sat' && p.weekday !== 'Sun' && hour >= 9 && hour * 60 + minute + length <= 17 * 60 && minute % SLOT_MINUTES === 0;
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function handleBookCall(req, res, { readBody, clientIp, isRateLimited }) {
  if (isRateLimited(hits, clientIp(req), 3600000, 8)) return send(res, 429, { ok: false, error: 'Too many requests' });
  const secret = process.env.N8N_BUILDS_SECRET;
  if (!secret) {
    console.error('[BOOKING] N8N_BUILDS_SECRET is not set');
    return send(res, 503, { ok: false, error: 'Booking is unavailable' });
  }
  let params;
  try { params = new URLSearchParams(await readBody(req)); } catch (e) { return send(res, 400, { ok: false, error: 'Bad request' }); }
  const get = function (k, n) { return (params.get(k) || '').trim().slice(0, n); };
  const email = get('email', 200).toLowerCase();
  const start = new Date(get('start', 40));
  const length = params.get('duration') === '60' ? 60 : SLOT_MINUTES;
  if (!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email) || !validSlot(start, Date.now(), length)) {
    return send(res, 400, { ok: false, error: 'Please pick another time' });
  }
  const booking = {
    name: get('name', 100), email: email, phone: get('phone', 40), reason: get('reason', 100),
    notes: get('notes', 300), source: get('source', 40),
    start: start.toISOString(), end: new Date(start.getTime() + length * 60000).toISOString()
  };
  try {
    const r = await fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + secret },
      body: JSON.stringify(booking),
      signal: AbortSignal.timeout(10000)
    });
    if (!r.ok) throw new Error('status ' + r.status);
  } catch (err) {
    console.error('[BOOKING] webhook error:', err.message);
    return send(res, 502, { ok: false, error: 'Could not book that time' });
  }
  send(res, 200, { ok: true });
}

module.exports = { handleBookCall, validSlot };
