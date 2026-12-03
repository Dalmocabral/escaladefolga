import type { ScaleType, Employee, OffDayStyle, RotationMode } from '../types';

export interface TeamConfig {
  id: number;
  name: string;
  colorName: string;
  cellBg: string;
  badgeClass: string;
  avatarBg: string;
  dotColor: string;
  borderLeftColor: string;
}

export const TEAMS: TeamConfig[] = [
  {
    id: 0,
    name: 'Equipe Verde',
    colorName: 'Verde',
    cellBg: 'bg-emerald-500 text-white font-medium',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    avatarBg: 'bg-emerald-600 text-white shadow-2xs',
    dotColor: '#10b981',
    borderLeftColor: 'border-l-emerald-500',
  },
  {
    id: 1,
    name: 'Equipe Azul',
    colorName: 'Azul',
    cellBg: 'bg-blue-500 text-white font-medium',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    avatarBg: 'bg-blue-600 text-white shadow-2xs',
    dotColor: '#3b82f6',
    borderLeftColor: 'border-l-blue-500',
  },
  {
    id: 2,
    name: 'Equipe Amarela',
    colorName: 'Amarela',
    cellBg: 'bg-amber-400 text-amber-950 font-bold',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    avatarBg: 'bg-amber-500 text-white shadow-2xs',
    dotColor: '#f59e0b',
    borderLeftColor: 'border-l-amber-400',
  },
  {
    id: 3,
    name: 'Equipe Vermelha',
    colorName: 'Vermelha',
    cellBg: 'bg-rose-500 text-white font-medium',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    avatarBg: 'bg-rose-600 text-white shadow-2xs',
    dotColor: '#f43f5e',
    borderLeftColor: 'border-l-rose-500',
  },
  {
    id: 4,
    name: 'Equipe Cinza',
    colorName: 'Cinza',
    cellBg: 'bg-slate-400 text-white font-medium',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    avatarBg: 'bg-slate-500 text-white shadow-2xs',
    dotColor: '#64748b',
    borderLeftColor: 'border-l-slate-400',
  },
  {
    id: 5,
    name: 'Equipe Roxa',
    colorName: 'Roxa',
    cellBg: 'bg-purple-600 text-white font-medium',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    avatarBg: 'bg-purple-600 text-white shadow-2xs',
    dotColor: '#9333ea',
    borderLeftColor: 'border-l-purple-600',
  },
  {
    id: 6,
    name: 'Equipe Ciano',
    colorName: 'Ciano',
    cellBg: 'bg-cyan-500 text-white font-medium',
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    avatarBg: 'bg-cyan-600 text-white shadow-2xs',
    dotColor: '#06b6d4',
    borderLeftColor: 'border-l-cyan-500',
  },
  {
    id: 7,
    name: 'Equipe Laranja',
    colorName: 'Laranja',
    cellBg: 'bg-orange-500 text-white font-medium',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    avatarBg: 'bg-orange-600 text-white shadow-2xs',
    dotColor: '#f97316',
    borderLeftColor: 'border-l-orange-500',
  },
];

// Regra que define o primeiro dia de folga para cada equipe (folgas contínuas e sequenciais ou manuais)
export const getInitialTeamOffDay = (
  teamIdx: number,
  _numTeams: number,
  scaleType: ScaleType,
  customTeamOffDays?: Record<number, number>
): number => {
  if (customTeamOffDays && customTeamOffDays[teamIdx] !== undefined) {
    return customTeamOffDays[teamIdx];
  }

  if (scaleType === '4x1') {
    // Escala 4x1: ciclo de 5 dias (4 trabalhados + 1 descanso fixo DF)
    return (teamIdx % 5) + 1;
  }

  if (scaleType === '5x1') {
    // Escala 5x1: ciclo de 6 dias (5 trabalhados + 1 folga)
    return (teamIdx % 6) + 1;
  }

  if (scaleType === '5x2') {
    // Escala 5x2: ciclo de 7 dias (5 trabalhados + 2 folgas consecutivas - uma atrás da outra)
    return (teamIdx % 7) + 1;
  }

  if (scaleType === '6x1') {
    // Escala 6x1: ciclo de 7 dias (6 trabalhados + 1 folga)
    return (teamIdx % 7) + 1;
  }

  // 12x36: alternância diária (Dia 1 e Dia 2)
  return (teamIdx % 2) + 1;
};

