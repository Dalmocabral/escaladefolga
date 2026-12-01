import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const testDir = dirname(fileURLToPath(import.meta.url));
const genderSourcePath = resolve(testDir, '../src/utils/gender.ts');
const teamsSourcePath = resolve(testDir, '../src/utils/teams.ts');
const importSourcePath = resolve(testDir, '../src/utils/employeeImport.ts');
const tempDir = await mkdtemp(join(tmpdir(), 'escala-gender-tests-'));
after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const tscBinary = resolve(testDir, `../node_modules/.bin/${process.platform === 'win32' ? 'tsc.cmd' : 'tsc'}`);
execFileSync(
  tscBinary,
  [
    genderSourcePath,
    teamsSourcePath,
    importSourcePath,
    '--target', 'ES2022',
    '--module', 'CommonJS',
    '--ignoreConfig',
    '--skipLibCheck',
    '--outDir', tempDir,
  ],
  { cwd: resolve(testDir, '..'), stdio: 'pipe', shell: process.platform === 'win32' }
);

const req = createRequire(import.meta.url);
const { detectGenderFromName, resolveEmployeeGender, applyFemaleBiweeklySundayRule } = req(
  join(tempDir, 'utils', 'gender.js')
);
const { buildInitialSchedule, distributeEmployeesToTeams } = req(
  join(tempDir, 'utils', 'teams.js')
);
const { parseImportedEmployeesRows } = req(
  join(tempDir, 'utils', 'employeeImport.js')
);

test('detectGenderFromName identifica corretamente nomes brasileiros, exceções e casos ambíguos', () => {
  assert.equal(detectGenderFromName('Manouche Yasmin'), 'F');
  assert.equal(detectGenderFromName('Yasmin Oliveira'), 'F');
  assert.equal(detectGenderFromName('Beatriz Santos'), 'F');
  assert.equal(detectGenderFromName('Raquel Costa'), 'F');
  assert.equal(detectGenderFromName('Simone Lima'), 'F');
  assert.equal(detectGenderFromName('Cristiane Almeida'), 'F');
  assert.equal(detectGenderFromName('Maria José da Silva'), 'F');

  assert.equal(detectGenderFromName('Dalmo Cabral'), 'M');
  assert.equal(detectGenderFromName('Djalma Santos'), 'M');
  assert.equal(detectGenderFromName('Luca Ferreira'), 'M');
  assert.equal(detectGenderFromName('Cauã Mendes'), 'M');
  assert.equal(detectGenderFromName('Joshua Pereira'), 'M');
  assert.equal(detectGenderFromName('Carlos Eduardo Silva'), 'M');

  assert.equal(detectGenderFromName('Ariel'), null);
  assert.equal(detectGenderFromName('Cris'), null);
  assert.equal(detectGenderFromName('teste1'), null);
  assert.equal(detectGenderFromName('Cris Maria'), 'F');
});

test('resolveEmployeeGender prioriza definição manual sobre detecção automática', () => {
  assert.deepEqual(resolveEmployeeGender({ name: 'Ariel', gender: 'F' }), {
    gender: 'F',
    source: 'manual',
  });
  assert.deepEqual(resolveEmployeeGender({ name: 'Carlos Silva' }, 'F'), {
    gender: 'F',
    source: 'manual',
  });
  assert.deepEqual(resolveEmployeeGender({ name: 'Beatriz Souza' }), {
    gender: 'F',
    source: 'auto',
  });
  assert.deepEqual(resolveEmployeeGender({ name: 'teste1' }), {
    gender: null,
    source: 'unknown',
  });
});

test('parseImportedEmployeesRows lê coluna opcional de Sexo e usa detecção automática como fallback', () => {
  const rows = [
    ['Matrícula', 'Nome', 'Função', 'Sexo'],
    ['2001', 'Beatriz Costa', 'Motorista', ''],
    ['2002', 'Ariel Souza', 'Motorista', 'F'],
    ['2003', 'Carlos Lima', 'Motorista', 'M'],
    ['2004', 'teste99', 'Motorista', ''],
  ];

  const preview = parseImportedEmployeesRows(rows, [], 'manha');
  assert.equal(preview.valid.length, 4);
  assert.equal(preview.valid[0].gender, 'F');
  assert.equal(preview.valid[0].genderSource, 'auto');
  assert.equal(preview.valid[1].gender, 'F');
  assert.equal(preview.valid[1].genderSource, 'sheet');
  assert.equal(preview.valid[2].gender, 'M');
  assert.equal(preview.valid[2].genderSource, 'sheet');
  assert.equal(preview.valid[3].gender, undefined);
  assert.equal(preview.valid[3].genderSource, 'unknown');
});

