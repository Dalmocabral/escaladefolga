import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtemp, rename, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const testDir = dirname(fileURLToPath(import.meta.url));
const sourcePath = resolve(testDir, '../src/utils/teams.ts');
const tempDir = await mkdtemp(join(tmpdir(), 'escala-5x2-tests-'));
after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});
const tscBinary = resolve(testDir, `../node_modules/.bin/${process.platform === 'win32' ? 'tsc.cmd' : 'tsc'}`);
execFileSync(tscBinary, [
  sourcePath,
  '--target', 'ES2022',
  '--module', 'ES2022',
  '--moduleResolution', 'Bundler',
  '--ignoreConfig',
  '--skipLibCheck',
  '--outDir', tempDir,
], { cwd: resolve(testDir, '..'), stdio: 'pipe', shell: process.platform === 'win32' });
const modulePath = join(tempDir, 'teams.mjs');
await rename(join(tempDir, 'utils', 'teams.js'), modulePath);
const { buildInitialSchedule, distributeEmployeesToTeams, enforce5x2TeamContinuity, isTeamOff5x2 } = await import(
  pathToFileURL(modulePath).href
);

const DAY_MS = 24 * 60 * 60 * 1000;

function* dateRange(start, end) {
  for (let date = new Date(start); date < end; date.setUTCDate(date.getUTCDate() + 1)) {
    yield new Date(date);
  }
}

function isOff(date, teamId, rotationMode, offDayStyle) {
  return isTeamOff5x2(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    teamId,
    rotationMode,
    offDayStyle
  );
}

test('sete equipes têm exatamente duas equipes de folga por dia e respeitam o máximo de dias seguidos', () => {
  const start = new Date(Date.UTC(2024, 0, 1));
  const end = new Date(Date.UTC(2031, 0, 1));
  const expectedRuns = {
    'fixed/consecutive': 5,
    'weekly_rotation/consecutive': 6,
    'fixed/interleaved': 4,
    'weekly_rotation/interleaved': 4,
  };

  for (const offDayStyle of ['consecutive', 'interleaved']) {
    for (const rotationMode of ['fixed', 'weekly_rotation']) {
      let maxWorkRun = 0;
      let consecutiveOffCount = 0;
      for (let teamId = 0; teamId < 7; teamId++) {
        let workRun = 0;
        let prevWasOff = false;
        for (const date of dateRange(start, end)) {
          const off = isOff(date, teamId, rotationMode, offDayStyle);
          if (off && prevWasOff) {
            consecutiveOffCount++;
          }
          prevWasOff = off;
          if (off) {
            workRun = 0;
          } else {
            workRun++;
            maxWorkRun = Math.max(maxWorkRun, workRun);
          }
        }
      }
      assert.equal(maxWorkRun, expectedRuns[`${rotationMode}/${offDayStyle}`]);
      if (offDayStyle === 'interleaved') {
        assert.equal(consecutiveOffCount, 0, `interleaved não pode ter folgas consecutivas em ${rotationMode}`);
      }

      for (const date of dateRange(start, end)) {
        const teamsOff = Array.from({ length: 7 }, (_, teamId) => teamId).filter((teamId) =>
          isOff(date, teamId, rotationMode, offDayStyle)
        ).length;
        assert.equal(teamsOff, 2, `${date.toISOString()} ${rotationMode}/${offDayStyle}`);
      }
    }
  }
});

test('rotação semanal muda o par em equipes de 2 a 6 e percorre os sete pares', () => {
  const anchorSunday = new Date(Date.UTC(2026, 10, 1));
  for (let teamCount = 2; teamCount <= 6; teamCount++) {
    for (let teamId = 0; teamId < teamCount; teamId++) {
      const weeklyPairs = [];
      for (let week = 0; week < 7; week++) {
        const sunday = new Date(anchorSunday.getTime() + week * 7 * DAY_MS);
        const pair = [];
        for (let weekday = 0; weekday < 7; weekday++) {
          const date = new Date(sunday.getTime() + weekday * DAY_MS);
          if (isOff(date, teamId, 'weekly_rotation', 'consecutive')) {
            pair.push(date.getUTCDay());
          }
        }
        assert.equal(pair.length, 2);
        weeklyPairs.push(pair.join(','));
      }
      assert.equal(new Set(weeklyPairs).size, 7, `equipe ${teamId} em ${teamCount} equipes`);
    }
  }
});