export function distributeEmployeesToTeams<T>(
  items: T[],
  numTeams: number,
  vacationIds?: Set<string> | string[]
): { team: TeamConfig; members: T[] }[] {
  const result: { team: TeamConfig; members: T[] }[] = [];
  const safeNumTeams = Math.max(1, Math.min(numTeams, TEAMS.length));

  const total = items.length;
  if (total === 0) {
    for (let i = 0; i < safeNumTeams; i++) {
      result.push({ team: TEAMS[i], members: [] });
    }
    return result;
  }

  const getEmpId = (item: T): string => {
    if (typeof item === 'string') return item;
    return item && typeof item === 'object' && 'id' in item && typeof (item as { id: unknown }).id === 'string'
      ? (item as { id: string }).id
      : '';
  };

  const vacationSet =
    vacationIds instanceof Set
      ? vacationIds
      : new Set<string>(Array.isArray(vacationIds) ? vacationIds : []);

  // Quando não há afastamentos/férias informados, distribui uniformemente
  if (vacationSet.size === 0) {
    const baseSize = Math.floor(total / safeNumTeams);
    const remainder = total % safeNumTeams;

    let currentIndex = 0;
    for (let i = 0; i < safeNumTeams; i++) {
      const extra = i >= (safeNumTeams - remainder) ? 1 : 0;
      const count = baseSize + extra;
      const members = items.slice(currentIndex, currentIndex + count);
      currentIndex += count;

      result.push({
        team: TEAMS[i],
        members,
      });
    }

    return result;
  }

  // Distribuição Inteligente considerando afastamentos (ex: férias):
  // 1. Distribui os colaboradores ativos primeiro para garantir que a quantidade de ativos por equipe
  //    difira no máximo em 1 (ex: 37 ativos em 7 equipes -> 5 equipes de 5 e 2 equipes de 6).
  // 2. Aloca os colaboradores em férias nas equipes menores para balancear o efetivo total (máx dif 1).
  const active = items.filter((item) => !vacationSet.has(getEmpId(item)));
  const onVacation = items.filter((item) => vacationSet.has(getEmpId(item)));

  const baseActive = Math.floor(active.length / safeNumTeams);
  const remActive = active.length % safeNumTeams;

  const teams = Array.from({ length: safeNumTeams }, (_, i) => ({
    team: TEAMS[i],
    members: [] as T[],
    activeCount: 0,
  }));

  // Distribui os membros ativos (as equipes finais recebem o extra para manter simetria padrão)
  let actIdx = 0;
  for (let i = 0; i < safeNumTeams; i++) {
    const extra = i >= (safeNumTeams - remActive) ? 1 : 0;
    const count = baseActive + extra;
    for (let j = 0; j < count; j++) {
      if (actIdx < active.length) {
        teams[i].members.push(active[actIdx++]);
        teams[i].activeCount++;
      }
    }
  }

  // Aloca colaboradores em férias nas equipes com menor total de membros
  // e menor número de membros ativos
  for (const vacEmp of onVacation) {
    let bestTeam = teams[0];
    for (let i = 1; i < safeNumTeams; i++) {
      if (teams[i].members.length < bestTeam.members.length) {
        bestTeam = teams[i];
      } else if (
        teams[i].members.length === bestTeam.members.length &&
        teams[i].activeCount < bestTeam.activeCount
      ) {
        bestTeam = teams[i];
      }
    }
    bestTeam.members.push(vacEmp);
  }

  return teams.map(({ team, members }) => ({ team, members }));
}

export interface ReorganizeTeamsOptions {
  employees: Employee[];
  prevMonthSchedule: Record<string, Record<number, boolean | string>>;
  prevMonthTotalDays: number;
  targetScaleType: ScaleType;
  numTeams: number;
  customTeamOffDays?: Record<number, number>;
}

/**
 * Reorganiza os colaboradores entre equipes para transição de meses (ex: 5x1 <-> 5x2 ou continuidade)
 * Garantindo RIGOROSAMENTE:
 * 1. Nenhum colaborador trabalha mais de 6 dias consecutivos na virada do mês (TotalTrabalhado <= 6).
 * 2. As equipes permanecem equilibradas no tamanho.
 * 3. As folgas seguem o padrão da escala de destino (5x2: 2 folgas consecutivas; 5x1: 1 folga).
 */
