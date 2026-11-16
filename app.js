// BijakDigital — halaman kedai (produk, troli, checkout)
const { sb, ready, esc, rm, $, api, imageUrl, onSale, priceOf, cart, toast, iconSvg, KIND_TAG } = BD;

// Demo products are shown only when Supabase is not configured yet (config.js empty)
const DEMO = [
  ["Matematik Tahun 1 — Lembaran Latihan", "Pendidikan", "Latihan asas nombor dan operasi untuk aktiviti belajar di rumah.", 3000, 2000, "Bahan belajar", "worksheet", "#f3a17d", "download"],
  ["Game Interaktif Matematik", "Game", "Aktiviti kuiz ringkas untuk menjadikan ulang kaji lebih menyeronokkan.", 3000, null, "Interaktif", "gamepad", "#54b995", "license"],
  ["Planner Mingguan Minimal", "Template", "Template perancangan mingguan untuk menyusun tugasan dan rutin.", 3000, null, "Mudah guna", "calendar", "#7863d9", "download"],
  ["E-book Idea Aktiviti Anak", "Pendidikan", "Koleksi idea aktiviti ringkas untuk masa belajar dan bermain.", 3000, null, "Pilihan keluarga", "book", "#e7b74f", "download"],
  ["Kad Imbas Nombor", "Pendidikan", "Kad digital untuk membantu kanak-kanak mengenal dan mengulang nombor.", 3000, null, "Asas pembelajaran", "cards", "#dc789b", "download"],
  ["Template Media Sosial", "Template", "Susun atur asas untuk membantu anda menyediakan kandungan yang kemas.", 3000, null, "Kreatif", "phone", "#649cdb", "download"],
  ["Kuiz Misi Nombor", "Game", "Contoh aktiviti berasaskan misi untuk latihan kemahiran nombor.", 3000, null, "Belajar sambil bermain", "rocket", "#bd82d7", "license"],
  ["Checklist Matlamat Bulanan", "Template", "Template ringkas untuk merancang matlamat dan menjejak kemajuan.", 3000, null, "Ringkas", "checklist", "#65b6a0", "download"],
].map((d, i) => ({ id: "demo-" + i, title: d[0], category: d[1], description: d[2], price_sen: d[3], sale_price_sen: d[4], badge: d[5], icon: d[6], color: d[7], kind: d[8], featured: false, sort: i }));

let products = [], bundleCount = {}, activeCategory = "Semua", quote = null, profile = null;
const grid = $("#productGrid"), search = $("#searchInput"), sort = $("#sortSelect");

async function loadProducts() {
  if (!ready) { products = DEMO; $("#demoNote").hidden = false; return; }
  const { data, error } = await sb.from("products")
    .select("id,slug,title,description,category,kind,price_sen,sale_price_sen,sale_ends_at,badge,icon,color,image_path,file_name,featured,sort,created_at")
    .order("featured", { ascending: false }).order("sort").order("created_at", { ascending: false });
  if (error) { grid.innerHTML = '<p class="empty-state">Produk tidak dapat dimuatkan. Muat semula halaman.</p>'; return; }
  products = data;
  const { data: bi } = await sb.from("bundle_items").select("bundle_id");
  bundleCount = {};
  (bi || []).forEach(r => (bundleCount[r.bundle_id] = (bundleCount[r.bundle_id] || 0) + 1));
}

function tagFor(p) {
  if (p.kind === "download" && p.file_name) { const ext = p.file_name.split(".").pop().toUpperCase(); if (ext.length <= 5) return ext + " DIGITAL"; }
  if (p.kind === "bundle" && bundleCount[p.id]) return bundleCount[p.id] + " PRODUK";
  return KIND_TAG[p.kind] || "DIGITAL";
}

