import type ExcelJS from 'exceljs';
import type { Employee, EmployeeGender, ShiftId } from '../types';
import { detectGenderFromName } from './gender';

export const STANDARD_ROLES = [
  'Motorista',
  'Operador de RTG',
  'Operador de Portêiner',
  'Operador Reach Stacker',
  'Auxiliar de Pátio',
  'Assistente de Pátio',
  'Conferente de Navio',
  'Operador de Bloco',
  'Estivador',
  'Material',
];

function stripAccents(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

const ROLE_ALIASES: Record<string, string> = {
  motorista: 'Motorista',
  motoristas: 'Motorista',
  'operador tractor': 'Motorista',
  'operador de tractor': 'Motorista',
  'operadores de tractor': 'Motorista',
  tractor: 'Motorista',
  rtg: 'Operador de RTG',
  'operador rtg': 'Operador de RTG',
  'operador de rtg': 'Operador de RTG',
  'operadores de rtg': 'Operador de RTG',
  porteiner: 'Operador de Portêiner',
  'operador porteiner': 'Operador de Portêiner',
  'operador de porteiner': 'Operador de Portêiner',
  'operadores de pt': 'Operador de Portêiner',
  'operador de pt': 'Operador de Portêiner',
  pt: 'Operador de Portêiner',
  rs: 'Operador Reach Stacker',
  'reach stacker': 'Operador Reach Stacker',
  'operador rs': 'Operador Reach Stacker',
  'operador de rs': 'Operador Reach Stacker',
  'operador reach stacker': 'Operador Reach Stacker',
  'operador de reach stacker': 'Operador Reach Stacker',
  'auxiliar de patio': 'Auxiliar de Pátio',
  'auxiliar patio': 'Auxiliar de Pátio',
  auxiliar: 'Auxiliar de Pátio',
  auxiliares: 'Auxiliar de Pátio',
  'assistente de patio': 'Assistente de Pátio',
  'assistente patio': 'Assistente de Pátio',
  assistente: 'Assistente de Pátio',
  'conferente de navio': 'Conferente de Navio',
  conferente: 'Conferente de Navio',
  conferentes: 'Conferente de Navio',
  'operador de bloco': 'Operador de Bloco',
  'operador bloco': 'Operador de Bloco',
  bloco: 'Operador de Bloco',
  'bloco (c/ encarregado)': 'Operador de Bloco',
  estivador: 'Estivador',
  estivadores: 'Estivador',
  material: 'Material',
};

export function normalizeRoleName(rawRole: string, validRoles: string[] = STANDARD_ROLES): string | null {
  const cleaned = stripAccents(rawRole);
  if (!cleaned) return null;

  for (const r of validRoles) {
    if (stripAccents(r) === cleaned) return r;
  }

  const mapped = ROLE_ALIASES[cleaned];
  if (mapped && validRoles.some((r) => stripAccents(r) === stripAccents(mapped))) {
    return validRoles.find((r) => stripAccents(r) === stripAccents(mapped)) || mapped;
  }
  return null;
}

export function normalizeShiftId(rawShift: string | undefined, defaultShiftId: ShiftId): ShiftId {
  if (!rawShift) return defaultShiftId;
  const cleaned = stripAccents(rawShift);
  if (!cleaned) return defaultShiftId;
  if (cleaned.includes('manha') || cleaned === '1' || cleaned === 'm') return 'manha';
  if (cleaned.includes('tarde') || cleaned === '2' || cleaned === 't') return 'tarde';
  if (cleaned.includes('noite') || cleaned === '3' || cleaned === 'n') return 'noite';
  return defaultShiftId;
}

export function normalizeGenderValue(rawGender: string | undefined): EmployeeGender | undefined {
  if (!rawGender) return undefined;
  const cleaned = stripAccents(rawGender);
  if (!cleaned) return undefined;
  if (cleaned === 'f' || cleaned.startsWith('fem') || cleaned.startsWith('mulher')) return 'F';
  if (cleaned === 'm' || cleaned.startsWith('masc') || cleaned.startsWith('homem')) return 'M';
  return undefined;
}

export interface ParsedEmployeeItem {
  rowNumber: number;
  name: string;
  registration: string;
  role: string;
  shiftId: ShiftId;
  gender?: EmployeeGender;
  genderSource?: 'sheet' | 'auto' | 'unknown';
}

export interface RejectedEmployeeItem {
  rowNumber: number;
  rawName: string;
  rawRegistration: string;
  rawRole: string;
  reason: string;
}

export interface EmployeeImportPreview {
  valid: ParsedEmployeeItem[];
  duplicates: RejectedEmployeeItem[];
  errors: RejectedEmployeeItem[];
}

export function parseCsvText(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  // Detecta separador (; ou , ou tab)
  const firstLine = lines[0];
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const sep = tabCount > semiCount && tabCount > commaCount ? '\t' : semiCount >= commaCount ? ';' : ',';

  return lines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

function detectColumns(headerRow: string[]): {
  regIdx: number;
  nameIdx: number;
  roleIdx: number;
  shiftIdx: number;
  genderIdx: number;
  hasHeader: boolean;
} {
  let regIdx = -1;
  let nameIdx = -1;
  let roleIdx = -1;
  let shiftIdx = -1;
  let genderIdx = -1;

  headerRow.forEach((cell, idx) => {
    const norm = stripAccents(cell);
    if (!norm) return;
    if (regIdx === -1 && (norm.includes('matric') || norm === 'reg' || norm === 'registro' || norm === 'codigo')) {
      regIdx = idx;
    } else if (nameIdx === -1 && (norm.includes('nome') || norm.includes('colaborador') || norm.includes('funcionario'))) {
      nameIdx = idx;
    } else if (roleIdx === -1 && (norm.includes('func') || norm.includes('cargo') || norm.includes('setor') || norm.includes('categoria'))) {
      roleIdx = idx;
    } else if (shiftIdx === -1 && norm.includes('turno')) {
      shiftIdx = idx;
    } else if (genderIdx === -1 && (norm.includes('sexo') || norm.includes('genero'))) {
      genderIdx = idx;
    }
  });

  const hasHeader = regIdx !== -1 || nameIdx !== -1 || roleIdx !== -1;
  if (!hasHeader) {
    // Ordem padrão sem cabeçalho: Matrícula | Nome | Função | (Turno opcional)
    return { regIdx: 0, nameIdx: 1, roleIdx: 2, shiftIdx: 3, genderIdx: -1, hasHeader: false };
  }

  return {
    regIdx: regIdx !== -1 ? regIdx : 0,
    nameIdx: nameIdx !== -1 ? nameIdx : 1,
    roleIdx: roleIdx !== -1 ? roleIdx : 2,
    shiftIdx,
    genderIdx,
    hasHeader: true,
  };
}

export function parseImportedEmployeesRows(
  rows: string[][],
  existingEmployees: Employee[],
  defaultShiftId: ShiftId,
  validRoles: string[] = STANDARD_ROLES
): EmployeeImportPreview {
  const nonEmptyRows = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return { valid: [], duplicates: [], errors: [] };
  }

  const cols = detectColumns(nonEmptyRows[0]);
  const startIndex = cols.hasHeader ? 1 : 0;

  const valid: ParsedEmployeeItem[] = [];
  const duplicates: RejectedEmployeeItem[] = [];
  const errors: RejectedEmployeeItem[] = [];

  const existingKeys = new Set<string>();
  const existingNameKeys = new Set<string>();
  existingEmployees.forEach((emp) => {
    const r = emp.role.toLowerCase();
    existingKeys.add(`${emp.shiftId}__${r}__${emp.registration.trim().toUpperCase()}`);
    existingNameKeys.add(`${emp.shiftId}__${r}__${stripAccents(emp.name)}`);
  });

  for (let i = startIndex; i < nonEmptyRows.length; i++) {
    const row = nonEmptyRows[i];
    const rowNumber = i + 1;
    const rawReg = (row[cols.regIdx] ?? '').trim();
    const rawName = (row[cols.nameIdx] ?? '').trim();
    const rawRole = (row[cols.roleIdx] ?? '').trim();
    const rawShift = cols.shiftIdx >= 0 ? (row[cols.shiftIdx] ?? '').trim() : '';
    const rawGender = cols.genderIdx >= 0 ? (row[cols.genderIdx] ?? '').trim() : '';

    if (!rawReg && !rawName && !rawRole) continue;

    if (!rawName) {
      errors.push({
        rowNumber,
        rawName,
        rawRegistration: rawReg,
        rawRole,
        reason: 'Nome em branco',
      });
      continue;
    }

    if (!rawReg) {
      errors.push({
        rowNumber,
        rawName,
        rawRegistration: rawReg,
        rawRole,
        reason: 'Matrícula em branco',
      });
      continue;
    }

    const normalizedRole = normalizeRoleName(rawRole, validRoles);
    if (!normalizedRole) {
      errors.push({
        rowNumber,
        rawName,
        rawRegistration: rawReg,
        rawRole,
        reason: rawRole ? `Função não reconhecida ("${rawRole}")` : 'Função em branco',
      });
      continue;
    }

    const registration = rawReg.toUpperCase();
    const shiftId = normalizeShiftId(rawShift, defaultShiftId);
    const regKey = `${shiftId}__${normalizedRole.toLowerCase()}__${registration}`;
    const nameKey = `${shiftId}__${normalizedRole.toLowerCase()}__${stripAccents(rawName)}`;

    if (existingKeys.has(regKey) || existingNameKeys.has(nameKey)) {
      duplicates.push({
        rowNumber,
        rawName,
        rawRegistration: registration,
        rawRole: normalizedRole,
        reason: 'Já cadastrado neste turno e função',
      });
      continue;
    }

    existingKeys.add(regKey);
    existingNameKeys.add(nameKey);

    const sheetGender = normalizeGenderValue(rawGender);
    const autoGender = sheetGender ? undefined : detectGenderFromName(rawName) ?? undefined;
    const resolvedGender = sheetGender ?? autoGender;
    const genderSource: ParsedEmployeeItem['genderSource'] = sheetGender
      ? 'sheet'
      : autoGender
      ? 'auto'
      : 'unknown';

    valid.push({
      rowNumber,
      name: rawName,
      registration,
      role: normalizedRole,
      shiftId,
      gender: resolvedGender,
      genderSource,
    });
  }

  return { valid, duplicates, errors };
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim();
    }
    if ('result' in value && value.result !== undefined) {
      return extractExcelCellText(value.result as ExcelJS.CellValue);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
  }
  return String(value).trim();
}

