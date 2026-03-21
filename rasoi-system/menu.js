// menu.js — QR Ordering Logic (Pure JS, Modular)

import { db } from './firebase.js';
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  doc,
  getDoc,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ─── URL Params ────────────────────────────────────────────────
function getURLParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    table: parseInt(params.get("table")) || null,
    token: params.get("token") || null,
  };
}

// ─── QR Token Validator ────────────────────────────────────────
/**
 * Fetches cafes/cafe1/tables/{tableId} and compares token.
 * @param {string|number} tableId
 * @param {string} urlToken
 * @returns {Promise<boolean>}
 */
async function validateQRToken(tableId, urlToken) {
  if (!tableId || !urlToken) return false;
  try {
    const docId = "table" + tableId;
    const snap = await getDoc(doc(db, "cafes", "cafe1", "tables", docId));
    
    if (!snap.exists()) {
      console.log(`Debug: No document found for table ${docId}`);
      return false;
    }

    const firestoreToken = snap.data().token;

    console.log(`Debug: Fetched token from Firestore ->`, firestoreToken);
    console.log(`Debug: URL token ->`, urlToken);

    return firestoreToken === urlToken;
  } catch (e) {
    console.error('QR validation error:', e);
    return false;
  }
}

// ─── Opening Hours Checker ─────────────────────────────────────
/**
 * Fetches cafes/cafe1 and checks if the café is currently open.
 * @returns {Promise<{ isOpen: boolean, message: string }>}
 */
async function checkOpeningHours() {
  try {
    const snap = await getDoc(doc(db, 'cafes/cafe1'));
    if (!snap.exists()) return { isOpen: true, message: '' }; // fail open if doc missing

    const { open, openFrom, openUntil } = snap.data();

    // Explicit closed flag
    if (open === false) {
      return { isOpen: false, message: 'We are currently closed.' };
    }

    // Time-window check (openFrom / openUntil are "HH:MM" strings, e.g. "09:00")
    if (openFrom && openUntil) {
      const now = new Date();
      const [fH, fM] = openFrom.split(':').map(Number);
      const [tH, tM] = openUntil.split(':').map(Number);
      const nowMins  = now.getHours() * 60 + now.getMinutes();
      const fromMins = fH * 60 + fM;
      const untilMins = tH * 60 + tM;

      if (nowMins < fromMins || nowMins >= untilMins) {
        return {
          isOpen: false,
          message: `We are currently closed. We open at ${openFrom} and close at ${openUntil}.`,
        };
      }
    }

    return { isOpen: true, message: '' };
  } catch (e) {
    console.error('Opening hours check error:', e);
    return { isOpen: true, message: '' }; // fail open on error
  }
}

// ─── Geofencing ────────────────────────────────────────────────
/** Haversine distance in metres between two lat/lng points. */
function haversineMetres(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Wraps navigator.geolocation.getCurrentPosition in a Promise. */
function getUserPosition(timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('UNSUPPORTED'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: 0,
    });
  });
}

/**
 * Fetches cafes/cafe1 lat/lng, gets user position, checks ≤150 m.
 * @returns {Promise<{ allowed: boolean, message: string }>}
 */
async function checkGeofence() {
  // 1. Get café location from Firestore
  let cafeLat, cafeLng;
  try {
    const snap = await getDoc(doc(db, 'cafes/cafe1'));
    if (!snap.exists()) return { allowed: true, message: '' }; // fail open
    const data = snap.data();
    cafeLat = data.lat;
    cafeLng = data.lng;
    if (cafeLat == null || cafeLng == null) return { allowed: true, message: '' }; // not configured
  } catch (e) {
    console.error('Geofence Firestore error:', e);
    return { allowed: true, message: '' };
  }

  // 2. Get user position
  let position;
  try {
    position = await getUserPosition();
  } catch (e) {
    // Permission denied or not available — fail open with a soft message
    const code = e.code; // 1=PERMISSION_DENIED, 2=UNAVAILABLE, 3=TIMEOUT
    if (code === 1) {
      return {
        allowed: false,
        message: 'Location permission denied. Please allow location access to order.',
      };
    }
    console.warn('Geolocation error:', e.message);
    return { allowed: true, message: '' }; // unavailable/timeout → fail open
  }

  // 3. Calculate distance
  const { latitude, longitude } = position.coords;
  const dist = haversineMetres(latitude, longitude, cafeLat, cafeLng);

  if (dist > 150) {
    return {
      allowed: false,
      message: 'You must be inside the café to order.',
    };
  }

  return { allowed: true, message: '' };
}

// ─── Menu Fetcher ──────────────────────────────────────────────
async function fetchMenuItems() {
  const menuRef = collection(db, "cafes/cafe1/menu");
  const q = query(
    menuRef,
    where("orderableViaQR", "==", true),
    where("soldOut", "==", false)
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

// ─── Cart ──────────────────────────────────────────────────────
const cart = {}; // { itemId: { item, quantity } }

function addToCart(item) {
  if (cart[item.id]) {
    cart[item.id].quantity += 1;
  } else {
    cart[item.id] = { item, quantity: 1 };
  }
  onCartUpdate();
}

function increaseQty(itemId) {
  if (cart[itemId]) {
    cart[itemId].quantity += 1;
    onCartUpdate();
  }
}

function decreaseQty(itemId) {
  if (!cart[itemId]) return;
  cart[itemId].quantity -= 1;
  if (cart[itemId].quantity <= 0) {
    delete cart[itemId];
  }
  onCartUpdate();
}

function getCartItems() {
  return Object.values(cart);
}

function getCartTotal() {
  return getCartItems().reduce(
    (total, { item, quantity }) => total + (item.price || 0) * quantity,
    0
  );
}

function clearCart() {
  Object.keys(cart).forEach((key) => delete cart[key]);
  onCartUpdate();
}

// Override this in menu.html to react to cart changes
function onCartUpdate() {
  if (typeof window.renderCart === "function") {
    window.renderCart(getCartItems(), getCartTotal());
  }
}

// ─── Order Builder ─────────────────────────────────────────────
function buildOrder(customerName, tableNumber) {
  const items = getCartItems().map(({ item, quantity }) => ({
    itemId: item.id,
    name: item.name,
    emoji: item.emoji || "",
    price: item.price || 0,
    quantity,
    subtotal: (item.price || 0) * quantity,
  }));

  return {
    customer: customerName,
    table: tableNumber,
    items,
    status: "new",
    total: getCartTotal(),
    createdAt: Timestamp.now(),
  };
}

// ─── Order Saver ───────────────────────────────────────────────
async function placeOrder(customerName, tableNumber) {
  if (!customerName || !tableNumber) {
    throw new Error("Customer name and table number are required.");
  }
  if (getCartItems().length === 0) {
    throw new Error("Cart is empty.");
  }

  const order = buildOrder(customerName, tableNumber);
  const ordersRef = collection(db, "cafes/cafe1/orders");
  const docRef = await addDoc(ordersRef, order);

  console.log("Order placed:", docRef.id, order);
  clearCart();
  return docRef.id;
}

// ─── Exports ───────────────────────────────────────────────────
export {
  getURLParams,
  validateQRToken,
  checkOpeningHours,
  checkGeofence,
  fetchMenuItems,
  addToCart,
  increaseQty,
  decreaseQty,
  getCartItems,
  getCartTotal,
  clearCart,
  placeOrder,
};
