const API_URL = "https://nltmolhlwgsrxadknzzq.supabase.co/functions/v1/hk-api";

/* ---------- theme: light | system | dark ---------- */
const THEME_KEY = "hk_theme";
const darkMQ = window.matchMedia("(prefers-color-scheme: dark)");
const getThemePref = () => { try { const v = localStorage.getItem(THEME_KEY); if (v === "light" || v === "dark" || v === "system") return v; } catch { /* ignore */ } return "light"; };
function applyTheme(pref) {
  const t = pref === "system" ? (darkMQ.matches ? "dark" : "light") : pref, r = document.documentElement;
  r.dataset.theme = t; r.dataset.themePref = pref; r.style.colorScheme = t;
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.themeSet === pref)));
}
applyTheme(getThemePref());
darkMQ.addEventListener("change", () => { if (getThemePref() === "system") applyTheme("system"); });
document.addEventListener("error", (e) => {
  const el = e.target; if (!el || el.tagName !== "IMG") return;
  if (el.classList.contains("brand-img")) el.closest(".logo-badge")?.classList.add("no-img");
  else if (el.src !== FALLBACK) el.src = FALLBACK;
}, true);

const CATS = ['all', 'Snacks', 'Daily Needs', 'Toiletries', 'Stationery', 'Electronics', 'Room Essentials'];
const PAY = "Pay on Call after confirming order";
const HOSTELS = ["Boys Hostel", "Girls Hostel", "Sri Lanka Hostel"];
const STEPS = ["Placed", "Confirmed", "Packed", "Delivered"];
const FALLBACK = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#e5efe8"/><text x="200" y="230" font-size="120" text-anchor="middle">🛍️</text></svg>');
const EMPTY_CART = () => ({ items: [], totals: { subtotal: 0, discount: 0, delivery: 0, total: 0 }, count: 0 });

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

const S = { session: null, user: null, cat: "all", sort: "", search: "", products: [], wishItems: [], wish: new Set(), cart: EMPTY_CART(), coupon: null };
try { S.session = JSON.parse(localStorage.getItem("hk_session") || "null"); S.user = JSON.parse(localStorage.getItem("hk_user") || "null"); } catch { /* ignore */ }