function renderProducts() {
  const term = search.value.trim().toLowerCase();
  let list = products.filter(p => (activeCategory === "Semua" || p.category === activeCategory) &&
    (p.title + " " + p.description + " " + p.category).toLowerCase().includes(term));
  if (sort.value === "low") list = [...list].sort((a, b) => priceOf(a) - priceOf(b));
  if (sort.value === "high") list = [...list].sort((a, b) => priceOf(b) - priceOf(a));
  const inCart = new Set(cart.get().map(i => i.id));
  grid.innerHTML = list.map(p => {
    const img = imageUrl(p.image_path);
    const sale = onSale(p);
    const badge = sale ? "Promosi " + Math.round(100 - (p.sale_price_sen / p.price_sen) * 100) + "%" : p.badge;
    return '<article class="product-card' + (p.kind === "bundle" ? " is-bundle" : "") + '">' +
      '<div class="product-art" style="--c:' + esc(p.color || "#9b7bff") + '">' +
      (badge ? '<span class="product-badge' + (sale ? " sale" : "") + '">' + esc(badge) + "</span>" : "") +
      (img ? '<img class="product-photo" src="' + esc(img) + '" alt="' + esc(p.title) + '" loading="lazy">'
           : '<span class="art-ring"></span><div class="art-shape"><span class="art-icon">' + iconSvg(p.icon) + '</span><span class="art-tag">' + esc(tagFor(p)) + "</span></div>") +
      '</div><div class="product-info"><span class="product-category">' + esc(p.kind === "bundle" ? "Pakej bundle" : p.category) + "</span>" +
      "<h3>" + esc(p.title) + "</h3><p>" + esc(p.description) + "</p>" +
      '<div class="product-bottom"><span class="price-wrap"><span class="price">' + rm(priceOf(p)) + "</span>" +
      (sale ? '<s class="was">' + rm(p.price_sen) + "</s>" : "") + "</span>" +
      '<button class="add-button" data-add="' + esc(p.id) + '"' + (inCart.has(p.id) ? " data-in" : "") + ">" + (inCart.has(p.id) ? "✓ Dalam troli" : "+ Tambah ke troli") + "</button>" +
      "</div></div></article>";
  }).join("");
  $("#emptyState").hidden = list.length > 0;
}

// ---------------- Cart ----------------
async function refreshQuote() {
  const items = cart.get();
  quote = null;
  if (ready && items.length) {
    try {
      quote = await api("quote", { items: items.map(i => i.id), code: $("#codeInput").value });
      // keep cart titles/prices in sync with the server
      cart.set(quote.items.map(q => ({ id: q.id, title: q.title, price_sen: q.price_sen })));
      $("#codeMsg").textContent = quote.code_message || "";
      $("#codeMsg").className = "code-msg " + (quote.code ? "ok" : quote.code_message ? "bad" : "");
    } catch (e) {
      if (/tiada/.test(e.message)) { cart.set(items.filter(i => products.some(p => p.id === i.id))); }
      $("#codeMsg").textContent = e.message; $("#codeMsg").className = "code-msg bad";
    }
  }
  renderCart();
}

function renderCart() {
  const items = cart.get();
  $("#cartCount").textContent = items.length;
  $("#cartItems").innerHTML = items.length
    ? items.map(i => '<div class="cart-line"><div><b>' + esc(i.title) + "</b><small>Produk digital</small></div>" +
        '<div style="text-align:right"><b>' + rm(i.price_sen) + '</b><br><button data-remove="' + esc(i.id) + '">Buang</button></div></div>').join("")
    : '<p class="cart-empty">Troli anda masih kosong.</p>';
  const subtotal = quote ? quote.subtotal_sen : items.reduce((s, i) => s + i.price_sen, 0);
  const discount = quote ? quote.discount_sen : 0;
  $("#cartSubtotal").textContent = rm(subtotal);
  $("#discountRow").hidden = !discount;
  $("#cartDiscount").textContent = "-" + rm(discount);
  $("#cartTotal").textContent = rm(subtotal - discount);
  $("#checkoutBox").hidden = !items.length;
  renderProducts();
}

function addToCart(id) {
  const p = products.find(x => x.id === id);
  if (!p) return;
  const items = cart.get();
  if (items.some(i => i.id === id)) { toast("Produk ini sudah ada dalam troli."); return; }
  items.push({ id: p.id, title: p.title, price_sen: priceOf(p) });
  cart.set(items);
  refreshQuote();
}

async function setupCheckout() {
  const s = await BD.session();
  $("#loginToPay").hidden = !!s;
  $("#payForm").hidden = !s;
  if (s && !profile) {
    const { data } = await sb.from("profiles").select("full_name,phone").eq("id", s.user.id).maybeSingle();
    profile = data || {};
    $("#payName").value = profile.full_name || "";
    $("#payPhone").value = profile.phone || "";
  }
}

