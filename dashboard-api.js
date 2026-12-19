// Client dashboard (/client-dashboard): referrals, installed skills and commissions.
//
// POST /api/dashboard/login    { email } -> emails a one-time sign-in link if we know the address
// POST /api/dashboard/session  { token } -> swaps the link token for a session cookie
// GET  /api/dashboard/data               -> the signed-in person's own view, nothing else
// POST /api/dashboard/logout
//
// Data comes from the TEG Client Follow-Up Tracker through
// integrations/client-dashboard-apps-script.gs. Environment variables:
//   DASHBOARD_SECRET               long random string that signs links and sessions
//   DASHBOARD_SHEET_WEBHOOK_URL    Apps Script web app URL
//   DASHBOARD_SHEET_WEBHOOK_SECRET same value as SECRET in the script properties
//   RESEND_API_KEY                 already used by the rest of the site
//   SITE_URL                       optional, defaults to the live site
//   DASHBOARD_DEMO=1               local preview: made-up data, links print to the console

const crypto = require('crypto');

const DEMO = process.env.DASHBOARD_DEMO === '1';
const SITE_URL = (process.env.SITE_URL || 'https://www.theendurancegroup.com').replace(/\/+$/, '');
const SECRET = process.env.DASHBOARD_SECRET || (DEMO ? crypto.randomBytes(32).toString('hex') : '');
const LINK_TTL_MS = 20 * 60 * 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_MS = 60 * 1000;
const COOKIE = 'teg_dash';
const DEFAULT_REWARD = 200;
const FREE_BUILD_VALUE = 799;
const EMAIL_RE = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/;

const loginIpHits = new Map();
const loginEmailHits = new Map();
const usedLinks = new Map();

/* ---------- small helpers ---------- */

function sendJson(res, status, body, headers) {
  res.writeHead(status, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers));
  res.end(JSON.stringify(body));
}

function text(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); }
function norm(v) { return text(v).toLowerCase(); }
function isYes(v) { return /^(yes|y|true|paid)$/i.test(text(v)); }

// Dollar amounts: "$1,250.50", "998" and "USD 998" work. Anything unclear ("998,50", "20%") is null,
// which shows as "To be confirmed" instead of a wrong amount.
function money(v) {
  var s = text(v).replace(/usd/i, '').replace(/[$\s]/g, '');
  return /^-?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(s) ? parseFloat(s.replace(/,/g, '')) : null;
}

// Percentages: "20%", "20" and "0.2" all mean 20. Commas, zero and anything over 100 are null.
function percentage(v) {
  var m = /^(\d+(?:\.\d+)?)\s*(%?)$/.exec(text(v));
  if (!m) return null;
  var n = parseFloat(m[1]);
  if (!m[2] && n < 1) n = cents(n * 100);
  return n > 0 && n <= 100 ? n : null;
}
function cents(n) { return Math.round(n * 100) / 100; }

/* ---------- signed tokens ---------- */

function sign(purpose, data) {
  var payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(purpose + ':' + payload).digest('base64url');
}

function verify(purpose, token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  var want = crypto.createHmac('sha256', SECRET).update(purpose + ':' + parts[0]).digest();
  var got = Buffer.from(parts[1], 'base64url');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    var data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return data.exp > Date.now() ? data : null;
  } catch (e) {
    return null;
  }
}

function sessionCookie(value, maxAgeSeconds) {
  return COOKIE + '=' + value + '; Path=/api/dashboard; Max-Age=' + maxAgeSeconds + '; HttpOnly; SameSite=Lax' + (DEMO ? '' : '; Secure');
}

function readSession(req) {
  var m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([^;]+)').exec(req.headers.cookie || '');
  return m ? verify('session', m[1]) : null;
}

/* ---------- sheet data ---------- */

var cache = null;
var loading = null;

async function fetchSheet() {
  if (DEMO) return require('./dashboard-demo-data');
  var r = await fetch(process.env.DASHBOARD_SHEET_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ secret: process.env.DASHBOARD_SHEET_WEBHOOK_SECRET || '' }),
  });
  var body = await r.text();
  var data;
  try { data = JSON.parse(body); } catch (e) { throw new Error('Sheet returned ' + r.status + ', not JSON'); }
  if (!data.ok) throw new Error('Sheet error: ' + text(data.error));
  return data;
}

function loadSheet() {
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.data);
  if (!loading) {
    loading = fetchSheet()
      .then(function (data) { cache = { at: Date.now(), data: data }; return data; })
      .finally(function () { loading = null; });
  }
  return loading;
}

/* ---------- turning rows into one person's view ---------- */

