import {
  db,
  auth,
  doc,
  collection,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  serverTimestamp,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "./firebase-init.js";
import {
  CLINICS_COLLECTION,
  DEFAULT_CLINIC_ID,
  DEFAULT_CLINIC_NAME,
  DEFAULT_FANPAGE_URL,
  DEFAULT_EVENT_START_AT,
  DEFAULT_EVENT_END_AT,
  DEFAULT_EVENT_PERIOD_TEXT,
  createDefaultClinicData,
  ensureDefaultClinicExists,
  getTaipeiDateString,
  formatTaipeiDateTime,
  getEventScheduleStatus,
  getSafeFanPageUrl
} from "./lottery-engine.js";

const QUICK_PASSCODE = "2026";
const adminParams = new URLSearchParams(window.location.search);
const lockedClinicId = (adminParams.get("clinic") || "").trim().toLowerCase();
const isClinicScopedMode = Boolean(lockedClinicId);
const SESSION_KEY = isClinicScopedMode
  ? `xhx_star_admin_clinic_ok_${lockedClinicId}`
  : "xhx_star_admin_quick_ok";

// DOM
const loginSection = document.getElementById("login-section");
const loginBadge = document.getElementById("login-badge");
const loginTitle = document.getElementById("login-title");
const loginSubtitle = document.getElementById("login-subtitle");
const quickPasscodeLabel = document.getElementById("quick-passcode-label");
const firebaseLoginDivider = document.getElementById("firebase-login-divider");
const dashboardSection = document.getElementById("dashboard-section");
const passcodeLoginForm = document.getElementById("passcode-login-form");
const quickPasscodeInput = document.getElementById("quick-passcode");
const firebaseLoginForm = document.getElementById("firebase-login-form");
const adminEmailInput = document.getElementById("admin-email");
const adminPasswordInput = document.getElementById("admin-password");
const loginError = document.getElementById("login-error");
const adminUserLabel = document.getElementById("admin-user-label");

const clinicSelectorTitle = document.getElementById("clinic-selector-title");
const clinicSelect = document.getElementById("clinic-select");
const lockedClinicDisplay = document.getElementById("locked-clinic-display");
const clinicStatusBadge = document.getElementById("clinic-status-badge");
const btnPreviewGame = document.getElementById("btn-preview-game");
const btnOpenQr = document.getElementById("btn-open-qr");
const btnCopyClinicAdmin = document.getElementById("btn-copy-clinic-admin");
const btnOpenAddClinic = document.getElementById("btn-open-add-clinic");
const btnLogout = document.getElementById("btn-logout");

const kpiRemaining = document.getElementById("kpi-remaining");
const kpiTotalDraws = document.getElementById("kpi-total-draws");
const kpiGiftWon = document.getElementById("kpi-gift-won");
const kpiConsolation = document.getElementById("kpi-consolation");

const btnTogglePause = document.getElementById("btn-toggle-pause");
const btnToggleTest = document.getElementById("btn-toggle-test");
const btnResetStock = document.getElementById("btn-reset-stock");
const clinicAdminPwSetting = document.getElementById("clinic-admin-pw-setting");
const btnSaveClinicPw = document.getElementById("btn-save-clinic-pw");
const fanpageUrlInput = document.getElementById("fanpage-url-input");
const btnSaveFanpage = document.getElementById("btn-save-fanpage");
const btnTestFanpage = document.getElementById("btn-test-fanpage");

const eventStartInput = document.getElementById("event-start-input");
const eventEndInput = document.getElementById("event-end-input");
const btnSaveSchedule = document.getElementById("btn-save-schedule");
const btnPresetXhx = document.getElementById("btn-preset-xhx");
const btnClearSchedule = document.getElementById("btn-clear-schedule");

const giftStockBadge = document.getElementById("gift-stock-badge");
const giftCardTitle = document.getElementById("gift-card-title");
const giftTodayMeta = document.getElementById("gift-today-meta");
const giftRemInput = document.getElementById("gift-rem-input");
const giftTotalInput = document.getElementById("gift-total-input");
const giftNameInput = document.getElementById("gift-name-input");
const giftDescInput = document.getElementById("gift-desc-input");
const giftDailyLimitInput = document.getElementById("gift-daily-limit-input");
const btnGiftDec = document.getElementById("btn-gift-dec");
const btnGiftInc = document.getElementById("btn-gift-inc");
const btnSaveGift = document.getElementById("btn-save-gift");

const claimsTbody = document.getElementById("claims-tbody");
const claimSearch = document.getElementById("claim-search");
const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));

