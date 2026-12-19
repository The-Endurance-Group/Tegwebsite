// Made-up people for the local preview (DASHBOARD_DEMO=1). Never put real client data here:
// every file in this folder is publicly readable on the website.
module.exports = {
  ok: true,
  referrers: [
    { name: 'Rosa Delgado', email: 'rosa@example.com', sourceName: 'Rosa', type: 'Percent', rate: '20%', showInstalls: 'Yes' },
  ],
  clients: [
    { client: 'Harborview Dental', contact: 'Rosa Delgado', email: 'rosa@example.com', source: '', status: 'Converted: plan',
      skills: 'Practice assistant plugin: morning email summary, weekly social posts, review replies, newsletter drafts, monthly report' },
    { client: 'Northlight Studio', contact: 'Ben Okafor', email: 'ben@example.com', source: 'Rosa', status: 'Ready for outreach',
      skills: 'Proposal writer, client follow-up reminders' },
    { client: 'Pine & Co Realty', contact: 'Tessa Lind', email: 'tessa@example.com', source: 'Rosa', status: 'Outreach sent', skills: 'Listing writer' },
    { client: 'Marlow Physio', contact: 'Sam Marlow', email: 'sam@example.com', source: 'Rosa', status: '2nd call done', skills: 'In build: intake summary, blog assistant' },
    { client: 'Fern Street Bakery', contact: 'Ivy Chen', email: 'ivy@example.com', source: 'Ben Okafor', status: '1st call done', skills: '' },
  ],
  referrals: [
    { date: 'Sep 4, 2026', referredBy: 'Rosa Delgado', person: 'Ben Okafor', business: 'Northlight Studio', email: 'ben@example.com', projectValue: '$998', paidInFull: 'Yes' },
    { date: 'Oct 12, 2026', referredBy: 'Rosa Delgado', person: 'Tessa Lind', business: 'Pine & Co Realty', email: '', projectValue: '$1,500', paidInFull: 'Yes' },
    { date: 'Nov 20, 2026', referredBy: 'Rosa Delgado', person: 'Sam Marlow', business: 'Marlow Physio', email: '', projectValue: '$998', paidInFull: '' },
    { date: 'Dec 10, 2026', referredBy: 'Rosa Delgado', person: 'Jo Albright', business: 'Albright Law', email: 'jo@example.com' },
    { date: 'Dec 1, 2026', referredBy: 'Ben Okafor', person: 'Ivy Chen', business: 'Fern Street Bakery', email: '', reward: 'Free build' },
  ],
  commissions: [
    { date: 'Oct 15, 2026', paidTo: 'Rosa Delgado', referral: 'Northlight Studio', amount: '$199.60', method: 'Bank transfer' },
  ],
};
