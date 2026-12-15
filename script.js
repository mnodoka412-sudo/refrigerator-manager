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
let zxingReader = null;
let selectedPresetCategory = null; // プリセットポップアップで選択中のカテゴリ
let selectedShoppingPresetCategory = null; // 買い物プリセットポップアップで選択中のカテゴリ

// Service Worker登録
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((err) => {
      console.warn("SW登録エラー:", err);
    });
  });
}

const DEFAULT_SETTINGS = {
  theme: "sky",
  notifyEnabled: false,
  notifyDays: 3,
  stockViewMode: "list",
  stockGroupBy: "expiry"
};

const DEFAULT_CATEGORIES = [
  "野菜・果物",
  "肉・魚・卵",
  "乳製品・日配",
  "穀類・麺類",
  "調味料・その他"
];

const FALLBACK_MASTER_ITEMS = [
  { category: "野菜・果物", name: "にんじん", storage: "fridge", amountValue: 3, amountUnit: "本", expiryDays: 14 },
  { category: "野菜・果物", name: "トマト（大玉）", storage: "fridge", amountValue: 2, amountUnit: "個", expiryDays: 7 },
  { category: "野菜・果物", name: "ミニトマト", storage: "fridge", amountValue: 1, amountUnit: "パック", expiryDays: 7 },
  { category: "野菜・果物", name: "キャベツ（1玉）", storage: "fridge", amountValue: 1, amountUnit: "個", expiryDays: 14 },
  { category: "野菜・果物", name: "カットキャベツ（千切り）", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 3 },
  { category: "野菜・果物", name: "レタス", storage: "fridge", amountValue: 1, amountUnit: "個", expiryDays: 7 },
  { category: "野菜・果物", name: "きゅうり", storage: "fridge", amountValue: 3, amountUnit: "本", expiryDays: 7 },
  { category: "野菜・果物", name: "たまねぎ", storage: "room", amountValue: 3, amountUnit: "個", expiryDays: 30 },
  { category: "野菜・果物", name: "じゃがいも", storage: "room", amountValue: 4, amountUnit: "個", expiryDays: 30 },
  { category: "野菜・果物", name: "さつまいも", storage: "room", amountValue: 2, amountUnit: "本", expiryDays: 30 },
  { category: "野菜・果物", name: "ほうれん草", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 5 },
  { category: "野菜・果物", name: "小松菜", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 5 },
  { category: "野菜・果物", name: "もやし", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 3 },
  { category: "野菜・果物", name: "長ねぎ", storage: "fridge", amountValue: 2, amountUnit: "本", expiryDays: 10 },
  { category: "野菜・果物", name: "万能ねぎ（小ねぎ）", storage: "fridge", amountValue: 1, amountUnit: "束", expiryDays: 5 },
  { category: "野菜・果物", name: "ピーマン", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 10 },
  { category: "野菜・果物", name: "なす", storage: "fridge", amountValue: 3, amountUnit: "本", expiryDays: 7 },
  { category: "野菜・果物", name: "ブロッコリー", storage: "fridge", amountValue: 1, amountUnit: "株", expiryDays: 5 },
  { category: "野菜・果物", name: "大根", storage: "fridge", amountValue: 1, amountUnit: "本", expiryDays: 14 },
  { category: "野菜・果物", name: "しめじ", storage: "fridge", amountValue: 1, amountUnit: "パック", expiryDays: 7 },
  { category: "野菜・果物", name: "えのきだけ", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 7 },
  { category: "野菜・果物", name: "しいたけ", storage: "fridge", amountValue: 1, amountUnit: "パック", expiryDays: 5 },
  { category: "肉・魚・卵", name: "鶏むね肉", storage: "fridge", amountValue: 300, amountUnit: "g", expiryDays: 3 },
  { category: "肉・魚・卵", name: "鶏もも肉", storage: "fridge", amountValue: 300, amountUnit: "g", expiryDays: 3 },
  { category: "肉・魚・卵", name: "鶏ささみ", storage: "fridge", amountValue: 200, amountUnit: "g", expiryDays: 3 },
  { category: "肉・魚・卵", name: "鶏ひき肉", storage: "fridge", amountValue: 200, amountUnit: "g", expiryDays: 2 },
  { category: "肉・魚・卵", name: "豚こま切れ肉", storage: "fridge", amountValue: 300, amountUnit: "g", expiryDays: 3 },
  { category: "肉・魚・卵", name: "豚バラ薄切り肉", storage: "fridge", amountValue: 250, amountUnit: "g", expiryDays: 3 },
  { category: "肉・魚・卵", name: "豚ひき肉", storage: "fridge", amountValue: 200, amountUnit: "g", expiryDays: 2 },
  { category: "肉・魚・卵", name: "合いびき肉", storage: "fridge", amountValue: 250, amountUnit: "g", expiryDays: 2 },
  { category: "肉・魚・卵", name: "牛こま切れ肉", storage: "fridge", amountValue: 250, amountUnit: "g", expiryDays: 3 },
  { category: "肉・魚・卵", name: "生鮭切り身", storage: "fridge", amountValue: 2, amountUnit: "枚", expiryDays: 3 },
  { category: "肉・魚・卵", name: "さば切り身", storage: "fridge", amountValue: 2, amountUnit: "枚", expiryDays: 3 },
  { category: "肉・魚・卵", name: "卵（M〜Lサイズ）", storage: "fridge", amountValue: 10, amountUnit: "個", expiryDays: 14 },
  { category: "肉・魚・卵", name: "ウインナーソーセージ", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 10 },
  { category: "乳製品・日配", name: "牛乳（成分無調整）", storage: "fridge", amountValue: 1000, amountUnit: "mL", expiryDays: 7 },
  { category: "乳製品・日配", name: "豆乳", storage: "fridge", amountValue: 1000, amountUnit: "mL", expiryDays: 14 },
  { category: "乳製品・日配", name: "プレーンヨーグルト", storage: "fridge", amountValue: 400, amountUnit: "g", expiryDays: 10 },
  { category: "乳製品・日配", name: "スライスチーズ", storage: "fridge", amountValue: 7, amountUnit: "枚", expiryDays: 60 },
  { category: "乳製品・日配", name: "ピザ用とろけるチーズ", storage: "fridge", amountValue: 1, amountUnit: "袋", expiryDays: 21 },
  { category: "乳製品・日配", name: "バター", storage: "fridge", amountValue: 200, amountUnit: "g", expiryDays: 90 },
  { category: "乳製品・日配", name: "木綿豆腐", storage: "fridge", amountValue: 1, amountUnit: "丁", expiryDays: 5 },
  { category: "乳製品・日配", name: "絹ごし豆腐", storage: "fridge", amountValue: 1, amountUnit: "丁", expiryDays: 5 },
  { category: "乳製品・日配", name: "納豆（3パック）", storage: "fridge", amountValue: 3, amountUnit: "パック", expiryDays: 7 },
  { category: "穀類・麺類", name: "精白米（開封後・常温保存）", storage: "room", amountValue: 5, amountUnit: "kg", expiryDays: 30 },
  { category: "穀類・麺類", name: "無洗米（常温保存）", storage: "room", amountValue: 5, amountUnit: "kg", expiryDays: 30 },
  { category: "穀類・麺類", name: "パックご飯", storage: "room", amountValue: 3, amountUnit: "個", expiryDays: 180 },
  { category: "穀類・麺類", name: "冷凍ご飯", storage: "freezer", amountValue: 4, amountUnit: "個", expiryDays: 30 },
  { category: "穀類・麺類", name: "パスタ（スパゲッティ・乾麺）", storage: "room", amountValue: 500, amountUnit: "g", expiryDays: 365 },
  { category: "穀類・麺類", name: "そうめん（乾麺）", storage: "room", amountValue: 500, amountUnit: "g", expiryDays: 365 },
  { category: "穀類・麺類", name: "ひやむぎ（乾麺）", storage: "room", amountValue: 500, amountUnit: "g", expiryDays: 365 },
  { category: "穀類・麺類", name: "そば（乾麺）", storage: "room", amountValue: 300, amountUnit: "g", expiryDays: 270 },
  { category: "穀類・麺類", name: "うどん（乾麺）", storage: "room", amountValue: 300, amountUnit: "g", expiryDays: 365 },
  { category: "穀類・麺類", name: "ゆでうどん・焼きそば麺", storage: "fridge", amountValue: 3, amountUnit: "玉", expiryDays: 7 },
  { category: "穀類・麺類", name: "冷凍うどん", storage: "freezer", amountValue: 5, amountUnit: "玉", expiryDays: 180 },
  { category: "穀類・麺類", name: "食パン", storage: "room", amountValue: 6, amountUnit: "枚", expiryDays: 4 },
  { category: "調味料・その他", name: "濃口しょうゆ（開封後・冷蔵）", storage: "fridge", amountValue: 1000, amountUnit: "mL", expiryDays: 90 },
  { category: "調味料・その他", name: "料理酒", storage: "room", amountValue: 1000, amountUnit: "mL", expiryDays: 180 },
  { category: "調味料・その他", name: "本みりん", storage: "room", amountValue: 1000, amountUnit: "mL", expiryDays: 180 },
  { category: "調味料・その他", name: "穀物酢・米酢", storage: "room", amountValue: 500, amountUnit: "mL", expiryDays: 365 },
  { category: "調味料・その他", name: "砂糖", storage: "room", amountValue: 1000, amountUnit: "g", expiryDays: 730 },
  { category: "調味料・その他", name: "食塩", storage: "room", amountValue: 500, amountUnit: "g", expiryDays: 730 },
  { category: "調味料・その他", name: "味噌", storage: "fridge", amountValue: 750, amountUnit: "g", expiryDays: 120 },
  { category: "調味料・その他", name: "サラダ油", storage: "room", amountValue: 1000, amountUnit: "g", expiryDays: 365 },
  { category: "調味料・その他", name: "ごま油", storage: "room", amountValue: 200, amountUnit: "g", expiryDays: 365 },
  { category: "調味料・その他", name: "オリーブオイル", storage: "room", amountValue: 400, amountUnit: "g", expiryDays: 365 },
  { category: "調味料・その他", name: "マヨネーズ", storage: "fridge", amountValue: 450, amountUnit: "g", expiryDays: 90 },
  { category: "調味料・その他", name: "トマトケチャップ", storage: "fridge", amountValue: 500, amountUnit: "g", expiryDays: 90 },
  { category: "調味料・その他", name: "中濃ソース・ウスターソース", storage: "room", amountValue: 500, amountUnit: "mL", expiryDays: 180 },
  { category: "調味料・その他", name: "めんつゆ", storage: "fridge", amountValue: 500, amountUnit: "mL", expiryDays: 60 },
  { category: "調味料・その他", name: "ぽん酢しょうゆ", storage: "fridge", amountValue: 360, amountUnit: "mL", expiryDays: 90 },
  { category: "調味料・その他", name: "顆粒和風だし", storage: "room", amountValue: 120, amountUnit: "g", expiryDays: 365 },
  { category: "調味料・その他", name: "鶏ガラスープの素", storage: "room", amountValue: 110, amountUnit: "g", expiryDays: 365 },
  { category: "調味料・その他", name: "コンソメ", storage: "room", amountValue: 100, amountUnit: "g", expiryDays: 365 },
  { category: "調味料・その他", name: "おろしにんにく・しょうがチューブ", storage: "fridge", amountValue: 1, amountUnit: "本", expiryDays: 60 }
];

