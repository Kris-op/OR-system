// kitchen.js — Kitchen Panel Logic (Modular)

import { db } from './firebase.js';
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  query,
  where,
  orderBy,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ─── Status groups shown in kitchen ───────────────────────────
export const KITCHEN_STATUSES = ['new', 'cooking', 'ready'];

// ─── Real-time listener for active kitchen orders ─────────────
/**
 * Subscribe to new/cooking/ready orders in real-time.
 * @param {function} onUpdate - Called with grouped orders object on every change
 * @returns {function} Unsubscribe function
 */
export function subscribeToKitchenOrders(onUpdate) {
  const q = query(
    collection(db, "cafes/cafe1/orders"),
    where("status", "in", KITCHEN_STATUSES),
    orderBy("createdAt", "asc") // oldest first — FIFO queue
  );

  return onSnapshot(q, (snapshot) => {
    const grouped = { new: [], cooking: [], ready: [] };
    snapshot.forEach((docSnap) => {
      const order = { id: docSnap.id, ...docSnap.data() };
      grouped[order.status].push(order);
    });
    onUpdate(grouped);
  });
}

// ─── Start cooking an order ────────────────────────────────────
export async function startCooking(orderId) {
  await updateDoc(doc(db, "cafes/cafe1/orders", orderId), {
    status: "cooking",
    cookingStartedAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
}

// ─── Mark order as ready ───────────────────────────────────────
export async function markReady(orderId) {
  await updateDoc(doc(db, "cafes/cafe1/orders", orderId), {
    status: "ready",
    readyAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  });
}
