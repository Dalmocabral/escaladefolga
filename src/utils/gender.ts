import type { Employee, EmployeeGender, ScaleType } from '../types';

function normalizeNameToken(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const FEMALE_NAMES = new Set([
  // Terminações variadas (não apenas -a)
  'alice', 'aline', 'beatriz', 'caroline', 'claire', 'cristiane', 'danielle', 'denise',
  'deise', 'elaine', 'eliane', 'elisangela', 'ellen', 'emily', 'emilly', 'ester', 'evelyn',
  'fabiane', 'gabrielle', 'gisele', 'gislaine', 'grace', 'helen', 'heloise', 'ingrid',
  'irene', 'iris', 'isabel', 'isabelle', 'ivete', 'ivone', 'izabel', 'jaqueline', 'jenifer',
  'jennifer', 'josiane', 'joyce', 'juliane', 'karen', 'kellen', 'kelly', 'kely', 'keila',
  'lilian', 'lourdes', 'luciane', 'luciene', 'luise', 'mabel', 'margarete', 'margareth',
  'marilene', 'marli', 'marly', 'mercedes', 'michele', 'michelle', 'miriam', 'mirian',
  'monique', 'nair', 'naomi', 'neide', 'nicole', 'nicolly', 'noemi', 'odete', 'pamela',
  'raquel', 'regiane', 'rosane', 'rosemeire', 'roseli', 'rosilene', 'rosimeire', 'rute',
  'ruth', 'salete', 'sheila', 'shirley', 'simone', 'sirlene', 'solange', 'stephanie',
  'stephany', 'suelen', 'suellen', 'sueli', 'suely', 'tatiane', 'thais', 'tais', 'vivian',
  'viviane', 'yasmim', 'yasmin', 'ines', 'inez', 'conceicao', 'socorro',
  // Nomes brasileiros comuns terminados em -a / -e
  'adriana', 'alessandra', 'alicia', 'amanda', 'ana', 'andrea', 'andreia', 'angelica',
  'antonia', 'aparecida', 'barbara', 'bianca', 'bruna', 'camila', 'carla', 'carolina',
  'catarina', 'cecilia', 'celia', 'cinthia', 'cintia', 'clara', 'clarice', 'clarisse',
  'claudia', 'cleide', 'cleuza', 'creuza', 'cristina', 'daiana', 'daiane', 'daniela',
  'debora', 'diana', 'edna', 'eduarda', 'elena', 'eliana', 'elisa', 'elisabete', 'elizabete',
  'elizabeth', 'erica', 'erika', 'estela', 'fabiana', 'fabiola', 'fatima', 'fernanda',
  'flavia', 'francisca', 'gabriela', 'geovana', 'gessica', 'giovana', 'giovanna', 'glaucia',
  'helena', 'heloisa', 'isabela', 'isadora', 'ivanilda', 'izabela', 'janaína', 'janaina',
  'jessica', 'joana', 'josefa', 'julia', 'juliana', 'karina', 'karla', 'katia', 'laura',
  'larissa', 'leila', 'leticia', 'lidia', 'livia', 'lorena', 'luana', 'lucia', 'luciana',
  'luiza', 'luisa', 'maisa', 'manuela', 'marcela', 'marcia', 'maria', 'mariana', 'marina',
  'marinalva', 'maristela', 'marilza', 'marta', 'mayara', 'maysa', 'melissa', 'milena',
  'mirela', 'monica', 'nadia', 'naiara', 'natalia', 'nayara', 'neusa', 'neuza', 'olga',
  'paloma', 'paola', 'patricia', 'paula', 'poliana', 'priscila', 'rafaela', 'raimunda',
  'raissa', 'rebeca', 'regina', 'renata', 'rita', 'roberta', 'rosa', 'rosana', 'rosangela',
  'sabrina', 'samara', 'sandra', 'sara', 'sarah', 'sebastiana', 'silvana', 'silvia',
  'sofia', 'sophia', 'sonia', 'talita', 'tamires', 'tania', 'tatiana', 'telma', 'teresa',
  'tereza', 'thalita', 'thamires', 'valeria', 'valquiria', 'vanessa', 'vera', 'veronica',
  'vitoria', 'wanda', 'zilda', 'zilma', 'luzia', 'marcela', 'eloa', 'ester', 'lara',
]);

const MALE_NAMES = new Set([
  // Terminados em -a (exceções importantes de primeiro nome)
  'caua', 'joshua', 'luca', 'mustafa', 'nikita',
  // Nomes brasileiros masculinos comuns
  'adalberto', 'ademir', 'adir', 'adrian', 'adriano', 'agenor', 'ailton', 'alan', 'alberto',
  'alcir', 'alessandro', 'alexandre', 'almir', 'alvaro', 'anderson', 'andre', 'antonio',
  'arthur', 'artur', 'augusto', 'benedito', 'bento', 'bernardo', 'brenno', 'brendo',
  'breno', 'bruno', 'caetano', 'caio', 'camilo', 'carlos', 'caue', 'celso', 'cesar',
  'cicero', 'claudio', 'cleber', 'clodomiro', 'cristiano', 'dalmo', 'damiao', 'daniel',
  'danilo', 'dante', 'dario', 'davi', 'david', 'denis', 'diego', 'diogo', 'djalma', 'douglas',
  'eder', 'edgar', 'edilson', 'edmar', 'edson', 'edu', 'eduardo', 'edvaldo', 'elias',
  'eliel', 'eliseu', 'elton', 'emerson', 'emilio', 'eneas', 'enrico', 'enzo', 'eric',
  'erick', 'erico', 'estevao', 'eugenio', 'evandro', 'everaldo', 'everton', 'expedito',
  'ezequiel', 'fabiano', 'fabio', 'fabricio', 'fagner', 'felipe', 'fernando', 'fidel',
  'flavio', 'francisco', 'gabriel', 'geraldo', 'gilberto', 'gilmar', 'gilson', 'giovani',
  'giovanni', 'guilherme', 'gustavo', 'hebert', 'heitor', 'helder', 'henrique', 'herbert',
  'hugo', 'iago', 'icaro', 'igor', 'inacio', 'irineu', 'isaac', 'isaias', 'ismael',
  'isaque', 'italo', 'ivan', 'ivanildo', 'jailson', 'jair', 'jairo', 'jandir', 'jardel',
  'jefferson', 'jeremias', 'jhonatan', 'joao', 'joel', 'jonas', 'jonatas', 'jonathan',
  'jony', 'jorge', 'jose', 'josias', 'josue', 'juliano', 'julio', 'kaio', 'kaua', 'kauan',
  'kaue', 'kayo', 'keven', 'kevin', 'kleber', 'klebson', 'laercio', 'lauro', 'lazaro',
  'leandro', 'leonardo', 'lourival', 'luan', 'lucas', 'luciano', 'luis', 'luiz', 'manoel',
  'manuel', 'marcelo', 'marcio', 'marco', 'marcos', 'mariano', 'mario', 'mateus', 'matheus',
  'matias', 'mauricio', 'mauro', 'messias', 'miguel', 'milton', 'moacir', 'moises',
  'murilo', 'natanael', 'nelson', 'nicolas', 'nilson', 'nilton', 'nivaldo', 'noah',
  'odair', 'orlando', 'osmar', 'osvaldo', 'otavio', 'otoni', 'pablo', 'patrick', 'paulo',
  'pedro', 'pierre', 'plinio', 'rafael', 'raimundo', 'ramon', 'raul', 'reginaldo',
  'regis', 'reinaldo', 'renan', 'renato', 'rian', 'ricardo', 'rivaldo', 'roberto',
  'robson', 'rodolfo', 'rodrigo', 'rogerio', 'romario', 'romulo', 'ronaldo', 'rubens',
  'ruy', 'ryan', 'salomao', 'samuel', 'sandro', 'saulo', 'sebastiao', 'sergio',
  'severino', 'sidcley', 'sidnei', 'sidney', 'silas', 'silvio', 'simao', 'tadeu',
  'thiago', 'thomas', 'tiago', 'tomas', 'tulio', 'ubirajara', 'ubiratan', 'uelton',
  'ulisses', 'vagner', 'valdeci', 'valdemar', 'valdemir', 'valdinei', 'valdir',
  'valdomiro', 'valerio', 'valmir', 'valter', 'vanderlei', 'vanderson', 'vicente',
  'victor', 'vinicius', 'vitor', 'wagner', 'waldemar', 'waldir', 'wallace', 'walmir',
  'walter', 'wanderlei', 'wanderson', 'washington', 'wellington', 'wendel', 'wendell',
  'wesley', 'wilian', 'william', 'willian', 'wilson', 'xavier', 'yago', 'yuri', 'zaqueu',
]);

const AMBIGUOUS_NAMES = new Set([
  'alex', 'angel', 'ariel', 'cleci', 'cris', 'dani', 'darcy', 'dominique', 'duda',
  'eden', 'eli', 'francis', 'gabi', 'iraci', 'ivanir', 'jean', 'juracy', 'kim',
  'morgan', 'rene', 'robin', 'sam', 'sasha', 'taylor', 'val',
]);

/**
 * Estima o gênero ('F' ou 'M') a partir do nome completo em português brasileiro.
 * Retorna null quando o nome for ambíguo, apelido curto ou não reconhecido.
 */
export function detectGenderFromName(fullName: string): EmployeeGender | null {
  const tokens = normalizeNameToken(fullName)
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z]/g, ''))
    .filter(Boolean);

  if (tokens.length === 0) return null;

  let first = tokens[0];
  let second = tokens[1];

  if ((first === 'dra' || first === 'sra') && tokens.length >= 1) return 'F';
  if ((first === 'dr' || first === 'sr') && tokens.length >= 1) return 'M';

  // Ignora tokens que continham números/códigos (ex.: "teste1")
  const rawFirst = fullName.trim().split(/\s+/)[0] || '';
  if (/\d/.test(rawFirst) || first.length < 2) {
    return null;
  }

  // Nomes claramente presentes nos dicionários
  if (FEMALE_NAMES.has(first)) return 'F';
  if (MALE_NAMES.has(first)) return 'M';

  // Se o primeiro nome for ambíguo ou incomum e houver segundo nome claro (ex.: "Manouche Yasmin", "Cris Maria")
  if (second) {
    if (FEMALE_NAMES.has(second)) return 'F';
    if (MALE_NAMES.has(second)) return 'M';
  }
  if (AMBIGUOUS_NAMES.has(first)) {
    return null;
  }

  // Fallback morfológico conservador para nomes puramente alfabéticos com >= 3 letras
  if (first.length >= 3 && /^[a-z]+$/.test(first)) {
    if (
      first.endsWith('a') ||
      first.endsWith('ane') ||
      first.endsWith('ene') ||
      first.endsWith('ine') ||
      first.endsWith('elle') ||
      first.endsWith('ele') ||
      first.endsWith('ice') ||
      first.endsWith('ise') ||
      first.endsWith('yse') ||
      first.endsWith('triz')
    ) {
      return 'F';
    }
    if (
      first.endsWith('o') ||
      first.endsWith('os') ||
      first.endsWith('on') ||
      first.endsWith('or') ||
      first.endsWith('son') ||
      first.endsWith('ton') ||
      first.endsWith('ldo') ||
      first.endsWith('ndo') ||
      first.endsWith('rdo')
    ) {
      return 'M';
    }
  }

  return null;
}

