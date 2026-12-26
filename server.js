/* =========================================================
   KR MART — NODE.JS + EXPRESS 5 + MONGODB ATLAS BACKEND
   Orders & Products stored in MongoDB Atlas (via Mongoose)
   Email alerts via Brevo HTTPS API (300/day free tier)
   Owner Auth via Signed HttpOnly Session Cookie
   Push Notifications via Firebase Cloud Messaging (FCM)
   CORS enabled for Render web + Capacitor Android APK
   ========================================================= */

"use strict";

require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const path = require("path");
const crypto = require("crypto");

let firebaseAppMod = null;
let firebaseMsgMod = null;
try {
  firebaseAppMod = require("firebase-admin/app");
  firebaseMsgMod = require("firebase-admin/messaging");
} catch (err) {
  console.warn("[FCM] firebase-admin load nahi hua:", err.message);
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set("trust proxy", 1);

const STORE_RULES = {
  storeName: "KR Mart",
  storeArea: "Law Gate, Phagwara, Punjab",
  storePhone: "+91 93349 42768",
  ownerEmail: process.env.OWNER_EMAIL || "crimeshow07@gmail.com",
  freeDeliveryMin: 500,
  deliveryFee: 25,
  returnWindowHours: 6,
  orderPrefix: "KR",
  timezone: "Asia/Kolkata",
  rateLimitMs: 20 * 1000,
  maxItemsPerOrder: 40,
  maxQtyPerItem: 99,
};

const ALLOWED_SLOTS = [
  "Within 60–90 mins",
  "Evening (5 PM – 8 PM)",
  "Tomorrow Morning (8 AM – 11 AM)",
];

const ALLOWED_STATUSES = [
  "Confirmed — COD Pending",
  "Out for Delivery",
  "Delivered — Done",
  "Cancelled",
  "Returned",
];

const STATUSES_WITH_CUSTOMER_EMAIL = [
  "Out for Delivery",
  "Delivered — Done",
  "Cancelled",
  "Returned",
];

const RETURN_REASONS = [
  "Damaged / Broken Item",
  "Wrong Item Received",
  "Expired / Quality Issue",
  "Unopened / Sealed Item Return",
  "Other",
];

/* Default catalog — auto-seeded into MongoDB on first run */
const DEFAULT_PRODUCTS = [
  { id: "atta-5kg", name: "Chakki Fresh Atta", category: "Atta & Rice", packSize: "5 kg", price: 235, image: "images/atta-5kg.png", tint: "#F2ECE0", sortOrder: 1 },
  { id: "basmati-rice-1kg", name: "Basmati Rice", category: "Atta & Rice", packSize: "1 kg", price: 115, image: "images/basmati-rice-1kg.png", tint: "#EFECE4", sortOrder: 2 },
  { id: "toor-dal-1kg", name: "Arhar / Toor Dal", category: "Dal & Pulses", packSize: "1 kg", price: 155, image: "images/toor-dal-1kg.png", tint: "#F4ECDC", sortOrder: 3 },
  { id: "moong-dal-1kg", name: "Moong Dal Dhuli", category: "Dal & Pulses", packSize: "1 kg", price: 128, image: "images/moong-dal-1kg.png", tint: "#F3EEDB", sortOrder: 4 },
  { id: "mustard-oil-1l", name: "Mustard Oil", category: "Oil & Ghee", packSize: "1 L", price: 165, image: "images/mustard-oil-1l.png", tint: "#F2E9D5", sortOrder: 5 },
  { id: "desi-ghee-500ml", name: "Desi Ghee", category: "Oil & Ghee", packSize: "500 ml", price: 320, image: "images/desi-ghee-500ml.png", tint: "#F5ECE0", sortOrder: 6 },
  { id: "iodised-salt-1kg", name: "Iodised Salt", category: "Masala & Staples", packSize: "1 kg", price: 28, image: "images/iodised-salt-1kg.png", tint: "#EAECE8", sortOrder: 7 },
  { id: "sugar-1kg", name: "Sugar", category: "Masala & Staples", packSize: "1 kg", price: 46, image: "images/sugar-1kg.png", tint: "#EFEDE8", sortOrder: 8 },
  { id: "haldi-powder-200g", name: "Haldi Powder", category: "Masala & Staples", packSize: "200 g", price: 64, image: "images/haldi-powder-200g.png", tint: "#F6EDD6", sortOrder: 9 },
  { id: "lal-mirch-200g", name: "Lal Mirch Powder", category: "Masala & Staples", packSize: "200 g", price: 78, image: "images/lal-mirch-200g.png", tint: "#F4E5DF", sortOrder: 10 },
  { id: "assam-tea-250g", name: "Assam Leaf Tea", category: "Tea & Snacks", packSize: "250 g", price: 145, image: "images/assam-tea-250g.png", tint: "#EAE6DF", sortOrder: 11 },
  { id: "parle-g-pack", name: "Parle-G", category: "Tea & Snacks", packSize: "Family Pack", price: 45, image: "images/parle-g-pack.png", tint: "#F3EAE0", sortOrder: 12 },
  { id: "instant-noodles-4pack", name: "Instant Noodles", category: "Tea & Snacks", packSize: "4-Pack", price: 58, image: "images/instant-noodles-4pack.png", tint: "#F2E9DB", sortOrder: 13 },
  { id: "salted-butter-100g", name: "Salted Butter", category: "Dairy", packSize: "100 g", price: 58, image: "images/salted-butter-100g.png", tint: "#F4EFE1", sortOrder: 14 },
  { id: "detergent-powder-1kg", name: "Detergent Powder", category: "Home Care", packSize: "1 kg", price: 95, image: "images/detergent-powder-1kg.png", tint: "#E7EEEB", sortOrder: 15 },
  { id: "dishwash-bar-3pack", name: "Dishwash Bar", category: "Home Care", packSize: "3-Pack", price: 52, image: "images/dishwash-bar-3pack.png", tint: "#E9EFEA", sortOrder: 16 },
];

/* ---------------- MONGODB SCHEMAS & MODELS ---------------- */
const productSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    packSize: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 1 },
    image: { type: String, default: "", trim: true },
    tint: { type: String, default: "#F2ECE0", trim: true },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 100 },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    timestamp: { type: String, required: true },
    istTime: { type: String, required: true },
    customer: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, default: "" },
      address: { type: String, required: true },
      landmark: { type: String, default: "" },
      note: { type: String, default: "" },
    },
    slot: { type: String, required: true },
    items: [
      {
        id: String,
        name: String,
        packSize: String,
        price: Number,
        qty: Number,
        lineTotal: Number,
      },
    ],
    subtotal: { type: Number, required: true },
    deliveryFee: { type: Number, required: true },
    total: { type: Number, required: true },
    status: { type: String, default: "Confirmed — COD Pending" },
    updatedAt: String,
    deliveredAt: String,
    cancelledAt: String,
    cancelledBy: String,
    cancelReason: String,
    returnRequest: {
      status: String,
      reason: String,
      note: String,
      pickupFeeNote: String,
      requestedAt: String,
      requestedIstTime: String,
      resolvedAt: String,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const deviceTokenSchema = new mongoose.Schema(
  {
    token: { type: String, required: true, unique: true, index: true, trim: true },
    platform: { type: String, default: "android", trim: true },
    username: { type: String, default: "", trim: true },
    lastSeenAt: { type: Date, default: Date.now },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const Product = mongoose.model("Product", productSchema);
const Order = mongoose.model("Order", orderSchema);
const DeviceToken = mongoose.model("DeviceToken", deviceTokenSchema);
const phoneCooldown = new Map();

async function seedDefaultProducts() {
  const count = await Product.countDocuments();
  if (count > 0) return;
  await Product.insertMany(DEFAULT_PRODUCTS.map((p) => ({ ...p, active: true })));
  console.log(`Seeded ${DEFAULT_PRODUCTS.length} default KR Mart products into MongoDB.`);
}

/* ---------------- FIREBASE CLOUD MESSAGING (FCM) ---------------- */
let fcmMessaging = null;

function initFirebase() {
  if (!firebaseAppMod || !firebaseMsgMod) return;
  const raw = String(process.env.FIREBASE_SERVICE_ACCOUNT || "").trim();
  if (!raw) {
    console.warn("[FCM skipped] Set FIREBASE_SERVICE_ACCOUNT in Render Environment Variables.");
    return;
  }

  try {
    const serviceAccount = JSON.parse(raw);
    if (typeof serviceAccount.private_key === "string") {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, "\n");
    }
    const { getApps, initializeApp, cert } = firebaseAppMod;
    const { getMessaging } = firebaseMsgMod;
    const appInstance =
      getApps().length > 0
        ? getApps()[0]
        : initializeApp({
            credential: cert(serviceAccount),
          });
    fcmMessaging = getMessaging(appInstance);
    console.log("Firebase Cloud Messaging (FCM) initialized!");
  } catch (err) {
    console.error("Firebase init error:", err.message);
  }
}

async function sendOwnerPushNotification({ title, body, data, tag }) {
  if (!fcmMessaging) {
    return { sent: 0, totalTokens: 0, note: "Firebase not configured." };
  }

  try {
    const docs = await DeviceToken.find({}, { token: 1, _id: 0 }).lean();
    const tokens = docs.map((d) => d.token).filter(Boolean).slice(0, 500);
    if (tokens.length === 0) {
      return { sent: 0, totalTokens: 0, note: "No owner device registered yet." };
    }

    const stringData = {};
    if (data && typeof data === "object") {
      for (const [k, v] of Object.entries(data)) {
        stringData[k] = String(v ?? "");
      }
    }

    const message = {
      tokens,
      notification: {
        title: String(title || STORE_RULES.storeName),
        body: String(body || ""),
      },
      data: stringData,
      android: {
        priority: "high",
        notification: {
          channelId: "orders",
          sound: "default",
          ...(tag ? { tag: String(tag) } : {}),
        },
      },
    };

    const resp = await fcmMessaging.sendEachForMulticast(message);
    const invalidTokens = [];
    let firstError = "";

    resp.responses.forEach((r, idx) => {
      if (!r.success && r.error) {
        if (!firstError) firstError = r.error.message || r.error.code || "Unknown FCM error";
        const code = r.error.code || "";
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token" ||
          code === "messaging/invalid-argument"
        ) {
          invalidTokens.push(tokens[idx]);
        }
      }
    });

    if (invalidTokens.length > 0) {
      await DeviceToken.deleteMany({ token: { $in: invalidTokens } });
    }

    if (resp.failureCount > 0) {
      console.warn(
        `[FCM] sent=${resp.successCount}, failed=${resp.failureCount}, firstError=${firstError}`
      );
    }

    return {
      sent: resp.successCount,
      failed: resp.failureCount,
      totalTokens: tokens.length,
      note: resp.successCount > 0 ? "Push notification sent." : firstError || "Push failed.",
    };
  } catch (err) {
    console.error("FCM send error:", err.message);
    return { sent: 0, totalTokens: 0, note: err.message };
  }
}

/* ---------------- BREVO HTTPS EMAIL SETUP ---------------- */
function getBrevoConfig() {
  const apiKey = String(process.env.BREVO_API_KEY || "").trim();
  const senderEmail = String(process.env.BREVO_SENDER_EMAIL || STORE_RULES.ownerEmail || "").trim();
  if (!apiKey || !senderEmail) return null;
  return { apiKey, senderEmail };
}

async function sendBrevoEmail({ to, subject, text, html }) {
  const cfg = getBrevoConfig();
  const recipient = String(to || "").trim();
  if (!cfg) {
    console.warn("[Email skipped] Set BREVO_API_KEY and BREVO_SENDER_EMAIL in Render Environment Variables.");
    return false;
  }
  if (!recipient) return false;

  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": cfg.apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: STORE_RULES.storeName, email: cfg.senderEmail },
        to: [{ email: recipient }],
        subject,
        textContent: text,
        htmlContent: html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error(`Brevo API error (${res.status}):`, errText);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Brevo network error:", err.message);
    return false;
  }
}