let csvMasterItems = [...FALLBACK_MASTER_ITEMS];

function safeJsonParse(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

function formatLocalDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function normalizeStorageCode(val) {
  const s = String(val || "").trim();
  if (s === "freezer" || s === "冷凍") return "freezer";
  if (s === "room" || s === "常温") return "room";
  return "fridge";
}

function getStorageLabel(storage) {
  const code = normalizeStorageCode(storage);
  if (code === "freezer") return "冷凍";
  if (code === "room") return "常温";
  return "冷蔵";
}

function getState() {
  return {
    fridgeItems: safeJsonParse("fridgeItems", []),
    shoppingItems: safeJsonParse("shoppingItems", []),
    frequentItems: safeJsonParse("frequentItems", []),
    customExpiryMaster: safeJsonParse("customExpiryMaster", {}),
    janMaster: safeJsonParse("janMaster", {}),
    settings: {
      ...DEFAULT_SETTINGS,
      ...safeJsonParse("appSettings", {})
    }
  };
}

function saveState(state) {
  localStorage.setItem("fridgeItems", JSON.stringify(state.fridgeItems || []));
  localStorage.setItem("shoppingItems", JSON.stringify(state.shoppingItems || []));
  localStorage.setItem("frequentItems", JSON.stringify(state.frequentItems || []));
  localStorage.setItem("customExpiryMaster", JSON.stringify(state.customExpiryMaster || {}));
  localStorage.setItem("janMaster", JSON.stringify(state.janMaster || {}));
  localStorage.setItem(
    "appSettings",
    JSON.stringify({
      ...DEFAULT_SETTINGS,
      ...(state.settings || {})
    })
  );
}

function recordFrequentItem(state, {
  name,
  expiry = "",
  storage = "fridge",
  category = "調味料・その他",
  amountValue = "",
  amountUnit = ""
}) {
  if (!name) return;
  if (!Array.isArray(state.frequentItems)) {
    state.frequentItems = [];
  }

  let expiryDays = null;
  if (expiry) {
    const d = getDaysUntil(expiry);
    if (d !== null && d >= 0) {
      expiryDays = d;
      state.customExpiryMaster[name] = d;
    }
  } else if (typeof state.customExpiryMaster[name] === "number") {
    expiryDays = state.customExpiryMaster[name];
  } else {
    const fromMaster = csvMasterItems.find((m) => m.name === name);
    if (fromMaster && typeof fromMaster.expiryDays === "number") {
      expiryDays = fromMaster.expiryDays;
    }
  }

  const existingIndex = state.frequentItems.findIndex((f) => f.name === name);
  const prev = existingIndex >= 0 ? state.frequentItems[existingIndex] : null;

  const nextEntry = {
    name,
    storage: normalizeStorageCode(storage),
    category: category || prev?.category || "調味料・その他",
    amountValue:
      amountValue !== "" && amountValue !== undefined && amountValue !== null
        ? Number(amountValue)
        : (prev?.amountValue ?? ""),
    amountUnit: amountUnit || prev?.amountUnit || "",
    expiryDays: expiryDays !== null ? expiryDays : (prev?.expiryDays ?? null),
    lastExpiry: expiry || prev?.lastExpiry || "",
    count: (prev?.count || 0) + 1,
    updatedAt: Date.now()
  };

  if (existingIndex >= 0) {
    state.frequentItems.splice(existingIndex, 1);
  }
  state.frequentItems.unshift(nextEntry);
}

// ==========================================
// CSVマスタ読込＆出力（設定画面から利用）
// ==========================================
function parseCsvLines(text) {
  const cleaned = text.replace(/^\uFEFF/, "");
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length <= 1) return [];

  const parsed = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.replace(/^"|"$/g, "").trim());
    if (cols.length < 3 || !cols[2]) continue;

    const category = cols[1] || "調味料・その他";
    const name = cols[2];
    const storage = normalizeStorageCode(cols[3]);
    const amountValue = cols[4] !== "" && !Number.isNaN(Number(cols[4])) ? Number(cols[4]) : "";
    const amountUnit = cols[5] || "";
    const expiryDays = cols[6] !== "" && !Number.isNaN(Number(cols[6])) ? Number(cols[6]) : null;

    parsed.push({
      category,
      name,
      storage,
      amountValue,
      amountUnit,
      expiryDays
    });
  }
  return parsed;
}

async function loadCsvMaster() {
  const cached = safeJsonParse("cachedCsvMaster", null);
  if (Array.isArray(cached) && cached.length > 0) {
    csvMasterItems = cached;
  }

  try {
    const res = await fetch("./food_master.csv");
    if (res.ok) {
      const text = await res.text();
      const items = parseCsvLines(text);
      if (items.length > 0) {
        csvMasterItems = items;
        localStorage.setItem("cachedCsvMaster", JSON.stringify(items));
      }
    }
  } catch (_) {}
}

function getMergedMasterItems() {
  const { frequentItems } = getState();
  const mergedMap = new Map();

  csvMasterItems.forEach((item) => {
    mergedMap.set(item.name, item);
  });

  (frequentItems || []).forEach((item) => {
    const existing = mergedMap.get(item.name);
    mergedMap.set(item.name, {
      category: item.category || existing?.category || "調味料・その他",
      name: item.name,
      storage: normalizeStorageCode(item.storage || existing?.storage),
      amountValue:
        item.amountValue !== "" && item.amountValue !== undefined && item.amountValue !== null
          ? item.amountValue
          : (existing?.amountValue ?? ""),
      amountUnit: item.amountUnit || existing?.amountUnit || "",
      expiryDays:
        typeof item.expiryDays === "number"
          ? item.expiryDays
          : (existing?.expiryDays ?? null)
    });
  });

  return Array.from(mergedMap.values());
}

