// POST /.netlify/functions/license — untuk app/produk berlesen (sistem "management kite")
// Satu license key = satu produk, satu sesi aktif pada satu masa.
//   { action: "activate",   key, product: "slug-produk", device? }  → { ok, session, title }
//   { action: "heartbeat",  key, session }                          → { ok }   (panggil setiap 60 saat)
//   { action: "deactivate", key, session }                          → { ok }
const crypto = require("crypto");
const { json, parseBody, db, sb, q, env } = require("../lib/core");
const STALE_MS = 3 * 60 * 1000;   // sesi dianggap tamat jika tiada heartbeat selama 3 minit
const cors = () => ({ "access-control-allow-origin": env("LICENSE_ALLOWED_ORIGIN", "*"), "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS" });
const out = (d, s = 200) => json(d, s, cors());

exports.handler = async event => {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: cors(), body: "" };
  try {
    const { action, key, product, session, device } = parseBody(event);
    const k = String(key || "").trim().toUpperCase();
    if (!/^[A-Z0-9-]{8,40}$/.test(k)) return out({ ok: false, error: "License key tidak sah." }, 400);
    const lic = await db.one("licenses", "select=id,status,product_id,products(slug,title)&license_key=eq." + q(k));
    if (!lic || lic.status !== "active") return out({ ok: false, error: "License key tidak sah atau telah dibatalkan." }, 403);
    const s = await db.one("license_sessions", "select=*&license_id=eq." + q(lic.id));

    if (action === "activate") {
      if (product && (!lic.products || lic.products.slug !== product)) return out({ ok: false, error: "Key ini bukan untuk produk ini." }, 403);
      if (s && Date.now() - new Date(s.last_seen_at).getTime() < STALE_MS)
        return out({ ok: false, error: "Key ini sedang digunakan di peranti lain. Tutup di peranti tersebut dahulu, atau cuba lagi selepas 3 minit." }, 409);
      const token = crypto.randomBytes(16).toString("hex"), now = new Date().toISOString();
      await sb("/rest/v1/license_sessions?on_conflict=license_id", { method: "POST", prefer: "resolution=merge-duplicates",
        body: { license_id: lic.id, session_token: token, device: String(device || "").slice(0, 120), started_at: now, last_seen_at: now } });
      return out({ ok: true, session: token, title: lic.products && lic.products.title });
    }
    if (!s || s.session_token !== session) return out({ ok: false, error: "Sesi tamat. Sila buka semula dengan license key." }, 409);
    if (action === "heartbeat") { await db.update("license_sessions", "license_id=eq." + q(lic.id), { last_seen_at: new Date().toISOString() }); return out({ ok: true }); }
    if (action === "deactivate") { await sb("/rest/v1/license_sessions?license_id=eq." + q(lic.id), { method: "DELETE" }); return out({ ok: true }); }
    return out({ ok: false, error: "Tindakan tidak dikenali." }, 400);
  } catch (e) { console.error(e); return out({ ok: false, error: "Ralat pelayan." }, 500); }
};
