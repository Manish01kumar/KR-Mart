/* =========================================================
   KR MART — FRONTEND JS (CONNECTED TO NODE.JS BACKEND)
   Auto-switches API URL between Web (Render/localhost:3000)
   and Capacitor Android APK (https://kr-mart-app.onrender.com)
   ========================================================= */

"use strict";

const LIVE_API_URL = "https://kr-mart-app.onrender.com";
const IS_NATIVE_APP =
  Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ||
  window.location.protocol === "capacitor:" ||
  window.location.protocol === "file:" ||
  (window.location.hostname === "localhost" && window.location.port === "");

const API_BASE_URL = (IS_NATIVE_APP ? LIVE_API_URL : "").replace(/\/+$/, "");
window.KR_API_BASE = API_BASE_URL;

function apiUrl(endpoint) {
  return `${API_BASE_URL}${endpoint}`;
}

const STORE_CONFIG = {
  name: "KR Mart",
  phone: "+91 93349 42768",
  freeDeliveryMin: 500,
  deliveryFee: 25,
  orderPrefix: "KR",
  cartStorageKey: "kr_cart",
  ordersStorageKey: "kr_orders",
  productsApi: "/api/products",
  ordersApi: "/api/orders",
  statusesApi: "/api/orders/statuses",
  requestTimeoutMs: 45000,
};

const DEFAULT_CATEGORY_ORDER = [
  "Atta & Rice",
  "Dal & Pulses",
  "Oil & Ghee",
  "Masala & Staples",
  "Tea & Snacks",
  "Dairy",
  "Home Care",
];

/* Instant fallback while server wakes up — synced with server.js DEFAULT_PRODUCTS */
const DEFAULT_PRODUCTS = [
  { id: "atta-5kg", name: "Chakki Fresh Atta", category: "Atta & Rice", packSize: "5 kg", price: 235, image: "images/atta-5kg.png", tint: "#F2ECE0" },
  { id: "basmati-rice-1kg", name: "Basmati Rice", category: "Atta & Rice", packSize: "1 kg", price: 115, image: "images/basmati-rice-1kg.png", tint: "#EFECE4" },
  { id: "toor-dal-1kg", name: "Arhar / Toor Dal", category: "Dal & Pulses", packSize: "1 kg", price: 155, image: "images/toor-dal-1kg.png", tint: "#F4ECDC" },
  { id: "moong-dal-1kg", name: "Moong Dal Dhuli", category: "Dal & Pulses", packSize: "1 kg", price: 128, image: "images/moong-dal-1kg.png", tint: "#F3EEDB" },
  { id: "mustard-oil-1l", name: "Mustard Oil", category: "Oil & Ghee", packSize: "1 L", price: 165, image: "images/mustard-oil-1l.png", tint: "#F2E9D5" },
  { id: "desi-ghee-500ml", name: "Desi Ghee", category: "Oil & Ghee", packSize: "500 ml", price: 320, image: "images/desi-ghee-500ml.png", tint: "#F5ECE0" },
  { id: "iodised-salt-1kg", name: "Iodised Salt", category: "Masala & Staples", packSize: "1 kg", price: 28, image: "images/iodised-salt-1kg.png", tint: "#EAECE8" },
  { id: "sugar-1kg", name: "Sugar", category: "Masala & Staples", packSize: "1 kg", price: 46, image: "images/sugar-1kg.png", tint: "#EFEDE8" },
  { id: "haldi-powder-200g", name: "Haldi Powder", category: "Masala & Staples", packSize: "200 g", price: 64, image: "images/haldi-powder-200g.png", tint: "#F6EDD6" },
  { id: "lal-mirch-200g", name: "Lal Mirch Powder", category: "Masala & Staples", packSize: "200 g", price: 78, image: "images/lal-mirch-200g.png", tint: "#F4E5DF" },
  { id: "assam-tea-250g", name: "Assam Leaf Tea", category: "Tea & Snacks", packSize: "250 g", price: 145, image: "images/assam-tea-250g.png", tint: "#EAE6DF" },
  { id: "parle-g-pack", name: "Parle-G", category: "Tea & Snacks", packSize: "Family Pack", price: 45, image: "images/parle-g-pack.png", tint: "#F3EAE0" },
  { id: "instant-noodles-4pack", name: "Instant Noodles", category: "Tea & Snacks", packSize: "4-Pack", price: 58, image: "images/instant-noodles-4pack.png", tint: "#F2E9DB" },
  { id: "salted-butter-100g", name: "Salted Butter", category: "Dairy", packSize: "100 g", price: 58, image: "images/salted-butter-100g.png", tint: "#F4EFE1" },
  { id: "detergent-powder-1kg", name: "Detergent Powder", category: "Home Care", packSize: "1 kg", price: 95, image: "images/detergent-powder-1kg.png", tint: "#E7EEEB" },
  { id: "dishwash-bar-3pack", name: "Dishwash Bar", category: "Home Care", packSize: "3-Pack", price: 52, image: "images/dishwash-bar-3pack.png", tint: "#E9EFEA" },
];

