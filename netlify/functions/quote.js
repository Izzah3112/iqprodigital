// POST /.netlify/functions/quote — kira jumlah troli, kod diskaun, diskaun ahli, sahkan kod referral
const { handler, json, parseBody, getUser, buildQuote } = require("../lib/core");

exports.handler = handler(async event => {
  if (event.httpMethod !== "POST") return json({ error: "Kaedah tidak dibenarkan." }, 405);
  const body = parseBody(event);
  const user = await getUser(event);
  return json(await buildQuote({ items: body.items, code: body.code, ref: body.ref, userId: user && user.id }));
});
