'use strict';

const $ = selector => document.querySelector(selector);
const menu = $('#menu'), game = $('#game'), win = $('#win');
const view = $('#view'), ctx = view.getContext('2d');
const mapCanvas = $('#map'), mapCtx = mapCanvas.getContext('2d');
const keys = new Set();
const size = 27, textureSize = 512, flatSize = 256;
const paintings = [];
let maze, exit, player, piet, lastTime = 0, running = false, touchMove = { x: 0, y: 0 };
let lookX = 0, lookY = 0, frame, frameBuffer;

function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function makeMaze() {
  const random = seededRandom((Math.random() * 4294967296) >>> 0);
  const grid = Array.from({ length: size }, () => Array(size).fill(1));
  const stack = [[1, 1, 0]];
  let farthest = stack[0];
  grid[1][1] = 0;
  while (stack.length) {
    const [x, y, depth] = stack[stack.length - 1];
    if (depth > farthest[2] && (x === size - 2 || y === size - 2)) farthest = [x, y, depth];
    const options = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) =>
      x + dx > 0 && x + dx < size - 1 && y + dy > 0 && y + dy < size - 1 && grid[y + dy][x + dx] === 1);
    if (!options.length) { stack.pop(); continue; }
    const [dx, dy] = options[Math.floor(random() * options.length)];
    grid[y + dy / 2][x + dx / 2] = 0;
    grid[y + dy][x + dx] = 0;
    stack.push([x + dx, y + dy, depth + 1]);
  }
  const [fx, fy] = farthest;
  // Doorsluippunten: breek een aantal muren open zodat er lussen ontstaan
  const shortcuts = [];
  for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
    if (grid[y][x] !== 1 || (x + y) % 2 === 0) continue;
    const straight = (grid[y][x - 1] === 0 && grid[y][x + 1] === 0 && grid[y - 1][x] === 1 && grid[y + 1][x] === 1) ||
      (grid[y - 1][x] === 0 && grid[y + 1][x] === 0 && grid[y][x - 1] === 1 && grid[y][x + 1] === 1);
    if (straight && Math.abs(x - fx) + Math.abs(y - fy) > 2) shortcuts.push([x, y]);
  }
  shortcuts.sort((a, b) => (a[0] + a[1]) - (b[0] + b[1]));
  const nearStart = shortcuts.findIndex(([x, y]) => x + y >= 4);
  if (nearStart >= 0) {
    const [sx, sy] = shortcuts.splice(nearStart, 1)[0];
    grid[sy][sx] = 0;
  }
  for (let i = 0; i < 20 && shortcuts.length; i++) {
    const [sx, sy] = shortcuts.splice(Math.floor(random() * shortcuts.length), 1)[0];
    grid[sy][sx] = 0;
  }
  const wall = fx === size - 2 ? [1, 0] : [0, 1];
  exit = { x: fx + wall[0], y: fy + wall[1], approachX: fx, approachY: fy };
  return grid;
}

const PIET_WAKE = 10, PIET_SPEED = 1.35, PLAYER_SPEED = 2.4, CATCH_DISTANCE = .55;
const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function distanceMap(fromX, fromY) {
  const map = Array.from({ length: size }, () => Array(size).fill(-1));
  const queue = [[fromX, fromY]];
  map[fromY][fromX] = 0;
  for (const [x, y] of queue) for (const [dx, dy] of dirs) {
    const nx = x + dx, ny = y + dy;
    if (maze[ny]?.[nx] === 0 && map[ny][nx] < 0) { map[ny][nx] = map[y][x] + 1; queue.push([nx, ny]); }
  }
  return map;
}
function placePiet() {
  const fromStart = distanceMap(1, 1), target = fromStart[exit.approachY][exit.approachX] * .95;
  let best = [1, 1];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (fromStart[y][x] >= 0 && Math.abs(fromStart[y][x] - target) < Math.abs(fromStart[best[1]][best[0]] - target)) best = [x, y];
  }
  piet = { x: best[0] + .5, y: best[1] + .5, wake: PIET_WAKE, walk: 0, target: null, gap: 99 };
}

