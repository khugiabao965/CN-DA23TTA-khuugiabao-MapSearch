// Kiểm thử giao diện TC01–TC31 (docs/kiem-thu.md) trên trình duyệt thật và đo thời gian phản hồi.
// Chạy: npm run test:ui -- chrome   hoặc   npm run test:ui -- msedge
// Dùng CSDL tạm, không đụng tới data/ban-do.db. Kết quả ghi vào docs/ket-qua/.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { openDatabase } from '../server/db.js';
import { seedDatabase } from '../server/seed.js';

const channel = process.argv[2] ?? 'chrome';
const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = path.join(root, 'docs', 'ket-qua');
const PORT = channel === 'msedge' ? 3112 : 3111;
const URL_APP = `http://localhost:${PORT}/`;
const HERE = { latitude: 10.25002, longitude: 105.96248, accuracy: 30 };

const tmp = mkdtempSync(path.join(os.tmpdir(), 'ban-do-ui-'));
const dbFile = path.join(tmp, 'test.db');
const db = openDatabase(dbFile);
const { password: demoPassword } = await seedDatabase(db);
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: root, env: { ...process.env, PORT, HOST: '127.0.0.1', DB_FILE: dbFile, NODE_ENV: 'development' }, stdio: 'inherit'
});
for (let i = 0; ; i++) {
  try { await fetch(`http://127.0.0.1:${PORT}/`); break; } catch (e) { if (i > 50) throw e; await sleep(100); }
}

const browser = await chromium.launch({ channel });
const results = [];
const nominatimAt = new Map(); // mỗi trang: thời điểm gửi các yêu cầu Nominatim
let lastNominatim = 0;

function assert(ok, message) { if (!ok) throw new Error(message); }

async function newPage({ geo = true, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, geolocation: HERE, locale: 'vi-VN', ...options });
  // Danh sách rỗng: mọi quyền không nêu tên đều bị từ chối
  await context.grantPermissions(geo ? ['geolocation'] : []);
  const page = await context.newPage();
  nominatimAt.set(page, []);
  page.on('request', (r) => {
    if (!r.url().startsWith('https://nominatim')) return;
    lastNominatim = Date.now();
    nominatimAt.get(page).push(lastNominatim);
  });
  page.on('dialog', (d) => { page.sawDialog = true; d.dismiss(); });
  return page;
}
async function open(options) {
  const page = await newPage(options);
  await page.goto(URL_APP);
  await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length > 0);
  return page;
}
// Giữ giới hạn 1 yêu cầu mỗi giây của Nominatim cả khi chuyển sang trang khác
const waitTurn = async () => { const wait = lastNominatim + 1300 - Date.now(); if (wait > 0) await sleep(wait); };

async function search(page, q) {
  await waitTurn();
  await page.fill('#search-input', q);
  await page.press('#search-input', 'Enter');
  await page.waitForSelector('.result-item', { timeout: 15000 });
}
async function openResult(page, i = 0) {
  await page.locator('.result-item').nth(i).click();
  await page.waitForSelector('.leaflet-popup .fav-btn');
  await sleep(2500); // chờ bản đồ bay tới nơi
}
async function login(page, username, password, register = false) {
  await page.click('#account-btn');
  if (register) await page.click('#auth-switch');
  await page.fill('#auth-username', username);
  await page.fill('#auth-password', password);
  await page.click('#auth-submit');
}
const loggedIn = (page, name) => page.waitForFunction((n) => document.getElementById('account-label').textContent === n, name);
const toast = (page, text) => page.waitForSelector(`.gm-toast:has-text("${text}")`);
const count = (page) => page.evaluate(() => Number(document.getElementById('fav-count').textContent));
const clickMap = async (page, x, y) => page.mouse.click(x, y);
const row = (page, name) => page.locator('#users-body tr', { has: page.locator('td:first-child', { hasText: new RegExp(`^${name.replace('.', '\\.')}$`) }) });

async function tc(id, run) {
  const started = Date.now();
  try {
    const note = await run();
    results.push({ id, result: 'Đạt', note: note ?? '', ms: Date.now() - started });
  } catch (error) {
    results.push({ id, result: 'Lỗi', note: String(error.message).split('\n')[0], ms: Date.now() - started });
  }
  const r = results.at(-1);
  console.log(`${channel} ${r.id} ${r.result} ${r.note}`);
}

