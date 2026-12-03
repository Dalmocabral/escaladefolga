import React, { useState, useMemo, useEffect, useRef } from 'react';
import type {
  ShiftConfig,
  Employee,
  EmployeeGender,
  CategoryScheduleSettings,
  GenerateFolgaOptions,
  EmployeeLeave,
  LeaveType,
  ScaleType,
  OffDayStyle,
  GenerationMode,
  CompensatorySundayMode,
} from '../types';
import {
  distributeEmployeesToTeams,
  getInitialTeamOffDay,
  computeTeamContinuityOffDays,
  buildTeamMonthOffDays,
  buildInitialSchedule,
  enforce5x2TeamContinuity,
  isTeamOff5x2,
  hasValidTeamAssignments,
  moveEmployeeInTeamAssignments,
  buildTransferredEmployeeSchedule,
  syncTeamAssignmentsWithEmployees,
  TEAMS,
  type TeamConfig,
} from '../utils/teams';
import { exportScheduleToExcel } from '../utils/exportToExcel';
import { getDefaultLeavesForRole } from '../utils/staffing';
import { applyFemaleBiweeklySundayRule, resolveEmployeeGender } from '../utils/gender';
import { db } from '../services/database';
import { MONTH_NAMES, DAY_NAMES } from '../constants';
import { MetricsPanel } from './schedule/MetricsPanel';
import { VacationList } from './schedule/VacationList';
import { EmployeeContextMenu } from './schedule/EmployeeContextMenu';
import {
  CellStatusMenu,
  type CellMenuAnchor,
  type CellOptionKey,
  CELL_STATUS_CONFIG,
} from './schedule/CellStatusMenu';
import { RoleScheduleConfigModal } from './RoleScheduleConfigModal';
import { GenerateFolgaModal } from './GenerateFolgaModal';
import { LeaveModal } from './LeaveModal';
import {
  ArrowLeft,
  Wand2,
  Settings,
  UserPlus,
  RotateCcw,
  CheckCircle2,
  Users,
  ChevronLeft,
  ChevronRight,
  Calendar,
  MoreVertical,
  FileSpreadsheet,
  GripVertical,
  Scale,
} from 'lucide-react';

interface RoleSchedulePageProps {
  shift: ShiftConfig;
  roleName: string;
  roleEmoji: string;
  onBack: () => void;
  onGoToRegistration: () => void;
  employees: Employee[];
  onReorderEmployees?: (newEmployees: Employee[]) => void;
  onUpdateEmployeeGender?: (empId: string, gender: EmployeeGender | undefined) => void;
  syncTick?: number;
}

interface DayColumn {
  dayNumber: number;
  dateKey: string;
  fullDate: string; // YYYY-MM-DD
  dayShort: string;
  dd: string;
  isSunday: boolean;
  isSaturday: boolean;
}

const generateMonthDays = (year: number, month: number): DayColumn[] => {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const columns: DayColumn[] = [];

  const mm = String(month + 1).padStart(2, '0');

  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d);
    const dayOfWeekIdx = date.getDay();
    const dayShort = DAY_NAMES[dayOfWeekIdx];
    const dd = String(d).padStart(2, '0');

    columns.push({
      dayNumber: d,
      dateKey: `${dd}/${mm}`,
      fullDate: `${year}-${mm}-${dd}`,
      dayShort,
      dd,
      isSunday: dayOfWeekIdx === 0,
      isSaturday: dayOfWeekIdx === 6,
    });
  }

  return columns;
};

// Re-exporta a regra que define o primeiro dia de folga por equipe
export { getInitialTeamOffDay };

export const getDayStatus = (val: boolean | string | undefined): CellOptionKey => {
  if (!val || val === 'TRABALHO') return 'TRABALHO';
  if (val === true || val === 'FOLGA') return 'FOLGA';
  if (val === 'FOLGA_VARIAVEL' || val === 'FV') return 'FOLGA_VARIAVEL';
  if (val === 'FOLGA_FERIADO') return 'FOLGA_FERIADO';
  if (val === 'ATESTADO' || val === 'ATESTADO_MEDICO' || val === 'ATESTADOS') return 'ATESTADO';
  if (val === 'TREINAMENTO') return 'TREINAMENTO';
  if (val === 'DISPENSA') return 'DISPENSA';
  if (val === 'INSS') return 'INSS';
  if (val === 'EXAME') return 'EXAME';
  if (val === 'PERIODICO') return 'PERIODICO';
  return 'FOLGA';
};