function openCart() { $("#cartDrawer").classList.add("open"); $("#cartDrawer").setAttribute("aria-hidden", "false"); $("#backdrop").hidden = false; setupCheckout(); }
function closeCart() { $("#cartDrawer").classList.remove("open"); $("#cartDrawer").setAttribute("aria-hidden", "true"); $("#backdrop").hidden = true; }

grid.addEventListener("click", e => { const b = e.target.closest("[data-add]"); if (b) addToCart(b.dataset.add); });
$("#cartItems").addEventListener("click", e => {
  const b = e.target.closest("[data-remove]"); if (!b) return;
  cart.set(cart.get().filter(i => i.id !== b.dataset.remove)); refreshQuote();
});
$("#codeForm").addEventListener("submit", e => { e.preventDefault(); if (!ready) { toast("Kod diskaun berfungsi selepas kedai disambungkan."); return; } refreshQuote(); });
$("#loginToPay").addEventListener("click", () => {
  if (!ready) { toast("Mod demo: sambungkan Supabase dalam config.js untuk membolehkan pembayaran.", "bad"); return; }
  location.href = "akaun.html?next=checkout";
});
$("#payForm").addEventListener("submit", async e => {
  e.preventDefault();
  const btn = $("#checkoutButton");
  btn.disabled = true; btn.textContent = "Menyediakan bayaran…";
  try {
    const r = await api("create-order", { items: cart.get().map(i => i.id), code: quote?.code || "", full_name: $("#payName").value, phone: $("#payPhone").value });
    location.href = r.redirect;
  } catch (err) {
    toast(err.message, "bad");
    btn.disabled = false; btn.textContent = "Bayar dengan ToyyibPay";
  }
});

document.querySelectorAll("[data-category]").forEach(b => b.addEventListener("click", () => {
  activeCategory = b.dataset.category;
  document.querySelectorAll("[data-category]").forEach(x => x.classList.toggle("active", x === b));
  renderProducts(); $("#produk").scrollIntoView({ behavior: "smooth" });
}));
search.addEventListener("input", renderProducts); sort.addEventListener("change", renderProducts);
$("#cartToggle").addEventListener("click", openCart); $("#closeCart").addEventListener("click", closeCart); $("#backdrop").addEventListener("click", closeCart);
addEventListener("keydown", e => { if (e.key === "Escape") closeCart(); });
$("#year").textContent = new Date().getFullYear();

(async () => {
  renderCart();
  await loadProducts();
  await refreshQuote();
  BD.syncAccountLink();
  if (location.hash === "#checkout") { history.replaceState(null, "", location.pathname); openCart(); }
})();

// Hero slate tilts toward the pointer (desktop only, respects reduced motion)
(()=>{const s=document.getElementById("slate"),art=document.querySelector(".hero-art");if(!s||matchMedia("(prefers-reduced-motion: reduce)").matches||!matchMedia("(hover:hover)").matches)return;
art.addEventListener("pointermove",e=>{const r=art.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;s.style.setProperty("--rx",(-y*14)+"deg");s.style.setProperty("--ry",(x*18)+"deg");s.style.setProperty("--gx",(x*100+50)+"%")});
art.addEventListener("pointerleave",()=>{s.style.removeProperty("--rx");s.style.removeProperty("--ry");s.style.removeProperty("--gx")});})();