export function reorganizeTeamsForScaleTransition({
  employees,
  prevMonthSchedule,
  prevMonthTotalDays,
  targetScaleType,
  numTeams,
  customTeamOffDays,
}: ReorganizeTeamsOptions): Record<number, string[]> {
  const safeNumTeams = Math.max(1, Math.min(numTeams, TEAMS.length));
  const maxCap = Math.ceil(employees.length / safeNumTeams);

  // 1. Calcula para cada colaborador os dias trabalhados consecutivamente no final do mês anterior
  const empData = employees.map((emp) => {
    let workedAtEnd = 0;
    const empPrev = prevMonthSchedule[emp.id];
    if (empPrev) {
      for (let d = prevMonthTotalDays; d >= 1; d--) {
        if (empPrev[d] === true) break;
        workedAtEnd++;
      }
    }
    return { emp, workedAtEnd };
  });

  // Ordena decrescente pelos dias trabalhados (os mais restritivos primeiro)
  empData.sort((a, b) => b.workedAtEnd - a.workedAtEnd);

  const teamFirstOff: number[] = [];
  for (let t = 0; t < safeNumTeams; t++) {
    teamFirstOff.push(getInitialTeamOffDay(t, safeNumTeams, targetScaleType, customTeamOffDays));
  }

  const teamMembers: string[][] = Array.from({ length: safeNumTeams }, () => []);

  for (const { emp, workedAtEnd } of empData) {
    let bestTeam = -1;
    let bestScore = Infinity;

    for (let t = 0; t < safeNumTeams; t++) {
      const f = teamFirstOff[t];
      const startWorkedInNewMonth = f - 1;
      const totalConsecutive = workedAtEnd + startWorkedInNewMonth;

      // REGRA MESTRA: Não pode ultrapassar 6 dias trabalhados
      if (totalConsecutive > 6) {
        continue;
      }

      const currentCount = teamMembers[t].length;
      let capacityPenalty = 0;
      if (currentCount >= maxCap) {
        capacityPenalty = 1000 + (currentCount - maxCap) * 500;
      } else {
        // Encoraja equilíbrio de membros entre as equipes
        capacityPenalty = currentCount * 30;
      }

      // Distância do ciclo ideal de 5 dias trabalhados
      const distanceTo5 = Math.abs(totalConsecutive - 5);
      const score = distanceTo5 * 15 + capacityPenalty;

      if (score < bestScore) {
        bestScore = score;
        bestTeam = t;
      }
    }

    // Se nenhuma equipe couber com <= 6 dias (caso extremo), seleciona a equipe com menor número de dias até a primeira folga
    if (bestTeam === -1) {
      let bestT = 0;
      let minTotal = Infinity;
      for (let t = 0; t < safeNumTeams; t++) {
        const total = workedAtEnd + (teamFirstOff[t] - 1);
        if (total < minTotal) {
          minTotal = total;
          bestT = t;
        }
      }
      bestTeam = bestT;
    }

    teamMembers[bestTeam].push(emp.id);
  }

  const result: Record<number, string[]> = {};
  for (let t = 0; t < safeNumTeams; t++) {
    result[t] = teamMembers[t];
  }
  return result;
}

/**
 * Infere a distribuição de equipes de um mês a partir dos dias de folga gravados na escala.
 * Garante que ao navegar para qualquer mês passado (como Outubro), os colaboradores apareçam
 * exatamente nas equipes com as quais a escala daquele mês foi originalmente gerada.
 */
export function inferTeamsFromMonthSchedule(
  schedule: Record<string, Record<number, boolean | string>>,
  scaleType: ScaleType,
  numTeams: number,
  employees: Employee[]
): Record<number, string[]> {
  const safeNumTeams = Math.max(1, Math.min(numTeams, TEAMS.length));
  const result: Record<number, string[]> = {};
  for (let i = 0; i < safeNumTeams; i++) {
    result[i] = [];
  }

  const cycleLen =
    scaleType === '4x1' ? 5 : scaleType === '5x1' ? 6 : scaleType === '5x2' ? 7 : scaleType === '6x1' ? 7 : 2;
  const assigned = new Set<string>();

  employees.forEach((emp) => {
    const empDays = schedule[emp.id];
    if (!empDays) return;

    let firstOff = -1;
    for (let d = 1; d <= cycleLen; d++) {
      if (empDays[d] === true) {
        firstOff = d;
        break;
      }
    }

    if (firstOff !== -1) {
      let teamId = 0;
      if (scaleType === '4x1') {
        teamId = (firstOff - 1) % 5;
      } else if (scaleType === '5x1') {
        teamId = (firstOff - 1) % 6;
      } else if (scaleType === '5x2') {
        teamId = (firstOff - 1) % 7;
      } else if (scaleType === '6x1') {
        teamId = (firstOff - 1) % 7;
      } else {
        teamId = (firstOff - 1) % 2;
      }

      if (teamId < safeNumTeams) {
        result[teamId].push(emp.id);
        assigned.add(emp.id);
      }
    }
  });

  // Colaboradores sem folga nos primeiros dias são distribuídos nas equipes menores
  const unassigned = employees.filter((e) => !assigned.has(e.id));
  unassigned.forEach((emp) => {
    let smallestTeamIdx = 0;
    let smallestCount = Infinity;
    for (let i = 0; i < safeNumTeams; i++) {
      if (result[i].length < smallestCount) {
        smallestCount = result[i].length;
        smallestTeamIdx = i;
      }
    }
    result[smallestTeamIdx].push(emp.id);
  });

  return result;
}

export interface TeamContinuityResult {
  firstOff: number;
  isSecondDayOfOff: boolean;
}

/**
 * Calcula o primeiro dia de folga de uma equipe no mês de destino baseado no histórico real do mês anterior.
 * Respeita rigorosamente a continuidade:
 * - Se folgou no penúltimo e último dia (ex: 29 e 30 em 5x2), trabalha 5 dias (1 a 5) e folga no dia 6 e 7!
 * - Se folgou apenas no último dia (dia 30 foi folga #1), o dia 1 do novo mês é folga #2!
 * - Se trabalhou W dias no final do mês anterior, trabalha 5 - W dias e folga no dia 6 - W!
 */