// Trang mẫu cho hai địa điểm trùng tọa độ: thay phản hồi Nominatim bằng dữ liệu cố định
const mockPlaces = (page, places) => page.route('https://nominatim.openstreetmap.org/search*', (route) =>
  route.fulfill({ json: places, headers: { 'access-control-allow-origin': '*' } }));

// ---------- Khách ----------
const guest = await open();
await tc('TC01', async () => {
  const before = await guest.evaluate(() => ({ c: map.getCenter(), z: map.getZoom() }));
  assert(Math.abs(before.c.lat - 10.2537) < 0.01 && before.z === 13, 'sai vị trí ban đầu');
  await guest.mouse.move(800, 400); await guest.mouse.down();
  await guest.mouse.move(650, 300, { steps: 8 }); await guest.mouse.up(); await sleep(600);
  const moved = await guest.evaluate(() => map.getCenter());
  assert(Math.abs(moved.lng - before.c.lng) > 0.005, 'kéo không đổi tâm');
  await guest.click('.leaflet-control-zoom-in'); await sleep(600);
  assert(await guest.evaluate(() => map.getZoom()) > 13, 'nút phóng to không chạy');
});
await tc('TC02', async () => {
  await search(guest, 'bệnh viện Vĩnh Long');
  const n = await guest.locator('.result-item').count();
  assert(n > 0 && n === await guest.locator('.gm-pin').count(), 'số ghim khác số kết quả');
  return `${n} kết quả`;
});
await tc('TC03', async () => {
  await openResult(guest);
  assert(Math.abs(await guest.evaluate(() => map.getZoom()) - 17) < 0.01, 'không bay tới mức 17');
});
await tc('TC09', async () => {
  await guest.click('.leaflet-popup .fav-btn');
  assert(await guest.textContent('.leaflet-popup .fav-btn') === 'Đã lưu', 'nút không đổi');
  await guest.reload(); await guest.waitForSelector('#favorites-list .fav-remove', { state: 'attached' });
  assert(await count(guest) === 1, 'mất sau khi tải lại');
});
await tc('TC10', async () => {
  await guest.click('[data-tab=favorites]'); await guest.click('.fav-remove');
  assert(await count(guest) === 0 && await guest.evaluate(() => favLayer.getLayers().length) === 0, 'chưa xóa hết');
});
await tc('TC04', async () => {
  const view = await guest.evaluate(() => { const b = map.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; });
  await waitTurn();
  await guest.click('.gm-chip[data-type="bệnh viện"]');
  await guest.waitForSelector('.result-item');
  const pts = await guest.evaluate(() => markersLayer.getLayers().map((m) => m.getLatLng()));
  assert(pts.every((p) => p.lng >= view[0] && p.lat >= view[1] && p.lng <= view[2] && p.lat <= view[3]), 'có kết quả ngoài khung nhìn');
  return `${pts.length} kết quả`;
});
await tc('TC05', async () => {
  await waitTurn();
  await guest.click('#clear-btn');
  await clickMap(guest, 900, 420);
  await guest.waitForSelector('.leaflet-popup:has-text("Tọa độ")', { timeout: 15000 });
  assert((await guest.textContent('.leaflet-popup')).includes('Địa chỉ:'), 'không có địa chỉ');
});
await tc('TC31', async () => {
  const requests = nominatimAt.get(guest).length;
  await sleep(500);
  await clickMap(guest, 1000, 550); await sleep(700);
  assert(await guest.locator('.leaflet-popup').count() === 0, 'bấm khi có popup không đóng popup');
  assert(nominatimAt.get(guest).length === requests, 'bấm đóng popup lại tra địa chỉ');
  const z = await guest.evaluate(() => map.getZoom());
  await guest.mouse.dblclick(900, 420); await sleep(900);
  assert(await guest.evaluate(() => map.getZoom()) > z, 'bấm đúp không phóng to');
  assert(nominatimAt.get(guest).length === requests, 'bấm đúp lại thả ghim');
  await guest.mouse.move(800, 400);
  for (let i = 0; i < 40; i++) { await guest.mouse.wheel(0, 600); await sleep(60); }
  await sleep(800);
  for (const [dx, dy] of [[500, 0], [500, 0], [0, 250], [0, 250]]) {
    await guest.mouse.move(700, 350); await guest.mouse.down();
    await guest.mouse.move(700 + dx, 350 + dy, { steps: 6 }); await guest.mouse.up(); await sleep(500);
  }
  const w = await guest.evaluate(() => {
    const b = map.getBounds();
    return { z: map.getZoom(), min: map.getMinZoom(), west: b.getWest(), east: b.getEast(), north: b.getNorth() };
  });
  assert(Math.abs(w.z - w.min) < 0.01, 'không về mức nhỏ nhất');
  assert(w.west >= -180.5 && w.east <= 180.5 && w.north <= 85.5, 'kéo được ra ngoài mép bản đồ');
});
await guest.context().close();