const addClinicDialog = document.getElementById("add-clinic-dialog");
const addClinicForm = document.getElementById("add-clinic-form");
const newClinicNameInput = document.getElementById("new-clinic-name");
const newClinicIdInput = document.getElementById("new-clinic-id");
const newGiftNameInput = document.getElementById("new-gift-name");
const newGiftTotalInput = document.getElementById("new-gift-total");
const newFanpageUrlInput = document.getElementById("new-fanpage-url");
const btnCancelAddClinic = document.getElementById("btn-cancel-add-clinic");

const qrDialog = document.getElementById("qr-dialog");
const qrClinicName = document.getElementById("qr-clinic-name");
const qrImage = document.getElementById("qr-image");
const qrUrlInput = document.getElementById("qr-url-input");
const btnCopyUrl = document.getElementById("btn-copy-url");
const btnDownloadQr = document.getElementById("btn-download-qr");
const btnCloseQr = document.getElementById("btn-close-qr");
const toastEl = document.getElementById("toast");

let selectedClinicId = "";
let currentClinicData = null;
let allClaims = [];
let currentFilter = "all";
let unsubClinic = null;
let unsubClaims = null;

if (!("closedBy" in HTMLDialogElement.prototype)) {
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const isInside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isInside) dialog.close();
    });
  }
}

let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
}

function getClinicGameUrl(clinicId) {
  const base = new URL("../", window.location.href).href;
  return `${base}?clinic=${encodeURIComponent(clinicId)}`;
}

