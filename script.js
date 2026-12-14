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
let currentFilter = "all";
let barcodeStream = null;
let barcodeTimer = null;

// Service Worker登録
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW登録エラー:", err);
    });
  });
}

// 初期の目安期限マスタ（日数）
const DEFAULT_EXPIRY_DAYS = {
  "牛乳": 7,
  "卵": 14,
  "鶏むね肉": 3,
  "豚こま切れ": 3,
  "納豆": 7,
  "豆腐": 5,
  "キャベツ": 7,
  "レタス": 5,
  "トマト": 5,
  "食パン": 4,
  "ヨーグルト": 10
};

// データ読み書き
function getState() {
  return {
    fridgeItems: JSON.parse(localStorage.getItem("fridgeItems")) || [],
    shoppingItems: JSON.parse(localStorage.getItem("shoppingItems")) || [],
    customExpiryMaster: JSON.parse(localStorage.getItem("customExpiryMaster")) || {},
    janMaster: JSON.parse(localStorage.getItem("janMaster")) || {}
  };
}

function saveState(state) {
  localStorage.setItem("fridgeItems", JSON.stringify(state.fridgeItems || []));
  localStorage.setItem("shoppingItems", JSON.stringify(state.shoppingItems || []));
  localStorage.setItem("customExpiryMaster", JSON.stringify(state.customExpiryMaster || {}));
  localStorage.setItem("janMaster", JSON.stringify(state.janMaster || {}));
}

async function syncToCloud() {
  if (!currentUser) return;
  const state = getState();
  try {
    await setDoc(
      doc(db, "users", currentUser.uid),
      { ...state, updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch (err) {
    console.warn("クラウド保存保留:", err);
  }
}

async function loadFromCloud(uid) {
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) {
      const data = snap.data();
      saveState({
        fridgeItems: data.fridgeItems || [],
        shoppingItems: data.shoppingItems || [],
        customExpiryMaster: data.customExpiryMaster || {},
        janMaster: data.janMaster || {}
      });
      renderAll();
    } else {
      await syncToCloud();
    }
  } catch (err) {
    console.warn("クラウド読み込みエラー:", err);
  }
}

// UI参照
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const openSidebarBtn = document.getElementById("openSidebarBtn");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
const sidebarNavBtns = document.querySelectorAll(".sidebar-nav-btn");
const views = document.querySelectorAll(".view-section");

const authBtn = document.getElementById("authBtn");
const syncStatus = document.getElementById("syncStatus");
const sidebarSyncInfo = document.getElementById("sidebarSyncInfo");
const alertBanner = document.getElementById("alertBanner");
const alertText = document.getElementById("alertText");

function showNotice(msg) {
  alertText.textContent = msg;
  alertBanner.style.display = "flex";
  clearTimeout(showNotice._timer);
  showNotice._timer = setTimeout(() => {
    alertBanner.style.display = "none";
  }, 4000);
}

// サイドバー開閉
function openSidebar() {
  sidebar.classList.add("active");
  sidebarOverlay.classList.add("active");
}

function closeSidebar() {
  sidebar.classList.remove("active");
  sidebarOverlay.classList.remove("active");
}

openSidebarBtn.addEventListener("click", openSidebar);
closeSidebarBtn.addEventListener("click", closeSidebar);
sidebarOverlay.addEventListener("click", closeSidebar);

function switchView(targetId) {
  if (targetId !== "viewAdd") stopBarcodeScanner();
  views.forEach((v) => v.classList.toggle("active", v.id === targetId));
  sidebarNavBtns.forEach((b) => b.classList.toggle("active", b.dataset.target === targetId));
  closeSidebar();
}

sidebarNavBtns.forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.target));
});

// 認証状態表示
function updateStatusText() {
  const online = navigator.onLine;
  if (currentUser) {
    const label = online ? `同期中: ${currentUser.displayName || "ログイン済み"}` : "オフライン中（復帰時に同期）";
    syncStatus.textContent = label;
    sidebarSyncInfo.textContent = label;
  } else {
    const label = online ? "未ログイン（この端末に保存）" : "オフライン中（この端末に保存）";
    syncStatus.textContent = label;
    sidebarSyncInfo.textContent = label;
  }
}

