import { db, doc, onSnapshot } from "./firebase-init.js";
import {
  CLINICS_COLLECTION,
  DEFAULT_CLINIC_ID,
  DEFAULT_CLINIC_NAME,
  DEFAULT_EVENT_PERIOD_TEXT,
  executeSingleGiftDraw,
  ensureDefaultClinicExists,
  isPreLaunchTestPeriod,
  getEventScheduleStatus,
  formatScheduleLabel,
  getSafeFanPageUrl
} from "./lottery-engine.js";

// 取得網址上的 ?clinic=分院代碼（預設 xhx-dental 馨蕙馨牙醫）
const params = new URLSearchParams(window.location.search);
const clinicId = (params.get("clinic") || DEFAULT_CLINIC_ID).trim().toLowerCase();
const STORAGE_KEY = `xhx_xmas_star_2026_v1_${clinicId}`;

const TARGET_STARS = 5;
const GIFT_IMAGE_SRC = "./assets/prize-dental-kit.jpg?v=20261219";

// 5 個黃金安全可視區的藏星點位（全部集中在畫面中段 y: 34% ~ 82%，避開上方 HUD／橫幅與底部文字）
const HIDING_ZONES = [
  [
    { x: 46, y: 34, scale: 0.9, rot: -10, label: "雪夜窗邊的幸運星" },
    { x: 58, y: 45, scale: 0.9, rot: 12, label: "雪景窗格裡的幸運星" }
  ],
  [
    { x: 22, y: 42, scale: 0.9, rot: -12, label: "聖誕樹上層的幸運星" },
    { x: 29, y: 55, scale: 0.92, rot: 10, label: "聖誕樹緞帶旁的幸運星" }
  ],
  [
    { x: 83, y: 41, scale: 0.9, rot: 14, label: "聖誕花圈裡的幸運星" },
    { x: 78, y: 49, scale: 0.9, rot: -8, label: "花圈蝴蝶結旁的幸運星" }
  ],
  [
    { x: 53, y: 61, scale: 0.9, rot: -8, label: "積雪窗台上的幸運星" },
    { x: 84, y: 65, scale: 0.9, rot: -12, label: "暖光提燈旁的幸運星" }
  ],
  [
    { x: 19, y: 77, scale: 0.92, rot: -10, label: "紅色禮物盒旁的幸運星" },
    { x: 44, y: 81, scale: 0.9, rot: 12, label: "薑餅屋旁的幸運星" },
    { x: 73, y: 82, scale: 0.9, rot: -10, label: "松果旁的幸運星" }
  ]
];

const STAR_BLESSINGS = [
  "✨ 找到「幸福星」啦！",
  "🌟 找到「微笑星」啦！",
  "💛 找到「健康星」啦！",
  "🎄 找到「平安星」啦！",
  "🎉 找到最後一顆「好運星」！"
];

// DOM
const viewportEl = document.querySelector(".game-viewport");
const stageBg = document.getElementById("stage-bg");
const stageVignette = document.getElementById("stage-vignette");
const flashOverlay = document.getElementById("flash-overlay");
const clinicBadgeEl = document.getElementById("clinic-badge");
const titleBrandEl = document.getElementById("title-brand");
const eventTitleEl = document.getElementById("event-title");
const eventPeriodEl = document.getElementById("event-period");
const statusBannerEl = document.getElementById("status-banner");

const sceneTitle = document.getElementById("scene-title");
const sceneSeek = document.getElementById("scene-seek");
const sceneWish = document.getElementById("scene-wish");
const sceneReveal = document.getElementById("scene-reveal");

const btnStartGame = document.getElementById("btn-start-game");
const seekSlots = Array.from(document.querySelectorAll(".seek-slot"));
const seekCounterEl = document.getElementById("seek-counter");
const btnHint = document.getElementById("btn-hint");
const seekBoard = document.getElementById("seek-board");
const seekToastEl = document.getElementById("seek-toast");

