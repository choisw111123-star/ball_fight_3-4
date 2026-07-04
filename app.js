/* =========================================================
   저장소 (localStorage) — 캐릭터는 이 브라우저에 영구 저장됩니다
   ========================================================= */
const STORAGE_KEY = "ballfight_fighters_v2";
const AI_KEY_STORAGE = "ballfight_ai_key";

const TYPE_META = {
  melee:  { label: "근접",   color: "#c8ff4d" },
  ranged: { label: "원거리", color: "#4de1ff" },
  skill:  { label: "스킬",   color: "#ff4d8d" },
};

function loadFighters() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    // 이전 버전 데이터 호환 (range/length/skillImage/sound 기본값)
    return list.map(f => ({
      range: 40, length: 20, skillImage: null, sound: null,
      ...f,
    }));
  } catch (e) {
    console.error("불러오기 실패", e);
    return [];
  }
}

function saveFighters(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    alert("저장 공간이 부족합니다. 이미지/사운드 크기를 줄이거나 캐릭터 수를 줄여주세요.");
    return false;
  }
}

let fighters = loadFighters();
let editingId = null;

/* =========================================================
   탭 전환
   ========================================================= */
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById("view-" + btn.dataset.view).classList.add("active");
    if (btn.dataset.view === "battle") renderSelectGrid();
  });
});

/* =========================================================
   이미지 리사이즈 유틸 (캐릭터 이미지 / 공격 기술 이미지 공용)
   ========================================================= */
function resizeImageFile(file, size, callback) {
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      const s = Math.min(img.width, img.height);
      const sx = (img.width - s) / 2;
      const sy = (img.height - s) / 2;
      ctx.drawImage(img, sx, sy, s, s, 0, 0, size, size);
      callback(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

/* ---- 캐릭터 이미지 ---- */
const imageDrop = document.getElementById("image-drop");
const imageInput = document.getElementById("image-input");
const imagePreview = document.getElementById("image-preview");
const imagePlaceholder = document.getElementById("image-placeholder");
let currentImageData = null;

imageDrop.addEventListener("click", () => imageInput.click());
imageInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  resizeImageFile(file, 128, (dataUrl) => {
    currentImageData = dataUrl;
    imagePreview.src = dataUrl;
    imagePreview.hidden = false;
    imagePlaceholder.hidden = true;
  });
});

/* ---- 공격 기술 이미지 ---- */
const skillDrop = document.getElementById("skillimg-drop");
const skillInput = document.getElementById("skillimg-input");
const skillPreview = document.getElementById("skillimg-preview");
const skillPlaceholder = document.getElementById("skillimg-placeholder");
let currentSkillImageData = null;

skillDrop.addEventListener("click", () => skillInput.click());
skillInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  resizeImageFile(file, 96, (dataUrl) => {
    currentSkillImageData = dataUrl;
    skillPreview.src = dataUrl;
    skillPreview.hidden = false;
    skillPlaceholder.hidden = true;
  });
});
document.getElementById("skillimg-clear").addEventListener("click", (e) => {
  e.stopPropagation();
  currentSkillImageData = null;
  skillPreview.hidden = true;
  skillPlaceholder.hidden = false;
  skillInput.value = "";
});

/* ---- 공격 사운드 ---- */
const soundDrop = document.getElementById("sound-drop");
const soundInput = document.getElementById("sound-input");
const soundStatus = document.getElementById("sound-status");
let currentSoundData = null;

soundDrop.addEventListener("click", () => soundInput.click());
soundInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 400 * 1024) {
    alert("사운드 파일이 너무 큽니다. 1~2초 정도의 짧은 효과음(400KB 이하)을 사용해주세요.");
    soundInput.value = "";
    return;
  }
  const reader = new FileReader();
  reader.onload = (ev) => {
    currentSoundData = ev.target.result;
    soundStatus.innerHTML = `등록됨: ${file.name}`;
  };
  reader.readAsDataURL(file);
});
document.getElementById("sound-clear").addEventListener("click", (e) => {
  e.stopPropagation();
  currentSoundData = null;
  soundStatus.innerHTML = "공격 사운드<br>(선택)";
  soundInput.value = "";
});

/* =========================================================
   슬라이더 표시값
   ========================================================= */
const hpInput = document.getElementById("input-hp");
const dmgInput = document.getElementById("input-damage");
const rangeInput = document.getElementById("input-range");
const lengthInput = document.getElementById("input-length");
const hpOut = document.getElementById("hp-out");
const dmgOut = document.getElementById("dmg-out");
const rangeOut = document.getElementById("range-out");
const lengthOut = document.getElementById("length-out");
hpInput.addEventListener("input", () => hpOut.textContent = hpInput.value);
dmgInput.addEventListener("input", () => dmgOut.textContent = dmgInput.value);
rangeInput.addEventListener("input", () => rangeOut.textContent = rangeInput.value);
lengthInput.addEventListener("input", () => lengthOut.textContent = lengthInput.value);

