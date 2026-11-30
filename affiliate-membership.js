// POST /.netlify/functions/affiliate-membership — bayar / renew yuran keahlian affiliate
const { handler, json, fail, getUser, startMembership } = require("../lib/core");

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return fail("Kaedah tidak dibenarkan.", 405);
  const user = await getUser(event);
  if (!user) return fail("Sila log masuk dahulu.", 401);
  return json({ redirect: await startMembership(user) });
});
