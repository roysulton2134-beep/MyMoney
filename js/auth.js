/**
 * auth.js - Open Registration & Account Management for My Money
 * Allows anyone to freely create their own account, auto-saves locally & to Cloud Firestore,
 * and supports profile/credential updates without account count limits.
 */

const MY_MONEY_USERS_KEY = 'my_money_users_v2';
const MY_MONEY_SESSION_KEY = 'my_money_session_v2';

// 16 Template Logo Avatar Keren & Modern
const AVATAR_TEMPLATES = [
  { id: 'logo_sultan', name: 'Sultan Gold', icon: 'crown', bg: 'from-amber-500 to-yellow-400', text: 'text-amber-950', ring: 'ring-amber-500' },
  { id: 'logo_wallet', name: 'Smart Wallet', icon: 'wallet', bg: 'from-emerald-500 to-teal-400', text: 'text-emerald-950', ring: 'ring-emerald-500' },
  { id: 'logo_rocket', name: 'Roket Cuan', icon: 'rocket', bg: 'from-blue-600 to-indigo-500', text: 'text-white', ring: 'ring-blue-500' },
  { id: 'logo_diamond', name: 'Berlian Murni', icon: 'gem', bg: 'from-cyan-400 to-blue-500', text: 'text-white', ring: 'ring-cyan-500' },
  { id: 'logo_chart', name: 'Investor Pro', icon: 'trending-up', bg: 'from-violet-600 to-purple-400', text: 'text-white', ring: 'ring-purple-500' },
  { id: 'logo_badge', name: 'Piala Juara', icon: 'award', bg: 'from-yellow-400 to-amber-500', text: 'text-amber-950', ring: 'ring-yellow-500' },
  { id: 'logo_briefcase', name: 'Eksekutif', icon: 'briefcase', bg: 'from-slate-700 to-slate-900', text: 'text-white', ring: 'ring-slate-500' },
  { id: 'logo_shield', name: 'Dana Aman', icon: 'shield-check', bg: 'from-teal-500 to-emerald-600', text: 'text-white', ring: 'ring-teal-500' },
  { id: 'logo_target', name: 'Target Goals', icon: 'target', bg: 'from-rose-500 to-red-600', text: 'text-white', ring: 'ring-rose-500' },
  { id: 'logo_sparkles', name: 'Bintang Sukses', icon: 'sparkles', bg: 'from-orange-400 to-amber-500', text: 'text-white', ring: 'ring-orange-500' },
  { id: 'logo_piggy', name: 'Celengan', icon: 'piggy-bank', bg: 'from-pink-500 to-rose-400', text: 'text-white', ring: 'ring-pink-500' },
  { id: 'logo_coffee', name: 'Kopi Santai', icon: 'coffee', bg: 'from-amber-700 to-yellow-800', text: 'text-amber-100', ring: 'ring-amber-600' },
  { id: 'logo_zap', name: 'Kilat Finansial', icon: 'zap', bg: 'from-yellow-400 to-orange-500', text: 'text-amber-950', ring: 'ring-yellow-500' },
  { id: 'logo_landmark', name: 'Bankir', icon: 'landmark', bg: 'from-indigo-600 to-blue-700', text: 'text-white', ring: 'ring-indigo-500' },
  { id: 'logo_creditcard', name: 'Cashless Card', icon: 'credit-card', bg: 'from-fuchsia-600 to-pink-500', text: 'text-white', ring: 'ring-fuchsia-500' },
  { id: 'logo_flame', name: 'Semangat Cuan', icon: 'flame', bg: 'from-red-500 to-orange-500', text: 'text-white', ring: 'ring-red-500' }
];

// Helper untuk mengambil detail template logo
function getAvatarTemplate(avatarId) {
  return AVATAR_TEMPLATES.find(t => t.id === avatarId) || AVATAR_TEMPLATES[0];
}