function applyPresetToFormAndOpenManual(entry) {
  const nameInput = document.getElementById("itemName");
  const storageInput = document.getElementById("itemStorage");
  const categoryInput = document.getElementById("itemCategory");
  const amountValueInput = document.getElementById("itemAmountValue");
  const amountUnitInput = document.getElementById("itemAmountUnit");
  const expiryInput = document.getElementById("itemExpiry");

  if (nameInput) nameInput.value = entry.name || "";
  if (storageInput) storageInput.value = normalizeStorageCode(entry.storage);
  if (categoryInput && entry.category) categoryInput.value = entry.category;
  if (amountValueInput) {
    amountValueInput.value =
      entry.amountValue !== "" && entry.amountValue !== undefined && entry.amountValue !== null
        ? String(entry.amountValue)
        : "";
  }
  if (amountUnitInput) amountUnitInput.value = entry.amountUnit || "";

  if (expiryInput) {
    if (typeof entry.expiryDays === "number" && entry.expiryDays >= 0) {
      const d = new Date();
      d.setDate(d.getDate() + Number(entry.expiryDays));
      expiryInput.value = formatLocalDateStr(d);
    } else {
      expiryInput.value = "";
    }
  }

  closePresetModal();
  openManualAddModal();
}

// ==========================================
// プリセットポップアップ（カテゴリ ＞ 商品名）
// ==========================================
function openPresetModal() {
  selectedPresetCategory = null;
  renderPresetModalContent();
  const modal = document.getElementById("presetModal");
  if (modal) modal.style.display = "flex";
}

function closePresetModal() {
  const modal = document.getElementById("presetModal");
  if (modal) modal.style.display = "none";
}

function renderPresetModalContent() {
  const breadcrumb = document.getElementById("presetBreadcrumb");
  const backBtn = document.getElementById("presetBackBtn");
  const body = document.getElementById("presetModalBody");
  if (!breadcrumb || !backBtn || !body) return;

  const allItems = getMergedMasterItems();
  body.innerHTML = "";

  if (!selectedPresetCategory) {
    breadcrumb.textContent = "① カテゴリを選択してください";
    backBtn.style.display = "none";

    DEFAULT_CATEGORIES.forEach((cat) => {
      const count = allItems.filter((i) => (i.category || "調味料・その他") === cat).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-chip";
      btn.textContent = `${cat}（${count}件）`;
      btn.addEventListener("click", () => {
        selectedPresetCategory = cat;
        renderPresetModalContent();
      });
      body.appendChild(btn);
    });
  } else {
    breadcrumb.textContent = `② ${selectedPresetCategory} ＞ 商品名を選択`;
    backBtn.style.display = "inline-block";

    const itemsInCat = allItems.filter(
      (i) => (i.category || "調味料・その他") === selectedPresetCategory
    );

    if (itemsInCat.length === 0) {
      body.innerHTML = `<span class="empty-hint">このカテゴリの食品はありません。</span>`;
      return;
    }

    itemsInCat.forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-chip";
      const storageTag = getStorageLabel(entry.storage);
      const daysTag = typeof entry.expiryDays === "number" ? `/${entry.expiryDays}日` : "";
      btn.textContent = `${entry.name}（${storageTag}${daysTag}）`;
      btn.addEventListener("click", () => applyPresetToFormAndOpenManual(entry));
      body.appendChild(btn);
    });
  }
}

document.getElementById("openPresetModalBtn")?.addEventListener("click", openPresetModal);
document.getElementById("closePresetModalBtn")?.addEventListener("click", closePresetModal);
document.getElementById("presetBackBtn")?.addEventListener("click", () => {
  selectedPresetCategory = null;
  renderPresetModalContent();
});
document.getElementById("presetModal")?.addEventListener("click", (e) => {
  if (e.target.id === "presetModal") closePresetModal();
});

// ==========================================
// 手動追加ポップアップ
// ==========================================
function openManualAddModal() {
  const modal = document.getElementById("manualAddModal");
  if (modal) modal.style.display = "flex";
  setTimeout(() => document.getElementById("itemName")?.focus(), 50);
}

function closeManualAddModal() {
  const modal = document.getElementById("manualAddModal");
  if (modal) modal.style.display = "none";
}

document.getElementById("openManualModalBtn")?.addEventListener("click", () => {
  openManualAddModal();
});
document.getElementById("closeManualAddModalBtn")?.addEventListener("click", closeManualAddModal);
document.getElementById("manualAddModal")?.addEventListener("click", (e) => {
  if (e.target.id === "manualAddModal") closeManualAddModal();
});

// ==========================================
// CSV保存・読込（設定画面）
// ==========================================
function exportMergedMasterCsv() {
  const mergedList = getMergedMasterItems();
  const rows = [
    ["No.", "カテゴリ", "食品名", "推奨保存場所", "標準数量", "単位", "消費期限目安日数"]
  ];

  mergedList.forEach((item, idx) => {
    rows.push([
      idx + 1,
      item.category,
      item.name,
      getStorageLabel(item.storage),
      item.amountValue ?? "",
      item.amountUnit ?? "",
      item.expiryDays ?? ""
    ]);
  });

  const csvString =
    "\uFEFF" +
    rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\r\n");

  const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "food_master.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showNotice("定番マスタ＋よく使う項目を food_master.csv として保存しました。");
}

document.getElementById("exportMergedCsvBtn")?.addEventListener("click", exportMergedMasterCsv);

document.getElementById("importCsvInput")?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const items = parseCsvLines(text);
    if (items.length === 0) {
      showNotice("CSVから食品データを読み取れませんでした。");
      return;
    }
    csvMasterItems = items;
    localStorage.setItem("cachedCsvMaster", JSON.stringify(items));
    showNotice(`CSVから ${items.length} 件の定番食品を読み込みました！`);
  } catch (err) {
    console.error(err);
    showNotice("CSVファイルの読み込みに失敗しました。");
  } finally {
    e.target.value = "";
  }
});

// ==========================================
// Firebase 同期
// ==========================================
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
        frequentItems: data.frequentItems || [],
        customExpiryMaster: data.customExpiryMaster || {},
        janMaster: data.janMaster || {},
        settings: {
          ...DEFAULT_SETTINGS,
          ...(data.settings || {})
        }
      });
      applySettingsToUI();
      renderAll();
      checkExpiryNotifications();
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
const manualSyncBtn = document.getElementById("manualSyncBtn");
const syncStatus = document.getElementById("syncStatus");
const accountDetail = document.getElementById("accountDetail");
const alertBanner = document.getElementById("alertBanner");
const alertText = document.getElementById("alertText");

function showNotice(msg) {
  if (!alertText || !alertBanner) return;
  alertText.textContent = msg;
  alertBanner.style.display = "flex";
  clearTimeout(showNotice._timer);
  showNotice._timer = setTimeout(() => {
    alertBanner.style.display = "none";
  }, 4000);
}

function openSidebar() {
  sidebar?.classList.add("active");
  sidebarOverlay?.classList.add("active");
}

function closeSidebar() {
  sidebar?.classList.remove("active");
  sidebarOverlay?.classList.remove("active");
}

openSidebarBtn?.addEventListener("click", openSidebar);
closeSidebarBtn?.addEventListener("click", closeSidebar);
sidebarOverlay?.addEventListener("click", closeSidebar);

function switchView(targetId) {
  if (targetId !== "viewAdd") stopBarcodeScanner();
  views.forEach((v) => v.classList.toggle("active", v.id === targetId));
  sidebarNavBtns.forEach((b) => b.classList.toggle("active", b.dataset.target === targetId));
  closeSidebar();
}

sidebarNavBtns.forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.target));
});

function applySettingsToUI() {
  const { settings } = getState();
  const theme = settings.theme || "sky";
  const viewMode = settings.stockViewMode === "shelf" ? "shelf" : "list";
  const groupBy = ["expiry", "category", "storage"].includes(settings.stockGroupBy)
    ? settings.stockGroupBy
    : "expiry";

  document.body.dataset.theme = theme;

  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === theme);
  });

  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.viewMode === viewMode);
  });

  document.querySelectorAll(".group-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.groupBy === groupBy);
  });

  const notifyCheckbox = document.getElementById("notifyEnabledInput");
  const notifyDaysSelect = document.getElementById("notifyDaysInput");
  if (notifyCheckbox) notifyCheckbox.checked = Boolean(settings.notifyEnabled);
  if (notifyDaysSelect) notifyDaysSelect.value = String(settings.notifyDays || 3);
}

