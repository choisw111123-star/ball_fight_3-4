/* =========================================================
   참가자 선택 그리드
   ========================================================= */
const selectedIds = new Set();

function renderSelectGrid() {
  const grid = document.getElementById("select-grid");
  const empty = document.getElementById("select-empty");
  const startBtn = document.getElementById("start-btn");

  if (fighters.length === 0) {
    grid.innerHTML = "";
    grid.appendChild(empty);
    startBtn.disabled = true;
    return;
  }

  grid.innerHTML = fighters.map(f => {
    const meta = TYPE_META[f.type];
    const sel = selectedIds.has(f.id) ? "selected" : "";
    return `
      <div class="fighter-card select-card ${sel}" data-id="${f.id}">
        ${fighterPortraitHTML(f)}
        <div class="fighter-name">${f.name}</div>
        <div class="fighter-type-tag" style="color:${meta.color}">${meta.label}</div>
        <div class="fighter-stats"><span>HP ${f.hp}</span><span>DMG ${f.damage}</span></div>
      </div>`;
  }).join("");

  grid.querySelectorAll(".select-card").forEach(card => {
    card.addEventListener("click", () => {
      const id = card.dataset.id;
      if (selectedIds.has(id)) selectedIds.delete(id);
      else selectedIds.add(id);
      renderSelectGrid();
    });
  });

  startBtn.disabled = selectedIds.size < 2;
}

document.getElementById("reset-btn").addEventListener("click", () => {
  selectedIds.clear();
  stopBattle();
  renderSelectGrid();
  clearArena();
  document.getElementById("arena-status").textContent = "대기 중";
  hideCenterMessage();
  clearLog();
  renderHpStrip();
});

document.getElementById("start-btn").addEventListener("click", () => {
  const chosen = fighters.filter(f => selectedIds.has(f.id));
  if (chosen.length < 2) return;
  startBattle(chosen);
});

/* =========================================================
   캔버스 / 네모 아레나 설정
   ========================================================= */
const canvas = document.getElementById("arena-canvas");
const ctx = canvas.getContext("2d");
const ARENA_PAD = 16;
const ARENA_MIN = ARENA_PAD;
const ARENA_MAX = canvas.width - ARENA_PAD;

function clearArena() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/* =========================================================
   로그
   ========================================================= */
function clearLog() {
  document.getElementById("battle-log").innerHTML = "";
}
function log(msg, cls) {
  const panel = document.getElementById("battle-log");
  const line = document.createElement("div");
  if (cls) line.className = cls;
  line.textContent = msg;
  panel.appendChild(line);
  panel.scrollTop = panel.scrollHeight;
}

/* =========================================================
   중앙 메시지 (탈락 / 승자)
   ========================================================= */
let centerMsgTimeout = null;
function showCenterMessage(title, sub, persistent, isKo) {
  const el = document.getElementById("center-message");
  el.className = "center-message" + (isKo ? " ko" : "");
  el.innerHTML = `<h3>${title}</h3><p>${sub || ""}</p>`;
  el.hidden = false;
  if (centerMsgTimeout) clearTimeout(centerMsgTimeout);
  if (!persistent) {
    centerMsgTimeout = setTimeout(() => { el.hidden = true; }, 1400);
  }
}
function hideCenterMessage() {
  document.getElementById("center-message").hidden = true;
  if (centerMsgTimeout) clearTimeout(centerMsgTimeout);
}

/* =========================================================
   체력 스트립 (아레나 아래)
   ========================================================= */
function renderHpStrip() {
  const strip = document.getElementById("hp-strip");
  if (!balls.length) { strip.innerHTML = ""; return; }
  strip.innerHTML = balls.map(b => {
    const pct = Math.max(0, Math.round((b.hp / b.maxHp) * 100));
    const portrait = b.image
      ? `<img class="hp-card-portrait" style="--ring-color:${b.color}" src="${b.image}">`
      : `<div class="hp-card-portrait" style="border-color:${b.color}; background:${b.color}22; display:flex; align-items:center; justify-content:center; font-size:10px; color:${b.color};">${b.name.slice(0,2)}</div>`;
    return `
      <div class="hp-card ${b.alive ? "" : "dead"}">
        ${portrait}
        <div class="hp-card-info">
          <div class="hp-card-name">${b.name}</div>
          <div class="hp-card-bar-track"><div class="hp-card-bar-fill" style="width:${pct}%; background:${b.color}"></div></div>
        </div>
        <div class="hp-card-num">${Math.max(0, Math.round(b.hp))}/${b.maxHp}</div>
      </div>`;
  }).join("");
}

