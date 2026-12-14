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
const WA_BTN = '<a class="btn2 wa" href="https://wa.me/916378651661" target="_blank" rel="noopener">WhatsApp +91 63786 51661</a>';
const HOSTELS = ["Boys Hostel", "Girls Hostel", "Sri Lanka Hostel"];
const STEPS = ["Placed", "Confirmed", "Packed", "Delivered"];
const FALLBACK = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#f3e7d9"/><text x="200" y="210" font-size="32" font-family="sans-serif" fill="#8a7b6c" text-anchor="middle">HostelKart</text></svg>');
const EMPTY_CART = () => ({ items: [], totals: { subtotal: 0, discount: 0, delivery: 0, total: 0 }, count: 0 });

const $ = (s) => document.querySelector(s);
const esc = (v) =>String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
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
  try { res = await fetch(API_URL, { method: "POST", keepalive: true, headers: h, body: JSON.stringify({ action, ...params }) }); }
  catch { throw Object.assign(new Error("Network error. Check your connection."), { status: 0 }); }
  const j = await res.json().catch(() => ({ ok: false, error: "Bad server response" }));
  if (!j.ok) throw Object.assign(new Error(j.error || "Request failed"), { status: res.status });
  return j.data;
}
let refreshing = null;
async function api(action, params = {}, retry = true) {
  try { return await raw(action, params, S.session?.access_token); }
  catch (e) {
    if (e.status !== 401) throw e;
    if (!retry || !S.session?.refresh_token) { clearAuth(); throw e; }
    try {
      refreshing ||= raw("refresh", { refresh_token: S.session.refresh_token }).then((r) => { S.session = r.session; save(); }).finally(() => { refreshing = null; });
      await refreshing;
    } catch (err) {
      if (err.status >= 400 && err.status < 500) clearAuth();
      throw err;
    }
    return api(action, params, false);
  }
}
function clearAuth() { S.session = S.user = null; S.wish = new Set(); S.cart = EMPTY_CART(); keep("hk_cart", S.cart); save(); paintNav(); paintProducts(); }
const run = async (fn) => { try { return await fn(); } catch (e) { toast(e.message); } };

/* ---------- modal (bottom sheet on phones) ---------- */
let view = "";
function openModal(html, wide) {
  const b = $("#hk-modal-box"); b.className = "box" + (wide ? " wide" : "");
  b.innerHTML = '<button class="x" data-close aria-label="Close">✕</button>' + html;
  if (!$("#hk-modal").classList.contains("open")) history.pushState({ sheet: 1 }, "");
  $("#hk-modal").classList.add("open"); document.body.classList.add("locked"); view = "";
}
function hideModal() { $("#hk-modal").classList.remove("open"); document.body.classList.remove("locked"); view = ""; }
function closeModal() { hideModal(); if (history.state?.sheet) history.back(); }
addEventListener("popstate", hideModal);
const needLogin = () => { if (S.session) return false; toast("Please login first"); openAuth(); return true; };

/* ---------- storage, nav ---------- */
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or blocked */ } };
function paintNav() {
  const n = S.cart.count, total = Number(S.cart.totals.total || 0);
  $("#hk-login-btn").textContent = S.user ? S.user.name.split("")[0] : "Login";
  $("#hk-wish-count").textContent = S.wish.size; $("#hk-wish-badge").textContent = S.wish.size || "";
  $("#hk-cart-count").textContent = n; $("#hk-tab-count").textContent = n || "";
  $("#hk-cart-total").textContent = total.toLocaleString("en-IN");
  $("#hk-cartbar-text").textContent = n ? `${n} item${n > 1 ? "s" : ""} · ${inr(total)}` : "Your cart is empty";
  document.body.classList.toggle("has-cart", n > 0);
}
function closeMenu() { $("#hk-menu").classList.remove("open"); $("#hk-burger").setAttribute("aria-expanded", "false"); }