getRedirectResult(auth)
  .then(async (res) => {
    if (res && res.user) {
      currentUser = res.user;
      await loadFromCloud(res.user.uid);
      updateStatusText();
    }
  })
  .catch((err) => console.error(err));

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  authBtn.textContent = user ? "ログアウト" : "Googleログイン";
  if (user) {
    await loadFromCloud(user.uid);
  }
  updateStatusText();
});

authBtn.addEventListener("click", async () => {
  try {
    if (currentUser) {
      await signOut(auth);
      showNotice("ログアウトしました。");
    } else {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        await signInWithPopup(auth, provider);
      } catch (e) {
        if (e.code === "auth/popup-blocked") {
          await signInWithRedirect(auth, provider);
        } else {
          throw e;
        }
      }
    }
  } catch (err) {
    console.error("認証エラー:", err);
    showNotice("ログインに失敗しました。設定やブラウザ制限を確認してください。");
  }
});

window.addEventListener("online", async () => {
  updateStatusText();
  if (currentUser) {
    await loadFromCloud(currentUser.uid);
    showNotice("オンラインに復帰し、同期しました。");
  }
});
window.addEventListener("offline", updateStatusText);

// 日付・期限ヘルパー
function calcAutoExpiry(name, customMaster) {
  const days = customMaster[name] ?? DEFAULT_EXPIRY_DAYS[name];
  if (!days) return { dateStr: "", isEstimated: false };
  const d = new Date();
  d.setDate(d.getDate() + Number(days));
  return { dateStr: d.toISOString().slice(0, 10), isEstimated: true };
}

function getDaysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + "T00:00:00");
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function formatExpiryLabel(item) {
  if (!item.expiry) return { text: "期限未設定", cls: "badge-expiry-ok", days: null };
  const days = getDaysUntil(item.expiry);
  const prefix = item.isEstimated ? "目安 " : "";
  if (days < 0) return { text: `${prefix}${Math.abs(days)}日超過 (${item.expiry})`, cls: "badge-expiry-danger", days };
  if (days === 0) return { text: `${prefix}今日まで (${item.expiry})`, cls: "badge-expiry-danger", days };
  if (days <= 3) return { text: `${prefix}あと${days}日 (${item.expiry})`, cls: "badge-expiry-warn", days };
  return { text: `${prefix}あと${days}日 (${item.expiry})`, cls: "badge-expiry-ok", days };
}

// 描画処理
function renderExpiringHome() {
  const container = document.getElementById("expiringList");
  const { fridgeItems } = getState();
  const soonItems = fridgeItems
    .map((item) => ({ item, info: formatExpiryLabel(item) }))
    .filter(({ info }) => info.days !== null && info.days <= 3)
    .sort((a, b) => a.info.days - b.info.days);

  if (soonItems.length === 0) {
    container.innerHTML = `<div class="empty-placeholder">期限が近い食品（3日以内）はありません。</div>`;
    return;
  }

  container.innerHTML = "";
  soonItems.forEach(({ item, info }) => {
    const card = document.createElement("div");
    card.className = `item-card ${info.days <= 0 ? "urgent" : "soon"}`;
    card.innerHTML = `
      <div class="item-info">
        <span class="item-title">${escapeHtml(item.name)}</span>
        <div class="item-meta">
          <span class="badge ${info.cls}">${info.text}</span>
          <span class="badge ${item.status === "low" ? "badge-low" : "badge-plenty"}">
            ${item.status === "low" ? "残りわずか" : "十分ある"}
          </span>
        </div>
      </div>
      <div class="item-actions">
        <button class="mini-btn buy" type="button">🛒 買う</button>
        <button class="mini-btn done" type="button">使い切り</button>
      </div>
    `;
    card.querySelector(".buy").addEventListener("click", () => moveItemToShopping(item.id, false));
    card.querySelector(".done").addEventListener("click", () => consumeItem(item.id));
    container.appendChild(card);
  });
}

