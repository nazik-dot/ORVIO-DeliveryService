const http = require('http'), fs = require('fs'), path = require('path');
const API = process.env.API || 'http://127.0.0.1:8080', PORT = process.env.PORT || 3000;
const FILE = path.join(__dirname, 'data.json'), PUB = path.join(__dirname, 'web');
let db = { users: {}, sessions: {}, picked: {}, created: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
const save = () => fs.writeFileSync(FILE, JSON.stringify(db));
const ROLES = ['customer', 'courier'];

const CAN = { courier: ['catalog', 'search', 'pick'], customer: ['add', 'couriers'] };

const send = (res, code, obj, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...h }); res.end(code === 204 ? '' : JSON.stringify(obj)); };
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c[0]));
const body = req => new Promise(r => { let s = ''; req.on('data', c => { s += c; if (s.length > 1e6) req.destroy(); }); req.on('end', () => { try { r(JSON.parse(s || '{}')); } catch { r({}); } }); });
async function call(method, url, data, sid) {
  const r = await fetch(API + url, { method, headers: { 'Content-Type': 'application/json', ...(sid ? { Cookie: 'session_id=' + sid } : {}) }, body: data ? JSON.stringify(data) : undefined });
  let d = null; try { d = await r.json(); } catch {}
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).join(';');
  return { status: r.status, data: d, sid: (sc.match(/session_id=([^;]+)/) || [])[1] };
}
const pub = u => ({ username: u.username, role: u.role, avatar: u.avatar || null, since: u.since });
const stats = n => ({ taken: Object.values(db.picked).filter(v => v === n).length, created: (db.created[n] || []).length });
const mark = o => ({ ...o, picked_up: !!db.picked[o.id], courier: typeof db.picked[o.id] === 'string' ? db.picked[o.id] : null });

async function route(req, res, url) {
  const p = url.pathname.replace(/^\/api/, ''), m = req.method, sid = cookies(req).session_id;
  const pass = (r, f) => send(res, r.status, r.status < 400 ? (f ? f(r.data) : r.data) : { detail: r.data?.detail || 'Помилка' });

  if (m === 'POST' && p === '/auth/register') {
    const b = await body(req); const role = ROLES.includes(b.role) ? b.role : null;
    if (!b.username?.trim() || !b.password || !role) return send(res, 422, { detail: 'Заповніть усі поля' });
    const r = await call('POST', '/register', { username: b.username.trim(), password: b.password, role });
    if (r.status === 201) { db.users[b.username.trim()] = { username: b.username.trim(), role, since: new Date().toISOString() }; save(); }
    return pass(r, d => d);
  }
  if (m === 'POST' && p === '/auth/login') {
    const b = await body(req), name = (b.username || '').trim(), known = db.users[name];
    const role = known?.role || (ROLES.includes(b.role) ? b.role : 'customer');
    const r = await call('POST', '/login', { username: name, password: b.password || '', role });
    if (r.status !== 200 || !r.sid) return send(res, r.status === 200 ? 502 : r.status, { detail: r.data?.detail || 'Помилка входу' });
    if (!known) db.users[name] = { username: name, role: null, since: new Date().toISOString() };
    db.sessions[r.sid] = name; save();
    return send(res, 200, { logged_in: true, needs_role: !db.users[name].role }, { 'Set-Cookie': `session_id=${r.sid}; HttpOnly; Path=/; SameSite=Lax` });
  }
  if (m === 'POST' && p === '/auth/logout') {
    if (sid) { await call('POST', '/logout', null, sid).catch(() => {}); delete db.sessions[sid]; save(); }
    return send(res, 200, { logged_out: true }, { 'Set-Cookie': 'session_id=; Max-Age=0; Path=/' });
  }
  // --- далі потрібна авторизація
  const u = db.users[db.sessions[sid]];
  if (!u) return send(res, 401, { detail: 'Увійдіть, щоб продовжити' });
  const need = k => { if (!CAN[u.role]?.includes(k)) { send(res, 403, { detail: 'Ця дія недоступна для вашої ролі' }); return false; } return true; };

  if (m === 'GET' && p === '/me') return send(res, 200, { ...pub(u), ...stats(u.username), needs_role: !u.role });
  if (m === 'POST' && p === '/me/role') {
    const b = await body(req); if (u.role || !ROLES.includes(b.role)) return send(res, 400, { detail: 'Роль уже встановлена' });
    u.role = b.role; save(); return send(res, 200, pub(u));
  }
  if (m === 'POST' && p === '/me/avatar') {
    const b = await body(req);
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.image || '') || b.image.length > 400000) return send(res, 422, { detail: 'Невірне або завелике зображення' });
    u.avatar = b.image; save(); return send(res, 200, pub(u));
  }
  if (!u.role) return send(res, 403, { detail: 'Оберіть роль' });

  if (m === 'GET' && p === '/orders') { if (!need('catalog')) return; const r = await call('GET', '/orders'); return pass(r, d => d.map(mark)); }
  let g;
  if (m === 'GET' && (g = p.match(/^\/orders\/city\/(.+)$/))) { if (!need('search')) return; const r = await call('GET', '/orders/city/' + encodeURIComponent(decodeURIComponent(g[1]))); return pass(r, d => d.map(mark)); }
  if (m === 'POST' && p === '/orders') {
    if (!need('add')) return; const b = await body(req);
    const o = { category: String(b.category || '').trim(), city: String(b.city || '').trim(), location_from: String(b.location_from || '').trim(), location_to: String(b.location_to || '').trim(), delivery_fee: parseInt(b.delivery_fee, 10), comment: String(b.comment || '') };
    if (!o.category || !o.city || !o.location_from || !o.location_to || !(o.delivery_fee >= 0)) return send(res, 422, { detail: 'Перевірте поля замовлення' });
    const r = await call('POST', '/add_order', o, sid);
    if (r.status === 200 && r.data?.id) { (db.created[u.username] ||= []).push(r.data.id); save(); }
    return pass(r);
  }
  if (m === 'PUT' && (g = p.match(/^\/orders\/(\d+)\/pick$/))) {
    if (!need('pick')) return; const r = await call('PUT', '/pick_up_order?order_id=' + g[1], null, sid);
    if (r.status === 200) { db.picked[g[1]] = u.username; save(); }
    else if (r.status === 401 && /already picked/i.test(r.data?.detail || '')) { db.picked[g[1]] ??= true; save(); }
    return pass(r, mark);
  }
  if (m === 'GET' && p === '/couriers') {
    if (!need('couriers')) return;
    return send(res, 200, Object.values(db.users).filter(x => x.role === 'courier').map(x => ({ ...pub(x), taken: stats(x.username).taken })));
  }
  if (m === 'GET' && (g = p.match(/^\/couriers\/(.+)$/))) {
    if (!need('couriers')) return; const c = db.users[decodeURIComponent(g[1])];
    if (!c || c.role !== 'courier') return send(res, 404, { detail: 'Кур\'єра не знайдено' });
    return send(res, 200, { ...pub(c), ...stats(c.username), orders: Object.entries(db.picked).filter(([, v]) => v === c.username).map(([k]) => +k) });
  }
  send(res, 404, { detail: 'Not Found' });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await route(req, res, url);
    const f = path.join(PUB, url.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(url.pathname)));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  } catch (e) {
    console.error(e.message); if (!res.headersSent) send(res, 502, { detail: `FastAPI недоступний (${API}). Запущено api.py?` });
  }
}).listen(PORT, () => console.log(`ORVIO web: http://localhost:${PORT}  →  API ${API}`));