const btnWishStar = document.getElementById("btn-wish-star");
const wishTip = document.getElementById("wish-tip");

const vBadge = document.getElementById("v-badge");
const vPrizeImg = document.getElementById("v-prize-img");
const vConsolationIcon = document.getElementById("v-consolation-icon");
const vGiftName = document.getElementById("v-gift-name");
const vDesc = document.getElementById("v-desc");
const vClaimId = document.getElementById("v-claim-id");
const vClinicName = document.getElementById("v-clinic-name");
const btnFanpage = document.getElementById("btn-fanpage");
const btnFanpageLabel = document.getElementById("btn-fanpage-label");
const vFanpageHint = document.getElementById("v-fanpage-hint");
const btnRevealTestRetry = document.getElementById("btn-reveal-test-retry");

const prizesDialog = document.getElementById("prizes-dialog");
const prizesCustomShowcase = document.getElementById("prizes-custom-showcase");
const btnShowPrizes = document.getElementById("btn-show-prizes");
const btnClosePrizes = document.getElementById("btn-close-prizes");

let currentClinic = null;
let currentClaimId = null;
let unsubClaim = null;
let foundCount = 0;
let activeStarButtons = [];
let toastTimer = null;
let isDrawing = false;

// --- 現代 <dialog> closedby="any" 跨瀏覽器降級支援（Safari 兼容） ---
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

// --- 聖誕星光音效引擎（Web Audio API） ---
let audioCtx = null;
function ensureAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function playSfx(type, step = 1) {
  try {
    ensureAudio();
    const now = audioCtx.currentTime;

    if (type === "start") {
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(freq, now + i * 0.07);
        g.gain.setValueAtTime(0.14, now + i * 0.07);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.28);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(now + i * 0.07);
        o.stop(now + i * 0.07 + 0.29);
      });
    } else if (type === "find") {
      const pentatonic = [523.25, 587.33, 659.25, 783.99, 1046.5];
      const base = pentatonic[Math.min(step - 1, pentatonic.length - 1)];
      [base, base * 1.5].forEach((freq, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = i === 0 ? "triangle" : "sine";
        o.frequency.setValueAtTime(freq, now + i * 0.05);
        g.gain.setValueAtTime(0.18, now + i * 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.32);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(now + i * 0.05);
        o.stop(now + i * 0.05 + 0.34);
      });
    } else if (type === "miss") {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(340, now);
      o.frequency.exponentialRampToValueAtTime(240, now + 0.1);
      g.gain.setValueAtTime(0.08, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(now);
      o.stop(now + 0.12);
    } else if (type === "hint") {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(880, now);
      o.frequency.exponentialRampToValueAtTime(1174.66, now + 0.18);
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      o.connect(g);
      g.connect(audioCtx.destination);
      o.start(now);
      o.stop(now + 0.27);
    } else if (type === "fanfare") {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((freq, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = i === notes.length - 1 ? "triangle" : "sine";
        o.frequency.setValueAtTime(freq, now + i * 0.08);
        g.gain.setValueAtTime(0.18, now + i * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.55);
        o.connect(g);
        g.connect(audioCtx.destination);
        o.start(now + i * 0.08);
        o.stop(now + i * 0.08 + 0.56);
      });
    }
  } catch {
    // 忽略靜音環境錯誤
  }
}

// --- 遊戲粒子系統（柔光雪花 + 找星金芒火花 + 開獎紙花） ---
const fxCanvas = document.getElementById("fx-canvas");
const fxCtx = fxCanvas.getContext("2d");
let snowflakes = [];
let sparks = [];

function resizeFx() {
  fxCanvas.width = viewportEl.clientWidth;
  fxCanvas.height = viewportEl.clientHeight;
}
window.addEventListener("resize", resizeFx);
resizeFx();