/* ---------- products: cached, filtered on the device ---------- */
const HEART = '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2"><path d="M12 21S3 15 3 8.8C3 6 5 4 7.6 4c1.8 0 3.400 1 4.400 2.600C13 5 14.600 4 16.400 4 19 4 21 6 21 8.800 21 15 12 21 12 21z"/></svg>';
let ALL = read("hk_products", []);
const find = (id) =>ALL.find((x) => x.id === id) || S.wishItems.find((x) => x.id === id);
function showProducts() {
  const q = S.search.toLowerCase();
  const list = ALL.filter((p) => (S.cat === "all" || p.category === S.cat) && (!q || `${p.name} ${p.category} ${p.description} ${p.tag}`.toLowerCase().includes(q)));
  const sorts = { price_asc: (a, b) => a.price - b.price, price_desc: (a, b) => b.price - a.price, rating: (a, b) => b.rating_avg - a.rating_avg, discount: (a, b) => b.discount_pct - a.discount_pct };
  S.products = sorts[S.sort] ? list.sort(sorts[S.sort]) : list;
  paintProducts();
}
async function loadProducts() {
  if (ALL.length) showProducts(); else $("#hk-product-grid").innerHTML = '<div class="skel"></div>'.repeat(6);
  try { ALL = await raw("products", { limit: 100 }); keep("hk_products", ALL); showProducts(); }
  catch (e) { if (!ALL.length) $("#hk-product-grid").innerHTML = `<p class="empty">${esc(e.message)}</p><button class="btn2" data-retry>Try again</button>`; }
}
const inCart = (id) =>S.cart.items.find((i) => i.product_id === id)?.qty || 0;
const stepper = (id, q) => `<div class="step"><button data-step="${id}" data-v="${q - 1}" aria-label="Decrease">−</button><b>${q}</b><button data-step="${id}" data-v="${q + 1}" aria-label="Increase">+</button></div>`;
function action(p) {
  const q = inCart(p.id);
  return q ? stepper(p.id, q) : `<button class="btn" data-step="${p.id}" data-v="1" ${p.stock < 1 ? "disabled" : ""}>${p.stock < 1 ? "Out of stock" : "Add"}</button>`;
}
const price = (p) => `<span class="price"><b>${inr(p.price)}</b>${p.mrp > p.price ? `<s>${inr(p.mrp)}</s><em>${p.discount_pct}% off</em>` : ""}</span>`;
function card(p, i) {
  return `<article class="card" style="--i:${Math.min(i, 8)}">${p.tag ? `<span class="tag">${esc(p.tag)}</span>` : ""}
    <button class="heart ${S.wish.has(p.id) ? "on" : ""}" data-wish="${p.id}" aria-label="Wishlist">${HEART}</button>
    <div class="imgw"><img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="${i < 4 ? "eager" : "lazy"}" decoding="async" data-detail="${p.id}"></div>
    <div class="in"><h3>${esc(p.name)}</h3>${price(p)}<div data-slot="${p.id}">${action(p)}</div></div></article>`;
}
function paintHome() {
  const home = S.cat === "all" && !S.search;
  $("#hk-extra").hidden = !home;
  $("#hk-deliver").textContent = S.user?.hostel ? `Delivering to ${S.user.hostel}, Room ${S.user.room_no}` : "Delivering to JB Knowledge Park hostels";
  if (!home) return;
  const live = ALL.filter((p) => p.stock > 0), hot = (p) => (p.tag === "Trending" ? 2 : p.tag ? 1 : 0);
  const fill = (id, list) => { $("#" + id).innerHTML = list.slice(0, 8).map((p) => card(p, 9)).join(""); $("#" + id + "-wrap").hidden = !list.length; };
  fill("hk-trending", [...live].sort((a, b) => hot(b) - hot(a) || b.rating_count - a.rating_count));
  fill("hk-deals", live.filter((p) => p.discount_pct >= 15).sort((a, b) => b.discount_pct - a.discount_pct));
  fill("hk-budget", live.filter((p) => p.price <= 99));
}
function initHome() {
  const box = $("#hk-slider"), dots = [...$("#hk-dots").children], input = $("#hk-search-input");
  const at = () => Math.round(box.scrollLeft / (box.firstElementChild.offsetWidth + 10));
  box.addEventListener("scroll", () => dots.forEach((d, i) => d.classList.toggle("on", i === at())), { passive: true });
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let touched = 0, word = 0;
  box.addEventListener("touchstart", () => { touched = Date.now(); }, { passive: true });
  setInterval(() => {
    if (document.hidden) return;
    if (Date.now() - touched > 8000 && box.scrollTo) box.scrollTo({ left: ((at() + 1) % dots.length) * (box.firstElementChild.offsetWidth + 10), behavior: "smooth" });
    const words = ["noodles", "soap", "charger", "notebook", "bedsheet", "earphones"];
    input.placeholder = `Search "${words[word++ % words.length]}"`;
  }, 3500);
}
function paintProducts() {
  paintHome();
  $("#hk-product-grid").innerHTML = S.products.length ? S.products.map(card).join("") : '<p class="empty">No products found</p>';
  $("#hk-product-count").textContent = S.products.length + " products";
  $("#hk-categories").innerHTML = CATS.map((c) => `<button class="${c === S.cat ? "on" : ""}" data-cat="${c}">${c === "all" ? "All" : c}</button>`).join("");
  paintNav();
}
function detail(id) {
  const p = find(id); if (!p) return;
  openModal(`<img class="hero-img" src="${esc(p.image_url)}" alt="${esc(p.name)}"><h2>${esc(p.name)}</h2>${price(p)}
    <p class="note">${esc(p.description)}</p><p class="note">${p.stock < 1 ? "Out of stock" : p.stock < 10 ? "Only " + p.stock + " left" : "In stock"}</p>
    <div data-slot="${p.id}">${action(p)}</div>
    <div class="two"><button class="btn2 heart-btn" data-wish="${p.id}">Save / unsave</button><button class="btn2" data-share="${p.id}">Share</button></div>
    <h3>Similar items</h3><div class="rail">${ALL.filter((x) => x.category === p.category && x.id !== p.id).slice(0, 6).map((x) => card(x, 9)).join("")}</div>`);
  $("#hk-modal-box").scrollTop = 0;
}

