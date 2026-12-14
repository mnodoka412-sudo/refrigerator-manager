// Firebase SDK（ブラウザ用CDN）
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// ★ここにFirebaseコンソールから取得した設定を貼り付けます
const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

let auth = null;
let db = null;
let currentUser = null;

if (firebaseConfig.apiKey) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  // オフラインでも読み書き・自動同期できるFirestoreキャッシュを有効化
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager()
    })
  });
}

// Service Worker登録（オフライン画面起動用）
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW登録エラー:", err);
    });
  });
}

// UI要素
const navButtons = document.querySelectorAll(".nav-btn");
const views = document.querySelectorAll(".view-section");
const quickAddBtn = document.getElementById("quickAddBtn");
const filterPills = document.querySelectorAll(".pill");
const itemForm = document.getElementById("itemForm");
const alertText = document.getElementById("alertText");
const authBtn = document.getElementById("authBtn");
const syncStatus = document.getElementById("syncStatus");

function updateStatusText() {
  const online = navigator.onLine;
  if (!auth) {
    syncStatus.textContent = online
      ? "ローカル保存モード（Firebase未設定）"
      : "オフライン中（ローカル保存）";
    return;
  }
  if (currentUser) {
    syncStatus.textContent = online
      ? `同期中: ${currentUser.displayName || "ログイン済み"}`
      : "オフライン中（復帰時に自動同期）";
  } else {
    syncStatus.textContent = online
      ? "未ログイン（この端末のみ保存）"
      : "オフライン中（未ログイン）";
  }
}

window.addEventListener("online", updateStatusText);
window.addEventListener("offline", updateStatusText);

if (auth) {
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    authBtn.textContent = user ? "ログアウト" : "Googleログイン";
    updateStatusText();
  });
}

authBtn.addEventListener("click", async () => {
  if (!auth) {
    alertText.textContent = "Firebaseの設定値（firebaseConfig）を入れるとGoogleログインが動きます。";
    return;
  }
  try {
    if (currentUser) {
      await signOut(auth);
    } else {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    }
  } catch (err) {
    console.error(err);
    alertText.textContent = "ログイン処理でエラーが発生しました。";
  }
});

function switchView(targetId) {
  views.forEach((view) => {
    view.classList.toggle("active", view.id === targetId);
  });
  navButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.target === targetId);
  });
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.target));
});

quickAddBtn.addEventListener("click", () => {
  switchView("viewAdd");
  document.getElementById("itemName").focus();
});

filterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    filterPills.forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
  });
});

document.getElementById("btnBarcodeMode").addEventListener("click", () => {
  alertText.textContent = "バーコード読み取りモードはこれから組み込みます。";
});

document.getElementById("btnHistoryMode").addEventListener("click", () => {
  alertText.textContent = "よく買うリストからの選択はこれから組み込みます。";
});

itemForm.addEventListener("submit", (e) => {
  e.preventDefault();
  alertText.textContent = "追加フォームの送信枠を確認しました（保存処理はこれから追加）。";
});

updateStatusText();