/* =========================================================
   폼 제출 (생성 / 수정)
   ========================================================= */
const form = document.getElementById("creator-form");
const cancelEditBtn = document.getElementById("cancel-edit-btn");
const creatorTitle = document.getElementById("creator-title");
const saveBtn = document.getElementById("save-btn");

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("input-name").value.trim();
  if (!name) return;

  const fighter = {
    id: editingId || (crypto.randomUUID ? crypto.randomUUID() : "f_" + Date.now() + Math.random()),
    name,
    type: document.getElementById("input-type").value,
    hp: parseInt(hpInput.value, 10),
    damage: parseInt(dmgInput.value, 10),
    range: parseInt(rangeInput.value, 10),
    length: parseInt(lengthInput.value, 10),
    image: currentImageData,
    skillImage: currentSkillImageData,
    sound: currentSoundData,
  };

  if (editingId) {
    fighters = fighters.map(f => f.id === editingId ? fighter : f);
  } else {
    fighters.push(fighter);
  }

  if (saveFighters(fighters)) {
    resetForm();
    renderRoster();
  }
});

cancelEditBtn.addEventListener("click", resetForm);

function resetForm() {
  editingId = null;
  form.reset();
  hpInput.value = 150; hpOut.textContent = 150;
  dmgInput.value = 15; dmgOut.textContent = 15;
  rangeInput.value = 40; rangeOut.textContent = 40;
  lengthInput.value = 20; lengthOut.textContent = 20;

  currentImageData = null;
  imagePreview.hidden = true; imagePlaceholder.hidden = false;

  currentSkillImageData = null;
  skillPreview.hidden = true; skillPlaceholder.hidden = false; skillInput.value = "";

  currentSoundData = null;
  soundStatus.innerHTML = "공격 사운드<br>(선택)"; soundInput.value = "";

  creatorTitle.textContent = "새 파이터 만들기";
  saveBtn.textContent = "파이터 저장";
  cancelEditBtn.hidden = true;
}

