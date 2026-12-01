import React, { useState, useRef } from 'react';
import type { ShiftConfig, Employee, EmployeeGender } from '../types';
import {
  ArrowLeft,
  UserPlus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Upload,
  Download,
  X,
} from 'lucide-react';
import {
  STANDARD_ROLES,
  readSpreadsheetToRows,
  parseImportedEmployeesRows,
  downloadEmployeeTemplateExcel,
  type EmployeeImportPreview,
} from '../utils/employeeImport';
import { detectGenderFromName, resolveEmployeeGender } from '../utils/gender';

interface EmployeeRegistrationPageProps {
  shift: ShiftConfig;
  onBack: () => void;
  employees: Employee[];
  onAddEmployee: (emp: Omit<Employee, 'id'>) => void;
  onImportEmployees?: (emps: Omit<Employee, 'id'>[]) => number;
  onDeleteEmployee: (id: string) => void;
  onUpdateEmployeeGender?: (empId: string, gender: EmployeeGender | undefined) => void;
  availableRoles?: string[];
}

export const ROLES_LIST = STANDARD_ROLES;

export const EmployeeRegistrationPage: React.FC<EmployeeRegistrationPageProps> = ({
  shift,
  onBack,
  employees,
  onAddEmployee,
  onImportEmployees,
  onDeleteEmployee,
  onUpdateEmployeeGender,
  availableRoles,
}) => {
  const roles = availableRoles && availableRoles.length > 0 ? availableRoles : ROLES_LIST;
  const [name, setName] = useState('');
  const [registration, setRegistration] = useState('');
  const [role, setRole] = useState(roles[0]);
  const [genderChoice, setGenderChoice] = useState<'auto' | EmployeeGender>('auto');
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isReadingFile, setIsReadingFile] = useState(false);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<EmployeeImportPreview | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Filter employees for this shift
  const shiftEmployees = employees.filter((emp) => emp.shiftId === shift.id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const trimmedReg = registration.trim().toUpperCase();

    if (!trimmedName || !trimmedReg) return;

    // Previne cadastro duplicado de colaborador no mesmo turno
    const isDuplicate = shiftEmployees.some(
      (emp) =>
        emp.role.toLowerCase() === role.toLowerCase() &&
        (emp.registration.trim().toUpperCase() === trimmedReg ||
          emp.name.trim().toLowerCase() === trimmedName.toLowerCase())
    );

    if (isDuplicate) {
      setErrorMessage(`O colaborador "${trimmedName}" (Matrícula: ${trimmedReg}) já está cadastrado como ${role} no ${shift.title}!`);
      setTimeout(() => setErrorMessage(null), 4500);
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const resolvedGender =
      genderChoice === 'auto' ? detectGenderFromName(trimmedName) ?? undefined : genderChoice;

    onAddEmployee({
      name: trimmedName,
      registration: trimmedReg,
      role,
      shiftId: shift.id,
      ...(resolvedGender ? { gender: resolvedGender } : {}),
    });

    setSuccessMessage(`Colaborador ${trimmedName} cadastrado com sucesso!`);
    setName('');
    setRegistration('');
    setGenderChoice('auto');

    setTimeout(() => {
      setIsSubmitting(false);
    }, 500);

    setTimeout(() => {
      setSuccessMessage(null);
    }, 3500);
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsReadingFile(true);
    setErrorMessage(null);
    try {
      const rows = await readSpreadsheetToRows(file);
      const preview = parseImportedEmployeesRows(rows, employees, shift.id, roles);
      setImportFileName(file.name);
      setImportPreview(preview);
      if (preview.valid.length === 0 && preview.duplicates.length === 0 && preview.errors.length === 0) {
        setErrorMessage('A planilha selecionada está vazia ou não possui linhas válidas.');
      }
    } catch (err) {
      console.error('Erro ao ler planilha:', err);
      setErrorMessage('Não foi possível ler o arquivo. Use formato Excel (.xlsx) ou CSV (.csv).');
    } finally {
      setIsReadingFile(false);
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview || importPreview.valid.length === 0) return;

    const batch = importPreview.valid.map((item) => ({
      name: item.name,
      registration: item.registration,
      role: item.role,
      shiftId: item.shiftId,
      ...(item.gender ? { gender: item.gender } : {}),
    }));

    let addedCount = 0;
    if (onImportEmployees) {
      addedCount = onImportEmployees(batch);
    } else {
      batch.forEach((emp) => onAddEmployee(emp));
      addedCount = batch.length;
    }

    setImportPreview(null);
    setImportFileName(null);
    setSuccessMessage(`${addedCount} colaborador(es) importado(s) e cadastrado(s) com sucesso!`);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const filteredShiftEmployees = shiftEmployees.filter((emp) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      emp.name.toLowerCase().includes(q) ||
      emp.registration.toLowerCase().includes(q) ||
      emp.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 antialiased p-6 sm:p-10">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top: Voltar */}
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs hover:bg-slate-50 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar ao {shift.title}</span>
          </button>
        </div>

        {/* Cabeçalho */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Cadastro de Colaborador
            </h1>
            <p className="text-xs text-slate-500 font-medium mt-0.5 flex items-center gap-2">
              <span>{shift.emoji} {shift.title}</span>
              <span>•</span>
              <span>Jornada: {shift.timeRange}</span>
            </p>
          </div>
          <span className="text-xs font-semibold bg-white border border-slate-200 text-slate-700 px-3 py-1.5 rounded-xl shadow-xs">
            {shiftEmployees.length} cadastrados neste turno
          </span>
        </div>

        {/* Formulário de Cadastro */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 mb-5 flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-blue-600" />
            <span>Novo Colaborador</span>
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Campo: Nome */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nome do Colaborador
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Carlos Eduardo Silva"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm rounded-xl px-3.5 py-2.5 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent transition"
                />
              </div>

              {/* Campo: Matrícula */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Matrícula
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: MAT-10492"
                  value={registration}
                  onChange={(e) => setRegistration(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm rounded-xl px-3.5 py-2.5 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent uppercase transition"
                />
              </div>

              {/* Campo: Função (Select) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Função Operacional
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm rounded-xl px-3.5 py-2.5 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent transition text-slate-800"
                >
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              {/* Campo: Sexo (Detecção automática pelo nome + override) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Sexo (Art. 386 CLT)
                </label>
                <select
                  value={genderChoice}
                  onChange={(e) => setGenderChoice(e.target.value as 'auto' | EmployeeGender)}
                  className="w-full bg-slate-50 border border-slate-200 text-sm rounded-xl px-3.5 py-2.5 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent transition text-slate-800"
                >
                  <option value="auto">
                    {name.trim()
                      ? (() => {
                          const d = detectGenderFromName(name);
                          return d === 'F'
                            ? 'Auto: Feminino (♀)'
                            : d === 'M'
                            ? 'Auto: Masculino (♂)'
                            : 'Auto: Não identificado';
                        })()
                      : 'Automático (pelo nome)'}
                  </option>
                  <option value="F">Feminino (♀)</option>
                  <option value="M">Masculino (♂)</option>
                </select>
              </div>
            </div>

            {/* Botão de Envio */}
            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-xs transition active:scale-98 cursor-pointer disabled:cursor-not-allowed"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isSubmitting ? 'Cadastrando...' : 'Cadastrar Colaborador'}</span>
              </button>
            </div>
          </form>

          {/* Feedback de Sucesso */}
          {successMessage && (
            <div className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Feedback de Erro / Duplicidade */}
          {errorMessage && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2 animate-in fade-in duration-200">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        {/* Card de Importação em Lote via Excel / CSV */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Importar Colaboradores do Excel (em lote)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre vários colaboradores de uma vez usando uma planilha com colunas{' '}
                <strong>Matrícula</strong>, <strong>Nome</strong> e <strong>Função</strong>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void downloadEmployeeTemplateExcel(roles)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-3.5 py-2 rounded-xl transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span>Baixar Modelo Excel</span>
              </button>

              <button
                type="button"
                disabled={isReadingFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-4 py-2 rounded-xl shadow-xs transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isReadingFile ? 'Lendo planilha...' : 'Importar Planilha (.xlsx / .csv)'}</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv,.txt"
                onChange={(e) => void handleSelectImportFile(e)}
                className="hidden"
              />
            </div>
          </div>

          {importPreview && (
            <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-800">{importFileName}</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-bold">
                    {importPreview.valid.length} novo(s)
                  </span>
                  {importPreview.duplicates.length > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-semibold">
                      {importPreview.duplicates.length} já cadastrado(s)
                    </span>
                  )}
                  {importPreview.errors.length > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-semibold">
                      {importPreview.errors.length} com erro
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setImportPreview(null);
                    setImportFileName(null);
                  }}
                  className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-200/70 transition cursor-pointer"
                  title="Fechar pré-visualização"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {importPreview.valid.length > 0 && (
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-100 sticky top-0">
                      <tr>
                        <th className="py-2 px-3 font-semibold">Linha</th>
                        <th className="py-2 px-3 font-semibold">Matrícula</th>
                        <th className="py-2 px-3 font-semibold">Nome</th>
                        <th className="py-2 px-3 font-semibold">Função</th>
                        <th className="py-2 px-3 font-semibold">Sexo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importPreview.valid.map((item) => (
                        <tr key={`${item.rowNumber}-${item.registration}`}>
                          <td className="py-1.5 px-3 text-slate-400">{item.rowNumber}</td>
                          <td className="py-1.5 px-3 font-mono text-slate-700">{item.registration}</td>
                          <td className="py-1.5 px-3 font-semibold text-slate-900">{item.name}</td>
                          <td className="py-1.5 px-3">
                            <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-semibold">
                              {item.role}
                            </span>
                          </td>
                          <td className="py-1.5 px-3">
                            {item.gender === 'F' ? (
                              <span className="bg-pink-50 text-pink-700 border border-pink-200 px-2 py-0.5 rounded text-[11px] font-bold">
                                ♀ Fem {item.genderSource === 'auto' ? '(auto)' : ''}
                              </span>
                            ) : item.gender === 'M' ? (
                              <span className="bg-sky-50 text-sky-700 border border-sky-200 px-2 py-0.5 rounded text-[11px] font-semibold">
                                ♂ Masc {item.genderSource === 'auto' ? '(auto)' : ''}
                              </span>
                            ) : (
                              <span className="bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-semibold">
                                ? Indef.
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {importPreview.errors.length > 0 && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-1 max-h-36 overflow-y-auto">
                  <div className="font-bold">Linhas ignoradas por erro:</div>
                  {importPreview.errors.map((err) => (
                    <div key={`err-${err.rowNumber}`}>
                      Linha {err.rowNumber} ({err.rawName || 'sem nome'} / {err.rawRegistration || 'sem matrícula'}):{' '}
                      <strong>{err.reason}</strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setImportPreview(null);
                    setImportFileName(null);
                  }}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-semibold transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={importPreview.valid.length === 0}
                  onClick={handleConfirmImport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-bold shadow-xs transition cursor-pointer disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirmar e Cadastrar ({importPreview.valid.length})</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Tabela Limpa de Colaboradores Cadastrados */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Colaboradores Cadastrados no {shift.title}
              </h3>
              <span className="text-xs text-slate-400">
                ({filteredShiftEmployees.length}/{shiftEmployees.length})
              </span>
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar nome, matrícula ou função..."
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 w-full sm:w-64"
            />
          </div>

          {filteredShiftEmployees.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {shiftEmployees.length === 0
                ? 'Nenhum colaborador cadastrado ainda neste turno. Utilize o formulário ou importe uma planilha acima.'
                : 'Nenhum colaborador encontrado para o filtro digitado.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-100">
                  <tr>
                    <th className="py-3 px-5 font-semibold">Nome</th>
                    <th className="py-3 px-4 font-semibold">Matrícula</th>
                    <th className="py-3 px-4 font-semibold">Função</th>
                    <th className="py-3 px-4 font-semibold">Sexo</th>
                    <th className="py-3 px-5 font-semibold text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShiftEmployees.map((emp) => {
                    const { gender, source } = resolveEmployeeGender(emp);
                    const nextGender: EmployeeGender = gender === 'F' ? 'M' : 'F';
                    return (
                    <tr key={emp.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-5 font-bold text-slate-900">{emp.name}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{emp.registration}</td>
                      <td className="py-3 px-4">
                        <span className="inline-block bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-md font-semibold text-[11px] border border-slate-200/60">
                          {emp.role}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onUpdateEmployeeGender?.(emp.id, nextGender)}
                          title="Clique para alternar entre Feminino e Masculino"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                            gender === 'F'
                              ? 'bg-pink-50 text-pink-700 border-pink-200 hover:bg-pink-100'
                              : gender === 'M'
                              ? 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'
                              : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          <span>{gender === 'F' ? '♀ Feminino' : gender === 'M' ? '♂ Masculino' : '? Definir'}</span>
                          {source === 'auto' && <span className="opacity-70 font-normal">(auto)</span>}
                        </button>
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          onClick={() => onDeleteEmployee(emp.id)}
                          className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition"
                          title="Remover colaborador"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