for (let i = 0; i < 38; i++) {
  snowflakes.push({
    x: Math.random() * fxCanvas.width,
    y: Math.random() * fxCanvas.height,
    r: Math.random() * 2.4 + 0.9,
    vy: Math.random() * 0.7 + 0.3,
    vx: Math.random() * 0.45 - 0.225,
    alpha: Math.random() * 0.45 + 0.3
  });
}

function spawnSparks(cx, cy, count = 26, colorful = false) {
  const palette = colorful
    ? ["#ffe066", "#ff595e", "#38b000", "#ff99c8", "#ffffff", "#f4a261"]
    : ["#fff9db", "#ffe066", "#f5b027", "#ffffff"];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * (colorful ? 9 : 5.5) + 1.8;
    sparks.push({
      x: cx,
      y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (colorful ? 3 : 1.2),
      size: Math.random() * (colorful ? 7 : 5) + 3,
      color: palette[i % palette.length],
      rot: Math.random() * 360,
      vrot: (Math.random() - 0.5) * 14,
      life: colorful ? 115 : 44,
      maxLife: colorful ? 115 : 44,
      isRect: colorful
    });
  }
}

function tickFx() {
  fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);

  for (const s of snowflakes) {
    s.y += s.vy;
    s.x += s.vx + Math.sin(s.y * 0.015) * 0.24;
    if (s.y > fxCanvas.height + 6) { s.y = -6; s.x = Math.random() * fxCanvas.width; }
    if (s.x > fxCanvas.width + 6) s.x = -6;
    if (s.x < -6) s.x = fxCanvas.width + 6;
    fxCtx.fillStyle = `rgba(255, 252, 240, ${s.alpha})`;
    fxCtx.beginPath();
    fxCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    fxCtx.fill();
  }

  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.x += p.vx;
    p.y += p.vy;
    p.vy += p.isRect ? 0.22 : 0.1;
    p.rot += p.vrot;
    p.life--;
    const alpha = Math.max(0, p.life / p.maxLife);
    fxCtx.save();
    fxCtx.globalAlpha = alpha;
    fxCtx.translate(p.x, p.y);
    fxCtx.rotate((p.rot * Math.PI) / 180);
    fxCtx.fillStyle = p.color;
    if (p.isRect) {
      fxCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
    } else {
      fxCtx.beginPath();
      fxCtx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
      fxCtx.fill();
    }
    fxCtx.restore();
    if (p.life <= 0) sparks.splice(i, 1);
  }

  requestAnimationFrame(tickFx);
}
tickFx();

// --- 場景切換 helper ---
function showScene(target) {
  [sceneTitle, sceneSeek, sceneWish, sceneReveal].forEach((s) => {
    s.hidden = s !== target;
  });
  stageBg.classList.toggle("seeking", target === sceneSeek);
  stageBg.classList.toggle("dimmed", target === sceneWish || target === sceneReveal);
  stageVignette.classList.toggle("light", target === sceneSeek);
}

// --- 尋星祝福 Toast ---
function showSeekToast(message) {
  seekToastEl.textContent = message;
  seekToastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    seekToastEl.hidden = true;
  }, 1500);
}

