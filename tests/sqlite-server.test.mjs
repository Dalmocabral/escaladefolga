import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server/index.mjs';

let tempDir;
let srv;
let baseUrl;

before(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'escala-sqlite-test-'));
  const dbPath = join(tempDir, 'test.sqlite');
  srv = createServer(dbPath);
  await new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      baseUrl = `http://127.0.0.1:${addr.port}/api`;
      resolve();
    });
  });
});

after(async () => {
  if (srv) {
    srv.closeDb?.();
    await new Promise((resolve) => srv.close(resolve));
  }
  if (tempDir) {
    await rm(tempDir, { recursive: true, force: true });
  }
});

test('servidor SQLite responde /health e persiste snapshot, escalas, afastamentos e efetivo diário', async () => {
  const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
  assert.equal(health.ok, true);
  assert.equal(health.engine, 'sqlite');

  // Snapshot inicial vazio
  const emptySnap = await fetch(`${baseUrl}/snapshot`).then((r) => r.json());
  assert.deepEqual(emptySnap.employees, []);

  // Upsert colaboradores
  await fetch(`${baseUrl}/employees`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rows: [
        { id: '1001', name: 'Carlos Eduardo', registration: '1001', role: 'Motorista', shift_id: 'manha', sort_order: 0 },
        { id: '1002', name: 'Jorge Santos', registration: '1002', role: 'Motorista', shift_id: 'manha', sort_order: 1 },
      ],
    }),
  });

  // Upsert configurações do setor
  await fetch(`${baseUrl}/role-configs`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'manha__Motorista',
      shift_id: 'manha',
      role: 'Motorista',
      settings: { scaleType: '5x2', numTeams: 7, offDayStyle: 'interleaved', rotationMode: 'weekly_rotation' },
      team_assignments: { 0: ['1001'], 1: ['1002'] },
      monthly_teams: {},
      monthly_scales: { '2026-11': '5x2' },
      monthly_off_day_styles: { '2026-11': 'interleaved' },
    }),
  });

  // Upsert escala mensal
  await fetch(`${baseUrl}/monthly-schedules`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 'manha__Motorista__2026-11',
      shift_id: 'manha',
      role: 'Motorista',
      month_key: '2026-11',
      schedule_data: { '1001': { 1: true, 2: false, 3: false, 4: true } },
    }),
  });

  // Substitui afastamentos do setor
  await fetch(`${baseUrl}/leaves/manha/Motorista`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rows: [
        {
          id: 'leave-1',
          employee_id: '1002',
          type: 'ATESTADO',
          start_date: '2026-12-01',
          end_date: '2026-12-05',
          observation: 'Atestado teste',
        },
      ],
    }),
  });

  // Upsert efetivo diário
  await fetch(`${baseUrl}/daily-staffing`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: '2026-12-01__manha__tractor',
      date_key: '2026-12-01',
      shift_id: 'manha',
      category_key: 'tractor',
      solicitado: 26,
      antec: 1,
    }),
  });

  // Consulta por setor
  const roleRes = await fetch(`${baseUrl}/roles/manha/Motorista`).then((r) => r.json());
  assert.equal(roleRes.leaves.length, 1);
  assert.equal(roleRes.leaves[0].type, 'ATESTADO');
  assert.equal(roleRes.roleConfig.settings.numTeams, 7);
  assert.equal(roleRes.monthlySchedules[0].schedule_data['1001'][1], true);

  // Deleta colaborador
  await fetch(`${baseUrl}/employees/1002`, { method: 'DELETE' });
  const finalSnap = await fetch(`${baseUrl}/snapshot`).then((r) => r.json());
  assert.equal(finalSnap.employees.length, 1);
  assert.equal(finalSnap.employees[0].id, '1001');
  assert.equal(finalSnap.staffingInputs[0].solicitado, 26);
});