// ===== Animations =====
(()=>{const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
// twinkling stars in hero
const st=document.getElementById("stars");if(st&&!reduce){let h="";for(let i=0;i<40;i++)h+='<i style="left:'+(Math.random()*100)+'%;top:'+(Math.random()*85)+'%;--t:'+(2+Math.random()*4).toFixed(1)+'s;--d:'+(Math.random()*4).toFixed(1)+'s"></i>';st.innerHTML=h}
// scroll reveal with stagger
const io="IntersectionObserver" in window&&!reduce?new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target)}}),{threshold:.12,rootMargin:"0px 0px -40px 0px"}):null;
function reveal(list){list.forEach((el,i)=>{if(!io){el.classList.add("in");return}el.classList.add("reveal");el.style.setProperty("--rd",(i%4*0.08)+"s");io.observe(el)})}
const groups=[".section-heading",".benefits>div",".category-tile",".steps article",".notice",".about-section",".faq-list details",".newsletter>*",".contact-section>*",".catalog-note"];
groups.forEach(g=>reveal([...document.querySelectorAll(g)]));
const steps=document.querySelector(".steps");if(steps){io?io.observe(steps):steps.classList.add("in")}
// product cards (re-rendered on filter/search) + pointer spotlight
const grid=document.getElementById("productGrid");
const cards=()=>reveal([...grid.querySelectorAll(".product-card")]);cards();
new MutationObserver(cards).observe(grid,{childList:true});
grid.addEventListener("pointermove",e=>{const c=e.target.closest(".product-card");if(!c)return;const r=c.getBoundingClientRect();c.style.setProperty("--mx",(e.clientX-r.left)+"px");c.style.setProperty("--my",(e.clientY-r.top)+"px")});
// cart button bump when count changes
const cb=document.getElementById("cartToggle"),cc=document.getElementById("cartCount");let last=cc.textContent;
new MutationObserver(()=>{if(cc.textContent!==last&&+cc.textContent>+last){cb.classList.remove("bump");void cb.offsetWidth;cb.classList.add("bump");setTimeout(()=>cb.classList.remove("bump"),700)}last=cc.textContent}).observe(cc,{childList:true});
})();

// ===== Extra motion =====
(()=>{const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;if(reduce)return;
// scroll progress + header shrink
const bar=document.createElement("div");bar.className="progress";document.body.prepend(bar);
const hd=document.querySelector(".site-header");
const onScroll=()=>{const m=document.documentElement.scrollHeight-innerHeight;bar.style.transform="scaleX("+(m>0?scrollY/m:0)+")";hd.classList.toggle("scrolled",scrollY>40)};
addEventListener("scroll",onScroll,{passive:true});onScroll();
// ripple on click
document.addEventListener("pointerdown",e=>{const t=e.target.closest(".button,.category-tile,.add-button,.cart-button");if(!t)return;const r=t.getBoundingClientRect(),s=Math.max(r.width,r.height)*2,d=document.createElement("span");d.className="ripple";d.style.cssText="width:"+s+"px;height:"+s+"px;left:"+(e.clientX-r.left-s/2)+"px;top:"+(e.clientY-r.top-s/2)+"px";t.appendChild(d);setTimeout(()=>d.remove(),650)});
// fly-to-cart orb
document.getElementById("productGrid").addEventListener("click",e=>{const b=e.target.closest("[data-add]");if(!b)return;const a=b.getBoundingClientRect(),c=document.getElementById("cartToggle").getBoundingClientRect();const o=document.createElement("div");o.className="fly-orb";o.style.left=(a.left+a.width/2-9)+"px";o.style.top=(a.top+a.height/2-9)+"px";document.body.appendChild(o);
const dx=c.left+c.width-24-(a.left+a.width/2),dy=c.top+c.height/2-(a.top+a.height/2);
o.animate([{transform:"translate(0,0) scale(1)",opacity:1},{transform:"translate("+dx*.5+"px,"+(dy*.5-120)+"px) scale(1.3)",opacity:1,offset:.5},{transform:"translate("+dx+"px,"+dy+"px) scale(.4)",opacity:.6}],{duration:750,easing:"cubic-bezier(.5,0,.3,1)"}).onfinish=()=>o.remove()},true);
// price count-up when cards appear
const countUp=el=>{if(el.dataset.done)return;el.dataset.done=1;const v=parseFloat(el.textContent.replace(/[^\d.]/g,""));const t0=performance.now();const f=t=>{const k=Math.min(1,(t-t0)/700),e=1-Math.pow(1-k,3);el.textContent="RM"+(v*e).toFixed(2);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)};
const pio=new IntersectionObserver(es=>es.forEach(x=>{if(x.isIntersecting){countUp(x.target);pio.unobserve(x.target)}}),{threshold:.6});
const watchPrices=()=>document.querySelectorAll("#productGrid .price").forEach(p=>pio.observe(p));watchPrices();
new MutationObserver(watchPrices).observe(document.getElementById("productGrid"),{childList:true});
// magnetic primary buttons
document.querySelectorAll(".button.primary,.button.light").forEach(b=>{b.addEventListener("pointermove",e=>{const r=b.getBoundingClientRect();b.style.translate=((e.clientX-r.left-r.width/2)*.18)+"px "+((e.clientY-r.top-r.height/2)*.25)+"px"});b.addEventListener("pointerleave",()=>b.style.translate="")});
})();
