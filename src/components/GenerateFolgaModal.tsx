import React, { useState, useEffect, useMemo } from 'react';
import type {
  GenerateFolgaOptions,
  GenerationMode,
  ScaleType,
  CompensatorySundayMode,
  CompensatoryStrategy,
  OffDayStyle,
} from '../types';
import { ALL_MONTHS, getAvailableYears } from '../constants';
import {
  X,
  Wand2,
  Sparkles,
  Repeat,
  Calendar,
  CheckCircle2,
} from 'lucide-react';

interface GenerateFolgaModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentViewMonth: number;
  currentViewYear: number;
  scaleType: ScaleType;
  currentOffDayStyle?: OffDayStyle;
  monthlySchedules: Record<string, Record<string, Record<number, boolean | string>>>;
  femaleCount?: number;
  onConfirm: (options: GenerateFolgaOptions) => void;
}

export const GenerateFolgaModal: React.FC<GenerateFolgaModalProps> = ({
  isOpen,
  onClose,
  currentViewMonth,
  currentViewYear,
  scaleType,
  currentOffDayStyle = 'consecutive',
  monthlySchedules,
  femaleCount = 0,
  onConfirm,
}) => {
  const [targetMonth, setTargetMonth] = useState(currentViewMonth);
  const [targetYear, setTargetYear] = useState(currentViewYear);
  const [targetScaleType, setTargetScaleType] = useState<ScaleType>(scaleType);
  const [offDayStyle, setOffDayStyle] = useState<OffDayStyle>(currentOffDayStyle);
  const [mode, setMode] = useState<GenerationMode>('continuidade');
  const [compensatorySunday, setCompensatorySunday] = useState<CompensatorySundayMode>('auto');
  const [femaleBiweeklySunday, setFemaleBiweeklySunday] = useState(false);
  const compensatoryStrategy: CompensatoryStrategy = 'swap';

  const availableYears = useMemo(() => {
    return getAvailableYears(currentViewYear);
  }, [currentViewYear]);

  // Sincroniza sempre que o modal abre com o mês que o usuário está visualizando na tela
  useEffect(() => {
    if (isOpen) {
      setTargetMonth(currentViewMonth);
      setTargetYear(currentViewYear);
      setTargetScaleType(scaleType);
      setOffDayStyle(currentOffDayStyle || 'consecutive');
    }
  }, [isOpen, currentViewMonth, currentViewYear, scaleType, currentOffDayStyle]);

  // Calcula dinamicamente se o mês imediatamente anterior ao targetMonth possui escala salva
  const prevMonthIndex = targetMonth === 0 ? 11 : targetMonth - 1;
  const prevYearIndex = targetMonth === 0 ? targetYear - 1 : targetYear;
  const prevMonthKey = `${prevYearIndex}-${prevMonthIndex}`;
  const prevMonthData = monthlySchedules[prevMonthKey];
  const hasPreviousMonthData = Boolean(
    prevMonthData && Object.keys(prevMonthData).length > 0
  );
  const previousMonthLabel = `${ALL_MONTHS[prevMonthIndex].label}/${prevYearIndex}`;

  // Se o mês anterior tiver dados, sugere 'continuidade' automaticamente; senão, 'nova'
  useEffect(() => {
    if (hasPreviousMonthData) {
      setMode('continuidade');
    } else {
      setMode('nova');
    }
  }, [hasPreviousMonthData, targetMonth, targetYear]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm({
      targetMonth,
      targetYear,
      mode,
      targetScaleType,
      offDayStyle: targetScaleType === '5x2' ? offDayStyle : undefined,
      compensatorySunday,
      compensatoryStrategy,
      femaleBiweeklySunday: compensatorySunday === 'auto' ? femaleBiweeklySunday : false,
    });
    onClose();
  };

  const selectedMonthName = ALL_MONTHS.find((m) => m.value === targetMonth)?.label || '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Wand2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Gerar Escala de Folgas
              </h3>
              <p className="text-xs text-slate-500">
                Regime atual: <strong>Escala {scaleType}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* 1. Escolher Mês a Gerar */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                Mês para Gerar a Folga
              </label>
              <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                Alvo: {selectedMonthName} / {targetYear}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <select
                value={targetMonth}
                onChange={(e) => setTargetMonth(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-300 text-xs rounded-xl px-3 py-2.5 font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              >
                {ALL_MONTHS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>

              <select
                value={targetYear}
                onChange={(e) => setTargetYear(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-300 text-xs rounded-xl px-3 py-2.5 font-bold text-slate-800 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2. Escolha da Escala para o Mês de Destino */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Regime de Escala para {selectedMonthName} / {targetYear}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setTargetScaleType('5x2')}
                className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                  targetScaleType === '5x2'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-slate-900">Escala 5x2</div>
                  <div className="text-[10px] text-slate-500">5 trab. x 2 folgas semanais</div>
                </div>
                {targetScaleType === '5x2' && <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />}
              </button>

              <button
                type="button"
                onClick={() => setTargetScaleType('5x1')}
                className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                  targetScaleType === '5x1'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-slate-900">Escala 5x1</div>
                  <div className="text-[10px] text-slate-500">5 trab. x 1 folga</div>
                </div>
                {targetScaleType === '5x1' && <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />}
              </button>

              <button
                type="button"
                onClick={() => setTargetScaleType('4x1')}
                className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                  targetScaleType === '4x1'
                    ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div>
                  <div className="font-bold text-xs text-slate-900">Escala 4x1</div>
                  <div className="text-[10px] text-slate-500">4 trab. x 1 DF (+ FV manual)</div>
                </div>
                {targetScaleType === '4x1' && <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />}
              </button>
            </div>

            {targetScaleType === '4x1' && (
              <div className="mt-2.5 p-2.5 bg-sky-50 border border-sky-200 rounded-xl text-[11px] text-sky-900 leading-snug">
                <strong>Escala 4x1 (DF + FV):</strong> Gera o Descanso Fixo (DF) a cada 5 dias (máx. 4 dias seguidos). Após gerar, clique nas células desejadas na tabela e selecione <strong>Folga Variável (FV)</strong> para lançar as folgas variáveis manualmente.
              </div>
            )}

            {/* Sub-opção exclusiva para Escala 5x2: Consecutivas vs Intercaladas */}
            {targetScaleType === '5x2' && (
              <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <span>🔄 Formato das Folgas 5x2</span>
                  </span>
                  <span className="text-[10px] font-semibold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded">
                    {offDayStyle === 'interleaved' ? 'Intercaladas (3x1 + 2x1)' : 'Consecutivas (2 juntas)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOffDayStyle('consecutive')}
                    className={`p-2.5 rounded-lg border text-left transition flex items-start justify-between ${
                      offDayStyle === 'consecutive'
                        ? 'border-blue-600 bg-white ring-2 ring-blue-500/20 shadow-xs'
                        : 'border-slate-200 bg-white/70 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900">Folgas Consecutivas</div>
                      <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                        2 folgas juntas por semana (ex: Seg e Ter, Sáb e Dom).
                      </div>
                    </div>
                    {offDayStyle === 'consecutive' && (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setOffDayStyle('interleaved')}
                    className={`p-2.5 rounded-lg border text-left transition flex items-start justify-between ${
                      offDayStyle === 'interleaved'
                        ? 'border-indigo-600 bg-white ring-2 ring-indigo-500/20 shadow-xs'
                        : 'border-slate-200 bg-white/70 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-indigo-950 flex items-center gap-1">
                        <span>Folgas Intercaladas</span>
                        <span className="text-[9px] bg-indigo-100 text-indigo-700 px-1 py-0.2 rounded font-bold">Novo</span>
                      </div>
                      <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                        Folgas separadas na semana (ex: Qua e Dom / 3x1 + 2x1 corrida). Máx. 3 dias seguidos.
                      </div>
                    </div>
                    {offDayStyle === 'interleaved' && (
                      <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                    )}
                  </button>
                </div>
              </div>
            )}


          </div>

          {/* 3. Escolha do Modo: Nova ou Continuidade */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
              Como deseja calcular as folgas?
            </label>

            <div className="space-y-3">
              {/* Opção: Continuidade */}
              <div
                onClick={() => setMode('continuidade')}
                className={`p-4 rounded-xl border transition cursor-pointer flex items-start gap-3.5 ${
                  mode === 'continuidade'
                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    mode === 'continuidade' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Repeat className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900 block">
                      Continuidade do Mês Anterior
                    </span>
                    {hasPreviousMonthData ? (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Base: {previousMonthLabel}
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-slate-400">
                        (Sem escala salva anterior)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Mantém a rotação da escala sem interrupção. O dia 01 de {selectedMonthName} continua exatamente de onde parou o último dia do mês anterior.
                  </p>
                </div>
              </div>

              {/* Opção: Escala Nova */}
              <div
                onClick={() => setMode('nova')}
                className={`p-4 rounded-xl border transition cursor-pointer flex items-start gap-3.5 ${
                  mode === 'nova'
                    ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    mode === 'nova' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="flex-1">
                  <span className="font-bold text-xs text-slate-900 block">
                    Gerar Escala Nova Automática
                  </span>
                  <p className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                    Inicia um ciclo novo a partir do dia 01 de {selectedMonthName}, distribuindo as equipes com a rotação contínua ideal.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Folga Compensatória */}
          <div className="pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2.5">
              Folga Compensatória
            </label>
            <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl space-y-2.5">
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 hover:text-blue-600 transition">
                  <input
                    type="radio"
                    name="compensatorySunday"
                    value="auto"
                    checked={compensatorySunday === 'auto'}
                    onChange={() => setCompensatorySunday('auto')}
                    className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Automática</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 hover:text-blue-600 transition">
                  <input
                    type="radio"
                    name="compensatorySunday"
                    value="manual"
                    checked={compensatorySunday === 'manual'}
                    onChange={() => setCompensatorySunday('manual')}
                    className="w-4 h-4 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Manual</span>
                </label>
              </div>

              {compensatorySunday === 'auto' && (
                <label className="flex items-start gap-2 pt-2 border-t border-slate-200/80 cursor-pointer text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={femaleBiweeklySunday}
                    onChange={(e) => setFemaleBiweeklySunday(e.target.checked)}
                    className="mt-0.5 w-3.5 h-3.5 rounded text-pink-600 focus:ring-pink-500"
                  />
                  <span>
                    <strong className="text-slate-900">Ajustar domingos quinzenais p/ colaboradoras (Art. 386 CLT)</strong>
                    <span className="block text-[10px] text-slate-500">
                      {femaleCount > 0
                        ? `Opcional (${femaleCount} identificada(s)): troca dias da colaboradora em relação à equipe para evitar 2 domingos seguidos trabalhados.`
                        : 'Opcional: quando ativado, altera dias individuais da colaboradora para evitar 2 domingos seguidos trabalhados.'}
                    </span>
                  </span>
                </label>
              )}
            </div>
          </div>

          </div>

          {/* Footer Buttons */}
          <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="text-xs font-semibold text-slate-600 hover:text-slate-800 px-4 py-2 rounded-lg hover:bg-slate-100 transition"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-5 py-2.5 rounded-xl shadow-xs transition active:scale-98"
            >
              <Wand2 className="w-4 h-4" />
              <span>Gerar Folgas para {selectedMonthName}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