let PRODUCTS = [...DEFAULT_PRODUCTS];
let activeCategory = "All";
let searchQuery = "";
let cart = loadCart();
let lastFocusedElement = null;
let isSubmittingOrder = false;

const dom = {
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  categoryBar: document.getElementById("categoryBar"),
  productGrid: document.getElementById("productGrid"),
  catalogCount: document.getElementById("catalogCount"),
  emptyState: document.getElementById("emptyState"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  currentYear: document.getElementById("currentYear"),

  cartBtn: document.getElementById("cartBtn"),
  cartCount: document.getElementById("cartCount"),
  recentOrdersBtn: document.getElementById("recentOrdersBtn"),
  footerOrdersBtn: document.getElementById("footerOrdersBtn"),

  cartOverlay: document.getElementById("cartOverlay"),
  cartDrawer: document.getElementById("cartDrawer"),
  closeCartBtn: document.getElementById("closeCartBtn"),
  cartDrawerCount: document.getElementById("cartDrawerCount"),
  cartItemsContainer: document.getElementById("cartItemsContainer"),
  deliveryHint: document.getElementById("deliveryHint"),
  cartSubtotal: document.getElementById("cartSubtotal"),
  cartDeliveryFee: document.getElementById("cartDeliveryFee"),
  cartTotal: document.getElementById("cartTotal"),
  proceedCheckoutBtn: document.getElementById("proceedCheckoutBtn"),

  ordersOverlay: document.getElementById("ordersOverlay"),
  ordersDrawer: document.getElementById("ordersDrawer"),
  closeOrdersBtn: document.getElementById("closeOrdersBtn"),
  ordersListContainer: document.getElementById("ordersListContainer"),
  ordersFooter: document.getElementById("ordersFooter"),
  clearHistoryTrigger: document.getElementById("clearHistoryTrigger"),
  clearConfirmBox: document.getElementById("clearConfirmBox"),
  cancelClearBtn: document.getElementById("cancelClearBtn"),
  confirmClearBtn: document.getElementById("confirmClearBtn"),

  checkoutModal: document.getElementById("checkoutModal"),
  checkoutFormView: document.getElementById("checkoutFormView"),
  closeCheckoutBtn: document.getElementById("closeCheckoutBtn"),
  checkoutForm: document.getElementById("checkoutForm"),
  custName: document.getElementById("custName"),
  custPhone: document.getElementById("custPhone"),
  custEmail: document.getElementById("custEmail"),
  custAddress: document.getElementById("custAddress"),
  custLandmark: document.getElementById("custLandmark"),
  custNote: document.getElementById("custNote"),
  errName: document.getElementById("errName"),
  errPhone: document.getElementById("errPhone"),
  errEmail: document.getElementById("errEmail"),
  errAddress: document.getElementById("errAddress"),
  orderSubmitError: document.getElementById("orderSubmitError"),
  placeOrderBtn: document.getElementById("placeOrderBtn"),
  backToCartBtn: document.getElementById("backToCartBtn"),
  checkoutSummaryItems: document.getElementById("checkoutSummaryItems"),
  checkoutSubtotal: document.getElementById("checkoutSubtotal"),
  checkoutDeliveryFee: document.getElementById("checkoutDeliveryFee"),
  checkoutTotal: document.getElementById("checkoutTotal"),

  receiptView: document.getElementById("receiptView"),
  receiptMeta: document.getElementById("receiptMeta"),
  receiptCustomer: document.getElementById("receiptCustomer"),
  receiptItemsBody: document.getElementById("receiptItemsBody"),
  receiptSubtotal: document.getElementById("receiptSubtotal"),
  receiptDeliveryFee: document.getElementById("receiptDeliveryFee"),
  receiptTotal: document.getElementById("receiptTotal"),
  printReceiptBtn: document.getElementById("printReceiptBtn"),
  continueShoppingBtn: document.getElementById("continueShoppingBtn"),
};

function formatINR(value) {
  return `₹${Number(value).toLocaleString("en-IN")}`;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = String(text ?? "");
  return div.innerHTML;
}

function resolveProductImage(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (/^https?:\/\//i.test(val)) return val;
  return val.replace(/^\/+/, "");
}

function getProductById(id) {
  return PRODUCTS.find((item) => item.id === id) || null;
}

function getCategories() {
  const present = new Set(PRODUCTS.map((p) => p.category));
  const ordered = DEFAULT_CATEGORY_ORDER.filter((c) => present.has(c));
  const extras = Array.from(present).filter((c) => !DEFAULT_CATEGORY_ORDER.includes(c)).sort();
  return ["All", ...ordered, ...extras];
}

function loadCart() {
  try {
    const raw = localStorage.getItem(STORE_CONFIG.cartStorageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const clean = {};
    Object.entries(parsed).forEach(([id, qty]) => {
      const n = Math.floor(Number(qty));
      if (Number.isFinite(n) && n > 0) {
        clean[id] = n;
      }
    });
    return clean;
  } catch {
    return {};
  }
}

function saveCart() {
  try {
    localStorage.setItem(STORE_CONFIG.cartStorageKey, JSON.stringify(cart));
  } catch {
    // Ignore storage errors safely
  }
}

function loadOrders() {
  try {
    const raw = localStorage.getItem(STORE_CONFIG.ordersStorageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOrders(orders) {
  try {
    localStorage.setItem(STORE_CONFIG.ordersStorageKey, JSON.stringify(orders));
  } catch {
    // Ignore storage errors safely
  }
}

function getCartDetails() {
  const items = [];
  let itemCount = 0;
  let subtotal = 0;

  Object.entries(cart).forEach(([id, qty]) => {
    const product = getProductById(id);
    if (!product || qty <= 0) return;
    const lineTotal = product.price * qty;
    items.push({
      id: product.id,
      name: product.name,
      packSize: product.packSize,
      price: product.price,
      qty,
      lineTotal,
    });
    itemCount += qty;
    subtotal += lineTotal;
  });

  // Free delivery on orders of ₹500 or more (₹25 below ₹500)
  const deliveryFee =
    itemCount === 0
      ? 0
      : subtotal >= STORE_CONFIG.freeDeliveryMin
        ? 0
        : STORE_CONFIG.deliveryFee;

  return {
    items,
    itemCount,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
  };
}

function updateBodyScrollLock() {
  const anyOpen =
    !dom.cartDrawer.hidden ||
    !dom.ordersDrawer.hidden ||
    !dom.checkoutModal.hidden;
  document.body.classList.toggle("no-scroll", anyOpen);
}

function setOrderSubmitError(message) {
  if (!dom.orderSubmitError) return;
  dom.orderSubmitError.textContent = message || "";
}

async function loadProductsFromServer() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), STORE_CONFIG.requestTimeoutMs);
    const res = await fetch(apiUrl(STORE_CONFIG.productsApi), { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return;

    const data = await res.json();
    if (!data || !data.ok || !Array.isArray(data.products) || data.products.length === 0) return;

    PRODUCTS = data.products;
    let cartChanged = false;
    Object.keys(cart).forEach((id) => {
      if (!getProductById(id)) {
        delete cart[id];
        cartChanged = true;
      }
    });
    if (cartChanged) saveCart();

    if (!getCategories().includes(activeCategory)) {
      activeCategory = "All";
    }

    renderCategories();
    renderProducts();
    renderCartUI();
  } catch {
    // Keep DEFAULT_PRODUCTS visible if server is asleep or offline
  }
}

function renderCategories() {
  const categories = getCategories();
  dom.categoryBar.innerHTML = "";
  categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "category-pill" + (cat === activeCategory ? " is-active" : "");
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(cat === activeCategory));
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      activeCategory = cat;
      renderCategories();
      renderProducts();
    });
    dom.categoryBar.appendChild(btn);
  });
}

