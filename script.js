import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDoc,
  setDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBDUKO9KeNiKLeBlepIhGl3d9pt-QYjRkk",
  authDomain: "refrigerator-manager-c5992.firebaseapp.com",
  projectId: "refrigerator-manager-c5992",
  storageBucket: "refrigerator-manager-c5992.firebasestorage.app",
  messagingSenderId: "471287027409",
  appId: "1:471287027409:web:86f1e45e397afc7111d7f0",
  measurementId: "G-DSHT2E0MT8"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  })
});

let currentUser = null;

// Service Worker登録
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW登録エラー:", err);
    });
  });
}

// 画面要素
const authBtn = document.getElementById("authBtn");
const syncStatus = document.getElementById("syncStatus");
const alertText = document.getElementById("alertText");
const navButtons = document.querySelectorAll(".nav-btn");
const views = document.querySelectorAll(".view-section");
const quickAddBtn = document.getElementById("quickAddBtn");
const filterPills = document.querySelectorAll(".pill");
const itemForm = document.getElementById("itemForm");

// 冷蔵庫アプリ用データの読み書きヘルパー
function getLocalFridgeState() {
  return {
    fridgeItems: JSON.parse(localStorage.getItem("fridgeItems")) || [],
    shoppingItems: JSON.parse(localStorage.getItem("shoppingItems")) || [],
    customExpiryMaster: JSON.parse(localStorage.getItem("customExpiryMaster")) || {}
  };
}

function saveLocalFridgeState(state) {
  if (!state) return;
  if (Array.isArray(state.fridgeItems)) {
    localStorage.setItem("fridgeItems", JSON.stringify(state.fridgeItems));
  }
  if (Array.isArray(state.shoppingItems)) {
    localStorage.setItem("shoppingItems", JSON.stringify(state.shoppingItems));
  }
  if (state.customExpiryMaster && typeof state.customExpiryMaster === "object") {
    localStorage.setItem("customExpiryMaster", JSON.stringify(state.customExpiryMaster));
  }
}

// クラウドへ保存
async function saveFridgeDataToCloud() {
  if (!currentUser) return;
  const state = getLocalFridgeState();
  try {
    await setDoc(
      doc(db, "users", currentUser.uid),
      {
        ...state,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("クラウド保存保留（オフライン等の可能性）:", err);
  }
}

// クラウドから読み込み
async function loadFridgeDataFromCloud(uid) {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) {
      const cloudData = snap.data();
      saveLocalFridgeState(cloudData);
    } else {
      await saveFridgeDataToCloud();
    }
  } catch (err) {
    console.warn("クラウド読み込みエラー:", err);
  }
}

function updateStatusText() {
  const online = navigator.onLine;
  if (!syncStatus) return;
  if (currentUser) {
    syncStatus.textContent = online
      ? `同期中: ${currentUser.displayName || "ログイン済み"}`
      : "オフライン中（復帰時に自動同期）";
  } else {
    syncStatus.textContent = online
      ? "未ログイン（この端末に保存）"
      : "オフライン中（この端末に保存）";
  }
}

// リダイレクト復帰時の結果確認
getRedirectResult(auth)
  .then(async (result) => {
    if (result && result.user) {
      currentUser = result.user;
      await loadFridgeDataFromCloud(result.user.uid);
      updateStatusText();
    }
  })
  .catch((err) => {
    console.error("リダイレクトログインエラー:", err);
  });

// ログイン状態の監視
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (authBtn) {
    authBtn.textContent = user ? "ログアウト" : "Googleログイン";
  }
  if (user) {
    await loadFridgeDataFromCloud(user.uid);
  }
  updateStatusText();
});

// ログイン / ログアウトボタン
if (authBtn) {
  authBtn.addEventListener("click", async () => {
    try {
      if (currentUser) {
        await signOut(auth);
        if (alertText) alertText.textContent = "ログアウトしました。";
      } else {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        try {
          await signInWithPopup(auth, provider);
        } catch (popupErr) {
          if (popupErr.code === "auth/popup-blocked") {
            await signInWithRedirect(auth, provider);
          } else {
            throw popupErr;
          }
        }
      }
    } catch (err) {
      console.error("認証エラー:", err);
      if (alertText) alertText.textContent = "ログイン処理でエラーが発生しました。";
    }
  });
}

// オンライン・オフライン復帰時のイベント
window.addEventListener("online", async () => {
  updateStatusText();
  if (currentUser) {
    await loadFridgeDataFromCloud(currentUser.uid);
    if (alertText) alertText.textContent = "オンラインに復帰し、データを同期しました。";
  }
});

window.addEventListener("offline", () => {
  updateStatusText();
});

// 画面切り替え（外枠ロジック）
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

if (quickAddBtn) {
  quickAddBtn.addEventListener("click", () => {
    switchView("viewAdd");
    const nameInput = document.getElementById("itemName");
    if (nameInput) nameInput.focus();
  });
}

filterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    filterPills.forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
  });
});

const btnBarcodeMode = document.getElementById("btnBarcodeMode");
if (btnBarcodeMode) {
  btnBarcodeMode.addEventListener("click", () => {
    if (alertText) alertText.textContent = "バーコード読み取りモードはこれから組み込みます。";
  });
}

const btnHistoryMode = document.getElementById("btnHistoryMode");
if (btnHistoryMode) {
  btnHistoryMode.addEventListener("click", () => {
    if (alertText) alertText.textContent = "よく買うリストからの選択はこれから組み込みます。";
  });
}

if (itemForm) {
  itemForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (alertText) alertText.textContent = "追加フォームの送信枠を確認しました（保存処理はこれから追加）。";
  });
}

updateStatusText();