import type {
  CategoryScheduleSettings,
  Employee,
  EmployeeGender,
  EmployeeLeave,
  OffDayStyle,
  ScaleType,
} from '../types';

export type StorageDriver = 'supabase' | 'api' | 'local';

export const STORAGE_KEY_EMPLOYEES = 'escala_terminal_employees_v5';

export interface RoleConfigRecord {
  id: string;
  shift_id: string;
  role: string;
  settings: Partial<CategoryScheduleSettings>;
  team_assignments: Record<number, string[]>;
  monthly_teams: Record<string, Record<number, string[]>>;
  monthly_scales: Record<string, ScaleType>;
  monthly_off_day_styles: Record<string, OffDayStyle>;
}

export interface MonthlyScheduleRecord {
  id: string;
  shift_id: string;
  role: string;
  month_key: string;
  schedule_data: Record<string, Record<number, boolean | string>>;
}

export interface EmployeeRow {
  id: string;
  name: string;
  registration: string;
  role: string;
  shift_id: string;
  gender?: EmployeeGender | null;
  sort_order: number;
}

export interface EmployeeLeaveRow {
  id: string;
  employee_id: string;
  shift_id: string;
  role: string;
  type: EmployeeLeave['type'];
  start_date: string;
  end_date: string;
  observation: string;
}

export interface DailyStaffingRow {
  id: string;
  date_key: string;
  shift_id: string;
  category_key: string;
  solicitado: number;
  antec: number;
}

interface RemoteSnapshot {
  employees: EmployeeRow[];
  leaves: EmployeeLeaveRow[];
  roleConfigs: RoleConfigRecord[];
  monthlySchedules: MonthlyScheduleRecord[];
  staffingInputs: DailyStaffingRow[];
}

export const getSafeRoleKey = (roleName: string): string => roleName.trim().replace(/\s+/g, '_');

export const makeRoleConfigId = (shiftId: string, roleName: string): string =>
  `${shiftId}__${getSafeRoleKey(roleName)}`;

export const makeMonthlyScheduleId = (shiftId: string, roleName: string, monthKey: string): string =>
  `${shiftId}__${getSafeRoleKey(roleName)}__${monthKey}`;

export const makeDailyStaffingId = (dateKey: string, shiftId: string, categoryKey: string): string =>
  `${dateKey}__${shiftId}__${categoryKey}`;

function getEnvConfig(): {
  driver: StorageDriver;
  supabaseUrl: string;
  supabaseAnonKey: string;
  apiUrl: string;
} {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const rawDriver = (env.VITE_STORAGE_DRIVER || '').toLowerCase();
  const supabaseUrl = (env.VITE_SUPABASE_URL || '').replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
  const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY || '';
  const apiUrl = (env.VITE_API_URL || '').replace(/\/$/, '');

  if (rawDriver === 'api' && apiUrl) {
    return { driver: 'api', supabaseUrl, supabaseAnonKey, apiUrl };
  }
  if ((rawDriver === 'supabase' || !rawDriver) && supabaseUrl && supabaseAnonKey) {
    return { driver: 'supabase', supabaseUrl, supabaseAnonKey, apiUrl };
  }
  if (apiUrl) {
    return { driver: 'api', supabaseUrl, supabaseAnonKey, apiUrl };
  }
  return { driver: 'local', supabaseUrl, supabaseAnonKey, apiUrl };
}

interface RemoteAdapter {
  driver: StorageDriver;
  fetchAll(): Promise<RemoteSnapshot>;
  fetchRole(shiftId: string, roleName: string): Promise<{
    leaves: EmployeeLeaveRow[];
    roleConfig: RoleConfigRecord | null;
    monthlySchedules: MonthlyScheduleRecord[];
  }>;
  upsertEmployees(rows: EmployeeRow[]): Promise<void>;
  deleteEmployee(id: string): Promise<void>;
  replaceRoleLeaves(shiftId: string, roleName: string, rows: EmployeeLeaveRow[]): Promise<void>;
  upsertRoleConfig(record: RoleConfigRecord): Promise<void>;
  upsertMonthlySchedule(record: MonthlyScheduleRecord): Promise<void>;
  upsertDailyStaffing(record: DailyStaffingRow): Promise<void>;
  pushAll(snapshot: RemoteSnapshot): Promise<void>;
}