const art = {};
const artFiles = {
  wall: 'assets/wall.jpg', floor: 'assets/floor.jpg', ceiling: 'assets/ceiling.jpg', frame: 'assets/frame.png', piet: 'assets/piet.png',
  fortnite: 'assets/painting-fortnite.jpg', kaarten: 'assets/painting-kaarten.jpg',
  voetbal: 'assets/painting-voetbal.jpg', jackrussel: 'assets/painting-jackrussel.jpg',
  pepijn: 'assets/painting-pepijn.jpg', portret: 'assets/painting-portret.jpg'
};
const builtInPaintings = ['fortnite', 'kaarten', 'voetbal', 'jackrussel', 'pepijn', 'portret'];
let wallTextures = [], door, floorPixels, ceilingPixels;

function pixelsOf(image) {
  const c = canvas(flatSize, flatSize), x = c.getContext('2d');
  x.drawImage(image, 0, 0, flatSize, flatSize);
  return x.getImageData(0, 0, flatSize, flatSize).data;
}

// De lijst heeft een transparante opening van ongeveer (79,78)-(432,428) op 512 px.
function wallTexture(picture) {
  const c = canvas(textureSize, textureSize), x = c.getContext('2d');
  x.drawImage(art.wall, 0, 0, textureSize, textureSize);
  if (picture) {
    const fx = 56, fy = 40, fs = 400, k = fs / 512;
    x.fillStyle = '#00000055'; x.fillRect(fx + 14, fy + 14, fs, fs);
    x.drawImage(picture, fx + 76 * k, fy + 76 * k, 360 * k, 356 * k);
    x.drawImage(art.frame, fx, fy, fs, fs);
  }
  return c;
}

function doorTexture() {
  const c = wallTexture(null), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, textureSize);
  g.addColorStop(0, '#d9a441'); g.addColorStop(1, '#8b5a22');
  x.fillStyle = '#3d1a22'; x.fillRect(90, 38, 332, 474);
  x.fillStyle = '#f0c75e'; x.fillRect(100, 50, 312, 462);
  x.fillStyle = g; x.fillRect(116, 66, 280, 446);
  x.strokeStyle = '#ffe69a'; x.lineWidth = 8; x.strokeRect(150, 106, 212, 170); x.strokeRect(150, 296, 212, 188);
  x.fillStyle = '#fff0b8'; x.beginPath(); x.arc(328, 292, 12, 0, Math.PI * 2); x.fill();
  x.font = 'bold 56px Georgia'; x.textAlign = 'center'; x.fillStyle = '#fff0b8'; x.fillText('✦', 256, 210);
  return c;
}

function rebuildTextures() {
  if (!art.wall || !art.frame) return;
  const pictures = [...builtInPaintings.map(name => art[name]).filter(Boolean), ...paintings];
  wallTextures = [wallTexture(null), ...pictures.map(wallTexture)];
  door = doorTexture();
}

Object.entries(artFiles).forEach(([name, source]) => {
  const image = new Image();
  image.onload = () => {
    art[name] = image;
    if (name === 'floor') floorPixels = pixelsOf(image);
    if (name === 'ceiling') ceilingPixels = pixelsOf(image);
    rebuildTextures();
  };
  image.src = source;
});

function loadPicture(source) {
  const image = new Image();
  image.onload = () => { paintings.push(image); rebuildTextures(); };
  image.onerror = () => console.warn(`De afbeelding ${source} kon niet worden geladen.`);
  image.src = source;
}

PHOTO_PATHS.forEach(loadPicture);

