# Rasoi System Architecture & Documentation

## Overview
Rasoi System is a complete, real-time café management and ordering platform. Built on pure HTML/CSS/JavaScript, it relies strictly on **Firebase (Firestore + Auth)** for backend services. It is designed to be highly modular, using real-time sync (`onSnapshot`) to continuously propagate changes between customers, the kitchen, and management seamlessly.

---

## 🏗️ Core Architecture & Technologies

1. **Frontend Foundation:** HTML5, CSS3 built on native CSS custom variables without heavy UI frameworks (Tailwind/Bootstrap).
2. **Backend & Database:** Firebase Firestore (NoSQL).
3. **Authentication:** Firebase Anonymous Authentication `signInAnonymously(auth)` automatically provisions sessions for readers/writers.
4. **Icons & Assets:** Native Emojis (`🍽️`, `👨‍🍳`) act as primary iconography. Un-minified SVG/PNGs are avoided.
5. **Additional Utilities:** The Manager panel uses `qrcode.min.js` to render QR codes.

---

## 🗄️ Database Schema & Collections

All data relies exclusively on the `/cafes/cafe1/` document context.

### 1. `cafes/cafe1` (Root Café Context)
Fields:
- `open` (boolean): Master switch if the café is open or forced closed.
- `openFrom` / `openUntil` (string "HH:MM"): Time-window restrictions.
- `lat` / `lng` (number): Coordinates for the 150m strict Geofencing calculation.

### 2. `cafes/cafe1/menu` (Menu Items Collection)
Fields per document:
- `name` (string): e.g. "Veg Burger".
- `description` (string): Description of the food.
- `price` (number).
- `emoji` (string): "🍔".
- `category` (string): E.g., "Mains", "Drinks".
- `showOnWebsite` (boolean): Controls visibility on the public website layout.
- `orderableViaQR` (boolean): Controls visibility for in-store QR scanning customers.
- `soldOut` (boolean): Marks items visually disabled and restricts ordering.

### 3. `cafes/cafe1/tables` (QR Table Sessions Collection)
Fields per document:
- Document ID corresponds to the table (e.g., `table1`).
- `tableNumber` (number): The physical table number.
- `token` (string): A locally generated alphanumeric hash. Crucial for validating the user scanning the QR code actually matches the current active table token.

### 4. `cafes/cafe1/orders` (Real-Time Order Pipeline)
Fields per document:
- `customer` (string): End-user typed name.
- `table` (number): Scanned table.
- `items` (array of objects): Snapshot of purchased items + current quantities/subtotals.
- `total` (number): Calculated sum.
- `status` (string): The lifeblood of the real-time panel system. Always restricted to: `"new"`, `"cooking"`, `"ready"`, `"delivered"`, `"cancelled"`.
- `createdAt`, `updatedAt`, `cookingStartedAt`, `readyAt` (Firebase `Timestamp`).

---

## 📄 Application Logic Page-by-Page

### [firebase.js](file:///home/kris/Rocket/rasoi-system/firebase.js)
The central gatekeeper. Invokes Firebase initialization hooks and implicitly runs `signInAnonymously()`. Any file importing `db` will piggyback on this auto-authentication.