function startEdit(id) {
  const f = fighters.find(x => x.id === id);
  if (!f) return;
  editingId = id;
  document.getElementById("input-name").value = f.name;
  document.getElementById("input-type").value = f.type;
  hpInput.value = f.hp; hpOut.textContent = f.hp;
  dmgInput.value = f.damage; dmgOut.textContent = f.damage;
  rangeInput.value = f.range; rangeOut.textContent = f.range;
  lengthInput.value = f.length; lengthOut.textContent = f.length;

  currentImageData = f.image;
  if (f.image) { imagePreview.src = f.image; imagePreview.hidden = false; imagePlaceholder.hidden = true; }
  else { imagePreview.hidden = true; imagePlaceholder.hidden = false; }

  currentSkillImageData = f.skillImage;
  if (f.skillImage) { skillPreview.src = f.skillImage; skillPreview.hidden = false; skillPlaceholder.hidden = true; }
  else { skillPreview.hidden = true; skillPlaceholder.hidden = false; }

  currentSoundData = f.sound;
  soundStatus.innerHTML = f.sound ? "등록된 사운드 있음" : "공격 사운드<br>(선택)";

  creatorTitle.textContent = "파이터 수정 — " + f.name;
  saveBtn.textContent = "수정 완료";
  cancelEditBtn.hidden = false;
  document.querySelector('.tab-btn[data-view="roster"]').click();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function deleteFighter(id) {
  if (!confirm("이 파이터를 삭제할까요?")) return;
  fighters = fighters.filter(f => f.id !== id);
  saveFighters(fighters);
  renderRoster();
  renderSelectGrid();
}

/* =========================================================
   렌더링 — 로스터 카드
   ========================================================= */
function fighterPortraitHTML(f) {
  const ring = TYPE_META[f.type].color;
  if (f.image) {
    return `<img class="fighter-portrait" style="--ring-color:${ring}; border-color:${ring}" src="${f.image}" alt="${f.name}">`;
  }
  return `<div class="fighter-portrait" style="border-color:${ring}; display:flex;align-items:center;justify-content:center;background:${ring}22;color:${ring};font-weight:700;">${f.name.slice(0,2)}</div>`;
}

function renderRoster() {
  const grid = document.getElementById("roster-grid");
  const empty = document.getElementById("roster-empty");
  document.getElementById("roster-count").textContent = fighters.length;

  if (fighters.length === 0) {
    grid.innerHTML = "";
    grid.appendChild(empty);
    return;
  }

  grid.innerHTML = fighters.map(f => {
    const meta = TYPE_META[f.type];
    return `
      <div class="fighter-card">
        ${fighterPortraitHTML(f)}
        <div class="fighter-name">${f.name}</div>
        <div class="fighter-type-tag" style="color:${meta.color}">${meta.label}</div>
        <div class="fighter-stats">
          <span>HP ${f.hp}</span><span>DMG ${f.damage}</span><span>RNG ${f.range}</span><span>LEN ${f.length}</span>
        </div>
        <div class="fighter-card-actions">
          <button class="icon-btn" data-edit="${f.id}">수정</button>
          <button class="icon-btn" data-del="${f.id}">삭제</button>
        </div>
      </div>`;
  }).join("");

  grid.querySelectorAll("[data-edit]").forEach(btn =>
    btn.addEventListener("click", () => startEdit(btn.dataset.edit)));
  grid.querySelectorAll("[data-del]").forEach(btn =>
    btn.addEventListener("click", () => deleteFighter(btn.dataset.del)));
}

renderRoster();

/* =========================================================
   AI 파이터 도우미 (사용자 본인의 Anthropic API 키 필요)
   서버가 없는 정적 페이지이므로, 키는 이 브라우저의 localStorage에만 저장되고
   Anthropic API로 직접 호출됩니다 (anthropic-dangerous-direct-browser-access 헤더 사용).
   ========================================================= */
const aiToggle = document.getElementById("ai-toggle");
const aiBody = document.getElementById("ai-body");
const aiKeyInput = document.getElementById("ai-key");
const aiConceptInput = document.getElementById("ai-concept");
const aiGenerateBtn = document.getElementById("ai-generate-btn");
const aiStatus = document.getElementById("ai-status");

aiKeyInput.value = localStorage.getItem(AI_KEY_STORAGE) || "";

aiToggle.addEventListener("click", () => {
  aiBody.hidden = !aiBody.hidden;
});

aiGenerateBtn.addEventListener("click", async () => {
  const key = aiKeyInput.value.trim();
  const concept = aiConceptInput.value.trim();
  if (!key) { setAiStatus("Anthropic API 키를 입력해주세요.", "error"); return; }
  if (!concept) { setAiStatus("어떤 파이터를 원하는지 간단히 적어주세요.", "error"); return; }

  localStorage.setItem(AI_KEY_STORAGE, key);
  setAiStatus("AI가 스탯을 구상하는 중...", "");
  aiGenerateBtn.disabled = true;

  try {
    const result = await requestFighterStatsFromAI(key, concept);
    document.getElementById("input-name").value = result.name;
    document.getElementById("input-type").value = result.type;
    hpInput.value = result.hp; hpOut.textContent = result.hp;
    dmgInput.value = result.damage; dmgOut.textContent = result.damage;
    rangeInput.value = result.range; rangeOut.textContent = result.range;
    lengthInput.value = result.length; lengthOut.textContent = result.length;
    setAiStatus(`생성 완료 — ${result.name} (${TYPE_META[result.type].label})`, "ok");
  } catch (err) {
    console.error(err);
    setAiStatus("생성 실패: " + err.message, "error");
  } finally {
    aiGenerateBtn.disabled = false;
  }
});

function setAiStatus(msg, cls) {
  aiStatus.textContent = msg;
  aiStatus.className = "ai-status" + (cls ? " " + cls : "");
}

async function requestFighterStatsFromAI(apiKey, concept) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5",
      max_tokens: 300,
      system: "너는 볼파이트 아레나 게임의 캐릭터 밸런스 디자이너다. 사용자가 준 컨셉을 보고 아래 JSON 형식으로만 답한다. 다른 설명, 코드블록, 인사말은 절대 포함하지 않는다.\n" +
        '{"name": "한글 이름 (10자 이내)", "type": "melee 또는 ranged 또는 skill 중 하나", "hp": 50~300 사이 정수, "damage": 5~50 사이 정수, "range": 0~150 사이 정수, "length": 5~60 사이 정수}',
      messages: [{ role: "user", content: concept }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`API 요청 실패 (${res.status}) — 키가 올바른지 확인해주세요.`);
  }

  const data = await res.json();
  const text = (data.content || []).map(b => b.text || "").join("").trim();
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error("AI 응답을 해석할 수 없습니다.");
  const parsed = JSON.parse(jsonMatch[0]);

  const clamp = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || min)));
  return {
    name: String(parsed.name || "AI파이터").slice(0, 12),
    type: ["melee", "ranged", "skill"].includes(parsed.type) ? parsed.type : "melee",
    hp: clamp(parsed.hp, 50, 300),
    damage: clamp(parsed.damage, 5, 50),
    range: clamp(parsed.range, 0, 150),
    length: clamp(parsed.length, 5, 60),
  };
}