export function resolveEmployeeGender(
  emp: Pick<Employee, 'name' | 'gender'>,
  overrideGender?: EmployeeGender
): { gender: EmployeeGender | null; source: 'manual' | 'auto' | 'unknown' } {
  const explicit = overrideGender ?? emp.gender;
  if (explicit === 'F' || explicit === 'M') {
    return { gender: explicit, source: 'manual' };
  }
  const auto = detectGenderFromName(emp.name);
  if (auto) {
    return { gender: auto, source: 'auto' };
  }
  return { gender: null, source: 'unknown' };
}

function getMondayWeekStartDay(year: number, month: number, day: number): number {
  const dow = new Date(Date.UTC(year, month, day)).getUTCDay(); // 0=Dom..6=Sab
  const offsetFromMonday = dow === 0 ? 6 : dow - 1;
  return day - offsetFromMonday;
}

function maxWorkStreakInRange(
  schedule: Record<number, boolean | string>,
  daysInMonth: number,
  initialStreak: number
): number {
  let streak = initialStreak;
  let maxStreak = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const val = schedule[d];
    const isOff = val === true || val === 'FOLGA' || val === 'FOLGA_VARIAVEL' || val === 'FOLGA_FERIADO';
    if (isOff) {
      streak = 0;
    } else {
      streak++;
      if (streak > maxStreak) maxStreak = streak;
    }
  }
  return maxStreak;
}