function getFilteredProducts() {
  const q = searchQuery.trim().toLowerCase();
  return PRODUCTS.filter((product) => {
    const matchesCat = activeCategory === "All" || product.category === activeCategory;
    const matchesSearch =
      !q ||
      product.name.toLowerCase().includes(q) ||
      product.category.toLowerCase().includes(q) ||
      product.packSize.toLowerCase().includes(q);
    return matchesCat && matchSearchCheck(matchesSearch);
  });
}

function matchSearchCheck(v) {
  return Boolean(v);
}

function createQuantityControl(productId, qty, extraClass = "") {
  const stepper = document.createElement("div");
  stepper.className = extraClass ? `stepper ${extraClass}` : "stepper";

  const decBtn = document.createElement("button");
  decBtn.type = "button";
  decBtn.className = "stepper-btn";
  decBtn.textContent = "−";
  decBtn.setAttribute("aria-label", `Decrease quantity of ${getProductById(productId)?.name || "item"}`);
  decBtn.addEventListener("click", () => updateCartQty(productId, -1));

  const qtySpan = document.createElement("span");
  qtySpan.className = "stepper-qty";
  qtySpan.textContent = String(qty);

  const incBtn = document.createElement("button");
  incBtn.type = "button";
  incBtn.className = "stepper-btn";
  incBtn.textContent = "+";
  incBtn.setAttribute("aria-label", `Increase quantity of ${getProductById(productId)?.name || "item"}`);
  incBtn.addEventListener("click", () => updateCartQty(productId, 1));

  stepper.append(decBtn, qtySpan, incBtn);
  return stepper;
}