function formatIstTime(isoString) {
  return new Date(isoString).toLocaleString("en-IN", {
    timeZone: STORE_RULES.timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildItemRowsHtml(items) {
  return items
    .map(
      (item) => `
        <tr>
          <td style="padding:8px 6px;border-bottom:1px solid #E4DFD3;">${escapeHtml(item.name)} <span style="color:#5C635E;">(${escapeHtml(item.packSize)})</span></td>
          <td style="padding:8px 6px;border-bottom:1px solid #E4DFD3;text-align:center;">${item.qty}</td>
          <td style="padding:8px 6px;border-bottom:1px solid #E4DFD3;text-align:right;white-space:nowrap;">&#8377;${item.lineTotal}</td>
        </tr>
      `
    )
    .join("");
}

async function sendOwnerEmail(order) {
  const feeText = order.deliveryFee === 0 ? "Free" : `₹${order.deliveryFee}`;
  const plainItems = order.items
    .map((i, idx) => `${idx + 1}. ${i.name} (${i.packSize}) x ${i.qty} = Rs.${i.lineTotal}`)
    .join("\n");

  const plainBody = [
    `NEW COD ORDER — ${STORE_RULES.storeName} (${STORE_RULES.storeArea})`,
    `Order ID: ${order.orderId}`,
    `Time: ${order.istTime}`,
    ``,
    `Customer: ${order.customer.name}`,
    `Mobile: +91 ${order.customer.phone}`,
    order.customer.email ? `Email: ${order.customer.email}` : "",
    `Address: ${order.customer.address}`,
    order.customer.landmark ? `Landmark: ${order.customer.landmark}` : "",
    `Delivery Slot: ${order.slot}`,
    order.customer.note ? `Note: ${order.customer.note}` : "",
    ``,
    `Items:`,
    plainItems,
    ``,
    `Subtotal: Rs.${order.subtotal}`,
    `Delivery Fee: ${feeText}`,
    `Total Cash Payable (COD): Rs.${order.total}`,
  ].filter(Boolean).join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#FAF8F3;color:#1F2421;border:1px solid #E4DFD3;border-radius:10px;">
      <h2 style="margin:0 0 4px;color:#1F4E3D;">New COD Order Received</h2>
      <p style="margin:0 0 16px;color:#5C635E;font-size:13px;">${escapeHtml(STORE_RULES.storeName)} &middot; ${escapeHtml(STORE_RULES.storeArea)} &middot; ${escapeHtml(order.istTime)}</p>
      <div style="background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;padding:14px;margin-bottom:14px;font-size:14px;">
        <p style="margin:0 0 6px;"><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
        <p style="margin:4px 0;"><strong>Customer:</strong> ${escapeHtml(order.customer.name)}</p>
        <p style="margin:4px 0;"><strong>Mobile:</strong> <a href="tel:+91${escapeHtml(order.customer.phone)}" style="color:#1F4E3D;font-weight:600;">+91 ${escapeHtml(order.customer.phone)}</a></p>
        ${order.customer.email ? `<p style="margin:4px 0;"><strong>Email:</strong> ${escapeHtml(order.customer.email)}</p>` : ""}
        <p style="margin:4px 0;"><strong>Address:</strong> ${escapeHtml(order.customer.address)}</p>
        ${order.customer.landmark ? `<p style="margin:4px 0;"><strong>Landmark:</strong> ${escapeHtml(order.customer.landmark)}</p>` : ""}
        <p style="margin:4px 0;"><strong>Delivery Slot:</strong> ${escapeHtml(order.slot)}</p>
        ${order.customer.note ? `<p style="margin:4px 0;"><strong>Note:</strong> ${escapeHtml(order.customer.note)}</p>` : ""}
      </div>
      <table style="width:100%;border-collapse:collapse;background:#FFFEFB;border:1px solid #E4DFD3;font-size:14px;">
        <thead>
          <tr style="background:#F3EFE6;">
            <th style="padding:8px 6px;text-align:left;font-size:12px;color:#5C635E;">ITEM</th>
            <th style="padding:8px 6px;text-align:center;font-size:12px;color:#5C635E;width:54px;">QTY</th>
            <th style="padding:8px 6px;text-align:right;font-size:12px;color:#5C635E;width:82px;">AMOUNT</th>
          </tr>
        </thead>
        <tbody>${buildItemRowsHtml(order.items)}</tbody>
      </table>
      <div style="margin-top:12px;padding:12px 14px;background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;font-size:14px;">
        <p style="margin:2px 0;color:#5C635E;">Subtotal: <strong>&#8377;${order.subtotal}</strong></p>
        <p style="margin:2px 0;color:#5C635E;">Delivery Fee: <strong>${escapeHtml(feeText)}</strong></p>
        <p style="margin:8px 0 0;font-size:16px;color:#1F4E3D;"><strong>Total Cash Payable (COD): &#8377;${order.total}</strong></p>
      </div>
    </div>
  `;

  return sendBrevoEmail({
    to: STORE_RULES.ownerEmail,
    subject: `New COD Order ${order.orderId} — ₹${order.total} (${order.customer.name})`,
    text: plainBody,
    html: htmlBody,
  });
}

async function sendCustomerOrderEmail(order) {
  if (!order.customer.email) return false;

  const feeText = order.deliveryFee === 0 ? "Free" : `₹${order.deliveryFee}`;
  const plainItems = order.items
    .map((i, idx) => `${idx + 1}. ${i.name} (${i.packSize}) x ${i.qty} = Rs.${i.lineTotal}`)
    .join("\n");

  const plainBody = [
    `Hello ${order.customer.name},`,
    ``,
    `Your Cash on Delivery order at ${STORE_RULES.storeName} has been confirmed.`,
    `Order ID: ${order.orderId}`,
    `Delivery Slot: ${order.slot}`,
    `Address: ${order.customer.address}`,
    ``,
    `Items:`,
    plainItems,
    ``,
    `Subtotal: Rs.${order.subtotal}`,
    `Delivery Fee: ${feeText}`,
    `Total Cash Payable (COD): Rs.${order.total}`,
    ``,
    `Return Policy: Returns accepted within 5–6 hours of delivery for undamaged, sealed items only (Rs.10–15 pickup fee).`,
    `Questions? Call us: ${STORE_RULES.storePhone}`,
  ].join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#FAF8F3;color:#1F2421;border:1px solid #E4DFD3;border-radius:10px;">
      <h2 style="margin:0 0 4px;color:#1F4E3D;">Order Confirmed</h2>
      <p style="margin:0 0 16px;color:#5C635E;font-size:13px;">${escapeHtml(STORE_RULES.storeName)} &middot; ${escapeHtml(STORE_RULES.storeArea)}</p>
      <p style="margin:0 0 14px;font-size:14px;">Hello ${escapeHtml(order.customer.name)}, we have received your Cash on Delivery order.</p>
      <div style="background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;padding:14px;margin-bottom:14px;font-size:14px;">
        <p style="margin:0 0 4px;"><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
        <p style="margin:4px 0;"><strong>Delivery Slot:</strong> ${escapeHtml(order.slot)}</p>
        <p style="margin:4px 0;"><strong>Address:</strong> ${escapeHtml(order.customer.address)}</p>
      </div>
      <table style="width:100%;border-collapse:collapse;background:#FFFEFB;border:1px solid #E4DFD3;font-size:14px;">
        <thead>
          <tr style="background:#F3EFE6;">
            <th style="padding:8px 6px;text-align:left;font-size:12px;color:#5C635E;">ITEM</th>
            <th style="padding:8px 6px;text-align:center;font-size:12px;color:#5C635E;width:54px;">QTY</th>
            <th style="padding:8px 6px;text-align:right;font-size:12px;color:#5C635E;width:82px;">AMOUNT</th>
          </tr>
        </thead>
        <tbody>${buildItemRowsHtml(order.items)}</tbody>
      </table>
      <div style="margin-top:12px;padding:12px 14px;background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;font-size:14px;">
        <p style="margin:2px 0;color:#5C635E;">Subtotal: <strong>&#8377;${order.subtotal}</strong></p>
        <p style="margin:2px 0;color:#5C635E;">Delivery Fee: <strong>${escapeHtml(feeText)}</strong></p>
        <p style="margin:8px 0 0;font-size:16px;color:#1F4E3D;"><strong>Total Cash Payable (COD): &#8377;${order.total}</strong></p>
      </div>
      <p style="margin:14px 0 0;font-size:12px;color:#5C635E;line-height:1.5;">
        Return Policy: Returns accepted within 5–6 hours of delivery for undamaged, sealed items only (&#8377;10–&#8377;15 pickup fee).<br>
        Need help? Call <a href="tel:+919334942768" style="color:#1F4E3D;font-weight:600;">${escapeHtml(STORE_RULES.storePhone)}</a>
      </p>
    </div>
  `;

  return sendBrevoEmail({
    to: order.customer.email,
    subject: `Order Confirmed ${order.orderId} — ${STORE_RULES.storeName}`,
    text: plainBody,
    html: htmlBody,
  });
}

async function sendCustomerStatusEmail(order) {
  if (!order.customer.email) return { sent: false, note: "Customer did not provide an email." };
  if (!getBrevoConfig()) return { sent: false, note: "Brevo API not configured in environment variables." };

  let heading = `Order Update: ${order.status}`;
  let message = `Your order status is now ${order.status}.`;
  let amountLine = "";
  let policyLine = "";

  if (order.status === "Out for Delivery") {
    heading = "Your order is out for delivery";
    message = "Our delivery person is on the way. Please keep cash ready for Cash on Delivery.";
    amountLine = `Cash Payable (COD): ₹${order.total}`;
  } else if (order.status === "Delivered — Done") {
    heading = "Order delivered — thank you!";
    message = "Your order has been delivered and marked complete. Thank you for shopping with KR Mart.";
    amountLine = `Total Amount (COD): ₹${order.total}`;
    policyLine = "Return Policy: Within 5–6 hours for undamaged, sealed/unopened items only (₹10–₹15 pickup charge).";
  } else if (order.status === "Cancelled") {
    heading = "Your order has been cancelled";
    message = "This order has been cancelled. If you did not request this, please call our store.";
  } else if (order.status === "Returned") {
    heading = "Return processed";
    message = "Your order has been marked as Returned in our records.";
  }

  const plainBody = [
    `Hello ${order.customer.name},`,
    ``,
    message,
    `Order ID: ${order.orderId}`,
    `Status: ${order.status}`,
    amountLine,
    policyLine,
    ``,
    `Need help? Call ${STORE_RULES.storePhone}`,
  ].filter(Boolean).join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#FAF8F3;color:#1F2421;border:1px solid #E4DFD3;border-radius:10px;">
      <h2 style="margin:0 0 4px;color:#1F4E3D;">${escapeHtml(heading)}</h2>
      <p style="margin:0 0 14px;color:#5C635E;font-size:13px;">${escapeHtml(STORE_RULES.storeName)} &middot; ${escapeHtml(STORE_RULES.storeArea)}</p>
      <p style="margin:0 0 14px;font-size:14px;">Hello ${escapeHtml(order.customer.name)}, ${escapeHtml(message)}</p>
      <div style="background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;padding:14px;font-size:14px;">
        <p style="margin:0 0 4px;"><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
        <p style="margin:4px 0;"><strong>Status:</strong> <span style="color:#1F4E3D;font-weight:700;">${escapeHtml(order.status)}</span></p>
        ${amountLine ? `<p style="margin:6px 0 0;"><strong>${escapeHtml(amountLine)}</strong></p>` : ""}
      </div>
      ${policyLine ? `<p style="margin:12px 0 0;font-size:12px;color:#5C635E;">${escapeHtml(policyLine)}</p>` : ""}
      <p style="margin:14px 0 0;font-size:12px;color:#5C635E;">
        Need help? Call <a href="tel:+919334942768" style="color:#1F4E3D;font-weight:600;">${escapeHtml(STORE_RULES.storePhone)}</a>
      </p>
    </div>
  `;

  const ok = await sendBrevoEmail({
    to: order.customer.email,
    subject: `${STORE_RULES.storeName} — ${order.orderId}: ${order.status}`,
    text: plainBody,
    html: htmlBody,
  });

  return ok
    ? { sent: true, note: "Status email sent to customer." }
    : { sent: false, note: "Status saved, but email failed to send." };
}

async function sendOwnerReturnRequestEmail(order) {
  const rr = order.returnRequest;
  const plainBody = [
    `NEW RETURN REQUEST — ${STORE_RULES.storeName} (${STORE_RULES.storeArea})`,
    `Order ID: ${order.orderId}`,
    `Requested At: ${rr.requestedIstTime}`,
    ``,
    `Customer: ${order.customer.name}`,
    `Mobile: +91 ${order.customer.phone}`,
    order.customer.email ? `Email: ${order.customer.email}` : "",
    `Address: ${order.customer.address}`,
    `Order Amount: Rs.${order.total}`,
    ``,
    `Reason: ${rr.reason}`,
    rr.note ? `Note: ${rr.note}` : "",
    `Pickup Fee: ${rr.pickupFeeNote}`,
    ``,
    `Pickup aur refund complete hone ke baad /admin mein status 'Returned' mark karein.`,
  ].filter(Boolean).join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#FAF8F3;color:#1F2421;border:1px solid #E4DFD3;border-radius:10px;">
      <h2 style="margin:0 0 4px;color:#92400E;">New Return Request</h2>
      <p style="margin:0 0 16px;color:#5C635E;font-size:13px;">${escapeHtml(STORE_RULES.storeName)} &middot; ${escapeHtml(STORE_RULES.storeArea)} &middot; ${escapeHtml(rr.requestedIstTime)}</p>
      <div style="background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;padding:14px;font-size:14px;">
        <p style="margin:0 0 6px;"><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
        <p style="margin:4px 0;"><strong>Customer:</strong> ${escapeHtml(order.customer.name)}</p>
        <p style="margin:4px 0;"><strong>Mobile:</strong> <a href="tel:+91${escapeHtml(order.customer.phone)}" style="color:#1F4E3D;font-weight:600;">+91 ${escapeHtml(order.customer.phone)}</a></p>
        <p style="margin:4px 0;"><strong>Address:</strong> ${escapeHtml(order.customer.address)}</p>
        <p style="margin:4px 0;"><strong>Order Amount:</strong> &#8377;${order.total}</p>
        <hr style="border:0;border-top:1px solid #E4DFD3;margin:10px 0;">
        <p style="margin:4px 0;"><strong>Reason:</strong> ${escapeHtml(rr.reason)}</p>
        ${rr.note ? `<p style="margin:4px 0;"><strong>Customer Note:</strong> ${escapeHtml(rr.note)}</p>` : ""}
        <p style="margin:4px 0;"><strong>Pickup Fee:</strong> ${escapeHtml(rr.pickupFeeNote)}</p>
      </div>
      <p style="margin:12px 0 0;font-size:12px;color:#5C635E;">
        Pickup aur cash refund ke baad <strong>/admin</strong> mein is order ka status <strong>Returned</strong> mark karein.
      </p>
    </div>
  `;

  return sendBrevoEmail({
    to: STORE_RULES.ownerEmail,
    subject: `Return Request ${order.orderId} — ${rr.reason}`,
    text: plainBody,
    html: htmlBody,
  });
}

async function sendCustomerReturnRequestEmail(order) {
  if (!order.customer.email) return false;
  const rr = order.returnRequest;
  const plainBody = [
    `Hello ${order.customer.name},`,
    ``,
    `We have received your return request for order ${order.orderId}.`,
    `Reason: ${rr.reason}`,
    rr.note ? `Note: ${rr.note}` : "",
    `Pickup Fee: ${rr.pickupFeeNote}`,
    ``,
    `Please keep the item undamaged and sealed/unopened. Our delivery team will contact you for pickup and cash refund.`,
    `Need help? Call ${STORE_RULES.storePhone}`,
  ].filter(Boolean).join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#FAF8F3;color:#1F2421;border:1px solid #E4DFD3;border-radius:10px;">
      <h2 style="margin:0 0 4px;color:#1F4E3D;">Return Request Received</h2>
      <p style="margin:0 0 14px;color:#5C635E;font-size:13px;">${escapeHtml(STORE_RULES.storeName)} &middot; ${escapeHtml(STORE_RULES.storeArea)}</p>
      <p style="margin:0 0 14px;font-size:14px;">Hello ${escapeHtml(order.customer.name)}, aapke order ki return request mil gayi hai.</p>
      <div style="background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;padding:14px;font-size:14px;">
        <p style="margin:0 0 4px;"><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
        <p style="margin:4px 0;"><strong>Reason:</strong> ${escapeHtml(rr.reason)}</p>
        ${rr.note ? `<p style="margin:4px 0;"><strong>Note:</strong> ${escapeHtml(rr.note)}</p>` : ""}
        <p style="margin:4px 0;"><strong>Pickup Fee:</strong> ${escapeHtml(rr.pickupFeeNote)}</p>
      </div>
      <p style="margin:12px 0 0;font-size:12px;color:#5C635E;line-height:1.5;">
        Item undamaged aur sealed/unopened rakhein. Pickup check ke baad cash refund kar diya jayega.<br>
        Need help? Call <a href="tel:+919334942768" style="color:#1F4E3D;font-weight:600;">${escapeHtml(STORE_RULES.storePhone)}</a>
      </p>
    </div>
  `;

  return sendBrevoEmail({
    to: order.customer.email,
    subject: `Return Request Received — ${order.orderId}`,
    text: plainBody,
    html: htmlBody,
  });
}

async function sendOwnerCancelEmail(order) {
  const cancelTime = formatIstTime(order.cancelledAt || new Date().toISOString());
  const reason = order.cancelReason || "Not specified";

  const plainBody = [
    `ORDER CANCELLED BY CUSTOMER — ${STORE_RULES.storeName} (${STORE_RULES.storeArea})`,
    `Order ID: ${order.orderId}`,
    `Cancelled At: ${cancelTime}`,
    ``,
    `Customer: ${order.customer.name}`,
    `Mobile: +91 ${order.customer.phone}`,
    `Address: ${order.customer.address}`,
    `Order Amount: Rs.${order.total}`,
    `Reason: ${reason}`,
    ``,
    `Is order ko pack ya dispatch na karein.`,
  ].join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#FAF8F3;color:#1F2421;border:1px solid #E4DFD3;border-radius:10px;">
      <h2 style="margin:0 0 4px;color:#B91C1C;">Order Cancelled by Customer</h2>
      <p style="margin:0 0 16px;color:#5C635E;font-size:13px;">${escapeHtml(STORE_RULES.storeName)} &middot; ${escapeHtml(STORE_RULES.storeArea)} &middot; ${escapeHtml(cancelTime)}</p>
      <div style="background:#FFFEFB;border:1px solid #E4DFD3;border-radius:8px;padding:14px;font-size:14px;">
        <p style="margin:0 0 6px;"><strong>Order ID:</strong> ${escapeHtml(order.orderId)}</p>
        <p style="margin:4px 0;"><strong>Customer:</strong> ${escapeHtml(order.customer.name)}</p>
        <p style="margin:4px 0;"><strong>Mobile:</strong> <a href="tel:+91${escapeHtml(order.customer.phone)}" style="color:#1F4E3D;font-weight:600;">+91 ${escapeHtml(order.customer.phone)}</a></p>
        <p style="margin:4px 0;"><strong>Address:</strong> ${escapeHtml(order.customer.address)}</p>
        <p style="margin:4px 0;"><strong>Order Amount:</strong> &#8377;${order.total}</p>
        <p style="margin:8px 0 0;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>
      </div>
      <p style="margin:12px 0 0;font-size:12px;color:#B91C1C;font-weight:600;">
        Is order ko pack ya dispatch na karein.
      </p>
    </div>
  `;

  return sendBrevoEmail({
    to: STORE_RULES.ownerEmail,
    subject: `Cancelled ${order.orderId} — ₹${order.total} (${order.customer.name})`,
    text: plainBody,
    html: htmlBody,
  });
}

/* ---------------- HELPERS & OWNER SESSION AUTH ---------------- */
const SESSION_COOKIE = "kr_owner_session";
const SHORT_TTL_MS = 12 * 60 * 60 * 1000; // 12 ghante
const LONG_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 din

const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 8;
const BLOCK_DURATION_MS = 15 * 60 * 1000;

function normalizeIndianPhone(raw) {
  let digits = String(raw || "").replace(/[\s\-()]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return digits;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function slugifyProductId(name, packSize) {
  const base = `${name}-${packSize}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || `item-${crypto.randomBytes(3).toString("hex")}`;
}

function sanitizeImagePath(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (/^https?:\/\//i.test(val)) return val.slice(0, 500);
  const cleaned = val.replace(/^\/+/, "");
  if (/^images\/[a-zA-Z0-9._\-\/]+$/.test(cleaned) && !cleaned.includes("..")) {
    return cleaned;
  }
  return null;
}

function sanitizeTint(raw) {
  const val = String(raw || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(val) ? val.toUpperCase() : "#F2ECE0";
}

function safeEqual(a, b) {
  const hashA = crypto.createHash("sha256").update(String(a ?? "")).digest();
  const hashB = crypto.createHash("sha256").update(String(b ?? "")).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getOwnerAuthConfig() {
  const username = String(process.env.ADMIN_USERNAME || "").trim();
  const password = String(process.env.ADMIN_PASSWORD || "");
  const secret = String(process.env.ADMIN_SESSION_SECRET || "").trim();
  if (!username || !password || !secret) return null;
  return { username, password, secret };
}

function getCookie(req, name) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return "";
      }
    }
  }
  return "";
}

function isHttpsRequest(req) {
  return req.secure || req.headers["x-forwarded-proto"] === "https";
}

function getClientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "unknown";
}

function cleanExpiredLoginAttempts() {
  const now = Date.now();
  for (const [ip, rec] of loginAttempts.entries()) {
    if (rec.resetAt <= now) loginAttempts.delete(ip);
  }
}

function createSessionToken(username, secret, ttlMs) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + ttlMs })
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function getValidSession(req) {
  const cfg = getOwnerAuthConfig();
  const token = getCookie(req, SESSION_COOKIE);
  if (!cfg || !token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", cfg.secret)
    .update(payload)
    .digest("base64url");

  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.u || !data.exp || Date.now() > data.exp) return null;
    if (!safeEqual(data.u, cfg.username)) return null;
    return data;
  } catch {
    return null;
  }
}

function requireOwnerAuth(req, res, next) {
  const session = getValidSession(req);
  if (session) {
    req.owner = session.u;
    return next();
  }
  return res.status(401).json({ ok: false, error: "Login zaroori hai. Dobara login karein." });
}

function cleanExpiredCooldowns() {
  const now = Date.now();
  for (const [phone, expiresAt] of phoneCooldown.entries()) {
    if (expiresAt <= now) phoneCooldown.delete(phone);
  }
}

/* ---------------- CORS (Express 5 Safe) & STATIC ---------------- */
const ALLOWED_ORIGINS = new Set([
  "https://kr-mart-app.onrender.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
]);

if (process.env.ALLOWED_ORIGINS) {
  process.env.ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean)
    .forEach((o) => ALLOWED_ORIGINS.add(o));
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-admin-key");
  }
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json({ limit: "50kb" }));

/* Page guards — express.static se UPAR rakhein */
app.get("/owner-login", (req, res) => {
  if (getValidSession(req)) return res.redirect("/admin");
  return res.sendFile(path.join(__dirname, "public", "owner-login.html"));
});

app.get("/owner-login.html", (req, res) => {
  if (getValidSession(req)) return res.redirect("/admin");
  return res.sendFile(path.join(__dirname, "public", "owner-login.html"));
});

app.get("/admin", (req, res) => {
  if (!getValidSession(req)) return res.redirect("/owner-login");
  return res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/admin.html", (req, res) => {
  if (!getValidSession(req)) return res.redirect("/owner-login");
  return res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.use(express.static(path.join(__dirname, "public")));

/* ---------------- PUBLIC API ROUTES ---------------- */
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: `${STORE_RULES.storeName} API`,
    dbConnected: mongoose.connection.readyState === 1,
    emailConfigured: Boolean(getBrevoConfig()),
    ownerAuthConfigured: Boolean(getOwnerAuthConfig()),
    fcmConfigured: Boolean(fcmMessaging),
  });
});

app.get("/api/products", async (_req, res) => {
  try {
    const products = await Product.find({ active: true })
      .sort({ sortOrder: 1, name: 1 })
      .select("-_id id name category packSize price image tint sortOrder")
      .lean();
    res.json({ ok: true, products });
  } catch (err) {
    console.error("GET /api/products error:", err);
    res.status(500).json({ ok: false, error: "Could not load products." });
  }
});

app.post("/api/orders", async (req, res) => {
  try {
    const body = req.body || {};
    const customer = body.customer || {};

    const name = String(customer.name || "").trim();
    const phone = normalizeIndianPhone(customer.phone);
    const email = String(customer.email || "").trim().toLowerCase();
    const address = String(customer.address || "").trim();
    const landmark = String(customer.landmark || "").trim().slice(0, 150);
    const note = String(customer.note || "").trim().slice(0, 200);
    const rawSlot = String(body.slot || "").trim();
    const slot = ALLOWED_SLOTS.includes(rawSlot) ? rawSlot : ALLOWED_SLOTS[0];

    if (name.length < 2 || name.length > 80) {
      return res.status(400).json({ ok: false, error: "Please enter a valid full name." });
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ ok: false, error: "Enter a valid 10-digit Indian mobile number." });
    }
    if (email && (!isValidEmail(email) || email.length > 120)) {
      return res.status(400).json({ ok: false, error: "Enter a valid email address or leave it blank." });
    }
    if (address.length < 8 || address.length > 300) {
      return res.status(400).json({ ok: false, error: "Please enter a complete delivery address." });
    }

    cleanExpiredCooldowns();
    if (phoneCooldown.has(phone)) {
      return res.status(429).json({
        ok: false,
        error: "An order was just placed from this number. Please wait 20 seconds.",
      });
    }

    const incomingItems = Array.isArray(body.items) ? body.items : [];
    if (incomingItems.length === 0 || incomingItems.length > STORE_RULES.maxItemsPerOrder) {
      return res.status(400).json({ ok: false, error: "Cart items list is invalid." });
    }

    const requestedIds = incomingItems.map((row) => String(row && row.id ? row.id : "").trim());
    const dbProducts = await Product.find({ id: { $in: requestedIds }, active: true }).lean();
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    const verifiedItems = [];
    let subtotal = 0;

    for (const row of incomingItems) {
      const id = String(row && row.id ? row.id : "").trim();
      const product = productMap.get(id);
      const qty = Math.floor(Number(row && row.qty));

      if (!product || !Number.isFinite(qty) || qty < 1 || qty > STORE_RULES.maxQtyPerItem) {
        return res.status(400).json({ ok: false, error: `Invalid or unavailable item: ${id}` });
      }

      const lineTotal = product.price * qty;
      subtotal += lineTotal;
      verifiedItems.push({
        id,
        name: product.name,
        packSize: product.packSize,
        price: product.price,
        qty,
        lineTotal,
      });
    }

    // Free delivery on orders of ₹500 or more (₹25 below ₹500)
    const deliveryFee = subtotal >= STORE_RULES.freeDeliveryMin ? 0 : STORE_RULES.deliveryFee;
    const total = subtotal + deliveryFee;
    const nowIso = new Date().toISOString();
    const year = new Date().getFullYear();

    let orderId = "";
    let exists = true;
    while (exists) {
      orderId = `${STORE_RULES.orderPrefix}-${year}-${crypto.randomInt(10000, 100000)}`;
      exists = Boolean(await Order.exists({ orderId }));
    }

    const savedDoc = await Order.create({
      orderId,
      timestamp: nowIso,
      istTime: formatIstTime(nowIso),
      customer: { name, phone, email, address, landmark, note },
      slot,
      items: verifiedItems,
      subtotal,
      deliveryFee,
      total,
      status: "Confirmed — COD Pending",
    });

    const savedOrder = savedDoc.toObject();
    phoneCooldown.set(phone, Date.now() + STORE_RULES.rateLimitMs);

    Promise.all([
      sendOwnerEmail(savedOrder),
      sendCustomerOrderEmail(savedOrder),
      sendOwnerPushNotification({
        title: `New Order ${savedOrder.orderId} — ₹${savedOrder.total}`,
        body: `${savedOrder.customer.name} · ${savedOrder.items.length} item(s) · ${savedOrder.slot}`,
        data: { type: "new_order", orderId: savedOrder.orderId },
        tag: savedOrder.orderId,
      }),
    ]).catch((err) => console.error("Background order alert error:", err.message));

    return res.status(201).json({
      ok: true,
      orderId: savedOrder.orderId,
      timestamp: savedOrder.timestamp,
      items: savedOrder.items,
      subtotal: savedOrder.subtotal,
      deliveryFee: savedOrder.deliveryFee,
      total: savedOrder.total,
      status: savedOrder.status,
      ownerEmailSent: Boolean(getBrevoConfig()),
      customerEmailSent: Boolean(getBrevoConfig() && savedOrder.customer.email),
    });
  } catch (err) {
    console.error("POST /api/orders error:", err);
    return res.status(500).json({ ok: false, error: "Server error while saving order." });
  }
});

app.get("/api/orders/statuses", async (req, res) => {
  try {
    const rawIds = String(req.query.ids || "").trim();
    if (!rawIds) return res.json({ ok: true, statuses: {} });

    const idPattern = /^KR-\d{4}-\d{4,6}$/;
    const requested = rawIds
      .split(",")
      .map((s) => s.trim())
      .filter((s) => idPattern.test(s))
      .slice(0, 25);

    if (requested.length === 0) return res.json({ ok: true, statuses: {} });

    const orders = await Order.find(
      { orderId: { $in: requested } },
      { orderId: 1, status: 1, _id: 0 }
    ).lean();

    const statuses = {};
    for (const order of orders) {
      statuses[order.orderId] = order.status;
    }

    return res.json({ ok: true, statuses });
  } catch (err) {
    console.error("GET /api/orders/statuses error:", err);
    return res.status(500).json({ ok: false, error: "Could not read order statuses." });
  }
});

app.post("/api/orders/:orderId/return-request", async (req, res) => {
  try {
    const orderId = String(req.params.orderId || "").trim().toUpperCase();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const phone = normalizeIndianPhone(body.phone);
    const reason = String(body.reason || "").trim();
    const note = String(body.note || "").trim().slice(0, 400);

    if (!orderId) {
      return res.status(400).json({ ok: false, error: "Order ID required hai." });
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ ok: false, error: "Valid 10-digit Indian mobile number daalein." });
    }
    if (!RETURN_REASONS.includes(reason)) {
      return res.status(400).json({ ok: false, error: "Kripya ek valid return reason chunein." });
    }

    const target = await Order.findOne({ orderId });
    if (!target) {
      return res.status(404).json({ ok: false, error: "Order ID nahi mila." });
    }

    if (normalizeIndianPhone(target.customer && target.customer.phone) !== phone) {
      return res.status(403).json({ ok: false, error: "Order ID aur mobile number match nahi ho rahe." });
    }

    if (target.status === "Returned") {
      return res.status(409).json({ ok: false, error: "Ye order pehle hi Returned mark ho chuka hai." });
    }

    if (target.status !== "Delivered — Done") {
      return res.status(400).json({
        ok: false,
        error: "Return request sirf 'Delivered — Done' orders par hi ho sakti hai.",
      });
    }

    if (target.returnRequest && target.returnRequest.status === "Pending") {
      return res.status(409).json({
        ok: false,
        error: "Is order ki return request pehle se submit ho chuki hai.",
      });
    }

    const refTime = target.deliveredAt || target.updatedAt || target.timestamp;
    if (refTime) {
      const refMs = new Date(refTime).getTime();
      const maxWindowMs = STORE_RULES.returnWindowHours * 60 * 60 * 1000;
      if (!Number.isNaN(refMs) && Date.now() - refMs > maxWindowMs) {
        return res.status(400).json({
          ok: false,
          error: `Return window (${STORE_RULES.returnWindowHours} ghante) khatam ho chuka hai. Kripya shop par call karein.`,
        });
      }
    }

    const isShopFault =
      reason === "Damaged / Broken Item" ||
      reason === "Wrong Item Received" ||
      reason === "Expired / Quality Issue";

    const pickupFeeNote = isShopFault
      ? "₹0 (damaged/wrong item par usually fee nahi lagti)"
      : "₹10–₹15 return pickup fee applicable (unopened/sealed item)";

    const nowIso = new Date().toISOString();
    target.returnRequest = {
      status: "Pending",
      reason,
      note,
      pickupFeeNote,
      requestedAt: nowIso,
      requestedIstTime: formatIstTime(nowIso),
    };

    await target.save();
    const orderObj = target.toObject();

    Promise.all([
      sendOwnerReturnRequestEmail(orderObj),
      sendCustomerReturnRequestEmail(orderObj),
      sendOwnerPushNotification({
        title: `Return Request — ${orderObj.orderId}`,
        body: `${orderObj.customer.name} · ${orderObj.returnRequest.reason}`,
        data: { type: "return_request", orderId: orderObj.orderId },
        tag: `return-${orderObj.orderId}`,
      }),
    ]).catch((err) => console.error("Background return alert error:", err.message));

    return res.json({
      ok: true,
      message: "Return request submit ho gayi hai. Pickup ke liye shop se jald contact kiya jayega.",
      pickupFeeNote: orderObj.returnRequest.pickupFeeNote,
      ownerEmailSent: Boolean(getBrevoConfig()),
      customerEmailSent: Boolean(getBrevoConfig() && orderObj.customer.email),
    });
  } catch (err) {
    console.error("POST /api/orders/:orderId/return-request error:", err);
    return res.status(500).json({ ok: false, error: "Server error while submitting return request." });
  }
});

app.post("/api/orders/:orderId/cancel", async (req, res) => {
  try {
    const orderId = String(req.params.orderId || "").trim().toUpperCase();
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const phone = normalizeIndianPhone(body.phone);
    const reason = String(body.reason || "").trim().slice(0, 200);

    if (!orderId) {
      return res.status(400).json({ ok: false, error: "Order ID required hai." });
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      return res.status(400).json({ ok: false, error: "Valid 10-digit Indian mobile number daalein." });
    }

    const target = await Order.findOne({ orderId });
    if (!target) {
      return res.status(404).json({ ok: false, error: "Order ID nahi mila." });
    }

    if (normalizeIndianPhone(target.customer && target.customer.phone) !== phone) {
      return res.status(403).json({ ok: false, error: "Order ID aur mobile number match nahi ho rahe." });
    }

    if (target.status === "Cancelled") {
      return res.status(409).json({ ok: false, error: "Ye order pehle hi cancel ho chuka hai." });
    }
    if (target.status === "Out for Delivery") {
      return res.status(400).json({
        ok: false,
        error: "Order out for delivery ho chuka hai. Cancel karne ke liye shop par call karein.",
      });
    }
    if (target.status === "Delivered — Done") {
      return res.status(400).json({
        ok: false,
        error: "Ye order deliver ho chuka hai. Ab Cancel nahi, 'Return Order' button use karein.",
      });
    }
    if (target.status === "Returned") {
      return res.status(400).json({ ok: false, error: "Ye order pehle hi Returned mark ho chuka hai." });
    }
    if (target.status !== "Confirmed — COD Pending") {
      return res.status(400).json({
        ok: false,
        error: "Ye order ab cancel nahi ho sakta. Kripya shop par call karein.",
      });
    }

    const nowIso = new Date().toISOString();
    target.status = "Cancelled";
    target.updatedAt = nowIso;
    target.cancelledAt = nowIso;
    target.cancelledBy = "customer";
    target.cancelReason = reason || "Cancelled by customer";

    await target.save();
    const orderObj = target.toObject();

    Promise.all([
      sendOwnerCancelEmail(orderObj),
      sendCustomerStatusEmail(orderObj),
      sendOwnerPushNotification({
        title: `Order Cancelled — ${orderObj.orderId}`,
        body: `${orderObj.customer.name} · ₹${orderObj.total} · ${orderObj.cancelReason}`,
        data: { type: "order_cancelled", orderId: orderObj.orderId },
        tag: `cancel-${orderObj.orderId}`,
      }),
    ]).catch((err) => console.error("Background cancel alert error:", err.message));

    return res.json({
      ok: true,
      message: `Order ${orderObj.orderId} cancel ho gaya hai.`,
      orderId: orderObj.orderId,
      status: orderObj.status,
      ownerEmailSent: Boolean(getBrevoConfig()),
      customerEmailSent: Boolean(getBrevoConfig() && orderObj.customer.email),
    });
  } catch (err) {
    console.error("POST /api/orders/:orderId/cancel error:", err);
    return res.status(500).json({ ok: false, error: "Server error while cancelling order." });
  }
});

/* ---------------- OWNER AUTH API ROUTES ---------------- */
app.post("/api/owner/login", (req, res) => {
  const cfg = getOwnerAuthConfig();
  if (!cfg) {
    return res.status(500).json({
      ok: false,
      error: "Server par ADMIN_USERNAME, ADMIN_PASSWORD ya ADMIN_SESSION_SECRET set nahi hai.",
    });
  }

  cleanExpiredLoginAttempts();
  const ip = getClientIp(req);
  const now = Date.now();
  const record = loginAttempts.get(ip);

  if (record && now < record.resetAt && record.count >= MAX_LOGIN_ATTEMPTS) {
    return res.status(429).json({
      ok: false,
      error: "Bahut zyada galat koshish. 15 minute baad dobara try karein.",
    });
  }

  const { username, password, remember } = req.body || {};
  const userOk = typeof username === "string" && safeEqual(username.trim(), cfg.username);
  const passOk = typeof password === "string" && safeEqual(password, cfg.password);

  if (!userOk || !passOk) {
    const nextCount = record && now < record.resetAt ? record.count + 1 : 1;
    loginAttempts.set(ip, {
      count: nextCount,
      resetAt: now + BLOCK_DURATION_MS,
    });
    return res.status(401).json({ ok: false, error: "Galat username ya password." });
  }

  loginAttempts.delete(ip);

  const ttlMs = remember ? LONG_TTL_MS : SHORT_TTL_MS;
  const token = createSessionToken(cfg.username, cfg.secret, ttlMs);

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: ttlMs,
  });

  return res.json({ ok: true, username: cfg.username });
});

app.post("/api/owner/logout", (req, res) => {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttpsRequest(req),
    path: "/",
  });
  return res.json({ ok: true });
});

app.get("/api/owner/me", (req, res) => {
  const session = getValidSession(req);
  if (!session) return res.status(401).json({ ok: false, loggedIn: false });
  return res.json({ ok: true, loggedIn: true, username: session.u });
});

/* ---------------- OWNER DEVICE PUSH ROUTES ---------------- */
app.post("/api/admin/register-device", requireOwnerAuth, async (req, res) => {
  try {
    const token = String((req.body && req.body.token) || "").trim();
    const platform = String((req.body && req.body.platform) || "android").trim().slice(0, 20);

    if (!token || token.length < 20 || token.length > 4096) {
      return res.status(400).json({ ok: false, error: "Invalid device token." });
    }

    await DeviceToken.findOneAndUpdate(
      { token },
      { token, platform, username: req.owner || "", lastSeenAt: new Date() },
      { upsert: true, new: true }
    );

    return res.json({ ok: true, fcmConfigured: Boolean(fcmMessaging) });
  } catch (err) {
    console.error("POST /api/admin/register-device error:", err);
    return res.status(500).json({ ok: false, error: "Could not save device token." });
  }
});

app.delete("/api/admin/unregister-device", requireOwnerAuth, async (req, res) => {
  try {
    const token = String((req.body && req.body.token) || "").trim();
    if (token) {
      await DeviceToken.deleteOne({ token });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/unregister-device error:", err);
    return res.status(500).json({ ok: false, error: "Could not remove device token." });
  }
});

app.post("/api/admin/test-notification", requireOwnerAuth, async (_req, res) => {
  try {
    if (!fcmMessaging) {
      return res.status(503).json({
        ok: false,
        error: "Firebase server par configured nahi hai (FIREBASE_SERVICE_ACCOUNT check karein).",
      });
    }

    const result = await sendOwnerPushNotification({
      title: "KR Mart Test Alert",
      body: "Push notifications kaam kar rahe hain! Naya order aate hi yahin alert milega.",
      data: { type: "test" },
      tag: "kr-mart-test",
    });

    if (result.totalTokens === 0) {
      return res.status(400).json({
        ok: false,
        error: "Abhi koi Owner phone registered nahi hai. KR Mart Owner app mein login karke alerts allow karein.",
      });
    }

    if (result.sent === 0) {
      return res.status(500).json({
        ok: false,
        error: result.note || "Test notification send nahi hua.",
      });
    }

    return res.json({
      ok: true,
      message: `Test alert ${result.sent} device(s) par bhej diya gaya.`,
    });
  } catch (err) {
    console.error("POST /api/admin/test-notification error:", err);
    return res.status(500).json({ ok: false, error: "Test notification error." });
  }
});

/* ---------------- OWNER ADMIN API ROUTES ---------------- */
app.get("/api/admin/orders", requireOwnerAuth, async (_req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).lean();
    res.json({ ok: true, orders, allowedStatuses: ALLOWED_STATUSES });
  } catch (err) {
    console.error("GET /api/admin/orders error:", err);
    res.status(500).json({ ok: false, error: "Could not read orders." });
  }
});

app.get("/api/admin/return-requests", requireOwnerAuth, async (_req, res) => {
  try {
    const orders = await Order.find({
      "returnRequest.status": "Pending",
      status: { $ne: "Returned" },
    }).lean();

    const pending = orders
      .map((o) => ({
        orderId: o.orderId,
        customerName: (o.customer && o.customer.name) || "Customer",
        phone: (o.customer && o.customer.phone) || "",
        total: o.total,
        status: o.status,
        returnRequest: o.returnRequest,
      }))
      .sort(
        (a, b) =>
          new Date(b.returnRequest.requestedAt) -
          new Date(a.returnRequest.requestedAt)
      );

    return res.json({ ok: true, requests: pending });
  } catch (err) {
    console.error("GET /api/admin/return-requests error:", err);
    return res.status(500).json({ ok: false, error: "Could not read return requests." });
  }
});

app.patch("/api/admin/orders/:orderId/status", requireOwnerAuth, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || "").trim();
    const newStatus = String((req.body && req.body.status) || "").trim();

    if (!ALLOWED_STATUSES.includes(newStatus)) {
      return res.status(400).json({ ok: false, error: "Invalid status value." });
    }

    const target = await Order.findOne({ orderId });
    if (!target) {
      return res.status(404).json({ ok: false, error: "Order not found." });
    }

    const prevStatus = target.status;
    const nowIso = new Date().toISOString();
    target.status = newStatus;
    target.updatedAt = nowIso;

    if (newStatus === "Delivered — Done" && prevStatus !== "Delivered — Done") {
      target.deliveredAt = nowIso;
    }
    if (
      newStatus === "Returned" &&
      target.returnRequest &&
      target.returnRequest.status === "Pending"
    ) {
      target.returnRequest.status = "Completed";
      target.returnRequest.resolvedAt = nowIso;
    }

    await target.save();
    const orderObj = target.toObject();

    let emailNote = "Status unchanged or no email trigger for this status.";
    let emailSent = false;
    if (
      prevStatus !== newStatus &&
      STATUSES_WITH_CUSTOMER_EMAIL.includes(newStatus)
    ) {
      if (orderObj.customer && orderObj.customer.email) {
        if (getBrevoConfig()) {
          emailSent = true;
          emailNote = "Status saved. Customer email triggered via Brevo.";
          sendCustomerStatusEmail(orderObj).catch((err) =>
            console.error("Background status email error:", err.message)
          );
        } else {
          emailNote = "Status saved, but Brevo API key is not configured.";
        }
      } else {
        emailNote = "Customer did not provide an email.";
      }
    }

    return res.json({
      ok: true,
      order: orderObj,
      emailSent,
      emailNote,
    });
  } catch (err) {
    console.error("PATCH /api/admin/orders/:orderId/status error:", err);
    return res.status(500).json({ ok: false, error: "Could not update status." });
  }
});

/* ---------------- OWNER ADMIN PRODUCT ROUTES ---------------- */
app.get("/api/admin/products", requireOwnerAuth, async (_req, res) => {
  try {
    const products = await Product.find()
      .sort({ sortOrder: 1, name: 1 })
      .select("-_id id name category packSize price image tint active sortOrder")
      .lean();
    res.json({ ok: true, products });
  } catch (err) {
    console.error("GET /api/admin/products error:", err);
    res.status(500).json({ ok: false, error: "Could not load products." });
  }
});

app.post("/api/admin/products", requireOwnerAuth, async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || "").trim();
    const category = String(b.category || "").trim();
    const packSize = String(b.packSize || "").trim();
    const price = Number(b.price);
    const image = sanitizeImagePath(b.image);
    const tint = sanitizeTint(b.tint);
    const active = b.active !== false;
    const sortOrder = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 100;

    if (!name || !category || !packSize || !Number.isFinite(price) || price < 1) {
      return res.status(400).json({ ok: false, error: "Name, category, pack size aur valid price (₹1+) required hain." });
    }
    if (image === null) {
      return res.status(400).json({ ok: false, error: "Image path sirf https://... ya images/filename.png format mein hona chahiye." });
    }

    let id = b.id ? slugifyProductId(String(b.id), "") : slugifyProductId(name, packSize);
    if (await Product.exists({ id })) {
      id = `${id}-${crypto.randomBytes(2).toString("hex")}`;
    }

    const created = await Product.create({
      id,
      name,
      category,
      packSize,
      price: Math.round(price),
      image,
      tint,
      active,
      sortOrder,
    });

    const out = created.toObject();
    delete out._id;
    return res.status(201).json({ ok: true, product: out });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({ ok: false, error: "Ye product ID pehle se exist karta hai." });
    }
    console.error("POST /api/admin/products error:", err);
    return res.status(500).json({ ok: false, error: "Could not create product." });
  }
});

app.put("/api/admin/products/:id", requireOwnerAuth, async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const b = req.body || {};
    const name = String(b.name || "").trim();
    const category = String(b.category || "").trim();
    const packSize = String(b.packSize || "").trim();
    const price = Number(b.price);
    const image = sanitizeImagePath(b.image);
    const tint = sanitizeTint(b.tint);
    const active = b.active !== false;
    const sortOrder = Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : 100;

    if (!name || !category || !packSize || !Number.isFinite(price) || price < 1) {
      return res.status(400).json({ ok: false, error: "Name, category, pack size aur valid price (₹1+) required hain." });
    }
    if (image === null) {
      return res.status(400).json({ ok: false, error: "Image path sirf https://... ya images/filename.png format mein hona chahiye." });
    }

    const updated = await Product.findOneAndUpdate(
      { id },
      { name, category, packSize, price: Math.round(price), image, tint, active, sortOrder },
      { new: true, runValidators: true }
    )
      .select("-_id id name category packSize price image tint active sortOrder")
      .lean();

    if (!updated) {
      return res.status(404).json({ ok: false, error: "Product nahi mila." });
    }
    return res.json({ ok: true, product: updated });
  } catch (err) {
    console.error("PUT /api/admin/products/:id error:", err);
    return res.status(500).json({ ok: false, error: "Could not update product." });
  }
});

app.delete("/api/admin/products/:id", requireOwnerAuth, async (req, res) => {
  try {
    const id = String(req.params.id || "").trim();
    const deleted = await Product.findOneAndDelete({ id });
    if (!deleted) {
      return res.status(404).json({ ok: false, error: "Product nahi mila." });
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/admin/products/:id error:", err);
    return res.status(500).json({ ok: false, error: "Could not delete product." });
  }
});

app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ ok: false, error: "Invalid JSON payload." });
  }
  next(err);
});

/* ---------------- START SERVER ---------------- */
async function startServer() {
  const mongoUri = String(process.env.MONGODB_URI || "").trim();
  if (!mongoUri) {
    console.error("ERROR: MONGODB_URI is missing in environment variables!");
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB Atlas!");
    await seedDefaultProducts();
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    process.exit(1);
  }

  initFirebase();

  app.listen(PORT, "0.0.0.0", (err) => {
    if (err) {
      console.error("Server start error:", err.message);
      process.exit(1);
    }
    console.log(`KR Mart running on port ${PORT}`);
    console.log(`Owner login: /owner-login`);
    console.log(`Owner dashboard: /admin`);
  });
}

startServer();