// The tracker's internal statuses never reach a client. They only see these three stages.
const DONE = ['ready for outreach', 'draft to approve', 'outreach sent', 'replied', 'meeting booked',
  'payment link sent', 'converted: new build', 'converted: plan', 'not now', 'do not contact'];
const STAGES = ['Introduced', 'In progress', 'Completed'];

function stageFor(override, client) {
  var wanted = STAGES.find(function (s) { return norm(s) === norm(override); });
  if (wanted) return wanted;
  if (!client) return 'Introduced';
  return DONE.indexOf(norm(client.status)) >= 0 ? 'Completed' : 'In progress';
}

// Splits on commas that are not inside brackets.
function splitList(s) {
  return s.split(/,(?![^(]*\))/).map(function (x) {
    x = text(x).replace(/^(and|with skills for)\s+/i, '').replace(/\.$/, '');
    return x.charAt(0).toUpperCase() + x.slice(1);
  }).filter(Boolean);
}

// "Marketing plugin: a, b, c" -> { title, items }. "In build:" and "None yet. Agreed:" mean it is
// not installed yet, so those are marked as being built. One cell can hold both kinds.
function parseSkills(raw) {
  var s = text(raw);
  var cut = s.search(/\bin build\s*:/i);
  return (cut > 0 ? [s.slice(0, cut).replace(/[\s.,;]+$/, ''), s.slice(cut)] : [s]).map(parseSkillGroup).filter(Boolean);
}

// Names only, for a referrer: the plugin's name when it has one, otherwise each item. Details in
// brackets or after "with", and anything still being built, are left out.
function installedNames(raw) {
  return parseSkills(raw).filter(function (g) { return !g.building; }).reduce(function (all, g) {
    return all.concat(g.title ? [g.title] : g.items);
  }, []).map(function (n) { return text(n.replace(/\([^)]*\)?/g, '')); }).filter(Boolean);
}

function parseSkillGroup(s) {
  if (!s) return null;
  var building = false;
  var m = /^(in build|none yet\.?\s*agreed|none yet)\s*[:.]?\s*/i.exec(s);
  if (m) { building = true; s = s.slice(m[0].length); }
  var title = '';
  var colon = /^([^:,]{3,80}):\s+/.exec(s);
  if (colon) { title = colon[1]; s = s.slice(colon[0].length); }
  var items = splitList(s);
  return items.length || title ? { title: title, building: building, items: items } : null;
}

// Everyone who can refer or be referred, keyed by email.
function buildPeople(data) {
  var people = new Map();
  function person(email, name) {
    var key = norm(email);
    if (!EMAIL_RE.test(key)) return null;
    if (!people.has(key)) people.set(key, { email: key, name: text(name), names: new Set(), clients: [], rate: null, showInstalls: false });
    var p = people.get(key);
    if (!p.name) p.name = text(name);
    p.names.add(key);
    return p;
  }
  data.clients.forEach(function (c) {
    var p = person(c.email, c.contact || c.client);
    if (!p) return;
    p.clients.push(c);
    [c.client, c.contact].forEach(function (n) { if (norm(n)) p.names.add(norm(n)); });
  });
  data.referrers.forEach(function (r) {
    var p = person(r.email, r.name);
    if (!p) return;
    [r.name, r.sourceName].forEach(function (n) { if (norm(n)) p.names.add(norm(n)); });
    // Blank means yes. If the column is not being sent at all, stay on the private side.
    p.showInstalls = r.showInstalls !== undefined && !/^(no|n|false)$/i.test(text(r.showInstalls));
    if (!norm(r.type) && !text(r.rate)) return; // no special rate: the standard reward applies
    var type = norm(r.type) || (/%/.test(r.rate) ? 'percent' : 'flat');
    p.rate = { type: type, value: type === 'percent' ? percentage(r.rate) : money(r.rate) };
  });
  // A name shared by two people matches neither: a wrong guess would show one client another's money.
  var byName = new Map();
  people.forEach(function (p) {
    p.names.forEach(function (n) { byName.set(n, byName.has(n) && byName.get(n) !== p ? null : p); });
  });
  return { all: people, find: function (name) { return byName.get(norm(name)) || null; } };
}

// Referrals come from the tracker's Source column plus the Referrals tab, matched by client name or email.
function buildReferrals(data, people) {
  var list = [];
  data.clients.forEach(function (c) {
    list.push({ client: c, by: people.find(c.source), row: null });
  });
  data.referrals.forEach(function (row) {
    if (!text(row.person) && !text(row.business)) return;
    var match = list.find(function (r) {
      if (!r.client || r.row) return false;
      return (norm(row.email) && norm(row.email) === norm(r.client.email)) ||
        (norm(row.business) && norm(row.business) === norm(r.client.client));
    });
    if (!match) { match = { client: null, by: null, row: null }; list.push(match); }
    match.row = row;
    if (text(row.referredBy)) match.by = people.find(row.referredBy);
  });
  return list.filter(function (r) {
    if (!r.by) return false;
    return norm(r.client ? r.client.email : r.row.email) !== r.by.email;
  });
}