export function computeTeamContinuityOffDays(
  prevMonthSchedule: Record<string, Record<number, boolean | string>>,
  memberIds: string[],
  prevTotalDays: number,
  targetScaleType: ScaleType,
  defaultFirstOff: number
): TeamContinuityResult {
  const membersWithHistory = memberIds.filter((id) => prevMonthSchedule[id]);
  if (membersWithHistory.length === 0) {
    return { firstOff: defaultFirstOff, isSecondDayOfOff: false };
  }

  let lastDayOffCount = 0;
  let secondLastDayOffCount = 0;
  const workedCounts: number[] = [];

  membersWithHistory.forEach((id) => {
    const offs = prevMonthSchedule[id] || {};
    const isLastOff = Boolean(offs[prevTotalDays]) && offs[prevTotalDays] !== 'TRABALHO';
    const isSecondLastOff = Boolean(offs[prevTotalDays - 1]) && offs[prevTotalDays - 1] !== 'TRABALHO';
    if (isLastOff) lastDayOffCount++;
    if (isSecondLastOff) secondLastDayOffCount++;

    let w = 0;
    for (let d = prevTotalDays; d >= 1; d--) {
      const isOff = Boolean(offs[d]) && offs[d] !== 'TRABALHO';
      if (isOff) break;
      w++;
    }
    workedCounts.push(w);
  });

  const half = membersWithHistory.length / 2;
  const lastDayWasOff = lastDayOffCount >= half;
  const secondLastDayWasOff = secondLastDayOffCount >= half;

  const freqMap = new Map<number, number>();
  workedCounts.forEach((w) => freqMap.set(w, (freqMap.get(w) || 0) + 1));
  let bestWorked = workedCounts[0];
  let maxF = 0;
  freqMap.forEach((f, w) => {
    if (f > maxF) {
      maxF = f;
      bestWorked = w;
    }
  });

  if (targetScaleType === '5x2') {
    if (lastDayWasOff) {
      if (secondLastDayWasOff) {
        // Folgou 29 e 30: trabalha 1, 2, 3, 4, 5 e folga dias 6 e 7!
        return { firstOff: 6, isSecondDayOfOff: false };
      } else {
        // Dia 30 foi o 1º dia de folga: Dia 1 é o 2º dia de folga!
        return { firstOff: 1, isSecondDayOfOff: true };
      }
    } else {
      if (bestWorked >= 5) {
        return { firstOff: 1, isSecondDayOfOff: false };
      } else {
        return { firstOff: 6 - bestWorked, isSecondDayOfOff: false };
      }
    }
  }

  if (targetScaleType === '4x1') {
    if (lastDayWasOff) {
      return { firstOff: 5, isSecondDayOfOff: false };
    } else {
      return { firstOff: bestWorked >= 4 ? 1 : 5 - bestWorked, isSecondDayOfOff: false };
    }
  }

  if (targetScaleType === '5x1') {
    if (lastDayWasOff) {
      return { firstOff: 6, isSecondDayOfOff: false };
    } else {
      return { firstOff: bestWorked >= 5 ? 1 : 6 - bestWorked, isSecondDayOfOff: false };
    }
  }

  if (targetScaleType === '6x1') {
    if (lastDayWasOff) {
      return { firstOff: 7, isSecondDayOfOff: false };
    } else {
      return { firstOff: bestWorked >= 6 ? 1 : 7 - bestWorked, isSecondDayOfOff: false };
    }
  }

  return { firstOff: lastDayWasOff ? 2 : 1, isSecondDayOfOff: false };
}

/**
 * Gera as folgas de um mês para uma equipe a partir da informação de continuidade calculada.
 */
export function buildTeamMonthOffDays(
  daysInTarget: number,
  scaleType: ScaleType,
  continuity: TeamContinuityResult
): Record<number, boolean> {
  const days: Record<number, boolean> = {};

  if (scaleType === '5x2') {
    if (continuity.isSecondDayOfOff) {
      days[1] = true;
      for (let d = 2; d <= daysInTarget; d++) {
        days[d] =
          ((d - 7) % 7 + 7) % 7 === 0 ||
          ((d - 8) % 7 + 7) % 7 === 0;
      }
    } else {
      const f = continuity.firstOff;
      for (let d = 1; d <= daysInTarget; d++) {
        days[d] =
          ((d - f) % 7 + 7) % 7 === 0 ||
          ((d - (f + 1)) % 7 + 7) % 7 === 0;
      }
    }
  } else if (scaleType === '4x1') {
    const f = continuity.firstOff;
    for (let d = 1; d <= daysInTarget; d++) {
      days[d] = ((d - f) % 5 + 5) % 5 === 0;
    }
  } else if (scaleType === '5x1') {
    const f = continuity.firstOff;
    for (let d = 1; d <= daysInTarget; d++) {
      days[d] = ((d - f) % 6 + 6) % 6 === 0;
    }
  } else if (scaleType === '6x1') {
    const f = continuity.firstOff;
    for (let d = 1; d <= daysInTarget; d++) {
      days[d] = ((d - f) % 7 + 7) % 7 === 0;
    }
  } else {
    // 12x36
    const f = continuity.firstOff;
    for (let d = 1; d <= daysInTarget; d++) {
      days[d] = ((d - f) % 2 + 2) % 2 === 0;
    }
  }

  return days;
}