test('padrão fixo mantém os mesmos dias da semana na virada de mês e ano', () => {
  for (let teamId = 0; teamId < 7; teamId++) {
    const weekdaysFor = (month, year = 2026) => {
      const start = new Date(Date.UTC(year, month, 1));
      const end = new Date(Date.UTC(year, month + 1, 1));
      return new Set(
        [...dateRange(start, end)]
          .filter((date) => isOff(date, teamId, 'fixed', 'consecutive'))
          .map((date) => date.getUTCDay())
      );
    };
    assert.deepEqual([...weekdaysFor(10)].sort(), [...weekdaysFor(11)].sort());
    assert.deepEqual([...weekdaysFor(11)].sort(), [...weekdaysFor(0, 2027)].sort());
  }
});

test('gerador inicial aplica os dois estilos e os modos fixo/rotativo para sete equipes', () => {
  const employees = Array.from({ length: 7 }, (_, index) => ({
    id: `driver-${index}`,
    shiftId: 'shift-a',
    role: 'Motorista',
  }));
  const assignments = Object.fromEntries(employees.map((employee, index) => [index, [employee.id]]));

  for (const rotationMode of ['fixed', 'weekly_rotation']) {
    for (const offDayStyle of ['consecutive', 'interleaved']) {
      const schedules = buildInitialSchedule(
        2026,
        10,
        employees,
        'shift-a',
        'Motorista',
        7,
        '5x2',
        assignments,
        undefined,
        rotationMode,
        offDayStyle
      );
      for (let day = 1; day <= 30; day++) {
        const offCount = employees.filter((employee) => schedules[employee.id][day]).length;
        assert.equal(offCount, 2, `${rotationMode}/${offDayStyle}, dia ${day}`);
      }
    }
  }
});

test('continuidade cria descanso no novo mês após edições que removem folgas anteriores', () => {
  const previousMonth = {};
  for (let day = 1; day <= 30; day++) {
    previousMonth[day] = isOff(new Date(Date.UTC(2026, 10, day)), 0, 'weekly_rotation', 'consecutive');
  }
  previousMonth[26] = false;
  previousMonth[27] = false;

  const targetMonth = {};
  for (let day = 1; day <= 31; day++) {
    targetMonth[day] = isOff(new Date(Date.UTC(2026, 11, day)), 0, 'weekly_rotation', 'consecutive');
  }

  const adjusted = enforce5x2TeamContinuity(
    targetMonth,
    ['driver-0'],
    { 'driver-0': previousMonth },
    30
  );
  assert.equal(adjusted[1], true);

  let workRun = 0;
  let maxTargetMonthWorkRun = 0;
  for (let day = 1; day <= 31; day++) {
    if (adjusted[day]) workRun = 0;
    else {
      workRun++;
      maxTargetMonthWorkRun = Math.max(maxTargetMonthWorkRun, workRun);
    }
  }
  assert.ok(maxTargetMonthWorkRun <= 6);
});

test('40 colaboradores em sete equipes e três férias mantêm entre 25 e 30 disponíveis', () => {
  const employees = Array.from({ length: 40 }, (_, index) => ({ id: `driver-${index}` }));
  const teams = distributeEmployeesToTeams(employees, 7);
  assert.deepEqual(teams.map(({ members }) => members.length), [5, 5, 6, 6, 6, 6, 6]);

  const vacationIds = ['driver-0', 'driver-16', 'driver-34'];
  const vacationTeamIds = vacationIds.map((id) =>
    teams.find(({ members }) => members.some((employee) => employee.id === id)).team.id
  );
  assert.equal(new Set(vacationTeamIds).size, 3);
  const expectedRanges = {
    consecutive: { scheduled: [28, 30], available: [25, 30] },
    interleaved: { scheduled: [28, 29], available: [25, 29] },
  };

  for (const offDayStyle of ['consecutive', 'interleaved']) {
    let minScheduled = Infinity;
    let maxScheduled = 0;
    let minAvailable = Infinity;
    let maxAvailable = 0;

    for (let day = 1; day <= 30; day++) {
      const date = new Date(Date.UTC(2026, 10, day));
      const scheduled = teams.reduce(
        (total, team) =>
          total + (isOff(date, team.team.id, 'weekly_rotation', offDayStyle) ? 0 : team.members.length),
        0
      );
      const employeesOnLeave = day >= 10 && day <= 24
        ? vacationIds.filter((id) => {
            const team = teams.find(({ members }) => members.some((employee) => employee.id === id));
            return team && !isOff(date, team.team.id, 'weekly_rotation', offDayStyle);
          }).length
        : 0;
      const available = scheduled - employeesOnLeave;
      minScheduled = Math.min(minScheduled, scheduled);
      maxScheduled = Math.max(maxScheduled, scheduled);
      minAvailable = Math.min(minAvailable, available);
      maxAvailable = Math.max(maxAvailable, available);
    }

    assert.deepEqual(
      [minScheduled, maxScheduled],
      expectedRanges[offDayStyle].scheduled,
      `${offDayStyle}: escalados antes das férias`
    );
    assert.deepEqual(
      [minAvailable, maxAvailable],
      expectedRanges[offDayStyle].available,
      `${offDayStyle}: disponíveis depois das férias`
    );
  }
});

