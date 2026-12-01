import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const testDir = dirname(fileURLToPath(import.meta.url));
const tempDir = await mkdtemp(join(tmpdir(), 'escala-hr-audit-'));
after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const tscBinary = resolve(testDir, `../node_modules/.bin/${process.platform === 'win32' ? 'tsc.cmd' : 'tsc'}`);
execFileSync(
  tscBinary,
  [
    resolve(testDir, '../src/utils/teams.ts'),
    resolve(testDir, '../src/utils/gender.ts'),
    '--target', 'ES2022',
    '--module', 'CommonJS',
    '--ignoreConfig',
    '--skipLibCheck',
    '--outDir', tempDir,
  ],
  { cwd: resolve(testDir, '..'), stdio: 'pipe', shell: process.platform === 'win32' }
);

const req = createRequire(import.meta.url);
const {
  distributeEmployeesToTeams,
  buildInitialSchedule,
  enforce5x2TeamContinuity,
  syncTeamAssignmentsWithEmployees,
  moveEmployeeInTeamAssignments,
  buildTransferredEmployeeSchedule,
} = req(join(tempDir, 'utils', 'teams.js'));
const { applyFemaleBiweeklySundayRule } = req(join(tempDir, 'utils', 'gender.js'));

const ROLE_PROFILES = [
  { role: 'Motorista (Manhã/Noite)', total: 40, vacCount: 4 },
  { role: 'Operador de RTG (Manhã)', total: 17, vacCount: 0 },
  { role: 'Operador de Bloco (Noite)', total: 12, vacCount: 0 },
  { role: 'Operador de Bloco (Manhã)', total: 11, vacCount: 2 },
  { role: 'Assistente de Pátio / Reach Stacker', total: 10, vacCount: 0 },
  { role: 'Operador de Portêiner (Manhã)', total: 9, vacCount: 0 },
  { role: 'Operador de Bloco (Tarde)', total: 8, vacCount: 0 },
  { role: 'Auxiliar de Pátio (Manhã)', total: 7, vacCount: 0 },
  { role: 'Conferente de Navio (Manhã)', total: 6, vacCount: 0 },
  { role: 'Estivador (Manhã)', total: 5, vacCount: 0 },
  { role: 'Material (Manhã)', total: 4, vacCount: 0 },
];

test('auditoria RH 5x2 Intercalada: todas as faixas operacionais (4 a 40 colaboradores) cumprem Seg-Dom, teto <= 4 dias e cobertura ótima', () => {
  const segDomWeeks = [
    [7, 13],
    [14, 20],
    [21, 27],
  ];
  const decSundays = [6, 13, 20, 27];

  for (const profile of ROLE_PROFILES) {
    const employees = Array.from({ length: profile.total }, (_, i) => ({
      id: `${profile.total}-${i + 1}`,
      name: i === 0 ? 'Ana Paula' : `Colaborador ${i + 1}`,
      registration: String(1000 + i),
      role: profile.role,
      shiftId: 'manha',
    }));
    const vacIds = employees.slice(0, profile.vacCount).map((e) => e.id);
    const teams = distributeEmployeesToTeams(employees, 7, vacIds);
    const assignments = Object.fromEntries(teams.map(({ team, members }) => [team.id, members.map((m) => m.id)]));

    const schedule = buildInitialSchedule(
      2026,
      11,
      employees,
      'manha',
      profile.role,
      7,
      '5x2',
      assignments,
      undefined,
      'weekly_rotation',
      'interleaved'
    );

    for (const emp of employees) {
      let streak = 0;
      for (let d = 1; d <= 31; d++) {
        if (schedule[emp.id][d]) {
          streak = 0;
          assert.ok(!schedule[emp.id][d + 1], `${profile.role}: folgas consecutivas proibidas na intercalada`);
        } else {
          streak++;
          assert.ok(streak <= 4, `${profile.role}: sequência ${streak} > 4 dias`);
        }
      }

      for (const [wStart, wEnd] of segDomWeeks) {
        let offs = 0;
        for (let d = wStart; d <= wEnd; d++) {
          if (schedule[emp.id][d]) offs++;
        }
        assert.equal(offs, 2, `${profile.role}: semana ${wStart}-${wEnd} deve ter exatamente 2 folgas`);
      }

      const sunOffs = decSundays.filter((sd) => schedule[emp.id][sd]).length;
      assert.ok(sunOffs >= 1, `${profile.role}: todo colaborador tem pelo menos 1 domingo em Dezembro`);
    }

    const optMin = Math.floor((5 * profile.total) / 7);
    const optMax = Math.ceil((5 * profile.total) / 7);
    for (let d = 1; d <= 31; d++) {
      const working = employees.filter((e) => !schedule[e.id][d]).length;
      assert.ok(
        working >= optMin && working <= optMax,
        `${profile.role} dia ${d}: trabalhando=${working} fora de [${optMin}, ${optMax}]`
      );
    }

    // Testa também ativação opcional do Art. 386 CLT para a colaboradora Ana Paula
    const art386Sched = applyFemaleBiweeklySundayRule({
      employees,
      schedule,
      year: 2026,
      month: 11,
      scaleType: '5x2',
    });
    for (let i = 0; i < decSundays.length - 1; i++) {
      assert.ok(
        art386Sched[employees[0].id][decSundays[i]] || art386Sched[employees[0].id][decSundays[i + 1]],
        `${profile.role}: Art. 386 deve evitar 2 domingos seguidos`
      );
    }
  }
});