class SupabaseAdapter implements RemoteAdapter {
  readonly driver: StorageDriver = 'supabase';
  private readonly restBase: string;
  private readonly key: string;
  private supportsEmployeeGenderColumn = true;

  constructor(url: string, anonKey: string) {
    this.restBase = `${url}/rest/v1`;
    this.key = anonKey;
  }

  private headers(prefer?: string): HeadersInit {
    const h: Record<string, string> = {
      apikey: this.key,
      Authorization: `Bearer ${this.key}`,
      'Content-Type': 'application/json',
    };
    if (prefer) h.Prefer = prefer;
    return h;
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await fetch(`${this.restBase}/${path}`, {
      method: 'GET',
      headers: this.headers(),
    });
    if (!res.ok) {
      throw new Error(`Supabase GET ${path} falhou (${res.status}): ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  private async upsertRows<T extends { id: string }>(table: string, rows: T[]): Promise<void> {
    if (rows.length === 0) return;
    const res = await fetch(`${this.restBase}/${table}?on_conflict=id`, {
      method: 'POST',
      headers: this.headers('resolution=merge-duplicates,return=minimal'),
      body: JSON.stringify(rows),
    });
    if (!res.ok) {
      throw new Error(`Supabase UPSERT ${table} falhou (${res.status}): ${await res.text()}`);
    }
  }

  async fetchAll(): Promise<RemoteSnapshot> {
    const [employees, leaves, roleConfigs, monthlySchedules, staffingInputs] = await Promise.all([
      this.getJson<EmployeeRow[]>('employees?select=*&order=sort_order.asc'),
      this.getJson<EmployeeLeaveRow[]>('employee_leaves?select=*'),
      this.getJson<RoleConfigRecord[]>('role_configs?select=*'),
      this.getJson<MonthlyScheduleRecord[]>('monthly_schedules?select=*'),
      this.getJson<DailyStaffingRow[]>('daily_staffing_inputs?select=*'),
    ]);
    return { employees, leaves, roleConfigs, monthlySchedules, staffingInputs };
  }

  async fetchRole(shiftId: string, roleName: string) {
    const configId = encodeURIComponent(makeRoleConfigId(shiftId, roleName));
    const safeRole = getSafeRoleKey(roleName);
    const encShift = encodeURIComponent(shiftId);
    const encRole = encodeURIComponent(safeRole);

    const [leaves, configs, monthlySchedules] = await Promise.all([
      this.getJson<EmployeeLeaveRow[]>(
        `employee_leaves?select=*&shift_id=eq.${encShift}&role=eq.${encRole}`
      ),
      this.getJson<RoleConfigRecord[]>(`role_configs?select=*&id=eq.${configId}`),
      this.getJson<MonthlyScheduleRecord[]>(
        `monthly_schedules?select=*&shift_id=eq.${encShift}&role=eq.${encRole}`
      ),
    ]);

    return {
      leaves,
      roleConfig: configs[0] ?? null,
      monthlySchedules,
    };
  }

  async upsertEmployees(rows: EmployeeRow[]): Promise<void> {
    if (rows.length === 0) return;
    if (!this.supportsEmployeeGenderColumn) {
      const stripped = rows.map(({ gender: _g, ...rest }) => rest);
      await this.upsertRows('employees', stripped);
      return;
    }
    // Garante chaves idênticas em todo o lote (exigência do PostgREST para bulk upsert)
    const normalized = rows.map((r) => ({
      id: r.id,
      name: r.name,
      registration: r.registration,
      role: r.role,
      shift_id: r.shift_id,
      gender: r.gender ?? null,
      sort_order: r.sort_order,
    }));
    try {
      await this.upsertRows('employees', normalized);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('(400)') || msg.includes('gender') || msg.includes('PGRST102')) {
        this.supportsEmployeeGenderColumn = false;
        const stripped = normalized.map(({ gender: _g, ...rest }) => rest);
        await this.upsertRows('employees', stripped);
        return;
      }
      throw err;
    }
  }

  async deleteEmployee(id: string): Promise<void> {
    const res = await fetch(`${this.restBase}/employees?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: this.headers(),
    });
    if (!res.ok) {
      throw new Error(`Supabase DELETE employee falhou (${res.status})`);
    }
  }