// --- 建立 5 顆隱藏在溫馨場景中的幸運星星 ---
function buildHiddenStars() {
  seekBoard.innerHTML = "";
  activeStarButtons = [];
  foundCount = 0;
  seekCounterEl.textContent = `已找到 0 / ${TARGET_STARS} 顆`;
  seekSlots.forEach((slot) => slot.classList.remove("found"));
  seekToastEl.hidden = true;

  HIDING_ZONES.forEach((zoneSpots, zoneIdx) => {
    const spot = zoneSpots[Math.floor(Math.random() * zoneSpots.length)];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hidden-star-btn";
    btn.style.left = `${spot.x}%`;
    btn.style.top = `${spot.y}%`;
    btn.dataset.found = "0";
    btn.setAttribute("aria-label", spot.label);

    const gradId = `starG_${zoneIdx}`;
    btn.innerHTML = `
      <svg class="hidden-star-svg" viewBox="0 0 64 64" aria-hidden="true" style="transform: scale(${spot.scale}) rotate(${spot.rot}deg); animation-delay: ${(zoneIdx * 0.45).toFixed(2)}s;">
        <defs>
          <linearGradient id="${gradId}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fffef0"/>
            <stop offset="45%" stop-color="#ffd94a"/>
            <stop offset="100%" stop-color="#e87a14"/>
          </linearGradient>
        </defs>
        <path d="M32 4 L40 22 L59 23.5 L44.5 36.5 L49 56 L32 45.5 L15 56 L19.5 36.5 L5 23.5 L24 22 Z"
              fill="url(#${gradId})" stroke="#fff6d8" stroke-width="1.4" stroke-linejoin="round"/>
      </svg>
    `;

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      handleStarFound(btn);
    });

    seekBoard.appendChild(btn);
    activeStarButtons.push(btn);
  });
}

function handleStarFound(starBtn) {
  if (starBtn.dataset.found === "1") {
    starBtn.classList.remove("already-nudge");
    void starBtn.offsetWidth;
    starBtn.classList.add("already-nudge");
    showSeekToast("✅ 這顆星星已經找到囉！找找其他角落吧");
    return;
  }

  starBtn.dataset.found = "1";
  starBtn.classList.remove("hinted");
  starBtn.classList.add("found");
  starBtn.setAttribute("aria-label", `${starBtn.getAttribute("aria-label")}（已找到）`);

  const mark = document.createElement("span");
  mark.className = "star-found-mark";
  mark.textContent = "✓";
  mark.setAttribute("aria-hidden", "true");
  starBtn.appendChild(mark);

  foundCount++;
  playSfx("find", foundCount);

  const rect = starBtn.getBoundingClientRect();
  const vpRect = viewportEl.getBoundingClientRect();
  const cx = rect.left - vpRect.left + rect.width / 2;
  const cy = rect.top - vpRect.top + rect.height / 2;
  spawnSparks(cx, cy, 28, false);

  if (seekSlots[foundCount - 1]) {
    seekSlots[foundCount - 1].classList.add("found");
  }
  seekCounterEl.textContent = `已找到 ${foundCount} / ${TARGET_STARS} 顆`;
  showSeekToast(STAR_BLESSINGS[foundCount - 1] || "✨ 找到幸運星星啦！");

  if (foundCount >= TARGET_STARS) {
    setTimeout(() => {
      playSfx("start");
      btnWishStar.classList.remove("bursting");
      btnWishStar.disabled = false;
      wishTip.textContent = "👆 點擊閃耀聖誕星，立即揭曉好禮！";
      showScene(sceneWish);
      spawnSparks(fxCanvas.width / 2, fxCanvas.height * 0.48, 36, false);
    }, 820);
  }
}

seekBoard.addEventListener("click", (e) => {
  if (e.target !== seekBoard) return;
  playSfx("miss");
  const vpRect = viewportEl.getBoundingClientRect();
  const x = e.clientX - vpRect.left;
  const y = e.clientY - vpRect.top;

  const ripple = document.createElement("span");
  ripple.className = "miss-ripple";
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  seekBoard.appendChild(ripple);
  setTimeout(() => ripple.remove(), 540);
});

btnHint.addEventListener("click", () => {
  const remaining = activeStarButtons.filter((b) => b.dataset.found !== "1");
  if (remaining.length === 0) return;

  activeStarButtons.forEach((b) => b.classList.remove("hinted"));
  const target = remaining[Math.floor(Math.random() * remaining.length)];
  target.classList.add("hinted");
  playSfx("hint");
  showSeekToast("💡 留意閃爍的金色光圈附近唷！");

  setTimeout(() => {
    target.classList.remove("hinted");
  }, 2600);
});