const quick = await open();
await tc('TC06', async () => {
  await waitTurn();
  await clickMap(quick, 800, 300); await sleep(450);   // lần 1 đã gửi yêu cầu, popup đang chờ
  await clickMap(quick, 1000, 300); await sleep(50);   // đóng popup của lần 1
  await clickMap(quick, 1000, 500); await sleep(450);  // lần 2
  await clickMap(quick, 1100, 620); await sleep(50);
  const last = await quick.evaluate(() => map.containerPointToLatLng([700, 560]));
  await clickMap(quick, 700, 560);                     // lần 3
  await quick.waitForSelector('.leaflet-popup:has-text("Tọa độ")', { timeout: 15000 });
  await sleep(3000);
  const text = await quick.textContent('.leaflet-popup');
  assert(text.includes(`${last.lat.toFixed(5)}, ${last.lng.toFixed(5)}`), 'popup không phải của điểm cuối');
  assert(await quick.locator('.gm-pin').count() === 1, 'còn nhiều ghim');
  const at = nominatimAt.get(quick);
  const gaps = at.slice(1).map((t, i) => t - at[i]);
  assert(gaps.every((g) => g >= 1000), `khoảng cách yêu cầu ${gaps} ms`);
  return `${at.length} yêu cầu, cách nhau ${gaps.join(', ') || '-'} ms`;
});
await quick.context().close();

const geo = await open();
await tc('TC07', async () => {
  await geo.click('#locate-btn');
  await geo.waitForSelector('.leaflet-popup:has-text("Bạn đang ở đây")');
  const s = await geo.evaluate(() => ({ u: userMarker.getLatLng(), r: accuracyCircle.getRadius() }));
  assert(Math.abs(s.u.lat - HERE.latitude) < 1e-4 && s.r === 30, 'sai vị trí hoặc sai số');
  await sleep(2000);
});
await tc('TC28', async () => {
  await search(geo, 'Bệnh viện Đa khoa Vĩnh Long'); await openResult(geo);
  await geo.click('.route-btn');
  await geo.waitForSelector('#route-info:has-text("Ô tô")', { timeout: 20000 });
  assert(await geo.evaluate(() => routeLayer !== null), 'không vẽ đường');
  return (await geo.textContent('#route-text')).trim();
});
await tc('TC29', async () => {
  await geo.click('#route-clear');
  assert(await geo.evaluate(() => routeLayer === null && routeInfo.classList.contains('d-none')), 'còn đường đi');
});
await geo.context().close();

const denied = await open({ geo: false });
await tc('TC08', async () => { await denied.click('#locate-btn'); await toast(denied, 'Bạn đã chặn quyền truy cập vị trí'); });
await tc('TC30', async () => {
  await search(denied, 'Chợ Vĩnh Long'); await openResult(denied); await sleep(2000);
  await denied.click('.route-btn'); await toast(denied, 'Bạn đã chặn quyền truy cập vị trí');
  assert(await denied.evaluate(() => routeLayer === null), 'vẫn vẽ đường');
});
await denied.context().close();

