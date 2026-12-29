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

// Compares last names (first names vary: Mike / Michael). One shared last name is enough,
// because people with two often use only one: "Garcia Zuluaga" / "Garcia". If there is only
// one name to go on, it has to appear. Returns null when there is nothing to compare.
function lastNames(words) {
  var rest = words.slice(1).filter(function(w) { return w.length > 1 && !/^(de|del|la|las|los|da|do|dos|van|von|der|den|di|el|al|bin)$/.test(w); });
  return rest.length ? rest : words;
}
function sameName(leadName, profileName) {
  var a = nameWords(leadName), b = nameWords(profileName);
  if (!a.length || !b.length) return null;
  var theirs = a.length === 1 ? b : lastNames(b);
  return lastNames(a).some(function(w) { return theirs.indexOf(w) !== -1; });
}

// Docs: https://developer.moltsets.com. A miss is HTTP 200 with status "not_found".
async function callMoltSets(tool, email, signal) {
  var r = await fetch((process.env.MOLTSETS_API_URL || 'https://api.moltsets.com/api/v1/tools/') + tool, {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + process.env.MOLTSETS_API_KEY,
      'Content-Type': 'application/json',
      'User-Agent': 'TEG-Website/1.0'
    },
    body: JSON.stringify({ email: email }),
    signal: signal
  });
  var data = await r.json().catch(function() { return {}; });
  if (!r.ok) throw new Error(tool + ' returned HTTP ' + r.status + (data.error && data.error.code ? ' ' + data.error.code : ''));
  return data.status === 'not_found' ? null : data.results || null;
}

async function askMoltSets(email) {
  var signal = AbortSignal.timeout(TIMEOUT_MS);
  // The reverse lookup includes a name to check. The plain one is the backup.
  var p = await callMoltSets('reverse_email_lookup', email, signal);
  var url = p && cleanLinkedInUrl(p.linkedinurl);
  if (url) {
    return { url: url, name: [p.first_name, p.last_name].filter(Boolean).join(' '), title: p.title || '', company: p.current_company || '' };
  }
  p = await callMoltSets('email_to_linkedin', email, signal);
  url = p && cleanLinkedInUrl(p.linkedin_url);
  return url ? { url: url } : null;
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
