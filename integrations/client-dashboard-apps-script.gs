/**
 * Lets the TEG website read the Client Follow-Up Tracker for the client dashboard.
 * Read only: it never changes the sheet. Notes, next steps and folder links are never sent.
 *
 * Setup (about three minutes):
 * 1. Open the TEG Client Follow-Up Tracker, then Extensions > Apps Script. Paste this file in.
 * 2. Project Settings > Script properties: add SECRET with any long random string.
 * 3. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
 *    To update later: paste the new version, save, then Deploy > Manage deployments > Edit (pencil) >
 *    Version: New version > Deploy. That keeps the same URL.
 * 4. On Railway, set DASHBOARD_SHEET_WEBHOOK_URL (the web app URL),
 *    DASHBOARD_SHEET_WEBHOOK_SECRET (the same SECRET) and DASHBOARD_SECRET (a different long random string).
 */
var CLIENT_COLUMNS = {
  client: 'Client', contact: 'Contact name', email: 'Contact email',
  source: 'Source', status: 'Status', skills: 'Skills / workflows built'
};
var TABS = {
  referrers: ['Referrers', { name: 'Name', email: 'Email', sourceName: 'Name used in Source column', type: 'Commission type', rate: 'Rate',
    showInstalls: 'Shows referrals install information' }],
  referrals: ['Referrals', { date: 'Date', referredBy: 'Referred by', person: 'Person referred', business: 'Business', email: 'Their email',
    stage: 'Stage (optional)', projectValue: 'Project value', paidInFull: 'Paid in full?', reward: 'Reward', commission: 'Commission override' }],
  commissions: ['Commissions', { date: 'Date paid', paidTo: 'Paid to', referral: 'For referral', amount: 'Amount', method: 'Method' }]
};

function doPost(e) {
  var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
  var given;
  try { given = JSON.parse(e.postData.contents).secret; } catch (err) { given = ''; }
  if (!secret || given !== secret) return json({ ok: false, error: 'forbidden' });

  var book = SpreadsheetApp.getActiveSpreadsheet();
  var out = { ok: true, clients: [] };
  try {
    // Every tab with client columns counts, so a new team member's tab is picked up on its own.
    book.getSheets().forEach(function (sheet) {
      var rows = sheet.getDataRange().getDisplayValues();
      if (rows[0].indexOf('Client') < 0 || rows[0].indexOf('Contact email') < 0) return;
      out.clients = out.clients.concat(pick(rows, CLIENT_COLUMNS, sheet.getName()));
    });
    for (var key in TABS) {
      var tab = book.getSheetByName(TABS[key][0]);
      if (!tab) throw new Error('Missing tab: ' + TABS[key][0]);
      out[key] = pick(tab.getDataRange().getDisplayValues(), TABS[key][1], TABS[key][0]);
    }
  } catch (err) {
    return json({ ok: false, error: err.message });
  }
  return json(out);
}

// Finds columns by header, so they can be reordered but not renamed.
function pick(rows, columns, tab) {
  var at = {};
  for (var key in columns) {
    at[key] = rows[0].indexOf(columns[key]);
    if (at[key] < 0) throw new Error('Missing column "' + columns[key] + '" in ' + tab);
  }
  return rows.slice(1).filter(function (r) { return r.join('').trim(); }).map(function (r) {
    var o = {};
    for (var key in at) o[key] = r[at[key]];
    return o;
  });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
