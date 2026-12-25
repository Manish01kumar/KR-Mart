/* =========================================================
   KR MART — NODE.JS + EXPRESS + MONGODB ATLAS BACKEND
   Stores orders safely in MongoDB Atlas (via Mongoose)
   Sends Gmail alerts via Nodemailer (requires Gmail App Password in .env)
   ========================================================= */

"use strict";

require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const nodemailer = require("nodemailer");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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

/* Keep synced with PRODUCTS in public/script.js */
const PRODUCT_CATALOG = {
  "atta-5kg": { name: "Chakki Fresh Atta", packSize: "5 kg", price: 235 },
  "basmati-rice-1kg": { name: "Basmati Rice", packSize: "1 kg", price: 115 },
  "toor-dal-1kg": { name: "Arhar / Toor Dal", packSize: "1 kg", price: 155 },
  "moong-dal-1kg": { name: "Moong Dal Dhuli", packSize: "1 kg", price: 128 },
  "mustard-oil-1l": { name: "Mustard Oil", packSize: "1 L", price: 165 },
  "desi-ghee-500ml": { name: "Desi Ghee", packSize: "500 ml", price: 320 },
  "iodised-salt-1kg": { name: "Iodised Salt", packSize: "1 kg", price: 28 },
  "sugar-1kg": { name: "Sugar", packSize: "1 kg", price: 46 },
  "haldi-powder-200g": { name: "Haldi Powder", packSize: "200 g", price: 64 },
  "lal-mirch-200g": { name: "Lal Mirch Powder", packSize: "200 g", price: 78 },
  "assam-tea-250g": { name: "Assam Leaf Tea", packSize: "250 g", price: 145 },
  "parle-g-pack": { name: "Parle-G", packSize: "Family Pack", price: 45 },
  "instant-noodles-4pack": { name: "Instant Noodles", packSize: "4-Pack", price: 58 },
  "salted-butter-100g": { name: "Salted Butter", packSize: "100 g", price: 58 },
  "detergent-powder-1kg": { name: "Detergent Powder", packSize: "1 kg", price: 95 },
  "dishwash-bar-3pack": { name: "Dishwash Bar", packSize: "3-Pack", price: 52 },
};

/* ---------------- MONGODB SCHEMA & MODEL ---------------- */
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

const Order = mongoose.model("Order", orderSchema);
const phoneCooldown = new Map();

/* ---------------- EMAIL SETUP ---------------- */
function getTransporter() {
  const user = String(process.env.GMAIL_USER || "").trim();
  const pass = String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (!user || !pass || pass === "your_16_char_app_password") {
    return null;
  }
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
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
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("[Email skipped] Set GMAIL_USER and GMAIL_APP_PASSWORD in .env to enable email alerts.");
    return false;
  }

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

  try {
    await transporter.sendMail({
      from: `"${STORE_RULES.storeName}" <${process.env.GMAIL_USER}>`,
      to: STORE_RULES.ownerEmail,
      subject: `New COD Order ${order.orderId} — ₹${order.total} (${order.customer.name})`,
      text: plainBody,
      html: htmlBody,
    });
    return true;
  } catch (err) {
    console.error("Owner email error:", err.message);
    return false;
  }
}

async function sendCustomerOrderEmail(order) {
  if (!order.customer.email) return false;
  const transporter = getTransporter();
  if (!transporter) return false;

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

  try {
    await transporter.sendMail({
      from: `"${STORE_RULES.storeName}" <${process.env.GMAIL_USER}>`,
      to: order.customer.email,
      subject: `Order Confirmed ${order.orderId} — ${STORE_RULES.storeName}`,
      text: plainBody,
      html: htmlBody,
    });
    return true;
  } catch (err) {
    console.error("Customer confirmation email error:", err.message);
    return false;
  }
}