  async replaceRoleLeaves(shiftId: string, roleName: string, rows: EmployeeLeaveRow[]): Promise<void> {
    const safeRole = getSafeRoleKey(roleName);
    const normalized = rows.map((r) => ({ ...r, shift_id: shiftId, role: safeRole }));
    if (normalized.length > 0) {
      await this.upsertRows('employee_leaves', normalized);
      const idList = normalized.map((r) => `"${r.id.replace(/"/g, '')}"`).join(',');
      const delRes = await fetch(
        `${this.restBase}/employee_leaves?shift_id=eq.${encodeURIComponent(shiftId)}&role=eq.${encodeURIComponent(safeRole)}&id=not.in.(${encodeURIComponent(idList)})`,
        { method: 'DELETE', headers: this.headers() }
      );
      if (!delRes.ok) {
        throw new Error(`Supabase cleanup leaves falhou (${delRes.status})`);
      }
    } else {
      const delRes = await fetch(
        `${this.restBase}/employee_leaves?shift_id=eq.${encodeURIComponent(shiftId)}&role=eq.${encodeURIComponent(safeRole)}`,
        { method: 'DELETE', headers: this.headers() }
      );
      if (!delRes.ok) {
        throw new Error(`Supabase clear leaves falhou (${delRes.status})`);
      }
    }
  }

  async upsertRoleConfig(record: RoleConfigRecord): Promise<void> {
    await this.upsertRows('role_configs', [record]);
  }

  async upsertMonthlySchedule(record: MonthlyScheduleRecord): Promise<void> {
    await this.upsertRows('monthly_schedules', [record]);
  }

  async upsertDailyStaffing(record: DailyStaffingRow): Promise<void> {
    await this.upsertRows('daily_staffing_inputs', [record]);
  }

  async pushAll(snapshot: RemoteSnapshot): Promise<void> {
    await Promise.all([
      this.upsertEmployees(snapshot.employees),
      this.upsertRows('employee_leaves', snapshot.leaves),
      this.upsertRows('role_configs', snapshot.roleConfigs),
      this.upsertRows('monthly_schedules', snapshot.monthlySchedules),
      this.upsertRows('daily_staffing_inputs', snapshot.staffingInputs),
    ]);
  }
}

class HttpApiAdapter implements RemoteAdapter {
  readonly driver: StorageDriver = 'api';
  private readonly apiBase: string;