// --- 渲染開獎結果與診所粉絲團連結頁（無櫃檯核銷畫面） ---
function renderRevealFanpage(claim) {
  showScene(sceneReveal);

  const clinicName =
    claim.clinicName || (currentClinic && currentClinic.clinicName) || DEFAULT_CLINIC_NAME;
  const fanPageUrl = getSafeFanPageUrl(
    claim.fanPageUrl || (currentClinic && currentClinic.fanPageUrl)
  );

  if (claim.isConsolation) {
    vPrizeImg.hidden = true;
    vConsolationIcon.hidden = false;
    vBadge.textContent = "🎄 歲末暖心祝福";
  } else {
    vPrizeImg.src = GIFT_IMAGE_SRC;
    vPrizeImg.alt = claim.giftName || "潔牙隨身組";
    vPrizeImg.hidden = false;
    vConsolationIcon.hidden = true;
    vBadge.textContent = "🌟 恭喜獲得";
  }

  vGiftName.textContent = claim.giftName || "潔牙隨身組";
  vDesc.textContent = claim.prizeDesc || "";
  vClinicName.textContent = clinicName;
  vClaimId.textContent = claim.claimId || "";

  btnFanpage.href = fanPageUrl;
  btnFanpageLabel.textContent = `前往${clinicName}粉絲團`;
  vFanpageHint.textContent = claim.isConsolation
    ? `點擊上方按鈕前往${clinicName}粉絲團，追蹤更多歲末與新年好康活動 ✨`
    : `點擊上方按鈕前往${clinicName}官方粉絲團，掌握最新護牙好康與活動資訊 ✨`;
}

function subscribeClaim(claimId) {
  if (unsubClaim) unsubClaim();
  currentClaimId = claimId;
  const claimRef = doc(db, CLINICS_COLLECTION, clinicId, "claims", claimId);
  unsubClaim = onSnapshot(claimRef, (snap) => {
    if (snap.exists()) {
      renderRevealFanpage(snap.data());
    } else {
      // 若後台已清空測試紀錄，允許重新開始
      localStorage.removeItem(STORAGE_KEY);
      currentClaimId = null;
      showScene(sceneTitle);
    }
  });
}

// --- 流程 1：開始尋找星星 ---
btnStartGame.addEventListener("click", () => {
  if (!currentClinic || currentClinic.isPaused) return;
  playSfx("start");
  buildHiddenStars();
  showScene(sceneSeek);
});

// --- 流程 3：點擊集滿 5 顆星的聖誕許願星 → 執行雲端原子抽獎 → 停留於粉絲團連結頁 ---
btnWishStar.addEventListener("click", async () => {
  if (isDrawing || !currentClinic || currentClinic.isPaused) return;

  isDrawing = true;
  btnWishStar.disabled = true;
  wishTip.textContent = "✨ 聖誕星光正在揭曉您的好禮...";

  const cx = fxCanvas.width / 2;
  const cy = fxCanvas.height * 0.48;

  try {
    const claim = await executeSingleGiftDraw(clinicId, foundCount || TARGET_STARS);

    btnWishStar.classList.add("bursting");
    flashOverlay.classList.add("burst");
    playSfx("fanfare");
    spawnSparks(cx, cy, 95, true);

    localStorage.setItem(STORAGE_KEY, claim.claimId);

    setTimeout(() => {
      flashOverlay.classList.remove("burst");
      renderRevealFanpage(claim);
      subscribeClaim(claim.claimId);
    }, 420);
  } catch (err) {
    console.error(err);
    btnWishStar.disabled = false;
    if (err.message === "EVENT_PAUSED") {
      alert("本活動目前已暫停，請洽診所服務人員。");
      showScene(sceneTitle);
    } else if (err.message === "EVENT_NOT_STARTED") {
      alert("活動尚未開始，敬請期待！");
      showScene(sceneTitle);
    } else if (err.message === "EVENT_ENDED") {
      alert("本次活動已圓滿結束，感謝您的參與！");
      showScene(sceneTitle);
    } else {
      wishTip.textContent = "連線忙碌中，請再點一下聖誕星！";
    }
  } finally {
    isDrawing = false;
  }
});