### [index.html](file:///home/kris/Rocket/rasoi-system/index.html)
- **Role:** The root hub of the system.
- **Logic:** Very simple static landing portal directing the user to modules (`Manager`, [Kitchen](file:///home/kris/Rocket/rasoi-system/kitchen.js#18-40), `Website Menu`, `QR Menu`).
- **Integration:** Directly runs `import { db } from './firebase.js'` to ensure Firebase triggers immediately upon viewing the site, warming up the anon-auth session.

---

### [website-menu.html](file:///home/kris/Rocket/rasoi-system/website-menu.html) & [styles.css](file:///home/kris/Rocket/rasoi-system/styles.css)
- **Role:** A simple digital menu (read-only window shopper interface).
- **Security:** Requires no token or geofencing.
- **Logic:** Queries `cafes/cafe1/menu` checking exclusively for `where("showOnWebsite", "==", true)`. Groups items natively by `category`. No cart functionality exists here.

---

### [menu.html](file:///home/kris/Rocket/rasoi-system/menu.html) & [menu.js](file:///home/kris/Rocket/rasoi-system/menu.js) (The Customer QR Order App)
- **Role:** Interactive client ordering system activated via physical QR Code. Requires structural parameters to function (`?table=X&token=Y`).
- **Core Security Modules (menu.js):**
  1. **Token Validation ([validateQRToken](file:///home/kris/Rocket/rasoi-system/menu.js#24-53))**: Compares the URL `token` parameter directly to the Firestore `cafes/cafe1/tables/tableX` document's token. If it fails, renders the `qr-invalid-overlay`.
  2. **Opening Hours ([checkOpeningHours](file:///home/kris/Rocket/rasoi-system/menu.js#54-94))**: Compares current JS `Date` logic against `openFrom` and `openUntil`. Handles manual `open = false` override.
  3. **Geofencing ([checkGeofence](file:///home/kris/Rocket/rasoi-system/menu.js#122-171))**: Asks user for navigator location. Runs the *Haversine Formula* to measure physical distance between user coords and `cafe1 lat/lng` coords. Rejects users >150 meters away via `geo-overlay`.
- **Order Cart:** Maps items mathematically with basic add/subtract state counters.
- **Submission:** Submits payload to `/orders/` setting status to `new`, immediately propagating the workflow into the Kitchen & Manager views.

---

### [kitchen.html](file:///home/kris/Rocket/rasoi-system/kitchen.html) & [kitchen.js](file:///home/kris/Rocket/rasoi-system/kitchen.js)
- **Role:** Point-of-service interface tailored to culinary staff. Requires a PIN login (`1111`) to view the Kanban board.
- **Kanban Real-Time Sync:** Calls `onSnapshot()` fetching purely `collection(db, "cafes", "cafe1", "orders")`. Filtering and Sorting (newest first) are securely accomplished in JS memory on every single data sync event.
- **Restricted Workflow:** The Kitchen is restricted to four physical columns (`New`, [Cooking](file:///home/kris/Rocket/rasoi-system/kitchen.js#41-49), [Ready](file:///home/kris/Rocket/rasoi-system/kitchen.js#50-58), `Delivered`).
- **Interaction Constraints:** 
  - `New` gets a "Start Cooking" button.
  - [Cooking](file:///home/kris/Rocket/rasoi-system/kitchen.js#41-49) gets a "Mark Ready" button.
  - [Ready](file:///home/kris/Rocket/rasoi-system/kitchen.js#50-58) gets a "Mark Delivered" button.
  - `Delivered` is strictly read-only view. 
  - Administrative actions like undo, moving backward, restoring, or canceling are intentionally forbidden here to enforce a pure forward-driven workflow pipeline.

---

### [manager.html](file:///home/kris/Rocket/rasoi-system/manager.html) & [manager.js](file:///home/kris/Rocket/rasoi-system/manager.js)
- **Role:** The overarching brain/administrative interface. Requires PIN `1234`. Built using a custom tab router switching between:
  1. **Live Orders (Kanban)**
  2. **Menu Editor**
  3. **QR Codes**
  4. **Settings**
- **Menu Editor Module:** Full CRUD operations over the menu. Can toggle `showOnWebsite`, `orderableViaQR`, and `soldOut` statuses globally. Auto-uploads image references (currently emoji-base).
- **QR Codes Module:** Queries `tables`. Dynamically outputs generated QR codes rendered to a Canvas element via `qrcode.min.js`. The QR endpoints encode the table number and a newly generated alphanumeric authorization token.
- **Settings Module:** Reads & updates the root `cafe1` document (Coordinates, Open Times, Global Open switch).
- **Live Orders Kanban (Full Control):**
  - Features 5 columns: `New`, [Cooking](file:///home/kris/Rocket/rasoi-system/kitchen.js#41-49), [Ready](file:///home/kris/Rocket/rasoi-system/kitchen.js#50-58), `Delivered`, `Cancelled`.
  - Driven by the same pure `onSnapshot` model as the Kitchen, sorting oldest orders to the top.
  - **Unrestricted Controls:** Every order card renders omnidirectional action mappings spanning moving forward, backwards, cancellation, and restoration seamlessly invoking the generalized `updateStatus(id, action)` firebase hook. This acts as the final fail-safe for human-error in the Kitchen.

---

## 🔗 How Parts Talk To Each Other (The Flow)

1. **Manager setups table X.**
   - Generates string token `'xyz123'` -> Saves to `/cafes/cafe1/tables/table1`.
   - Embeds into a QR code translating to `rasoi.system/menu.html?table=1&token=xyz123`.
2. **Customer scans QR code.**
   - [menu.html](file:///home/kris/Rocket/rasoi-system/menu.html) validates token and <150m proximity.
   - Pushes an order payload to `/cafes/cafe1/orders/`.
3. **Firestore events trigger automatically.**
   - [kitchen.html](file:///home/kris/Rocket/rasoi-system/kitchen.html) catches the `onSnapshot` and re-renders the DOM, alerting staff via the 🆕 New column.
   - [manager.html](file:///home/kris/Rocket/rasoi-system/manager.html) catches the exact same snapshot simultaneously.
4. **Staff interactions.**
   - Kitchen clicks "Start Cooking". Firestore is updated to `status: 'cooking'`. 
   - Both Kitchen and Manager panels react within milliseconds, moving the visual card across the Kanban board seamlessly.
5. **Fulfillment.**
   - Passes from `cooking` -> `ready` -> `delivered`, ultimately leaving the primary actionable areas and archiving correctly onto the respective dashboards globally.
