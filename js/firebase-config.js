/**
 * firebase-config.js - Firebase Initialization & Cloud Firestore Sync for My Money
 */

const firebaseConfig = {
  apiKey: "AIzaSyB2p1UHloeKuiaz-By-zqntbkXS2YbTYTU",
  authDomain: "project3-edf0f.firebaseapp.com",
  projectId: "project3-edf0f",
  storageBucket: "project3-edf0f.firebasestorage.app",
  messagingSenderId: "1050253195191",
  appId: "1:1050253195191:web:8753b7f9df1d1c3ea6da32"
};

// Inisialisasi Firebase & Cloud Firestore
let firebaseDb = null;

if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    firebaseDb = firebase.firestore();
    window.firebaseDb = firebaseDb;
    console.log("Firebase Cloud Firestore berhasil diinisialisasi.");
  } catch (error) {
    console.warn("Inisialisasi Firebase:", error);
  }
}

// Helper timeout agar UI tidak macet saat jaringan lambat/offline
function withTimeout(promise, ms = 6000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Koneksi timeout')), ms))
  ]);
}

// Helper Sinkronisasi Cloud Firestore
const FirebaseCloud = {
  getDb() {
    return window.firebaseDb || firebaseDb;
  },

  // Simpan / Perbarui transaksi ke Firestore
  async saveTransaction(userId, tx) {
    const db = this.getDb();
    if (!db || !userId || !tx || !tx.id) return false;
    try {
      await withTimeout(
        db.collection("users").doc(userId).collection("transactions").doc(tx.id).set(tx),
        6000
      );
      return true;
    } catch (e) {
      console.warn("Gagal menyinkronkan transaksi ke Firestore:", e);
      return false;
    }
  },

  // Hapus transaksi dari Firestore
  async deleteTransaction(userId, txId) {
    const db = this.getDb();
    if (!db || !userId || !txId) return false;
    try {
      await withTimeout(
        db.collection("users").doc(userId).collection("transactions").doc(txId).delete(),
        6000
      );
      return true;
    } catch (e) {
      console.warn("Gagal menghapus transaksi dari Firestore:", e);
      return false;
    }
  },

  // Ambil transaksi user dari Firestore (mengembalikan array [] jika kosong, null jika offline/error)
  async fetchTransactions(userId) {
    const db = this.getDb();
    if (!db || !userId) return null;
    try {
      const snapshot = await withTimeout(
        db.collection("users").doc(userId).collection("transactions").get(),
        7000
      );
      if (snapshot.empty) return [];
      const list = [];
      snapshot.forEach(doc => list.push(doc.data()));
      return list;
    } catch (e) {
      console.warn("Gagal mengambil data transaksi dari Firestore:", e);
      return null;
    }
  },

  // Simpan / perbarui data akun pengguna ke Firestore secara otomatis
  async saveUser(user) {
    const db = this.getDb();
    if (!db || !user || !user.id || !user.username) return false;
    try {
      const payload = {
        id: user.id,
        name: user.name || user.username,
        username: user.username,
        usernameLower: user.username.trim().toLowerCase(),
        password: user.password,
        avatar: user.avatar || 'logo_sultan',
        createdAt: user.createdAt || Date.now(),
        updatedAt: user.updatedAt || Date.now()
      };
      await withTimeout(
        db.collection("system_accounts").doc(user.id).set(payload, { merge: true }),
        6000
      );
      return true;
    } catch (e) {
      console.warn("Gagal menyinkronkan akun ke Firestore:", e);
      return false;
    }
  },

  // Cari 1 akun berdasarkan username (case-insensitive) tanpa mengunduh semua user lain
  async findUserByUsername(username) {
    const db = this.getDb();
    const cleanLower = (username || '').trim().toLowerCase();
    if (!db || !cleanLower) return { ok: false, user: null };
    try {
      const snapshot = await withTimeout(
        db.collection("system_accounts")
          .where("usernameLower", "==", cleanLower)
          .limit(1)
          .get(),
        6000
      );
      if (snapshot.empty) {
        return { ok: true, user: null };
      }
      let found = null;
      snapshot.forEach(doc => {
        const d = doc.data();
        if (d && d.id && d.username && d.password) {
          found = d;
        }
      });
      return { ok: true, user: found };
    } catch (e) {
      console.warn("Gagal mencari akun di Firestore:", e);
      return { ok: false, user: null, error: e };
    }
  },

  // Ambil 1 akun berdasarkan ID untuk sinkronisasi profil lintas perangkat
  async fetchUserById(userId) {
    const db = this.getDb();
    if (!db || !userId) return { ok: false, user: null };
    try {
      const doc = await withTimeout(
        db.collection("system_accounts").doc(userId).get(),
        6000
      );
      if (!doc.exists) {
        return { ok: true, user: null };
      }
      return { ok: true, user: doc.data() };
    } catch (e) {
      console.warn("Gagal mengambil profil akun dari Firestore:", e);
      return { ok: false, user: null };
    }
  }
};

window.FirebaseCloud = FirebaseCloud;
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { firebaseConfig, FirebaseCloud };
}