document.querySelectorAll(".theme-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const nextTheme = btn.dataset.theme || "sky";
    const state = getState();
    state.settings.theme = nextTheme;
    saveState(state);
    applySettingsToUI();
    await syncToCloud();
  });
});

document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const nextMode = btn.dataset.viewMode === "shelf" ? "shelf" : "list";
    const state = getState();
    state.settings.stockViewMode = nextMode;
    saveState(state);
    applySettingsToUI();
    renderStockList();
    await syncToCloud();
    showNotice(
      nextMode === "shelf"
        ? "棚（段）表示に切り替えました。"
        : "リスト表示に切り替えました。"
    );
  });
});

document.querySelectorAll(".group-btn").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const nextGroup = btn.dataset.groupBy;
    if (!["expiry", "category", "storage"].includes(nextGroup)) return;
    const state = getState();
    state.settings.stockGroupBy = nextGroup;
    saveState(state);
    applySettingsToUI();
    renderStockList();
    await syncToCloud();
    const labelMap = {
      expiry: "消費期限別",
      category: "カテゴリ別",
      storage: "冷蔵・冷凍・常温"
    };
    showNotice(`「${labelMap[nextGroup]}」に切り替えました。`);
  });
});

document.getElementById("notifyEnabledInput")?.addEventListener("change", async (e) => {
  const enabled = e.target.checked;
  if (enabled && "Notification" in window && Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch (_) {}
  }
  const state = getState();
  state.settings.notifyEnabled = enabled;
  saveState(state);
  await syncToCloud();
  showNotice(enabled ? "期限通知を有効にしました。" : "期限通知をオフにしました。");
});

document.getElementById("notifyDaysInput")?.addEventListener("change", async (e) => {
  const days = Number(e.target.value) || 3;
  const state = getState();
  state.settings.notifyDays = days;
  saveState(state);
  renderAll();
  await syncToCloud();
  showNotice(`期限注意の対象を「${days}日前まで」に変更しました。`);
});

// 期限切れ・期限間近の食品をチェックして通知（1日1回を基本とし、force: true で強制テスト）
function checkExpiryNotifications({ force = false } = {}) {
  const { fridgeItems, settings } = getState();
  if (!settings.notifyEnabled && !force) return;

  const threshold = Number(settings.notifyDays) || 3;
  const todayStr = formatLocalDateStr(new Date());

  const expiredOrToday = [];
  const soon = [];

  fridgeItems.forEach((item) => {
    const days = getDaysUntil(item.expiry);
    if (days === null) return;
    if (days <= 0) {
      expiredOrToday.push(item);
    } else if (days <= threshold) {
      soon.push(item);
    }
  });

  const totalCount = expiredOrToday.length + soon.length;
  const parts = [];
  if (expiredOrToday.length > 0) parts.push(`期限切れ・当日 ${expiredOrToday.length}件`);
  if (soon.length > 0) parts.push(`${threshold}日以内 ${soon.length}件`);
  const summary = parts.join(" / ");

  const lastNotified = localStorage.getItem("lastExpiryNotifyDate");
  if (!force && totalCount > 0 && lastNotified !== todayStr) {
    localStorage.setItem("lastExpiryNotifyDate", todayStr);
    showNotice(`⏰ 期限お知らせ：${summary}`);

    if (settings.notifyEnabled && "Notification" in window && Notification.permission === "granted") {
      new Notification("冷蔵庫ストック", {
        body: summary
      });
    }
  }

  return { totalCount, summary, threshold };
}

document.getElementById("testNotifyBtn")?.addEventListener("click", async () => {
  const { settings } = getState();
  const { totalCount, summary, threshold } = checkExpiryNotifications({ force: true });

  if (!("Notification" in window)) {
    showNotice(
      totalCount > 0
        ? `テスト完了：${summary}（このブラウザはWeb通知に未対応のため画面表示のみです）`
        : `テスト完了：期限が近い食品（${threshold}日以内）はありません。`
    );
    return;
  }

  if (Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch (_) {}
  }

  if (Notification.permission === "granted") {
    const bodyText =
      totalCount > 0
        ? summary
        : `通知テストです（${threshold}日以内の期限対象食品はありません）。`;
    new Notification("冷蔵庫ストック", { body: bodyText });
    showNotice(
      settings.notifyEnabled
        ? `通知テストを送信しました（${bodyText}）`
        : "ブラウザ通知を送信しました（※設定の「通知を有効にする」もオンにすると自動通知されます）"
    );
  } else if (Notification.permission === "denied") {
    showNotice("ブラウザの通知がブロックされています。ブラウザまたは端末の設定から通知を許可してください。");
  } else {
    showNotice("通知の許可が未完了です。通知を許可してからもう一度お試しください。");
  }
});

function updateStatusText() {
  const online = navigator.onLine;
  if (!syncStatus) return;

  if (currentUser) {
    syncStatus.textContent = online
      ? "状態：ログイン済み（クラウド同期対応）"
      : "状態：ログイン済み・オフライン中（復帰時に同期）";
    if (accountDetail) {
      accountDetail.textContent = `${currentUser.displayName || "Googleユーザー"}（${currentUser.email || ""}）`;
    }
  } else {
    syncStatus.textContent = online
      ? "状態：未ログイン（この端末に保存）"
      : "状態：未ログイン・オフライン中（この端末に保存）";
    if (accountDetail) {
      accountDetail.textContent = "Googleログインすると複数端末でデータを同期できます。";
    }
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
  if (authBtn) {
    authBtn.textContent = user ? "ログアウト" : "Googleログイン";
  }
  if (user) {
    await loadFromCloud(user.uid);
  }
  updateStatusText();
});

if (authBtn) {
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
}

if (manualSyncBtn) {
  manualSyncBtn.addEventListener("click", async () => {
    if (!currentUser) {
      showNotice("先にGoogleログインを行ってください。");
      return;
    }
    await syncToCloud();
    await loadFromCloud(currentUser.uid);
    showNotice("クラウドと同期しました。");
  });
}

window.addEventListener("online", async () => {
  updateStatusText();
  if (currentUser) {
    await loadFromCloud(currentUser.uid);
    showNotice("オンラインに復帰し、同期しました。");
  }
});
window.addEventListener("offline", updateStatusText);

// 日付・期限ヘルパー
function calcAutoExpiry(name, customMaster, frequentItems = []) {
  const fromFreq = frequentItems.find((f) => f.name === name);
  const fromCsv = csvMasterItems.find((m) => m.name === name);
  const days =
    customMaster[name] ??
    (typeof fromFreq?.expiryDays === "number" ? fromFreq.expiryDays : undefined) ??
    (typeof fromCsv?.expiryDays === "number" ? fromCsv.expiryDays : undefined);

  if (days === undefined || days === null || days === "") {
    return { dateStr: "", isEstimated: false };
  }
  const d = new Date();
  d.setDate(d.getDate() + Number(days));
  return { dateStr: formatLocalDateStr(d), isEstimated: true };
}

function getDaysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function formatExpiryLabel(item, thresholdDays = 3) {
  if (!item.expiry) return { text: "期限未設定", cls: "badge-expiry-ok", days: null };
  const days = getDaysUntil(item.expiry);
  if (days === null) return { text: "期限未設定", cls: "badge-expiry-ok", days: null };
  const prefix = item.isEstimated ? "目安 " : "";
  if (days < 0) {
    return { text: `${prefix}${Math.abs(days)}日超過 (${item.expiry})`, cls: "badge-expiry-danger", days };
  }
  if (days === 0) {
    return { text: `${prefix}今日まで (${item.expiry})`, cls: "badge-expiry-danger", days };
  }
  if (days <= thresholdDays) {
    return { text: `${prefix}あと${days}日 (${item.expiry})`, cls: "badge-expiry-warn", days };
  }
  return { text: `${prefix}あと${days}日 (${item.expiry})`, cls: "badge-expiry-ok", days };
}

