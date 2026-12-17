// GET /sitemap.xml → senarai halaman untuk Google (laman utama, halaman statik, setiap produk & kedai seller).
// Disimpan dalam cache CDN Netlify selama sehari supaya fungsi jarang dipanggil.
const { db, SITE_URL } = require("../lib/core");

const xmlEsc = s => String(s).replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]));
const day = d => (d ? new Date(d) : new Date()).toISOString().slice(0, 10);

exports.handler = async () => {
  const site = SITE_URL();
  const urls = [
    { loc: site + "/", pri: "1.0", freq: "daily" },
    { loc: site + "/tentang.html", pri: "0.6", freq: "monthly" },
    { loc: site + "/affiliate.html", pri: "0.6", freq: "monthly" },
    { loc: site + "/seller.html", pri: "0.6", freq: "monthly" },
    { loc: site + "/perjanjian-seller.html", pri: "0.3", freq: "yearly" },
    { loc: site + "/polisi-refund.html", pri: "0.4", freq: "yearly" }
  ];
  try {
    const prods = await db.select("products", "select=slug,created_at&active=eq.true&review_status=eq.approved&slug=not.is.null&order=created_at.desc&limit=5000");
    prods.forEach(p => urls.push({ loc: site + "/index.html?p=" + encodeURIComponent(p.slug), pri: "0.8", freq: "weekly", mod: day(p.created_at) }));
    const stores = await db.select("sellers", "select=store_slug,approved_at&status=eq.active&store_slug=not.is.null&limit=5000");
    stores.forEach(s => urls.push({ loc: site + "/kedai.html?s=" + encodeURIComponent(s.store_slug), pri: "0.7", freq: "weekly", mod: day(s.approved_at) }));
  } catch (e) { console.error("Sitemap: gagal baca produk/kedai:", e.message); }
  const body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${xmlEsc(u.loc)}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ""}<changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`).join("\n") +
    "\n</urlset>\n";
  return { statusCode: 200, headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600", "Netlify-CDN-Cache-Control": "public, s-maxage=86400, durable" }, body };
};