/* =========================================================
   사운드 재생
   ========================================================= */
function playSound(dataUrl) {
  if (!dataUrl) return;
  try {
    const audio = new Audio(dataUrl);
    audio.volume = 0.6;
    audio.play().catch(() => {});
  } catch (e) { /* 무시 */ }
}

/* =========================================================
   전투 상태
   ========================================================= */
let balls = [];
let projectiles = [];
let pulses = [];
let sparks = [];
let rafId = null;
let running = false;

class Ball {
  constructor(fighter) {
    this.id = fighter.id;
    this.name = fighter.name;
    this.type = fighter.type;
    this.color = TYPE_META[fighter.type].color;
    this.maxHp = fighter.hp;
    this.hp = fighter.hp;
    this.damage = fighter.damage;
    this.range = fighter.range || 40;
    this.length = fighter.length || 20;

    const margin = 60;
    this.x = margin + Math.random() * (canvas.width - margin * 2);
    this.y = margin + Math.random() * (canvas.height - margin * 2);
    const speed = 1.6 + Math.random() * 1.2;
    const dir = Math.random() * Math.PI * 2;
    this.vx = Math.cos(dir) * speed;
    this.vy = Math.sin(dir) * speed;

    this.alive = true;
    this.lastHitFrom = {};
    this.nextRangedAt = performance.now() + 800 + Math.random() * 1200;
    this.nextSkillAt = performance.now() + 1500 + Math.random() * 1500;

    this.img = null;
    if (fighter.image) { const im = new Image(); im.src = fighter.image; this.img = im; }
    this.skillImg = null;
    if (fighter.skillImage) { const im2 = new Image(); im2.src = fighter.skillImage; this.skillImg = im2; }
    this.image = fighter.image;
    this.sound = fighter.sound;
  }
  get radius() {
    const frac = Math.max(this.hp, 0) / this.maxHp;
    return 16 + 26 * Math.sqrt(frac);
  }
}

/* =========================================================
   전투 시작
   ========================================================= */
function startBattle(chosenFighters) {
  stopBattle();
  clearLog();
  hideCenterMessage();
  balls = chosenFighters.map(f => new Ball(f));
  projectiles = [];
  pulses = [];
  sparks = [];
  renderHpStrip();
  document.getElementById("arena-status").textContent = "전투 중";
  document.getElementById("start-btn").disabled = true;
  log(`⚔ ${balls.map(b => b.name).join(", ")} — 전투 시작!`);
  running = true;
  rafId = requestAnimationFrame(tick);
}

function stopBattle() {
  running = false;
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
}

/* =========================================================
   메인 루프
   ========================================================= */
function tick() {
  if (!running) return;
  const now = performance.now();

  updateBalls(now);
  updateProjectiles(now);
  updatePulses(now);
  resolveCollisions(now);
  updateSparks();
  checkDeaths();
  render(now);

  const alive = balls.filter(b => b.alive);
  if (alive.length <= 1) {
    running = false;
    document.getElementById("arena-status").textContent = "전투 종료";
    document.getElementById("start-btn").disabled = false;
    if (alive.length === 1) {
      const w = alive[0];
      log(`🏆 ${w.name} 승리!`, "log-win");
      showCenterMessage(`${w.name} 승리!`, `남은 체력 ${Math.max(0, Math.round(w.hp))} / ${w.maxHp}`, true, false);
    } else {
      log(`무승부 — 모두 탈락했습니다`, "log-win");
      showCenterMessage("무승부", "모든 파이터가 탈락했습니다", true, false);
    }
    return;
  }

  rafId = requestAnimationFrame(tick);
}