/* ---------- cart: updates on screen first, saves in the background ---------- */
let chain = Promise.resolve(), pending = 0, coupons = [];
function paintCart() {
  keep("hk_cart", S.cart); paintNav();
  document.querySelectorAll("[data-slot]").forEach((el) => { const p = find(+el.dataset.slot); if (p) el.innerHTML = action(p); });
  if (view === "cart") renderCart();
}
function adopt(c) { if (!S.session) return; S.cart = c; S.coupon = c.coupon; paintCart(); }
async function loadCart() {
  if (!S.session) return paintNav();
  try { const c = await api("cart_get", { coupon: S.coupon }); if (!pending) adopt(c); } catch { /* keep the cached cart */ }
}
function setQty(id, qty) {
  if (needLogin()) return;
  const items = S.cart.items, i = items.findIndex((x) => x.product_id === id), p = find(id) || items[i];
  if (!p) return;
  qty = Math.max(0, Math.min(qty, p.stock, 10));
  if (!qty) { if (i >= 0) items.splice(i, 1); }
  else if (i >= 0) items[i].qty = qty;
  else items.push({ product_id: id, name: p.name, image_url: p.image_url, price: p.price, stock: p.stock, qty });
  const subtotal = items.reduce((n, x) => n + x.price * x.qty, 0), delivery = subtotal && subtotal < 299 ? 40 : 0;
  S.cart = { items, coupon: S.coupon, count: items.reduce((n, x) => n + x.qty, 0), totals: { subtotal, discount: 0, delivery, total: subtotal + delivery } };
  navigator.vibrate?.(10); paintCart(); pending++;
  chain = chain.then(async () => {
    try { const c = await api("cart_set", { product_id: id, qty, coupon: S.coupon }); pending--; if (!pending) adopt(c); }
    catch (e) { pending--; toast(e.message); if (!pending) await loadCart(); }
  });
}
function renderCart() {
  const c = S.cart, t = c.totals, box = $("#hk-modal-box"), y = box.scrollTop;
  const rows = c.items.map((i) => `<div class="row"><img src="${esc(i.image_url)}" alt=""><div class="grow"><b>${esc(i.name)}</b><br>${inr(i.price)}</div>${stepper(i.product_id, i.qty)}</div>`).join("");
  openModal(`<h2>Your cart</h2>${rows || '<p class="empty">Your cart is empty</p><button class="btn" data-close>Start shopping</button>'}
    ${c.items.length ? `<div class="cpn"><input id="hk-coupon-input" placeholder="Coupon code" maxlength="30" value="${esc(S.coupon || "")}"><button class="btn2" id="hk-coupon-apply">Apply</button></div>
    ${c.coupon_error ? `<p class="msg">${esc(c.coupon_error)}</p>` : ""}
    <div class="chips">${coupons.map((k) => `<button data-cpn="${esc(k.code)}">${esc(k.code)}</button>`).join("")}</div>
    <div class="sum"><span>Subtotal</span><b>${inr(t.subtotal)}</b></div>
    ${t.discount ? `<div class="sum"><span>Discount</span><b style="color:var(--ok)">-${inr(t.discount)}</b></div>` : ""}
    <div class="sum"><span>Delivery</span><b>${t.delivery ? inr(t.delivery) : "Free"}</b></div>
    <div class="sum t"><span>Total</span><b>${inr(t.total)}</b></div>
    <button class="btn sticky" data-act="checkout">Checkout</button>` : ""}`);
  view = "cart"; box.scrollTop = y;
}
async function openCart() {
  if (needLogin()) return;
  renderCart();
  if (!coupons.length) raw("coupons", {}).then((k) => { coupons = k; if (view === "cart") renderCart(); }).catch(() => {});
  await chain; await loadCart();
}