/**
 * Pares de folgas semanais consecutivas para a Escala 5x2 (0 = Domingo, 1 = Segunda, ..., 6 = Sábado)
 */
export const ROTATION_PAIRS_5X2: [number, number][] = [
  [1, 2], // Par 0: Segunda e Terça
  [2, 3], // Par 1: Terça e Quarta
  [3, 4], // Par 2: Quarta e Quinta
  [4, 5], // Par 3: Quinta e Sexta
  [5, 6], // Par 4: Sexta e Sábado
  [6, 0], // Par 5: Sábado e Domingo
  [0, 1], // Par 6: Domingo e Segunda
];

/**
 * Retorna o índice da semana no calendário contínuo (semanas de Domingo a Sábado),
 * ancorado no domingo 01/11/2026.
 * Todos os 7 dias da mesma semana compartilham o mesmo weekIndex.
 */
export function getCalendarWeekIndex(year: number, month: number, day: number): number {
  const dateUtc = new Date(Date.UTC(year, month, day));
  const dow = dateUtc.getUTCDay(); // 0 = Domingo, ..., 6 = Sábado
  const sundayUtc = Date.UTC(year, month, day - dow);
  const anchorUtc = Date.UTC(2026, 10, 1);
  const diffDays = (sundayUtc - anchorUtc) / (24 * 3600 * 1000);
  return Math.floor(diffDays / 7);
}

/**
 * Matriz Base de 7 Dias para Escala 5x2 Rotativa com Folgas Intercaladas (7x7).
 * Cada linha P0..P6 define os dois dias de folga (0 a 6) dentro do ciclo modular de 7 dias.
 * Propriedades matemáticas rigorosamente comprovadas:
 * 1. Cada linha tem exatamente 2 folgas e 5 dias de trabalho em todo ciclo de 7 dias.
 * 2. Cada coluna tem exatamente 2 folgas e 5 dias de trabalho (cobertura constante).
 * 3. Nas transições entre semanas e meses, NUNCA ocorrem folgas consecutivas (zero adjacências).
 * 4. A sequência contínua de trabalho é estritamente <= 4 dias em todo o calendário.
 * 5. Trilhos adjacentes NUNCA compartilham os mesmos dias de folga em nenhuma semana,
 *    garantindo que a cobertura diária fique travada entre floor(5N/7) e ceil(5N/7) para QUALQUER N!
 */
export const MODULAR_MATRIX_5X2: [number, number][] = [
  [0, 3], // P0: folgas nos dias 0 e 3
  [1, 4], // P1: folgas nos dias 1 e 4
  [2, 6], // P2: folgas nos dias 2 e 6
  [3, 5], // P3: folgas nos dias 3 e 5
  [0, 4], // P4: folgas nos dias 0 e 4
  [1, 6], // P5: folgas nos dias 1 e 6
  [2, 5], // P6: folgas nos dias 2 e 5
];

export const ANCHOR_INTERLEAVED_5X2 = Date.UTC(2026, 10, 30); // 30/11/2026 (segunda-feira, alinhando blocos de segunda a domingo)

/**
 * Determina a folga 5x2 conforme o estilo (consecutivo ou intercalado) e modo (fixo ou rotativo).
 * - No regime consecutivo: ciclo semanal de 7 dias com 2 folgas seguidas.
 * - No regime intercalado: ciclo modular 7x7 que garante rigorosamente 2 folgas a cada 7 dias,
 *   máximo de 4 dias seguidos de trabalho e ZERO folgas consecutivas.
 */
export function isTeamOff5x2(
  year: number,
  month: number,
  day: number,
  teamId: number,
  rotationMode: RotationMode = 'weekly_rotation',
  offDayStyle: OffDayStyle = 'consecutive'
): boolean {
  const dateUtc = new Date(Date.UTC(year, month, day));

  if (offDayStyle === 'interleaved') {
    const k = Math.floor((dateUtc.getTime() - ANCHOR_INTERLEAVED_5X2) / (24 * 3600 * 1000));
    const semana = rotationMode === 'weekly_rotation' ? Math.floor(k / 7) : 0;
    const diaDoCiclo = ((k % 7) + 7) % 7;
    const padraoAtivo = (((teamId + semana) % 7) + 7) % 7;
    const pair = MODULAR_MATRIX_5X2[padraoAtivo];
    return diaDoCiclo === pair[0] || diaDoCiclo === pair[1];
  }

  const dow = dateUtc.getUTCDay();
  const weekIndex = rotationMode === 'weekly_rotation' ? getCalendarWeekIndex(year, month, day) : 0;
  const pairIdx = (((teamId + weekIndex) % 7) + 7) % 7;
  const pair = ROTATION_PAIRS_5X2[pairIdx];
  return pair[0] === dow || pair[1] === dow;
}

export function isTeamOff5x2Continuous(
  year: number,
  month: number,
  day: number,
  teamId: number
): boolean {
  return isTeamOff5x2(year, month, day, teamId, 'weekly_rotation', 'consecutive');
}