async function sendCustomerStatusEmail(order) {
  if (!order.customer.email) return { sent: false, note: "Customer did not provide an email." };
  const transporter = getTransporter();
  if (!transporter) return { sent: false, note: "Gmail SMTP not configured in .env." };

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

  try {
    await transporter.sendMail({
      from: `"${STORE_RULES.storeName}" <${process.env.GMAIL_USER}>`,
      to: order.customer.email,
      subject: `${STORE_RULES.storeName} — ${order.orderId}: ${order.status}`,
      text: plainBody,
      html: htmlBody,
    });
    return { sent: true, note: "Status email sent to customer." };
  } catch (err) {
    console.error("Customer status email error:", err.message);
    return { sent: false, note: "Status saved, but email failed to send." };
  }
}

async function sendOwnerReturnRequestEmail(order) {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("[Email skipped] Set GMAIL_USER and GMAIL_APP_PASSWORD in .env to enable return alerts.");
    return false;
  }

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

  try {
    await transporter.sendMail({
      from: `"${STORE_RULES.storeName}" <${process.env.GMAIL_USER}>`,
      to: STORE_RULES.ownerEmail,
      subject: `Return Request ${order.orderId} — ${rr.reason}`,
      text: plainBody,
      html: htmlBody,
    });
    return true;
  } catch (err) {
    console.error("Owner return request email error:", err.message);
    return false;
  }
}

async function sendCustomerReturnRequestEmail(order) {
  if (!order.customer.email) return false;
  const transporter = getTransporter();
  if (!transporter) return false;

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

  try {
    await transporter.sendMail({
      from: `"${STORE_RULES.storeName}" <${process.env.GMAIL_USER}>`,
      to: order.customer.email,
      subject: `Return Request Received — ${order.orderId}`,
      text: plainBody,
      html: htmlBody,
    });
    return true;
  } catch (err) {
    console.error("Customer return request email error:", err.message);
    return false;
  }
}

async function sendOwnerCancelEmail(order) {
  const transporter = getTransporter();
  if (!transporter) {
    console.warn("[Email skipped] Set GMAIL_USER and GMAIL_APP_PASSWORD in .env to enable cancel alerts.");
    return false;
  }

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

  try {
    await transporter.sendMail({
      from: `"${STORE_RULES.storeName}" <${process.env.GMAIL_USER}>`,
      to: STORE_RULES.ownerEmail,
      subject: `Cancelled ${order.orderId} — ₹${order.total} (${order.customer.name})`,
      text: plainBody,
      html: htmlBody,
    });
    return true;
  } catch (err) {
    console.error("Owner cancel email error:", err.message);
    return false;
  }
}

