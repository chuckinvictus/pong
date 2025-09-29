'use strict';

const CONFIG = Object.freeze({
  gridCols: 30,
  gridRows: 30,
  speed: 360,
  colors: {
    left: getCSS('--left', '#00c2a8'),
    right: getCSS('--right', '#ff8a3d'),
    ballLeft: getCSS('--ball-left', '#0f172a'),
    ballRight: getCSS('--ball-right', '#fff7ed'),
    bg: getCSS('--panel', '#121833'),
  },
});

function getCSS(varName, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(varName);
  return (v && v.trim()) || fallback;
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d', { alpha: false });
const offscreen = document.createElement('canvas');
const offctx = offscreen.getContext('2d', { alpha: false });

const State = {
  grid: [],
  cell: { w: 20, h: 20, size: 20 },
  size: { x: 560, y: 720 },
  balls: [],
  winner: null,
  lastTs: 0,
  radius: 8,
  count0: 0,
  count1: 0,
};

class Ball {
  constructor(owner, pos, vel) {
    this.owner = owner;
    this.x = pos.x;
    this.y = pos.y;
    this.vx = vel.x;
    this.vy = vel.y;
  }

  update(dt) {
    if (dt <= 0) return;
    const maxStep = Math.max(1, Math.min(State.cell.size * 0.5, CONFIG.speed / 60));
    let remaining = Math.min(dt, 0.05);
    while (remaining > 0) {
      const step = Math.min(remaining, maxStep / CONFIG.speed);
      this.integrate(step);
      remaining -= step;
    }
  }

  integrate(dt) {
    const nx = this.x + this.vx * dt;
    const ny = this.y + this.vy * dt;

    const r = State.radius;
    if (nx - r < 0) { this.vx = Math.abs(this.vx); }
    if (nx + r > State.size.x) { this.vx = -Math.abs(this.vx); }
    if (ny - r < 0) { this.vy = Math.abs(this.vy); }
    if (ny + r > State.size.y) { this.vy = -Math.abs(this.vy); }

    const x2 = clamp(this.x + this.vx * dt, r, State.size.x - r);
    const y2 = clamp(this.y + this.vy * dt, r, State.size.y - r);

    const { cell } = State;
    const cx1 = Math.floor(this.x / cell.w);
    const cy1 = Math.floor(this.y / cell.h);
    const cx2 = Math.floor(x2 / cell.w);
    const cy2 = Math.floor(y2 / cell.h);

    const ownerAt = (cx, cy) => inGrid(cx, cy) ? State.grid[cy][cx] : this.owner;
    const toOwner = ownerAt(cx2, cy2);

    if (toOwner !== this.owner) {
      if (inGrid(cx2, cy2)) {
        State.grid[cy2][cx2] = this.owner;
      }
      const dx = cx2 - cx1;
      const dy = cy2 - cy1;
      if (Math.abs(dx) > Math.abs(dy)) {
        this.vx = -this.vx;
      } else if (Math.abs(dy) > Math.abs(dx)) {
        this.vy = -this.vy;
      } else {
        if (Math.abs(this.vx) > Math.abs(this.vy)) this.vx = -this.vx; else this.vy = -this.vy;
      }
    }

    this.x = clamp(this.x + this.vx * dt, r, State.size.x - r);
    this.y = clamp(this.y + this.vy * dt, r, State.size.y - r);
  }

  draw(ctx) {
    ctx.beginPath();
    ctx.fillStyle = this.owner === 0 ? CONFIG.colors.ballLeft : CONFIG.colors.ballRight;
    ctx.arc(this.x, this.y, State.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function inGrid(cx, cy) { return cy >= 0 && cy < CONFIG.gridRows && cx >= 0 && cx < CONFIG.gridCols; }

function resizeCanvas() {
  const dpr = Math.max(1, window.devicePixelRatio || 1);

  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;

  const topH = 0;
  const footH = 0;

  const stage = canvas.parentElement;
  const stageStyles = stage ? getComputedStyle(stage) : null;
  const padTop = stageStyles ? parseFloat(stageStyles.paddingTop) : 0;
  const padBottom = stageStyles ? parseFloat(stageStyles.paddingBottom) : 0;
  const padLeft = stageStyles ? parseFloat(stageStyles.paddingLeft) : 0;
  const padRight = stageStyles ? parseFloat(stageStyles.paddingRight) : 0;

  let stageHeight = vh;
  let stageWidth = vw;
  if (stage) {
    const r = stage.getBoundingClientRect();
    stageWidth = r.width;
    stageHeight = r.height;
  }

  const availW = stageWidth - (padLeft + padRight) - 8;
  const availH = stageHeight - (padTop + padBottom) - 8;
  const side = Math.max(160, Math.min(availW, availH));

  canvas.style.width = side + 'px';
  canvas.style.height = side + 'px';

  const cssSize = Math.min(canvas.clientWidth, canvas.clientHeight);
  canvas.width = Math.round(cssSize * dpr);
  canvas.height = Math.round(cssSize * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  State.size.x = cssSize;
  State.size.y = cssSize;
  State.cell.w = cssSize / CONFIG.gridCols;
  State.cell.h = cssSize / CONFIG.gridRows;
  State.cell.size = Math.min(State.cell.w, State.cell.h);
  State.radius = Math.max(4, Math.round(State.cell.size * 0.38));
  State._dpr = dpr;
}

function makeInitialGrid() {
  State.grid = Array.from({ length: CONFIG.gridRows }, (_, y) => (
    Array.from({ length: CONFIG.gridCols }, (_, x) => (x < Math.floor(CONFIG.gridCols / 2) ? 0 : 1))
  ));
}

function makeBalls() {
  const w = State.size.x, h = State.size.y;
  const midX = (CONFIG.gridCols / 2) * State.cell.w;
  const leftPos = { x: midX * 0.4, y: h * 0.55 };
  const rightPos = { x: midX + (w - midX) * 0.7, y: h * 0.2 };

  const speed = CONFIG.speed;
  const leftVel = normalize({ x: speed * 0.6, y: -speed * 0.8 });
  const rightVel = normalize({ x: -speed * 0.7, y: speed * 0.6 });

  State.balls = [
    new Ball(0, leftPos, { x: leftVel.x * speed, y: leftVel.y * speed }),
    new Ball(1, rightPos, { x: rightVel.x * speed, y: rightVel.y * speed }),
  ];
}

function normalize(v) {
  const n = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / n, y: v.y / n };
}

function render() {
  const { grid } = State;
  ctx.fillStyle = CONFIG.colors.bg;
  ctx.fillRect(0, 0, State.size.x, State.size.y);

  const cw = State.cell.w, ch = State.cell.h;
  offscreen.width = Math.round(State.size.x);
  offscreen.height = Math.round(State.size.y);
  offctx.fillStyle = CONFIG.colors.bg;
  offctx.fillRect(0, 0, offscreen.width, offscreen.height);
  for (let y = 0; y < CONFIG.gridRows; y++) {
    const y0 = Math.round(y * ch);
    const y1 = Math.round((y + 1) * ch);
    const h = y1 - y0;
    for (let x = 0; x < CONFIG.gridCols; x++) {
      const x0 = Math.round(x * cw);
      const x1 = Math.round((x + 1) * cw);
      const w = x1 - x0;
      offctx.fillStyle = grid[y][x] === 0 ? CONFIG.colors.left : CONFIG.colors.right;
      offctx.fillRect(x0, y0, w, h);
    }
  }
  ctx.drawImage(offscreen, 0, 0);

  for (const b of State.balls) b.draw(ctx);

  drawCounters();
}

function update(dt) {
  if (State.winner !== null) return;
  for (const b of State.balls) b.update(dt);

  const total = CONFIG.gridCols * CONFIG.gridRows;
  let owned0 = 0;
  for (let y = 0; y < CONFIG.gridRows; y++) {
    for (let x = 0; x < CONFIG.gridCols; x++) {
      if (State.grid[y][x] === 0) owned0++;
    }
  }
  State.count0 = owned0;
  State.count1 = total - owned0;
  if (owned0 === 0 || owned0 === total) {
    State.winner = owned0 === total ? 0 : 1;
  }
}

let raf = 0;
function loop(ts) {
  if (!State.lastTs) State.lastTs = ts;
  const dt = Math.min(0.05, (ts - State.lastTs) / 1000);
  State.lastTs = ts;

  const currentDpr = Math.max(1, window.devicePixelRatio || 1);
  if (currentDpr !== State._dpr) {
    resizeCanvas();
  }

  update(dt);
  render();
  raf = requestAnimationFrame(loop);
}

function initGame() {
  State.winner = null;
  makeInitialGrid();
  makeBalls();
  const total = CONFIG.gridCols * CONFIG.gridRows;
  State.count0 = Math.floor(total / 2);
  State.count1 = total - State.count0;
}

window.addEventListener('resize', () => {
  resizeCanvas();
});

resizeCanvas();
initGame();
cancelAnimationFrame(raf);
raf = requestAnimationFrame(loop);

function drawCounters() {
  const pad = (n) => String(n).padStart(3, '0');
  const tLeft = pad(State.count0);
  const tRight = pad(State.count1);

  const fontSize = Math.max(12, Math.round(State.size.x * 0.06));
  ctx.save();
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace`;
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0,0,0,.25)';
  ctx.shadowBlur = Math.max(2, Math.round(fontSize * 0.15));
  ctx.shadowOffsetY = Math.round(fontSize * 0.05);

  const margin = Math.max(6, Math.round(State.size.x * 0.03));
  ctx.fillStyle = CONFIG.colors.ballLeft;
  ctx.textAlign = 'left';
  ctx.fillText(tLeft, margin, margin);
  ctx.fillStyle = CONFIG.colors.ballRight;
  ctx.textAlign = 'right';
  ctx.fillText(tRight, State.size.x - margin, margin);

  ctx.restore();
}