function renderProducts() {
  const filtered = getFilteredProducts();
  dom.catalogCount.textContent = `${filtered.length} ${filtered.length === 1 ? "item" : "items"}`;
  dom.productGrid.innerHTML = "";

  if (filtered.length === 0) {
    dom.emptyState.hidden = false;
    return;
  }

  dom.emptyState.hidden = true;

  filtered.forEach((product) => {
    const qty = cart[product.id] || 0;

    const card = document.createElement("article");
    card.className = "product-card";
    card.dataset.productId = product.id;

    const media = document.createElement("div");
    media.className = "product-media";
    media.style.backgroundColor = product.tint || "#F2ECE0";

    const fallback = document.createElement("div");
    fallback.className = "product-fallback";
    fallback.innerHTML = `
      <span class="fallback-cat">${escapeHtml(product.category)}</span>
      <span class="fallback-title">${escapeHtml(product.name)}</span>
      <span class="fallback-pack">${escapeHtml(product.packSize)}</span>
    `;

    const imgSrc = resolveProductImage(product.image);
    if (imgSrc) {
      fallback.hidden = true;
      const img = document.createElement("img");
      img.className = "product-img";
      img.loading = "lazy";
      img.alt = `${product.name} ${product.packSize}`;
      img.onerror = () => {
        img.style.display = "none";
        fallback.hidden = false;
      };
      img.src = imgSrc;
      media.append(img, fallback);
    } else {
      media.appendChild(fallback);
    }

    const body = document.createElement("div");
    body.className = "product-body";

    const meta = document.createElement("div");
    meta.className = "product-meta";
    meta.innerHTML = `
      <h3 class="product-name">${escapeHtml(product.name)}</h3>
      <p class="product-pack">${escapeHtml(product.packSize)}</p>
    `;

    const footer = document.createElement("div");
    footer.className = "product-footer";

    const price = document.createElement("p");
    price.className = "product-price";
    price.textContent = formatINR(product.price);

    const actionSlot = document.createElement("div");
    actionSlot.className = "product-action-slot";
    if (qty > 0) {
      actionSlot.appendChild(createQuantityControl(product.id, qty));
    } else {
      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "add-btn";
      addBtn.textContent = "+ Add";
      addBtn.setAttribute("aria-label", `Add ${product.name} to cart`);
      addBtn.addEventListener("click", () => updateCartQty(product.id, 1));
      actionSlot.appendChild(addBtn);
    }

    footer.append(price, actionSlot);
    body.append(meta, footer);
    card.append(media, body);
    dom.productGrid.appendChild(card);
  });
}

function syncProductCardAction(productId) {
  const card = dom.productGrid.querySelector(`[data-product-id="${CSS.escape(productId)}"]`);
  if (!card) return;
  const actionSlot = card.querySelector(".product-action-slot");
  if (!actionSlot) return;

  const qty = cart[productId] || 0;
  actionSlot.innerHTML = "";
  if (qty > 0) {
    actionSlot.appendChild(createQuantityControl(productId, qty));
  } else {
    const product = getProductById(productId);
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "add-btn";
    addBtn.textContent = "+ Add";
    addBtn.setAttribute("aria-label", `Add ${product ? product.name : "item"} to cart`);
    addBtn.addEventListener("click", () => updateCartQty(productId, 1));
    actionSlot.appendChild(addBtn);
  }
}

function updateCartQty(productId, delta) {
  const current = cart[productId] || 0;
  const next = current + delta;

  if (next <= 0) {
    delete cart[productId];
  } else {
    cart[productId] = next;
  }

  saveCart();
  syncProductCardAction(productId);
  renderCartUI();

  if (!dom.checkoutModal.hidden && !dom.checkoutFormView.hidden) {
    renderCheckoutSummary();
  }
}

function removeFromCart(productId) {
  if (!(productId in cart)) return;
  delete cart[productId];
  saveCart();
  syncProductCardAction(productId);
  renderCartUI();
}

function renderCartUI() {
  const { items, itemCount, subtotal, deliveryFee, total } = getCartDetails();

  dom.cartCount.textContent = String(itemCount);
  dom.cartDrawerCount.textContent = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
  dom.cartSubtotal.textContent = formatINR(subtotal);
  dom.cartDeliveryFee.textContent = itemCount === 0 ? "₹0" : deliveryFee === 0 ? "Free" : formatINR(deliveryFee);
  dom.cartTotal.textContent = formatINR(total);
  dom.proceedCheckoutBtn.disabled = itemCount === 0;

  if (itemCount > 0 && subtotal < STORE_CONFIG.freeDeliveryMin) {
    const remaining = STORE_CONFIG.freeDeliveryMin - subtotal;
    dom.deliveryHint.textContent = `Add ${formatINR(remaining)} more for free delivery.`;
    dom.deliveryHint.hidden = false;
  } else if (itemCount > 0 && deliveryFee === 0) {
    dom.deliveryHint.textContent = "Your order qualifies for free home delivery (5–10 km).";
    dom.deliveryHint.hidden = false;
  } else {
    dom.deliveryHint.hidden = true;
  }

  dom.cartItemsContainer.innerHTML = "";

  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "drawer-empty";
    empty.innerHTML = `
      <p class="drawer-empty-title">Your cart is empty</p>
      <p class="drawer-empty-copy">Add everyday staples from the catalog to place a Cash on Delivery order.</p>
    `;
    const browseBtn = document.createElement("button");
    browseBtn.type = "button";
    browseBtn.className = "btn btn-primary";
    browseBtn.textContent = "Start adding items";
    browseBtn.addEventListener("click", () => {
      closeCartDrawer();
      document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
    });
    empty.appendChild(browseBtn);
    dom.cartItemsContainer.appendChild(empty);
    return;
  }

  items.forEach((item) => {
    const row = document.createElement("div");
    row.className = "cart-item";

    const top = document.createElement("div");
    top.className = "cart-item-top";
    top.innerHTML = `
      <div>
        <p class="cart-item-name">${escapeHtml(item.name)}</p>
        <p class="cart-item-sub">${escapeHtml(item.packSize)} · ${formatINR(item.price)} each</p>
      </div>
      <p class="cart-item-total">${formatINR(item.lineTotal)}</p>
    `;

    const controls = document.createElement("div");
    controls.className = "cart-item-controls";
    controls.appendChild(createQuantityControl(item.id, item.qty, "cart-stepper"));

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "remove-btn";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", () => removeFromCart(item.id));
    controls.appendChild(removeBtn);

    row.append(top, controls);
    dom.cartItemsContainer.appendChild(row);
  });
}