const escapeHTML = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Minimale markdown: # kop, **vet**, *cursief*; lege regel = nieuwe strofe, enkele regeleinden blijven behouden.
function markdown(text) {
  return text.replace(/\r/g, '').trim().split(/\n{2,}/).map(block => {
    const lines = escapeHTML(block).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').split('\n');
    if (lines.length === 1 && /^#{1,3}\s/.test(lines[0])) return `<h3>${lines[0].replace(/^#{1,3}\s+/, '')}</h3>`;
    return `<p>${lines.join('<br>')}</p>`;
  }).join('');
}
async function loadPoem() {
  let text = '# Een gedicht van Sinterklaas\n\nHet gedicht kon niet worden geladen.';
  try {
    const response = await fetch('gedicht.md', { cache: 'no-store' });
    if (response.ok) text = await response.text();
  } catch { /* de standaardtekst blijft staan */ }
  $('#poem').innerHTML = markdown(text);
}

function reset() {
  maze = makeMaze();
  const directions = [[1, 0, 0], [0, 1, Math.PI / 2], [-1, 0, Math.PI], [0, -1, -Math.PI / 2]];
  const opening = directions.find(([dx, dy]) => maze[1 + dy][1 + dx] === 0);
  player = { x: 1.5, y: 1.5, yaw: opening[2], pitch: 0 };
  placePiet();
  $('#caught').hidden = true;
  keys.clear(); touchMove = { x: 0, y: 0 }; lookX = 0; lookY = 0;
}
function start() {
  reset();
  menu.hidden = true; win.hidden = true; $('#caught').hidden = true; game.hidden = false;
  resize(); running = true; lastTime = 0;
  cancelAnimationFrame(frame); frame = requestAnimationFrame(loop);
}
function showMenu() {
  running = false; cancelAnimationFrame(frame); keys.clear();
  if (document.pointerLockElement === view) document.exitPointerLock();
  game.hidden = true; win.hidden = true; $('#caught').hidden = true; menu.hidden = false;
  $('#start').focus();
}
function caught() {
  running = false; keys.clear();
  if (document.pointerLockElement === view) document.exitPointerLock();
  $('#caught').hidden = false;
  $('#retry').focus();
}
$('#retry').addEventListener('click', start);
$('#caught-menu').addEventListener('click', showMenu);
function finish() {
  running = false; keys.clear();
  if (document.pointerLockElement === view) document.exitPointerLock();
  loadPoem();
  win.hidden = false;
  $('#again').focus();
}
$('#start').addEventListener('click', start);
$('#again').addEventListener('click', start);
$('#back').addEventListener('click', showMenu);
$('#win-menu').addEventListener('click', showMenu);

const fullButton = $('#btn-full');
const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;
fullButton.hidden = !(document.fullscreenEnabled || document.webkitFullscreenEnabled);
fullButton.addEventListener('click', () => {
  const root = document.documentElement;
  const request = fullscreenElement()
    ? (document.exitFullscreen || document.webkitExitFullscreen).call(document)
    : (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
  if (request && request.catch) request.catch(() => {});
});
for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, () => {
  const on = !!fullscreenElement(), label = on ? 'Volledig scherm verlaten' : 'Volledig scherm';
  fullButton.setAttribute('aria-pressed', on);
  fullButton.setAttribute('aria-label', label);
  fullButton.title = label;
});

function resize() {
  const scale = Math.min(1, 800 / innerWidth);
  view.width = Math.max(1, Math.round(innerWidth * scale));
  view.height = Math.max(1, Math.round(innerHeight * scale));
  frameBuffer = null;
}
addEventListener('resize', resize);
addEventListener('keydown', event => {
  if (!running) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code)) {
    keys.add(event.code); event.preventDefault();
  }
});
addEventListener('keyup', event => keys.delete(event.code));
addEventListener('blur', () => { keys.clear(); touchMove = { x: 0, y: 0 }; });
view.addEventListener('click', () => {
  if (running && !matchMedia('(pointer: coarse)').matches && view.requestPointerLock) {
    const request = view.requestPointerLock();
    if (request && request.catch) request.catch(() => { $('#mouse-hint').textContent = 'Muis niet beschikbaar; gebruik de pijltjestoetsen om rond te kijken.'; });
  }
});
document.addEventListener('pointerlockchange', () => {
  $('#mouse-hint').hidden = document.pointerLockElement === view;
});
addEventListener('mousemove', event => {
  if (running && document.pointerLockElement === view) { lookX += event.movementX; lookY += event.movementY; }
});

