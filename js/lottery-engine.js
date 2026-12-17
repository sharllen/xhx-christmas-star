import {
  db,
  doc,
  getDoc,
  setDoc,
  runTransaction,
  serverTimestamp
} from "./firebase-init.js";

/**
 * 本款遊戲《馨蕙馨牙醫｜尋找聖誕星星》使用獨立集合 `xhx_star_clinics`，
 * 與前兩款遊戲（`clinics`、`star_clinics`）完全隔離，互不干擾。
 */
export const CLINICS_COLLECTION = "xhx_star_clinics";
export const DEFAULT_CLINIC_ID = "xhx-dental";
export const DEFAULT_CLINIC_NAME = "馨蕙馨牙醫";
export const DEFAULT_FANPAGE_URL = "https://www.facebook.com/profile.php?id=100092637876364";

/**
 * 正式活動開始日期（台灣時間）：在此日期之前自動啟用「活動前測試預覽版」，
 * 12/22 正式開跑後會自動切換為正式模式並隱藏所有測試按鈕。
 */
export const EVENT_START_DATE = "2026-12-22";
export const DEFAULT_EVENT_START_AT = "2026-12-22T00:00";
export const DEFAULT_EVENT_END_AT = "2027-01-02T23:59";
export const DEFAULT_EVENT_PERIOD_TEXT = "2026/12/22 – 2027/01/02";

/**
 * 取得台灣時間（Asia/Taipei）的今日日期字串 YYYY-MM-DD
 */