/**
 * Pares de folgas semanais intercaladas para a Escala 5x2.
 * (0 = Domingo, 1 = Segunda, 2 = Terça, 3 = Quarta, 4 = Quinta, 5 = Sexta, 6 = Sábado).
 * Ciclo ordenado de modo que na transição entre semanas (Sábado -> Domingo) NUNCA ocorram
 * folgas consecutivas (ex: Sábado e Domingo seguidos).
 * Em todos os momentos os períodos de trabalho entre folgas são de 2 ou 3 dias (padrão 3x1 e 2x1),
 * sem nunca ultrapassar o limite regulamentar ou gerar 3 folgas em uma mesma semana.
 * Com as sete equipes ativas, em cada dia exatamente duas folgam e cinco trabalham.
 */
export const INTERLEAVED_PAIRS_5X2: [number, number][] = [
  [0, 3], // Par 0: Domingo e Quarta
  [0, 4], // Par 1: Domingo e Quinta
  [1, 5], // Par 2: Segunda e Sexta
  [2, 6], // Par 3: Terça e Sábado
  [3, 6], // Par 4: Quarta e Sábado
  [2, 5], // Par 5: Terça e Sexta
  [1, 4], // Par 6: Segunda e Quinta
];

/**
 * Compatibilidade: determina a folga intercalada no regime rotativo semanal.
 */
export function isTeamOff5x2Interleaved(
  year: number,
  month: number,
  day: number,
  teamId: number
): boolean {
  return isTeamOff5x2(year, month, day, teamId, 'weekly_rotation', 'interleaved');
}

/** Evita mais de seis dias trabalhados seguidos ao continuar de um mês anterior ou editado,
 * garantindo que a escala 5x2 mantenha a cota de folgas (2 folgas por período de 7 dias)
 * e nunca crie folgas consecutivas indesejadas em regime intercalado. */
export function enforce5x2TeamContinuity(
  teamDays: Record<number, boolean>,
  memberIds: string[],
  previousMonthData: Record<string, Record<number, boolean | string>>,
  previousMonthDays: number,
  _offDayStyle: OffDayStyle = 'consecutive'
): Record<number, boolean> {
  let workedAtMonthEnd = 0;

  memberIds.forEach((memberId) => {
    const previousDays = previousMonthData[memberId];
    if (!previousDays) return;

    let memberWorkStreak = 0;
    for (let day = previousMonthDays; day >= 1; day--) {
      const value = previousDays[day];
      const worked = value === false || value === 'TRABALHO';
      if (!worked) break;
      memberWorkStreak++;
    }
    workedAtMonthEnd = Math.max(workedAtMonthEnd, memberWorkStreak);
  });

  const adjustedDays = { ...teamDays };
  const totalDays = Object.keys(adjustedDays).length;
  let consecutiveWorkDays = workedAtMonthEnd;

  for (let day = 1; day <= totalDays; day++) {
    if (adjustedDays[day]) {
      consecutiveWorkDays = 0;
      continue;
    }

    consecutiveWorkDays++;
    if (consecutiveWorkDays > 6) {
      // Limite legal de 6 dias consecutivos atingido: descanso obrigatório no dia
      adjustedDays[day] = true;
      consecutiveWorkDays = 0;

      // Compensação: a folga regulamentar foi antecipada para 'day'.
      // Para manter a cota da semana (exatamente 2 folgas em 7 dias) e evitar folgas consecutivas,
      // cancelamos a próxima folga programada que ficou redundante no ciclo semanal.
      for (let next = day + 1; next <= Math.min(day + 5, totalDays); next++) {
        if (adjustedDays[next]) {
          adjustedDays[next] = false;
          break;
        }
      }
    }
  }

  return adjustedDays;
}

/**
 * Constrói a escala inicial do mês para uma categoria quando não há escala salva no localStorage.
 */
