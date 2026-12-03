import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const testDir = dirname(fileURLToPath(import.meta.url));
const tempDir = await mkdtemp(join(tmpdir(), 'escala-4x1-tests-'));
after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const tscBinary = resolve(testDir, `../node_modules/.bin/${process.platform === 'win32' ? 'tsc.cmd' : 'tsc'}`);
execFileSync(tscBinary, [
  resolve(testDir, '../src/utils/teams.ts'),
  resolve(testDir, '../src/utils/staffing.ts'),
  '--target', 'ES2022',
  '--module', 'CommonJS',
  '--ignoreConfig',
  '--skipLibCheck',
  '--outDir', tempDir,
], { cwd: resolve(testDir, '..'), stdio: 'pipe', shell: process.platform === 'win32' });

const req = createRequire(import.meta.url);
const teamsModule = req(join(tempDir, 'utils', 'teams.js'));
const staffingModule = req(join(tempDir, 'utils', 'staffing.js'));

const {
  buildInitialSchedule,
  buildTeamMonthOffDays,
  buildTransferredEmployeeSchedule,
  computeTeamContinuityOffDays,
  distributeEmployeesToTeams,
} = teamsModule;
const { computeDailyStaffing } = staffingModule;

test('escala 4x1 em 5 equipes gera 6 DF em 30 dias, teto <= 4 dias seguidos e estabilidade diaria', () => {
  const employees = Array.from({ length: 36 }, (_, i) => ({
    id: `m-${i}`,
    name: `Motorista ${i + 1}`,
    registration: String(1000 + i),
    role: 'Motorista',
    shiftId: 'manha',
  }));

  const dist = distributeEmployeesToTeams(employees, 5);
  const savedAssignments = Object.fromEntries(
    dist.map(({ team, members }) => [team.id, members.map((m) => m.id)])
  );

  // Novembro/2026 (30 dias)
  const schedule = buildInitialSchedule(
    2026,
    10,
    employees,
    'manha',
    'Motorista',
    5,
    '4x1',
    savedAssignments
  );

  // Cada colaborador tem exatamente 6 folgas (DF) em 30 dias e no máximo 4 dias seguidos trabalhados
  for (const emp of employees) {
    const empDays = schedule[emp.id];
    let dfCount = 0;
    let streak = 0;
    let maxStreak = 0;
    for (let d = 1; d <= 30; d++) {
      if (empDays[d]) {
        dfCount++;
        streak = 0;
      } else {
        streak++;
        maxStreak = Math.max(maxStreak, streak);
      }
    }
    assert.equal(dfCount, 6, `${emp.name} deve ter 6 DF em 30 dias`);
    assert.ok(maxStreak <= 4, `${emp.name} ultrapassou 4 dias seguidos (streak=${maxStreak})`);
  }

  // Cobertura diária: com 36 ativos em 5 equipes ([7,7,7,7,8]), todo dia tem 7 ou 8 DF e 28 ou 29 trabalhando
  for (let d = 1; d <= 30; d++) {
    const dfToday = employees.filter((e) => schedule[e.id][d]).length;
    const workingToday = 36 - dfToday;
    assert.ok(dfToday === 7 || dfToday === 8, `Dia ${d}: DF=${dfToday}`);
    assert.ok(workingToday === 28 || workingToday === 29, `Dia ${d}: trabalhando=${workingToday}`);
  }
});

test('continuidade da escala 4x1 na virada de mês nunca excede 4 dias seguidos de trabalho', () => {
  const empIds = ['e1', 'e2'];
  for (let lastOffDay = 26; lastOffDay <= 30; lastOffDay++) {
    const prevMonth = {};
    for (const id of empIds) {
      prevMonth[id] = {};
      for (let d = 1; d <= 30; d++) {
        prevMonth[id][d] = ((d - lastOffDay) % 5 + 5) % 5 === 0;
      }
    }

    const continuity = computeTeamContinuityOffDays(prevMonth, empIds, 30, '4x1', 1);
    const decDays = buildTeamMonthOffDays(31, '4x1', continuity);

    // Soma sequência de trabalho do fim de Nov até fim de Dez
    let streak = 0;
    for (let d = 25; d <= 30; d++) {
      streak = prevMonth['e1'][d] ? 0 : streak + 1;
    }
    for (let d = 1; d <= 31; d++) {
      if (decDays[d]) {
        streak = 0;
      } else {
        streak++;
        assert.ok(streak <= 4, `lastOffDay=${lastOffDay}, Dez dia ${d}: streak=${streak} > 4`);
      }
    }
  }
});

test('Folga Variável (FV) é contabilizada no Efetivo Diário e preservada ao mudar de equipe', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => store.get(k) || null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    get length() { return store.size; },
    key: (i) => Array.from(store.keys())[i] || null,
  };

  const shift = { id: 'manha', title: 'Escala Turno Manhã', emoji: '🌅', timeRange: '06:00 — 14:00' };
  const employees = [
    { id: 'c1', name: 'Carlos', registration: '101', role: 'Conferente de Navio', shiftId: 'manha' },
    { id: 'c2', name: 'Bruno', registration: '102', role: 'Conferente de Navio', shiftId: 'manha' },
    { id: 'c3', name: 'Diego', registration: '103', role: 'Conferente de Navio', shiftId: 'manha' },
  ];

  // c1 com DF (true), c2 com FV manual ('FOLGA_VARIAVEL'), c3 trabalhando (false) no dia 10/11/2026
  const schedule = {
    '2026-10': {
      c1: { 10: true },
      c2: { 10: 'FOLGA_VARIAVEL' },
      c3: { 10: false },
    },
  };
  globalThis.localStorage.setItem('escala_db_schedules_v4_manha_Conferente_de_Navio', JSON.stringify(schedule));

  const staffing = computeDailyStaffing(shift, new Date(2026, 10, 10), employees);
  const confRow = staffing.rows.find((r) => r.key === 'conferentes');
  assert.equal(confRow.folga, 2, 'DF + FV devem contar como 2 folgas no Painel Efetivo Diário');
  assert.equal(confRow.disponivel, 1, 'Apenas c3 trabalhando (1 disponível)');
  assert.equal(confRow.employees.find((e) => e.employee.id === 'c2').status, 'FOLGA_VARIAVEL');

  // Transferência de equipe preserva FV manual no dia 10
  const transferred = buildTransferredEmployeeSchedule({
    daysInMonth: 30,
    year: 2026,
    month: 10,
    targetTeamId: 1,
    targetTeamMemberIds: ['c1'],
    sourceEmpId: 'c2',
    monthSchedule: schedule['2026-10'],
    scaleType: '4x1',
    numTeams: 5,
  });
  assert.equal(transferred[10], 'FOLGA_VARIAVEL');
});
