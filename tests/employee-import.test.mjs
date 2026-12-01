import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';

const testDir = dirname(fileURLToPath(import.meta.url));
const tempDir = await mkdtemp(join(tmpdir(), 'escala-import-tests-'));
after(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

const tscBinary = resolve(testDir, `../node_modules/.bin/${process.platform === 'win32' ? 'tsc.cmd' : 'tsc'}`);
execFileSync(tscBinary, [
  resolve(testDir, '../src/utils/employeeImport.ts'),
  '--target', 'ES2022',
  '--module', 'CommonJS',
  '--ignoreConfig',
  '--skipLibCheck',
  '--outDir', tempDir,
], { cwd: resolve(testDir, '..'), stdio: 'pipe', shell: process.platform === 'win32' });

const req = createRequire(import.meta.url);
const importModule = req(join(tempDir, 'utils', 'employeeImport.js'));
const { normalizeRoleName, parseCsvText, parseImportedEmployeesRows } = importModule;

test('normalizeRoleName reconhece variações, sem acento e apelidos comuns', () => {
  assert.equal(normalizeRoleName('Motorista'), 'Motorista');
  assert.equal(normalizeRoleName('Operador Tractor'), 'Motorista');
  assert.equal(normalizeRoleName('auxiliar de patio'), 'Auxiliar de Pátio');
  assert.equal(normalizeRoleName('Conferente'), 'Conferente de Navio');
  assert.equal(normalizeRoleName('Bloco'), 'Operador de Bloco');
  assert.equal(normalizeRoleName('Cargo Inexistente'), null);
});

test('parseCsvText suporta ponto-e-vírgula e vírgula com aspas', () => {
  const rowsSemi = parseCsvText('Matrícula;Nome;Função\n1501;João Silva;Motorista\n1502;Maria Costa;RTG');
  assert.equal(rowsSemi.length, 3);
  assert.deepEqual(rowsSemi[1], ['1501', 'João Silva', 'Motorista']);

  const rowsComma = parseCsvText('Nome,Matrícula,Função\n"Silva, Carlos",1503,Bloco');
  assert.equal(rowsComma.length, 2);
  assert.deepEqual(rowsComma[1], ['Silva, Carlos', '1503', 'Bloco']);
});

test('parseImportedEmployeesRows valida, detecta duplicados e reporta erros corretamente', () => {
  const existing = [
    { id: '1', name: 'Carlos Eduardo', registration: '1001', role: 'Motorista', shiftId: 'manha' },
  ];

  const rows = [
    ['Nome', 'Matrícula', 'Função'], // Ordem invertida detectada pelo cabeçalho
    ['Ana Paula', '2001', 'Conferente'],
    ['Carlos Eduardo', '1001', 'Motorista'], // Duplicado do banco existente
    ['Ana Paula', '2001', 'Conferente de Navio'], // Duplicado da própria planilha
    ['', '2002', 'Motorista'], // Erro: sem nome
    ['Pedro Lima', '', 'Motorista'], // Erro: sem matrícula
    ['Lucas Dias', '2003', 'Piloto de Avião'], // Erro: função inválida
  ];

  const preview = parseImportedEmployeesRows(rows, existing, 'manha');
  assert.equal(preview.valid.length, 1);
  assert.equal(preview.valid[0].name, 'Ana Paula');
  assert.equal(preview.valid[0].registration, '2001');
  assert.equal(preview.valid[0].role, 'Conferente de Navio');

  assert.equal(preview.duplicates.length, 2);
  assert.equal(preview.errors.length, 3);
});

test('leitura real de planilha Excel (.xlsx) via ExcelJS funciona para importação', async () => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Colaboradores');
  ws.addRow(['Matrícula', 'Nome', 'Função']);
  ws.addRow([3001, 'Marcos Ribeiro', 'Operador Tractor']);
  ws.addRow(['3002', 'Juliana Alves', 'Assistente de Patio']);

  const buf = await wb.xlsx.writeBuffer();
  const wbRead = new ExcelJS.Workbook();
  await wbRead.xlsx.load(buf);

  const sheet = wbRead.worksheets[0];
  const rows = [];
  sheet.eachRow((row) => {
    rows.push([
      String(row.getCell(1).value ?? ''),
      String(row.getCell(2).value ?? ''),
      String(row.getCell(3).value ?? ''),
    ]);
  });

  const preview = parseImportedEmployeesRows(rows, [], 'tarde');
  assert.equal(preview.valid.length, 2);
  assert.equal(preview.valid[0].role, 'Motorista');
  assert.equal(preview.valid[0].shiftId, 'tarde');
  assert.equal(preview.valid[1].role, 'Assistente de Pátio');
});