/* ---------------- HELPERS & AUTH ---------------- */
function normalizeIndianPhone(raw) {
  let digits = String(raw || "").replace(/[\s\-()]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return digits;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
}

function verifyAdminKey(req, res, next) {
  const configuredKey = String(process.env.ADMIN_KEY || "").trim();
  if (!configuredKey || configuredKey === "change_this_to_a_strong_password") {
    return res.status(503).json({
      ok: false,
      error: "Please set a strong ADMIN_KEY inside your .env file first.",
    });
  }

  const providedKey = String(req.get("x-admin-key") || "").trim();
  if (!providedKey) {
    return res.status(401).json({ ok: false, error: "Admin password required." });
  }

  const expectedHash = crypto.createHash("sha256").update(configuredKey).digest();
  const actualHash = crypto.createHash("sha256").update(providedKey).digest();
  if (!crypto.timingSafeEqual(expectedHash, actualHash)) {
    return res.status(401).json({ ok: false, error: "Incorrect admin password." });
  }

  next();
}

function cleanExpiredCooldowns() {
  const now = Date.now();
  for (const [phone, expiresAt] of phoneCooldown.entries()) {
    if (expiresAt <= now) phoneCooldown.delete(phone);
  }
}

/* ---------------- MIDDLEWARE & STATIC FILES ---------------- */
app.use(express.json({ limit: "50kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/admin", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

/* ---------------- PUBLIC API ROUTES ---------------- */
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: `${STORE_RULES.storeName} API`,
    dbConnected: mongoose.connection.readyState === 1,
  });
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

    const verifiedItems = [];
    let subtotal = 0;

    for (const row of incomingItems) {
      const id = String(row && row.id ? row.id : "");
      const product = PRODUCT_CATALOG[id];
      const qty = Math.floor(Number(row && row.qty));

      if (!product || !Number.isFinite(qty) || qty < 1 || qty > STORE_RULES.maxQtyPerItem) {
        return res.status(400).json({ ok: false, error: `Invalid item or quantity: ${id}` });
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

    // Send emails in background so response does not time out on Render
    Promise.all([
      sendOwnerEmail(savedOrder),
      sendCustomerOrderEmail(savedOrder),
    ]).catch((err) => console.error("Background order email error:", err.message));

    return res.status(201).json({
      ok: true,
      orderId: savedOrder.orderId,
      timestamp: savedOrder.timestamp,
      items: savedOrder.items,
      subtotal: savedOrder.subtotal,
      deliveryFee: savedOrder.deliveryFee,
      total: savedOrder.total,
      status: savedOrder.status,
      ownerEmailSent: true,
      customerEmailSent: Boolean(savedOrder.customer.email),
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

    // Send emails in background so response does not time out on Render
    Promise.all([
      sendOwnerReturnRequestEmail(orderObj),
      sendCustomerReturnRequestEmail(orderObj),
    ]).catch((err) => console.error("Background return email error:", err.message));

    return res.json({
      ok: true,
      message: "Return request submit ho gayi hai. Pickup ke liye shop se jald contact kiya jayega.",
      pickupFeeNote: orderObj.returnRequest.pickupFeeNote,
      ownerEmailSent: true,
      customerEmailSent: Boolean(orderObj.customer.email),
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

    // Send emails in background so response does not time out on Render
    Promise.all([
      sendOwnerCancelEmail(orderObj),
      sendCustomerStatusEmail(orderObj),
    ]).catch((err) => console.error("Background cancel email error:", err.message));

    return res.json({
      ok: true,
      message: `Order ${orderObj.orderId} cancel ho gaya hai.`,
      orderId: orderObj.orderId,
      status: orderObj.status,
      ownerEmailSent: true,
      customerEmailSent: Boolean(orderObj.customer.email),
    });
  } catch (err) {
    console.error("POST /api/orders/:orderId/cancel error:", err);
    return res.status(500).json({ ok: false, error: "Server error while cancelling order." });
  }
});

/* ---------------- OWNER ADMIN API ROUTES ---------------- */
app.get("/api/admin/orders", verifyAdminKey, async (_req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).lean();
    res.json({ ok: true, orders, allowedStatuses: ALLOWED_STATUSES });
  } catch (err) {
    console.error("GET /api/admin/orders error:", err);
    res.status(500).json({ ok: false, error: "Could not read orders." });
  }
});

app.get("/api/admin/return-requests", verifyAdminKey, async (_req, res) => {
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

app.patch("/api/admin/orders/:orderId/status", verifyAdminKey, async (req, res) => {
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
        emailSent = true;
        emailNote = "Status saved. Customer email triggered in background.";
        sendCustomerStatusEmail(orderObj).catch((err) =>
          console.error("Background status email error:", err.message)
        );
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
    console.error("ERROR: MONGODB_URI is missing in your .env file!");
    process.exit(1);
  }

  try {
    await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB Atlas!");
  } catch (err) {
    console.error("MongoDB connection error:", err.message);
    process.exit(1);
  }

  app.listen(PORT, (err) => {
    if (err) {
      console.error("Server start error:", err.message);
      process.exit(1);
    }
    console.log(`KR Mart running at http://localhost:${PORT}`);
    console.log(`Owner dashboard: http://localhost:${PORT}/admin`);
  });
}

startServer();