export function getTaipeiDateString(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

/**
 * 判斷目前是否為「正式開跑前（2026/12/22 前）的測試預覽期間」
 */
export function isPreLaunchTestPeriod(date = new Date()) {
  return getTaipeiDateString(date) < EVENT_START_DATE;
}

/**
 * 格式化台灣時間顯示
 */
export function formatTaipeiDateTime(ts) {
  if (!ts) return "—";
  const d = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
  return new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(d);
}

/**
 * 取得台灣時間（Asia/Taipei）的現在時間字串 YYYY-MM-DDTHH:mm（供比較活動起訖時間）
 */
export function getTaipeiDateTimeLocalString(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hh = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hh}:${map.minute}`;
}

/**
 * 判斷活動目前時間狀態：'active' | 'not_started' | 'ended'
 */
export function getEventScheduleStatus(clinic, nowDate = new Date()) {
  if (!clinic || clinic.testMode || isPreLaunchTestPeriod(nowDate)) return "active";
  const nowStr = getTaipeiDateTimeLocalString(nowDate);
  if (clinic.eventStartAt && nowStr < clinic.eventStartAt) return "not_started";
  if (clinic.eventEndAt && nowStr > clinic.eventEndAt) return "ended";
  return "active";
}

/**
 * 將 YYYY-MM-DDTHH:mm 格式化為親切的中文顯示（如 2026/12/22 00:00）
 */
export function formatScheduleLabel(dtStr) {
  if (!dtStr) return "";
  return dtStr.replace(/-/g, "/").replace("T", " ");
}

/**
 * 驗證並回傳安全的粉絲團連結（僅允許 http/https）
 */
export function getSafeFanPageUrl(url) {
  const trimmed = String(url || "").trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return DEFAULT_FANPAGE_URL;
}

/**
 * 建立新分院時的預設活動資料（單一禮品：潔牙隨身組 60 份）
 */
export function createDefaultClinicData(
  clinicId = DEFAULT_CLINIC_ID,
  clinicName = DEFAULT_CLINIC_NAME,
  options = {}
) {
  const totalQty = Math.max(
    0,
    Math.floor(Number(options.total !== undefined ? options.total : 60) || 0)
  );
  const giftName = String(options.giftName || "潔牙隨身組").trim() || "潔牙隨身組";
  const giftDesc =
    String(
      options.giftDesc ||
        "外出旅遊、飯後潔牙必備好物，隨時保持清新口氣，陪您綻放自信微笑！"
    ).trim();
  const fanPageUrl = getSafeFanPageUrl(options.fanPageUrl || DEFAULT_FANPAGE_URL);

  return {
    clinicId,
    clinicName,
    eventTitle: "尋找聖誕星星",
    eventSubtitle: `${clinicName}・歲末感恩・微笑迎新`,
    eventPeriodText: DEFAULT_EVENT_PERIOD_TEXT,
    eventStartAt: options.eventStartAt !== undefined ? options.eventStartAt : DEFAULT_EVENT_START_AT,
    eventEndAt: options.eventEndAt !== undefined ? options.eventEndAt : DEFAULT_EVENT_END_AT,
    fanPageUrl,
    isPaused: false,
    testMode: false,
    adminPassword: String((options && options.adminPassword) || "2026").trim(),
    totalDraws: 0,
    gift: {
      id: "gift",
      name: giftName,
      desc: giftDesc,
      total: totalQty,
      remaining: totalQty,
      dailyLimit: 0,
      dailyDrawn: {}
    },
    consolation: {
      id: "consolation",
      name: "歲末暖心祝福",
      desc: "感謝您的熱情參與！本波限量潔牙隨身組已全數送出，祝福您聖誕快樂、新年平安順心！"
    },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
}

/**
 * 產生簡潔的參與編號，例如 XHX-7K3M9A
 */
function generateClaimCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  for (let i = 0; i < buf.length; i++) {
    code += chars[buf[i] % chars.length];
  }
  return `XHX-${code}`;
}

/**
 * 判斷單一禮品在今天是否還有可抽出額度
 */
export function isGiftEligibleToday(gift, todayStr, testMode = false) {
  if (!gift || Number(gift.remaining) <= 0) return false;
  if (testMode) return true;

  const limit = Number(gift.dailyLimit) || 0;
  if (limit > 0) {
    const drawnToday = Number((gift.dailyDrawn && gift.dailyDrawn[todayStr]) || 0);
    if (drawnToday >= limit) return false;
  }
  return true;
}

/**
 * 核心抽獎流程（使用 Firestore Transaction 原子交易，確保 60 份單一禮品絕不超抽或負庫存）
 */
export async function executeSingleGiftDraw(clinicId, starsFound = 5) {
  const clinicRef = doc(db, CLINICS_COLLECTION, clinicId);
  const claimId = generateClaimCode();
  const claimRef = doc(db, CLINICS_COLLECTION, clinicId, "claims", claimId);
  const todayStr = getTaipeiDateString();

  return await runTransaction(db, async (tx) => {
    const clinicSnap = await tx.get(clinicRef);
    if (!clinicSnap.exists()) {
      throw new Error("CLINIC_NOT_FOUND");
    }

    const clinic = clinicSnap.data();
    if (clinic.isPaused) {
      throw new Error("EVENT_PAUSED");
    }

    const scheduleStatus = getEventScheduleStatus(clinic);
    if (scheduleStatus === "not_started") {
      throw new Error("EVENT_NOT_STARTED");
    }
    if (scheduleStatus === "ended") {
      throw new Error("EVENT_ENDED");
    }

    const gift = clinic.gift || {
      id: "gift",
      name: "潔牙隨身組",
      desc: "外出旅遊、飯後潔牙必備好物，隨時保持清新口氣，陪您綻放自信微笑！",
      total: 60,
      remaining: 0,
      dailyLimit: 0,
      dailyDrawn: {}
    };

    const consolation = clinic.consolation || {
      id: "consolation",
      name: "歲末暖心祝福",
      desc: "感謝您的熱情參與！本波限量潔牙隨身組已全數送出，祝福您聖誕快樂、新年平安順心！"
    };

    const effectiveTestMode = Boolean(clinic.testMode) || todayStr < EVENT_START_DATE;
    const canWinGift = isGiftEligibleToday(gift, todayStr, effectiveTestMode);

    let isConsolation = !canWinGift;
    const clinicUpdates = {
      totalDraws: (Number(clinic.totalDraws) || 0) + 1,
      updatedAt: serverTimestamp()
    };

    if (!isConsolation) {
      const currentRemaining = Number(gift.remaining) || 0;
      const currentDaily = Number((gift.dailyDrawn && gift.dailyDrawn[todayStr]) || 0);
      if (currentRemaining <= 0) {
        isConsolation = true;
      } else {
        clinicUpdates["gift.remaining"] = currentRemaining - 1;
        clinicUpdates[`gift.dailyDrawn.${todayStr}`] = currentDaily + 1;
      }
    }

    tx.update(clinicRef, clinicUpdates);

    const claimData = {
      claimId,
      clinicId,
      clinicName: clinic.clinicName || clinicId,
      starsFound: Number(starsFound) || 5,
      prizeId: isConsolation ? "consolation" : "gift",
      giftName: isConsolation ? consolation.name : gift.name,
      prizeDesc: isConsolation ? consolation.desc : gift.desc || "",
      isConsolation,
      drawnDate: todayStr,
      drawnAt: serverTimestamp()
    };

    tx.set(claimRef, claimData);

    return {
      ...claimData,
      fanPageUrl: getSafeFanPageUrl(clinic.fanPageUrl),
      drawnAtLocal: new Date().toISOString()
    };
  });
}

/**
 * 若馨蕙馨牙醫預設分院尚未建立，自動初始化
 */
export async function ensureDefaultClinicExists(clinicId = DEFAULT_CLINIC_ID) {
  const ref = doc(db, CLINICS_COLLECTION, clinicId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, createDefaultClinicData(clinicId, DEFAULT_CLINIC_NAME));
  }
  return ref;
}
