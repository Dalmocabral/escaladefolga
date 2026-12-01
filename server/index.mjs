import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const DB_PATH = process.env.SQLITE_DB_PATH || join(__dirname, 'data', 'escala.sqlite');
const DIST_DIR = resolve(__dirname, '../dist');

mkdirSync(dirname(DB_PATH), { recursive: true });

export function createDatabase(dbPath = DB_PATH) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS employees (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      registration TEXT NOT NULL,
      role TEXT NOT NULL,
      shift_id TEXT NOT NULL,
      gender TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS employee_leaves (
      id TEXT PRIMARY KEY,
      employee_id TEXT NOT NULL,
      shift_id TEXT NOT NULL,
      role TEXT NOT NULL,
      type TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      observation TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS role_configs (
      id TEXT PRIMARY KEY,
      shift_id TEXT NOT NULL,
      role TEXT NOT NULL,
      settings TEXT NOT NULL DEFAULT '{}',
      team_assignments TEXT NOT NULL DEFAULT '{}',
      monthly_teams TEXT NOT NULL DEFAULT '{}',
      monthly_scales TEXT NOT NULL DEFAULT '{}',
      monthly_off_day_styles TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS monthly_schedules (
      id TEXT PRIMARY KEY,
      shift_id TEXT NOT NULL,
      role TEXT NOT NULL,
      month_key TEXT NOT NULL,
      schedule_data TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS daily_staffing_inputs (
      id TEXT PRIMARY KEY,
      date_key TEXT NOT NULL,
      shift_id TEXT NOT NULL,
      category_key TEXT NOT NULL,
      solicitado INTEGER NOT NULL DEFAULT 0,
      antec INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  try {
    db.exec('ALTER TABLE employees ADD COLUMN gender TEXT;');
  } catch {
    // Coluna já existe em bancos SQLite atualizados
  }

  return db;
}

function parseJson(raw, fallback) {
  try {
    return typeof raw === 'string' ? JSON.parse(raw) : raw ?? fallback;
  } catch {
    return fallback;
  }
}

function readBody(req) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolvePromise({});
      try {
        resolvePromise(JSON.parse(text));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  });
  res.end(JSON.stringify(data));
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

export function createServer(dbPath = DB_PATH) {
  const db = createDatabase(dbPath);

  const stmts = {
    getAllEmployees: db.prepare('SELECT id, name, registration, role, shift_id, gender, sort_order FROM employees ORDER BY sort_order ASC'),
    getAllLeaves: db.prepare('SELECT id, employee_id, shift_id, role, type, start_date, end_date, observation FROM employee_leaves'),
    getAllRoleConfigs: db.prepare('SELECT id, shift_id, role, settings, team_assignments, monthly_teams, monthly_scales, monthly_off_day_styles FROM role_configs'),
    getAllMonthlySchedules: db.prepare('SELECT id, shift_id, role, month_key, schedule_data FROM monthly_schedules'),
    getAllStaffing: db.prepare('SELECT id, date_key, shift_id, category_key, solicitado, antec FROM daily_staffing_inputs'),

    getRoleLeaves: db.prepare('SELECT id, employee_id, shift_id, role, type, start_date, end_date, observation FROM employee_leaves WHERE shift_id = ? AND role = ?'),
    getRoleConfig: db.prepare('SELECT id, shift_id, role, settings, team_assignments, monthly_teams, monthly_scales, monthly_off_day_styles FROM role_configs WHERE id = ?'),
    getRoleSchedules: db.prepare('SELECT id, shift_id, role, month_key, schedule_data FROM monthly_schedules WHERE shift_id = ? AND role = ?'),

    upsertEmployee: db.prepare(`
      INSERT INTO employees (id, name, registration, role, shift_id, gender, sort_order, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        registration = excluded.registration,
        role = excluded.role,
        shift_id = excluded.shift_id,
        gender = COALESCE(excluded.gender, employees.gender),
        sort_order = excluded.sort_order,
        updated_at = datetime('now')
    `),
    deleteEmployee: db.prepare('DELETE FROM employees WHERE id = ?'),

    deleteRoleLeaves: db.prepare('DELETE FROM employee_leaves WHERE shift_id = ? AND role = ?'),
    upsertLeave: db.prepare(`
      INSERT INTO employee_leaves (id, employee_id, shift_id, role, type, start_date, end_date, observation, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        employee_id = excluded.employee_id,
        shift_id = excluded.shift_id,
        role = excluded.role,
        type = excluded.type,
        start_date = excluded.start_date,
        end_date = excluded.end_date,
        observation = excluded.observation,
        updated_at = datetime('now')
    `),

    upsertRoleConfig: db.prepare(`
      INSERT INTO role_configs (id, shift_id, role, settings, team_assignments, monthly_teams, monthly_scales, monthly_off_day_styles, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        settings = excluded.settings,
        team_assignments = excluded.team_assignments,
        monthly_teams = excluded.monthly_teams,
        monthly_scales = excluded.monthly_scales,
        monthly_off_day_styles = excluded.monthly_off_day_styles,
        updated_at = datetime('now')
    `),

    upsertMonthlySchedule: db.prepare(`
      INSERT INTO monthly_schedules (id, shift_id, role, month_key, schedule_data, updated_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        schedule_data = excluded.schedule_data,
        updated_at = datetime('now')
    `),

    upsertStaffing: db.prepare(`
      INSERT INTO daily_staffing_inputs (id, date_key, shift_id, category_key, solicitado, antec, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        solicitado = excluded.solicitado,
        antec = excluded.antec,
        updated_at = datetime('now')
    `),
  };

  const mapConfig = (r) => ({
    id: r.id,
    shift_id: r.shift_id,
    role: r.role,
    settings: parseJson(r.settings, {}),
    team_assignments: parseJson(r.team_assignments, {}),
    monthly_teams: parseJson(r.monthly_teams, {}),
    monthly_scales: parseJson(r.monthly_scales, {}),
    monthly_off_day_styles: parseJson(r.monthly_off_day_styles, {}),
  });

  const mapSchedule = (r) => ({
    id: r.id,
    shift_id: r.shift_id,
    role: r.role,
    month_key: r.month_key,
    schedule_data: parseJson(r.schedule_data, {}),
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      });
      return res.end();
    }

    try {
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, engine: 'sqlite', dbPath });
      }

      if (pathname === '/api/snapshot' && req.method === 'GET') {
        return sendJson(res, 200, {
          employees: stmts.getAllEmployees.all(),
          leaves: stmts.getAllLeaves.all(),
          roleConfigs: stmts.getAllRoleConfigs.all().map(mapConfig),
          monthlySchedules: stmts.getAllMonthlySchedules.all().map(mapSchedule),
          staffingInputs: stmts.getAllStaffing.all(),
        });
      }

      if (pathname === '/api/snapshot' && req.method === 'PUT') {
        const snap = await readBody(req);
        db.exec('BEGIN;');
        try {
          (snap.employees || []).forEach((e, idx) => {
            stmts.upsertEmployee.run(e.id, e.name, e.registration, e.role, e.shift_id, e.gender ?? null, e.sort_order ?? idx);
          });
          (snap.leaves || []).forEach((l) => {
            stmts.upsertLeave.run(l.id, l.employee_id, l.shift_id, l.role, l.type, l.start_date, l.end_date, l.observation || '');
          });
          (snap.roleConfigs || []).forEach((c) => {
            stmts.upsertRoleConfig.run(
              c.id,
              c.shift_id,
              c.role,
              JSON.stringify(c.settings || {}),
              JSON.stringify(c.team_assignments || {}),
              JSON.stringify(c.monthly_teams || {}),
              JSON.stringify(c.monthly_scales || {}),
              JSON.stringify(c.monthly_off_day_styles || {})
            );
          });
          (snap.monthlySchedules || []).forEach((ms) => {
            stmts.upsertMonthlySchedule.run(
              ms.id,
              ms.shift_id,
              ms.role,
              ms.month_key,
              JSON.stringify(ms.schedule_data || {})
            );
          });
          (snap.staffingInputs || []).forEach((st) => {
            stmts.upsertStaffing.run(st.id, st.date_key, st.shift_id, st.category_key, st.solicitado ?? 0, st.antec ?? 0);
          });
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/roles/') && req.method === 'GET') {
        const parts = pathname.slice('/api/roles/'.length).split('/').map(decodeURIComponent);
        const [shiftId, role] = parts;
        const configId = `${shiftId}__${role}`;
        const cfgRow = stmts.getRoleConfig.get(configId);
        return sendJson(res, 200, {
          leaves: stmts.getRoleLeaves.all(shiftId, role),
          roleConfig: cfgRow ? mapConfig(cfgRow) : null,
          monthlySchedules: stmts.getRoleSchedules.all(shiftId, role).map(mapSchedule),
        });
      }

      if (pathname === '/api/employees' && req.method === 'PUT') {
        const { rows = [] } = await readBody(req);
        db.exec('BEGIN;');
        try {
          rows.forEach((e, idx) => {
            stmts.upsertEmployee.run(e.id, e.name, e.registration, e.role, e.shift_id, e.gender ?? null, e.sort_order ?? idx);
          });
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/employees/') && req.method === 'DELETE') {
        const id = decodeURIComponent(pathname.slice('/api/employees/'.length));
        stmts.deleteEmployee.run(id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.startsWith('/api/leaves/') && req.method === 'PUT') {
        const parts = pathname.slice('/api/leaves/'.length).split('/').map(decodeURIComponent);
        const [shiftId, role] = parts;
        const { rows = [] } = await readBody(req);
        db.exec('BEGIN;');
        try {
          stmts.deleteRoleLeaves.run(shiftId, role);
          rows.forEach((l) => {
            stmts.upsertLeave.run(l.id, l.employee_id, shiftId, role, l.type, l.start_date, l.end_date, l.observation || '');
          });
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/role-configs' && req.method === 'PUT') {
        const c = await readBody(req);
        stmts.upsertRoleConfig.run(
          c.id,
          c.shift_id,
          c.role,
          JSON.stringify(c.settings || {}),
          JSON.stringify(c.team_assignments || {}),
          JSON.stringify(c.monthly_teams || {}),
          JSON.stringify(c.monthly_scales || {}),
          JSON.stringify(c.monthly_off_day_styles || {})
        );
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/monthly-schedules' && req.method === 'PUT') {
        const ms = await readBody(req);
        stmts.upsertMonthlySchedule.run(
          ms.id,
          ms.shift_id,
          ms.role,
          ms.month_key,
          JSON.stringify(ms.schedule_data || {})
        );
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/daily-staffing' && req.method === 'PUT') {
        const st = await readBody(req);
        stmts.upsertStaffing.run(st.id, st.date_key, st.shift_id, st.category_key, st.solicitado ?? 0, st.antec ?? 0);
        return sendJson(res, 200, { ok: true });
      }

      // Opcional: serve build estático quando SERVE_STATIC=true no servidor da empresa
      if (process.env.SERVE_STATIC === 'true' && existsSync(DIST_DIR)) {
        const cleanPath = pathname.replace(/^\/escaladefolga/, '') || '/';
        let filePath = join(DIST_DIR, cleanPath === '/' ? 'index.html' : cleanPath);
        if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
          filePath = join(DIST_DIR, 'index.html');
        }
        const ext = extname(filePath);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
        return res.end(readFileSync(filePath));
      }

      return sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      console.error('Erro no servidor SQLite:', err);
      return sendJson(res, 500, { error: String(err) });
    }
  });

  server.closeDb = () => db.close();
  return server;
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const srv = createServer();
  srv.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor SQLite ativo em http://0.0.0.0:${PORT} (arquivo: ${DB_PATH})`);
  });
}