const AuthManager = {
  AVATAR_TEMPLATES,
  getAvatarTemplate,

  // Inisialisasi sistem auth (bersihkan sisa akun bawaan lama v1, tidak ada akun preset)
  init() {
    if (typeof localStorage === 'undefined') return;
    try {
      // Hapus seluruh sisa akun preset lama (v1) agar benar-benar bersih
      const legacyKeys = [
        'my_money_users_v1',
        'my_money_session_v1',
        'my_money_transactions_user_1',
        'my_money_transactions_user_2',
        'my_money_transactions_user_3',
        'my_money_transactions_user_4'
      ];
      legacyKeys.forEach(k => localStorage.removeItem(k));

      if (!localStorage.getItem(MY_MONEY_USERS_KEY)) {
        localStorage.setItem(MY_MONEY_USERS_KEY, JSON.stringify([]));
      }
    } catch (e) {
      console.error('Gagal menginisialisasi penyimpanan akun', e);
    }

    // Sinkronkan profil user aktif & akun offline yang belum terkirim ke Cloud
    this.syncCurrentUserWithCloud().catch(() => {});
  },

  // Mengambil daftar akun yang tersimpan lokal di perangkat ini
  getUsers() {
    if (typeof localStorage === 'undefined') return [];
    try {
      const data = localStorage.getItem(MY_MONEY_USERS_KEY);
      const list = data ? JSON.parse(data) : [];
      if (!Array.isArray(list)) return [];
      return list.map(u => ({
        name: u.name || u.username || 'Pengguna',
        avatar: u.avatar || 'logo_sultan',
        ...u
      }));
    } catch (e) {
      return [];
    }
  },

  // Menyimpan daftar akun ke localStorage
  saveUsers(users) {
    if (typeof localStorage === 'undefined') return false;
    try {
      localStorage.setItem(MY_MONEY_USERS_KEY, JSON.stringify(users));
      return true;
    } catch (e) {
      console.error('Gagal menyimpan daftar pengguna', e);
      return false;
    }
  },

  // Tambah atau perbarui 1 akun di penyimpanan lokal
  upsertLocalUser(user) {
    const users = this.getUsers();
    const idx = users.findIndex(u => u.id === user.id);
    const normalized = {
      name: user.name || user.username,
      avatar: user.avatar || 'logo_sultan',
      ...user,
      usernameLower: (user.username || '').trim().toLowerCase()
    };
    if (idx >= 0) {
      users[idx] = { ...users[idx], ...normalized };
    } else {
      users.push(normalized);
    }
    this.saveUsers(users);
    return normalized;
  },

  // Simpan sesi login aktif (tersimpan otomatis agar tetap masuk saat aplikasi dibuka ulang)
  setSession(user) {
    if (typeof localStorage === 'undefined' || !user) return false;
    try {
      const sessionData = {
        userId: user.id,
        username: user.username,
        name: user.name || user.username,
        avatar: user.avatar || 'logo_sultan',
        loginTime: Date.now()
      };
      localStorage.setItem(MY_MONEY_SESSION_KEY, JSON.stringify(sessionData));
      return true;
    } catch (e) {
      return false;
    }
  },

  // Mengambil data user yang sedang login
  getCurrentUser() {
    if (typeof localStorage === 'undefined') return null;
    try {
      const sessionRaw = localStorage.getItem(MY_MONEY_SESSION_KEY);
      if (!sessionRaw) return null;
      const session = JSON.parse(sessionRaw);
      if (!session || !session.userId) return null;
      const users = this.getUsers();
      const freshUser = users.find(u => u.id === session.userId);
      return freshUser || null;
    } catch (e) {
      return null;
    }
  },

  // Sinkronkan profil user aktif dan akun tertunda dengan Cloud Firestore
  async syncCurrentUserWithCloud() {
    if (typeof FirebaseCloud === 'undefined') return;

    // 1. Kirim akun lokal yang belum tersinkron ke Firestore (misal dibuat saat offline)
    const localUsers = this.getUsers();
    for (const u of localUsers) {
      if (u.cloudSynced === false) {
        const ok = await FirebaseCloud.saveUser(u);
        if (ok) {
          this.upsertLocalUser({ ...u, cloudSynced: true });
        }
      }
    }

    // 2. Perbarui profil user yang sedang aktif dari Cloud jika ada perubahan di perangkat lain
    const current = this.getCurrentUser();
    if (!current) return;

    const res = await FirebaseCloud.fetchUserById(current.id);
    if (res.ok && res.user) {
      const cu = res.user;
      if ((cu.updatedAt || 0) > (current.updatedAt || 0)) {
        const updated = this.upsertLocalUser({ ...cu, cloudSynced: true });
        this.setSession(updated);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('auth:updated', { detail: { user: updated } }));
        }
      } else if ((current.updatedAt || 0) > (cu.updatedAt || 0)) {
        await FirebaseCloud.saveUser(current);
      }
    }
  },

  // Buat Akun Baru (Terbuka untuk semua orang tanpa batas, tersimpan otomatis)
  async register({ name, username, password, avatar }) {
    const cleanName = (name || '').trim();
    const cleanUsername = (username || '').trim();
    const cleanPassword = (password || '').trim();

    if (cleanName.length < 2) {
      return { success: false, message: 'Nama profil minimal 2 karakter.' };
    }
    if (cleanUsername.length < 3) {
      return { success: false, message: 'Username minimal 3 karakter.' };
    }
    if (/\s/.test(cleanUsername)) {
      return { success: false, message: 'Username tidak boleh mengandung spasi.' };
    }
    if (cleanPassword.length < 4) {
      return { success: false, message: 'Password minimal 4 karakter.' };
    }

    const cleanLower = cleanUsername.toLowerCase();

    // Cek ketersediaan username di Cloud Firestore terlebih dahulu
    if (typeof FirebaseCloud !== 'undefined' && typeof FirebaseCloud.findUserByUsername === 'function') {
      const cloudCheck = await FirebaseCloud.findUserByUsername(cleanUsername);
      if (cloudCheck.ok && cloudCheck.user) {
        return {
          success: false,
          message: `Username "${cleanUsername}" sudah digunakan. Silakan pilih username lain!`
        };
      }
    }

    // Cek juga di penyimpanan lokal perangkat
    const localUsers = this.getUsers();
    const localDup = localUsers.some(u => (u.username || '').toLowerCase() === cleanLower);
    if (localDup) {
      return {
        success: false,
        message: `Username "${cleanUsername}" sudah terdaftar. Silakan gunakan username lain!`
      };
    }

    const now = Date.now();
    const newUser = {
      id: 'user_' + now + '_' + Math.random().toString(36).substring(2, 8),
      name: cleanName,
      username: cleanUsername,
      usernameLower: cleanLower,
      password: cleanPassword,
      avatar: avatar || 'logo_sultan',
      createdAt: now,
      updatedAt: now,
      cloudSynced: false
    };

    // Simpan otomatis ke Cloud Firestore agar bisa dipakai di Web & Aplikasi Android
    let synced = false;
    if (typeof FirebaseCloud !== 'undefined' && typeof FirebaseCloud.saveUser === 'function') {
      synced = await FirebaseCloud.saveUser(newUser);
    }
    newUser.cloudSynced = synced;

    // Simpan ke penyimpanan lokal & aktifkan sesi login otomatis
    this.upsertLocalUser(newUser);
    this.setSession(newUser);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:login', { detail: { user: newUser } }));
    }

    return {
      success: true,
      user: newUser,
      message: synced
        ? `Akun "${newUser.name}" berhasil dibuat & tersimpan otomatis!`
        : `Akun "${newUser.name}" berhasil dibuat & tersimpan di perangkat!`
    };
  },

  // Login dengan username & password (mendukung sinkron lintas perangkat Web & Android)
  async login(username, password) {
    const cleanUsername = (username || '').trim();
    const cleanPassword = (password || '').trim();

    if (!cleanUsername || !cleanPassword) {
      return { success: false, message: 'Masukkan username dan password Anda.' };
    }

    const cleanLower = cleanUsername.toLowerCase();

    // 1. Cek langsung ke Cloud Firestore jika online agar akun dari perangkat lain bisa masuk
    if (typeof FirebaseCloud !== 'undefined' && typeof FirebaseCloud.findUserByUsername === 'function') {
      const cloudRes = await FirebaseCloud.findUserByUsername(cleanUsername);
      if (cloudRes.ok) {
        if (cloudRes.user) {
          if ((cloudRes.user.password || '').trim() === cleanPassword) {
            const savedUser = this.upsertLocalUser({ ...cloudRes.user, cloudSynced: true });
            this.setSession(savedUser);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('auth:login', { detail: { user: savedUser } }));
            }
            return { success: true, user: savedUser };
          }
          return {
            success: false,
            message: 'Password salah! Periksa kembali password Anda.'
          };
        }

        // Cloud tidak menemukan akun; cek apakah ada akun lokal yang dibuat saat offline
        const localUsers = this.getUsers();
        const unsyncedLocal = localUsers.find(
          u => (u.username || '').toLowerCase() === cleanLower && u.cloudSynced === false
        );
        if (unsyncedLocal && (unsyncedLocal.password || '').trim() === cleanPassword) {
          const synced = await FirebaseCloud.saveUser(unsyncedLocal);
          const updated = this.upsertLocalUser({ ...unsyncedLocal, cloudSynced: synced });
          this.setSession(updated);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('auth:login', { detail: { user: updated } }));
          }
          return { success: true, user: updated };
        }

        return {
          success: false,
          message: 'Akun tidak ditemukan! Silakan periksa username atau daftar akun baru.'
        };
      }
    }

    // 2. Fallback Offline: cek cache lokal perangkat
    const localUsers = this.getUsers();
    const localUser = localUsers.find(
      u => (u.username || '').toLowerCase() === cleanLower && (u.password || '').trim() === cleanPassword
    );

    if (!localUser) {
      return {
        success: false,
        message: 'Username atau password salah, atau perangkat sedang offline dan akun belum tersimpan di perangkat ini.'
      };
    }

    this.setSession(localUser);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:login', { detail: { user: localUser } }));
    }
    return { success: true, user: localUser };
  },

  // Logout / Keluar
  logout() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(MY_MONEY_SESSION_KEY);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('auth:logout'));
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  // Perbarui Nama Profil, Avatar Logo Template, Username & Password
  async updateProfile(userId, { newName, newAvatar, newUsername, newPassword, currentPassword }) {
    const users = this.getUsers();
    const userIndex = users.findIndex(u => u.id === userId);

    if (userIndex === -1) {
      return { success: false, message: 'Akun tidak ditemukan!' };
    }

    const targetUser = { ...users[userIndex] };
    const cleanNewUsername = (newUsername || '').trim();
    const cleanNewPassword = (newPassword || '').trim();
    const cleanCurrPassword = (currentPassword || '').trim();

    const isUsernameChanging = Boolean(cleanNewUsername && cleanNewUsername !== targetUser.username);
    const isPasswordChanging = cleanNewPassword.length > 0;

    // Jika username atau password diubah, wajib verifikasi password saat ini
    if (isUsernameChanging || isPasswordChanging) {
      if (!cleanCurrPassword || (targetUser.password || '').trim() !== cleanCurrPassword) {
        return {
          success: false,
          message: 'Password saat ini salah! Diperlukan untuk verifikasi perubahan username atau kata sandi.'
        };
      }
    }

    // Validasi & terapkan username baru jika diganti
    if (isUsernameChanging) {
      if (cleanNewUsername.length < 3) {
        return { success: false, message: 'Username baru minimal 3 karakter.' };
      }
      if (/\s/.test(cleanNewUsername)) {
        return { success: false, message: 'Username tidak boleh mengandung spasi.' };
      }

      if (typeof FirebaseCloud !== 'undefined' && typeof FirebaseCloud.findUserByUsername === 'function') {
        const cloudCheck = await FirebaseCloud.findUserByUsername(cleanNewUsername);
        if (cloudCheck.ok && cloudCheck.user && cloudCheck.user.id !== userId) {
          return {
            success: false,
            message: `Username "${cleanNewUsername}" sudah digunakan oleh pengguna lain. Silakan pilih username lain!`
          };
        }
      }

      const isTakenLocal = users.some(
        u => u.id !== userId && (u.username || '').toLowerCase() === cleanNewUsername.toLowerCase()
      );
      if (isTakenLocal) {
        return {
          success: false,
          message: `Username "${cleanNewUsername}" sudah digunakan. Silakan pilih username lain!`
        };
      }

      targetUser.username = cleanNewUsername;
      targetUser.usernameLower = cleanNewUsername.toLowerCase();
    }

    // Validasi & ganti password jika diisi
    if (isPasswordChanging) {
      if (cleanNewPassword.length < 4) {
        return { success: false, message: 'Password baru minimal 4 karakter.' };
      }
      targetUser.password = cleanNewPassword;
    }

    // Ganti Nama Profil jika diisi
    if (newName && newName.trim()) {
      targetUser.name = newName.trim();
    }

    // Ganti Foto Profil Template jika dipilih
    if (newAvatar) {
      targetUser.avatar = newAvatar;
    }

    targetUser.updatedAt = Date.now();
    targetUser.cloudSynced = false;

    // Sinkronkan ke Firebase Cloud Firestore
    if (typeof FirebaseCloud !== 'undefined' && typeof FirebaseCloud.saveUser === 'function') {
      const synced = await FirebaseCloud.saveUser(targetUser);
      targetUser.cloudSynced = synced;
    }

    // Simpan ke localStorage & perbarui sesi aktif
    this.upsertLocalUser(targetUser);
    this.setSession(targetUser);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('auth:updated', { detail: { user: targetUser } }));
    }

    return {
      success: true,
      user: targetUser,
      message: 'Profil & pengaturan akun berhasil diperbarui!'
    };
  },

  // Alias kompatibilitas
  updateCredentials(userId, params) {
    return this.updateProfile(userId, params);
  }
};

// Expose globally on window
if (typeof window !== 'undefined') {
  window.AuthManager = AuthManager;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = AuthManager;
}

// Inisialisasi saat script dimuat
AuthManager.init();