test('continuidade na escala 5x2 intercalada não gera folgas consecutivas nem 3 folgas em 7 dias', () => {
  const previousMonth = {
    26: false, 27: false, 28: false, 29: false, 30: false
  };

  const targetMonth = {};
  for (let day = 1; day <= 31; day++) {
    targetMonth[day] = isOff(new Date(Date.UTC(2026, 11, day)), 0, 'weekly_rotation', 'interleaved');
  }

  const adjusted = enforce5x2TeamContinuity(
    targetMonth,
    ['driver-0'],
    { 'driver-0': previousMonth },
    30,
    'interleaved'
  );

  assert.equal(adjusted[1], true);
  assert.equal(adjusted[2], false);
  assert.equal(adjusted[3], false);
  assert.equal(adjusted[4], true);

  for (let day = 1; day < 31; day++) {
    assert.ok(!(adjusted[day] && adjusted[day + 1]), `Dia ${day} e ${day + 1} não podem ser folgas consecutivas`);
  }

  const first7OffCount = [1, 2, 3, 4, 5, 6, 7].filter((d) => adjusted[d]).length;
  assert.equal(first7OffCount, 2, 'Primeiros 7 dias devem ter exatamente 2 folgas na escala 5x2');

  let streak = 5;
  for (let day = 1; day <= 31; day++) {
    if (!adjusted[day]) {
      streak++;
      assert.ok(streak <= 6, `Dia ${day} ultrapassou 6 dias seguidos de trabalho`);
    } else {
      streak = 0;
    }
  }
});

test('distribuição inteligente equilibra colaboradores ativos (5 equipes de 5 e 2 de 6) com 3 férias em 40 colaboradores', () => {
  const employees = Array.from({ length: 40 }, (_, index) => ({ id: `driver-${index}` }));
  const vacationIds = ['driver-0', 'driver-16', 'driver-34'];
  const teams = distributeEmployeesToTeams(employees, 7, vacationIds);

  const activeSizes = teams.map(
    ({ members }) => members.filter((m) => !vacationIds.includes(m.id)).length
  );
  const totalSizes = teams.map(({ members }) => members.length);

  // Exatamente 5 equipes de 5 ativos e 2 equipes de 6 ativos (nenhuma equipe com 4!)
  assert.equal(activeSizes.filter((s) => s === 5).length, 5);
  assert.equal(activeSizes.filter((s) => s === 6).length, 2);
  assert.equal(activeSizes.filter((s) => s === 4).length, 0);

  // Diferença entre equipes é no máximo 1 (tanto ativo quanto total)
  assert.ok(Math.max(...totalSizes) - Math.min(...totalSizes) <= 1);
  assert.ok(Math.max(...activeSizes) - Math.min(...activeSizes) <= 1);
});

