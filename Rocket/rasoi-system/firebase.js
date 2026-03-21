// firebase.js

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyAet26ExmbmYj8Yoo_iDHjj_E2uImny0zM",
  authDomain: "nirvaan-mvp.firebaseapp.com",
  projectId: "nirvaan-mvp",
  storageBucket: "nirvaan-mvp.firebasestorage.app",
  messagingSenderId: "111925399199",
  appId: "1:111925399199:web:5d78852f1815417bb49caa"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

// Auto login staff (anonymous)
signInAnonymously(auth)
  .then(() => console.log("Authenticated"))
  .catch(err => console.error(err));

export { db, auth };