function openCartDrawer() {
  closeOrdersDrawer(false);
  lastFocusedElement = document.activeElement;
  dom.cartOverlay.hidden = false;
  dom.cartDrawer.hidden = false;
  dom.cartBtn.setAttribute("aria-expanded", "true");
  updateBodyScrollLock();
  dom.closeCartBtn.focus();
}

function closeCartDrawer(restoreFocus = true) {
  if (dom.cartDrawer.hidden) return;
  dom.cartOverlay.hidden = true;
  dom.cartDrawer.hidden = true;
  dom.cartBtn.setAttribute("aria-expanded", "false");
  updateBodyScrollLock();
  if (restoreFocus && lastFocusedElement instanceof HTMLElement) {
    lastFocusedElement.focus();
  }
}

function formatOrderDate(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

async function handleCancelOrder(order) {
  const reason = prompt(`Order ${order.orderId} cancel karne ka reason (optional):`, "Changed my mind");
  if (reason === null) return;

  try {
    const response = await fetch(apiUrl(`/api/orders/${encodeURIComponent(order.orderId)}/cancel`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: order.customer?.phone || "",
        reason: reason.trim() || "Cancelled by customer",
      }),
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      alert(data.error || "Order cancel nahi ho paya.");
      return;
    }

    const updated = loadOrders().map((o) =>
      o.orderId === order.orderId ? { ...o, status: "Cancelled" } : o
    );
    saveOrders(updated);
    renderOrdersDrawer();
    alert(data.message || `Order ${order.orderId} cancel ho gaya hai.`);
  } catch {
    alert("Network error. Kripya thodi der baad try karein.");
  }
}

async function handleReturnOrder(order) {
  const choice = prompt(
    `Return reason chunein (number type karein):\n` +
      `1. Damaged / Broken Item\n` +
      `2. Wrong Item Received\n` +
      `3. Expired / Quality Issue\n` +
      `4. Unopened / Sealed Item Return\n` +
      `5. Other`,
    "1"
  );
  if (choice === null) return;

  const reasonsMap = {
    "1": "Damaged / Broken Item",
    "2": "Wrong Item Received",
    "3": "Expired / Quality Issue",
    "4": "Unopened / Sealed Item Return",
    "5": "Other",
  };
  const reason = reasonsMap[choice.trim()] || "Other";
  const note = prompt("Koi extra note (optional):", "") || "";

  try {
    const response = await fetch(apiUrl(`/api/orders/${encodeURIComponent(order.orderId)}/return-request`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: order.customer?.phone || "",
        reason,
        note: note.trim(),
      }),
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      alert(data.error || "Return request submit nahi ho payi.");
      return;
    }

    const updated = loadOrders().map((o) =>
      o.orderId === order.orderId ? { ...o, returnRequested: true } : o
    );
    saveOrders(updated);
    renderOrdersDrawer();
    alert(`${data.message}\n${data.pickupFeeNote || ""}`);
  } catch {
    alert("Network error. Kripya thodi der baad try karein.");
  }
}