/* ---------- 이동 & 네모 벽 충돌 ---------- */
function updateBalls(now) {
  balls.forEach(b => {
    if (!b.alive) return;
    b.x += b.vx;
    b.y += b.vy;

    const r = b.radius;
    if (b.x - r < ARENA_MIN) { b.x = ARENA_MIN + r; b.vx = Math.abs(b.vx) * 0.96; }
    if (b.x + r > ARENA_MAX) { b.x = ARENA_MAX - r; b.vx = -Math.abs(b.vx) * 0.96; }
    if (b.y - r < ARENA_MIN) { b.y = ARENA_MIN + r; b.vy = Math.abs(b.vy) * 0.96; }
    if (b.y + r > ARENA_MAX) { b.y = ARENA_MAX - r; b.vy = -Math.abs(b.vy) * 0.96; }

    // 원거리: 가장 가까운 적을 향해 발사
    if (b.type === "ranged" && now >= b.nextRangedAt) {
      const target = nearestEnemy(b);
      if (target) {
        const dx2 = target.x - b.x, dy2 = target.y - b.y;
        const d = Math.sqrt(dx2 * dx2 + dy2 * dy2) || 1;
        const speed = 6;
        projectiles.push({
          x: b.x, y: b.y,
          vx: (dx2 / d) * speed, vy: (dy2 / d) * speed,
          ownerId: b.id, damage: b.damage, color: b.color,
          radius: Math.max(4, b.length / 2),
          img: b.skillImg,
          maxDist: Math.max(60, b.range),
          traveled: 0,
        });
        playSound(b.sound);
      }
      b.nextRangedAt = now + 1400 + Math.random() * 500;
    }

    // 스킬: 주기적 광역 충격파
    if (b.type === "skill" && now >= b.nextSkillAt) {
      pulses.push({
        x: b.x, y: b.y, ownerId: b.id, damage: b.damage,
        color: b.color, radius: 0, maxRadius: Math.max(40, b.range),
        thickness: Math.max(4, b.length), img: b.skillImg,
        hit: new Set(), startTime: now,
      });
      playSound(b.sound);
      b.nextSkillAt = now + 3200 + Math.random() * 400;
    }
  });
}

function nearestEnemy(b) {
  let best = null, bestD = Infinity;
  balls.forEach(o => {
    if (!o.alive || o.id === b.id) return;
    const d = (o.x - b.x) ** 2 + (o.y - b.y) ** 2;
    if (d < bestD) { bestD = d; best = o; }
  });
  return best;
}

/* ---------- 투사체 ---------- */
function updateProjectiles(now) {
  projectiles.forEach(p => {
    p.x += p.vx; p.y += p.vy;
    p.traveled += Math.hypot(p.vx, p.vy);
    p.angle = Math.atan2(p.vy, p.vx);
  });
  projectiles = projectiles.filter(p => {
    if (p.traveled > p.maxDist) return false;
    if (p.x < ARENA_MIN || p.x > ARENA_MAX || p.y < ARENA_MIN || p.y > ARENA_MAX) return false;
    for (const b of balls) {
      if (!b.alive || b.id === p.ownerId) continue;
      const d = Math.hypot(b.x - p.x, b.y - p.y);
      if (d < b.radius + p.radius) {
        applyDamage(b, p.damage, p.ownerId);
        spawnSpark(p.x, p.y, p.color, p.img);
        return false;
      }
    }
    return true;
  });
}

/* ---------- 스킬 충격파 ---------- */
function updatePulses(now) {
  pulses.forEach(pu => {
    const t = (now - pu.startTime) / 500;
    pu.radius = Math.min(pu.maxRadius, pu.maxRadius * t);
    if (t <= 1) {
      balls.forEach(b => {
        if (!b.alive || b.id === pu.ownerId || pu.hit.has(b.id)) return;
        const d = Math.hypot(b.x - pu.x, b.y - pu.y);
        if (d < pu.radius + b.radius) {
          applyDamage(b, pu.damage, pu.ownerId);
          pu.hit.add(b.id);
        }
      });
    }
  });
  pulses = pulses.filter(pu => (now - pu.startTime) < 550);
}

/* ---------- 이펙트 스파크 ---------- */
function spawnSpark(x, y, color, img) {
  sparks.push({ x, y, color, img, life: 1, startTime: performance.now() });
}
function updateSparks() {
  const now = performance.now();
  sparks = sparks.filter(s => now - s.startTime < 320);
}

/* ---------- 근접 충돌(공+공) ---------- */
function resolveCollisions(now) {
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.01;
      const touchDist = a.radius + b.radius;
      const reachA = touchDist + (a.type === "melee" ? a.range : 0);
      const reachB = touchDist + (b.type === "melee" ? b.range : 0);

      if (dist < touchDist) {
        const overlap = (touchDist - dist) / 2;
        const nx = dx / dist, ny = dy / dist;
        a.x -= nx * overlap; a.y -= ny * overlap;
        b.x += nx * overlap; b.y += ny * overlap;

        const ma = a.radius * a.radius, mb = b.radius * b.radius;
        const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          const impulse = (2 * vn) / (ma + mb);
          a.vx += impulse * mb * nx; a.vy += impulse * mb * ny;
          b.vx -= impulse * ma * nx; b.vy -= impulse * ma * ny;
        }
      }

      if (dist < reachA) maybeMeleeHit(a, b, now);
      if (dist < reachB) maybeMeleeHit(b, a, now);
    }
  }
}