function renderStockList() {
  const container = document.getElementById("stockList");
  const { fridgeItems } = getState();

  const filtered = fridgeItems.filter((item) => {
    if (currentFilter === "low") return item.status === "low";
    if (currentFilter === "expiring") {
      const days = getDaysUntil(item.expiry);
      return days !== null && days <= 3;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `<div class="empty-placeholder">該当する在庫がありません。</div>`;
    return;
  }

  container.innerHTML = "";
  filtered.forEach((item) => {
    const info = formatExpiryLabel(item);
    const card = document.createElement("div");
    card.className = `item-card ${info.days !== null && info.days <= 0 ? "urgent" : info.days !== null && info.days <= 3 ? "soon" : ""}`;
    card.innerHTML = `
      <div class="item-info">
        <span class="item-title">${escapeHtml(item.name)}</span>
        <div class="item-meta">
          <span class="badge ${item.status === "low" ? "badge-low" : "badge-plenty"}">
            ${item.status === "low" ? "残りわずか" : "十分ある"}
          </span>
          <span class="badge ${info.cls}">${info.text}</span>
        </div>
      </div>
      <div class="item-actions">
        <button class="mini-btn toggle-status" type="button">残量切替</button>
        <button class="mini-btn buy" type="button">🛒</button>
        <button class="mini-btn done" type="button">消費</button>
      </div>
    `;
    card.querySelector(".toggle-status").addEventListener("click", () => toggleStockStatus(item.id));
    card.querySelector(".buy").addEventListener("click", () => moveItemToShopping(item.id, false));
    card.querySelector(".done").addEventListener("click", () => consumeItem(item.id));
    container.appendChild(card);
  });
}

function renderShoppingList() {
  const container = document.getElementById("shoppingList");
  const { shoppingItems } = getState();

  if (shoppingItems.length === 0) {
    container.innerHTML = `<div class="empty-placeholder">買うものリストは空です。</div>`;
    return;
  }

  container.innerHTML = "";
  shoppingItems.forEach((item) => {
    const card = document.createElement("div");
    card.className = "item-card";
    card.innerHTML = `
      <div class="item-info">
        <span class="item-title">${escapeHtml(item.name)}</span>
      </div>
      <div class="item-actions">
        <button class="mini-btn done" type="button">購入→冷蔵庫へ</button>
        <button class="mini-btn del" type="button">削除</button>
      </div>
    `;
    card.querySelector(".done").addEventListener("click", () => boughtToFridge(item.id));
    card.querySelector(".del").addEventListener("click", () => deleteShoppingItem(item.id));
    container.appendChild(card);
  });
}

function renderPresetChips() {
  const container = document.getElementById("presetChips");
  const { customExpiryMaster } = getState();
  const names = Array.from(new Set([...Object.keys(DEFAULT_EXPIRY_DAYS), ...Object.keys(customExpiryMaster)])).slice(0, 12);
  container.innerHTML = "";
  names.forEach((name) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-chip";
    btn.textContent = name;
    btn.addEventListener("click", () => {
      document.getElementById("itemName").value = name;
    });
    container.appendChild(btn);
  });
}

function renderAll() {
  renderExpiringHome();
  renderStockList();
  renderShoppingList();
  renderPresetChips();
}

// 在庫・買い物操作
async function addFridgeItem({ name, status = "plenty", expiry = "", jan = "" }) {
  const state = getState();
  let finalExpiry = expiry;
  let isEstimated = false;

  if (expiry) {
    const days = getDaysUntil(expiry);
    if (days !== null && days >= 0) {
      state.customExpiryMaster[name] = days;
    }
  } else {
    const auto = calcAutoExpiry(name, state.customExpiryMaster);
    finalExpiry = auto.dateStr;
    isEstimated = auto.isEstimated;
  }

  if (jan) {
    state.janMaster[jan] = name;
  }

  state.fridgeItems.unshift({
    id: Date.now().toString(),
    name,
    status,
    expiry: finalExpiry,
    isEstimated,
    jan
  });

  saveState(state);
  renderAll();
  await syncToCloud();
}

async function toggleStockStatus(id) {
  const state = getState();
  const target = state.fridgeItems.find((i) => i.id === id);
  if (!target) return;
  target.status = target.status === "plenty" ? "low" : "plenty";
  saveState(state);
  renderAll();
  await syncToCloud();
}

async function consumeItem(id) {
  const state = getState();
  const target = state.fridgeItems.find((i) => i.id === id);
  state.fridgeItems = state.fridgeItems.filter((i) => i.id !== id);
  saveState(state);
  renderAll();
  await syncToCloud();
  if (target) showNotice(`「${target.name}」を消費済みにしました。`);
}

async function moveItemToShopping(id, removeFromFridge = false) {
  const state = getState();
  const target = state.fridgeItems.find((i) => i.id === id);
  if (!target) return;
  if (!state.shoppingItems.some((s) => s.name === target.name)) {
    state.shoppingItems.unshift({ id: Date.now().toString(), name: target.name });
  }
  if (removeFromFridge) {
    state.fridgeItems = state.fridgeItems.filter((i) => i.id !== id);
  }
  saveState(state);
  renderAll();
  await syncToCloud();
  showNotice(`「${target.name}」を買い物リストに追加しました。`);
}

async function boughtToFridge(shoppingId) {
  const state = getState();
  const target = state.shoppingItems.find((s) => s.id === shoppingId);
  if (!target) return;
  state.shoppingItems = state.shoppingItems.filter((s) => s.id !== shoppingId);
  saveState(state);
  await addFridgeItem({ name: target.name, status: "plenty" });
  showNotice(`「${target.name}」を冷蔵庫に追加しました！`);
}

async function deleteShoppingItem(shoppingId) {
  const state = getState();
  state.shoppingItems = state.shoppingItems.filter((s) => s.id !== shoppingId);
  saveState(state);
  renderAll();
  await syncToCloud();
}

// ホームからの画面遷移
document.getElementById("homeBarcodeBtn").addEventListener("click", () => {
  switchView("viewAdd");
  startBarcodeScanner();
});

document.getElementById("homeManualBtn").addEventListener("click", () => {
  switchView("viewAdd");
  document.getElementById("barcodeArea").style.display = "none";
  document.getElementById("itemName").focus();
});

document.getElementById("goStockFromHomeBtn").addEventListener("click", () => {
  switchView("viewStock");
});

// フィルター切替
document.querySelectorAll(".pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    currentFilter = pill.dataset.filter;
    renderStockList();
  });
});