function referralName(r) {
  return {
    person: text(r.client && r.client.contact) || text(r.row && r.row.person),
    business: text(r.client && r.client.client) || text(r.row && r.row.business),
  };
}

function commissionFor(r, rate) {
  var row = r.row || {};
  var due = r.stage === 'Completed' && isYes(row.paidInFull);
  if (text(row.commission)) return { kind: 'cash', due: due, amount: money(row.commission), rule: 'Agreed amount' };
  if (/free build/i.test(text(row.reward))) {
    return { kind: 'build', due: due, amount: 0, rule: 'Free build ($' + FREE_BUILD_VALUE + ' value)' };
  }
  if (rate && rate.value == null) return { kind: 'cash', due: due, amount: null, rule: 'Rate to be confirmed' };
  if (rate && rate.type === 'percent') {
    var value = money(row.projectValue);
    return { kind: 'cash', due: due, amount: value == null ? null : cents(value * rate.value / 100), rule: rate.value + '% of the project' };
  }
  var flat = rate ? rate.value : DEFAULT_REWARD;
  return { kind: 'cash', due: due, amount: flat, rule: '$' + flat + ' per referral' };
}

function sameClient(payment, name) {
  var f = norm(payment.referral);
  return !!f && (f === norm(name.business) || f === norm(name.person));
}

function buildView(data, email) {
  var people = buildPeople(data);
  var me = people.all.get(norm(email));
  if (!me) return null;
  var referrals = buildReferrals(data, people);
  var mine = referrals.filter(function (r) { return r.by === me; });
  var payments = data.commissions.filter(function (p) { return people.find(p.paidTo) === me && money(p.amount) != null; });

  var totals = { referred: mine.length, completed: 0, paid: 0, owed: 0, pending: 0, freeBuilds: 0 };
  payments.forEach(function (p) { totals.paid += money(p.amount); });

  var rows = mine.map(function (r) {
    var name = referralName(r);
    r.stage = stageFor(r.row && r.row.stage, r.client);
    if (r.stage === 'Completed') totals.completed++;
    var c = commissionFor(r, me.rate);
    var paid = cents(payments.filter(function (p) { return sameClient(p, name); })
      .reduce(function (sum, p) { return sum + money(p.amount); }, 0));
    var left = c.amount == null ? null : Math.max(0, cents(c.amount - paid));
    var status;
    if (c.kind === 'build') {
      status = c.due ? 'Earned' : 'Pending';
      if (c.due) totals.freeBuilds++;
    } else if (c.due && left != null) {
      status = left === 0 ? 'Paid' : 'Owed';
      totals.owed += left;
    } else {
      status = paid > 0 && left === 0 ? 'Paid' : 'Pending';
      if (left) totals.pending += left;
    }
    var them = people.find(r.client ? r.client.email : r.row.email);
    return {
      person: name.person, business: name.business,
      date: text(r.row && r.row.date),
      stage: r.stage,
      commission: { kind: c.kind, rule: c.rule, amount: c.amount, paid: paid, status: status },
      // Only if their row in Referrers allows it.
      installed: me.showInstalls && r.client ? installedNames(r.client.skills) : [],
      // Second level: names only.
      referred: them && them !== me ? referrals.filter(function (x) { return x.by === them; }).map(function (x) {
        var n = referralName(x);
        return n.person || n.business;
      }) : [],
    };
  });
  ['paid', 'owed', 'pending'].forEach(function (k) { totals[k] = cents(totals[k]); });

  var introduced = referrals.find(function (r) { return r.client && me.clients.indexOf(r.client) >= 0; });
  return {
    name: me.name,
    email: me.email,
    ownRate: !!me.rate && !(me.rate.type === 'flat' && me.rate.value === DEFAULT_REWARD),
    businesses: me.clients.map(function (c) { return text(c.client); }).filter(function (n) { return n && n !== me.name; }),
    introducedBy: introduced ? introduced.by.name : '',
    isClient: me.clients.length > 0,
    totals: totals,
    referrals: rows,
    skills: me.clients.reduce(function (all, c) { return all.concat(parseSkills(c.skills)); }, []),
    payments: payments.map(function (p) {
      return { date: text(p.date), referral: text(p.referral), method: text(p.method), amount: money(p.amount) };
    }).reverse(),
  };
}