// 描画処理
function renderExpiringHome() {
  const container = document.getElementById("expiringList");
  if (!container) return;
  const { fridgeItems, settings } = getState();
  const threshold = Number(settings.notifyDays) || 3;

  const soonItems = fridgeItems
    .map((item) => ({ item, info: formatExpiryLabel(item, threshold) }))
    .filter(({ info }) => info.days !== null && info.days <= threshold)
    .sort((a, b) => a.info.days - b.info.days);

  if (soonItems.length === 0) {
    container.innerHTML = `<div class="empty-placeholder">期限が近い食品（${threshold}日以内）はありません。</div>`;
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
          <span class="badge badge-amount">${escapeHtml(getStorageLabel(item.storage))}</span>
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

function formatAmountLabel(item) {
  const hasNum =
    item.amountValue !== "" &&
    item.amountValue !== null &&
    item.amountValue !== undefined &&
    !Number.isNaN(Number(item.amountValue));
  if (!hasNum) return "";
  const numText = Number(item.amountValue);
  return item.amountUnit ? `${numText}${item.amountUnit}` : `${numText}`;
}

function buildStockGroups(items, groupBy, threshold) {
  if (groupBy === "storage") {
    return [
      {
        title: "🧊 冷蔵室",
        items: items.filter((i) => normalizeStorageCode(i.storage) === "fridge")
      },
      {
        title: "❄️ 冷凍室",
        items: items.filter((i) => normalizeStorageCode(i.storage) === "freezer")
      },
      {
        title: "🏠 常温（パントリー・米びつ等）",
        items: items.filter((i) => normalizeStorageCode(i.storage) === "room")
      }
    ];
  }

  if (groupBy === "category") {
    const groups = DEFAULT_CATEGORIES.map((cat) => ({
      title: `🏷️ ${cat}`,
      items: items.filter((i) => (i.category || "調味料・その他") === cat)
    }));
    const otherItems = items.filter((i) => !DEFAULT_CATEGORIES.includes(i.category || "調味料・その他"));
    if (otherItems.length > 0) {
      groups.push({ title: "🏷️ その他", items: otherItems });
    }
    return groups;
  }

  const expiredOrToday = [];
  const soon = [];
  const laterOrNone = [];

  items.forEach((item) => {
    const days = getDaysUntil(item.expiry);
    if (days !== null && days <= 0) {
      expiredOrToday.push(item);
    } else if (days !== null && days <= threshold) {
      soon.push(item);
    } else {
      laterOrNone.push(item);
    }
  });

  return [
    { title: "🚨 期限切れ・今日まで", items: expiredOrToday },
    { title: `⚠️ 期限まもなく（${threshold}日以内）`, items: soon },
    { title: "📅 まだ余裕あり・期限未設定", items: laterOrNone }
  ];
}

function renderStockList() {
  const container = document.getElementById("stockList");
  if (!container) return;
  const { fridgeItems, settings } = getState();
  const threshold = Number(settings.notifyDays) || 3;
  const viewMode = settings.stockViewMode === "shelf" ? "shelf" : "list";
  const groupBy = ["expiry", "category", "storage"].includes(settings.stockGroupBy)
    ? settings.stockGroupBy
    : "expiry";

  const filtered = fridgeItems.filter((item) => {
    if (currentFilter === "low") return item.status === "low";
    if (currentFilter === "expiring") {
      const days = getDaysUntil(item.expiry);
      return days !== null && days <= threshold;
    }
    return true;
  });

  if (filtered.length === 0) {
    container.className = "card-list";
    container.innerHTML = `<div class="empty-placeholder">該当する在庫がありません。</div>`;
    return;
  }

  const groups = buildStockGroups(filtered, groupBy, threshold).filter((g) => g.items.length > 0);

  if (viewMode === "shelf") {
    container.className = "fridge-shelves";
    container.innerHTML = "";

    groups.forEach((group) => {
      const shelfEl = document.createElement("div");
      shelfEl.className = "fridge-shelf";

      const headerEl = document.createElement("div");
      headerEl.className = "fridge-shelf-header";
      headerEl.innerHTML = `<span>${escapeHtml(group.title)}</span><span>${group.items.length}点</span>`;
      shelfEl.appendChild(headerEl);

      const rackEl = document.createElement("div");
      rackEl.className = "fridge-shelf-rack";

      group.items.forEach((item) => {
        const info = formatExpiryLabel(item, threshold);
        const amountText = formatAmountLabel(item);
        const storageText = getStorageLabel(item.storage);
        const urgencyClass =
          info.days !== null && info.days <= 0
            ? "urgent"
            : info.days !== null && info.days <= threshold
            ? "soon"
            : "";
        const slot = document.createElement("div");
        slot.className = `shelf-item ${urgencyClass}`;
        slot.innerHTML = `
          <div class="shelf-item-name">${escapeHtml(item.name)}</div>
          <span class="badge ${info.cls}">${info.text}</span>
          <span class="badge badge-amount">${escapeHtml(storageText)}</span>
          <span class="badge ${item.status === "low" ? "badge-low" : "badge-plenty"}">
            ${item.status === "low" ? "残りわずか" : "十分ある"}${
              amountText ? ` (${escapeHtml(amountText)})` : ""
            }
          </span>
          <div class="shelf-item-actions">
            <button class="mini-btn edit-item" type="button" title="編集">編集</button>
            <button class="mini-btn buy" type="button" title="買い物へ">🛒</button>
            <button class="mini-btn done" type="button" title="消費">消費</button>
            <button class="mini-btn del-item" type="button" title="削除">×</button>
          </div>
        `;
        slot.querySelector(".edit-item").addEventListener("click", () => openEditModal(item.id));
        slot.querySelector(".buy").addEventListener("click", () => moveItemToShopping(item.id, false));
        slot.querySelector(".done").addEventListener("click", () => consumeItem(item.id));
        slot.querySelector(".del-item").addEventListener("click", () => deleteFridgeItem(item.id));
        rackEl.appendChild(slot);
      });

      shelfEl.appendChild(rackEl);
      container.appendChild(shelfEl);
    });
    return;
  }

  container.className = "card-list";
  container.innerHTML = "";

  groups.forEach((group) => {
    const groupHeader = document.createElement("div");
    groupHeader.className = "list-group-header";
    groupHeader.textContent = `${group.title}（${group.items.length}）`;
    container.appendChild(groupHeader);

    group.items.forEach((item) => {
      const info = formatExpiryLabel(item, threshold);
      const amountText = formatAmountLabel(item);
      const storageText = getStorageLabel(item.storage);
      const card = document.createElement("div");
      card.className = `item-card ${
        info.days !== null && info.days <= 0
          ? "urgent"
          : info.days !== null && info.days <= threshold
          ? "soon"
          : ""
      }`;
      card.innerHTML = `
        <div class="item-info">
          <span class="item-title">${escapeHtml(item.name)}</span>
          <div class="item-meta">
            <span class="badge ${item.status === "low" ? "badge-low" : "badge-plenty"}">
              ${item.status === "low" ? "残りわずか" : "十分ある"}
            </span>
            ${amountText ? `<span class="badge badge-amount">${escapeHtml(amountText)}</span>` : ""}
            <span class="badge badge-amount">${escapeHtml(storageText)}</span>
            <span class="badge ${info.cls}">${info.text}</span>
          </div>
        </div>
        <div class="item-actions">
          <button class="mini-btn edit-item" type="button">編集</button>
          <button class="mini-btn buy" type="button">🛒</button>
          <button class="mini-btn done" type="button">消費</button>
          <button class="mini-btn del-item" type="button">削除</button>
        </div>
      `;
      card.querySelector(".edit-item").addEventListener("click", () => openEditModal(item.id));
      card.querySelector(".buy").addEventListener("click", () => moveItemToShopping(item.id, false));
      card.querySelector(".done").addEventListener("click", () => consumeItem(item.id));
      card.querySelector(".del-item").addEventListener("click", () => deleteFridgeItem(item.id));
      container.appendChild(card);
    });
  });
}

function openEditModal(id) {
  const { fridgeItems } = getState();
  const item = fridgeItems.find((i) => i.id === id);
  if (!item) return;

  document.getElementById("editItemId").value = item.id;
  document.getElementById("editItemName").value = item.name || "";
  document.getElementById("editItemStorage").value = normalizeStorageCode(item.storage);
  document.getElementById("editItemCategory").value = item.category || "調味料・その他";
  document.getElementById("editItemStatus").value = item.status === "low" ? "low" : "plenty";
  document.getElementById("editItemExpiry").value = item.expiry || "";
  document.getElementById("editItemAmountValue").value =
    item.amountValue !== "" && item.amountValue !== undefined && item.amountValue !== null
      ? item.amountValue
      : "";
  document.getElementById("editItemAmountUnit").value = item.amountUnit || "";

  document.getElementById("editModal").style.display = "flex";
}

function closeEditModal() {
  const modal = document.getElementById("editModal");
  if (modal) modal.style.display = "none";
}

async function updateFridgeItem(updated) {
  const state = getState();
  const target = state.fridgeItems.find((i) => i.id === updated.id);
  if (!target) return;

  target.name = updated.name;
  target.storage = normalizeStorageCode(updated.storage);
  target.category = updated.category || "調味料・その他";
  target.status = updated.status === "low" ? "low" : "plenty";
  target.expiry = updated.expiry || "";
  target.isEstimated = false;
  target.amountValue = updated.amountValue === "" ? "" : Number(updated.amountValue);
  target.amountUnit = updated.amountUnit || "";

  recordFrequentItem(state, {
    name: target.name,
    expiry: target.expiry,
    storage: target.storage,
    category: target.category,
    amountValue: target.amountValue,
    amountUnit: target.amountUnit
  });

  saveState(state);
  renderAll();
  await syncToCloud();
  showNotice(`「${updated.name}」を更新しました。`);
}

async function deleteFridgeItem(id) {
  const state = getState();
  const target = state.fridgeItems.find((i) => i.id === id);
  state.fridgeItems = state.fridgeItems.filter((i) => i.id !== id);
  saveState(state);
  renderAll();
  await syncToCloud();
  if (target) showNotice(`「${target.name}」を削除しました。`);
}

document.getElementById("closeEditModalBtn")?.addEventListener("click", closeEditModal);
document.getElementById("editModal")?.addEventListener("click", (e) => {
  if (e.target.id === "editModal") closeEditModal();
});

document.getElementById("editForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("editItemId").value;
  const name = document.getElementById("editItemName").value.trim();
  if (!id || !name) return;

  await updateFridgeItem({
    id,
    name,
    storage: document.getElementById("editItemStorage").value,
    category: document.getElementById("editItemCategory").value,
    status: document.getElementById("editItemStatus").value,
    expiry: document.getElementById("editItemExpiry").value,
    amountValue: document.getElementById("editItemAmountValue").value.trim(),
    amountUnit: document.getElementById("editItemAmountUnit").value
  });
  closeEditModal();
});

document.getElementById("deleteEditItemBtn")?.addEventListener("click", async () => {
  const id = document.getElementById("editItemId").value;
  if (!id) return;
  await deleteFridgeItem(id);
  closeEditModal();
});

async function toggleShoppingChecked(shoppingId) {
  const state = getState();
  const target = state.shoppingItems.find((s) => s.id === shoppingId);
  if (!target) return;
  target.checked = !Boolean(target.checked);
  saveState(state);
  renderShoppingList();
  await syncToCloud();
}

async function batchBoughtToFridge() {
  const state = getState();
  const checkedItems = (state.shoppingItems || []).filter((s) => Boolean(s.checked));
  if (checkedItems.length === 0) return;

  // チェック済みを買い物リストから除外して保存
  const checkedIds = new Set(checkedItems.map((s) => s.id));
  state.shoppingItems = (state.shoppingItems || []).filter((s) => !checkedIds.has(s.id));
  saveState(state);

  // 各商品を在庫に追加（マスタ・履歴の保存場所や単位も引き継ぎ）
  for (const target of checkedItems) {
    const freq = (state.frequentItems || []).find((f) => f.name === target.name);
    const fromCsv = csvMasterItems.find((m) => m.name === target.name);
    await addFridgeItem({
      name: target.name,
      status: "plenty",
      storage: freq?.storage || fromCsv?.storage || "fridge",
      category: freq?.category || fromCsv?.category || "調味料・その他",
      amountValue: freq?.amountValue ?? fromCsv?.amountValue ?? "",
      amountUnit: freq?.amountUnit || fromCsv?.amountUnit || ""
    });
  }

  renderAll();
  await syncToCloud();
  showNotice(`${checkedItems.length}件を在庫に追加しました！`);
}

function renderShoppingList() {
  const container = document.getElementById("shoppingList");
  if (!container) return;
  const { shoppingItems } = getState();

  const checkedCount = (shoppingItems || []).filter((i) => Boolean(i.checked)).length;
  const batchBtn = document.getElementById("batchBoughtToFridgeBtn");
  const countSpan = document.getElementById("checkedShoppingCount");
  if (batchBtn && countSpan) {
    countSpan.textContent = String(checkedCount);
    batchBtn.style.display = checkedCount > 0 ? "inline-flex" : "none";
  }

  if (shoppingItems.length === 0) {
    container.innerHTML = `<div class="empty-placeholder">買うものリストは空です。</div>`;
    return;
  }

  container.innerHTML = "";
  shoppingItems.forEach((item) => {
    const isChecked = Boolean(item.checked);
    const card = document.createElement("div");
    card.className = `item-card${isChecked ? " checked-shopping" : ""}`;
    card.innerHTML = `
      <div class="shopping-item-left">
        <input
          type="checkbox"
          class="shopping-checkbox"
          ${isChecked ? "checked" : ""}
          aria-label="${escapeHtml(item.name)}をカゴに入れた"
        />
        <span class="item-title">${escapeHtml(item.name)}</span>
      </div>
      <div class="item-actions">
        <button class="mini-btn done" type="button">購入→在庫へ</button>
        <button class="mini-btn del" type="button">削除</button>
      </div>
    `;
    card.querySelector(".shopping-checkbox").addEventListener("change", () => toggleShoppingChecked(item.id));
    card.querySelector(".done").addEventListener("click", () => boughtToFridge(item.id));
    card.querySelector(".del").addEventListener("click", () => deleteShoppingItem(item.id));
    container.appendChild(card);
  });
}

function renderPresetChips() {
  const container = document.getElementById("presetChips");
  if (!container) return;
  const { frequentItems } = getState();

  container.innerHTML = "";
  if (!frequentItems || frequentItems.length === 0) {
    container.innerHTML = `<span class="empty-hint">登録した食品がここに「よく使う項目」として記録されます。</span>`;
    return;
  }

  frequentItems.slice(0, 20).forEach((entry) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-chip";

    const amountStr =
      entry.amountValue !== "" && entry.amountValue !== undefined && entry.amountValue !== null
        ? `${Number(entry.amountValue)}${entry.amountUnit || ""}`
        : "";
    const daysStr =
      typeof entry.expiryDays === "number" ? `${entry.expiryDays}日` : "";
    const subInfo = [amountStr, daysStr].filter(Boolean).join(" / ");

    btn.textContent = subInfo ? `${entry.name} (${subInfo})` : entry.name;
    btn.addEventListener("click", () => applyPresetToFormAndOpenManual(entry));
    container.appendChild(btn);
  });
}