export const RoleSchedulePage: React.FC<RoleSchedulePageProps> = ({
  shift,
  roleName,
  roleEmoji,
  onBack,
  onGoToRegistration,
  employees,
  onReorderEmployees,
  onUpdateEmployeeGender,
  syncTick = 0,
}) => {
  // Chaves do banco de dados local (localStorage) por turno e setor
  const storageKeySchedules = `escala_db_schedules_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeySettings = `escala_db_settings_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeyLeaves = `escala_db_leaves_v5_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeyTeamAssignments = `escala_db_team_assignments_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeyMonthlyScales = `escala_db_monthly_scales_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeyMonthlyOffDayStyles = `escala_db_monthly_off_styles_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeyMonthlyTeams = `escala_db_monthly_teams_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;
  const storageKeyManualMonths = `escala_db_manual_months_v4_${shift.id}_${roleName.replace(/\s+/g, '_')}`;

  const tableContainerRef = useRef<HTMLDivElement>(null);

  // Colaboradores desta categoria/função no turno atual
  const categoryEmployees = useMemo(() => {
    return employees.filter(
      (emp) => emp.shiftId === shift.id && emp.role.toLowerCase() === roleName.toLowerCase()
    );
  }, [employees, shift.id, roleName]);

  const isMotorista = roleName.toLowerCase() === 'motorista';
  const defaultScaleType: ScaleType = isMotorista ? '5x2' : '5x1';
  const defaultNumTeams = isMotorista ? 7 : categoryEmployees.length >= 20 ? 6 : 3;

  // Mês e ano visualizados atualmente (Padrão: mês e ano atuais do sistema)
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const currentMonthKey = `${viewYear}-${viewMonth}`;

  // Colunas de dias para o mês visualizado
  const dateColumns = useMemo(() => {
    return generateMonthDays(viewYear, viewMonth);
  }, [viewYear, viewMonth]);

  // Afastamentos (Férias e Atestados) - Carrega do banco local
  const [leaves, setLeaves] = useState<EmployeeLeave[]>(() => {
    try {
      const saved = localStorage.getItem(storageKeyLeaves);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Erro ao ler afastamentos do banco local:', e);
    }

    return getDefaultLeavesForRole(shift.id, roleName, categoryEmployees);
  });

  const lastSyncedLeavesRef = useRef<string | null>(null);
  const lastSyncedConfigRef = useRef<string | null>(null);
  const lastSyncedMonthsRef = useRef<Record<string, string> | null>(null);

  // Rastreia meses zerados/iniciados manualmente para impedir autopreenchimento ou auto-cura indesejada
  const [manualMonths, setManualMonths] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(storageKeyManualMonths);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKeyManualMonths, JSON.stringify(manualMonths));
    } catch {
      // ignore
    }
  }, [manualMonths, storageKeyManualMonths]);

  // Salva afastamentos no banco local e sincroniza com nuvem/servidor quando houver alteração real
  useEffect(() => {
    const serialized = JSON.stringify(leaves);
    try {
      localStorage.setItem(storageKeyLeaves, serialized);
    } catch (e) {
      console.error('Erro ao salvar afastamentos no banco local:', e);
    }
    if (lastSyncedLeavesRef.current === null) {
      lastSyncedLeavesRef.current = serialized;
      return;
    }
    if (serialized !== lastSyncedLeavesRef.current) {
      lastSyncedLeavesRef.current = serialized;
      void db
        .syncRoleLeaves(shift.id, roleName, leaves)
        .catch((e) => console.error('Erro ao sincronizar afastamentos:', e));
    }
  }, [leaves, storageKeyLeaves, shift.id, roleName]);

  // IDs dos colaboradores com férias no mês visualizado
  const vacationEmpIds = useMemo(() => {
    return new Set(
      leaves
        .filter(
          (l) =>
            l.type === 'FERIAS' &&
            dateColumns.some((col) => col.fullDate >= l.startDate && col.fullDate <= l.endDate)
        )
        .map((l) => l.employeeId)
    );
  }, [leaves, dateColumns]);

  // Escalas por mês (5x1, 5x2, etc.)
  const [monthlyScaleTypes, setMonthlyScaleTypes] = useState<Record<string, ScaleType>>(() => {
    try {
      const saved = localStorage.getItem(storageKeyMonthlyScales);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Erro ao ler escalas mensais:', e);
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKeyMonthlyScales, JSON.stringify(monthlyScaleTypes));
    } catch (e) {
      console.error('Erro ao salvar escalas mensais:', e);
    }
  }, [monthlyScaleTypes, storageKeyMonthlyScales]);

  // Estilos de folga por mês para 5x2 (Consecutiva vs Intercalada)
  const [monthlyOffDayStyles, setMonthlyOffDayStyles] = useState<Record<string, OffDayStyle>>(() => {
    try {
      const saved = localStorage.getItem(storageKeyMonthlyOffDayStyles);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Erro ao ler estilos de folga mensais:', e);
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKeyMonthlyOffDayStyles, JSON.stringify(monthlyOffDayStyles));
    } catch (e) {
      console.error('Erro ao salvar estilos de folga mensais:', e);
    }
  }, [monthlyOffDayStyles, storageKeyMonthlyOffDayStyles]);

  // 1. Settings state (carrega do banco local ou inicia padrão)
  const [settings, setSettings] = useState<CategoryScheduleSettings>(() => {
    try {
      const saved = localStorage.getItem(storageKeySettings);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.scaleType && parsed.numTeams) {
          // Na escala 5x2 rotativa/intercalada, mantém sempre os 7 trilhos de rotação
          if (parsed.scaleType === '5x2' && parsed.offDayStyle === 'interleaved' && parsed.numTeams < 7) {
            return {
              ...parsed,
              numTeams: 7,
            };
          }
          // Se for motorista ou 20+ colaboradores e estiver com menos de 6 equipes, atualiza para 6 (ou 7 se 5x2)
          if ((isMotorista || categoryEmployees.length >= 20) && parsed.numTeams < 6) {
            return {
              ...parsed,
              numTeams: parsed.scaleType === '5x2' ? 7 : 6,
            };
          }
          return parsed;
        }
      }
    } catch (e) {
      console.error('Erro ao ler configurações do banco local:', e);
    }
    return {
      scaleType: defaultScaleType,
      numTeams: defaultNumTeams,
    };
  });

  // Salva configurações no banco local
  useEffect(() => {
    try {
      localStorage.setItem(storageKeySettings, JSON.stringify(settings));
    } catch (e) {
      console.error('Erro ao salvar configurações no banco local:', e);
    }
  }, [settings, storageKeySettings]);

  // Equipes por mês (sanitizado contra dados antigos corrompidos no localStorage)
  const [monthlyTeamAssignments, setMonthlyTeamAssignments] = useState<Record<string, Record<number, string[]>>>(() => {
    try {
      const saved = localStorage.getItem(storageKeyMonthlyTeams);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const safe: Record<string, Record<number, string[]>> = {};
          const numT = settings.numTeams;
          const validIds = new Set(categoryEmployees.map((e) => e.id));
          Object.entries(parsed).forEach(([mKey, ass]) => {
            if (hasValidTeamAssignments(ass as Record<number, string[]>, numT, validIds)) {
              safe[mKey] = ass as Record<number, string[]>;
            }
          });
          return safe;
        }
      }
    } catch (e) {
      console.error('Erro ao ler divisões de equipes mensais:', e);
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKeyMonthlyTeams, JSON.stringify(monthlyTeamAssignments));
    } catch (e) {
      console.error('Erro ao salvar divisões de equipes mensais:', e);
    }
  }, [monthlyTeamAssignments, storageKeyMonthlyTeams]);

  // 2. Divisão e Alocação Flexível de Equipes (Permite qualquer tamanho por equipe mantendo equilíbrio de trilhos)
  const [teamAssignments, setTeamAssignments] = useState<Record<number, string[]>>(() => {
    const initialNumTeams = settings.numTeams;
    try {
      const saved = localStorage.getItem(storageKeyTeamAssignments);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const validIds = new Set(categoryEmployees.map((e) => e.id));
          if (hasValidTeamAssignments(parsed, initialNumTeams, validIds)) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.error('Erro ao ler divisões de equipe do banco local:', e);
    }
    // Distribuição inicial padrão perfeitamente equilibrada considerando férias
    const initialDist = distributeEmployeesToTeams(categoryEmployees, initialNumTeams, vacationEmpIds);
    const initialMap: Record<number, string[]> = {};
    for (let i = 0; i < initialNumTeams; i++) {
      initialMap[i] = [];
    }
    initialDist.forEach(({ team, members }) => {
      initialMap[team.id] = members.map((m) => m.id);
    });
    return initialMap;
  });

  // Salva divisões de equipes no banco local sempre que mudar
  useEffect(() => {
    try {
      localStorage.setItem(storageKeyTeamAssignments, JSON.stringify(teamAssignments));
    } catch (e) {
      console.error('Erro ao salvar divisões de equipe no banco local:', e);
    }
  }, [teamAssignments, storageKeyTeamAssignments]);

  // 5. Stored schedules by month: key "YYYY-M" -> empId -> dayNumber -> boolean (true = Folga)
  // Carrega todas as escalas gravadas no banco de dados local
  const [monthlySchedules, setMonthlySchedules] = useState<
    Record<string, Record<string, Record<number, boolean | string>>>
  >(() => {
    try {
      const saved = localStorage.getItem(storageKeySchedules);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.error('Erro ao carregar escalas do banco local:', e);
    }

    let savedAssignments: Record<number, string[]> | undefined;
    try {
      const savedAss = localStorage.getItem(storageKeyTeamAssignments);
      if (savedAss) savedAssignments = JSON.parse(savedAss);
    } catch {}

    const now = new Date();
    const initYear = now.getFullYear();
    const initMonth = now.getMonth();

    return {
      [`${initYear}-${initMonth}`]: buildInitialSchedule(
        initYear,
        initMonth,
        employees,
        shift.id,
        roleName,
        settings.numTeams,
        settings.scaleType,
        savedAssignments,
        settings.customTeamOffDays,
        settings.rotationMode,
        settings.offDayStyle
      ),
    };
  });

  // Garante que colaboradores já alocados permaneçam na mesma equipe quando outro colaborador
  // for cadastrado ou excluído, sincronizando teamAssignments, monthlyTeamAssignments e monthlySchedules
  useEffect(() => {
    const safeNum = Math.max(1, Math.min(settings.numTeams, TEAMS.length));
    const validIds = new Set(categoryEmployees.map((e) => e.id));

    let nextMasterTeams = teamAssignments;
    let masterChanged = false;

    if (!hasValidTeamAssignments(teamAssignments, safeNum, validIds)) {
      if (categoryEmployees.length > 0) {
        const freshDist = distributeEmployeesToTeams(categoryEmployees, safeNum, vacationEmpIds);
        const rebalanced: Record<number, string[]> = {};
        for (let i = 0; i < safeNum; i++) rebalanced[i] = [];
        freshDist.forEach(({ team, members }) => {
          rebalanced[team.id] = members.map((m) => m.id);
        });
        nextMasterTeams = rebalanced;
        masterChanged = true;
      }
    } else {
      const synced = syncTeamAssignmentsWithEmployees(teamAssignments, safeNum, categoryEmployees);
      if (synced.changed) {
        nextMasterTeams = synced.updated;
        masterChanged = true;
      }
    }

    if (masterChanged) {
      setTeamAssignments(nextMasterTeams);
    }

    const nextMonthlyTeams: Record<string, Record<number, string[]>> = { ...monthlyTeamAssignments };
    let monthlyTeamsChanged = false;

    const relevantMonths = new Set<string>([
      ...Object.keys(nextMonthlyTeams),
      ...Object.entries(monthlySchedules)
        .filter(([, data]) => data && Object.keys(data).length > 0)
        .map(([k]) => k),
    ]);

    relevantMonths.forEach((mKey) => {
      const existingMap = nextMonthlyTeams[mKey];
      if (hasValidTeamAssignments(existingMap, safeNum, validIds)) {
        const synced = syncTeamAssignmentsWithEmployees(existingMap, safeNum, categoryEmployees);
        if (synced.changed) {
          nextMonthlyTeams[mKey] = synced.updated;
          monthlyTeamsChanged = true;
        }
      } else if (
        monthlySchedules[mKey] &&
        Object.keys(monthlySchedules[mKey]).length > 0 &&
        hasValidTeamAssignments(nextMasterTeams, safeNum, validIds)
      ) {
        // Fixa o mapa sincronizado para meses já gerados, evitando deslocar quem já tem escala
        nextMonthlyTeams[mKey] = nextMasterTeams;
        monthlyTeamsChanged = true;
      }
    });

    if (monthlyTeamsChanged) {
      setMonthlyTeamAssignments(nextMonthlyTeams);
    }

    // Popula folgas apenas para colaboradores novos que ainda não têm escala nos meses já gerados
    setMonthlySchedules((prev) => {
      const next = { ...prev };
      let hasChanges = false;

      Object.keys(next).forEach((mKey) => {
        const monthSchedule = { ...next[mKey] };
        if (Object.keys(monthSchedule).length === 0) return;

        const monthTeams = nextMonthlyTeams[mKey] || nextMasterTeams;
        const missingEmployees = categoryEmployees.filter((emp) => !monthSchedule[emp.id]);
        if (missingEmployees.length === 0) return;

        const [yStr, mStr] = mKey.split('-');
        const y = Number(yStr);
        const m = Number(mStr);
        const daysInM = new Date(y, m + 1, 0).getDate();
        const mScale = monthlyScaleTypes[mKey] || settings.scaleType;
        const monthOffDayStyle = monthlyOffDayStyles[mKey] || settings.offDayStyle || 'consecutive';
        const isManualOrPartial =
          Boolean(manualMonths[mKey]) ||
          Object.keys(monthSchedule).length < Math.ceil(categoryEmployees.length / 2);

        missingEmployees.forEach((emp) => {
          if (isManualOrPartial) {
            const blankDays: Record<number, boolean> = {};
            for (let d = 1; d <= daysInM; d++) {
              blankDays[d] = false;
            }
            monthSchedule[emp.id] = blankDays;
            hasChanges = true;
            return;
          }

          let empTeamId = 0;
          for (let t = 0; t < safeNum; t++) {
            if ((monthTeams[t] || []).includes(emp.id)) {
              empTeamId = t;
              break;
            }
          }

          monthSchedule[emp.id] = buildTransferredEmployeeSchedule({
            daysInMonth: daysInM,
            year: y,
            month: m,
            targetTeamId: empTeamId,
            targetTeamMemberIds: monthTeams[empTeamId] || [],
            sourceEmpId: emp.id,
            monthSchedule,
            scaleType: mScale,
            numTeams: settings.numTeams,
            offDayStyle: monthOffDayStyle,
            rotationMode: settings.rotationMode ?? 'weekly_rotation',
            customTeamOffDays: settings.customTeamOffDays,
          });
          hasChanges = true;
        });

        next[mKey] = monthSchedule;
      });

      return hasChanges ? next : prev;
    });
  }, [
    categoryEmployees,
    manualMonths,
    monthlyOffDayStyles,
    monthlyScaleTypes,
    monthlySchedules,
    monthlyTeamAssignments,
    settings.customTeamOffDays,
    settings.numTeams,
    settings.offDayStyle,
    settings.rotationMode,
    settings.scaleType,
    teamAssignments,
    vacationEmpIds,
  ]);

  // Salva no banco de dados local (localStorage) e sincroniza meses modificados com nuvem/servidor
  useEffect(() => {
    try {
      localStorage.setItem(storageKeySchedules, JSON.stringify(monthlySchedules));
    } catch (e) {
      console.error('Erro ao persistir escalas no banco local:', e);
    }

    if (lastSyncedMonthsRef.current === null) {
      const initialMap: Record<string, string> = {};
      Object.entries(monthlySchedules).forEach(([mKey, mData]) => {
        initialMap[mKey] = JSON.stringify(mData);
      });
      lastSyncedMonthsRef.current = initialMap;
      return;
    }

    Object.entries(monthlySchedules).forEach(([mKey, mData]) => {
      const serialized = JSON.stringify(mData);
      if (lastSyncedMonthsRef.current![mKey] !== serialized) {
        lastSyncedMonthsRef.current![mKey] = serialized;
        void db
          .syncMonthlySchedule(shift.id, roleName, mKey, mData)
          .catch((e) => console.error(`Erro ao sincronizar escala ${mKey}:`, e));
      }
    });

    Object.keys(lastSyncedMonthsRef.current).forEach((prevKey) => {
      if (!(prevKey in monthlySchedules)) {
        delete lastSyncedMonthsRef.current![prevKey];
        void db
          .syncMonthlySchedule(shift.id, roleName, prevKey, {})
          .catch((e) => console.error(`Erro ao limpar escala ${prevKey}:`, e));
      }
    });
  }, [monthlySchedules, storageKeySchedules, shift.id, roleName]);

  // Sincroniza configurações e divisão de equipes com nuvem/servidor quando houver alteração real
  useEffect(() => {
    const configPayload = {
      settings,
      teamAssignments,
      monthlyTeamAssignments,
      monthlyScaleTypes,
      monthlyOffDayStyles,
    };
    const serialized = JSON.stringify(configPayload);
    if (lastSyncedConfigRef.current === null) {
      lastSyncedConfigRef.current = serialized;
      return;
    }
    if (serialized !== lastSyncedConfigRef.current) {
      lastSyncedConfigRef.current = serialized;
      void db
        .syncRoleConfig(shift.id, roleName, configPayload)
        .catch((e) => console.error('Erro ao sincronizar configurações do setor:', e));
    }
  }, [
    settings,
    teamAssignments,
    monthlyTeamAssignments,
    monthlyScaleTypes,
    monthlyOffDayStyles,
    shift.id,
    roleName,
  ]);

  // Carrega alterações remotas do setor ao abrir ou quando syncTick atualizar
  useEffect(() => {
    if (!db.isCloudEnabled()) return;
    let cancelled = false;
    (async () => {
      try {
        const changed = await db.pullRoleIntoLocalCache(shift.id, roleName);
        if (cancelled || !changed) return;

        const readJson = <T,>(k: string): T | null => {
          const raw = localStorage.getItem(k);
          if (!raw) return null;
          try {
            return JSON.parse(raw) as T;
          } catch {
            return null;
          }
        };

        const remoteLeaves = readJson<EmployeeLeave[]>(storageKeyLeaves);
        const remoteSettings = readJson<CategoryScheduleSettings>(storageKeySettings);
        const remoteTeams = readJson<Record<number, string[]>>(storageKeyTeamAssignments);
        const remoteMonthlyTeams = readJson<Record<string, Record<number, string[]>>>(storageKeyMonthlyTeams);
        const remoteMonthlyScales = readJson<Record<string, ScaleType>>(storageKeyMonthlyScales);
        const remoteMonthlyStyles = readJson<Record<string, OffDayStyle>>(storageKeyMonthlyOffDayStyles);
        const remoteSchedules = readJson<Record<string, Record<string, Record<number, boolean | string>>>>(
          storageKeySchedules
        );

        if (remoteLeaves && Array.isArray(remoteLeaves)) {
          lastSyncedLeavesRef.current = JSON.stringify(remoteLeaves);
          setLeaves(remoteLeaves);
        }

        const nextSettings = remoteSettings || settings;
        const nextTeams = remoteTeams || teamAssignments;
        const nextMonthlyTeams = remoteMonthlyTeams || monthlyTeamAssignments;
        const nextMonthlyScales = remoteMonthlyScales || monthlyScaleTypes;
        const nextMonthlyStyles = remoteMonthlyStyles || monthlyOffDayStyles;

        lastSyncedConfigRef.current = JSON.stringify({
          settings: nextSettings,
          teamAssignments: nextTeams,
          monthlyTeamAssignments: nextMonthlyTeams,
          monthlyScaleTypes: nextMonthlyScales,
          monthlyOffDayStyles: nextMonthlyStyles,
        });

        if (remoteSettings) setSettings(remoteSettings);
        if (remoteTeams) setTeamAssignments(remoteTeams);
        if (remoteMonthlyTeams) setMonthlyTeamAssignments(remoteMonthlyTeams);
        if (remoteMonthlyScales) setMonthlyScaleTypes(remoteMonthlyScales);
        if (remoteMonthlyStyles) setMonthlyOffDayStyles(remoteMonthlyStyles);

        if (remoteSchedules && typeof remoteSchedules === 'object') {
          const map: Record<string, string> = {};
          Object.entries(remoteSchedules).forEach(([k, v]) => {
            map[k] = JSON.stringify(v);
          });
          lastSyncedMonthsRef.current = map;
          setMonthlySchedules(remoteSchedules);
        }
      } catch (err) {
        console.error('Erro ao buscar dados remotos do setor:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shift.id, roleName, syncTick]);

  // Escala e regime efetivo do mês visualizado
  const currentMonthSchedule = monthlySchedules[currentMonthKey] || {};
  const isCurrentMonthGenerated = Object.keys(currentMonthSchedule).length > 0;
  const currentViewScaleType: ScaleType = monthlyScaleTypes[currentMonthKey] || settings.scaleType;
  const currentViewOffDayStyle: OffDayStyle = monthlyOffDayStyles[currentMonthKey] || settings.offDayStyle || 'consecutive';

  // Divisão de equipes respeitando a personalização flexível do usuário e ISOLAMENTO MENSAL RIGOROSO
  // e garantindo com 100% de segurança que NENHUM colaborador apareça duplicado na tabela e as equipes permaneçam balanceadas
  const distributedTeams: { team: TeamConfig; members: Employee[] }[] = useMemo(() => {
    const safeNumTeams = Math.max(1, Math.min(settings.numTeams, TEAMS.length));
    const activeTeams = TEAMS.slice(0, safeNumTeams);

    // Mapeia colaboradores únicos por ID e também previne colaboradores duplicados (mesmo nome ou matrícula)
    const empById = new Map<string, Employee>();
    const seenRegistrations = new Set<string>();
    const seenNames = new Set<string>();
    const uniqueCategoryEmployees: Employee[] = [];

    categoryEmployees.forEach((emp) => {
      const regKey = emp.registration?.trim().toUpperCase();
      const nameKey = emp.name?.trim().toLowerCase();
      if (regKey && seenRegistrations.has(regKey)) {
        return;
      }
      if (nameKey && seenNames.has(nameKey)) {
        return;
      }
      if (regKey) seenRegistrations.add(regKey);
      if (nameKey) seenNames.add(nameKey);
      empById.set(emp.id, emp);
      uniqueCategoryEmployees.push(emp);
    });

    const globallyAssignedEmpIds = new Set<string>();

    const validEmpIds = new Set(uniqueCategoryEmployees.map((e) => e.id));

    // 1. Obtém o mapeamento específico do mês visualizado
    let activeAssignments = monthlyTeamAssignments[currentMonthKey];

    // Se não existir ou estiver estruturalmente inválido, usa o teamAssignments mestre
    if (!hasValidTeamAssignments(activeAssignments, safeNumTeams, validEmpIds)) {
      activeAssignments = teamAssignments;
    }

    // Se teamAssignments mestre também estiver inválido, redistribui de forma limpa e inteligente
    if (!hasValidTeamAssignments(activeAssignments, safeNumTeams, validEmpIds)) {
      const freshDist = distributeEmployeesToTeams(uniqueCategoryEmployees, safeNumTeams, vacationEmpIds);
      const balancedMap: Record<number, string[]> = {};
      for (let i = 0; i < safeNumTeams; i++) balancedMap[i] = [];
      freshDist.forEach(({ team, members }) => {
        balancedMap[team.id] = members.map((m) => m.id);
      });
      activeAssignments = balancedMap;
    }

    const result: { team: TeamConfig; members: Employee[] }[] = activeTeams.map((team) => {
      const memberIds = activeAssignments[team.id] || [];
      const members: Employee[] = [];
      memberIds.forEach((id: string) => {
        // Bloqueia se já tiver sido adicionado a qualquer equipe
        if (!globallyAssignedEmpIds.has(id)) {
          const emp = empById.get(id);
          if (emp) {
            globallyAssignedEmpIds.add(id);
            members.push(emp);
          }
        }
      });
      return { team, members };
    });

    // Se houver algum colaborador recém-cadastrado ainda não alocado no state, distribui sem duplicar
    const unassigned = uniqueCategoryEmployees.filter((emp) => !globallyAssignedEmpIds.has(emp.id));
    if (unassigned.length > 0) {
      unassigned.forEach((emp) => {
        if (!globallyAssignedEmpIds.has(emp.id)) {
          globallyAssignedEmpIds.add(emp.id);
          let smallestTeamIdx = 0;
          let smallestCount = Infinity;
          result.forEach((t, idx) => {
            if (t.members.length < smallestCount) {
              smallestCount = t.members.length;
              smallestTeamIdx = idx;
            }
          });
          result[smallestTeamIdx].members.push(emp);
        }
      });
    }

    return result;
  }, [categoryEmployees, settings.numTeams, teamAssignments, monthlyTeamAssignments, currentMonthKey, vacationEmpIds]);

  // Mapeamento rápido de colaborador -> equipe
  const employeeTeamMap = useMemo(() => {
    const map = new Map<string, TeamConfig>();
    distributedTeams.forEach(({ team, members }) => {
      members.forEach((emp) => map.set(emp.id, team));
    });
    return map;
  }, [distributedTeams]);

  // AUTO-HEALING DEFINITIVO: Detecta e sanitiza anomalias em escalas corrompidas no localStorage
  // 1) Corrige anomalias de 3 ou 4 folgas consecutivas causadas por rotações antigas
  // 2) Sincroniza 100% dos membros de uma mesma equipe para que tenham rigorosamente a mesma escala
  // 3) Garante que duas equipes nunca folguem os dois dias juntas em 5x2 (escala corrida contínua com 7 equipes)
  // 4) Corrige meses como Outubro se estiverem com folgas picadas (5x1 em vez de 5x2)
  useEffect(() => {
    let hasChanges = false;
    const updatedSchedules: Record<string, Record<string, Record<number, boolean | string>>> = { ...monthlySchedules };

    Object.entries(updatedSchedules).forEach(([monthKey, monthData]) => {
      if (!monthData || Object.keys(monthData).length === 0) return;
      if (manualMonths[monthKey]) return;

      // Protege escalas construídas manualmente (onde poucos dias de folga foram preenchidos até o momento)
      const empEntries = Object.values(monthData);
      const employeesWithFullOffs = empEntries.filter((daysMap) => {
        const offCount = Object.values(daysMap || {}).filter((v) => v === true || v === 'FOLGA').length;
        return offCount >= 6;
      }).length;
      if (employeesWithFullOffs < Math.ceil(categoryEmployees.length / 2)) return;

      const [yStr, mStr] = monthKey.split('-');
      const y = parseInt(yStr, 10);
      const m = parseInt(mStr, 10);
      const effectiveMonthScale = monthlyScaleTypes[monthKey] || settings.scaleType;
      const is5x2 = effectiveMonthScale === '5x2';
      if (!is5x2) return;

      const monthOffDayStyle: OffDayStyle = monthlyOffDayStyles[monthKey] || settings.offDayStyle || 'consecutive';
      const daysInM = new Date(y, m + 1, 0).getDate();
      const updatedMonthData: Record<string, Record<number, boolean | string>> = { ...monthData };
      let monthHasChanges = false;

      // Valida cada equipe em busca de anomalias
      distributedTeams.forEach(({ team, members }) => {
        if (members.length === 0) return;

        let teamHasAnomaly = false;
        let referenceSchedule: Record<number, boolean | string> | null = null;

        const previousMonthDate = new Date(y, m, 0);
        const previousMonthKey = `${previousMonthDate.getFullYear()}-${previousMonthDate.getMonth()}`;
        const previousMonthData = monthlySchedules[previousMonthKey];
        const previousMonthDays = previousMonthDate.getDate();
        const previousMonthStyle = monthlyOffDayStyles[previousMonthKey] || settings.offDayStyle || 'consecutive';
        const hasPreviousMonthOverrides = Boolean(previousMonthData) && members.some((member) => {
          const previousSchedule = previousMonthData?.[member.id];
          if (!previousSchedule) return false;
          for (let d = 1; d <= previousMonthDays; d++) {
            const value = previousSchedule[d];
            if (typeof value === 'string' && value !== 'FOLGA' && value !== 'TRABALHO') continue;
            const actualOff = value === true || value === 'FOLGA';
            const expectedOff = isTeamOff5x2(
              previousMonthDate.getFullYear(),
              previousMonthDate.getMonth(),
              d,
              team.id,
              settings.rotationMode ?? 'weekly_rotation',
              previousMonthStyle
            );
            if (actualOff !== expectedOff) return true;
          }
          return false;
        });

        // Alterações reais no mês anterior são preservadas; a geração seguinte faz apenas o ajuste de continuidade necessário.
        if (hasPreviousMonthOverrides) return;

        // Valida os padrões automáticos rotativos para qualquer quantidade de equipes.
        if (
          (monthOffDayStyle === 'interleaved' || settings.rotationMode !== 'fixed') &&
          settings.customTeamOffDays?.[team.id] === undefined
        ) {
          for (const member of members) {
            // Colaboradoras com ajuste dominical quinzenal (Art. 386 CLT) podem divergir da equipe em domingos/trocas semanais
            if (resolveEmployeeGender(member, settings.employeeGenders?.[member.id]).gender === 'F') {
              continue;
            }
            const empDays = updatedMonthData[member.id];
            if (!empDays) {
              teamHasAnomaly = true;
              break;
            }
            for (let d = 1; d <= daysInM; d++) {
              const expectedOff = isTeamOff5x2(
                y,
                m,
                d,
                team.id,
                settings.rotationMode ?? 'weekly_rotation',
                monthOffDayStyle
              );
              const val = empDays[d];
              if (typeof val === 'string' && val !== 'FOLGA' && val !== 'TRABALHO') {
                // Afastamento especial (FÉRIAS, ATESTADO, etc.): preserva
                continue;
              }
              const actualOff = val === true || val === 'FOLGA';
              if (actualOff !== expectedOff) {
                teamHasAnomaly = true;
                break;
              }
            }
            if (teamHasAnomaly) break;
          }
        } else {
          // Escala 5x2 Fixa ou com equipes manuais: valida anomalias estruturais
          for (const member of members) {
            if (resolveEmployeeGender(member, settings.employeeGenders?.[member.id]).gender === 'F') {
              continue;
            }
            const empDays = updatedMonthData[member.id];
            if (!empDays) {
              teamHasAnomaly = true;
              break;
            }

            // Verifica se há folga isolada de 1 dia ou mais de 2 folgas consecutivas em 5x2 fixa
            let consecutiveOff = 0;
            for (let d = 1; d <= daysInM; d++) {
              const val = empDays[d];
              const isOff = val === true || val === 'FOLGA';
              if (isOff) {
                consecutiveOff++;
                if (consecutiveOff > 2) {
                  teamHasAnomaly = true;
                  break;
                }
              } else {
                if (consecutiveOff === 1 && d > 2) {
                  teamHasAnomaly = true;
                  break;
                }
                consecutiveOff = 0;
              }
            }
            if (teamHasAnomaly) break;
          }
        }

        // Verifica divergência entre membros da mesma equipe
        if (!teamHasAnomaly) {
          for (const member of members) {
            if (resolveEmployeeGender(member, settings.employeeGenders?.[member.id]).gender === 'F') {
              continue;
            }
            const empDays = updatedMonthData[member.id];
            if (!empDays) continue;
            if (!referenceSchedule) {
              referenceSchedule = empDays;
            } else {
              for (let d = 1; d <= daysInM; d++) {
                const refVal = referenceSchedule[d];
                const curVal = empDays[d];
                const refIsSpecial = typeof refVal === 'string' && refVal !== 'FOLGA' && refVal !== 'TRABALHO';
                const curIsSpecial = typeof curVal === 'string' && curVal !== 'FOLGA' && curVal !== 'TRABALHO';
                if (!refIsSpecial && !curIsSpecial) {
                  const refIsOff = refVal === true || refVal === 'FOLGA';
                  const curIsOff = curVal === true || curVal === 'FOLGA';
                  if (refIsOff !== curIsOff) {
                    teamHasAnomaly = true;
                    break;
                  }
                }
              }
            }
            if (teamHasAnomaly) break;
          }
        }

        if (teamHasAnomaly) {
          monthHasChanges = true;
          const cleanTeamDays: Record<number, boolean> = {};
          if (
            monthOffDayStyle === 'interleaved' ||
            (settings.rotationMode !== 'fixed' && settings.customTeamOffDays?.[team.id] === undefined)
          ) {
            for (let d = 1; d <= daysInM; d++) {
              cleanTeamDays[d] = isTeamOff5x2(
                y,
                m,
                d,
                team.id,
                settings.rotationMode ?? 'weekly_rotation',
                monthOffDayStyle
              );
            }
          } else {
            const defaultFirstOff = getInitialTeamOffDay(
              team.id,
              settings.numTeams,
              '5x2',
              settings.customTeamOffDays
            );
            const teamOffs = buildTeamMonthOffDays(daysInM, '5x2', { firstOff: defaultFirstOff, isSecondDayOfOff: false });
            Object.assign(cleanTeamDays, teamOffs);
          }

          members.forEach((member) => {
            const currentEmpDays = updatedMonthData[member.id] || {};
            const preserved: Record<number, boolean | string> = {};
            for (let d = 1; d <= daysInM; d++) {
              const existingVal = currentEmpDays[d];
              if (typeof existingVal === 'string' && existingVal !== 'FOLGA' && existingVal !== 'TRABALHO') {
                preserved[d] = existingVal;
              } else {
                preserved[d] = Boolean(cleanTeamDays[d]);
              }
            }
            updatedMonthData[member.id] = preserved;
          });
        }
      });

      if (monthHasChanges) {
        hasChanges = true;
        updatedSchedules[monthKey] = updatedMonthData;
      }
    });

    if (hasChanges) {
      setMonthlySchedules(updatedSchedules);
    }
  }, [distributedTeams, monthlyScaleTypes, monthlyOffDayStyles, settings, manualMonths, categoryEmployees.length]);

  // 4. Modals state
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  // Sempre que mudar o mês visualizado, reseta a rolagem horizontal para o Dia 01
  useEffect(() => {
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollLeft = 0;
    }
  }, [viewMonth, viewYear]);

  // Drag and drop state para movimentação entre equipes e reordenação
  const [draggedEmpId, setDraggedEmpId] = useState<string | null>(null);
  const [dragOverEmpId, setDragOverEmpId] = useState<string | null>(null);
  const [dragOverTeamId, setDragOverTeamId] = useState<number | null>(null);

  // Estado e refs para arraste horizontal da tabela ao clicar e segurar (pan)
  const [isTablePanning, setIsTablePanning] = useState(false);
  const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const suppressNextTableClickRef = useRef(false);

  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      const pan = panStateRef.current;
      const container = tableContainerRef.current;
      if (!pan.active || !container) return;

      const deltaX = e.clientX - pan.startX;
      if (!pan.moved && Math.abs(deltaX) > 5) {
        pan.moved = true;
        suppressNextTableClickRef.current = true;
        setIsTablePanning(true);
      }

      if (pan.moved) {
        e.preventDefault();
        container.scrollLeft = pan.startScrollLeft - deltaX;
      }
    };

    const handleWindowMouseUp = () => {
      if (!panStateRef.current.active) return;
      const didMove = panStateRef.current.moved;
      panStateRef.current.active = false;
      panStateRef.current.moved = false;
      if (didMove) {
        setIsTablePanning(false);
        window.setTimeout(() => {
          suppressNextTableClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, []);

  // Floating menu anchor state (Posição em relação à tela usando getBoundingClientRect)
  const [menuAnchor, setMenuAnchor] = useState<{
    employee: Employee;
    top: number;
    left: number;
  } | null>(null);

  // Cell popover menu anchor state
  const [cellMenuAnchor, setCellMenuAnchor] = useState<CellMenuAnchor | null>(null);

  // Leave Modal state
  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [selectedEmpForLeave, setSelectedEmpForLeave] = useState<Employee | null>(null);
  const [selectedLeaveType, setSelectedLeaveType] = useState<LeaveType>('FERIAS');
  const [selectedExistingLeave, setSelectedExistingLeave] = useState<EmployeeLeave | null>(null);

  // Fecha os menus flutuantes ao rolar a página ou tabela
  useEffect(() => {
    const handleScroll = () => {
      if (menuAnchor) setMenuAnchor(null);
      if (cellMenuAnchor) setCellMenuAnchor(null);
    };
    window.addEventListener('scroll', handleScroll, true);
    return () => window.removeEventListener('scroll', handleScroll, true);
  }, [menuAnchor, cellMenuAnchor]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Navigate viewed month
  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Abre o menu de opções da célula ao clicar no quadradinho
  const handleOpenCellMenu = (
    e: React.MouseEvent,
    emp: Employee,
    dayNumber: number,
    dd: string
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 310;
    const menuWidth = 260;
    const openUpwards = rect.bottom + menuHeight > window.innerHeight;
    const top = openUpwards ? Math.max(10, rect.top - menuHeight) : rect.bottom + 4;
    const left = Math.min(Math.max(10, rect.left - 40), window.innerWidth - menuWidth - 20);

    const team = employeeTeamMap.get(emp.id) || TEAMS[0];
    const offs = getEmployeeOffsMap(emp.id, team.id);
    const currentStatus = getDayStatus(offs[dayNumber]);

    setCellMenuAnchor({
      employee: emp,
      dayNumber,
      dateKey: `${dd}/${String(viewMonth + 1).padStart(2, '0')}`,
      currentStatus,
      top,
      left,
    });
  };

  // Aplica o status selecionado para a célula
  const handleSelectCellStatus = (
    empId: string,
    dayNumber: number,
    option: CellOptionKey
  ) => {
    const emp = categoryEmployees.find((e) => e.id === empId);
    const dateCol = dateColumns.find((c) => c.dayNumber === dayNumber);
    const dateStr = dateCol
      ? `${dateCol.dd}/${String(viewMonth + 1).padStart(2, '0')}`
      : `${dayNumber}`;
    const daysInCurrentMonth = dateColumns.length;

    if (Object.keys(currentMonthSchedule).length === 0) {
      setManualMonths((prev) => ({ ...prev, [currentMonthKey]: true }));
    }

    setMonthlySchedules((prev) => {
      const monthData = prev[currentMonthKey] || {};
      const wasEmpty = Object.keys(monthData).length === 0;
      const baseMonthData: Record<string, Record<number, boolean | string>> = wasEmpty ? {} : { ...monthData };

      if (wasEmpty) {
        categoryEmployees.forEach((categoryEmp) => {
          const blankDays: Record<number, boolean> = {};
          for (let d = 1; d <= daysInCurrentMonth; d++) {
            blankDays[d] = false;
          }
          baseMonthData[categoryEmp.id] = blankDays;
        });
      }

      const empOff = baseMonthData[empId] || {};

      let nextVal: boolean | string;
      if (option === 'TRABALHO') {
        nextVal = false;
      } else if (option === 'FOLGA') {
        nextVal = true;
      } else {
        nextVal = option;
      }

      return {
        ...prev,
        [currentMonthKey]: {
          ...baseMonthData,
          [empId]: {
            ...empOff,
            [dayNumber]: nextVal,
          },
        },
      };
    });

    const cfg = CELL_STATUS_CONFIG[option];
    showToast(
      option === 'TRABALHO'
        ? `🟩 Trabalho definido: ${emp?.name || 'Colaborador'} no dia ${dateStr}.`
        : `${cfg.emoji} ${cfg.label} definido: ${emp?.name || 'Colaborador'} no dia ${dateStr}.`
    );
  };

  // Open menu on click at employee name
  const handleOpenMenu = (e: React.MouseEvent, emp: Employee) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 280;
    const openUpwards = rect.bottom + menuHeight > window.innerHeight;
    const top = openUpwards ? Math.max(10, rect.top - menuHeight) : rect.bottom + 6;
    const left = Math.min(rect.left, window.innerWidth - 260);

    setMenuAnchor({
      employee: emp,
      top,
      left,
    });
  };

  // Open Leave Modal for specific employee and type (supports multiple leaves per employee)
  const handleOpenLeaveModal = (
    emp: Employee,
    leaveType: LeaveType,
    existingLeave?: EmployeeLeave | null
  ) => {
    setMenuAnchor(null);
    setSelectedEmpForLeave(emp);
    setSelectedLeaveType(leaveType);
    setSelectedExistingLeave(existingLeave ?? null);
    setIsLeaveModalOpen(true);
  };

  // Save Leave (Férias, Atestado, INSS, Exame) - supports multiple leaves and editing a specific leave
  const handleSaveLeave = (
    leaveData: Omit<EmployeeLeave, 'id'>,
    existingLeaveId?: string
  ) => {
    setLeaves((prev) => {
      if (existingLeaveId) {
        return prev.map((l) =>
          l.id === existingLeaveId ? { ...leaveData, id: existingLeaveId } : l
        );
      }
      const newLeave: EmployeeLeave = {
        ...leaveData,
        id: `leave-${Date.now()}`,
      };
      return [...prev, newLeave];
    });

    let label = 'Férias aplicadas';
    if (leaveData.type === 'ATESTADO') label = 'Atestado aplicado';
    else if (leaveData.type === 'INSS') label = 'Afastamento INSS aplicado';
    else if (leaveData.type === 'EXAME') label = 'Exame registrado';
    showToast(`✅ ${label} com sucesso para ${selectedEmpForLeave?.name || 'colaborador'}!`);
  };

  // Remove Leave
  const handleRemoveLeave = (leaveId: string) => {
    setLeaves((prev) => prev.filter((l) => l.id !== leaveId));
    showToast('Afastamento removido da escala.');
  };

  // MOVIMENTAÇÃO DE COLABORADOR (TRANSFERÊNCIA DE EQUIPE OU REORDENAÇÃO)
  // Permite qualquer quantidade de colaboradores por equipe (ex: 4 em uma e 2 na outra)
  // e reajusta as folgas automaticamente se mudar de equipe
  const handleMoveCollaborator = (
    sourceEmpId: string,
    targetTeamId: number,
    targetEmpId?: string
  ) => {
    const movedEmp = categoryEmployees.find((e) => e.id === sourceEmpId);
    if (!movedEmp) return;

    // Identifica a equipe de origem exatamente como exibida no mês visualizado
    let sourceTeamId: number | null = employeeTeamMap.get(sourceEmpId)?.id ?? null;
    if (sourceTeamId === null) {
      const fallbackMap = monthlyTeamAssignments[currentMonthKey] || teamAssignments;
      for (const [tIdStr, members] of Object.entries(fallbackMap)) {
        if (members.includes(sourceEmpId)) {
          sourceTeamId = Number(tIdStr);
          break;
        }
      }
    }
    if (sourceTeamId === null) {
      sourceTeamId = 0;
    }

    // Se estiver soltando no mesmo colaborador na mesma equipe, nada a fazer
    if (sourceTeamId === targetTeamId && targetEmpId === sourceEmpId) {
      return;
    }

    // Monta o novo mapeamento a partir das equipes efetivamente exibidas na tela
    const currentAssignments: Record<number, string[]> = {};
    for (let i = 0; i < settings.numTeams; i++) {
      currentAssignments[i] = [];
    }
    distributedTeams.forEach(({ team, members }) => {
      currentAssignments[team.id] = members.map((m) => m.id);
    });

    const nextAssignments = moveEmployeeInTeamAssignments(
      currentAssignments,
      settings.numTeams,
      sourceEmpId,
      targetTeamId,
      targetEmpId
    );

    setMonthlyTeamAssignments((prev) => ({
      ...prev,
      [currentMonthKey]: nextAssignments,
    }));

    // Se o mês ainda não tem escala gerada, atualiza também a divisão base do setor
    if (!isCurrentMonthGenerated) {
      setTeamAssignments(nextAssignments);
    }

    // 3. Se mudou de equipe e o mês possui escala gerada, reajusta as folgas automaticamente para a equipe de destino
    if (sourceTeamId !== targetTeamId) {
      const destTeam = TEAMS.find((t: TeamConfig) => t.id === targetTeamId) || TEAMS[targetTeamId];

      setMonthlySchedules((prev) => {
        const monthSchedule = { ...(prev[currentMonthKey] || {}) };
        if (Object.keys(monthSchedule).length === 0) {
          return prev;
        }

        const mScale = monthlyScaleTypes[currentMonthKey] || settings.scaleType;
        const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
        const monthOffDayStyle = monthlyOffDayStyles[currentMonthKey] || settings.offDayStyle || 'consecutive';

        const destPattern = buildTransferredEmployeeSchedule({
          daysInMonth,
          year: viewYear,
          month: viewMonth,
          targetTeamId,
          targetTeamMemberIds: nextAssignments[targetTeamId] || [],
          sourceEmpId,
          monthSchedule,
          scaleType: mScale,
          numTeams: settings.numTeams,
          offDayStyle: monthOffDayStyle,
          rotationMode: settings.rotationMode ?? 'weekly_rotation',
          customTeamOffDays: settings.customTeamOffDays,
        });

        monthSchedule[sourceEmpId] = destPattern;
        return {
          ...prev,
          [currentMonthKey]: monthSchedule,
        };
      });

      showToast(
        `🔄 ${movedEmp.name} transferido para a ${destTeam?.name || `Equipe ${targetTeamId + 1}`} (${nextAssignments[targetTeamId].length} colaboradores). Folgas reajustadas automaticamente!`
      );
    } else {
      showToast(`↕️ Posição de ${movedEmp.name} reordenada na equipe.`);
    }

    // Persiste no master de colaboradores ordenado por equipes
    if (onReorderEmployees) {
      const flattened: Employee[] = [];
      const empMap = new Map<string, Employee>();
      categoryEmployees.forEach((e) => empMap.set(e.id, e));

      for (let i = 0; i < settings.numTeams; i++) {
        (nextAssignments[i] || []).forEach((id) => {
          const emp = empMap.get(id);
          if (emp) flattened.push(emp);
        });
      }
      onReorderEmployees(flattened);
    }
  };

  // Mover diretamente para uma equipe pelo menu de opções
  const handleMoveToTeam = (emp: Employee, targetTeamId: number) => {
    setMenuAnchor(null);
    handleMoveCollaborator(emp.id, targetTeamId);
  };

  // Handlers de arraste horizontal da tabela (clicar e segurar)
  const handleTableMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const container = tableContainerRef.current;
    if (!container) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('[draggable="true"], [data-no-pan="true"], button, input, select, textarea, a')) {
      return;
    }

    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: container.scrollLeft,
      moved: false,
    };
    suppressNextTableClickRef.current = false;
  };

  const handleTableClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextTableClickRef.current) {
      suppressNextTableClickRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  };

  // Handlers de Drag and Drop
  const handleDragStart = (e: React.DragEvent, empId: string) => {
    e.dataTransfer.setData('text/plain', empId);
    e.dataTransfer.effectAllowed = 'move';
    const row = (e.currentTarget as HTMLElement).closest('tr');
    if (row && e.dataTransfer.setDragImage) {
      e.dataTransfer.setDragImage(row, 40, 20);
    }
    setDraggedEmpId(empId);
  };

  const handleDragOverRow = (e: React.DragEvent, empId: string, teamId: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverEmpId !== empId) {
      setDragOverEmpId(empId);
    }
    if (dragOverTeamId !== teamId) {
      setDragOverTeamId(teamId);
    }
  };

  const handleDropOnRow = (e: React.DragEvent, targetEmpId: string, targetTeamId: number) => {
    e.preventDefault();
    const sourceEmpId = e.dataTransfer.getData('text/plain') || draggedEmpId;
    setDraggedEmpId(null);
    setDragOverEmpId(null);
    setDragOverTeamId(null);
    if (sourceEmpId) {
      handleMoveCollaborator(sourceEmpId, targetTeamId, targetEmpId);
    }
  };

  const handleDropOnTeam = (e: React.DragEvent, targetTeamId: number) => {
    e.preventDefault();
    const sourceEmpId = e.dataTransfer.getData('text/plain') || draggedEmpId;
    setDraggedEmpId(null);
    setDragOverEmpId(null);
    setDragOverTeamId(null);
    if (sourceEmpId) {
      handleMoveCollaborator(sourceEmpId, targetTeamId);
    }
  };

  const handleDragEnd = () => {
    setDraggedEmpId(null);
    setDragOverEmpId(null);
    setDragOverTeamId(null);
  };

  // Helper to check if a specific day is covered by Férias or Atestado
  const getDayLeave = (empId: string, fullDate: string): EmployeeLeave | null => {
    return (
      leaves.find(
        (l) => l.employeeId === empId && fullDate >= l.startDate && fullDate <= l.endDate
      ) || null
    );
  };

  // Gerador de Escala Mensal (com suporte a Continuidade, Transição 5x1 <-> 5x2, Reorganização de Equipes e Regra de Máximo 6 Dias Trabalhados)
  const generateScheduleForMonth = (
    targetMonth: number,
    targetYear: number,
    cfg: CategoryScheduleSettings,
    mode: GenerationMode,
    compensatorySunday: CompensatorySundayMode = 'auto',
    explicitTeams?: { team: TeamConfig; members: Employee[] }[],
    targetScaleType?: ScaleType,
    offDayStyle?: OffDayStyle,
    femaleBiweeklySunday: boolean = false
  ) => {
    const targetKey = `${targetYear}-${targetMonth}`;
    const daysInTarget = new Date(targetYear, targetMonth + 1, 0).getDate();
    const effectiveScaleType = targetScaleType || cfg.scaleType;
    const effectiveOffDayStyle =
      offDayStyle || monthlyOffDayStyles[targetKey] || cfg.offDayStyle || 'consecutive';

    // Se o modo for manual, limpa as folgas e deixa todos em trabalho para o usuário definir manualmente
    if (mode === 'manual') {
      const blankMonthData: Record<string, Record<number, boolean>> = {};
      const teams = explicitTeams ?? distributedTeams;
      teams.forEach(({ members }) => {
        members.forEach((emp) => {
          const empDays: Record<number, boolean> = {};
          for (let d = 1; d <= daysInTarget; d++) {
            empDays[d] = false;
          }
          blankMonthData[emp.id] = empDays;
        });
      });
      setMonthlyScaleTypes((prev) => ({
        ...prev,
        [targetKey]: effectiveScaleType,
      }));
      setManualMonths((prev) => ({
        ...prev,
        [targetKey]: true,
      }));
      setMonthlySchedules((prev) => ({
        ...prev,
        [targetKey]: blankMonthData,
      }));
      setViewMonth(targetMonth);
      setViewYear(targetYear);
      if (tableContainerRef.current) {
        tableContainerRef.current.scrollLeft = 0;
      }
      showToast('✏️ Escala em branco pronta! Clique diretamente nas células para definir as folgas manualmente.');
      return;
    }

    // Dados do mês anterior para cálculo de continuidade
    const pMonth = targetMonth === 0 ? 11 : targetMonth - 1;
    const pYear = targetMonth === 0 ? targetYear - 1 : targetYear;
    const pKey = `${pYear}-${pMonth}`;
    const prevMonthData = monthlySchedules[pKey];
    const prevMonthTotalDays = new Date(pYear, pMonth + 1, 0).getDate();

    // Mapeia colaboradores únicos para garantir ausência de duplicatas
    const uniqueCategoryEmployees: Employee[] = [];
    const empById = new Map<string, Employee>();
    const seenRegistrations = new Set<string>();
    const seenNames = new Set<string>();
    categoryEmployees.forEach((emp) => {
      const regKey = emp.registration?.trim().toUpperCase();
      const nameKey = emp.name?.trim().toLowerCase();
      if (regKey && seenRegistrations.has(regKey)) return;
      if (nameKey && seenNames.has(nameKey)) return;
      if (regKey) seenRegistrations.add(regKey);
      if (nameKey) seenNames.add(nameKey);
      empById.set(emp.id, emp);
      uniqueCategoryEmployees.push(emp);
    });

    let activeTeamsForGeneration: { team: TeamConfig; members: Employee[] }[] = [];

    // Se for continuidade e houver histórico do mês anterior:
    // As equipes MANTÊM sua formação intacta (ninguém é tirado de sua equipe)
    // e o ciclo de folgas de cada equipe CONTINUA exatamente de onde parou no mês anterior!
    if (mode === 'continuidade' && prevMonthData) {
      const safeNumTeams = Math.max(1, Math.min(cfg.numTeams, TEAMS.length));
      const validEmpIds = new Set(uniqueCategoryEmployees.map((e) => e.id));
      let sourceTeamsMap = monthlyTeamAssignments[pKey];

      if (!hasValidTeamAssignments(sourceTeamsMap, safeNumTeams, validEmpIds)) {
        sourceTeamsMap = teamAssignments;
      }
      if (!hasValidTeamAssignments(sourceTeamsMap, safeNumTeams, validEmpIds)) {
        const fresh = distributeEmployeesToTeams(uniqueCategoryEmployees, safeNumTeams, vacationEmpIds);
        const map: Record<number, string[]> = {};
        for (let i = 0; i < safeNumTeams; i++) map[i] = [];
        fresh.forEach(({ team, members }) => {
          map[team.id] = members.map((m) => m.id);
        });
        sourceTeamsMap = map;
      }

      const targetTeamsMap: Record<number, string[]> = {};
      for (let i = 0; i < safeNumTeams; i++) targetTeamsMap[i] = [];

      const assignedEmpIds = new Set<string>();
      for (let i = 0; i < safeNumTeams; i++) {
        const ids = sourceTeamsMap[i] || [];
        ids.forEach((id) => {
          if (!assignedEmpIds.has(id)) {
            const emp = empById.get(id);
            if (emp) {
              targetTeamsMap[i].push(id);
              assignedEmpIds.add(id);
            }
          }
        });
      }

      // Distribui novos colaboradores não alocados para as equipes menores
      uniqueCategoryEmployees.forEach((emp) => {
        if (!assignedEmpIds.has(emp.id)) {
          let minT = 0;
          let minCount = Infinity;
          for (let i = 0; i < safeNumTeams; i++) {
            if (targetTeamsMap[i].length < minCount) {
              minCount = targetTeamsMap[i].length;
              minT = i;
            }
          }
          targetTeamsMap[minT].push(emp.id);
          assignedEmpIds.add(emp.id);
        }
      });

      // Salva alocação de equipes no mês de destino
      setMonthlyTeamAssignments((prev) => ({
        ...prev,
        [targetKey]: targetTeamsMap,
      }));

      activeTeamsForGeneration = TEAMS.slice(0, safeNumTeams).map((team) => ({
        team,
        members: targetTeamsMap[team.id].map((id) => empById.get(id)!).filter(Boolean),
      }));
    } else {
      activeTeamsForGeneration = explicitTeams ?? distributedTeams;
      const targetMap: Record<number, string[]> = {};
      for (let i = 0; i < cfg.numTeams; i++) targetMap[i] = [];
      activeTeamsForGeneration.forEach(({ team, members }) => {
        targetMap[team.id] = members.map((m) => m.id);
      });
      setMonthlyTeamAssignments((prev) => ({
        ...prev,
        [targetKey]: targetMap,
      }));
    }

    // Registra a escala e estilo utilizados para este mês
    setMonthlyScaleTypes((prev) => ({
      ...prev,
      [targetKey]: effectiveScaleType,
    }));
    setMonthlyOffDayStyles((prev) => ({
      ...prev,
      [targetKey]: effectiveOffDayStyle,
    }));

    const newMonthData: Record<string, Record<number, boolean>> = {};

    activeTeamsForGeneration.forEach(({ team, members }) => {
      if (members.length === 0) return;

      const memberIds = members.map((m) => m.id);
      let defaultFirstOff = getInitialTeamOffDay(
        team.id,
        cfg.numTeams,
        effectiveScaleType,
        cfg.customTeamOffDays
      );

      let teamDays: Record<number, boolean> = {};

        if (
          effectiveScaleType === '5x2' &&
          (effectiveOffDayStyle === 'interleaved' || cfg.customTeamOffDays?.[team.id] === undefined)
        ) {
          // Mantém o padrão semanal estável entre meses e aplica rotação semanal quando configurada.
          for (let d = 1; d <= daysInTarget; d++) {
            teamDays[d] = isTeamOff5x2(
              targetYear,
              targetMonth,
              d,
              team.id,
              cfg.rotationMode ?? 'weekly_rotation',
              effectiveOffDayStyle
            );
        }
      } else {
        // CÁLCULO DE CONTINUIDADE REAL DA EQUIPE:
        let continuity = {
          firstOff: defaultFirstOff,
          isSecondDayOfOff: false,
        };

        if (mode === 'continuidade' && prevMonthData) {
          continuity = computeTeamContinuityOffDays(
            prevMonthData,
            memberIds,
            prevMonthTotalDays,
            effectiveScaleType,
            defaultFirstOff
          );
        }

        teamDays = buildTeamMonthOffDays(daysInTarget, effectiveScaleType, continuity);
      }

      if (effectiveScaleType === '5x2' && mode === 'continuidade' && prevMonthData) {
        teamDays = enforce5x2TeamContinuity(
          teamDays,
          memberIds,
          prevMonthData,
          prevMonthTotalDays,
          effectiveOffDayStyle
        );
      }

      // TODOS os membros da mesma equipe recebem RIGOROSAMENTE a mesma escala
      members.forEach((emp) => {
        newMonthData[emp.id] = { ...teamDays };
      });
    });

    // Folga compensatória de domingo (se 5x1 ou 6x1)
    if (compensatorySunday === 'auto' && effectiveScaleType !== '5x2') {
      const sundays: number[] = [];
      for (let d = 1; d <= daysInTarget; d++) {
        const date = new Date(targetYear, targetMonth, d);
        if (date.getDay() === 0) {
          sundays.push(d);
        }
      }

      const numSundays = sundays.length;

      if (numSundays > 0) {
        activeTeamsForGeneration.forEach(({ members }) => {
          const zeroSundayEmployees = members.filter((emp) => {
            const empDays = newMonthData[emp.id] || {};
            const sunOffCount = sundays.filter((sDay) => empDays[sDay] === true).length;
            return sunOffCount === 0;
          });

          const totalZero = zeroSundayEmployees.length;
          if (totalZero === 0) return;

          zeroSundayEmployees.forEach((emp, index) => {
            const assignedSundayIdx = index % numSundays;
            const targetSunday = sundays[assignedSundayIdx];
            newMonthData[emp.id][targetSunday] = true;
          });
        });
      }
    }

    // REGRA DE OURO: Nenhum colaborador pode ultrapassar 6 dias consecutivos trabalhados
    // Em 5x2, a equipe já garante 2 folgas consecutivas e descanso perfeito.
    // Aplicamos o ajuste individual apenas para escalas móveis 5x1 ou 6x1:
    if (effectiveScaleType !== '5x2') {
      uniqueCategoryEmployees.forEach((emp) => {
        const empDays = newMonthData[emp.id];
        if (!empDays) return;

        let workedAtEnd = 0;
        if (prevMonthData && prevMonthData[emp.id]) {
          const empPrev = prevMonthData[emp.id];
          for (let d = prevMonthTotalDays; d >= 1; d--) {
            if (empPrev[d] === true) break;
            workedAtEnd++;
          }
        }

        let consecutive = workedAtEnd;
        for (let d = 1; d <= daysInTarget; d++) {
          if (empDays[d] === true) {
            consecutive = 0;
          } else {
            consecutive++;
            if (consecutive > 6) {
              empDays[d] = true;
              consecutive = 0;
            }
          }
        }
      });
    }

    // Regra Art. 386 CLT: garante domingo quinzenal para colaboradoras identificadas como Feminino ('F')
    const finalMonthData =
      compensatorySunday === 'auto' && femaleBiweeklySunday
        ? applyFemaleBiweeklySundayRule({
            employees: uniqueCategoryEmployees,
            schedule: newMonthData,
            year: targetYear,
            month: targetMonth,
            scaleType: effectiveScaleType,
            previousMonthSchedule: prevMonthData,
            previousMonthDays: prevMonthTotalDays,
            genderOverrides: cfg.employeeGenders,
          })
        : newMonthData;

    setManualMonths((prev) => {
      if (!prev[targetKey]) return prev;
      const next = { ...prev };
      delete next[targetKey];
      return next;
    });
    setMonthlySchedules((prev) => ({
      ...prev,
      [targetKey]: finalMonthData,
    }));

    setViewMonth(targetMonth);
    setViewYear(targetYear);
    if (tableContainerRef.current) {
      tableContainerRef.current.scrollLeft = 0;
    }
  };


  // CONFIRMAÇÃO DE GERAÇÃO (Modal Gerar Folga)
  const handleConfirmGenerate = (options: GenerateFolgaOptions) => {
    if (options.offDayStyle) {
      setMonthlyOffDayStyles((prev) => ({
        ...prev,
        [`${options.targetYear}-${options.targetMonth}`]: options.offDayStyle!,
      }));
    }
    generateScheduleForMonth(
      options.targetMonth,
      options.targetYear,
      settings,
      options.mode,
      options.compensatorySunday ?? 'auto',
      undefined,
      options.targetScaleType,
      options.offDayStyle,
      options.femaleBiweeklySunday ?? false
    );

    if (options.mode === 'manual') {
      showToast(
        `✏️ Escala de ${MONTH_NAMES[options.targetMonth]}/${options.targetYear} pronta para Configuração Manual! Clique nas células para definir as folgas.`
      );
      return;
    }

    const scaleName = options.targetScaleType || settings.scaleType;
    const styleDesc =
      scaleName === '5x2'
        ? options.offDayStyle === 'interleaved'
          ? ' (Folgas Intercaladas 3x1 + 2x1)'
          : ' (Folgas Consecutivas)'
        : '';
    const modeLabel =
      options.mode === 'continuidade'
        ? `com continuidade entre meses e proteção para não estender sequências no novo mês acima de 6 dias`
        : 'como nova escala';
    showToast(
      `✨ Escala ${scaleName}${styleDesc} gerada ${modeLabel} para ${MONTH_NAMES[options.targetMonth]}/${options.targetYear}!`
    );
  };

  // Exportar Escala para Excel com Formatação Completa de Cores (Apenas Colaboradores Ativos na Escala)
  const handleExportExcel = async () => {
    try {
      setIsExporting(true);
      const teamsForExport = distributedTeams.map(({ team, members }) => ({
        team,
        members: members.filter((emp) => !isEmployeeOnVacation(emp.id)),
      }));

      await exportScheduleToExcel({
        roleName,
        shift,
        month: viewMonth,
        year: viewYear,
        dateColumns,
        distributedTeams: teamsForExport,
        schedule: currentMonthSchedule,
        leaves,
        scaleType: currentViewScaleType,
      });
      showToast('📊 Planilha Excel (.xlsx) baixada com sucesso com todas as cores!');
    } catch (err) {
      console.error('Erro na exportação Excel:', err);
      showToast('❌ Erro ao exportar planilha Excel.');
    } finally {
      setIsExporting(false);
    }
  };

  // Reset current month with confirmation dialog
  const handleResetCurrentMonth = () => {
    const monthName = MONTH_NAMES[viewMonth];
    if (
      !window.confirm(
        `Deseja realmente resetar a escala de ${monthName} de ${viewYear}? Todas as folgas geradas deste mês serão removidas.`
      )
    ) {
      return;
    }
    setManualMonths((prev) => ({
      ...prev,
      [currentMonthKey]: true,
    }));
    setMonthlySchedules((prev) => {
      const next = { ...prev };
      delete next[currentMonthKey];
      return next;
    });
    showToast(`Escala de ${monthName}/${viewYear} resetada.`);
  };

  // Rebalanceamento inteligente das equipes considerando colaboradores ativos e férias
  const handleRebalanceTeams = () => {
    const safeNum = Math.max(1, Math.min(settings.numTeams, TEAMS.length));
    const freshDist = distributeEmployeesToTeams(categoryEmployees, safeNum, vacationEmpIds);
    const rebalanced: Record<number, string[]> = {};
    for (let i = 0; i < safeNum; i++) rebalanced[i] = [];
    freshDist.forEach(({ team, members }) => {
      rebalanced[team.id] = members.map((m) => m.id);
    });
    setTeamAssignments(rebalanced);
    setMonthlyTeamAssignments((prev) => ({
      ...prev,
      [currentMonthKey]: rebalanced,
    }));
    showToast(`⚖️ Equipes rebalanceadas: ${categoryEmployees.length} colaboradores distribuídos de forma equilibrada!`);
  };

  // Atualiza sexo do colaborador (salva no settings do setor para sincronizar em nuvem + master de colaboradores)
  const handleChangeEmployeeGender = (emp: Employee, gender: EmployeeGender | undefined) => {
    setSettings((prev) => {
      const nextOverrides = { ...(prev.employeeGenders || {}) };
      if (gender) {
        nextOverrides[emp.id] = gender;
      } else {
        delete nextOverrides[emp.id];
      }
      return {
        ...prev,
        employeeGenders: nextOverrides,
      };
    });
    onUpdateEmployeeGender?.(emp.id, gender);
    const label = gender === 'F' ? 'Feminino (♀)' : gender === 'M' ? 'Masculino (♂)' : 'Automático';
    showToast(`Sexo de ${emp.name} definido como ${label}.`);
  };

  const femaleEmployeesCount = useMemo(() => {
    return categoryEmployees.filter(
      (e) => resolveEmployeeGender(e, settings.employeeGenders?.[e.id]).gender === 'F'
    ).length;
  }, [categoryEmployees, settings.employeeGenders]);

  // Obtém as folgas de um colaborador (respeitando escalas salvas no mês visualizado)
  const getEmployeeOffsMap = (empId: string, _teamId?: number): Record<number, boolean | string> => {
    return currentMonthSchedule[empId] || {};
  };

  // Colaboradores da categoria com férias ativas no mês visualizado
  const vacationEmployeesInMonth = useMemo(() => {
    return categoryEmployees
      .map((emp) => {
        const leave = leaves.find(
          (l) =>
            l.employeeId === emp.id &&
            l.type === 'FERIAS' &&
            dateColumns.some((col) => col.fullDate >= l.startDate && col.fullDate <= l.endDate)
        );
        if (!leave) return null;
        const team = employeeTeamMap.get(emp.id) || TEAMS[0];
        return {
          employee: emp,
          leave,
          team,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [categoryEmployees, leaves, dateColumns, employeeTeamMap]);

  // Verifica se o colaborador tem férias no mês (removendo-o da tabela de escala)
  const isEmployeeOnVacation = (empId: string): boolean => {
    return vacationEmployeesInMonth.some((v) => v.employee.id === empId);
  };

  // Data Atual Real
  const today = useMemo(() => new Date(), []);
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth(); // 0-indexed (10 para Novembro)
  const todayDay = today.getDate(); // 19

  // Dia selecionado para exibir os dados (padrão: data atual / hoje)
  const [selectedDayForMetrics, setSelectedDayForMetrics] = useState<number>(() => {
    const now = new Date();
    if (viewYear === now.getFullYear() && viewMonth === now.getMonth()) {
      return now.getDate();
    }
    return 1;
  });

  // Atualiza selectedDayForMetrics se o mês/ano visualizado mudar
  useEffect(() => {
    const now = new Date();
    if (viewYear === now.getFullYear() && viewMonth === now.getMonth()) {
      setSelectedDayForMetrics(now.getDate());
    } else {
      setSelectedDayForMetrics(1);
    }
  }, [viewMonth, viewYear]);

  // Data formatada para a métrica selecionada (YYYY-MM-DD)
  const selectedDateStr = useMemo(() => {
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(selectedDayForMetrics).padStart(2, '0');
    return `${viewYear}-${mm}-${dd}`;
  }, [viewYear, viewMonth, selectedDayForMetrics]);

  const isSelectedDayToday =
    viewYear === todayYear &&
    viewMonth === todayMonth &&
    selectedDayForMetrics === todayDay;

  // 1. Total Férias no Dia Atual
  const feriasTodayList = useMemo(() => {
    return categoryEmployees.filter((emp) =>
      leaves.some(
        (l) =>
          l.employeeId === emp.id &&
          l.type === 'FERIAS' &&
          selectedDateStr >= l.startDate &&
          selectedDateStr <= l.endDate
      )
    );
  }, [categoryEmployees, leaves, selectedDateStr]);
  const totalFeriasHoje = feriasTodayList.length;

  // 2. Total Atestado no Dia Atual
  const atestadoTodayList = useMemo(() => {
    return categoryEmployees.filter((emp) => {
      const hasLeave = leaves.some(
        (l) =>
          String(l.employeeId) === String(emp.id) &&
          l.type === 'ATESTADO' &&
          selectedDateStr >= l.startDate &&
          selectedDateStr <= l.endDate
      );
      if (hasLeave) return true;
      const team = employeeTeamMap.get(emp.id) || TEAMS[0];
      const offs = getEmployeeOffsMap(emp.id, team.id);
      const val = offs[selectedDayForMetrics];
      return val === 'ATESTADO' || val === 'ATESTADO_MEDICO' || val === 'ATESTADOS';
    });
  }, [categoryEmployees, leaves, selectedDateStr, selectedDayForMetrics, employeeTeamMap, currentMonthSchedule, isCurrentMonthGenerated, settings]);
  const totalAtestadoHoje = atestadoTodayList.length;

  // 3. Total INSS no Dia Atual (inclui afastamentos gerais e marcação direta na célula)
  const inssTodayList = useMemo(() => {
    return categoryEmployees.filter((emp) => {
      const hasLeave = leaves.some(
        (l) =>
          l.employeeId === emp.id &&
          l.type === 'INSS' &&
          selectedDateStr >= l.startDate &&
          selectedDateStr <= l.endDate
      );
      if (hasLeave) return true;
      const team = employeeTeamMap.get(emp.id) || TEAMS[0];
      const offs = getEmployeeOffsMap(emp.id, team.id);
      return offs[selectedDayForMetrics] === 'INSS';
    });
  }, [categoryEmployees, leaves, selectedDateStr, selectedDayForMetrics, employeeTeamMap, currentMonthSchedule, isCurrentMonthGenerated, settings]);
  const totalINSSHoje = inssTodayList.length;

  // 4. Total Exame no Dia Atual (inclui Exame clínico e Periódico)
  const exameTodayList = useMemo(() => {
    return categoryEmployees.filter((emp) => {
      const hasLeave = leaves.some(
        (l) =>
          l.employeeId === emp.id &&
          l.type === 'EXAME' &&
          selectedDateStr >= l.startDate &&
          selectedDateStr <= l.endDate
      );
      if (hasLeave) return true;
      const team = employeeTeamMap.get(emp.id) || TEAMS[0];
      const offs = getEmployeeOffsMap(emp.id, team.id);
      const val = offs[selectedDayForMetrics];
      return val === 'EXAME' || val === 'PERIODICO';
    });
  }, [categoryEmployees, leaves, selectedDateStr, selectedDayForMetrics, employeeTeamMap, currentMonthSchedule, isCurrentMonthGenerated, settings]);
  const totalExameHoje = exameTodayList.length;

  // 5. Total de Folga no Dia Atual (inclui Folga normal, Folga Feriado e Dispensa)
  const folgaTodayList = useMemo(() => {
    return categoryEmployees.filter((emp) => {
      const hasLeave = getDayLeave(emp.id, selectedDateStr);
      if (hasLeave) return false;
      const team = employeeTeamMap.get(emp.id) || TEAMS[0];
      const offs = getEmployeeOffsMap(emp.id, team.id);
      const val = offs[selectedDayForMetrics];
      return val === true || val === 'FOLGA' || val === 'FOLGA_VARIAVEL' || val === 'FV' || val === 'FOLGA_FERIADO' || val === 'DISPENSA';
    });
  }, [categoryEmployees, leaves, selectedDateStr, selectedDayForMetrics, employeeTeamMap, currentMonthSchedule, isCurrentMonthGenerated, settings]);
  const totalFolgaHoje = folgaTodayList.length;

  // 6. Total Ativos no Dia Atual (colaboradores escalados e trabalhando hoje)
  const ativosTodayList = useMemo(() => {
    return categoryEmployees.filter((emp) => {
      const hasLeave = getDayLeave(emp.id, selectedDateStr);
      if (hasLeave) return false;
      const team = employeeTeamMap.get(emp.id) || TEAMS[0];
      const offs = getEmployeeOffsMap(emp.id, team.id);
      const val = offs[selectedDayForMetrics];
      return !val || val === 'TRABALHO';
    });
  }, [categoryEmployees, leaves, selectedDateStr, selectedDayForMetrics, employeeTeamMap, currentMonthSchedule, isCurrentMonthGenerated, settings]);
  const totalAtivosHoje = ativosTodayList.length;

  // 7. Contagem de Colaboradores no Trabalho para Cada Dia do Mês Visualizado
  const workingCountByDay = useMemo(() => {
    const counts: Record<number, number> = {};
    dateColumns.forEach((col) => {
      let count = 0;
      categoryEmployees.forEach((emp) => {
        const hasLeave = getDayLeave(emp.id, col.fullDate);
        if (hasLeave) return;
        const team = employeeTeamMap.get(emp.id) || TEAMS[0];
        const offs = getEmployeeOffsMap(emp.id, team.id);
        const val = offs[col.dayNumber];
        if (!val || val === 'TRABALHO') {
          count++;
        }
      });
      counts[col.dayNumber] = count;
    });
    return counts;
  }, [dateColumns, categoryEmployees, leaves, employeeTeamMap, currentMonthSchedule, isCurrentMonthGenerated, settings]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 antialiased p-4 sm:p-8 flex flex-col font-sans">
      <div className="max-w-[1650px] w-full mx-auto space-y-4">
        {/* Top: Voltar e Resumo de Equipes */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 shadow-xs hover:bg-slate-50 transition self-start"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar aos Setores do {shift.title}</span>
          </button>

          {/* Resumo elegante das Equipes com Drop Target para transferência rápida */}
          <div className="flex items-center gap-2 bg-white px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs shadow-xs overflow-x-auto">
            <span className="font-semibold text-slate-400 mr-1 flex items-center gap-1.5 shrink-0">
              <Users className="w-3.5 h-3.5 text-blue-600" />
              Equipes:
            </span>
            {distributedTeams.map(({ team, members }) => {
              const activeCount = members.filter((m) => !isEmployeeOnVacation(m.id)).length;
              const vacationCount = members.length - activeCount;

              return (
                <div
                  key={team.id}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverTeamId !== team.id) setDragOverTeamId(team.id);
                  }}
                  onDragLeave={() => setDragOverTeamId(null)}
                  onDrop={(e) => handleDropOnTeam(e, team.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border shrink-0 transition-all cursor-pointer ${
                    team.badgeClass
                  } ${
                    dragOverTeamId === team.id
                      ? 'ring-2 ring-blue-500 scale-105 shadow-md bg-blue-100 font-extrabold text-blue-900'
                      : 'hover:shadow-2xs'
                  }`}
                  title={`Arraste um colaborador aqui para transferir para a ${team.name}`}
                >
                  <span
                    className="w-2 h-2 rounded-full inline-block"
                    style={{ backgroundColor: team.dotColor }}
                  ></span>
                  <span>{team.name}:</span>
                  <span className="font-extrabold">{activeCount}</span>
                  {vacationCount > 0 && (
                    <span
                      className="text-[10px] text-purple-700 bg-purple-100/90 px-1 rounded font-bold"
                      title={`${vacationCount} colaborador(es) em férias (removido(s) da tabela)`}
                    >
                      +{vacationCount} 🏖️
                    </span>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleRebalanceTeams}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors shrink-0 ml-1 cursor-pointer shadow-2xs"
              title="Equilibrar equipes automaticamente considerando colaboradores ativos e férias"
            >
              <Scale className="w-3.5 h-3.5 text-blue-600" />
              <span>Balancear Equipes</span>
            </button>
          </div>
        </div>

        {/* Toolbar Header com Navegação de Mês e Botões */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-3xl border border-slate-200/80 shrink-0">
              <span>{roleEmoji}</span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  {roleName}
                </h1>
                <span className="text-xs bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded-md border border-blue-200">
                  Escala {currentViewScaleType}
                  {currentViewScaleType === '5x2' && (
                    <span className="ml-1 text-[11px] font-semibold text-blue-600">
                      ({currentViewOffDayStyle === 'interleaved' ? 'Intercalada' : 'Consecutiva'})
                    </span>
                  )}
                </span>
                {isCurrentMonthGenerated ? (
                  <span className="text-[11px] bg-emerald-50 text-emerald-700 font-semibold px-2 py-0.5 rounded-md border border-emerald-200 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Gerada
                  </span>
                ) : (
                  <span className="text-[11px] bg-amber-50 text-amber-700 font-semibold px-2 py-0.5 rounded-md border border-amber-200">
                    Aguardando Geração
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {shift.emoji} {shift.title} • {categoryEmployees.length} colaboradores • Arraste para mudar de equipe ou clique no nome para <strong>Férias/Atestado/Mudar Equipe</strong>
              </p>
            </div>
          </div>

          {/* Centro: Seletor de Mês de Visualização */}
          <div className="flex items-center justify-center bg-slate-100 p-1 rounded-xl border border-slate-200 self-center">
            <button
              onClick={handlePrevMonth}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition shadow-2xs"
              title="Mês anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <div className="px-4 flex items-center gap-2 text-xs font-bold text-slate-800">
              <Calendar className="w-4 h-4 text-blue-600" />
              <span>
                {MONTH_NAMES[viewMonth]} de {viewYear}
              </span>
            </div>

            <button
              onClick={handleNextMonth}
              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white rounded-lg transition shadow-2xs"
              title="Próximo mês"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Botões: Configuração e Gerar Folga */}
          <div className="flex items-center gap-2.5 self-end lg:self-auto flex-wrap">
            {/* Botão Configuração */}
            <button
              onClick={() => setIsConfigOpen(true)}
              className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold px-4 py-2.5 rounded-xl border border-slate-200 shadow-xs transition"
            >
              <Settings className="w-4 h-4 text-slate-500" />
              <span>Configuração</span>
            </button>

            {/* Botão Gerar Folga */}
            <button
              onClick={() => setIsGenerateModalOpen(true)}
              disabled={categoryEmployees.length === 0}
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs transition active:scale-98"
            >
              <Wand2 className="w-4 h-4" />
              <span>Gerar Folga</span>
            </button>

            {/* Botão Exportar Excel */}
            <button
              onClick={handleExportExcel}
              disabled={categoryEmployees.length === 0 || isExporting}
              className="inline-flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs transition active:scale-98"
              title="Baixar planilha Excel (.xlsx) formatada com as cores oficiais das equipes, folgas, férias e atestados"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{isExporting ? 'Exportando...' : 'Exportar Excel'}</span>
            </button>

            {/* Reset */}
            <button
              onClick={handleResetCurrentMonth}
              className="p-2.5 bg-white hover:bg-slate-50 text-slate-500 rounded-xl border border-slate-200 transition"
              title="Resetar mês atual"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Painel de Indicadores / Totais Operacionais do DIA ATUAL */}
        <MetricsPanel
          selectedDay={selectedDayForMetrics}
          viewMonth={viewMonth}
          viewYear={viewYear}
          isSelectedDayToday={isSelectedDayToday}
          todayDay={todayDay}
          todayMonth={todayMonth}
          totalAtivos={totalAtivosHoje}
          totalFolga={totalFolgaHoje}
          totalFerias={totalFeriasHoje}
          totalAtestado={totalAtestadoHoje}
          totalINSS={totalINSSHoje}
          totalExame={totalExameHoje}
          totalCategoryEmployees={categoryEmployees.length}
          onResetToToday={() => {
            setViewMonth(todayMonth);
            setViewYear(todayYear);
            setSelectedDayForMetrics(todayDay);
          }}
        />

        {/* Lista Destacada Acima da Tabela para Colaboradores em Férias */}
        <VacationList
          vacationEmployees={vacationEmployeesInMonth}
          monthName={MONTH_NAMES[viewMonth]}
          viewYear={viewYear}
          onEditLeave={(emp, leave) => handleOpenLeaveModal(emp, 'FERIAS', leave)}
          onRemoveLeave={(leaveId, empName) => {
            handleRemoveLeave(leaveId);
            showToast(`🏖️ Férias de ${empName} removidas. Colaborador retornou para a tabela!`);
          }}
        />

        {/* Se NÃO houver colaboradores na categoria */}
        {categoryEmployees.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4 border border-blue-100 text-2xl">
              <span>{roleEmoji}</span>
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Nenhum colaborador com a função "{roleName}" cadastrado no {shift.title}
            </h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
              O sistema só exibe colaboradores cadastrados nesta categoria.
            </p>
            <div className="mt-6">
              <button
                onClick={onGoToRegistration}
                className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs transition"
              >
                <UserPlus className="w-4 h-4" />
                <span>Ir para Cadastro de Colaborador</span>
              </button>
            </div>
          </div>
        ) : (
          /* TABELA ESTILO EXCEL COM SUPORTE A FÉRIAS E ATESTADO */
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div
              ref={tableContainerRef}
              onMouseDown={handleTableMouseDown}
              onClickCapture={handleTableClickCapture}
              className={`overflow-x-auto ${isTablePanning ? 'cursor-grabbing' : 'cursor-grab'}`}
            >
              <table className="border-collapse text-xs w-full select-none">
                {/* Cabeçalho da Tabela */}
                <thead>
                  <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    {/* Coluna 1: Matrícula */}
                    <th data-no-pan="true" className="sticky left-0 z-20 bg-slate-50 border-r border-slate-200 py-3 px-3 text-center font-bold text-[11px] text-slate-600 uppercase tracking-wider min-w-[85px] shadow-xs cursor-default">
                      Matrícula
                    </th>

                    {/* Coluna 2: Dom. Folga */}
                    <th
                      data-no-pan="true"
                      className="sticky left-[85px] z-20 bg-slate-50 border-r border-slate-200 py-3 px-2 text-center font-bold text-[10px] text-slate-600 uppercase tracking-wider min-w-[75px] shadow-xs leading-tight cursor-default"
                      title="Total de domingos de folga no mês"
                    >
                      Dom. Folga
                    </th>

                    {/* Coluna 3: Colaborador */}
                    <th data-no-pan="true" className="sticky left-[160px] z-20 bg-slate-50 border-r border-slate-200 py-2.5 px-4 text-left font-bold text-[11px] text-slate-600 uppercase tracking-wider min-w-[240px] shadow-xs cursor-default">
                      <div>Colaborador (Clique p/ Opções / Férias)</div>
                      <div className="text-[9px] font-semibold text-emerald-700 normal-case flex items-center gap-1 mt-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                        <span>Nº no trabalho indicado abaixo da data</span>
                      </div>
                    </th>

                    {/* Colunas de Datas do Mês Visualizado */}
                    {dateColumns.map((col) => {
                      const isToday =
                        col.dayNumber === todayDay &&
                        viewMonth === todayMonth &&
                        viewYear === todayYear;
                      const isSelected = col.dayNumber === selectedDayForMetrics;
                      const workingCount = workingCountByDay[col.dayNumber] ?? 0;

                      return (
                        <th
                          key={col.dateKey}
                          onClick={() => setSelectedDayForMetrics(col.dayNumber)}
                          className={`border-r border-slate-200 px-1 py-1.5 min-w-[50px] text-center transition-all select-none hover:bg-blue-100/60 ${
                            isTablePanning ? 'cursor-grabbing' : 'cursor-pointer'
                          } ${
                            isToday
                              ? 'bg-blue-100/80 text-blue-900 ring-2 ring-blue-500/50 ring-inset shadow-xs'
                              : isSelected
                              ? 'bg-blue-50 text-blue-900 border-b-2 border-b-blue-600'
                              : col.isSunday
                              ? 'bg-rose-50/70 text-rose-800'
                              : col.isSaturday
                              ? 'bg-amber-50/50 text-amber-900'
                              : 'bg-slate-50 text-slate-700'
                          }`}
                          title={`Clique para selecionar este dia (${col.dd}/${String(viewMonth + 1).padStart(2, '0')})${isToday ? ' - HOJE' : ''} • ${workingCount} colaborador(es) trabalhando`}
                        >
                          {isToday && (
                            <span className="block text-[8px] font-black uppercase text-white bg-blue-600 rounded px-1 mb-0.5 leading-tight shadow-2xs">
                              HOJE
                            </span>
                          )}
                          <div className={`text-[9px] font-bold tracking-wider ${isToday ? 'text-blue-700 font-black' : 'text-slate-400'}`}>
                            {col.dayShort}
                          </div>
                          <div
                            className={`text-xs font-bold mt-0.5 ${
                              isToday
                                ? 'text-blue-950 font-black text-sm'
                                : col.isSunday
                                ? 'text-rose-700 font-extrabold'
                                : 'text-slate-800'
                            }`}
                          >
                            {col.dd}
                          </div>

                          {/* Quantidade de Colaboradores no Trabalho */}
                          <div className="mt-1 flex items-center justify-center">
                            <span
                              className={`inline-flex items-center justify-center text-[10px] font-black px-1.5 py-0.5 rounded-md shadow-2xs transition-all ${
                                isToday
                                  ? 'bg-blue-600 text-white'
                                  : isSelected
                                  ? 'bg-blue-600 text-white'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                              }`}
                              title={`${workingCount} colaboradores trabalhando no dia ${col.dd}`}
                            >
                              {workingCount}
                            </span>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                {/* Linhas dos Colaboradores */}
                <tbody className="divide-y divide-slate-100">
                  {distributedTeams.map(({ team, members }) => {
                    // Remove da tabela os colaboradores que estão em férias (eles são exibidos no card de férias acima)
                    const activeMembersInTable = members.filter(
                      (emp) => !isEmployeeOnVacation(emp.id)
                    );

                    if (activeMembersInTable.length === 0) {
                      return (
                        <tr
                          key={`empty-team-${team.id}`}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverTeamId !== team.id) setDragOverTeamId(team.id);
                          }}
                          onDragLeave={() => setDragOverTeamId(null)}
                          onDrop={(e) => handleDropOnTeam(e, team.id)}
                          className={`border-b-2 border-dashed transition-colors h-12 ${
                            dragOverTeamId === team.id
                              ? 'bg-blue-100/70 border-blue-500'
                              : 'bg-slate-50/60 border-slate-300'
                          }`}
                        >
                          <td
                            colSpan={3 + dateColumns.length}
                            className="text-center py-2 text-xs font-semibold text-slate-500"
                          >
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full"
                                style={{ backgroundColor: team.dotColor }}
                              />
                              <span>
                                {members.length > 0
                                  ? `${team.name}: Todos os colaboradores estão em férias (removidos da tabela).`
                                  : `${team.name} está sem colaboradores.`}
                              </span>
                              {members.length === 0 && (
                                <span className="text-blue-600 font-bold underline">
                                  Solte um colaborador aqui para transferir para esta equipe
                                </span>
                              )}
                            </span>
                          </td>
                        </tr>
                      );
                    }

                    return activeMembersInTable.map((emp) => {
                      const empOffs = currentMonthSchedule[emp.id] || {};

                      // Verifica se o colaborador tem algum afastamento ativo
                      const activeLeave = leaves.find((l) => l.employeeId === emp.id);

                      // Contagem de Domingos de Folga no mês visualizado (excluindo férias)
                      const sundayOffsCount = dateColumns.filter((c) => {
                        const dayLeave = getDayLeave(emp.id, c.fullDate);
                        if (dayLeave) return false;
                        const status = getDayStatus(empOffs[c.dayNumber]);
                        return c.isSunday && (status === 'FOLGA' || status === 'FOLGA_VARIAVEL' || status === 'FOLGA_FERIADO');
                      }).length;

                      const isBeingDragged = draggedEmpId === emp.id;
                      const isDragOver = dragOverEmpId === emp.id;

                      return (
                        <tr
                          key={emp.id}
                          onDragOver={(e) => handleDragOverRow(e, emp.id, team.id)}
                          onDrop={(e) => handleDropOnRow(e, emp.id, team.id)}
                          onDragEnd={handleDragEnd}
                          className={`transition-colors h-11 ${
                            isBeingDragged
                              ? 'opacity-30 bg-blue-100/60'
                              : isDragOver
                              ? 'bg-blue-50 border-t-2 border-blue-600 shadow-inner'
                              : 'hover:bg-slate-50/40'
                          }`}
                        >
                          {/* 1. Matrícula Sticky */}
                          <td data-no-pan="true" className="sticky left-0 z-10 bg-white border-r border-slate-200 px-3 text-center font-mono text-xs font-semibold text-slate-500 shadow-xs">
                            {emp.registration || '—'}
                          </td>

                          {/* 2. Dom. Folga Sticky */}
                          <td data-no-pan="true" className="sticky left-[85px] z-10 bg-white border-r border-slate-200 px-2 text-center shadow-xs">
                            <span
                              className={`inline-block text-xs font-bold px-2 py-0.5 rounded-md ${
                                sundayOffsCount > 0
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                              title={`${sundayOffsCount} domingo(s) de folga concedido(s) neste mês`}
                            >
                              {sundayOffsCount}
                            </span>
                          </td>

                          {/* 3. Colaborador Sticky (Arrastável e Clicável para Férias/Atestado/Mudar Equipe) */}
                          <td
                            draggable={true}
                            onDragStart={(e) => handleDragStart(e, emp.id)}
                            data-no-pan="true"
                            className={`sticky left-[160px] z-10 bg-white border-r border-slate-200 px-3 py-1 shadow-xs border-l-4 ${team.borderLeftColor}`}
                          >
                            <div
                              onClick={(e) => handleOpenMenu(e, emp)}
                              className="flex items-center justify-between gap-2 cursor-pointer p-1 rounded-lg hover:bg-slate-100 transition group"
                              title="Arraste para mudar de posição/equipe ou clique para Férias/Atestado/Mudar Equipe"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {/* Alça de Arraste (Grip) */}
                                <div
                                  className="text-slate-300 group-hover:text-slate-600 cursor-grab active:cursor-grabbing p-0.5 shrink-0 transition-colors"
                                  title="Clique e arraste para transferir de equipe ou reposicionar"
                                >
                                  <GripVertical className="w-3.5 h-3.5" />
                                </div>

                                <div
                                  className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold text-[10px] shrink-0 ${team.avatarBg}`}
                                >
                                  {emp.name
                                    .split(' ')
                                    .slice(0, 2)
                                    .map((n) => n[0])
                                    .join('')}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-slate-900 block text-xs truncate group-hover:text-blue-600">
                                      {emp.name}
                                    </span>
                                    {resolveEmployeeGender(emp, settings.employeeGenders?.[emp.id]).gender === 'F' && (
                                      <span
                                        className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-pink-50 text-pink-700 border border-pink-200 shrink-0"
                                        title="Colaboradora (Art. 386 CLT: revezamento dominical quinzenal)"
                                      >
                                        ♀
                                      </span>
                                    )}
                                    {activeLeave && (
                                      <span
                                        className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded shrink-0 border ${
                                          activeLeave.type === 'FERIAS'
                                            ? 'bg-purple-100 text-purple-800 border-purple-300'
                                            : activeLeave.type === 'ATESTADO'
                                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                                            : activeLeave.type === 'INSS'
                                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                                            : 'bg-teal-100 text-teal-800 border-teal-300'
                                        }`}
                                      >
                                        {activeLeave.type === 'FERIAS'
                                          ? '🏖️ Férias'
                                          : activeLeave.type === 'ATESTADO'
                                          ? '🩺 Atestado'
                                          : activeLeave.type === 'INSS'
                                          ? '🏥 INSS'
                                          : '📋 Exame'}
                                      </span>
                                    )}
                                  </div>
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    {team.name}
                                  </span>
                                </div>
                              </div>

                              <div className="text-slate-400 group-hover:text-blue-600 p-1 rounded-md group-hover:bg-blue-50 transition">
                                <MoreVertical className="w-3.5 h-3.5" />
                              </div>
                            </div>
                          </td>

                          {/* Células de Datas (com suporte a Folga, Folga Feriado, Treinamento, Dispensa, INSS, Exame, Periódico) */}
                          {dateColumns.map((col) => {
                            const dayLeave = getDayLeave(emp.id, col.fullDate);
                            const cellVal = empOffs[col.dayNumber];
                            const cellStatus = getDayStatus(cellVal);
                            const isTodayCol =
                              col.dayNumber === todayDay &&
                              viewMonth === todayMonth &&
                              viewYear === todayYear;
                            const isSelectedCol = col.dayNumber === selectedDayForMetrics;

                            return (
                              <td
                                key={col.dayNumber}
                                onClick={(e) => handleOpenCellMenu(e, emp, col.dayNumber, col.dd)}
                                className={`border-r border-slate-200/80 p-1 text-center select-none transition-all ${
                                  isTablePanning ? 'cursor-grabbing' : 'cursor-pointer active:scale-95'
                                } ${
                                  isTodayCol
                                    ? 'bg-blue-50/50'
                                    : isSelectedCol
                                    ? 'bg-blue-50/20'
                                    : ''
                                }`}
                                title={`${emp.name} - ${col.dd}/${String(viewMonth + 1).padStart(2, '0')}: Clique para escolher (Folga, Folga Variável FV, Folga Feriado, Treinamento, Dispensa, INSS, Exame, Periódico)`}
                              >
                                {dayLeave ? (
                                  /* Afastamento: Férias, Atestado, INSS ou Exame */
                                  <div
                                    className={`w-full h-7 rounded-md font-extrabold text-[10px] flex items-center justify-center shadow-2xs border ${
                                      dayLeave.type === 'FERIAS'
                                        ? 'bg-purple-100 text-purple-900 border-purple-300 hover:bg-purple-200'
                                        : dayLeave.type === 'ATESTADO'
                                        ? 'bg-rose-100 text-rose-900 border-rose-300 hover:bg-rose-200'
                                        : dayLeave.type === 'INSS'
                                        ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                        : 'bg-teal-100 text-teal-900 border-teal-300 hover:bg-teal-200'
                                    }`}
                                  >
                                    {dayLeave.type === 'FERIAS'
                                      ? 'Férias'
                                      : dayLeave.type === 'ATESTADO'
                                      ? 'Atestado'
                                      : dayLeave.type === 'INSS'
                                      ? 'INSS'
                                      : 'Exame'}
                                  </div>
                                ) : cellStatus === 'FOLGA' ? (
                                  /* Folga: Card branco nítido com borda suave */
                                  <div className="w-full h-7 rounded-md bg-white border border-slate-300 text-slate-800 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-slate-100">
                                    Folga
                                  </div>
                                ) : cellStatus === 'FOLGA_VARIAVEL' ? (
                                  /* Folga Variável (FV) manual */
                                  <div className="w-full h-7 rounded-md bg-sky-100 border border-sky-300 text-sky-900 text-[10px] font-extrabold flex items-center justify-center shadow-2xs hover:bg-sky-200" title="Folga Variável (FV)">
                                    FV
                                  </div>
                                ) : cellStatus === 'FOLGA_FERIADO' ? (
                                  /* Folga Feriado */
                                  <div className="w-full h-7 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-amber-200" title="Folga Feriado">
                                    F. Feriado
                                  </div>
                                ) : cellStatus === 'ATESTADO' ? (
                                  /* Atestado Célula */
                                  <div className="w-full h-7 rounded-md bg-rose-100 border border-rose-300 text-rose-900 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-rose-200" title="Atestado Médico">
                                    Atestado
                                  </div>
                                ) : cellStatus === 'TREINAMENTO' ? (
                                  /* Treinamento */
                                  <div className="w-full h-7 rounded-md bg-indigo-100 border border-indigo-300 text-indigo-900 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-indigo-200" title="Treinamento">
                                    Treinam.
                                  </div>
                                ) : cellStatus === 'DISPENSA' ? (
                                  /* Dispensa */
                                  <div className="w-full h-7 rounded-md bg-orange-100 border border-orange-300 text-orange-950 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-orange-200" title="Dispensa">
                                    Dispensa
                                  </div>
                                ) : cellStatus === 'INSS' ? (
                                  /* INSS */
                                  <div className="w-full h-7 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-amber-200" title="INSS">
                                    INSS
                                  </div>
                                ) : cellStatus === 'EXAME' ? (
                                  /* Exame */
                                  <div className="w-full h-7 rounded-md bg-teal-100 border border-teal-300 text-teal-900 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-teal-200" title="Exame Clínico">
                                    Exame
                                  </div>
                                ) : cellStatus === 'PERIODICO' ? (
                                  /* Periodico */
                                  <div className="w-full h-7 rounded-md bg-cyan-100 border border-cyan-300 text-cyan-900 text-[10px] font-bold flex items-center justify-center shadow-2xs hover:bg-cyan-200" title="Exame Periódico">
                                    Periódico
                                  </div>
                                ) : (
                                  /* Trabalho: Bloco sólido e arredondado na cor da equipe */
                                  <div
                                    className={`w-full h-7 rounded-md flex items-center justify-center transition-all hover:brightness-105 shadow-2xs ${team.cellBg}`}
                                  >
                                    <span className="sr-only">Trabalho</span>
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    });
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal de Configuração (5x1, 6x1, 12x36 e Equipes) */}
        <RoleScheduleConfigModal
          isOpen={isConfigOpen}
          onClose={() => setIsConfigOpen(false)}
          roleName={roleName}
          totalEmployees={categoryEmployees.length}
          currentSettings={settings}
          onSave={(newSettings) => {
            const numTeamsChanged = newSettings.numTeams !== settings.numTeams;
            setSettings(newSettings);

            let targetTeams = distributedTeams;
            if (numTeamsChanged || distributedTeams.length !== newSettings.numTeams) {
              // Redistribui imediatamente para todas as novas equipes
              const newDist = distributeEmployeesToTeams(categoryEmployees, newSettings.numTeams, vacationEmpIds);
              const newAssignments: Record<number, string[]> = {};
              for (let i = 0; i < newSettings.numTeams; i++) {
                newAssignments[i] = [];
              }
              newDist.forEach(({ team, members }) => {
                newAssignments[team.id] = members.map((m) => m.id);
              });
              setTeamAssignments(newAssignments);
              targetTeams = newDist;
            }

            setMonthlyScaleTypes((prev) => ({
              ...prev,
              [currentMonthKey]: newSettings.scaleType,
            }));
            if (newSettings.offDayStyle) {
              setMonthlyOffDayStyles((prev) => ({
                ...prev,
                [currentMonthKey]: newSettings.offDayStyle!,
              }));
            }
            generateScheduleForMonth(
              viewMonth,
              viewYear,
              newSettings,
              'nova',
              'auto',
              targetTeams,
              newSettings.scaleType,
              newSettings.offDayStyle
            );
            const modeDesc = newSettings.offDayMode === 'manual' ? ' (Folgas manuais aplicadas por equipe)' : '';
            showToast(
              `Configurações salvas: Escala ${newSettings.scaleType} com ${newSettings.numTeams} equipes${modeDesc}!`
            );
          }}
        />

        {/* Modal Gerar Folga (Escolher mês e se é Nova ou Continuidade) */}
        <GenerateFolgaModal
          isOpen={isGenerateModalOpen}
          onClose={() => setIsGenerateModalOpen(false)}
          currentViewMonth={viewMonth}
          currentViewYear={viewYear}
          scaleType={currentViewScaleType}
          currentOffDayStyle={currentViewOffDayStyle}
          monthlySchedules={monthlySchedules}
          femaleCount={femaleEmployeesCount}
          onConfirm={handleConfirmGenerate}
        />

        {/* Modal de Afastamento (Férias e Atestado com Seletor de Período) */}
        <LeaveModal
          isOpen={isLeaveModalOpen}
          onClose={() => setIsLeaveModalOpen(false)}
          employee={selectedEmpForLeave}
          teamName={
            selectedEmpForLeave
              ? employeeTeamMap.get(selectedEmpForLeave.id)?.name || ''
              : ''
          }
          initialType={selectedLeaveType}
          existingLeave={selectedExistingLeave}
          currentYear={viewYear}
          currentMonth={viewMonth}
          onSaveLeave={handleSaveLeave}
          onRemoveLeave={handleRemoveLeave}
        />

        {/* Menu Flutuante ao Clicar no Colaborador */}
        <EmployeeContextMenu
          menuAnchor={menuAnchor}
          onClose={() => setMenuAnchor(null)}
          employeeLeaves={
            menuAnchor
              ? leaves.filter((l) => l.employeeId === menuAnchor.employee.id)
              : []
          }
          distributedTeams={distributedTeams}
          currentTeamId={
            menuAnchor
              ? employeeTeamMap.get(menuAnchor.employee.id)?.id
              : undefined
          }
          genderOverride={
            menuAnchor
              ? settings.employeeGenders?.[menuAnchor.employee.id]
              : undefined
          }
          onChangeGender={handleChangeEmployeeGender}
          onOpenLeaveModal={(emp, leaveType, existingLeave) =>
            handleOpenLeaveModal(emp, leaveType, existingLeave)
          }
          onRemoveLeave={(leaveId) => {
            handleRemoveLeave(leaveId);
            setMenuAnchor(null);
          }}
          onMoveToTeam={handleMoveToTeam}
        />

        {/* Menu de Seleção de Status da Célula */}
        <CellStatusMenu
          anchor={cellMenuAnchor}
          onClose={() => setCellMenuAnchor(null)}
          onSelectOption={handleSelectCellStatus}
        />

        {/* Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700 text-xs flex items-center gap-2.5 animate-in slide-in-from-bottom-5 duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
};