function renderOrdersDrawer() {
  const orders = loadOrders();
  dom.ordersListContainer.innerHTML = "";
  dom.clearConfirmBox.hidden = true;
  dom.clearHistoryTrigger.hidden = false;

  if (orders.length === 0) {
    dom.ordersFooter.hidden = true;
    dom.ordersListContainer.innerHTML = `
      <div class="drawer-empty">
        <p class="drawer-empty-title">No orders yet</p>
        <p class="drawer-empty-copy">Completed Cash on Delivery orders appear here automatically.</p>
      </div>
    `;
    return;
  }

  dom.ordersFooter.hidden = false;

  orders.forEach((order) => {
    const count = Array.isArray(order.items)
      ? order.items.reduce((sum, item) => sum + Number(item.qty || 0), 0)
      : 0;
    const status = order.status || "Confirmed — COD Pending";

    const card = document.createElement("article");
    card.className = "order-card";
    card.innerHTML = `
      <div class="order-card-head">
        <div>
          <p class="order-id">${escapeHtml(order.orderId)}</p>
          <p class="order-date">${escapeHtml(formatOrderDate(order.timestamp))}</p>
        </div>
        <p class="order-total">${formatINR(order.total)}</p>
      </div>
      <p class="order-meta">${count} ${count === 1 ? "item" : "items"} · ${escapeHtml(order.slot || "")}</p>
      <p class="order-meta">${escapeHtml(order.customer?.name || "")} · ${escapeHtml(order.customer?.phone || "")}</p>
      <span class="order-status-badge">${escapeHtml(status)}</span>
    `;

    const actionsDiv = document.createElement("div");
    actionsDiv.style.marginTop = "10px";
    actionsDiv.style.display = "flex";
    actionsDiv.style.gap = "8px";

    if (status === "Confirmed — COD Pending") {
      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-secondary";
      cancelBtn.style.fontSize = "12px";
      cancelBtn.style.padding = "6px 10px";
      cancelBtn.textContent = "Cancel Order";
      cancelBtn.addEventListener("click", () => handleCancelOrder(order));
      actionsDiv.appendChild(cancelBtn);
    } else if (status === "Delivered — Done") {
      const returnBtn = document.createElement("button");
      returnBtn.type = "button";
      returnBtn.className = "btn btn-secondary";
      returnBtn.style.fontSize = "12px";
      returnBtn.style.padding = "6px 10px";
      if (order.returnRequested) {
        returnBtn.textContent = "Return Requested";
        returnBtn.disabled = true;
      } else {
        returnBtn.textContent = "Return Order";
        returnBtn.addEventListener("click", () => handleReturnOrder(order));
      }
      actionsDiv.appendChild(returnBtn);
    }

    if (actionsDiv.children.length > 0) {
      card.appendChild(actionsDiv);
    }

    dom.ordersListContainer.appendChild(card);
  });
}

async function refreshOrderStatuses() {
  const orders = loadOrders();
  if (orders.length === 0) return;

  const ids = orders
    .slice(0, 20)
    .map((o) => String(o.orderId || "").trim())
    .filter(Boolean);
  if (ids.length === 0) return;

  try {
    const url = apiUrl(`${STORE_CONFIG.statusesApi}?ids=${encodeURIComponent(ids.join(","))}`);
    const response = await fetch(url);
    const data = await response.json();
    if (!data || !data.ok || !data.statuses) return;

    let changed = false;
    const updated = orders.map((order) => {
      const latest = data.statuses[order.orderId];
      if (latest && latest !== order.status) {
        changed = true;
        return { ...order, status: latest };
      }
      return order;
    });

    if (changed) {
      saveOrders(updated);
      if (!dom.ordersDrawer.hidden) {
        renderOrdersDrawer();
      }
    }
  } catch {
    // Offline or server waking up: keep last saved status visible
  }
}

function openOrdersDrawer() {
  closeCartDrawer(false);
  renderOrdersDrawer();
  lastFocusedElement = document.activeElement;
  dom.ordersOverlay.hidden = false;
  dom.ordersDrawer.hidden = false;
  dom.recentOrdersBtn.setAttribute("aria-expanded", "true");
  updateBodyScrollLock();
  dom.closeOrdersBtn.focus();
  refreshOrderStatuses();
}

function closeOrdersDrawer(restoreFocus = true) {
  if (dom.ordersDrawer.hidden) return;
  dom.ordersOverlay.hidden = true;
  dom.ordersDrawer.hidden = true;
  dom.recentOrdersBtn.setAttribute("aria-expanded", "false");
  updateBodyScrollLock();
  if (restoreFocus && lastFocusedElement instanceof HTMLElement) {
    lastFocusedElement.focus();
  }
}

function renderCheckoutSummary() {
  const { items, subtotal, deliveryFee, total } = getCartDetails();
  dom.checkoutSummaryItems.innerHTML = "";

  items.forEach((item) => {
    const li = document.createElement("li");
    li.className = "summary-item-row";
    li.innerHTML = `
      <div class="summary-item-name">
        ${escapeHtml(item.name)} (${escapeHtml(item.packSize)})
        <span class="summary-item-qty">Qty: ${item.qty} × ${formatINR(item.price)}</span>
      </div>
      <span class="tabular">${formatINR(item.lineTotal)}</span>
    `;
    dom.checkoutSummaryItems.appendChild(li);
  });

  dom.checkoutSubtotal.textContent = formatINR(subtotal);
  dom.checkoutDeliveryFee.textContent = deliveryFee === 0 ? "Free" : formatINR(deliveryFee);
  dom.checkoutTotal.textContent = formatINR(total);
  dom.placeOrderBtn.textContent = `Place COD Order · ${formatINR(total)}`;
}