/* ---------- checkout ---------- */
async function openCheckout() {
  if (needLogin()) return;
  await chain;
  if (!S.cart.items.length) { toast("Your cart is empty"); return; }
  const u = S.user || {};
  openModal(`<h2>Checkout</h2><p class="note">Enter delivery details</p>
    <input id="hk-checkout-name" placeholder="Full name" value="${esc(u.name)}" maxlength="80" autocomplete="name">
    <input id="hk-checkout-phone" placeholder="10-digit mobile number" value="${esc(u.phone)}" maxlength="10" inputmode="numeric" autocomplete="tel">
    <select id="checkout-hostel" aria-label="Hostel"><option value="">Select your hostel</option>${HOSTELS.map((h) => `<option ${u.hostel === h ? "selected" : ""}>${h}</option>`).join("")}</select>
    <input id="checkout-room" placeholder="Room number" value="${esc(u.room_no)}" maxlength="10">
    <input id="checkout-erp" placeholder="ERP number" value="${esc(u.erp_no)}" maxlength="20">
    <select id="checkout-pay" aria-label="Payment"><option>${PAY}</option></select>
    <div class="sum t"><span>Payable</span><b>${inr(S.cart.totals.total)}</b></div>
    <p class="note">No returns once a product is delivered.</p><p class="msg" id="hk-checkout-msg"></p><button class="btn" id="hk-place-order">Place Order</button>`);
}
async function placeOrder() {
  const b = $("#hk-place-order"), v = (id) =>$(id).value.trim();
  const d = { name: v("#hk-checkout-name"), phone: v("#hk-checkout-phone"), hostel: v("#checkout-hostel"), room_no: v("#checkout-room"), erp_no: v("#checkout-erp"), payment: PAY, coupon: S.coupon };
  if (!d.name || !d.hostel || !d.room_no || !d.erp_no) { $("#hk-checkout-msg").textContent = "Fill your name, hostel, room number and ERP number"; return; }
  if (!/^[6-9]\d{9}$/.test(d.phone)) { $("#hk-checkout-msg").textContent = "Enter a valid 10-digit mobile number"; return; }
  b.disabled = true; b.textContent = "Placing…";
  try {
    await chain;
    const o = await api("order_place", d);
    S.user = { ...S.user, phone: d.phone, hostel: d.hostel, room_no: d.room_no, erp_no: d.erp_no }; save(); S.coupon = null;
    S.cart = EMPTY_CART(); paintCart(); loadProducts();
    openModal(`<h2>Order placed</h2><div class="ord"><p>Order ID: <b>${esc(o.id)}</b></p><p>Total: <b>${inr(o.total)}</b></p><p>Payment: <b>${esc(o.payment)}</b></p><p>Deliver to: <b>${esc(d.hostel)}, Room ${esc(d.room_no)}</b></p><p>We will call you to confirm. Pay on that call.</p></div>
      <button class="btn" style="margin-top:12px" data-act="orders">Track My Order</button>`);
  } catch (e) { $("#hk-checkout-msg").textContent = e.message; b.disabled = false; b.textContent = "Place Order "; }
}
/* ---------- orders / wishlist / auth ---------- */
let lastOrders = [];
function orderAgain(id) {
  const items = lastOrders.find((o) => o.id === id)?.order_items || [];
  let missed = 0;
  items.forEach((i) => { const p = ALL.find((x) => x.name === i.name && x.stock > 0); p ? setQty(p.id, i.qty) : missed++; });
  openCart(); if (missed) toast(missed + " item(s) no longer available");
}
async function openOrders() {
  if (needLogin()) return;
  openModal('<h2>My orders</h2><p class="note">Loading…</p>', true);
  await run(async () => {
    const list = await api("orders_list"); lastOrders = list;
    const html = list.map((o) => `<div class="ord"><b>${esc(o.id)}</b> · ${esc(new Date(o.created_at).toLocaleDateString("en-IN"))} · ${inr(o.total)}
      <div class="steps">${STEPS.map((_, i) => `<i class="${o.step > i ? "d" : ""}"></i>`).join("")}</div>
      <p class="note">${esc(o.status)}</p>
      ${(o.order_items || []).map((i) => `<p>${esc(i.name)} × ${i.qty}</p>`).join("")}
      <button class="btn2" data-again="${esc(o.id)}">Order again</button>
      ${o.step === 1 ? `<button class="btn2" data-cancel="${esc(o.id)}">Cancel order</button>` : ""}</div>`).join("");
    openModal(`<h2>My Orders</h2>${html || '<p class="empty">No orders yet</p>'}${WA_BTN}`, true);
  });
}
function renderWish() {
  const list = [...S.wish].map(find).filter(Boolean);
  openModal(`<h2>Wishlist (${list.length})</h2>${list.map((p) => `<div class="row"><img src="${esc(p.image_url)}" alt="" data-detail="${p.id}"><div class="grow"><b>${esc(p.name)}</b><br>${inr(p.price)}<br><button class="link" data-wish="${p.id}">Remove</button></div><div class="slot" data-slot="${p.id}">${action(p)}</div></div>`).join("") || '<p class="empty">Tap the heart on any product to save it here.</p><button class="btn" data-close>Browse products</button>'}`);
  view = "wish";
}
async function openWish() {
  if (needLogin()) return;
  renderWish();
  try { S.wishItems = await api("wishlist_get"); S.wish = new Set(S.wishItems.map((p) => p.id)); paintNav(); if (view === "wish") renderWish(); } catch (e) { toast(e.message); }
}
async function toggleWish(id) {
  if (needLogin()) return;
  const flip = () => {
    S.wish.has(id) ? S.wish.delete(id) : S.wish.add(id); paintProducts();
    document.querySelectorAll(`.heart[data-wish="${id}"]`).forEach((b) => b.classList.toggle("on", S.wish.has(id)));
    if (view === "wish") renderWish();
  };
  flip(); toast(S.wish.has(id) ? "Saved to wishlist" : "Removed from wishlist");
  try { await api("wishlist_toggle", { product_id: id }); } catch (e) { flip(); toast(e.message); }
}
let authMode = "login";
function openAuth() {
  if (S.user) {
    openModal(`<h2>Hello, ${esc(S.user.name)}</h2><p class="note">${esc(S.user.email)}</p>
      <button class="btn2" data-act="orders">My orders</button><button class="btn2" data-act="wish">Wishlist (${S.wish.size})</button><button class="btn2" data-act="cart">Cart (${S.cart.count})</button><button class="btn2" data-jump="#hk-offers">Offers and coupons</button><button class="btn2" data-policy>Return policy</button>${WA_BTN}<button class="btn2" id="hk-logout">Logout</button>`);
    return;
  }
  openModal(`<h2>Welcome to HostelKart</h2><p class="note">Login or create an account to shop</p>
    <div class="tabs"><button data-mode="login" class="${authMode === "login" ? "on" : ""}">Login</button><button data-mode="signup" class="${authMode === "signup" ? "on" : ""}">Sign Up</button></div>
    ${authMode === "signup" ? '<input id="hk-auth-name" placeholder="Your name (optional)" maxlength="60" autocomplete="name">' : ""}
    <input id="hk-auth-email" type="email" placeholder="Email address" maxlength="120" autocomplete="email">
    <input id="hk-auth-pass" type="password" placeholder="Password (6+ characters)" maxlength="72" autocomplete="${authMode === "login" ? "current-password" : "new-password"}">
    <p class="msg" id="hk-auth-msg"></p><button class="btn" id="hk-auth-submit">${authMode === "login" ? "Login " : "Create Account "}</button>`);
}
async function submitAuth() {
  const b = $("#hk-auth-submit"); if (!b || b.disabled) return; b.disabled = true; b.textContent = "Please wait…";
  try {
    const d = await raw(authMode === "login" ? "login" : "register", { email: $("#hk-auth-email").value.trim(), password: $("#hk-auth-pass").value, name: $("#hk-auth-name")?.value.trim() });
    S.session = d.session; S.user = d.user; save(); closeModal(); toast("Welcome, " + d.user.name + "");
    loadCart(); loadWish();
  } catch (e) { $("#hk-auth-msg").textContent = e.message; b.disabled = false; b.textContent = "Try again"; }
}
function loadWish() { api("wishlist_get").then((l) => { S.wishItems = l; S.wish = new Set(l.map((p) => p.id)); paintProducts(); }).catch(() => {}); }
function logout() { api("logout").catch(() => {}); clearAuth(); closeModal(); toast("Logged out"); }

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
    const t = e.target.closest("button,a,img,[data-policy],[data-tab],[data-jump],[data-act],[data-cat],[data-cs],[data-copy],[data-focus]"); if (!t) return;
    const d = t.dataset;
    if (d.themeSet) { try { localStorage.setItem(THEME_KEY, d.themeSet); } catch { /* ignore */ } applyTheme(d.themeSet); return; }
    // stop placeholder links (bare "#" or full URL ending in "#") from jumping/reloading
    if (t.tagName === "A" && t.getAttribute("href")?.endsWith("#")) e.preventDefault();
    if (d.act) {
      const a = { cart: openCart, checkout: openCheckout, orders: openOrders, wish: openWish, login: openAuth }[d.act];
      closeMenu(); a?.();
    }
    else if (d.cs) toast(d.cs + " — coming soon");
    else if (d.copy) { (navigator.clipboard?.writeText(d.copy) ?? Promise.reject()).then(() => toast("Copied " + d.copy + ""), () => toast("Your code: " + d.copy)); }
    else if (d.focus) { closeMenu(); $("#hk-search-input").scrollIntoView({ block: "center", behavior: "smooth" }); setTimeout(() =>$("#hk-search-input").focus({ preventScroll: true }), 400); }
    else if (d.cat) {
      closeMenu(); S.cat = d.cat; S.search = ""; $("#hk-search-input").value = ""; showProducts();
      if (t.tagName === "A") { e.preventDefault(); $("#hk-shop").scrollIntoView({ behavior: "smooth" }); }
    }
    else if (d.step) setQty(+d.step, +d.v);
    else if (d.add) setQty(+d.add, inCart(+d.add) + 1);
    else if ("retry" in d) loadProducts();
    else if ("policy" in d) openModal(`<h2>Returns</h2><p>No returns once a product is delivered.</p><p class="note">Please check your items when you receive them.</p>${WA_BTN}`);
    else if (d.again) orderAgain(d.again);
    else if (d.jump) { closeModal(); setTimeout(() => $(d.jump).scrollIntoView({ behavior: "smooth" }), 150); }
    else if (d.share) { const p = find(+d.share), data = { title: p.name, text: `${p.name} for ${inr(p.price)} on HostelKart`, url: location.origin }; navigator.share ? navigator.share(data).catch(() => {}) : navigator.clipboard?.writeText(`${data.text} ${data.url}`).then(() => toast("Link copied")); }
    else if (d.rail) $("#" + d.rail).scrollBy({ left: +d.v * 660, behavior: "smooth" });
    else if (d.tab) { closeModal(); S.cat = "all"; S.search = ""; $("#hk-search-input").value = ""; showProducts(); scrollTo({ top: 0, behavior: "smooth" }); }
    else if (d.wish) { toggleWish(+d.wish, "reopen" in d); t.classList.add("pop"); }
    else if (d.detail) detail(+d.detail);
    else if (d.cpn) { S.coupon = d.cpn; loadCart(); }
    else if (d.cancel) run(async () => { await api("order_cancel", { id: d.cancel }); toast("Order cancelled"); await loadProducts(); openOrders(); });
    else if (d.mode) { authMode = d.mode; openAuth(); }
    else if (t.id === "hk-coupon-apply") { S.coupon = $("#hk-coupon-input").value.trim().toUpperCase() || null; loadCart(); }
    else if (t.id === "hk-place-order") placeOrder();
    else if (t.id === "hk-auth-submit") submitAuth();
    else if (t.id === "hk-logout") logout();
  });
  const toShop = () =>$("#hk-shop").scrollIntoView({ behavior: "smooth" });
  $("#hk-search-form").addEventListener("submit", (e) => { e.preventDefault(); $("#hk-search-input").blur(); toShop(); });
  $("#hk-search-input").addEventListener("input", (e) => { S.search = e.target.value.trim(); S.cat = "all"; showProducts(); });
  $("#hk-sort").onchange = (e) => { S.sort = e.target.value; showProducts(); };

  initScroll(); initHome();
  history.scrollRestoration = "manual";
  const sheet = $("#hk-modal-box"); let y0 = null;
  sheet.addEventListener("touchstart", (e) => { y0 = sheet.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  sheet.addEventListener("touchend", (e) => { if (y0 !== null && e.changedTouches[0].clientY - y0 > 110) closeModal(); }, { passive: true });
  addEventListener("offline", () => toast("You are offline")); addEventListener("online", () => { toast("Back online"); loadProducts(); loadCart(); });
  document.addEventListener("keydown", (e) => { if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); $("#hk-search-input").focus(); } });
  if (S.session) S.cart = read("hk_cart", S.cart);
  paintNav(); loadProducts();
  if (S.session) { loadCart(); loadWish(); }
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
});