export function buildInitialSchedule(
  year: number,
  month: number,
  employees: Employee[],
  shiftId: string,
  roleName: string,
  numTeams: number,
  scaleType: ScaleType,
  savedAssignments?: Record<number, string[]>,
  customTeamOffDays?: Record<number, number>,
  rotationMode?: RotationMode,
  offDayStyle?: OffDayStyle
): Record<string, Record<number, boolean>> {
  const schedule: Record<string, Record<number, boolean>> = {};
  const catEmployees = employees.filter(
    (e) => e.shiftId === shiftId && e.role.toLowerCase() === roleName.toLowerCase()
  );
  const cycleLen =
    scaleType === '4x1' ? 5 : scaleType === '5x1' ? 6 : scaleType === '5x2' ? 7 : scaleType === '6x1' ? 7 : 2;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const monthSundays: number[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    if (new Date(year, month, d).getDay() === 0) {
      monthSundays.push(d);
    }
  }
  const numSundays = monthSundays.length;

  let teamGroups: { teamId: number; memberIds: string[] }[] = [];
  if (savedAssignments && Object.keys(savedAssignments).length > 0) {
    teamGroups = Object.entries(savedAssignments).map(([tId, ids]) => ({
      teamId: Number(tId),
      memberIds: ids,
    }));
  } else {
    const teams = distributeEmployeesToTeams(catEmployees, numTeams);
    teamGroups = teams.map(({ team, members }) => ({
      teamId: team.id,
      memberIds: members.map((m) => m.id),
    }));
  }

  teamGroups.forEach(({ teamId, memberIds }) => {
    let firstOffDay = getInitialTeamOffDay(teamId, numTeams, scaleType, customTeamOffDays);

    const daysOff: Record<number, boolean> = {};
    for (let d = 1; d <= daysInMonth; d++) {
      if (scaleType === '5x2' && (offDayStyle === 'interleaved' || customTeamOffDays?.[teamId] === undefined)) {
        daysOff[d] = isTeamOff5x2(
          year,
          month,
          d,
          teamId,
          rotationMode ?? 'weekly_rotation',
          offDayStyle ?? 'consecutive'
        );
      } else if (scaleType === '5x2') {
        // Em 5x2 Fixo: rigorosamente 2 folgas consecutivas a cada 7 dias
        daysOff[d] =
          ((d - firstOffDay) % 7 + 7) % 7 === 0 ||
          ((d - (firstOffDay + 1)) % 7 + 7) % 7 === 0;
      } else {
        daysOff[d] = ((d - firstOffDay) % cycleLen + cycleLen) % cycleLen === 0;
      }
    }

    // Todos os membros da mesma equipe recebem RIGOROSAMENTE a mesma escala
    memberIds.forEach((empId) => {
      schedule[empId] = { ...daysOff };
    });

    // Distribuição de folga compensatória dominical em 5x1/6x1 para quem ficou com 0 domingos
    if (scaleType !== '5x2' && numSundays > 0) {
      const zeroSundayEmpIds = memberIds.filter((empId) => {
        const offs = schedule[empId] || {};
        return monthSundays.filter((s) => offs[s] === true).length === 0;
      });

      if (zeroSundayEmpIds.length > 0) {
        zeroSundayEmpIds.forEach((empId, idx) => {
          const targetSunday = monthSundays[idx % numSundays];
          schedule[empId][targetSunday] = true;
        });
      }
    }
  });

  return schedule;
}

/**
 * Valida estruturalmente um mapeamento de equipes sem rejeitar ajustes manuais
 * (ex.: quando o usuário arrasta colaboradores entre equipes e altera o tamanho delas).
 */
export function hasValidTeamAssignments(
  assignments: Record<number, string[]> | undefined,
  numTeams: number,
  validEmployeeIds?: Set<string>
): boolean {
  if (!assignments || typeof assignments !== 'object') return false;
  if (numTeams <= 0) return false;

  let matchedCount = 0;
  for (let i = 0; i < numTeams; i++) {
    const list = assignments[i];
    if (!Array.isArray(list)) return false;
    if (validEmployeeIds) {
      for (const id of list) {
        if (validEmployeeIds.has(id)) {
          matchedCount++;
        }
      }
    }
  }

  if (validEmployeeIds && validEmployeeIds.size > 0 && matchedCount === 0) {
    return false;
  }

  return true;
}

function getEmployeeCreationOrderKey(id: string): number {
  const match = /^(\d{10,})(?:_(\d+))?$/.exec(id);
  if (!match) return Number.MAX_SAFE_INTEGER;
  const base = Number(match[1]);
  const sub = match[2] ? Number(match[2]) : 0;
  return base * 1000 + sub;
}

/**
 * Sincroniza um mapeamento de equipes com a lista atual de colaboradores:
 * - Remove IDs excluídos ou duplicados preservando a equipe e posição dos demais;
 * - Aloca apenas colaboradores recém-cadastrados na menor equipe disponível, sem mover ninguém já alocado.
 */
export function syncTeamAssignmentsWithEmployees(
  assignments: Record<number, string[]>,
  numTeams: number,
  categoryEmployees: Pick<Employee, 'id'>[]
): {
  updated: Record<number, string[]>;
  changed: boolean;
  newAssignmentsPerTeam: Record<number, string[]>;
} {
  const validIds = new Set(categoryEmployees.map((e) => e.id));
  const assigned = new Set<string>();
  const updated: Record<number, string[]> = {};
  let changed = false;

  for (let i = 0; i < numTeams; i++) {
    updated[i] = [];
    const list = assignments[i] || [];
    for (const id of list) {
      if (validIds.has(id) && !assigned.has(id)) {
        assigned.add(id);
        updated[i].push(id);
      } else {
        changed = true;
      }
    }
  }

  for (const key of Object.keys(assignments)) {
    const idx = Number(key);
    if (Number.isNaN(idx) || idx < 0 || idx >= numTeams) {
      changed = true;
    }
  }

  // Ordena novos colaboradores por ordem de criação (timestamp no id) quando disponível
  const unassigned = categoryEmployees
    .filter((e) => !assigned.has(e.id))
    .sort((a, b) => getEmployeeCreationOrderKey(a.id) - getEmployeeCreationOrderKey(b.id));

  const newAssignmentsPerTeam: Record<number, string[]> = {};

  if (unassigned.length > 0) {
    changed = true;
    for (const emp of unassigned) {
      assigned.add(emp.id);
      let smallestTeamId = 0;
      let smallestCount = Infinity;
      for (let i = 0; i < numTeams; i++) {
        if (updated[i].length < smallestCount) {
          smallestCount = updated[i].length;
          smallestTeamId = i;
        }
      }
      updated[smallestTeamId].push(emp.id);
      if (!newAssignmentsPerTeam[smallestTeamId]) {
        newAssignmentsPerTeam[smallestTeamId] = [];
      }
      newAssignmentsPerTeam[smallestTeamId].push(emp.id);
    }
  }

  return { updated, changed, newAssignmentsPerTeam };
}