function renderAll() {
  renderExpiringHome();
  renderStockList();
  renderShoppingList();
  renderPresetChips();
}

async function addFridgeItem({
  name,
  status = "plenty",
  expiry = "",
  jan = "",
  storage = "fridge",
  category = "調味料・その他",
  amountValue = "",
  amountUnit = ""
}) {
  const state = getState();
  let finalExpiry = expiry;
  let isEstimated = false;

  if (expiry) {
    const days = getDaysUntil(expiry);
    if (days !== null && days >= 0) {
      state.customExpiryMaster[name] = days;
    }
  } else {
    const auto = calcAutoExpiry(name, state.customExpiryMaster, state.frequentItems);
    finalExpiry = auto.dateStr;
    isEstimated = auto.isEstimated;
  }

  if (jan) {
    state.janMaster[jan] = name;
  }

  const parsedAmount = amountValue === "" ? "" : Number(amountValue);
  const normalizedStorage = normalizeStorageCode(storage);

  state.fridgeItems.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    status,
    expiry: finalExpiry,
    isEstimated,
    jan,
    storage: normalizedStorage,
    category: category || "調味料・その他",
    amountValue: parsedAmount,
    amountUnit: amountUnit || ""
  });

  recordFrequentItem(state, {
    name,
    expiry: finalExpiry,
    storage: normalizedStorage,
    category,
    amountValue: parsedAmount,
    amountUnit
  });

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
    state.shoppingItems.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: target.name
    });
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
  const freq = state.frequentItems.find((f) => f.name === target.name);
  const fromCsv = csvMasterItems.find((m) => m.name === target.name);
  saveState(state);

  await addFridgeItem({
    name: target.name,
    status: "plenty",
    storage: freq?.storage || fromCsv?.storage || "fridge",
    category: freq?.category || fromCsv?.category || "調味料・その他",
    amountValue: freq?.amountValue ?? fromCsv?.amountValue ?? "",
    amountUnit: freq?.amountUnit || fromCsv?.amountUnit || ""
  });
  showNotice(`「${target.name}」を在庫に追加しました！`);
}

async function deleteShoppingItem(shoppingId) {
  const state = getState();
  state.shoppingItems = state.shoppingItems.filter((s) => s.id !== shoppingId);
  saveState(state);
  renderAll();
  await syncToCloud();
}

// ホームからの画面遷移
document.getElementById("homeBarcodeBtn")?.addEventListener("click", () => {
  switchView("viewAdd");
  startBarcodeScanner();
});