  constructor(apiUrl: string) {
    this.apiBase = apiUrl;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.apiBase}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`API ${path} falhou (${res.status}): ${await res.text()}`);
    }
    return (await res.json()) as T;
  }

  fetchAll(): Promise<RemoteSnapshot> {
    return this.request<RemoteSnapshot>('/snapshot');
  }

  fetchRole(shiftId: string, roleName: string) {
    const safeRole = getSafeRoleKey(roleName);
    return this.request<{
      leaves: EmployeeLeaveRow[];
      roleConfig: RoleConfigRecord | null;
      monthlySchedules: MonthlyScheduleRecord[];
    }>(`/roles/${encodeURIComponent(shiftId)}/${encodeURIComponent(safeRole)}`);
  }

  async upsertEmployees(rows: EmployeeRow[]): Promise<void> {
    await this.request('/employees', { method: 'PUT', body: JSON.stringify({ rows }) });
  }

  async deleteEmployee(id: string): Promise<void> {
    await this.request(`/employees/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async replaceRoleLeaves(shiftId: string, roleName: string, rows: EmployeeLeaveRow[]): Promise<void> {
    const safeRole = getSafeRoleKey(roleName);
    await this.request(`/leaves/${encodeURIComponent(shiftId)}/${encodeURIComponent(safeRole)}`, {
      method: 'PUT',
      body: JSON.stringify({ rows }),
    });
  }

  async upsertRoleConfig(record: RoleConfigRecord): Promise<void> {
    await this.request('/role-configs', { method: 'PUT', body: JSON.stringify(record) });
  }

  async upsertMonthlySchedule(record: MonthlyScheduleRecord): Promise<void> {
    await this.request('/monthly-schedules', { method: 'PUT', body: JSON.stringify(record) });
  }

  async upsertDailyStaffing(record: DailyStaffingRow): Promise<void> {
    await this.request('/daily-staffing', { method: 'PUT', body: JSON.stringify(record) });
  }

  async pushAll(snapshot: RemoteSnapshot): Promise<void> {
    await this.request('/snapshot', { method: 'PUT', body: JSON.stringify(snapshot) });
  }
}

function createAdapter(): RemoteAdapter | null {
  const cfg = getEnvConfig();
  if (cfg.driver === 'supabase' && cfg.supabaseUrl && cfg.supabaseAnonKey) {
    return new SupabaseAdapter(cfg.supabaseUrl, cfg.supabaseAnonKey);
  }
  if (cfg.driver === 'api' && cfg.apiUrl) {
    return new HttpApiAdapter(cfg.apiUrl);
  }
  return null;
}

const adapter = createAdapter();

function hasLocalStorage(): boolean {
  return typeof localStorage !== 'undefined';
}

function parseJsonSafe<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function collectSnapshotFromLocalCache(fallbackEmployees: Employee[]): RemoteSnapshot {
  const employeesList = hasLocalStorage()
    ? parseJsonSafe<Employee[]>(localStorage.getItem(STORAGE_KEY_EMPLOYEES), fallbackEmployees)
    : fallbackEmployees;

  const employees: EmployeeRow[] = (employeesList.length > 0 ? employeesList : fallbackEmployees).map(
    (emp, idx) => ({
      id: emp.id,
      name: emp.name,
      registration: emp.registration,
      role: emp.role,
      shift_id: emp.shiftId,
      gender: emp.gender ?? null,
      sort_order: idx,
    })
  );

  const leaves: EmployeeLeaveRow[] = [];
  const roleConfigsMap = new Map<string, RoleConfigRecord>();
  const monthlySchedules: MonthlyScheduleRecord[] = [];
  const staffingMap = new Map<string, DailyStaffingRow>();

  if (!hasLocalStorage()) {
    return { employees, leaves, roleConfigs: [], monthlySchedules, staffingInputs: [] };
  }

  const ensureRoleConfig = (shiftId: string, safeRole: string): RoleConfigRecord => {
    const id = `${shiftId}__${safeRole}`;
    let existing = roleConfigsMap.get(id);
    if (!existing) {
      existing = {
        id,
        shift_id: shiftId,
        role: safeRole,
        settings: {},
        team_assignments: {},
        monthly_teams: {},
        monthly_scales: {},
        monthly_off_day_styles: {},
      };
      roleConfigsMap.set(id, existing);
    }
    return existing;
  };

  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key) continue;
    const raw = localStorage.getItem(key);
    if (!raw) continue;

    const matchPrefix = (prefix: string): { shiftId: string; safeRole: string } | null => {
      if (!key.startsWith(prefix)) return null;
      const rest = key.slice(prefix.length);
      const sep = rest.indexOf('_');
      if (sep <= 0) return null;
      return { shiftId: rest.slice(0, sep), safeRole: rest.slice(sep + 1) };
    };

    const leavesMeta = matchPrefix('escala_db_leaves_v5_');
    if (leavesMeta) {
      const parsed = parseJsonSafe<EmployeeLeave[]>(raw, []);
      parsed.forEach((l) => {
        leaves.push({
          id: l.id,
          employee_id: l.employeeId,
          shift_id: leavesMeta.shiftId,
          role: leavesMeta.safeRole,
          type: l.type,
          start_date: l.startDate,
          end_date: l.endDate,
          observation: l.observation || '',
        });
      });
      continue;
    }

    const settingsMeta = matchPrefix('escala_db_settings_v4_');
    if (settingsMeta) {
      const cfg = ensureRoleConfig(settingsMeta.shiftId, settingsMeta.safeRole);
      cfg.settings = parseJsonSafe<Partial<CategoryScheduleSettings>>(raw, {});
      continue;
    }

    const teamsMeta = matchPrefix('escala_db_team_assignments_v4_');
    if (teamsMeta) {
      const cfg = ensureRoleConfig(teamsMeta.shiftId, teamsMeta.safeRole);
      cfg.team_assignments = parseJsonSafe<Record<number, string[]>>(raw, {});
      continue;
    }

    const monthlyTeamsMeta = matchPrefix('escala_db_monthly_teams_v4_');
    if (monthlyTeamsMeta) {
      const cfg = ensureRoleConfig(monthlyTeamsMeta.shiftId, monthlyTeamsMeta.safeRole);
      cfg.monthly_teams = parseJsonSafe<Record<string, Record<number, string[]>>>(raw, {});
      continue;
    }

    const monthlyScalesMeta = matchPrefix('escala_db_monthly_scales_v4_');
    if (monthlyScalesMeta) {
      const cfg = ensureRoleConfig(monthlyScalesMeta.shiftId, monthlyScalesMeta.safeRole);
      cfg.monthly_scales = parseJsonSafe<Record<string, ScaleType>>(raw, {});
      continue;
    }

    const monthlyStylesMeta = matchPrefix('escala_db_monthly_off_styles_v4_');
    if (monthlyStylesMeta) {
      const cfg = ensureRoleConfig(monthlyStylesMeta.shiftId, monthlyStylesMeta.safeRole);
      cfg.monthly_off_day_styles = parseJsonSafe<Record<string, OffDayStyle>>(raw, {});
      continue;
    }

    const schedulesMeta = matchPrefix('escala_db_schedules_v4_');
    if (schedulesMeta) {
      const byMonth = parseJsonSafe<Record<string, Record<string, Record<number, boolean | string>>>>(raw, {});
      Object.entries(byMonth).forEach(([monthKey, data]) => {
        if (data && Object.keys(data).length > 0) {
          monthlySchedules.push({
            id: makeMonthlyScheduleId(schedulesMeta.shiftId, schedulesMeta.safeRole, monthKey),
            shift_id: schedulesMeta.shiftId,
            role: schedulesMeta.safeRole,
            month_key: monthKey,
            schedule_data: data,
          });
        }
      });
      continue;
    }

    if (key.startsWith('escala_efetivo_solicitado_') || key.startsWith('escala_efetivo_antec_')) {
      const isSol = key.startsWith('escala_efetivo_solicitado_');
      const rest = key.slice(isSol ? 'escala_efetivo_solicitado_'.length : 'escala_efetivo_antec_'.length);
      const firstSep = rest.indexOf('_');
      const secondSep = firstSep > 0 ? rest.indexOf('_', firstSep + 1) : -1;
      if (firstSep > 0 && secondSep > firstSep) {
        const shiftId = rest.slice(0, firstSep);
        const dateKey = rest.slice(firstSep + 1, secondSep);
        const categoryKey = rest.slice(secondSep + 1);
        const id = makeDailyStaffingId(dateKey, shiftId, categoryKey);
        const cur = staffingMap.get(id) || {
          id,
          date_key: dateKey,
          shift_id: shiftId,
          category_key: categoryKey,
          solicitado: 0,
          antec: 0,
        };
        if (isSol) cur.solicitado = Number(raw) || 0;
        else cur.antec = Number(raw) || 0;
        staffingMap.set(id, cur);
      }
    }
  }

  return {
    employees,
    leaves,
    roleConfigs: Array.from(roleConfigsMap.values()),
    monthlySchedules,
    staffingInputs: Array.from(staffingMap.values()),
  };
}

function hydrateLocalCacheFromSnapshot(snapshot: RemoteSnapshot): Employee[] | null {
  if (!hasLocalStorage()) return null;

  let employees: Employee[] | null = null;
  if (snapshot.employees.length > 0) {
    const localEmployees = parseJsonSafe<Employee[]>(localStorage.getItem(STORAGE_KEY_EMPLOYEES), []);
    const localGenderById = new Map<string, EmployeeGender>();
    localEmployees.forEach((le) => {
      if (le.gender === 'F' || le.gender === 'M') {
        localGenderById.set(le.id, le.gender);
      }
    });
    const roleGenderById = new Map<string, EmployeeGender>();
    snapshot.roleConfigs.forEach((cfg) => {
      const genders = (cfg.settings as CategoryScheduleSettings | undefined)?.employeeGenders;
      if (genders && typeof genders === 'object') {
        Object.entries(genders).forEach(([empId, g]) => {
          if (g === 'F' || g === 'M') {
            roleGenderById.set(empId, g);
          }
        });
      }
    });

    employees = snapshot.employees.map((r) => {
      const gender =
        r.gender === 'F' || r.gender === 'M'
          ? r.gender
          : roleGenderById.get(r.id) ?? localGenderById.get(r.id);
      return {
        id: r.id,
        name: r.name,
        registration: r.registration,
        role: r.role,
        shiftId: r.shift_id as Employee['shiftId'],
        ...(gender ? { gender } : {}),
      };
    });
    localStorage.setItem(STORAGE_KEY_EMPLOYEES, JSON.stringify(employees));
  }

  // Agrupa afastamentos por (shift_id, role)
  const leavesByRole = new Map<string, EmployeeLeave[]>();
  snapshot.leaves.forEach((row) => {
    const safeRole = getSafeRoleKey(row.role);
    const cacheKey = `escala_db_leaves_v5_${row.shift_id}_${safeRole}`;
    const list = leavesByRole.get(cacheKey) || [];
    list.push({
      id: row.id,
      employeeId: row.employee_id,
      type: row.type,
      startDate: row.start_date,
      endDate: row.end_date,
      observation: row.observation || '',
    });
    leavesByRole.set(cacheKey, list);
  });
  leavesByRole.forEach((list, cacheKey) => {
    localStorage.setItem(cacheKey, JSON.stringify(list));
  });

  // Grava configurações e turmas por (shift_id, role)
  snapshot.roleConfigs.forEach((cfg) => {
    const safeRole = getSafeRoleKey(cfg.role);
    if (cfg.settings && Object.keys(cfg.settings).length > 0) {
      localStorage.setItem(`escala_db_settings_v4_${cfg.shift_id}_${safeRole}`, JSON.stringify(cfg.settings));
    }
    if (cfg.team_assignments && Object.keys(cfg.team_assignments).length > 0) {
      localStorage.setItem(
        `escala_db_team_assignments_v4_${cfg.shift_id}_${safeRole}`,
        JSON.stringify(cfg.team_assignments)
      );
    }
    if (cfg.monthly_teams && Object.keys(cfg.monthly_teams).length > 0) {
      localStorage.setItem(
        `escala_db_monthly_teams_v4_${cfg.shift_id}_${safeRole}`,
        JSON.stringify(cfg.monthly_teams)
      );
    }
    if (cfg.monthly_scales && Object.keys(cfg.monthly_scales).length > 0) {
      localStorage.setItem(
        `escala_db_monthly_scales_v4_${cfg.shift_id}_${safeRole}`,
        JSON.stringify(cfg.monthly_scales)
      );
    }
    if (cfg.monthly_off_day_styles && Object.keys(cfg.monthly_off_day_styles).length > 0) {
      localStorage.setItem(
        `escala_db_monthly_off_styles_v4_${cfg.shift_id}_${safeRole}`,
        JSON.stringify(cfg.monthly_off_day_styles)
      );
    }
  });

  // Agrupa escalas mensais por (shift_id, role)
  const schedulesByRole = new Map<
    string,
    Record<string, Record<string, Record<number, boolean | string>>>
  >();
  snapshot.monthlySchedules.forEach((ms) => {
    const safeRole = getSafeRoleKey(ms.role);
    const cacheKey = `escala_db_schedules_v4_${ms.shift_id}_${safeRole}`;
    const existing =
      schedulesByRole.get(cacheKey) ||
      parseJsonSafe<Record<string, Record<string, Record<number, boolean | string>>>>(
        localStorage.getItem(cacheKey),
        {}
      );
    existing[ms.month_key] = ms.schedule_data;
    schedulesByRole.set(cacheKey, existing);
  });
  schedulesByRole.forEach((byMonth, cacheKey) => {
    localStorage.setItem(cacheKey, JSON.stringify(byMonth));
  });

  // Grava overrides do Painel Efetivo Diário
  snapshot.staffingInputs.forEach((row) => {
    localStorage.setItem(
      `escala_efetivo_solicitado_${row.shift_id}_${row.date_key}_${row.category_key}`,
      String(row.solicitado)
    );
    localStorage.setItem(
      `escala_efetivo_antec_${row.shift_id}_${row.date_key}_${row.category_key}`,
      String(row.antec)
    );
  });

  return employees;
}

export const db = {
  getDriver(): StorageDriver {
    return adapter?.driver ?? 'local';
  },

  isCloudEnabled(): boolean {
    return adapter !== null;
  },

  async pullAllIntoLocalCache(fallbackEmployees: Employee[]): Promise<{
    driver: StorageDriver;
    employees: Employee[] | null;
    seededRemote: boolean;
    hydratedFromRemote: boolean;
  }> {
    if (!adapter) {
      return { driver: 'local', employees: null, seededRemote: false, hydratedFromRemote: false };
    }

    const remote = await adapter.fetchAll();
    const isRemoteEmpty =
      remote.employees.length === 0 &&
      remote.leaves.length === 0 &&
      remote.roleConfigs.length === 0 &&
      remote.monthlySchedules.length === 0 &&
      remote.staffingInputs.length === 0;

    if (isRemoteEmpty) {
      const snapshot = collectSnapshotFromLocalCache(fallbackEmployees);
      await adapter.pushAll(snapshot);
      return {
        driver: adapter.driver,
        employees: snapshot.employees.map((r) => ({
          id: r.id,
          name: r.name,
          registration: r.registration,
          role: r.role,
          shiftId: r.shift_id as Employee['shiftId'],
        })),
        seededRemote: true,
        hydratedFromRemote: false,
      };
    }

    const hydratedEmployees = hydrateLocalCacheFromSnapshot(remote);
    return {
      driver: adapter.driver,
      employees: hydratedEmployees,
      seededRemote: false,
      hydratedFromRemote: true,
    };
  },

  async pushAllFromLocalCache(fallbackEmployees: Employee[]): Promise<void> {
    if (!adapter) return;
    const snapshot = collectSnapshotFromLocalCache(fallbackEmployees);
    await adapter.pushAll(snapshot);
  },

  async pullRoleIntoLocalCache(shiftId: string, roleName: string): Promise<boolean> {
    if (!adapter || !hasLocalStorage()) return false;
    const data = await adapter.fetchRole(shiftId, roleName);
    const safeRole = getSafeRoleKey(roleName);

    let changed = false;
    if (data.leaves.length > 0) {
      const mapped: EmployeeLeave[] = data.leaves.map((r) => ({
        id: r.id,
        employeeId: r.employee_id,
        type: r.type,
        startDate: r.start_date,
        endDate: r.end_date,
        observation: r.observation || '',
      }));
      localStorage.setItem(`escala_db_leaves_v5_${shiftId}_${safeRole}`, JSON.stringify(mapped));
      changed = true;
    }

    if (data.roleConfig) {
      const cfg = data.roleConfig;
      if (cfg.settings && Object.keys(cfg.settings).length > 0) {
        localStorage.setItem(`escala_db_settings_v4_${shiftId}_${safeRole}`, JSON.stringify(cfg.settings));
      }
      if (cfg.team_assignments && Object.keys(cfg.team_assignments).length > 0) {
        localStorage.setItem(
          `escala_db_team_assignments_v4_${shiftId}_${safeRole}`,
          JSON.stringify(cfg.team_assignments)
        );
      }
      if (cfg.monthly_teams && Object.keys(cfg.monthly_teams).length > 0) {
        localStorage.setItem(
          `escala_db_monthly_teams_v4_${shiftId}_${safeRole}`,
          JSON.stringify(cfg.monthly_teams)
        );
      }
      if (cfg.monthly_scales && Object.keys(cfg.monthly_scales).length > 0) {
        localStorage.setItem(
          `escala_db_monthly_scales_v4_${shiftId}_${safeRole}`,
          JSON.stringify(cfg.monthly_scales)
        );
      }
      if (cfg.monthly_off_day_styles && Object.keys(cfg.monthly_off_day_styles).length > 0) {
        localStorage.setItem(
          `escala_db_monthly_off_styles_v4_${shiftId}_${safeRole}`,
          JSON.stringify(cfg.monthly_off_day_styles)
        );
      }
      changed = true;
    }

    if (data.monthlySchedules.length > 0) {
      const cacheKey = `escala_db_schedules_v4_${shiftId}_${safeRole}`;
      const cur = parseJsonSafe<Record<string, Record<string, Record<number, boolean | string>>>>(
        localStorage.getItem(cacheKey),
        {}
      );
      data.monthlySchedules.forEach((ms) => {
        cur[ms.month_key] = ms.schedule_data;
      });
      localStorage.setItem(cacheKey, JSON.stringify(cur));
      changed = true;
    }

    return changed;
  },

  async syncEmployees(employees: Employee[], deletedId?: string): Promise<void> {
    if (!adapter) return;
    const rows: EmployeeRow[] = employees.map((emp, idx) => ({
      id: emp.id,
      name: emp.name,
      registration: emp.registration,
      role: emp.role,
      shift_id: emp.shiftId,
      gender: emp.gender ?? null,
      sort_order: idx,
    }));
    await adapter.upsertEmployees(rows);
    if (deletedId) {
      await adapter.deleteEmployee(deletedId);
    }
  },

  async syncRoleLeaves(shiftId: string, roleName: string, leaves: EmployeeLeave[]): Promise<void> {
    if (!adapter) return;
    const safeRole = getSafeRoleKey(roleName);
    const rows: EmployeeLeaveRow[] = leaves.map((l) => ({
      id: l.id,
      employee_id: l.employeeId,
      shift_id: shiftId,
      role: safeRole,
      type: l.type,
      start_date: l.startDate,
      end_date: l.endDate,
      observation: l.observation || '',
    }));
    await adapter.replaceRoleLeaves(shiftId, roleName, rows);
  },

  async syncEmployeeGenderOverrides(
    shiftId: string,
    roleName: string,
    updates: Record<string, EmployeeGender | undefined>
  ): Promise<void> {
    const safeRole = getSafeRoleKey(roleName);
    const settingsKey = `escala_db_settings_v4_${shiftId}_${safeRole}`;
    let currentSettings: Partial<CategoryScheduleSettings> = {};
    if (hasLocalStorage()) {
      currentSettings = parseJsonSafe<Partial<CategoryScheduleSettings>>(
        localStorage.getItem(settingsKey),
        {}
      );
    }

    const nextOverrides: Record<string, EmployeeGender> = {
      ...(currentSettings.employeeGenders || {}),
    };
    Object.entries(updates).forEach(([empId, g]) => {
      if (g === 'F' || g === 'M') {
        nextOverrides[empId] = g;
      } else {
        delete nextOverrides[empId];
      }
    });

    const nextSettings: Partial<CategoryScheduleSettings> = {
      ...currentSettings,
      employeeGenders: nextOverrides,
    };
    if (hasLocalStorage()) {
      localStorage.setItem(settingsKey, JSON.stringify(nextSettings));
    }

    if (!adapter) return;
    const remoteRole = await adapter.fetchRole(shiftId, roleName);
    const existingCfg = remoteRole.roleConfig;
    const mergedOverrides: Record<string, EmployeeGender> = {
      ...((existingCfg?.settings as CategoryScheduleSettings | undefined)?.employeeGenders || {}),
      ...nextOverrides,
    };
    Object.entries(updates).forEach(([empId, g]) => {
      if (!g) delete mergedOverrides[empId];
    });

    await adapter.upsertRoleConfig({
      id: makeRoleConfigId(shiftId, roleName),
      shift_id: shiftId,
      role: safeRole,
      settings: {
        ...(existingCfg?.settings || currentSettings),
        employeeGenders: mergedOverrides,
      },
      team_assignments: existingCfg?.team_assignments || {},
      monthly_teams: existingCfg?.monthly_teams || {},
      monthly_scales: existingCfg?.monthly_scales || {},
      monthly_off_day_styles: existingCfg?.monthly_off_day_styles || {},
    });
  },

  async syncRoleConfig(
    shiftId: string,
    roleName: string,
    payload: {
      settings: CategoryScheduleSettings;
      teamAssignments: Record<number, string[]>;
      monthlyTeamAssignments: Record<string, Record<number, string[]>>;
      monthlyScaleTypes: Record<string, ScaleType>;
      monthlyOffDayStyles: Record<string, OffDayStyle>;
    }
  ): Promise<void> {
    if (!adapter) return;
    await adapter.upsertRoleConfig({
      id: makeRoleConfigId(shiftId, roleName),
      shift_id: shiftId,
      role: getSafeRoleKey(roleName),
      settings: payload.settings,
      team_assignments: payload.teamAssignments,
      monthly_teams: payload.monthlyTeamAssignments,
      monthly_scales: payload.monthlyScaleTypes,
      monthly_off_day_styles: payload.monthlyOffDayStyles,
    });
  },

  async syncMonthlySchedule(
    shiftId: string,
    roleName: string,
    monthKey: string,
    data: Record<string, Record<number, boolean | string>>
  ): Promise<void> {
    if (!adapter) return;
    await adapter.upsertMonthlySchedule({
      id: makeMonthlyScheduleId(shiftId, roleName, monthKey),
      shift_id: shiftId,
      role: getSafeRoleKey(roleName),
      month_key: monthKey,
      schedule_data: data,
    });
  },

  async syncDailyStaffingInput(
    shiftId: string,
    dateKey: string,
    categoryKey: string,
    solicitado: number,
    antec: number
  ): Promise<void> {
    if (!adapter) return;
    await adapter.upsertDailyStaffing({
      id: makeDailyStaffingId(dateKey, shiftId, categoryKey),
      date_key: dateKey,
      shift_id: shiftId,
      category_key: categoryKey,
      solicitado,
      antec,
    });
  },
};
