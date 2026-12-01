-- Schema compatível com Supabase (PostgreSQL) para Escala Terminal
-- Execute no SQL Editor do Supabase para habilitar sincronização multi-computador (acesso direto demo).

CREATE TABLE IF NOT EXISTS employees (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  registration TEXT NOT NULL,
  role TEXT NOT NULL,
  shift_id TEXT NOT NULL,
  gender TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS role_configs (
  id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL,
  role TEXT NOT NULL,
  settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  team_assignments JSONB NOT NULL DEFAULT '{}'::jsonb,
  monthly_teams JSONB NOT NULL DEFAULT '{}'::jsonb,
  monthly_scales JSONB NOT NULL DEFAULT '{}'::jsonb,
  monthly_off_day_styles JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS monthly_schedules (
  id TEXT PRIMARY KEY,
  shift_id TEXT NOT NULL,
  role TEXT NOT NULL,
  month_key TEXT NOT NULL,
  schedule_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_staffing_inputs (
  id TEXT PRIMARY KEY,
  date_key TEXT NOT NULL,
  shift_id TEXT NOT NULL,
  category_key TEXT NOT NULL,
  solicitado INTEGER NOT NULL DEFAULT 0,
  antec INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_staffing_inputs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "demo_all_employees" ON employees;
DROP POLICY IF EXISTS "demo_all_leaves" ON employee_leaves;
DROP POLICY IF EXISTS "demo_all_role_configs" ON role_configs;
DROP POLICY IF EXISTS "demo_all_monthly_schedules" ON monthly_schedules;
DROP POLICY IF EXISTS "demo_all_staffing" ON daily_staffing_inputs;

CREATE POLICY "demo_all_employees" ON employees FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_leaves" ON employee_leaves FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_role_configs" ON role_configs FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_monthly_schedules" ON monthly_schedules FOR ALL TO anon USING (true) WITH CHECK (true);
CREATE POLICY "demo_all_staffing" ON daily_staffing_inputs FOR ALL TO anon USING (true) WITH CHECK (true);