// --- 活動好禮彈窗（單一禮品專屬展示卡） ---
function renderPrizesDialog(clinic) {
  if (!prizesCustomShowcase) return;
  prizesCustomShowcase.innerHTML = "";

  const clinicName = (clinic && clinic.clinicName) || DEFAULT_CLINIC_NAME;
  const gift = (clinic && clinic.gift) || {
    name: "潔牙隨身組",
    desc: "外出旅遊、飯後潔牙必備好物，隨時保持清新口氣，陪您綻放自信微笑！",
    total: 60
  };

  const sub = document.createElement("p");
  sub.className = "custom-prizes-subtitle";
  sub.textContent = `⭐ ${clinicName}・歲末限定好禮`;
  prizesCustomShowcase.appendChild(sub);

  const card = document.createElement("div");
  card.className = "custom-prize-card";

  const thumb = document.createElement("div");
  thumb.className = "custom-prize-thumb";
  const img = document.createElement("img");
  img.src = GIFT_IMAGE_SRC;
  img.alt = gift.name || "潔牙隨身組";
  thumb.appendChild(img);

  const info = document.createElement("div");
  info.className = "custom-prize-info";

  const nameEl = document.createElement("h2");
  nameEl.className = "custom-prize-name";
  nameEl.textContent = gift.name || "潔牙隨身組";
  info.appendChild(nameEl);

  const quotaEl = document.createElement("span");
  quotaEl.className = "custom-prize-quota";
  quotaEl.textContent = `限量 ${Number(gift.total) || 60} 份`;
  info.appendChild(quotaEl);

  if (gift.desc) {
    const descEl = document.createElement("p");
    descEl.className = "custom-prize-desc";
    descEl.textContent = gift.desc;
    info.appendChild(descEl);
  }

  card.appendChild(thumb);
  card.appendChild(info);
  prizesCustomShowcase.appendChild(card);

  const note = document.createElement("p");
  note.className = "custom-prizes-note";
  note.textContent = `✨ 活動期間：${(clinic && clinic.eventPeriodText) || DEFAULT_EVENT_PERIOD_TEXT}（數量有限，送完為止）`;
  prizesCustomShowcase.appendChild(note);
}

btnShowPrizes.addEventListener("click", () => {
  renderPrizesDialog(currentClinic);
  prizesDialog.showModal();
});
btnClosePrizes.addEventListener("click", () => prizesDialog.close());

// --- 測試模式專用：清除本機紀錄以重新測試 ---
function resetLocalTestPlay() {
  if (unsubClaim) {
    unsubClaim();
    unsubClaim = null;
  }
  currentClaimId = null;
  localStorage.removeItem(STORAGE_KEY);
  showScene(sceneTitle);
}

if (btnRevealTestRetry) {
  btnRevealTestRetry.addEventListener("click", resetLocalTestPlay);
}