// ---------- Tài khoản ----------
const user = await open();
const PASS = 'mat-khau-thu-1', PASS2 = 'mat-khau-thu-2';
await tc('TC12', async () => {
  await user.click('#account-btn'); await user.click('#auth-switch');
  await user.fill('#auth-username', 'kiem.thu');
  await user.locator('#auth-password').pressSequentially('1234567');
  await user.click('#auth-submit'); await sleep(400);
  const native = await user.evaluate(() => authPassword.validationMessage);
  assert(native && await user.evaluate(() => authDialog.open && currentUser === null), 'nhận mật khẩu 7 ký tự');
  await user.fill('#auth-username', 'demo.an'); await user.fill('#auth-password', PASS);
  await user.click('#auth-submit'); await user.waitForSelector('#auth-error:not(.d-none)');
  const dup = await user.textContent('#auth-error');
  await user.click('#auth-dialog [data-close-dialog]');
  return `7 ký tự: trình duyệt báo “${native}”; trùng tên: “${dup}”`;
});
await tc('TC11', async () => { await login(user, 'kiem.thu', PASS, true); await loggedIn(user, 'kiem.thu'); });
await tc('TC16', async () => {
  await user.click('#account-btn'); await user.click('#logout-btn'); await loggedIn(user, 'Đăng nhập');
  assert(await user.evaluate(() => currentUser === null), 'còn phiên');
});
const same = (name, id) => ({ place_id: id, lat: '10.25100', lon: '105.97100', name, display_name: `${name}, Vĩnh Long`, type: 'shop' });
await tc('TC27', async () => {
  await mockPlaces(user, [same('Cửa hàng A', 1), same('Cửa hàng B', 2)]);
  await search(user, 'cửa hàng');
  for (const i of [0, 1]) {
    await openResult(user, i);
    await user.evaluate(() => document.querySelector('.leaflet-popup .fav-btn').click());
  }
  assert(await count(user) === 2, 'không lưu riêng hai địa điểm');
  await user.evaluate(() => document.querySelector('.leaflet-popup .fav-btn').click());
  const left = await user.evaluate(() => favorites.map((f) => f.name));
  assert(left.length === 1 && left[0] === 'Cửa hàng A', `còn lại ${left}`);
  await user.evaluate(() => document.querySelector('.leaflet-popup .fav-btn').click());
  return 'phản hồi Nominatim được thay bằng dữ liệu cố định';
});
await tc('TC13', async () => {
  await login(user, 'kiem.thu', PASS); await toast(user, 'Đã chuyển 2 địa điểm');
  await user.waitForFunction(() => favorites.length === 2);
  assert(await user.evaluate(() => localStorage.getItem('map_favorites')) === null, 'chưa dọn trên trình duyệt');
  assert(db.prepare("SELECT COUNT(*) n FROM favorites f JOIN users u ON u.id = f.user_id WHERE username = 'kiem.thu'").get().n === 2, 'không có trong CSDL');
});
await tc('TC14', async () => {
  const other = await open(); await login(other, 'kiem.thu', PASS); await loggedIn(other, 'kiem.thu');
  await other.waitForFunction(() => favorites.length === 2); await other.context().close();
  return 'phiên trình duyệt thứ hai, tách biệt cookie và localStorage';
});
await tc('TC15', async () => {
  await user.click('#account-btn');
  await user.fill('#current-password', 'sai-mat-khau'); await user.fill('#new-password', PASS2);
  await user.click('#password-form button[type=submit]'); await user.waitForSelector('#password-error:not(.d-none)');
  await user.fill('#current-password', PASS); await user.fill('#new-password', PASS2);
  await user.click('#password-form button[type=submit]'); await toast(user, 'Đã đổi mật khẩu');
  await user.click('#logout-btn'); await loggedIn(user, 'Đăng nhập');
  await login(user, 'kiem.thu', PASS); await user.waitForSelector('#auth-error:not(.d-none)');
  await user.fill('#auth-password', PASS2); await user.click('#auth-submit'); await loggedIn(user, 'kiem.thu');
});
await tc('TC17', async () => { await user.goto(URL_APP + 'admin.html'); await user.waitForURL(URL_APP); });

