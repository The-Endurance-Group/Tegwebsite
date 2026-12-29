// Finds a lead's LinkedIn profile from their email, for Conor's $998 lead emails.
// Tries MoltSets first (MOLTSETS_API_KEY). If that finds nothing, finds someone with a
// different last name, or fails, tries Apollo (APOLLO_API_KEY). Either key works alone.
//
// lookupLinkedIn(email, name) never throws and always settles within TIMEOUT_MS per
// provider, so the lead email is always sent. It resolves to one of:
//   { status: 'found', url, checked, name, title, company }  checked = last name matches the lead
//   { status: 'mismatch', name }   a profile came back, but for someone else: not linked
//   { status: 'none' }             no profile for this email
//   { status: 'error' }            lookup failed or timed out
//   { status: 'off' }              neither key is set

const TIMEOUT_MS = 5000;

function cleanLinkedInUrl(raw) {
  var m = String(raw || '').trim().match(/^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^\/?#\s"'<>]+)/i);
  return m ? 'https://www.linkedin.com/in/' + m[1] : '';
}

function nameWords(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’.]/g, '').split(/[^\p{L}\p{N}]+/u).filter(function(w) {
      return w && !/^(jr|sr|ii|iii|iv|mr|mrs|ms|dr|phd|mba|cpa)$/.test(w);
    });
}

// Compares last names (first names vary: Mike / Michael). If the lead only gave one
// name, that one has to appear. Returns null when there is nothing to compare.
function sameName(leadName, profileName) {
  var a = nameWords(leadName), b = nameWords(profileName);
  if (!a.length || !b.length) return null;
  return b.indexOf(a[a.length - 1]) !== -1;
}

async function callMoltSets(tool, email, signal) {
  var r = await fetch(process.env.MOLTSETS_API_URL || 'https://app.moltsets.com/mcp/', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + process.env.MOLTSETS_API_KEY,
      'Content-Type': 'application/json',
      'Accept': 'application/json, text/event-stream'
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: { email: email } } }),
    signal: signal
  });
  var raw = await r.text();
  if (!r.ok) throw new Error(tool + ' returned HTTP ' + r.status);
  // MCP servers may answer as an event stream ("data: {...}") instead of plain JSON.
  var line = raw.split(/\r?\n/).filter(function(l) { return l.indexOf('data:') === 0; }).pop();
  var msg = JSON.parse(line ? line.slice(5) : raw);
  if (msg.error) throw new Error(tool + ': ' + (msg.error.message || 'error'));
  var text = ((((msg.result || {}).content || [])[0]) || {}).text || '';
  if (msg.result && msg.result.isError) {
    if (/not[ _]found|no (match|result|record|profile)/i.test(text)) return null;
    throw new Error(tool + ': ' + text.slice(0, 200));
  }
  try { return JSON.parse(text); } catch (e) { return text; }
}

// The result may be a bare URL or an object, possibly nested. Skips "company", which
// has its own LinkedIn URL.
function findProfile(v) {
  if (typeof v === 'string') { var u = cleanLinkedInUrl(v); return u ? { url: u } : null; }
  if (!v || typeof v !== 'object') return null;
  if (!Array.isArray(v)) {
    var own = cleanLinkedInUrl(v.linkedin_url || v.linkedin || v.url);
    if (own) {
      var co = v.company;
      return {
        url: own,
        name: v.full_name || [v.first_name, v.last_name].filter(Boolean).join(' '),
        title: v.title || '',
        company: (co && typeof co === 'object' ? co.name : co) || ''
      };
    }
  }
  var keys = Object.keys(v);
  for (var i = 0; i < keys.length; i++) {
    if (keys[i] === 'company') continue;
    var hit = findProfile(v[keys[i]]);
    if (hit) return hit;
  }
  return null;
}

async function askMoltSets(email) {
  var signal = AbortSignal.timeout(TIMEOUT_MS);
  // The profile lookup includes a name to check. The plain one is the backup.
  var firstError = null, p = null;
  try { p = findProfile(await callMoltSets('hem_to_business_profile', email, signal)); }
  catch (err) { firstError = err; }
  if (!p) p = findProfile(await callMoltSets('hem_to_best_linkedin', email, signal));
  if (!p && firstError) throw firstError;
  return p;
}

// Sends only the email, not the lead's name: the name that comes back is what we check
// the match against, so it must not be an echo of what we sent.
async function askApollo(email) {
  var base = process.env.APOLLO_API_URL || 'https://api.apollo.io/api/v1/people/match';
  var r = await fetch(base + '?' + new URLSearchParams({ email: email, reveal_personal_emails: 'false', reveal_phone_number: 'false' }), {
    method: 'POST',
    headers: { 'x-api-key': process.env.APOLLO_API_KEY, 'Content-Type': 'application/json', 'Accept': 'application/json', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  var person = (await r.json()).person;
  if (!person || person.match_confidence === 'low' || person.match_confidence === 'none') return null;
  var url = cleanLinkedInUrl(person.linkedin_url);
  if (!url) return null;
  return {
    url: url,
    name: person.name || [person.first_name, person.last_name].filter(Boolean).join(' '),
    title: person.title || '',
    company: (person.organization && person.organization.name) || ''
  };
}

async function lookupLinkedIn(email, name) {
  var providers = [];
  if (process.env.MOLTSETS_API_KEY) providers.push(['MoltSets', askMoltSets]);
  if (process.env.APOLLO_API_KEY) providers.push(['Apollo', askApollo]);
  if (!providers.length) return { status: 'off' };

  var unchecked = null, mismatch = null, answered = false;
  for (var i = 0; i < providers.length; i++) {
    var label = providers[i][0], p;
    try { p = await providers[i][1](email); }
    catch (err) {
      console.error('[LINKEDIN] ' + label + ' lookup failed:', err.message);
      continue;
    }
    answered = true;
    var same = p ? sameName(name, p.name) : null;
    console.log('[LINKEDIN] ' + label + ':', !p ? 'no profile' : same === true ? 'match' : same === false ? 'different name' : 'profile without a name');
    if (!p) continue;
    if (same === false) { mismatch = mismatch || { status: 'mismatch', name: String(p.name) }; continue; }
    var found = { status: 'found', url: p.url, checked: same === true, name: String(p.name || ''), title: String(p.title || ''), company: String(p.company || '') };
    if (found.checked) return found;
    unchecked = unchecked || found;
  }
  return unchecked || mismatch || { status: answered ? 'none' : 'error' };
}

module.exports = { lookupLinkedIn: lookupLinkedIn };