// 手動追加フォーム送信
document.getElementById("itemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nameInput = document.getElementById("itemName");
  const statusInput = document.getElementById("itemStatus");
  const expiryInput = document.getElementById("itemExpiry");
  const janInput = document.getElementById("itemJan");

  const name = nameInput.value.trim();
  if (!name) return;

  await addFridgeItem({
    name,
    status: statusInput.value,
    expiry: expiryInput.value,
    jan: janInput.value.trim()
  });

  nameInput.value = "";
  expiryInput.value = "";
  janInput.value = "";
  showNotice(`「${name}」を冷蔵庫に追加しました！`);
  switchView("viewHome");
});

// 買い物リスト追加フォーム
document.getElementById("shoppingForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = document.getElementById("shoppingInput");
  const name = input.value.trim();
  if (!name) return;
  const state = getState();
  state.shoppingItems.unshift({ id: Date.now().toString(), name });
  saveState(state);
  input.value = "";
  renderAll();
  await syncToCloud();
});

// バーコード読み取り（カメラ＋JANマスタ照合）
async function startBarcodeScanner() {
  const area = document.getElementById("barcodeArea");
  const video = document.getElementById("barcodeVideo");
  const status = document.getElementById("barcodeStatus");
  area.style.display = "block";

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status.textContent = "このブラウザはカメラ起動に未対応です。下のJANコード手入力を使えます。";
    return;
  }

  try {
    barcodeStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" }
    });
    video.srcObject = barcodeStream;
    await video.play();

    if ("BarcodeDetector" in window) {
      const detector = new window.BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });
      status.textContent = "バーコードをカメラに向けてください...";
      barcodeTimer = setInterval(async () => {
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0 && codes[0].rawValue) {
            handleDetectedJan(codes[0].rawValue);
          }
        } catch (_) {}
      }, 450);
    } else {
      status.textContent = "このブラウザは自動バーコード検出に未対応のため、下のJANコード欄に入力してください。";
    }
  } catch (err) {
    console.warn(err);
    status.textContent = "カメラを起動できませんでした（権限確認またはJANコード手入力をご利用ください）。";
  }
}