// --- 初始化與即時監聽診所資料 ---
async function init() {
  try {
    if (clinicId === DEFAULT_CLINIC_ID) {
      try {
        await ensureDefaultClinicExists(clinicId);
      } catch (seedErr) {
        // 若網路短暫波動或安全規則僅開放讀取，仍繼續掛載 onSnapshot 讀取現有資料
        console.warn("初始化預設診所檢查略過：", seedErr);
      }
    }

    onSnapshot(
      doc(db, CLINICS_COLLECTION, clinicId),
      (snap) => {
        if (!snap.exists()) {
          clinicBadgeEl.textContent = "找不到診所";
          statusBannerEl.hidden = false;
          viewportEl.classList.add("has-banner");
          statusBannerEl.className = "hud-status-banner paused";
          statusBannerEl.textContent = `找不到診所代碼「${clinicId}」，請確認網址或於後台建立。`;
          btnStartGame.disabled = true;
          btnStartGame.textContent = "無法開始";
          return;
        }

        currentClinic = snap.data();
        const cname = currentClinic.clinicName || DEFAULT_CLINIC_NAME;
        clinicBadgeEl.textContent = cname;
        if (titleBrandEl) titleBrandEl.textContent = `${cname}・歲末感恩`;
        eventTitleEl.textContent = currentClinic.eventTitle || "尋找聖誕星星";
        eventPeriodEl.textContent = `活動期間：${currentClinic.eventPeriodText || DEFAULT_EVENT_PERIOD_TEXT}`;
        document.title = `${cname}｜${currentClinic.eventTitle || "尋找聖誕星星"}`;

        const preLaunch = isPreLaunchTestPeriod();
        const testActive = Boolean(currentClinic.testMode) || preLaunch;
        const scheduleStatus = getEventScheduleStatus(currentClinic);
        if (btnRevealTestRetry) {
          btnRevealTestRetry.hidden = !testActive;
        }

        if (currentClinic.isPaused) {
          statusBannerEl.hidden = false;
          viewportEl.classList.add("has-banner");
          statusBannerEl.className = "hud-status-banner paused";
          statusBannerEl.textContent = "⏸️ 本活動目前暫停中，請洽診所服務人員";
          btnStartGame.disabled = true;
          btnStartGame.textContent = "活動暫停中";
        } else if (scheduleStatus === "not_started") {
          statusBannerEl.hidden = false;
          viewportEl.classList.add("has-banner");
          statusBannerEl.className = "hud-status-banner paused";
          statusBannerEl.textContent = `⏳ 活動將於 ${formatScheduleLabel(currentClinic.eventStartAt)} 正式開始，敬請期待！`;
          btnStartGame.disabled = true;
          btnStartGame.textContent = "活動尚未開始";
        } else if (scheduleStatus === "ended") {
          statusBannerEl.hidden = false;
          viewportEl.classList.add("has-banner");
          statusBannerEl.className = "hud-status-banner paused";
          statusBannerEl.textContent = "🎄 本次尋找聖誕星星活動已圓滿結束，感謝您的參與！";
          btnStartGame.disabled = true;
          btnStartGame.textContent = "活動已結束";
        } else {
          if (testActive) {
            statusBannerEl.hidden = false;
            viewportEl.classList.add("has-banner");
            statusBannerEl.className = "hud-status-banner test";
            const label = preLaunch ? "🧪 測試預覽版（12/22 正式開跑）" : "🧪 測試模式中";
            statusBannerEl.innerHTML = `${label} <button type="button" id="btn-test-retry" class="test-reset-btn">🔄 重新測試</button>`;
            const retryBtn = document.getElementById("btn-test-retry");
            if (retryBtn) retryBtn.addEventListener("click", resetLocalTestPlay);
          } else {
            statusBannerEl.hidden = true;
            viewportEl.classList.remove("has-banner");
          }
          btnStartGame.disabled = false;
          btnStartGame.textContent = "✨ 開始尋找星星";
        }

        // 每支手機限玩一次：若已玩過直接停留在中獎與粉絲團連結頁面
        const savedClaimId = localStorage.getItem(STORAGE_KEY);
        if (savedClaimId && currentClaimId !== savedClaimId) {
          subscribeClaim(savedClaimId);
        }
      },
      (err) => {
        console.error(err);
        statusBannerEl.hidden = false;
        viewportEl.classList.add("has-banner");
        statusBannerEl.className = "hud-status-banner paused";
        statusBannerEl.textContent = `無法連線至雲端資料庫（${err.code || err.message}），請確認網路或重新整理。`;
      }
    );
  } catch (err) {
    console.error(err);
    statusBannerEl.hidden = false;
    viewportEl.classList.add("has-banner");
    statusBannerEl.className = "hud-status-banner paused";
    statusBannerEl.textContent = `初始化失敗（${err.code || err.message}），請重新整理頁面。`;
  }
}

init();