function maybeMeleeHit(attacker, defender, now) {
  if (attacker.type !== "melee") return;
  const last = attacker.lastHitFrom[defender.id] || 0;
  if (now - last < 500) return;
  attacker.lastHitFrom[defender.id] = now;
  applyDamage(defender, attacker.damage, attacker.id);
  spawnSpark(defender.x, defender.y, attacker.color, attacker.skillImg);
  playSound(attacker.sound);
}

function applyDamage(ball, dmg, fromId) {
  if (!ball.alive) return;
  ball.hp -= dmg;
  ball.flashUntil = performance.now() + 120;
  const attacker = balls.find(x => x.id === fromId);
  log(`${attacker ? attacker.name : "?"} → ${ball.name}  -${dmg}`, "log-hit");
  renderHpStrip();
}

function checkDeaths() {
  balls.forEach(b => {
    if (b.alive && b.hp <= 0) {
      b.alive = false;
      log(`💥 ${b.name} 탈락!`, "log-ko");
      renderHpStrip();
      showCenterMessage(`${b.name} 탈락!`, "", false, true);
    }
  });
}

/* =========================================================
   렌더링
   ========================================================= */
function render(now) {
  clearArena();

  // 네모 아레나 경계선
  ctx.strokeStyle = "#3a3c4d";
  ctx.lineWidth = 2;
  ctx.strokeRect(ARENA_MIN, ARENA_MIN, ARENA_MAX - ARENA_MIN, ARENA_MAX - ARENA_MIN);

  // 스킬 충격파
  pulses.forEach(pu => {
    if (pu.img && pu.img.complete && pu.img.naturalWidth) {
      const size = pu.radius * 2;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.drawImage(pu.img, pu.x - size / 2, pu.y - size / 2, size, size);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(pu.x, pu.y, pu.radius, 0, Math.PI * 2);
      ctx.strokeStyle = pu.color;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = pu.thickness;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  });

  // 투사체
  projectiles.forEach(p => {
    if (p.img && p.img.complete && p.img.naturalWidth) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle || 0);
      const size = p.radius * 2;
      ctx.drawImage(p.img, -size / 2, -size / 2, size, size);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  });

  // 타격 스파크 이펙트
  sparks.forEach(s => {
    const t = (now - s.startTime) / 320;
    const alpha = 1 - t;
    const size = 22 + t * 26;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    if (s.img && s.img.complete && s.img.naturalWidth) {
      ctx.drawImage(s.img, s.x - size / 2, s.y - size / 2, size, size);
    } else {
      ctx.beginPath();
      ctx.arc(s.x, s.y, size / 2, 0, Math.PI * 2);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  });

  // 볼(캐릭터)
  balls.forEach(b => {
    if (!b.alive) return;
    const flashing = b.flashUntil && now < b.flashUntil;

    ctx.save();
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (b.img && b.img.complete && b.img.naturalWidth) {
      ctx.drawImage(b.img, b.x - b.radius, b.y - b.radius, b.radius * 2, b.radius * 2);
    } else {
      ctx.fillStyle = b.color + "33";
      ctx.fillRect(b.x - b.radius, b.y - b.radius, b.radius * 2, b.radius * 2);
    }
    if (flashing) {
      ctx.fillStyle = "#ffffff88";
      ctx.fillRect(b.x - b.radius, b.y - b.radius, b.radius * 2, b.radius * 2);
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.stroke();

    const barW = 46;
    ctx.fillStyle = "#000000aa";
    ctx.fillRect(b.x - barW / 2, b.y - b.radius - 16, barW, 6);
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x - barW / 2, b.y - b.radius - 16, barW * Math.max(0, b.hp / b.maxHp), 6);

    ctx.font = "11px Inter, sans-serif";
    ctx.fillStyle = "#f1efe9";
    ctx.textAlign = "center";
    ctx.fillText(b.name, b.x, b.y - b.radius - 20);
  });
}

/* 초기 렌더 (빈 아레나) */
clearArena();
renderHpStrip();