function save() {
  try {
    S.session ? localStorage.setItem("hk_session", JSON.stringify(S.session)) : localStorage.removeItem("hk_session");
    S.user ? localStorage.setItem("hk_user", JSON.stringify(S.user)) : localStorage.removeItem("hk_user");
  } catch { /* storage unavailable */ }
}
let toastT;
function toast(m) { const t = $("#hk-toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2600); }

async function raw(action, params, token) {
  const h = { "Content-Type": "application/json" };
  if (token) h.Authorization = "Bearer " + token;
  let res;
  try { res = await fetch(API_URL, { method: "POST", headers: h, body: JSON.stringify({ action, ...params }) }); }
  catch { throw Object.assign(new Error("Network error. Check your connection."), { status: 0 }); }
  const j = await res.json().catch(() => ({ ok: false, error: "Bad server response" }));
  if (!j.ok) throw Object.assign(new Error(j.error || "Request failed"), { status: res.status });
  return j.data;
}
async function api(action, params = {}, retry = true) {
  try { return await raw(action, params, S.session?.access_token); }
  catch (e) {
    if (e.status !== 401) throw e;
    if (!retry || !S.session?.refresh_token) { clearAuth(); throw e; }
    try {
      const r = await raw("refresh", { refresh_token: S.session.refresh_token });
      S.session = r.session; save();
    } catch (err) {
      if (err.status >= 400 && err.status < 500) clearAuth();
      throw err;
    }
    return api(action, params, false);
  }
}
function clearAuth() { S.session = S.user = null; S.wish = new Set(); S.cart = EMPTY_CART(); save(); paintNav(); paintProducts(); }
const run = async (fn) => { try { return await fn(); } catch (e) { toast(e.message); } };

/* ---------- modal ---------- */
function openModal(html, wide) {
  const b = $("#hk-modal-box"); b.className = "box" + (wide ? " wide" : "");
  b.innerHTML = '<button class="x" data-close aria-label="Close">✕</button>' + html;
  $("#hk-modal").classList.add("open");
}
const closeModal = () => $("#hk-modal").classList.remove("open");
const needLogin = () => { if (S.session) return false; toast("Please login first 🔒"); openAuth(); return true; };

/* ---------- nav ---------- */
function paintNav() {
  $("#hk-login-btn").textContent = S.user ? "👤 " + S.user.name.split(" ")[0] : "Login";
  $("#hk-wish-count").textContent = S.wish.size;
  $("#hk-cart-count").textContent = S.cart.count;
  $("#hk-cart-total").textContent = Number(S.cart.totals.total || 0).toLocaleString("en-IN");
  $("#hk-cartbar-text").textContent = S.cart.count ? `🛒 ${S.cart.count} item(s) in cart — ${inr(S.cart.totals.total)}` : "🛒 Cart is empty — add something";
}
function bumpCart() { const p = $(".cart-pill"); p.classList.remove("bump"); void p.offsetWidth; p.classList.add("bump"); }
function closeMenu() { $("#hk-menu").classList.remove("open"); $("#hk-burger").setAttribute("aria-expanded", "false"); }

/* ---------- products ---------- */
let loadSeq = 0;
async function loadProducts() {
  const seq = ++loadSeq;
  $("#hk-product-grid").innerHTML = '<div class="skel"></div>'.repeat(6);
  try {
    const list = await raw("products", { category: S.cat, sort: S.sort, search: S.search });
    if (seq !== loadSeq) return; // a newer request has started
    S.products = list;
  } catch (e) {
    if (seq === loadSeq) $("#hk-product-grid").innerHTML = `<p class="empty">${esc(e.message)}</p>`;
    return;
  }
  paintProducts();
}
function card(p, i = 0) {
  const off = p.discount_pct > 0 ? `<em>${p.discount_pct}% off</em>` : "";
  return `<article class="card" style="--i:${i}">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ""}
    <button class="heart" data-wish="${p.id}" aria-label="Toggle wishlist">${S.wish.has(p.id) ? "❤️" : "🤍"}</button>
    <div class="imgw"><img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy" data-detail="${p.id}"></div>
    <div class="in"><span class="cat">${esc(p.category)}</span><h3>${esc(p.name)}</h3>
    <span class="rate">⭐ ${Number(p.rating_avg).toFixed(1)} (${p.rating_count})</span>
    <span class="price"><b>${inr(p.price)}</b><s>${inr(p.mrp)}</s>${off}</span>
    <button class="btn" data-add="${p.id}" ${p.stock < 1 ? "disabled" : ""}>${p.stock < 1 ? "Out of stock" : "Add to Cart 🛒"}</button></div></article>`;
}
function paintProducts() {
  $("#hk-product-grid").innerHTML = S.products.length ? S.products.map((p, i) => card(p, i)).join("") : '<p class="empty">No products found 😕</p>';
  $("#hk-product-count").textContent = S.products.length + " product(s)";
  $("#hk-categories").innerHTML = CATS.map((c) => `<button class="${c === S.cat ? "on" : ""}" data-cat="${c}">${c === "all" ? "All" : c}</button>`).join("");
  paintNav();
}
function detail(id) {
  const p = S.products.find((x) => x.id === id) || S.wishItems.find((x) => x.id === id); if (!p) return;
  openModal(`<img src="${esc(p.image_url)}" alt="${esc(p.name)}" style="width:100%;border-radius:16px;margin-bottom:12px;aspect-ratio:4/3;object-fit:cover">
    <span class="cat">${esc(p.category)}</span><h2>${esc(p.name)}</h2>
    <p class="rate">⭐ ${Number(p.rating_avg).toFixed(1)} (${p.rating_count} reviews)</p>
    <p class="note">${esc(p.description)}</p>
    <p class="price"><b>${inr(p.price)}</b><s>${inr(p.mrp)}</s>${p.discount_pct > 0 ? `<em>${p.discount_pct}% off</em>` : ""}</p>
    <p class="note">${p.stock < 1 ? "Out of stock" : p.stock < 10 ? "Only " + p.stock + " left!" : "In stock"}</p>
    <button class="btn" data-add="${p.id}" ${p.stock < 1 ? "disabled" : ""}>Add to Cart 🛒</button>`);
}

/* ---------- cart ---------- */
async function loadCart() {
  if (!S.session) return paintNav();
  try { S.cart = await api("cart_get", { coupon: S.coupon }); S.coupon = S.cart.coupon; } catch { /* handled in api() */ }
  paintNav();
}
async function addToCart(id) {
  if (needLogin()) return;
  await run(async () => { S.cart = await api("cart_add", { product_id: id, qty: 1, coupon: S.coupon }); S.coupon = S.cart.coupon; paintNav(); bumpCart(); toast("Added to cart ✅"); });
}
async function setQty(id, qty) {
  await run(async () => { S.cart = await api("cart_set", { product_id: id, qty, coupon: S.coupon }); S.coupon = S.cart.coupon; paintNav(); openCart(); });
}
async function openCart() {
  if (needLogin()) return;
  await loadCart();
  if (needLogin()) return; // session may have expired
  const c = S.cart, t = c.totals;
  let coupons = []; try { coupons = await raw("coupons", {}); } catch { /* optional */ }
  const rows = c.items.map((i) => `<div class="row"><img src="${esc(i.image_url)}" alt=""><div class="grow"><b>${esc(i.name)}</b><br>${inr(i.price)}</div>
    <div class="qty"><button data-qty="${i.product_id}" data-v="${i.qty - 1}" aria-label="Decrease">−</button><b>${i.qty}</b><button data-qty="${i.product_id}" data-v="${i.qty + 1}" aria-label="Increase">+</button></div>
    <button class="x" style="position:static" data-qty="${i.product_id}" data-v="0" aria-label="Remove">🗑</button></div>`).join("");
  openModal(`<h2>👜 Your Cart</h2>${rows || '<p class="empty">Your cart is empty</p>'}
    ${c.items.length ? `<div style="display:flex;gap:8px;margin-top:12px"><input id="hk-coupon-input" placeholder="Coupon code" style="margin:0" maxlength="30" value="${esc(S.coupon || "")}"><button class="btn2" style="width:auto;margin:0" id="hk-coupon-apply">Apply</button></div>
    ${c.coupon_error ? `<p class="msg">${esc(c.coupon_error)}</p>` : ""}
    <div class="chips" style="margin-top:8px">${coupons.map((k) => `<button data-cpn="${esc(k.code)}" title="${esc(k.description)}">${esc(k.code)}</button>`).join("")}</div>
    <div class="sum"><span>Subtotal</span><b>${inr(t.subtotal)}</b></div>
    ${t.discount ? `<div class="sum"><span>Discount (${esc(c.coupon)})</span><b style="color:var(--ok)">-${inr(t.discount)}</b></div>` : ""}
    <div class="sum"><span>Delivery</span><b>${t.delivery ? inr(t.delivery) : "FREE ✨"}</b></div>
    <div class="sum t"><span>Total</span><b>${inr(t.total)}</b></div>
    <p class="note">${t.delivery ? "Free delivery above ₹299" : "You get free delivery 🎉"}</p>
    <button class="btn" data-act="checkout">Checkout →</button>` : ""}`);
}

/* ---------- checkout ---------- */
async function openCheckout() {
  if (needLogin()) return;
  await loadCart();
  if (needLogin()) return; // session may have expired
  if (!S.cart.items.length) { toast("Your cart is empty"); return; }
  const u = S.user || {};
  openModal(`<h2>✨ Checkout</h2><p class="note">Enter delivery details</p>
    <input id="hk-checkout-name" placeholder="Full name" value="${esc(u.name)}" maxlength="80" autocomplete="name">
    <input id="hk-checkout-phone" placeholder="10-digit mobile number" value="${esc(u.phone)}" maxlength="10" inputmode="numeric" autocomplete="tel">
    <select id="checkout-hostel" aria-label="Hostel"><option value="">Select your hostel</option>${HOSTELS.map((h) => `<option ${u.hostel === h ? "selected" : ""}>${h}</option>`).join("")}</select>
    <input id="checkout-room" placeholder="Room number" value="${esc(u.room_no)}" maxlength="10">
    <input id="checkout-erp" placeholder="ERP number" value="${esc(u.erp_no)}" maxlength="20">
    <select id="checkout-pay" aria-label="Payment"><option>${PAY}</option></select>
    <div class="sum t"><span>Payable</span><b>${inr(S.cart.totals.total)}</b></div>
    <p class="msg" id="hk-checkout-msg"></p><button class="btn" id="hk-place-order">Place Order 💖</button>`);
}
async function placeOrder() {
  const b = $("#hk-place-order"), v = (id) => $(id).value.trim();
  const d = { name: v("#hk-checkout-name"), phone: v("#hk-checkout-phone"), hostel: v("#checkout-hostel"), room_no: v("#checkout-room"), erp_no: v("#checkout-erp"), payment: PAY, coupon: S.coupon };
  if (!d.name || !d.hostel || !d.room_no || !d.erp_no) { $("#hk-checkout-msg").textContent = "Fill your name, hostel, room number and ERP number"; return; }
  if (!/^[6-9]\d{9}$/.test(d.phone)) { $("#hk-checkout-msg").textContent = "Enter a valid 10-digit mobile number"; return; }
  b.disabled = true; b.textContent = "Placing…";
  try {
    const o = await api("order_place", d);
    S.user = { ...S.user, phone: d.phone, hostel: d.hostel, room_no: d.room_no, erp_no: d.erp_no }; save(); S.coupon = null;
    await Promise.all([loadCart(), loadProducts()]);
    openModal(`<h2>🎉 Order placed</h2><div class="ord"><p>Order ID: <b>${esc(o.id)}</b></p><p>Total: <b>${inr(o.total)}</b></p><p>Payment: <b>${esc(o.payment)}</b></p><p>Deliver to: <b>${esc(d.hostel)}, Room ${esc(d.room_no)}</b></p><p>We will call you to confirm. Pay on that call.</p></div>
      <button class="btn" style="margin-top:12px" data-act="orders">Track My Order 📦</button>`);
    confetti();
  } catch (e) { $("#hk-checkout-msg").textContent = e.message; b.disabled = false; b.textContent = "Place Order 💖"; }
}
function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cols = ["#E94B2C", "#C93620", "#FFB347", "#252525"], frag = document.createDocumentFragment();
  for (let i = 0; i < 70; i++) {
    const s = document.createElement("i"), x = Math.random() * 100, dur = 1.8 + Math.random() * 1.6;
    s.style.cssText = `position:fixed;top:-12px;left:${x}vw;width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 8}px;background:${cols[i % cols.length]};z-index:500;border-radius:2px;pointer-events:none`;
    s.animate([{ transform: "translateY(0) rotate(0)", opacity: 1 }, { transform: `translate(${(Math.random() - .5) * 200}px,105vh) rotate(${Math.random() * 720}deg)`, opacity: .8 }], { duration: dur * 1000, easing: "cubic-bezier(.3,.6,.5,1)" }).onfinish = () => s.remove();
    frag.appendChild(s);
  }
  document.body.appendChild(frag);
}

/* ---------- orders / wishlist / auth ---------- */
async function openOrders() {
  if (needLogin()) return;
  await run(async () => {
    const list = await api("orders_list");
    const html = list.map((o) => `<div class="ord"><b>${esc(o.id)}</b> · ${esc(new Date(o.created_at).toLocaleDateString("en-IN"))} · ${inr(o.total)}
      <div class="steps">${STEPS.map((_, i) => `<i class="${o.step > i ? "d" : ""}"></i>`).join("")}</div>
      <p class="note">${esc(o.status)}</p>
      ${(o.order_items || []).map((i) => `<p>${esc(i.name)} × ${i.qty}</p>`).join("")}
      ${o.step === 1 ? `<button class="btn2" data-cancel="${esc(o.id)}">Cancel order</button>` : ""}</div>`).join("");
    openModal(`<h2>📦 My Orders</h2>${html || '<p class="empty">No orders yet</p>'}`, true);
  });
}
async function openWish() {
  if (needLogin()) return;
  await run(async () => {
    const list = await api("wishlist_get"); S.wishItems = list; S.wish = new Set(list.map((p) => p.id)); paintNav();
    openModal(`<h2>❤️ Wishlist</h2>${list.map((p) => `<div class="row"><img src="${esc(p.image_url)}" alt=""><div class="grow"><b>${esc(p.name)}</b><br>${inr(p.price)}</div>
      <button class="btn" style="width:auto" data-add="${p.id}">Add</button><button class="x" style="position:static" data-wish="${p.id}" data-reopen aria-label="Remove">🗑</button></div>`).join("") || '<p class="empty">Nothing saved yet</p>'}`);
  });
}
async function toggleWish(id, reopen) {
  if (needLogin()) return;
  await run(async () => { const r = await api("wishlist_toggle", { product_id: id }); r.wished ? S.wish.add(id) : S.wish.delete(id); paintProducts(); if (reopen) openWish(); });
}
let authMode = "login";
function openAuth() {
  if (S.user) {
    openModal(`<h2>Hello, ${esc(S.user.name)} 💖</h2><p class="note">${esc(S.user.email)}</p>
      <button class="btn" data-act="orders">My Orders 📦</button><button class="btn2" id="hk-logout">Logout 🚪</button>`);
    return;
  }
  openModal(`<h2>Welcome to HostelKart 📚</h2><p class="note">Login or create an account to shop</p>
    <div class="tabs"><button data-mode="login" class="${authMode === "login" ? "on" : ""}">Login</button><button data-mode="signup" class="${authMode === "signup" ? "on" : ""}">Sign Up</button></div>
    ${authMode === "signup" ? '<input id="hk-auth-name" placeholder="Your name (optional)" maxlength="60" autocomplete="name">' : ""}
    <input id="hk-auth-email" type="email" placeholder="Email address" maxlength="120" autocomplete="email">
    <input id="hk-auth-pass" type="password" placeholder="Password (6+ characters)" maxlength="72" autocomplete="${authMode === "login" ? "current-password" : "new-password"}">
    <p class="msg" id="hk-auth-msg"></p><button class="btn" id="hk-auth-submit">${authMode === "login" ? "Login ✨" : "Create Account ✨"}</button>`);
}
async function submitAuth() {
  const b = $("#hk-auth-submit"); if (!b || b.disabled) return; b.disabled = true;
  try {
    const d = await raw(authMode === "login" ? "login" : "register", { email: $("#hk-auth-email").value.trim(), password: $("#hk-auth-pass").value, name: $("#hk-auth-name")?.value.trim() });
    S.session = d.session; S.user = d.user; save(); closeModal(); toast("Welcome, " + d.user.name + " 💖");
    await Promise.all([loadCart(), api("wishlist_get").then((l) => { S.wish = new Set(l.map((p) => p.id)); }).catch(() => {})]);
    paintProducts();
  } catch (e) { $("#hk-auth-msg").textContent = e.message; b.disabled = false; }
}
async function logout() { try { await api("logout"); } catch { /* ignore */ } clearAuth(); closeModal(); toast("Logged out"); }

/* ---------- animations / UX ---------- */
function countUp(el) {
  const target = +el.dataset.count, div = +(el.dataset.div || 1), pre = el.dataset.prefix || "", suf = el.dataset.suffix || "", t0 = performance.now(), dur = 1400;
  const fmt = (v) => pre + (div > 1 ? (v / div).toFixed(1) : Math.round(v).toLocaleString("en-IN")) + suf;
  (function tick(now) { const p = Math.min((now - t0) / dur, 1); el.textContent = fmt(target * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); })(t0);
}
function initObservers() {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));
  const so = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { countUp(e.target); so.unobserve(e.target); } }), { threshold: 0.6 });
  document.querySelectorAll("[data-count]").forEach((el) => so.observe(el));
}
function initScroll() {
  const nav = $("#hk-nav"), bar = $("#hk-progress"), top = $("#hk-to-top");
  let ticking = false;
  const update = () => {
    const y = window.scrollY, h = document.documentElement.scrollHeight - innerHeight;
    nav.classList.toggle("scrolled", y > 20); top.classList.toggle("show", y > 600);
    bar.style.width = (h > 0 ? (y / h) * 100 : 0) + "%"; ticking = false;
  };
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  top.onclick = () => scrollTo({ top: 0, behavior: "smooth" });
  update();
}
function initTilt() {
  if (!matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
  const grid = $("#hk-product-grid");
  grid.addEventListener("pointermove", (e) => {
    const c = e.target.closest(".card"); if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty("--ry", ((e.clientX - r.left) / r.width - .5) * 8 + "deg");
    c.style.setProperty("--rx", (-((e.clientY - r.top) / r.height - .5)) * 8 + "deg");
  });
  grid.addEventListener("pointerout", (e) => { const c = e.target.closest(".card"); if (c) { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); } });
}