// ---------- Quản trị ----------
const XSS = '<img src=x onerror=alert(1)>';
await tc('TC25', async () => {
  await user.evaluate((name) => api('POST', '/api/favorites', { name, address: name, lat: 10.252, lon: 105.973 }), XSS);
  await user.reload(); await user.waitForFunction(() => favorites.length === 3);
  await user.click('[data-tab=favorites]');
  await user.locator('.fav-info', { hasText: '<img' }).click(); await sleep(1500);
  assert((await user.textContent('.leaflet-popup')).includes(XSS), 'tên không hiện thành văn bản');
  assert(!user.sawDialog && await user.locator('img[src="x"]').count() === 0, 'thẻ HTML được chèn vào trang');
});
const admin = await open({ deviceScaleFactor: 1.5 });
await login(admin, 'demo.admin', demoPassword); await loggedIn(admin, 'demo.admin');
const openAdmin = async () => { await admin.goto(URL_APP + 'admin.html'); await admin.waitForSelector('#admin-main:not(.d-none)'); };
await tc('TC18', async () => {
  await openAdmin();
  const s = await admin.evaluate(() => ['users', 'admins', 'locked', 'favorites'].map((k) => Number(document.getElementById('stat-' + k).textContent)));
  assert(s.join() === '5,1,1,10', `thống kê ${s}`);
  assert((await admin.textContent('#top-places li')).includes('Bệnh viện Đa khoa Vĩnh Long'), 'sai địa điểm đứng đầu');
  assert(!admin.sawDialog && await admin.locator('img[src="x"]').count() === 0, 'lỗi XSS ở trang quản trị');
});
await tc('TC23', async () => {
  await admin.fill('#users-search', 'binh');
  await admin.waitForFunction(() => document.querySelectorAll('#users-body tr').length === 1);
  assert(await row(admin, 'demo.binh').count() === 1, 'lọc sai');
  await admin.fill('#users-search', ''); await admin.waitForFunction(() => document.querySelectorAll('#users-body tr').length === 5);
});
const binh = await open();
await login(binh, 'demo.binh', demoPassword); await loggedIn(binh, 'demo.binh');
await tc('TC19', async () => {
  await row(admin, 'demo.binh').locator('[data-action=lock]').click();
  await row(admin, 'demo.binh').locator('text=Đã khóa').waitFor();
  await binh.reload(); await sleep(800);
  assert(await binh.textContent('#account-label') === 'Đăng nhập', 'phiên cũ còn dùng được');
  await login(binh, 'demo.binh', demoPassword); await binh.waitForSelector('#auth-error:not(.d-none)');
  await binh.click('#auth-dialog [data-close-dialog]');
  await row(admin, 'demo.binh').locator('[data-action=lock]').click();
  await row(admin, 'demo.binh').locator('text=Hoạt động').waitFor();
});
await tc('TC21', async () => {
  await row(admin, 'demo.binh').locator('[data-action=reset]').click();
  await admin.fill('#reset-password', 'mat-khau-tam'); await admin.click('#reset-form button[type=submit]');
  await toast(admin, 'Đã đặt lại mật khẩu');
  await login(binh, 'demo.binh', 'mat-khau-tam'); await loggedIn(binh, 'demo.binh');
});
await tc('TC20', async () => {
  await row(admin, 'demo.binh').locator('[data-action=role]').click(); await admin.click('#confirm-ok');
  await row(admin, 'demo.binh').locator('text=Hạ quyền').waitFor();
  await binh.goto(URL_APP + 'admin.html'); await binh.waitForSelector('#admin-main:not(.d-none)');
});
await tc('TC22', async () => {
  await row(admin, 'demo.binh').locator('[data-action=delete]').click(); await admin.click('#confirm-ok');
  await row(admin, 'demo.binh').waitFor({ state: 'detached' });
  assert(await admin.textContent('#favorites-total') === '8', 'yêu thích chưa xóa theo');
  assert(!(await admin.textContent('#favorites-body')).includes('demo.binh'), 'còn yêu thích của tài khoản');
});
await tc('TC26', async () => {
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const add = db.prepare("INSERT INTO users (username, password_hash, role, is_locked, created_at) VALUES (?, 'x', 'user', 0, ?)");
  for (let i = n; i < 21; i++) add.run(`them.${i}`, Date.now());
  await openAdmin(); await admin.click('#users-pager button:last-child');
  await admin.waitForFunction(() => document.getElementById('users-pager').textContent.includes('Trang 2/2'));
  assert(await admin.locator('#users-body tr').count() === 1, 'trang cuối không có đúng 1 người');
  await admin.locator('#users-body [data-action=delete]').click(); await admin.click('#confirm-ok');
  await admin.waitForFunction(() => document.getElementById('users-pager').textContent.includes('Trang 1/1'));
  assert(await admin.locator('#users-body tr').count() === 20, 'không lùi trang');
});
for (const p of [user, admin, binh]) await p.context().close();