function getClinicAdminUrl(clinicId) {
  const base = new URL("./", window.location.href).href;
  return `${base}?clinic=${encodeURIComponent(clinicId)}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// --- 專屬後台模式初始化 ---
let lockedClinicInfo = null;

async function initClinicScopedUi() {
  if (!isClinicScopedMode) return;
  if (firebaseLoginDivider) firebaseLoginDivider.hidden = true;
  if (firebaseLoginForm) firebaseLoginForm.hidden = true;
  if (btnOpenAddClinic) btnOpenAddClinic.hidden = true;
  if (btnCopyClinicAdmin) btnCopyClinicAdmin.hidden = true;
  if (clinicSelect) clinicSelect.hidden = true;
  if (lockedClinicDisplay) lockedClinicDisplay.hidden = false;
  if (clinicSelectorTitle) clinicSelectorTitle.textContent = "🏥 本院管理狀態";
  if (loginBadge) loginBadge.textContent = `🏥 專屬後台（${lockedClinicId.toUpperCase()}）`;
  if (quickPasscodeLabel) quickPasscodeLabel.textContent = "請輸入本院專屬後台密碼";

  try {
    if (lockedClinicId === DEFAULT_CLINIC_ID) {
      await ensureDefaultClinicExists(lockedClinicId);
    }
    const snap = await getDoc(doc(db, CLINICS_COLLECTION, lockedClinicId));
    if (!snap.exists()) {
      if (loginTitle) loginTitle.textContent = "找不到指定診所";
      if (loginSubtitle) loginSubtitle.textContent = `診所代碼「${lockedClinicId}」尚未建立，請確認網址。`;
      loginError.textContent = `找不到診所代碼「${lockedClinicId}」。`;
      return;
    }
    lockedClinicInfo = snap.data();
    const cname = lockedClinicInfo.clinicName || lockedClinicId;
    if (loginTitle) loginTitle.textContent = `${cname}・專屬後台`;
    if (loginSubtitle) loginSubtitle.textContent = "尋找聖誕星星｜管理本院禮品庫存、粉絲團連結與 QR Code";
    if (lockedClinicDisplay) lockedClinicDisplay.textContent = `🏥 ${cname}（${lockedClinicId.toUpperCase()}）`;
    document.title = `${cname}｜尋找聖誕星星・後台`;
  } catch (err) {
    console.error(err);
    loginError.textContent = "讀取診所資訊失敗，請確認網路連線。";
  }
}

// --- 登入控制 ---
function enterDashboard(label) {
  loginSection.hidden = true;
  dashboardSection.hidden = false;
  adminUserLabel.textContent = label;
  if (isClinicScopedMode) {
    selectClinic(lockedClinicId);
  } else {
    loadClinicList();
  }
}

passcodeLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  const entered = quickPasscodeInput.value.trim();

  if (isClinicScopedMode) {
    try {
      const snap = await getDoc(doc(db, CLINICS_COLLECTION, lockedClinicId));
      if (!snap.exists()) {
        loginError.textContent = `找不到診所代碼「${lockedClinicId}」，請確認網址。`;
        return;
      }
      lockedClinicInfo = snap.data();
      const expectedPw = String(lockedClinicInfo.adminPassword || QUICK_PASSCODE).trim();
      if (entered === expectedPw) {
        sessionStorage.setItem(SESSION_KEY, "1");
        const cname = lockedClinicInfo.clinicName || lockedClinicId;
        if (lockedClinicDisplay) lockedClinicDisplay.textContent = `🏥 ${cname}（${lockedClinicId.toUpperCase()}）`;
        enterDashboard(`${cname} 專屬後台｜即時雲端同步中`);
      } else {
        loginError.textContent = "後台密碼錯誤，請再試一次。";
      }
    } catch (err) {
      console.error(err);
      loginError.textContent = "驗證失敗，請確認網路連線。";
    }
    return;
  }

  if (entered === QUICK_PASSCODE) {
    sessionStorage.setItem(SESSION_KEY, "1");
    enterDashboard("管理模式｜即時雲端同步中");
  } else {
    loginError.textContent = "管理密碼錯誤，請再試一次。";
  }
});

firebaseLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  try {
    const cred = await signInWithEmailAndPassword(
      auth,
      adminEmailInput.value.trim(),
      adminPasswordInput.value
    );
    enterDashboard(`正式管理員：${cred.user.email}`);
  } catch (err) {
    console.error(err);
    loginError.textContent = "管理員帳號或密碼錯誤，或尚未在 Firebase 開啟 Email/密碼登入。";
  }
});

btnLogout.addEventListener("click", async () => {
  sessionStorage.removeItem(SESSION_KEY);
  try { await signOut(auth); } catch {}
  if (unsubClinic) unsubClinic();
  if (unsubClaims) unsubClaims();
  dashboardSection.hidden = true;
  loginSection.hidden = false;
  quickPasscodeInput.value = "";
});

initClinicScopedUi().then(() => {
  if (isClinicScopedMode) {
    if (sessionStorage.getItem(SESSION_KEY) === "1" && lockedClinicInfo) {
      const cname = lockedClinicInfo.clinicName || lockedClinicId;
      enterDashboard(`${cname} 專屬後台｜即時雲端同步中`);
    }
    return;
  }
  onAuthStateChanged(auth, (user) => {
    if (user) {
      enterDashboard(`正式管理員：${user.email}`);
    } else if (sessionStorage.getItem(SESSION_KEY) === "1") {
      enterDashboard("管理模式｜即時雲端同步中");
    }
  });
});

// --- 載入診所清單 ---
async function loadClinicList(preferId = "") {
  try {
    await ensureDefaultClinicExists(DEFAULT_CLINIC_ID);
    const snap = await getDocs(collection(db, CLINICS_COLLECTION));
    const clinics = [];
    snap.forEach((d) => clinics.push({ id: d.id, ...d.data() }));
    clinics.sort((a, b) => (a.clinicName || a.id).localeCompare(b.clinicName || b.id, "zh-Hant"));

    clinicSelect.innerHTML = "";
    for (const c of clinics) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `${c.clinicName || c.id}（${c.id}）`;
      clinicSelect.appendChild(opt);
    }

    const targetId = preferId || selectedClinicId || DEFAULT_CLINIC_ID;
    clinicSelect.value = targetId;
    selectClinic(targetId);
  } catch (err) {
    console.error(err);
    showToast("讀取診所清單失敗，請確認 Firestore 權限設定");
  }
}

clinicSelect.addEventListener("change", () => {
  selectClinic(clinicSelect.value);
});

// --- 監聽單一診所即時資料與參與名單 ---
function selectClinic(clinicId) {
  selectedClinicId = clinicId;
  btnPreviewGame.href = getClinicGameUrl(clinicId);

  if (unsubClinic) unsubClinic();
  if (unsubClaims) unsubClaims();

  unsubClinic = onSnapshot(doc(db, CLINICS_COLLECTION, clinicId), (snap) => {
    if (!snap.exists()) return;
    currentClinicData = snap.data();
    renderClinicPanel(currentClinicData);
  });

  const claimsQ = query(
    collection(db, CLINICS_COLLECTION, clinicId, "claims"),
    orderBy("drawnAt", "desc"),
    limit(200)
  );
  unsubClaims = onSnapshot(claimsQ, (snap) => {
    allClaims = [];
    snap.forEach((d) => allClaims.push({ id: d.id, ...d.data() }));
    renderClaimStatsAndTable();
  });
}

function renderClinicPanel(clinic) {
  const gift = clinic.gift || { name: "潔牙隨身組", desc: "", total: 60, remaining: 0, dailyLimit: 0, dailyDrawn: {} };
  const todayStr = getTaipeiDateString();
  const drawnToday = Number((gift.dailyDrawn && gift.dailyDrawn[todayStr]) || 0);

  kpiRemaining.textContent = `${Number(gift.remaining) || 0} / ${Number(gift.total) || 0}`;
  kpiTotalDraws.textContent = String(clinic.totalDraws || 0);

  giftCardTitle.textContent = gift.name || "潔牙隨身組";
  giftTodayMeta.textContent = `今日已送出：${drawnToday} 份`;
  giftStockBadge.textContent =
    Number(gift.remaining) > 0
      ? `剩餘 ${gift.remaining} / ${gift.total} 份`
      : "庫存已全數送出（自動發送祝福）";
  giftStockBadge.className = `badge ${Number(gift.remaining) > 0 ? "badge-active" : "badge-unclaimed"}`;

  if (document.activeElement !== giftRemInput) giftRemInput.value = Number(gift.remaining) || 0;
  if (document.activeElement !== giftTotalInput) giftTotalInput.value = Number(gift.total) || 0;
  if (document.activeElement !== giftNameInput) giftNameInput.value = gift.name || "潔牙隨身組";
  if (document.activeElement !== giftDescInput) giftDescInput.value = gift.desc || "";
  if (document.activeElement !== giftDailyLimitInput) giftDailyLimitInput.value = Number(gift.dailyLimit) || 0;

  const scheduleStatus = getEventScheduleStatus(clinic);
  if (clinic.isPaused) {
    clinicStatusBadge.textContent = "⏸️ 活動暫停中";
    clinicStatusBadge.className = "badge badge-paused";
    btnTogglePause.textContent = "▶️ 恢復活動進行";
    btnTogglePause.className = "btn btn-green btn-sm";
  } else if (clinic.testMode) {
    clinicStatusBadge.textContent = "🧪 測試模式中";
    clinicStatusBadge.className = "badge badge-test";
    btnTogglePause.textContent = "⏸️ 一鍵暫停活動";
    btnTogglePause.className = "btn btn-primary btn-sm";
  } else if (scheduleStatus === "not_started") {
    clinicStatusBadge.textContent = "⏳ 尚未到開抽時間";
    clinicStatusBadge.className = "badge badge-unclaimed";
    btnTogglePause.textContent = "⏸️ 一鍵暫停活動";
    btnTogglePause.className = "btn btn-primary btn-sm";
  } else if (scheduleStatus === "ended") {
    clinicStatusBadge.textContent = "🏁 活動時間已結束";
    clinicStatusBadge.className = "badge badge-paused";
    btnTogglePause.textContent = "⏸️ 一鍵暫停活動";
    btnTogglePause.className = "btn btn-primary btn-sm";
  } else {
    clinicStatusBadge.textContent = "🟢 活動進行中";
    clinicStatusBadge.className = "badge badge-active";
    btnTogglePause.textContent = "⏸️ 一鍵暫停活動";
    btnTogglePause.className = "btn btn-primary btn-sm";
  }

  btnToggleTest.textContent = clinic.testMode ? "🧪 目前：已開啟（點此關閉）" : "🧪 目前：關閉（點此開啟測試）";
  btnToggleTest.className = clinic.testMode ? "btn btn-gold btn-sm" : "btn btn-ghost btn-sm";

  if (clinicAdminPwSetting && document.activeElement !== clinicAdminPwSetting) {
    clinicAdminPwSetting.value = clinic.adminPassword || QUICK_PASSCODE;
  }
  const safeFanUrl = getSafeFanPageUrl(clinic.fanPageUrl);
  if (document.activeElement !== fanpageUrlInput) {
    fanpageUrlInput.value = safeFanUrl;
  }
  btnTestFanpage.href = safeFanUrl;

  if (isClinicScopedMode && lockedClinicDisplay) {
    lockedClinicDisplay.textContent = `🏥 ${clinic.clinicName || selectedClinicId}（${selectedClinicId.toUpperCase()}）`;
  }
  if (document.activeElement !== eventStartInput) {
    eventStartInput.value = clinic.eventStartAt || "";
  }
  if (document.activeElement !== eventEndInput) {
    eventEndInput.value = clinic.eventEndAt || "";
  }
}

// --- 單一禮品庫存操作 ---
btnGiftDec.addEventListener("click", () => {
  giftRemInput.value = Math.max(0, Number(giftRemInput.value) - 1);
});

btnGiftInc.addEventListener("click", () => {
  giftRemInput.value = Math.min(100000, Number(giftRemInput.value) + 1);
});

btnSaveGift.addEventListener("click", async () => {
  if (!selectedClinicId) return;
  const newName = giftNameInput.value.trim();
  const newDesc = giftDescInput.value.trim();
  const newRem = Math.max(0, Math.min(100000, Math.floor(Number(giftRemInput.value) || 0)));
  const newTotal = Math.max(0, Math.min(100000, Math.floor(Number(giftTotalInput.value) || 0)));
  const newDailyLimit = Math.max(0, Math.min(100000, Math.floor(Number(giftDailyLimitInput.value) || 0)));

  if (!newName || newName.length > 100) {
    showToast("禮品名稱請填寫 1 到 100 字");
    return;
  }

  await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
    "gift.name": newName,
    "gift.desc": newDesc,
    "gift.remaining": newRem,
    "gift.total": newTotal,
    "gift.dailyLimit": newDailyLimit,
    updatedAt: serverTimestamp()
  });
  showToast(`已儲存「${newName}」庫存設定！`);
});

// --- 活動開關與設定 ---
btnTogglePause.addEventListener("click", async () => {
  if (!selectedClinicId || !currentClinicData) return;
  const next = !currentClinicData.isPaused;
  await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
    isPaused: next,
    updatedAt: serverTimestamp()
  });
  showToast(next ? "已暫停本活動" : "已恢復本活動");
});

btnToggleTest.addEventListener("click", async () => {
  if (!selectedClinicId || !currentClinicData) return;
  const next = !currentClinicData.testMode;
  await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
    testMode: next,
    updatedAt: serverTimestamp()
  });
  showToast(next ? "已開啟測試模式" : "已關閉測試模式（恢復正式活動規則）");
});

btnSaveFanpage.addEventListener("click", async () => {
  if (!selectedClinicId) return;
  const url = fanpageUrlInput.value.trim();
  if (!/^https?:\/\/.+/.test(url)) {
    showToast("請輸入有效的網址（須以 https:// 或 http:// 開頭）");
    return;
  }
  await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
    fanPageUrl: url,
    updatedAt: serverTimestamp()
  });
  showToast("已更新診所粉絲團連結網址！");
});

if (btnSaveClinicPw) {
  btnSaveClinicPw.addEventListener("click", async () => {
    if (!selectedClinicId) return;
    const pw = clinicAdminPwSetting.value.trim();
    if (pw.length < 4 || pw.length > 20) {
      showToast("後台密碼請輸入 4 到 20 個字元");
      return;
    }
    await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
      adminPassword: pw,
      updatedAt: serverTimestamp()
    });
    showToast("已更新專屬後台密碼！");
  });
}

if (btnCopyClinicAdmin) {
  btnCopyClinicAdmin.addEventListener("click", async () => {
    if (!selectedClinicId) return;
    const url = getClinicAdminUrl(selectedClinicId);
    try {
      await navigator.clipboard.writeText(url);
      showToast(`已複製「${(currentClinicData && currentClinicData.clinicName) || selectedClinicId}」專屬後台網址！`);
    } catch {
      prompt("請複製此專屬後台網址：", url);
    }
  });
}

async function saveSchedule(startAt, endAt) {
  if (!selectedClinicId) return;
  if (startAt && endAt && startAt >= endAt) {
    showToast("結束時間必須晚於開始時間！");
    return;
  }
  let periodText = DEFAULT_EVENT_PERIOD_TEXT;
  if (startAt && endAt) {
    const s = startAt.replace(/-/g, "/").replace("T", " ");
    const e = endAt.replace(/-/g, "/").replace("T", " ");
    periodText = `${s} – ${e}`;
  } else if (startAt) {
    periodText = `${startAt.replace(/-/g, "/").replace("T", " ")} 起`;
  } else if (endAt) {
    periodText = `至 ${endAt.replace(/-/g, "/").replace("T", " ")} 止`;
  }
  await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
    eventStartAt: startAt,
    eventEndAt: endAt,
    eventPeriodText: periodText,
    updatedAt: serverTimestamp()
  });
  showToast(startAt || endAt ? "已儲存抽獎日期與時間設定！" : "已清除時間限制（隨時開放）");
}

btnSaveSchedule.addEventListener("click", () => {
  saveSchedule(eventStartInput.value.trim(), eventEndInput.value.trim());
});

btnPresetXhx.addEventListener("click", () => {
  eventStartInput.value = DEFAULT_EVENT_START_AT;
  eventEndInput.value = DEFAULT_EVENT_END_AT;
  saveSchedule(eventStartInput.value, eventEndInput.value);
});

btnClearSchedule.addEventListener("click", () => {
  eventStartInput.value = "";
  eventEndInput.value = "";
  saveSchedule("", "");
});

btnResetStock.addEventListener("click", async () => {
  if (!selectedClinicId || !currentClinicData) return;
  const gift = currentClinicData.gift || { name: "潔牙隨身組", total: 60 };
  const totalQuota = Math.max(0, Math.floor(Number(gift.total) || 60));
  const ok = confirm(
    `確定要將「${currentClinicData.clinicName}」的「${gift.name}」庫存重置回 ${totalQuota} 份，並「一併清空所有測試參與紀錄」嗎？`
  );
  if (!ok) return;

  btnResetStock.disabled = true;
  const origText = btnResetStock.textContent;
  btnResetStock.textContent = "重置清空中...";

  try {
    const claimsSnap = await getDocs(collection(db, CLINICS_COLLECTION, selectedClinicId, "claims"));
    const deletions = [];
    claimsSnap.forEach((d) => {
      deletions.push(deleteDoc(doc(db, CLINICS_COLLECTION, selectedClinicId, "claims", d.id)));
    });
    if (deletions.length > 0) {
      await Promise.all(deletions);
    }
    allClaims = [];
    renderClaimStatsAndTable();

    await updateDoc(doc(db, CLINICS_COLLECTION, selectedClinicId), {
      "gift.remaining": totalQuota,
      "gift.dailyDrawn": {},
      totalDraws: 0,
      updatedAt: serverTimestamp()
    });
    showToast(`已重置庫存為 ${totalQuota} 份，並清空 ${deletions.length} 筆測試紀錄！`);
  } catch (err) {
    console.error(err);
    alert(`清空紀錄失敗（${err.code || err.message}）。若已套用正式版安全規則，請使用「正式管理員 Email/密碼」登入後台再執行清空。`);
  } finally {
    btnResetStock.disabled = false;
    btnResetStock.textContent = origText;
  }
});

// --- 參與紀錄表 ---
function renderClaimStatsAndTable() {
  const giftWonCount = allClaims.filter((c) => !c.isConsolation).length;
  const consolationCount = allClaims.filter((c) => Boolean(c.isConsolation)).length;
  kpiGiftWon.textContent = String(giftWonCount);
  kpiConsolation.textContent = String(consolationCount);

  const keyword = claimSearch.value.trim().toLowerCase();
  const filtered = allClaims.filter((c) => {
    if (currentFilter === "gift" && c.isConsolation) return false;
    if (currentFilter === "consolation" && !c.isConsolation) return false;
    if (keyword) {
      const hay = `${c.claimId || ""} ${c.giftName || ""}`.toLowerCase();
      if (!hay.includes(keyword)) return false;
    }
    return true;
  });

  if (filtered.length === 0) {
    claimsTbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:var(--ink-muted);">目前沒有符合條件的紀錄</td></tr>`;
    return;
  }

  claimsTbody.innerHTML = "";
  for (const c of filtered) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <th scope="row">${escapeHtml(c.claimId || c.id)}</th>
      <td><strong>${escapeHtml(c.giftName || "")}</strong></td>
      <td><span class="badge ${c.isConsolation ? "badge-unclaimed" : "badge-redeemed"}">${c.isConsolation ? "暖心祝福" : "實體禮品"}</span></td>
      <td>${formatTaipeiDateTime(c.drawnAt)}</td>
    `;
    claimsTbody.appendChild(tr);
  }
}

claimSearch.addEventListener("input", renderClaimStatsAndTable);

filterButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    currentFilter = btn.dataset.filter;
    filterButtons.forEach((b) => {
      b.className = b === btn ? "btn btn-sm btn-green filter-btn" : "btn btn-sm btn-ghost filter-btn";
    });
    renderClaimStatsAndTable();
  });
});

// --- 新增診所 ---
btnOpenAddClinic.addEventListener("click", () => {
  newClinicNameInput.value = "";
  newClinicIdInput.value = "";
  newGiftNameInput.value = "潔牙隨身組";
  newGiftTotalInput.value = "60";
  newFanpageUrlInput.value = DEFAULT_FANPAGE_URL;
  addClinicDialog.showModal();
});

btnCancelAddClinic.addEventListener("click", () => addClinicDialog.close());

addClinicForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const cname = newClinicNameInput.value.trim();
  const cid = newClinicIdInput.value.trim().toLowerCase();
  const gname = newGiftNameInput.value.trim() || "潔牙隨身組";
  const gtotal = Math.max(0, Math.min(100000, Math.floor(Number(newGiftTotalInput.value) || 60)));
  const fanUrl = getSafeFanPageUrl(newFanpageUrlInput.value);

  if (!/^[a-z0-9-]+$/.test(cid)) {
    showToast("診所代碼僅限小寫英文、數字與連字號");
    return;
  }

  const ref = doc(db, CLINICS_COLLECTION, cid);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    showToast(`診所代碼「${cid}」已經存在`);
    return;
  }

  await setDoc(
    ref,
    createDefaultClinicData(cid, cname, {
      giftName: gname,
      total: gtotal,
      fanPageUrl: fanUrl
    })
  );
  addClinicDialog.close();
  showToast(`已建立診所「${cname}」（${gname} ${gtotal} 份）！`);
  await loadClinicList(cid);
});

// --- 專屬網址與 QR Code ---
btnOpenQr.addEventListener("click", () => {
  if (!selectedClinicId) return;
  const url = getClinicGameUrl(selectedClinicId);
  const cname = (currentClinicData && currentClinicData.clinicName) || DEFAULT_CLINIC_NAME;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=12&data=${encodeURIComponent(url)}`;

  qrClinicName.textContent = `${cname}（${selectedClinicId}）`;
  qrUrlInput.value = url;
  qrImage.src = qrSrc;
  btnDownloadQr.href = qrSrc;
  qrDialog.showModal();
});

btnCopyUrl.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(qrUrlInput.value);
    showToast("已複製專屬遊戲網址！");
  } catch {
    qrUrlInput.select();
    document.execCommand("copy");
    showToast("已複製專屬遊戲網址！");
  }
});

btnCloseQr.addEventListener("click", () => qrDialog.close());
