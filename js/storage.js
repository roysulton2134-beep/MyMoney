/**
 * storage.js - Data Layer for My Money
 * Handles LocalStorage operations scoped per user account.
 */

// Helper to get storage key scoped to current logged-in user
function getUserStorageKey() {
  const user = typeof AuthManager !== 'undefined' ? AuthManager.getCurrentUser() : null;
  return user ? `my_money_transactions_${user.id}` : 'my_money_transactions_guest';
}

// Helper: Format number to Rupiah string
function formatRupiah(amount, withPrefix = true) {
  const num = Number(amount) || 0;
  const formatted = num.toLocaleString('id-ID', {
    maximumFractionDigits: 0
  });
  return withPrefix ? `Rp ${formatted}` : formatted;
}

// Helper: Parse Rupiah string to clean number
function parseRupiah(str) {
  if (typeof str === 'number') return str;
  if (!str) return 0;
  const cleaned = str.toString().replace(/[^0-9]/g, '');
  return parseInt(cleaned, 10) || 0;
}

// Helper: Format YYYY-MM-DD to Indonesian human date
function formatDateIndo(dateStr) {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-');
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  return `${parseInt(day, 10)} ${months[parseInt(month, 10) - 1]} ${year}`;
}

// Helper: Get today date in YYYY-MM-DD format
function getTodayString() {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Helper untuk daftar penghapusan tertunda saat offline
function getPendingDeletesKey() {
  const user = typeof AuthManager !== 'undefined' ? AuthManager.getCurrentUser() : null;
  return user ? `my_money_pending_deletes_${user.id}` : 'my_money_pending_deletes_guest';
}

// Storage Manager
const StorageManager = {
  // Fetch all transactions from storage for active user
  getAll() {
    try {
      const key = getUserStorageKey();
      const stored = localStorage.getItem(key);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Gagal memuat transaksi dari penyimpanan lokal', e);
      return [];
    }
  },

  // Save full array to storage for active user
  saveAll(transactions, emitEvent = true) {
    try {
      const key = getUserStorageKey();
      localStorage.setItem(key, JSON.stringify(transactions));
      if (emitEvent) {
        window.dispatchEvent(new CustomEvent('rekap:dataChanged', { detail: { transactions } }));
      }
      return true;
    } catch (e) {
      console.error('Gagal menyimpan transaksi ke penyimpanan lokal', e);
      return false;
    }
  },

  // Tandai 1 transaksi sudah tersinkron tanpa memicu redraw penuh
  markSynced(id) {
    const transactions = this.getAll();
    const idx = transactions.findIndex(t => t.id === id);
    if (idx !== -1 && transactions[idx].synced !== true) {
      transactions[idx] = { ...transactions[idx], synced: true };
      this.saveAll(transactions, false);
    }
  },

  // Strip properti internal sebelum dikirim ke Firestore
  toCloudPayload(tx) {
    const { synced, ...clean } = tx;
    return clean;
  },

  // Add a single transaction
  add(txData) {
    const transactions = this.getAll();
    const newTx = {
      id: 'tx_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
      type: txData.type, // 'income' or 'expense'
      date: txData.date || getTodayString(),
      amount: Number(txData.amount) || 0,
      note: (txData.note || '').trim(),
      createdAt: Date.now(),
      synced: false
    };
    transactions.unshift(newTx);
    this.saveAll(transactions);

    // Sync to Cloud Firestore asynchronously
    const user = typeof AuthManager !== 'undefined' ? AuthManager.getCurrentUser() : null;
    if (user && typeof FirebaseCloud !== 'undefined') {
      FirebaseCloud.saveTransaction(user.id, this.toCloudPayload(newTx)).then(ok => {
        if (ok) this.markSynced(newTx.id);
      });
    }

    return newTx;
  },

  // Update transaction by ID
  update(id, updatedFields) {
    const transactions = this.getAll();
    const idx = transactions.findIndex(t => t.id === id);
    if (idx === -1) return null;

    transactions[idx] = {
      ...transactions[idx],
      ...updatedFields,
      amount: Number(updatedFields.amount !== undefined ? updatedFields.amount : transactions[idx].amount),
      updatedAt: Date.now(),
      synced: false
    };

    this.saveAll(transactions);

    // Sync to Cloud Firestore asynchronously
    const user = typeof AuthManager !== 'undefined' ? AuthManager.getCurrentUser() : null;
    if (user && typeof FirebaseCloud !== 'undefined') {
      FirebaseCloud.saveTransaction(user.id, this.toCloudPayload(transactions[idx])).then(ok => {
        if (ok) this.markSynced(id);
      });
    }

    return transactions[idx];
  },

  // Delete transaction by ID
  delete(id) {
    const transactions = this.getAll();
    const filtered = transactions.filter(t => t.id !== id);
    this.saveAll(filtered);

    // Sync delete to Cloud Firestore asynchronously (with offline queue)
    const user = typeof AuthManager !== 'undefined' ? AuthManager.getCurrentUser() : null;
    if (user && typeof FirebaseCloud !== 'undefined') {
      FirebaseCloud.deleteTransaction(user.id, id).then(ok => {
        if (!ok) {
          try {
            const pKey = getPendingDeletesKey();
            const pending = JSON.parse(localStorage.getItem(pKey) || '[]');
            if (!pending.includes(id)) {
              pending.push(id);
              localStorage.setItem(pKey, JSON.stringify(pending));
            }
          } catch (_) {}
        }
      });
    }

    return filtered;
  },

  // Sinkronisasi dua arah dengan Cloud Firestore (mendukung transaksi offline & multi-perangkat)
  async syncFromCloud() {
    const user = typeof AuthManager !== 'undefined' ? AuthManager.getCurrentUser() : null;
    if (!user || typeof FirebaseCloud === 'undefined') return;

    // 1. Kirim penghapusan tertunda
    const pKey = getPendingDeletesKey();
    let pendingDeletes = [];
    try {
      pendingDeletes = JSON.parse(localStorage.getItem(pKey) || '[]');
    } catch (_) {
      pendingDeletes = [];
    }

    if (pendingDeletes.length > 0) {
      const remaining = [];
      for (const delId of pendingDeletes) {
        const ok = await FirebaseCloud.deleteTransaction(user.id, delId);
        if (!ok) remaining.push(delId);
      }
      localStorage.setItem(pKey, JSON.stringify(remaining));
      pendingDeletes = remaining;
    }

    // 2. Unggah transaksi lokal yang belum tersinkron ke Firestore
    const localList = this.getAll();
    const unsynced = [];
    for (const tx of localList) {
      if (tx.synced === false) {
        const ok = await FirebaseCloud.saveTransaction(user.id, this.toCloudPayload(tx));
        if (ok) {
          tx.synced = true;
        } else {
          unsynced.push(tx);
        }
      }
    }

    // 3. Ambil daftar terbaru dari Cloud Firestore
    const cloudData = await FirebaseCloud.fetchTransactions(user.id);
    if (cloudData !== null && Array.isArray(cloudData)) {
      const cloudMap = new Map();
      cloudData
        .filter(t => !pendingDeletes.includes(t.id))
        .forEach(t => cloudMap.set(t.id, { ...t, synced: true }));

      unsynced.forEach(t => {
        if (!pendingDeletes.includes(t.id)) {
          cloudMap.set(t.id, t);
        }
      });

      const merged = Array.from(cloudMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const prevRaw = JSON.stringify(localList);
      const nextRaw = JSON.stringify(merged);
      if (prevRaw !== nextRaw) {
        this.saveAll(merged);
      }
    }
  }
};