/* ---------- boot ---------- */
document.addEventListener("DOMContentLoaded", () => {
  applyTheme(getThemePref());
  document.querySelectorAll(".brand-img").forEach((i) => { if (i.complete && i.naturalWidth === 0) i.closest(".logo-badge")?.classList.add("no-img"); });

  $("#hk-modal").addEventListener("click", (e) => { if (e.target.id === "hk-modal" || e.target.closest("[data-close]")) closeModal(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
    if (e.key === "Enter" && (e.target.id === "hk-auth-pass" || e.target.id === "hk-auth-email")) submitAuth();
  });
  $("#hk-burger").onclick = () => { const o = $("#hk-menu").classList.toggle("open"); $("#hk-burger").setAttribute("aria-expanded", String(o)); };

  document.addEventListener("click", (e) => {
    const t = e.target.closest("button,a,img,[data-act],[data-cat],[data-cs],[data-copy],[data-focus]"); if (!t) return;
    const d = t.dataset;
    if (d.themeSet) { try { localStorage.setItem(THEME_KEY, d.themeSet); } catch { /* ignore */ } applyTheme(d.themeSet); return; }
    // stop placeholder links (bare "#" or full URL ending in "#") from jumping/reloading
    if (t.tagName === "A" && t.getAttribute("href")?.endsWith("#")) e.preventDefault();
    if (d.act) {
      const a = { cart: openCart, checkout: openCheckout, orders: openOrders, wish: openWish, login: openAuth }[d.act];
      closeMenu(); a?.();
    }
    else if (d.cs) toast(d.cs + " — coming soon 🚀");
    else if (d.copy) { (navigator.clipboard?.writeText(d.copy) ?? Promise.reject()).then(() => toast("Copied " + d.copy + " ✅"), () => toast("Your code: " + d.copy)); }
    else if (d.focus) { closeMenu(); $("#hk-search-input").scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() => $("#hk-search-input").focus({ preventScroll: true }), 400); }
    else if (d.cat) {
      closeMenu(); S.cat = d.cat; S.search = ""; $("#hk-search-input").value = ""; loadProducts();
      if (t.tagName === "A") { e.preventDefault(); $("#hk-shop").scrollIntoView({ behavior: "smooth" }); }
    }
    else if (d.add) addToCart(+d.add);
    else if (d.wish) { toggleWish(+d.wish, "reopen" in d); t.classList.add("pop"); }
    else if (d.detail) detail(+d.detail);
    else if (d.qty) setQty(+d.qty, +d.v);
    else if (d.cpn) { S.coupon = d.cpn; openCart(); }
    else if (d.cancel) run(async () => { await api("order_cancel", { id: d.cancel }); toast("Order cancelled"); await loadProducts(); openOrders(); });
    else if (d.mode) { authMode = d.mode; openAuth(); }
    else if (t.id === "hk-coupon-apply") { S.coupon = $("#hk-coupon-input").value.trim().toUpperCase() || null; openCart(); }
    else if (t.id === "hk-place-order") placeOrder();
    else if (t.id === "hk-auth-submit") submitAuth();
    else if (t.id === "hk-logout") logout();
  });
  $("#hk-search-form").addEventListener("submit", (e) => { e.preventDefault(); S.search = $("#hk-search-input").value.trim(); loadProducts().then(() => $("#hk-shop").scrollIntoView({ behavior: "smooth" })); });
  $("#hk-sort").onchange = (e) => { S.sort = e.target.value; loadProducts(); };

  initObservers(); initScroll(); initTilt(); paintNav();
  (async () => {
    await loadProducts();
    if (S.session) { await loadCart(); api("wishlist_get").then((l) => { S.wish = new Set(l.map((p) => p.id)); paintProducts(); }).catch(() => {}); }
  })();
});
