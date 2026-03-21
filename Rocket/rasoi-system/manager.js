// manager.js — Admin Panel Logic (Modular, Firebase Real-time)

import { db } from './firebase.js';
import {
  collection,
  onSnapshot,
  doc,
  updateDoc,
  query,
  orderBy,
  Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ─── Status Constants ──────────────────────────────────────────
export const ORDER_STATUSES = ["new", "cooking", "ready", "delivered", "cancelled"];

// ─── Real-time Orders Listener ─────────────────────────────────
/**
 * Subscribe to all orders in real-time.
 * @param {function} onUpdate - Called with (orders, stats) on every change
 * @returns {function} Unsubscribe function
 */
export function subscribeToOrders(onUpdate) {
  const ordersRef = collection(db, "cafes/cafe1/orders");
  const q = query(ordersRef, orderBy("createdAt", "desc"));

  const unsubscribe = onSnapshot(q, (snapshot) => {
    const orders = [];
    snapshot.forEach((docSnap) => {
      orders.push({ id: docSnap.id, ...docSnap.data() });
    });
    const stats = computeStats(orders);
    onUpdate(orders, stats);
  });

  return unsubscribe;
}

// ─── Group Orders by Status ────────────────────────────────────
export function groupByStatus(orders) {
  const grouped = {};
  ORDER_STATUSES.forEach(status => (grouped[status] = []));
  orders.forEach(order => {
    const s = order.status || "new";
    if (grouped[s]) grouped[s].push(order);
    else grouped[s] = [order];
  });
  return grouped;
}

// ─── Stats Calculator ──────────────────────────────────────────
export function computeStats(orders) {
  const counts = {};
  ORDER_STATUSES.forEach(s => (counts[s] = 0));

  let totalRevenue = 0;
  let todayRevenue = 0;
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  orders.forEach(order => {
    const status = order.status || "new";
    if (counts[status] !== undefined) counts[status]++;

    if (status === "delivered") {
      totalRevenue += order.total || 0;
      const createdAt = order.createdAt instanceof Timestamp
        ? order.createdAt.toDate()
        : new Date(order.createdAt);
      if (createdAt >= startOfDay) todayRevenue += order.total || 0;
    }
  });

  return {
    counts,
    totalRevenue,
    todayRevenue,
    totalOrders: orders.length,
    activeOrders: (counts["new"] || 0) + (counts["cooking"] || 0) + (counts["ready"] || 0),
  };
}

// ─── Update Order Status ───────────────────────────────────────
export async function updateOrderStatus(orderId, newStatus) {
  if (!ORDER_STATUSES.includes(newStatus)) {
    throw new Error(`Invalid status: ${newStatus}`);
  }
  const orderRef = doc(db, "cafes/cafe1/orders", orderId);
  await updateDoc(orderRef, {
    status: newStatus,
    updatedAt: Timestamp.now(),
  });
}

// ─── Cancel Order (soft — sets status to cancelled) ───────────
export async function cancelOrder(orderId) {
  return updateOrderStatus(orderId, "cancelled");
}