/**
 * Aplica a regra do Art. 386 da CLT (revezamento dominical quinzenal) para colaboradoras ('F'):
 * garante que nenhuma colaboradora trabalhe dois domingos consecutivos no mês,
 * trocando prioritariamente uma folga da mesma semana (Segunda a Domingo) pelo domingo
 * sem ultrapassar 6 dias seguidos de trabalho.
 */
export function applyFemaleBiweeklySundayRule(options: {
  employees: Pick<Employee, 'id' | 'name' | 'gender'>[];
  schedule: Record<string, Record<number, boolean | string>>;
  year: number;
  month: number;
  scaleType: ScaleType;
  previousMonthSchedule?: Record<string, Record<number, boolean | string>>;
  previousMonthDays?: number;
  genderOverrides?: Record<string, EmployeeGender>;
}): Record<string, Record<number, boolean | string>> {
  const {
    employees,
    schedule,
    year,
    month,
    scaleType,
    previousMonthSchedule,
    previousMonthDays = 0,
    genderOverrides,
  } = options;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const sundays: number[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    if (new Date(Date.UTC(year, month, d)).getUTCDay() === 0) {
      sundays.push(d);
    }
  }
  if (sundays.length === 0) return schedule;

  // Último domingo do mês anterior para verificar continuidade quinzenal na virada do mês
  let prevMonthLastSunday = 0;
  for (let d = previousMonthDays; d >= 1; d--) {
    const prevDate = new Date(Date.UTC(year, month, 0));
    prevDate.setUTCDate(d);
    if (prevDate.getUTCDay() === 0) {
      prevMonthLastSunday = d;
      break;
    }
  }

  const nextSchedule: Record<string, Record<number, boolean | string>> = { ...schedule };
  const femaleEmployees = employees.filter(
    (emp) => resolveEmployeeGender(emp, genderOverrides?.[emp.id]).gender === 'F'
  );

  femaleEmployees.forEach((emp, femaleIdx) => {
    const empDays = nextSchedule[emp.id];
    if (!empDays) return;

    const updated = { ...empDays };

    let initialWorkStreak = 0;
    const prevDays = previousMonthSchedule?.[emp.id];
    if (prevDays && previousMonthDays > 0) {
      for (let d = previousMonthDays; d >= 1; d--) {
        const v = prevDays[d];
        const worked = v === false || v === 'TRABALHO';
        if (!worked) break;
        initialWorkStreak++;
      }
    }

    // Verifica se trabalhou no último domingo do mês anterior
    let workedLastSunday = false;
    if (prevDays && prevMonthLastSunday > 0) {
      const prevSunVal = prevDays[prevMonthLastSunday];
      workedLastSunday = !(prevSunVal === true || prevSunVal === 'FOLGA');
    } else {
      // Sem histórico anterior, alterna paridade entre colaboradoras para distribuir a cobertura
      workedLastSunday = femaleIdx % 2 === 0;
    }

    for (const sunDay of sundays) {
      const sunVal = updated[sunDay];
      const isSunOff = sunVal === true || sunVal === 'FOLGA';

      if (isSunOff) {
        workedLastSunday = false;
        continue;
      }

      if (!workedLastSunday) {
        workedLastSunday = true;
        continue;
      }

      // Trabalhou o domingo anterior -> este domingo precisa ser folga (Art. 386 CLT)
      const weekStart = Math.max(1, getMondayWeekStartDay(year, month, sunDay));
      const candidateSwapDays: number[] = [];
      for (let d = weekStart; d < sunDay; d++) {
        const val = updated[d];
        if (val === true || val === 'FOLGA') {
          candidateSwapDays.push(d);
        }
      }

      if (scaleType === '5x2' || scaleType === '5x1' || scaleType === '4x1' || scaleType === '6x1') {
        // Escolhe a troca na mesma semana que mantém <= 6 dias seguidos trabalhados (e menor sequência)
        let bestSwapDay: number | null = null;
        let bestStreak = Infinity;

        for (const candDay of candidateSwapDays) {
          const trial = { ...updated, [sunDay]: true, [candDay]: false };
          const maxStreak = maxWorkStreakInRange(trial, daysInMonth, initialWorkStreak);
          if (maxStreak <= 6 && maxStreak < bestStreak) {
            bestStreak = maxStreak;
            bestSwapDay = candDay;
          }
        }

        if (bestSwapDay !== null) {
          updated[bestSwapDay] = false;
          updated[sunDay] = true;
        } else {
          // Se qualquer troca na semana violaria o teto de 6 dias trabalhados, concede a folga no domingo
          updated[sunDay] = true;
        }
      } else {
        updated[sunDay] = true;
      }

      workedLastSunday = false;
    }

    nextSchedule[emp.id] = updated;
  });

  return nextSchedule;
}