await tc('TC24', async () => {
  const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const s = await phone.evaluate(() => ({
    over: document.documentElement.scrollWidth - innerWidth, collapsed: panel.classList.contains('collapsed'),
    bottom: innerHeight - panel.getBoundingClientRect().bottom, label: getComputedStyle(accountLabel).display
  }));
  assert(s.over <= 0 && s.collapsed && s.bottom < 40 && s.label === 'none', JSON.stringify(s));
  await waitTurn();
  await phone.fill('#search-input', 'chợ Vĩnh Long'); await phone.press('#search-input', 'Enter');
  await phone.waitForSelector('.result-item');
  assert(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tràn ngang sau khi tìm');
  await phone.context().close();
  return 'giả lập khung 390 × 844 và cảm ứng';
});

// ---------- Đo thời gian ----------
const perf = { dcl: [], load: [], requests: [], tiles: [], appBytes: [], search: [], reverse: [], login: [], favorites: [] };
for (let i = 0; i < 5; i++) {
  const page = await newPage();
  const reqs = [];
  page.on('requestfinished', (r) => reqs.push(r));
  await page.goto(URL_APP, { waitUntil: 'load' }); await page.waitForLoadState('networkidle');
  const t = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return [n.domContentLoadedEventEnd, n.loadEventEnd]; });
  perf.dcl.push(Math.round(t[0])); perf.load.push(Math.round(t[1]));
  perf.requests.push(reqs.length); perf.tiles.push(reqs.filter((r) => r.url().includes('tile.openstreetmap')).length);
  let bytes = 0;
  for (const r of reqs) if (r.url().startsWith(URL_APP)) bytes += (await r.sizes()).responseBodySize;
  perf.appBytes.push(bytes);
  await page.context().close();
}
const p = await open();
for (const q of ['bệnh viện Vĩnh Long', 'chợ Vĩnh Long', 'Đại học Trà Vinh', 'Văn Thánh Miếu', 'bưu điện Vĩnh Long']) {
  await p.fill('#search-input', q); await p.evaluate(() => { resultsList.innerHTML = ''; }); await waitTurn();
  const t0 = performance.now(); await p.press('#search-input', 'Enter');
  await p.waitForSelector('.result-item', { timeout: 15000 });
  perf.search.push({ q, ms: Math.round(performance.now() - t0), results: await p.locator('.result-item').count() });
}
await p.click('#clear-btn'); await p.evaluate(() => { map.closePopup(); map.setView(DEFAULT_CENTER, 15); }); await sleep(1500);
for (const [x, y] of [[800, 300], [950, 450], [1100, 350]]) {
  await p.evaluate(() => map.closePopup()); await sleep(400); await waitTurn();
  const t0 = performance.now(); await clickMap(p, x, y);
  await p.waitForSelector('.leaflet-popup:has-text("Tọa độ")', { timeout: 15000 });
  perf.reverse.push(Math.round(performance.now() - t0));
}
const timed = (n, url, method, body) => p.evaluate(async ([n, url, method, body]) => {
  const out = [];
  for (let i = 0; i < n; i++) { const t = performance.now(); await api(method, url, body); out.push(Math.round((performance.now() - t) * 10) / 10); }
  return out;
}, [n, url, method, body]);
perf.login = await timed(10, '/api/auth/login', 'POST', { username: 'demo.an', password: demoPassword });
perf.favorites = await timed(10, '/api/favorites', 'GET');

results.sort((a, b) => a.id.localeCompare(b.id));
const report = {
  time: new Date().toISOString(), browser: channel, version: browser.version(), node: process.version,
  os: `${os.version()} ${os.release()}`, passed: results.filter((r) => r.result === 'Đạt').length, total: results.length, results, perf
};
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, `giao-dien-${channel}.json`), JSON.stringify(report, null, 2) + '\n');
console.log(`${channel} ${report.version}: ${report.passed}/${report.total} ca đạt`);

await browser.close(); db.close();
server.kill(); await new Promise((r) => server.once('exit', r));
rmSync(tmp, { recursive: true, force: true });
process.exitCode = report.passed === report.total ? 0 : 1;