document.getElementById("homeManualBtn")?.addEventListener("click", () => {
  switchView("viewAdd");
  const barcodeArea = document.getElementById("barcodeArea");
  if (barcodeArea) barcodeArea.style.display = "none";
  openManualAddModal();
});

document.getElementById("goStockFromHomeBtn")?.addEventListener("click", () => {
  switchView("viewStock");
});

document.querySelectorAll(".pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    currentFilter = pill.dataset.filter;
    renderStockList();
  });
});

// 手動追加フォーム送信（ポップアップ内）
document.getElementById("itemForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nameInput = document.getElementById("itemName");
  const statusInput = document.getElementById("itemStatus");
  const expiryInput = document.getElementById("itemExpiry");
  const janInput = document.getElementById("itemJan");
  const storageInput = document.getElementById("itemStorage");
  const categoryInput = document.getElementById("itemCategory");
  const amountValueInput = document.getElementById("itemAmountValue");
  const amountUnitInput = document.getElementById("itemAmountUnit");

  const name = nameInput?.value.trim() || "";
  if (!name) return;

  await addFridgeItem({
    name,
    status: statusInput ? statusInput.value : "plenty",
    expiry: expiryInput ? expiryInput.value : "",
    jan: janInput ? janInput.value.trim() : "",
    storage: storageInput ? storageInput.value : "fridge",
    category: categoryInput ? categoryInput.value : "調味料・その他",
    amountValue: amountValueInput ? amountValueInput.value.trim() : "",
    amountUnit: amountUnitInput ? amountUnitInput.value : ""
  });

  if (nameInput) nameInput.value = "";
  if (expiryInput) expiryInput.value = "";
  if (janInput) janInput.value = "";
  if (amountValueInput) amountValueInput.value = "";
  if (amountUnitInput) amountUnitInput.value = "";

  const keepAdding = document.getElementById("keepAddingInput")?.checked ?? false;
  showNotice(`「${name}」を在庫に追加しました！`);

  closeManualAddModal();
  if (keepAdding) {
    switchView("viewAdd");
  } else {
    switchView("viewHome");
  }
});

function withTimeout(promise, ms, message) {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new Error(message || "タイムアウトしました"));
    }, ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) clearTimeout(timerId);
  });
}

async function loadZxingLibrary() {
  if (window.ZXing && window.ZXing.BrowserMultiFormatReader) {
    return window.ZXing;
  }
  await withTimeout(
    new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-zxing="true"]');
      if (existing) {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js";
      script.async = true;
      script.dataset.zxing = "true";
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    }),
    8000,
    "ZXingライブラリの読み込みがタイムアウトしました"
  );
  return window.ZXing;
}

async function startBarcodeScanner() {
  const area = document.getElementById("barcodeArea");
  const video = document.getElementById("barcodeVideo");
  const status = document.getElementById("barcodeStatus");
  if (!area || !video || !status) return;

  stopBarcodeScanner();
  area.style.display = "block";
  status.textContent = "カメラを起動準備中...";

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    status.textContent = "このブラウザはカメラ起動に未対応です。下のJANコード手入力を使えます。";
    return;
  }

  try {
    barcodeStream = await withTimeout(
      navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      }),
      10000,
      "カメラの応答がタイムアウトしました"
    );

    video.srcObject = barcodeStream;
    video.setAttribute("playsinline", "true");
    await withTimeout(video.play(), 8000, "カメラ映像の再生がタイムアウトしました");

    if ("BarcodeDetector" in window) {
      const detector = new window.BarcodeDetector({
        formats: ["ean_13", "ean_8", "upc_a", "upc_e"]
      });
      status.textContent = "バーコードをカメラに向けてください（横向き・少し離すと読み取りやすいです）...";
      barcodeTimer = setInterval(async () => {
        if (!barcodeStream || video.readyState < 2) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0 && codes[0].rawValue) {
            handleDetectedJan(codes[0].rawValue);
          }
        } catch (_) {}
      }, 300);
      return;
    }

    status.textContent = "スキャナライブラリを読み込み中...";
    const ZXing = await loadZxingLibrary();
    zxingReader = new ZXing.BrowserMultiFormatReader();
    status.textContent = "バーコードをカメラに向けてください...";

    zxingReader.decodeFromVideoElementContinuously(video, (result) => {
      if (result && result.getText) {
        handleDetectedJan(result.getText());
      }
    });
  } catch (err) {
    console.warn("カメラ起動エラー:", err);
    stopBarcodeScanner();
    status.textContent =
      "カメラを起動できませんでした（権限確認・再読み込み・JANコード手入力をご利用ください）。";
  }
}

function stopBarcodeScanner() {
  if (barcodeTimer) {
    clearInterval(barcodeTimer);
    barcodeTimer = null;
  }
  if (zxingReader) {
    try {
      zxingReader.reset();
    } catch (_) {}
    zxingReader = null;
  }
  if (barcodeStream) {
    barcodeStream.getTracks().forEach((t) => t.stop());
    barcodeStream = null;
  }
}