function clearValidationErrors() {
  dom.errName.textContent = "";
  dom.errPhone.textContent = "";
  if (dom.errEmail) dom.errEmail.textContent = "";
  dom.errAddress.textContent = "";
  setOrderSubmitError("");
  dom.custName.classList.remove("is-invalid");
  dom.custPhone.classList.remove("is-invalid");
  if (dom.custEmail) dom.custEmail.classList.remove("is-invalid");
  dom.custAddress.classList.remove("is-invalid");
}

function normalizeIndianPhone(rawValue) {
  let digits = rawValue.replace(/[\s\-()]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return digits;
}

function openCheckoutModal() {
  const { itemCount } = getCartDetails();
  if (itemCount === 0) return;

  closeCartDrawer(false);
  clearValidationErrors();
  renderCheckoutSummary();
  dom.checkoutFormView.hidden = false;
  dom.receiptView.hidden = true;
  dom.checkoutModal.hidden = false;
  updateBodyScrollLock();
  dom.custName.focus();
}

function closeCheckoutModal(restoreFocus = true) {
  if (dom.checkoutModal.hidden) return;
  dom.checkoutModal.hidden = true;
  updateBodyScrollLock();
  if (restoreFocus && lastFocusedElement instanceof HTMLElement) {
    lastFocusedElement.focus();
  }
}

function showReceipt(order) {
  dom.checkoutFormView.hidden = true;
  dom.receiptView.hidden = false;

  dom.receiptMeta.innerHTML = `
    <div>
      <span class="receipt-label">Order ID</span>
      <span class="receipt-val">${escapeHtml(order.orderId)}</span>
    </div>
    <div>
      <span class="receipt-label">Date &amp; Time</span>
      <span class="receipt-val">${escapeHtml(formatOrderDate(order.timestamp))}</span>
    </div>
    <div>
      <span class="receipt-label">Delivery Slot</span>
      <span class="receipt-val">${escapeHtml(order.slot)}</span>
    </div>
    <div>
      <span class="receipt-label">Status</span>
      <span class="receipt-val">${escapeHtml(order.status)}</span>
    </div>
  `;

  let customerHtml = `
    <p><strong>${escapeHtml(order.customer.name)}</strong> · <span class="tabular">${escapeHtml(order.customer.phone)}</span></p>
    <p>${escapeHtml(order.customer.address)}</p>
  `;
  if (order.customer.email) {
    customerHtml += `<p>Updates email: ${escapeHtml(order.customer.email)}</p>`;
  }
  if (order.customer.landmark) {
    customerHtml += `<p>Landmark: ${escapeHtml(order.customer.landmark)}</p>`;
  }
  if (order.customer.note) {
    customerHtml += `<p>Note: ${escapeHtml(order.customer.note)}</p>`;
  }
  dom.receiptCustomer.innerHTML = customerHtml;

  dom.receiptItemsBody.innerHTML = "";
  order.items.forEach((item) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${escapeHtml(item.name)} <span style="color: var(--muted);">(${escapeHtml(item.packSize)})</span></td>
      <td class="col-qty">${item.qty}</td>
      <td class="col-amt">${formatINR(item.lineTotal)}</td>
    `;
    dom.receiptItemsBody.appendChild(tr);
  });

  dom.receiptSubtotal.textContent = formatINR(order.subtotal);
  dom.receiptDeliveryFee.textContent = order.deliveryFee === 0 ? "Free" : formatINR(order.deliveryFee);
  dom.receiptTotal.textContent = formatINR(order.total);
  dom.checkoutModal.scrollTop = 0;
}

async function sendOrderToServer(payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STORE_CONFIG.requestTimeoutMs);

  try {
    const response = await fetch(apiUrl(STORE_CONFIG.ordersApi), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const rawText = await response.text();
    let data;
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error("Server returned an unexpected response. Please try again.");
    }

    if (!response.ok || !data.ok) {
      throw new Error(data.error || "Could not place order right now. Please try again.");
    }

    return data;
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("Server wake-up mein time lag raha hai. Kripya dubara try karein.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function handleCheckoutSubmit(event) {
  event.preventDefault();
  if (isSubmittingOrder) return;

  clearValidationErrors();

  const name = dom.custName.value.trim();
  const phone = normalizeIndianPhone(dom.custPhone.value.trim());
  const email = dom.custEmail ? dom.custEmail.value.trim() : "";
  const address = dom.custAddress.value.trim();
  const landmark = dom.custLandmark.value.trim();
  const note = dom.custNote.value.trim();
  const slotInput = dom.checkoutForm.querySelector('input[name="deliverySlot"]:checked');
  const slot = slotInput ? slotInput.value : "Within 60–90 mins";

  let firstInvalid = null;

  if (name.length < 2) {
    dom.errName.textContent = "Please enter your full name (at least 2 characters).";
    dom.custName.classList.add("is-invalid");
    firstInvalid = firstInvalid || dom.custName;
  }

  if (!/^[6-9]\d{9}$/.test(phone)) {
    dom.errPhone.textContent = "Enter a valid 10-digit Indian mobile number starting with 6–9.";
    dom.custPhone.classList.add("is-invalid");
    firstInvalid = firstInvalid || dom.custPhone;
  }

  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    dom.errEmail.textContent = "Enter a valid email address or leave this blank.";
    dom.custEmail.classList.add("is-invalid");
    firstInvalid = firstInvalid || dom.custEmail;
  }

  if (address.length < 8) {
    dom.errAddress.textContent = "Please enter your full house/hostel number and street address.";
    dom.custAddress.classList.add("is-invalid");
    firstInvalid = firstInvalid || dom.custAddress;
  }

  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  const summary = getCartDetails();
  if (summary.itemCount === 0) return;

  const originalBtnText = dom.placeOrderBtn.textContent;
  isSubmittingOrder = true;
  dom.placeOrderBtn.disabled = true;
  dom.placeOrderBtn.textContent = "Sending order...";

  try {
    const serverData = await sendOrderToServer({
      customer: { name, phone, email, address, landmark, note },
      slot,
      items: summary.items.map((item) => ({ id: item.id, qty: item.qty })),
    });

    const order = {
      orderId: serverData.orderId,
      timestamp: serverData.timestamp,
      items: serverData.items,
      subtotal: serverData.subtotal,
      deliveryFee: serverData.deliveryFee,
      total: serverData.total,
      customer: { name, phone, email, address, landmark, note },
      slot,
      status: serverData.status || "Confirmed — COD Pending",
    };

    const orders = loadOrders();
    orders.unshift(order);
    saveOrders(orders);

    cart = {};
    saveCart();
    renderCartUI();
    renderProducts();
    dom.checkoutForm.reset();

    showReceipt(order);
  } catch (err) {
    setOrderSubmitError(err.message || "Order could not be placed. Please try again.");
    dom.placeOrderBtn.textContent = originalBtnText;
  } finally {
    isSubmittingOrder = false;
    dom.placeOrderBtn.disabled = false;
  }
}

function bindEvents() {
  dom.searchInput.addEventListener("input", (event) => {
    searchQuery = event.target.value;
    dom.clearSearchBtn.hidden = searchQuery.length === 0;
    renderProducts();
  });

  dom.clearSearchBtn.addEventListener("click", () => {
    searchQuery = "";
    dom.searchInput.value = "";
    dom.clearSearchBtn.hidden = true;
    renderProducts();
    dom.searchInput.focus();
  });

  dom.resetFiltersBtn.addEventListener("click", () => {
    activeCategory = "All";
    searchQuery = "";
    dom.searchInput.value = "";
    dom.clearSearchBtn.hidden = true;
    renderCategories();
    renderProducts();
  });

  dom.cartBtn.addEventListener("click", openCartDrawer);
  dom.closeCartBtn.addEventListener("click", () => closeCartDrawer());
  dom.cartOverlay.addEventListener("click", () => closeCartDrawer());
  dom.proceedCheckoutBtn.addEventListener("click", openCheckoutModal);

  dom.recentOrdersBtn.addEventListener("click", openOrdersDrawer);
  dom.footerOrdersBtn.addEventListener("click", openOrdersDrawer);
  dom.closeOrdersBtn.addEventListener("click", () => closeOrdersDrawer());
  dom.ordersOverlay.addEventListener("click", () => closeOrdersDrawer());

  dom.clearHistoryTrigger.addEventListener("click", () => {
    dom.clearHistoryTrigger.hidden = true;
    dom.clearConfirmBox.hidden = false;
  });

  dom.cancelClearBtn.addEventListener("click", () => {
    dom.clearConfirmBox.hidden = true;
    dom.clearHistoryTrigger.hidden = false;
  });

  dom.confirmClearBtn.addEventListener("click", () => {
    saveOrders([]);
    renderOrdersDrawer();
  });

  dom.closeCheckoutBtn.addEventListener("click", () => closeCheckoutModal());
  dom.backToCartBtn.addEventListener("click", () => {
    closeCheckoutModal(false);
    openCartDrawer();
  });
  dom.checkoutModal.addEventListener("click", (event) => {
    if (event.target === dom.checkoutModal) {
      closeCheckoutModal();
    }
  });
  dom.checkoutForm.addEventListener("submit", handleCheckoutSubmit);

  dom.printReceiptBtn.addEventListener("click", () => {
    window.print();
  });

  dom.continueShoppingBtn.addEventListener("click", () => {
    closeCheckoutModal();
    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!dom.checkoutModal.hidden) {
      closeCheckoutModal();
    } else if (!dom.cartDrawer.hidden) {
      closeCartDrawer();
    } else if (!dom.ordersDrawer.hidden) {
      closeOrdersDrawer();
    }
  });
}

function init() {
  if (dom.currentYear) {
    dom.currentYear.textContent = String(new Date().getFullYear());
  }
  renderCategories();
  renderProducts();
  renderCartUI();
  bindEvents();
  loadProductsFromServer();
}

init();