test('auditoria RH 5x2 Consecutiva e Continuidade Nov->Dez: respeitam <= 6 dias seguidos e preservação de equipe em todas as faixas', () => {
  for (const profile of ROLE_PROFILES) {
    const employees = Array.from({ length: profile.total }, (_, i) => ({
      id: `c-${profile.total}-${i + 1}`,
      name: `Colaborador ${i + 1}`,
      registration: String(2000 + i),
      role: profile.role,
      shiftId: 'manha',
    }));
    const teams = distributeEmployeesToTeams(employees, 7);
    const assignments = Object.fromEntries(teams.map(({ team, members }) => [team.id, members.map((m) => m.id)]));

    const consecSchedule = buildInitialSchedule(
      2026,
      11,
      employees,
      'manha',
      profile.role,
      7,
      '5x2',
      assignments,
      undefined,
      'weekly_rotation',
      'consecutive'
    );

    for (const emp of employees) {
      let streak = 0;
      for (let d = 1; d <= 31; d++) {
        if (consecSchedule[emp.id][d]) streak = 0;
        else {
          streak++;
          assert.ok(streak <= 6, `${profile.role} Consecutiva: sequência ${streak} > 6 dias`);
        }
      }
    }

    // Continuidade com pior caso no fim de novembro (5 dias trabalhados 26..30)
    const prevWorst = Object.fromEntries(
      employees.map((e) => [e.id, { 26: false, 27: false, 28: false, 29: false, 30: false }])
    );
    for (const { members } of teams) {
      if (members.length === 0) continue;
      const ids = members.map((m) => m.id);
      const baseTeamDays = Object.fromEntries(
        Array.from({ length: 31 }, (_, idx) => [idx + 1, Boolean(consecSchedule[ids[0]][idx + 1])])
      );
      const adj = enforce5x2TeamContinuity(baseTeamDays, ids, prevWorst, 30, 'consecutive');
      let streak = 5;
      for (let d = 1; d <= 31; d++) {
        if (adj[d]) streak = 0;
        else {
          streak++;
          assert.ok(streak <= 6, `${profile.role} Continuidade: dia ${d} excedeu 6 dias`);
        }
      }
    }

    // Movimentação manual + novo cadastro mantém colaborador na equipe escolhida
    const targetEmp = employees[0].id;
    const moved = moveEmployeeInTeamAssignments(assignments, 7, targetEmp, 6);
    const afterHire = syncTeamAssignmentsWithEmployees(moved, 7, [{ id: '1796999999999' }, ...employees]);
    assert.ok(afterHire.updated[6].includes(targetEmp), `${profile.role}: colaborador movido deve ficar fixo na equipe 6`);

    const transferred = buildTransferredEmployeeSchedule({
      daysInMonth: 31,
      year: 2026,
      month: 11,
      targetTeamId: 6,
      targetTeamMemberIds: moved[6],
      sourceEmpId: targetEmp,
      monthSchedule: consecSchedule,
      scaleType: '5x2',
      numTeams: 7,
      offDayStyle: 'consecutive',
      rotationMode: 'weekly_rotation',
    });
    assert.equal(Object.keys(transferred).length, 31);
  }
});