function bindTouch(zone, moving) {
  let id = null, originX = 0, originY = 0, previousX = 0, previousY = 0, stick;
  zone.addEventListener('pointerdown', event => {
    if (!running || id !== null) return;
    id = event.pointerId; zone.setPointerCapture(id);
    originX = previousX = event.clientX; originY = previousY = event.clientY;
    if (moving) {
      stick = document.createElement('div'); stick.className = 'stick'; stick.innerHTML = '<b></b>';
      stick.style.left = `${originX}px`; stick.style.top = `${originY}px`; game.appendChild(stick);
    }
  });
  zone.addEventListener('pointermove', event => {
    if (event.pointerId !== id) return;
    if (moving) {
      const dx = event.clientX - originX, dy = event.clientY - originY;
      const length = Math.hypot(dx, dy), scale = length ? Math.min(1, length / 55) / length : 0;
      touchMove = { x: dx * scale, y: dy * scale };
      stick.firstElementChild.style.transform = `translate(${touchMove.x * 55}px, ${touchMove.y * 55}px)`;
    } else {
      lookX += (event.clientX - previousX) * 1.6; lookY += (event.clientY - previousY) * 1.6;
      previousX = event.clientX; previousY = event.clientY;
    }
  });
  const end = event => {
    if (event.pointerId !== id) return;
    id = null;
    if (stick) { stick.remove(); stick = null; }
    if (moving) touchMove = { x: 0, y: 0 };
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);
}
bindTouch($('#touch-left'), true);
bindTouch($('#touch-right'), false);

function blocked(x, y) {
  const radius = .18;
  return [[-radius, -radius], [radius, -radius], [-radius, radius], [radius, radius]].some(([dx, dy]) => {
    const tx = Math.floor(x + dx), ty = Math.floor(y + dy);
    return tx < 0 || ty < 0 || tx >= size || ty >= size || maze[ty][tx] === 1;
  });
}
function update(dt) {
  player.yaw += lookX * .0032 + ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * 2.2 * dt;
  player.pitch = Math.max(-.42, Math.min(.42, player.pitch - lookY * .0032 + ((keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0)) * 1.4 * dt));
  lookX = 0; lookY = 0;
  let forward = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) - touchMove.y;
  let strafe = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + touchMove.x;
  const length = Math.hypot(forward, strafe);
  if (length > 1) { forward /= length; strafe /= length; }
  const dx = (Math.cos(player.yaw) * forward - Math.sin(player.yaw) * strafe) * PLAYER_SPEED * dt;
  const dy = (Math.sin(player.yaw) * forward + Math.cos(player.yaw) * strafe) * PLAYER_SPEED * dt;
  if (!blocked(player.x + dx, player.y)) player.x += dx;
  if (!blocked(player.x, player.y + dy)) player.y += dy;
  if (Math.abs(Math.floor(player.x) - exit.x) + Math.abs(Math.floor(player.y) - exit.y) === 1) { finish(); return; }
  updatePiet(dt);
}

function updatePiet(dt) {
  const px = Math.floor(player.x), py = Math.floor(player.y);
  const cx = Math.floor(piet.x), cy = Math.floor(piet.y);
  const toPlayer = distanceMap(px, py);
  piet.gap = toPlayer[cy][cx] < 0 ? 99 : toPlayer[cy][cx];
  updateDanger();
  if (piet.wake > 0) { piet.wake = Math.max(0, piet.wake - dt); return; }
  if (!piet.target || Math.hypot(piet.target.x - piet.x, piet.target.y - piet.y) < .06) {
    if (cx === px && cy === py) piet.target = { x: player.x, y: player.y };
    else {
      let best = null, bestDistance = toPlayer[cy][cx];
      for (const [ddx, ddy] of dirs) {
        const d = toPlayer[cy + ddy]?.[cx + ddx];
        if (d >= 0 && d < bestDistance) { best = [cx + ddx, cy + ddy]; bestDistance = d; }
      }
      piet.target = best ? { x: best[0] + .5, y: best[1] + .5 } : null;
    }
  } else if (cx === px && cy === py) piet.target = { x: player.x, y: player.y };
  if (piet.target) {
    const ddx = piet.target.x - piet.x, ddy = piet.target.y - piet.y, length = Math.hypot(ddx, ddy) || 1;
    const step = Math.min(length, PIET_SPEED * dt);
    piet.x += ddx / length * step; piet.y += ddy / length * step; piet.walk += step * 5;
  }
  if (Math.hypot(piet.x - player.x, piet.y - player.y) < CATCH_DISTANCE) caught();
}