test('applyFemaleBiweeklySundayRule garante revezamento dominical quinzenal (Art. 386 CLT) sem estourar 6 dias seguidos', () => {
  const employees = [
    { id: 'f1', name: 'Ana Paula', registration: '101', role: 'Motorista', shiftId: 'manha' },
    { id: 'f2', name: 'Beatriz Lima', registration: '102', role: 'Motorista', shiftId: 'manha' },
    { id: 'm1', name: 'Carlos Eduardo', registration: '103', role: 'Motorista', shiftId: 'manha' },
    { id: 'm2', name: 'Diego Souza', registration: '104', role: 'Motorista', shiftId: 'manha' },
    { id: 'm3', name: 'Eduardo Rocha', registration: '105', role: 'Motorista', shiftId: 'manha' },
    { id: 'm4', name: 'Fabio Alves', registration: '106', role: 'Motorista', shiftId: 'manha' },
    { id: 'm5', name: 'Gabriel Dias', registration: '107', role: 'Motorista', shiftId: 'manha' },
  ];

  const teams = distributeEmployeesToTeams(employees, 7);
  const assignments = Object.fromEntries(teams.map(({ team, members }) => [team.id, members.map((m) => m.id)]));

  const baseDec = buildInitialSchedule(
    2026,
    11,
    employees,
    'manha',
    'Motorista',
    7,
    '5x2',
    assignments,
    undefined,
    'weekly_rotation',
    'interleaved'
  );

  // Simula que f1 e f2 trabalharam no último domingo de novembro (29/11/2026)
  const prevNov = {
    f1: { 27: false, 28: false, 29: false, 30: true },
    f2: { 27: false, 28: false, 29: false, 30: false },
  };

  const adjusted = applyFemaleBiweeklySundayRule({
    employees,
    schedule: baseDec,
    year: 2026,
    month: 11,
    scaleType: '5x2',
    previousMonthSchedule: prevNov,
    previousMonthDays: 30,
  });

  const decSundays = [6, 13, 20, 27];

  for (const femaleId of ['f1', 'f2']) {
    // Como trabalhou 29/11, primeiro domingo de dez (06/12) tem que ser folga
    assert.equal(adjusted[femaleId][6], true, `${femaleId} deve folgar dia 06/12 após trabalhar 29/11`);

    // Nunca pode trabalhar 2 domingos consecutivos em dezembro
    for (let i = 0; i < decSundays.length - 1; i++) {
      const s1 = decSundays[i];
      const s2 = decSundays[i + 1];
      assert.ok(
        adjusted[femaleId][s1] === true || adjusted[femaleId][s2] === true,
        `${femaleId} não pode trabalhar domingos seguidos (${s1} e ${s2})`
      );
    }

    // Semanas completas Seg-Dom de dezembro (07-13, 14-20, 21-27) mantêm 2 folgas por troca semanal
    for (const [start, end] of [
      [7, 13],
      [14, 20],
      [21, 27],
    ]) {
      let offCount = 0;
      for (let d = start; d <= end; d++) {
        if (adjusted[femaleId][d] === true) offCount++;
      }
      assert.equal(offCount, 2, `${femaleId} semana ${start}-${end} deve manter 2 folgas`);
    }

    // Nenhum período ultrapassa 6 dias consecutivos trabalhados
    let streak = 0;
    for (let d = 1; d <= 31; d++) {
      if (adjusted[femaleId][d] === true) {
        streak = 0;
      } else {
        streak++;
        assert.ok(streak <= 6, `${femaleId} dia ${d} ultrapassou 6 dias seguidos`);
      }
    }
  }

  // Colaboradores masculinos permanecem inalterados pela regra Art. 386
  for (const maleId of ['m1', 'm2', 'm3', 'm4', 'm5']) {
    assert.deepEqual(adjusted[maleId], baseDec[maleId]);
  }
});