/* ---------- handlers ---------- */

async function sendLink(email) {
  var data = await loadSheet();
  var person = buildPeople(data).all.get(email);
  if (!person) { console.log('[DASHBOARD] sign-in asked for an address that is not in the sheet'); return; }
  var token = sign('link', { email: email, exp: Date.now() + LINK_TTL_MS, id: crypto.randomUUID() });
  // After the # so it never reaches server logs or analytics.
  var link = (DEMO ? 'http://localhost:' + (process.env.PORT || 8080) : SITE_URL) + '/client-dashboard#key=' + token;
  if (DEMO) { console.log('[DASHBOARD] demo sign-in link: ' + link); return; }
  var first = person.name.split(' ')[0].replace(/[<>&"]/g, '');
  var r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'The Endurance Group <noreply@theendurancegroup.com>',
      to: [email],
      subject: 'Your dashboard sign-in link',
      text: 'Hi ' + first + ',\n\nOpen your dashboard here:\n' + link +
        '\n\nThe link works once and expires in 20 minutes. If you did not ask for it, you can ignore this email.\n\nThe Endurance Group',
      html: '<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#1A1A1A;max-width:480px">' +
        '<p>Hi ' + first + ',</p><p>Your dashboard is ready.</p>' +
        '<p><a href="' + link + '" style="display:inline-block;background:#A8466D;color:#fff;text-decoration:none;font-weight:bold;padding:13px 24px;border-radius:6px">Open my dashboard</a></p>' +
        '<p style="color:#645D69;font-size:14px">This link works once and expires in 20 minutes. If you did not ask for it, you can ignore this email.</p>' +
        '<p>The Endurance Group</p></div>',
    }),
  });
  if (!r.ok) throw new Error('Resend returned ' + r.status);
}

async function readJson(req, readBody) {
  try { return JSON.parse(await readBody(req)) || {}; } catch (e) { return {}; }
}

async function handleDashboard(req, res, urlPath, deps) {
  var route = req.method + ' ' + urlPath.replace('/api/dashboard/', '');
  var configured = DEMO || (SECRET && process.env.DASHBOARD_SHEET_WEBHOOK_URL && process.env.RESEND_API_KEY);
  if (!configured) return sendJson(res, 503, { ok: false, error: 'The dashboard is not switched on yet.' });

  try {
    if (route === 'POST login') {
      var email = norm((await readJson(req, deps.readBody)).email).slice(0, 200);
      if (!EMAIL_RE.test(email)) return sendJson(res, 400, { ok: false, error: 'Please enter a valid email.' });
      if (deps.isRateLimited(loginIpHits, deps.clientIp(req), 15 * 60 * 1000, 10)) {
        return sendJson(res, 429, { ok: false, error: 'Too many tries. Please wait 15 minutes.' });
      }
      // Same answer whether or not we know the address, and sent before looking it up.
      sendJson(res, 200, { ok: true });
      if (!deps.isRateLimited(loginEmailHits, email, 15 * 60 * 1000, 4)) {
        sendLink(email).catch(function (err) { console.error('[DASHBOARD] sign-in email failed:', err.message); });
      }
      return;
    }

    if (route === 'POST session') {
      var link = verify('link', (await readJson(req, deps.readBody)).token);
      usedLinks.forEach(function (exp, id) { if (exp < Date.now()) usedLinks.delete(id); });
      if (!link || usedLinks.has(link.id)) {
        return sendJson(res, 401, { ok: false, error: 'That link has expired or was already used. Enter your email for a new one.' });
      }
      usedLinks.set(link.id, link.exp);
      var session = sign('session', { email: link.email, exp: Date.now() + SESSION_TTL_MS });
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(session, SESSION_TTL_MS / 1000) });
    }

    if (route === 'GET data') {
      var who = readSession(req);
      if (!who) return sendJson(res, 401, { ok: false, error: 'Please sign in.' });
      var view = buildView(await loadSheet(), who.email);
      if (!view) return sendJson(res, 401, { ok: false, error: 'Please sign in.' }, { 'Set-Cookie': sessionCookie('', 0) });
      return sendJson(res, 200, { ok: true, view: view });
    }

    if (route === 'POST logout') return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });

    sendJson(res, 404, { ok: false, error: 'Not found' });
  } catch (err) {
    console.error('[DASHBOARD]', err.message);
    if (!res.headersSent) sendJson(res, 502, { ok: false, error: 'We could not load your dashboard. Please try again in a minute.' });
  }
}

module.exports = { handleDashboard, buildView, parseSkills };