function updateDanger() {
  const chip = $('#piet-chip'), text = $('#piet-text'), danger = $('#danger');
  let level = '', message = 'Piet zoekt je';
  if (piet.wake > 0) { message = `Piet wakker over ${Math.ceil(piet.wake)}s`; level = 'warn'; }
  else if (piet.gap <= 2) { message = 'Hij is vlakbij!'; level = 'alert'; }
  else if (piet.gap <= 5) { message = 'Voetstappen in de buurt…'; level = 'warn'; }
  chip.className = `chip ${level}`; text.textContent = message;
  danger.className = `danger ${piet.wake > 0 ? '' : piet.gap <= 2 ? 'close' : piet.gap <= 5 ? 'near' : ''}`;
}

function renderFlats(w, h, horizon, dirX, dirY, planeX, planeY) {
  if (!frameBuffer) frameBuffer = ctx.createImageData(w, h);
  const data = frameBuffer.data, mask = flatSize - 1;
  for (let y = 0; y < h; y++) {
    const offset = y - horizon, isFloor = offset > 0;
    const pixels = isFloor ? floorPixels : ceilingPixels;
    const row = y * w * 4;
    if (!pixels || Math.abs(offset) < .5) {
      for (let x = 0; x < w; x++) { const i = row + x * 4; data[i] = 40; data[i + 1] = 24; data[i + 2] = 30; data[i + 3] = 255; }
      continue;
    }
    const distance = h / (2 * Math.abs(offset));
    const shade = Math.max(.12, 1 - distance * .13);
    const scale = isFloor ? .5 : 1;
    const stepX = distance * 2 * planeX / w, stepY = distance * 2 * planeY / w;
    let wx = player.x + distance * (dirX - planeX), wy = player.y + distance * (dirY - planeY);
    for (let x = 0; x < w; x++, wx += stepX, wy += stepY) {
      const tx = Math.floor((wx * scale - Math.floor(wx * scale)) * flatSize) & mask;
      const ty = Math.floor((wy * scale - Math.floor(wy * scale)) * flatSize) & mask;
      const s = (ty * flatSize + tx) * 4, i = row + x * 4;
      data[i] = pixels[s] * shade; data[i + 1] = pixels[s + 1] * shade; data[i + 2] = pixels[s + 2] * shade; data[i + 3] = 255;
    }
  }
  ctx.putImageData(frameBuffer, 0, 0);
}