export async function readSpreadsheetToRows(file: File): Promise<string[][]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    const text = await file.text();
    return parseCsvText(text);
  }

  const { default: ExcelJS } = await import('exceljs');
  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) return [];

  const rows: string[][] = [];
  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const maxCol = Math.max(row.cellCount, 4);
    const cells: string[] = [];
    for (let c = 1; c <= maxCol; c++) {
      cells.push(extractExcelCellText(row.getCell(c).value));
    }
    if (cells.some((c) => c !== '')) {
      rows.push(cells);
    }
  });

  return rows;
}

export async function downloadEmployeeTemplateExcel(validRoles: string[] = STANDARD_ROLES): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Sistema de Escala Portuária';

  const sheet = workbook.addWorksheet('Colaboradores');
  sheet.columns = [
    { header: 'Matrícula', key: 'registration', width: 16 },
    { header: 'Nome', key: 'name', width: 34 },
    { header: 'Função', key: 'role', width: 26 },
    { header: 'Sexo', key: 'gender', width: 14 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  // Exemplos prontos para o usuário seguir o formato
  sheet.addRow({ registration: '1501', name: 'João Silva Santos', role: validRoles[0] || 'Motorista', gender: 'M' });
  sheet.addRow({ registration: '1502', name: 'Maria Oliveira Costa', role: validRoles[1] || 'Operador de RTG', gender: 'F' });

  // Dropdown de funções válidas e sexo nas primeiras 300 linhas para evitar erros de digitação
  for (let r = 2; r <= 300; r++) {
    sheet.getCell(`C${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`"${validRoles.join(',')}"`],
    };
    sheet.getCell(`D${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"F,M"'],
    };
  }

  // Aba secundária com a lista de funções aceitas
  const refSheet = workbook.addWorksheet('Funções Aceitas');
  refSheet.getColumn(1).width = 30;
  refSheet.getCell('A1').value = 'Funções Operacionais Válidas';
  refSheet.getCell('A1').font = { bold: true };
  validRoles.forEach((role, idx) => {
    refSheet.getCell(`A${idx + 2}`).value = role;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Modelo_Cadastro_Colaboradores.xlsx';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
}