test('especificação técnica 5x2 rotativa intercalada: checklist de validação em Dezembro/2026', () => {
  // 1. Cada fatia de 7 dias completos ([0:7], [7:14], [14:21], [21:28]) tem exatamente 2 folgas para todo colaborador
  // 2. A maior sequência contínua de trabalho tem comprimento <= 4
  // 3. Efetivo ativo trabalhando sempre entre 25 e 27 colaboradores por dia
  // 4. Zero folgas consecutivas dentro ou entre semanas
  const employees = Array.from({ length: 40 }, (_, index) => ({ id: `emp-${index}` }));
  const vacationIds = ['emp-0', 'emp-1', 'emp-2']; // 3 em férias, 37 ativos
  const teams = distributeEmployeesToTeams(employees, 7, vacationIds);

  const activeEmployees = employees.filter((e) => !vacationIds.includes(e.id));
  assert.equal(activeEmployees.length, 37);

  for (let teamId = 0; teamId < 7; teamId++) {
    const monthSchedule = [];
    for (let day = 1; day <= 31; day++) {
      monthSchedule.push(isOff(new Date(Date.UTC(2026, 11, day)), teamId, 'weekly_rotation', 'interleaved'));
    }

    // Fatias de 7 dias completos
    assert.equal(monthSchedule.slice(0, 7).filter(Boolean).length, 2, `Equipe ${teamId} fatia 1-7`);
    assert.equal(monthSchedule.slice(7, 14).filter(Boolean).length, 2, `Equipe ${teamId} fatia 8-14`);
    assert.equal(monthSchedule.slice(14, 21).filter(Boolean).length, 2, `Equipe ${teamId} fatia 15-21`);
    assert.equal(monthSchedule.slice(21, 28).filter(Boolean).length, 2, `Equipe ${teamId} fatia 22-28`);

    // Zero folgas consecutivas
    for (let i = 0; i < 30; i++) {
      assert.ok(!(monthSchedule[i] && monthSchedule[i + 1]), `Equipe ${teamId} dias ${i + 1} e ${i + 2} folgas adjacentes`);
    }

    // Sequência máxima de trabalho <= 4
    let streak = 0;
    for (let i = 0; i < 31; i++) {
      if (!monthSchedule[i]) {
        streak++;
        assert.ok(streak <= 4, `Equipe ${teamId} dia ${i + 1} ultrapassou 4 dias trabalhados seguidos (streak=${streak})`);
      } else {
        streak = 0;
      }
    }
  }

  // Cobertura diária cravada entre floor(5*37/7)=26 e ceil(5*37/7)=27 em Dezembro/2026
  for (let day = 1; day <= 31; day++) {
    const date = new Date(Date.UTC(2026, 11, day));
    let workingCount = 0;
    teams.forEach(({ team, members }) => {
      const activeMembers = members.filter((m) => !vacationIds.includes(m.id));
      const off = isOff(date, team.id, 'weekly_rotation', 'interleaved');
      if (!off) {
        workingCount += activeMembers.length;
      }
    });
    assert.ok(workingCount >= 26 && workingCount <= 27, `Dia ${day}: trabalhando=${workingCount} fora da faixa estrita 26-27`);
  }
});

test('escala 5x2 rotativa intercalada garante estabilidade estrita [floor(5N/7), ceil(5N/7)] para qualquer N', () => {
  const cases = [
    { total: 25, vacCount: 2 }, // 23 ativos -> trab sempre 16 ou 17
    { total: 20, vacCount: 2 }, // 18 ativos -> trab sempre 12 ou 13
    { total: 19, vacCount: 2 }, // 17 ativos -> trab sempre 12 ou 13
    { total: 11, vacCount: 1 }, // 10 ativos -> trab sempre 7 ou 8
    { total: 10, vacCount: 1 }, // 9 ativos  -> trab sempre 6 ou 7
    { total: 9,  vacCount: 1 }, // 8 ativos  -> trab sempre 5 ou 6
    { total: 7,  vacCount: 0 }, // 7 ativos  -> trab sempre 5
    { total: 5,  vacCount: 0 }, // 5 ativos  -> trab sempre 3 ou 4
  ];

  for (const c of cases) {
    const activeTotal = c.total - c.vacCount;
    const minExpected = Math.floor((5 * activeTotal) / 7);
    const maxExpected = Math.ceil((5 * activeTotal) / 7);

    const emps = Array.from({ length: c.total }, (_, i) => ({ id: `colab-${i}` }));
    const vacIds = emps.slice(0, c.vacCount).map((e) => e.id);
    const teams = distributeEmployeesToTeams(emps, 7, vacIds);

    const activeSizes = teams.map(
      ({ members }) => members.filter((m) => !vacIds.includes(m.id)).length
    );
    // Balanceamento de ativos nunca difere em mais de 1
    assert.ok(
      Math.max(...activeSizes) - Math.min(...activeSizes) <= 1,
      `Total ${c.total}: ativos desbalanceados`
    );

    // Validação diária em Dezembro/2026: oscilação máxima estrita de 1 colaborador
    for (let day = 1; day <= 31; day++) {
      const date = new Date(Date.UTC(2026, 11, day));
      let workingCount = 0;
      teams.forEach(({ team, members }) => {
        const activeMembers = members.filter((m) => !vacIds.includes(m.id));
        const off = isOff(date, team.id, 'weekly_rotation', 'interleaved');
        if (!off) workingCount += activeMembers.length;
      });
      assert.ok(
        workingCount >= minExpected && workingCount <= maxExpected,
        `Total ${c.total} (${activeTotal} ativos), dia ${day}: trabalhando=${workingCount} fora da faixa estrita [${minExpected}, ${maxExpected}]`
      );
    }
  }
});