function render() {
  const w = view.width, h = view.height, horizon = h / 2 + player.pitch * h;
  const dirX = Math.cos(player.yaw), dirY = Math.sin(player.yaw), planeX = -dirY * .66, planeY = dirX * .66;
  renderFlats(w, h, horizon, dirX, dirY, planeX, planeY);
  if (!wallTextures.length) return;
  const depths = new Float32Array(Math.ceil(w / 2));
  for (let column = 0; column < w; column += 2) {
    const cameraX = 2 * column / w - 1, rayX = dirX + planeX * cameraX, rayY = dirY + planeY * cameraX;
    let mapX = Math.floor(player.x), mapY = Math.floor(player.y);
    const deltaX = Math.abs(1 / rayX), deltaY = Math.abs(1 / rayY);
    const stepX = rayX < 0 ? -1 : 1, stepY = rayY < 0 ? -1 : 1;
    let sideX = (rayX < 0 ? player.x - mapX : mapX + 1 - player.x) * deltaX;
    let sideY = (rayY < 0 ? player.y - mapY : mapY + 1 - player.y) * deltaY;
    let side = 0;
    while (mapX >= 0 && mapY >= 0 && mapX < size && mapY < size && maze[mapY][mapX] === 0) {
      if (sideX < sideY) { sideX += deltaX; mapX += stepX; side = 0; }
      else { sideY += deltaY; mapY += stepY; side = 1; }
    }
    const distance = Math.max(.01, side === 0 ? sideX - deltaX : sideY - deltaY);
    let hit = side === 0 ? player.y + distance * rayY : player.x + distance * rayX;
    hit -= Math.floor(hit);
    if ((side === 0 && rayX < 0) || (side === 1 && rayY > 0)) hit = 1 - hit;
    const face = side === 0 ? (rayX > 0 ? 0 : 1) : (rayY > 0 ? 2 : 3);
    const hash = Math.abs(mapX * 41 + mapY * 73 + face * 131);
    const texture = mapX === exit.x && mapY === exit.y ? door :
      wallTextures[hash % 5 === 0 || wallTextures.length < 2 ? 0 : 1 + hash % (wallTextures.length - 1)];
    const height = h / distance, top = horizon - height / 2;
    depths[column / 2] = distance;
    ctx.drawImage(texture, Math.min(textureSize - 1, Math.floor(hit * textureSize)), 0, 1, textureSize, column, top, 2, height);
    ctx.fillStyle = `rgba(20, 9, 16, ${Math.min(.78, distance * .085 + side * .1)})`;
    ctx.fillRect(column, top, 2, height);
  }
  renderPiet(w, h, horizon, dirX, dirY, planeX, planeY, depths);
  renderMap();
}
function renderPiet(w, h, horizon, dirX, dirY, planeX, planeY, depths) {
  if (!art.piet) return;
  const dx = piet.x - player.x, dy = piet.y - player.y;
  const depth = dx * dirX + dy * dirY;
  if (depth < .15) return;
  const screenX = (w / 2) * (1 + (dx * planeX + dy * planeY) / (.4356 * depth));
  const spriteH = h / depth * .92, spriteW = spriteH * art.piet.width / art.piet.height;
  const bob = piet.wake > 0 ? 0 : Math.abs(Math.sin(piet.walk)) * .04 * h / depth;
  const top = horizon + h / (2 * depth) - spriteH - bob;
  const first = Math.max(0, Math.floor(screenX - spriteW / 2)), last = Math.min(w - 1, Math.ceil(screenX + spriteW / 2));
  for (let column = first - first % 2; column <= last; column += 2) {
    if (depths[column / 2] < depth) continue;
    const u = Math.min(art.piet.width - 1, Math.max(0, Math.floor((column - (screenX - spriteW / 2)) / spriteW * art.piet.width)));
    ctx.drawImage(art.piet, u, 0, Math.max(1, art.piet.width / spriteW * 2), art.piet.height, column, top, 2, spriteH);
  }
}
function renderMap() {
  const unit = mapCanvas.width / size;
  mapCtx.fillStyle = '#351b22'; mapCtx.fillRect(0, 0, mapCanvas.width, mapCanvas.height);
  mapCtx.fillStyle = '#f1d4a0';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!maze[y][x]) mapCtx.fillRect(x * unit, y * unit, unit + .5, unit + .5);
  }
  mapCtx.fillStyle = '#edb839'; mapCtx.fillRect(exit.x * unit, exit.y * unit, unit, unit);
  mapCtx.fillStyle = '#ff5d5d'; mapCtx.beginPath(); mapCtx.arc(piet.x * unit, piet.y * unit, unit * .38, 0, Math.PI * 2); mapCtx.fill();
  mapCtx.fillStyle = '#b01335'; mapCtx.beginPath(); mapCtx.arc(player.x * unit, player.y * unit, unit * .38, 0, Math.PI * 2); mapCtx.fill();
  mapCtx.strokeStyle = '#b01335'; mapCtx.lineWidth = 2; mapCtx.beginPath(); mapCtx.moveTo(player.x * unit, player.y * unit);
  mapCtx.lineTo((player.x + Math.cos(player.yaw) * .8) * unit, (player.y + Math.sin(player.yaw) * .8) * unit); mapCtx.stroke();
}
function loop(time) {
  if (!running) return;
  const dt = lastTime ? Math.min((time - lastTime) / 1000, .05) : 0;
  lastTime = time; update(dt); render();
  if (running) frame = requestAnimationFrame(loop);
}