async function fetchProductByJanFree(jan) {
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(jan)}.json`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.status !== 1 || !data.product) return null;

    const name =
      data.product.product_name_ja ||
      data.product.product_name ||
      "";
    return { found: Boolean(name), name };
  } catch (err) {
    console.warn("無料JAN検索エラー:", err);
    return null;
  }
}

async function handleDetectedJan(jan) {
  const cleanJan = String(jan || "").trim();
  if (!cleanJan) return;
  stopBarcodeScanner();

  const { janMaster } = getState();
  const itemJanEl = document.getElementById("itemJan");
  const manualJanEl = document.getElementById("manualJanInput");
  const nameInput = document.getElementById("itemName");
  const statusEl = document.getElementById("barcodeStatus");

  if (itemJanEl) itemJanEl.value = cleanJan;
  if (manualJanEl) manualJanEl.value = cleanJan;

  // 1. すでに登録済みのJANコードなら即反映
  if (janMaster[cleanJan]) {
    if (nameInput) nameInput.value = janMaster[cleanJan];
    if (statusEl) {
      statusEl.textContent = `登録済み商品「${janMaster[cleanJan]}」を検出しました！`;
    }
    openManualAddModal();
    return;
  }

  // 2. 未登録なら無料APIで検索
  if (statusEl) {
    statusEl.textContent = `コード (${cleanJan}) の商品情報を検索中...`;
  }

  const result = await fetchProductByJanFree(cleanJan);

  if (result && result.found && result.name) {
    if (nameInput) nameInput.value = result.name;
    if (statusEl) {
      statusEl.textContent = `「${result.name}」を取得しました。内容を確認して追加してください。`;
    }
  } else {
    if (nameInput) nameInput.value = "";
    if (statusEl) {
      statusEl.textContent = `未登録コード (${cleanJan}) です。商品名を入力して登録してください。`;
    }
  }

  openManualAddModal();
}

document.getElementById("closeBarcodeBtn")?.addEventListener("click", () => {
  stopBarcodeScanner();
  const area = document.getElementById("barcodeArea");
  if (area) area.style.display = "none";
});

document.getElementById("lookupJanBtn")?.addEventListener("click", () => {
  const jan = document.getElementById("manualJanInput")?.value.trim() || "";
  if (!jan) return;
  handleDetectedJan(jan);
});

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">")
    .replaceAll('"', """);
}

// ==========================================
// FAB ポップアップ制御（画面遷移なし・その場で追加）
// ==========================================
const foodAddChoiceModal = document.getElementById("foodAddChoiceModal");
const closeFoodAddChoiceBtn = document.getElementById("closeFoodAddChoiceBtn");
const choiceFoodPresetBtn = document.getElementById("choiceFoodPresetBtn");
const choiceFoodManualBtn = document.getElementById("choiceFoodManualBtn");

const quickAddFoodModal = document.getElementById("quickAddFoodModal");
const quickAddFoodForm = document.getElementById("quickAddFoodForm");
const closeQuickAddFoodBtn = document.getElementById("closeQuickAddFoodBtn");
const cancelQuickAddFoodBtn = document.getElementById("cancelQuickAddFoodBtn");

const shoppingAddChoiceModal = document.getElementById("shoppingAddChoiceModal");
const closeShoppingAddChoiceBtn = document.getElementById("closeShoppingAddChoiceBtn");
const choiceShoppingPresetBtn = document.getElementById("choiceShoppingPresetBtn");
const choiceShoppingManualBtn = document.getElementById("choiceShoppingManualBtn");

const shoppingPresetModal = document.getElementById("shoppingPresetModal");
const closeShoppingPresetBtn = document.getElementById("closeShoppingPresetBtn");
const shoppingPresetBackBtn = document.getElementById("shoppingPresetBackBtn");

const quickAddShoppingModal = document.getElementById("quickAddShoppingModal");
const quickAddShoppingForm = document.getElementById("quickAddShoppingForm");
const closeQuickAddShoppingBtn = document.getElementById("closeQuickAddShoppingBtn");
const cancelQuickAddShoppingBtn = document.getElementById("cancelQuickAddShoppingBtn");

// --- 食品追加：最初に「プリセット / 手動」を選べるポップアップ ---
function openFoodAddChoiceModal() {
  if (!foodAddChoiceModal) return;
  foodAddChoiceModal.style.display = "flex";
}

function closeFoodAddChoiceModal() {
  if (!foodAddChoiceModal) return;
  foodAddChoiceModal.style.display = "none";
}

function openQuickAddFoodModal() {
  if (!quickAddFoodModal) return;
  quickAddFoodForm?.reset();
  quickAddFoodModal.style.display = "flex";
  setTimeout(() => document.getElementById("quickFoodName")?.focus(), 50);
}

function closeQuickAddFoodModal() {
  if (!quickAddFoodModal) return;
  quickAddFoodModal.style.display = "none";
}

// ホーム・冷蔵庫画面のFAB → 最初に手動かプリセットかを選ぶポップアップ
document.getElementById("fabHomeAddBtn")?.addEventListener("click", openFoodAddChoiceModal);
document.getElementById("fabStockAddBtn")?.addEventListener("click", openFoodAddChoiceModal);

closeFoodAddChoiceBtn?.addEventListener("click", closeFoodAddChoiceModal);
foodAddChoiceModal?.addEventListener("click", (e) => {
  if (e.target === foodAddChoiceModal) closeFoodAddChoiceModal();
});

choiceFoodPresetBtn?.addEventListener("click", () => {
  closeFoodAddChoiceModal();
  openPresetModal();
});

choiceFoodManualBtn?.addEventListener("click", () => {
  closeFoodAddChoiceModal();
  openQuickAddFoodModal();
});

closeQuickAddFoodBtn?.addEventListener("click", closeQuickAddFoodModal);
cancelQuickAddFoodBtn?.addEventListener("click", closeQuickAddFoodModal);
quickAddFoodModal?.addEventListener("click", (e) => {
  if (e.target === quickAddFoodModal) closeQuickAddFoodModal();
});

// --- 買い物リスト追加：最初に「プリセット / 手動」を選べるポップアップ ---
function openShoppingAddChoiceModal() {
  if (!shoppingAddChoiceModal) return;
  shoppingAddChoiceModal.style.display = "flex";
}

function closeShoppingAddChoiceModal() {
  if (!shoppingAddChoiceModal) return;
  shoppingAddChoiceModal.style.display = "none";
}

function openQuickAddShoppingModal() {
  if (!quickAddShoppingModal) return;
  quickAddShoppingForm?.reset();
  quickAddShoppingModal.style.display = "flex";
  setTimeout(() => document.getElementById("quickShoppingName")?.focus(), 50);
}

function closeQuickAddShoppingModal() {
  if (!quickAddShoppingModal) return;
  quickAddShoppingModal.style.display = "none";
}

async function addItemToShoppingList(name) {
  const cleanName = String(name || "").trim();
  if (!cleanName) return;
  const state = getState();
  if (!state.shoppingItems.some((s) => s.name === cleanName)) {
    state.shoppingItems.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName
    });
    saveState(state);
    renderAll();
    await syncToCloud();
  }
  showNotice(`「${cleanName}」を買い物リストに追加しました！`);
}

function renderShoppingPresetModalContent() {
  const breadcrumb = document.getElementById("shoppingPresetBreadcrumb");
  const backBtn = document.getElementById("shoppingPresetBackBtn");
  const body = document.getElementById("shoppingPresetBody");
  if (!breadcrumb || !backBtn || !body) return;

  const allItems = getMergedMasterItems();
  body.innerHTML = "";

  if (!selectedShoppingPresetCategory) {
    breadcrumb.textContent = "① カテゴリを選択してください";
    backBtn.style.display = "none";

    DEFAULT_CATEGORIES.forEach((cat) => {
      const count = allItems.filter((i) => (i.category || "調味料・その他") === cat).length;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-chip";
      btn.textContent = `${cat}（${count}件）`;
      btn.addEventListener("click", () => {
        selectedShoppingPresetCategory = cat;
        renderShoppingPresetModalContent();
      });
      body.appendChild(btn);
    });
  } else {
    breadcrumb.textContent = `② ${selectedShoppingPresetCategory} ＞ 商品名を選択`;
    backBtn.style.display = "inline-block";

    const itemsInCat = allItems.filter(
      (i) => (i.category || "調味料・その他") === selectedShoppingPresetCategory
    );

    if (itemsInCat.length === 0) {
      body.innerHTML = `<span class="empty-hint">このカテゴリの食品はありません。</span>`;
      return;
    }

    itemsInCat.forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-chip";
      btn.textContent = `＋ ${entry.name}`;
      btn.addEventListener("click", async () => {
        await addItemToShoppingList(entry.name);
        closeShoppingPresetModal();
      });
      body.appendChild(btn);
    });
  }
}

function openShoppingPresetModal() {
  selectedShoppingPresetCategory = null;
  renderShoppingPresetModalContent();
  if (shoppingPresetModal) shoppingPresetModal.style.display = "flex";
}

function closeShoppingPresetModal() {
  if (shoppingPresetModal) shoppingPresetModal.style.display = "none";
}

// 買い物リスト画面のFAB → 最初に手動かプリセットかを選ぶポップアップ
document.getElementById("fabShoppingAddBtn")?.addEventListener("click", openShoppingAddChoiceModal);

closeShoppingAddChoiceBtn?.addEventListener("click", closeShoppingAddChoiceModal);
shoppingAddChoiceModal?.addEventListener("click", (e) => {
  if (e.target === shoppingAddChoiceModal) closeShoppingAddChoiceModal();
});

choiceShoppingPresetBtn?.addEventListener("click", () => {
  closeShoppingAddChoiceModal();
  openShoppingPresetModal();
});

choiceShoppingManualBtn?.addEventListener("click", () => {
  closeShoppingAddChoiceModal();
  openQuickAddShoppingModal();
});

closeShoppingPresetBtn?.addEventListener("click", closeShoppingPresetModal);
shoppingPresetModal?.addEventListener("click", (e) => {
  if (e.target === shoppingPresetModal) closeShoppingPresetModal();
});
shoppingPresetBackBtn?.addEventListener("click", () => {
  selectedShoppingPresetCategory = null;
  renderShoppingPresetModalContent();
});

closeQuickAddShoppingBtn?.addEventListener("click", closeQuickAddShoppingModal);
cancelQuickAddShoppingBtn?.addEventListener("click", closeQuickAddShoppingModal);
quickAddShoppingModal?.addEventListener("click", (e) => {
  if (e.target === quickAddShoppingModal) closeQuickAddShoppingModal();
});

// 食品追加ポップアップ送信（追加後も今の画面のまま維持）
quickAddFoodForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("quickFoodName")?.value.trim() || "";
  if (!name) return;

  const storage = document.getElementById("quickFoodStorage")?.value || "fridge";
  const category = document.getElementById("quickFoodCategory")?.value || "調味料・その他";
  const status = document.getElementById("quickFoodStatus")?.value || "plenty";
  const expiry = document.getElementById("quickFoodExpiry")?.value || "";
  const amountValue = document.getElementById("quickFoodAmountValue")?.value.trim() || "";
  const amountUnit = document.getElementById("quickFoodAmountUnit")?.value || "";

  await addFridgeItem({
    name,
    storage,
    category,
    status,
    expiry,
    amountValue,
    amountUnit
  });

  closeQuickAddFoodModal();
  showNotice(`「${name}」を在庫に追加しました！`);
});

// 買い物リスト追加ポップアップ送信（追加後も買い物リスト画面のまま維持）
quickAddShoppingForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("quickShoppingName")?.value.trim() || "";
  if (!name) return;

  await addItemToShoppingList(name);
  closeQuickAddShoppingModal();
});

document.getElementById("batchBoughtToFridgeBtn")?.addEventListener("click", batchBoughtToFridge);

async function initApp() {
  applySettingsToUI();
  updateStatusText();
  renderAll();
  checkExpiryNotifications();
  await loadCsvMaster();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp);
} else {
  initApp();
}