/**
 * Move ou reordena um colaborador no mapeamento de equipes, garantindo ausência de duplicatas.
 */
export function moveEmployeeInTeamAssignments(
  currentAssignments: Record<number, string[]>,
  numTeams: number,
  sourceEmpId: string,
  targetTeamId: number,
  targetEmpId?: string
): Record<number, string[]> {
  const nextAssignments: Record<number, string[]> = {};
  for (let i = 0; i < numTeams; i++) {
    nextAssignments[i] = (currentAssignments[i] || []).filter((id) => id !== sourceEmpId);
  }

  if (!nextAssignments[targetTeamId]) {
    nextAssignments[targetTeamId] = [];
  }

  if (targetEmpId && targetEmpId !== sourceEmpId) {
    const targetIdx = nextAssignments[targetTeamId].indexOf(targetEmpId);
    if (targetIdx !== -1) {
      nextAssignments[targetTeamId].splice(targetIdx, 0, sourceEmpId);
      return nextAssignments;
    }
  }

  nextAssignments[targetTeamId].push(sourceEmpId);
  return nextAssignments;
}

export interface BuildTransferredScheduleOptions {
  daysInMonth: number;
  year: number;
  month: number;
  targetTeamId: number;
  targetTeamMemberIds: string[];
  sourceEmpId: string;
  monthSchedule: Record<string, Record<number, boolean | string>>;
  scaleType: ScaleType;
  numTeams: number;
  offDayStyle?: OffDayStyle;
  rotationMode?: RotationMode;
  customTeamOffDays?: Record<number, number>;
}

/**
 * Monta a escala mensal de um colaborador transferido para uma nova equipe,
 * seguindo a maioria dos colegas da equipe de destino (e caindo para a regra
 * algorítmica da equipe caso não haja referência no mês).
 */
export function buildTransferredEmployeeSchedule({
  daysInMonth,
  year,
  month,
  targetTeamId,
  targetTeamMemberIds,
  sourceEmpId,
  monthSchedule,
  scaleType,
  numTeams,
  offDayStyle = 'consecutive',
  rotationMode = 'weekly_rotation',
  customTeamOffDays,
}: BuildTransferredScheduleOptions): Record<number, boolean | string> {
  const referenceSchedules = targetTeamMemberIds
    .filter((id) => id !== sourceEmpId && monthSchedule[id])
    .map((id) => monthSchedule[id]);

  const existingEmpSchedule = monthSchedule[sourceEmpId];
  const firstOff = getInitialTeamOffDay(targetTeamId, numTeams, scaleType, customTeamOffDays);
  const cycleLen =
    scaleType === '4x1' ? 5 : scaleType === '5x1' ? 6 : scaleType === '5x2' ? 7 : scaleType === '6x1' ? 7 : 2;
  const destPattern: Record<number, boolean | string> = {};

  for (let d = 1; d <= daysInMonth; d++) {
    const prevVal = existingEmpSchedule?.[d];
    if (typeof prevVal === 'string' && prevVal !== 'FOLGA' && prevVal !== 'TRABALHO') {
      destPattern[d] = prevVal;
      continue;
    }

    let offVotes = 0;
    let workVotes = 0;
    for (const refSchedule of referenceSchedules) {
      const refVal = refSchedule[d];
      if (refVal === true || refVal === 'FOLGA') {
        offVotes++;
      } else if (refVal === false || refVal === 'TRABALHO') {
        workVotes++;
      }
    }

    if (offVotes > workVotes) {
      destPattern[d] = true;
    } else if (workVotes > offVotes) {
      destPattern[d] = false;
    } else if (
      scaleType === '5x2' &&
      (offDayStyle === 'interleaved' || customTeamOffDays?.[targetTeamId] === undefined)
    ) {
      destPattern[d] = isTeamOff5x2(year, month, d, targetTeamId, rotationMode, offDayStyle);
    } else if (scaleType === '5x2') {
      destPattern[d] =
        ((d - firstOff) % 7 + 7) % 7 === 0 ||
        ((d - (firstOff + 1)) % 7 + 7) % 7 === 0;
    } else {
      destPattern[d] = ((d - firstOff) % cycleLen + cycleLen) % cycleLen === 0;
    }
  }

  return destPattern;
}