function stopBarcodeScanner() {
  if (barcodeTimer) {
    clearInterval(barcodeTimer);
    barcodeTimer = null;
  }
  if (barcodeStream) {
    barcodeStream.getTracks().forEach((t) => t.stop());
    barcodeStream = null;
  }
}

async function fetchProductNameFromExternal(jan) {
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(jan)}.json`);
    if (!res.ok) return "";
    const data = await res.json();
    if (data.status === 1 && data.product) {
      return (
        data.product.product_name_ja ||
        data.product.product_name ||
        ""
      ).trim();
    }
    return "";
  } catch (err) {
    console.warn("外部JAN検索エラー:", err);
    return "";
  }
}

async function handleDetectedJan(jan) {
  const cleanJan = String(jan || "").trim();
  if (!cleanJan) return;

  stopBarcodeScanner();
  const { janMaster } = getState();
  const janHiddenInput = document.getElementById("itemJan");
  const manualInput = document.getElementById("manualJanInput");
  const nameInput = document.getElementById("itemName");
  const statusEl = document.getElementById("barcodeStatus");

  if (janHiddenInput) janHiddenInput.value = cleanJan;
  if (manualInput) manualInput.value = cleanJan;

  // 1. まず自分の登録済みマスタを確認
  if (janMaster && janMaster[cleanJan]) {
    const registeredName = janMaster[cleanJan];
    if (nameInput) nameInput.value = registeredName;
    if (statusEl) {
      statusEl.textContent = `✅ 登録済み「${registeredName}」(${cleanJan}) を反映しました。内容を確認して追加してください。`;
    }
    nameInput?.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }

  // 2. 未登録なら無料の外部DB（Open Food Facts）を検索
  if (statusEl) {
    statusEl.textContent = `🔍 コード (${cleanJan}) の商品情報を検索中...`;
  }
  const externalName = await fetchProductNameFromExternal(cleanJan);

  if (externalName) {
    if (nameInput) {
      nameInput.value = externalName;
      nameInput.focus();
    }
    if (statusEl) {
      statusEl.textContent = `🌐 候補「${externalName}」を取得しました。確認・修正のうえ「冷蔵庫に追加する」を押してください。`;
    }
  } else {
    if (nameInput) {
      nameInput.value = "";
      nameInput.focus();
    }
    if (statusEl) {
      statusEl.textContent = `🆕 商品名が見つかりませんでした (${cleanJan})。商品名を入力して確認後、追加してください。`;
    }
  }

  nameInput?.scrollIntoView({ behavior: "smooth", block: "center" });
}

document.getElementById("closeBarcodeBtn").addEventListener("click", () => {
  stopBarcodeScanner();
  document.getElementById("barcodeArea").style.display = "none";
});

document.getElementById("lookupJanBtn").addEventListener("click", () => {
  const jan = document.getElementById("manualJanInput").value.trim();
  if (!jan) return;
  handleDetectedJan(jan);
});

document.getElementById("manualJanInput")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    const jan = e.target.value.trim();
    if (jan) handleDetectedJan(jan);
  }
});

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

updateStatusText();
renderAll();