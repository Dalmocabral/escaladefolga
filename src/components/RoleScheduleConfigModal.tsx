import React, { useState, useEffect } from 'react';
import type { CategoryScheduleSettings, ScaleType, OffDayStyle } from '../types';
import { TEAMS } from '../utils/teams';
import { X, Settings, Users, Check } from 'lucide-react';

interface RoleScheduleConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  roleName: string;
  totalEmployees: number;
  currentSettings: CategoryScheduleSettings;
  onSave: (settings: CategoryScheduleSettings) => void;
}

export const RoleScheduleConfigModal: React.FC<RoleScheduleConfigModalProps> = ({
  isOpen,
  onClose,
  roleName,
  totalEmployees,
  currentSettings,
  onSave,
}) => {
  const [scaleType, setScaleType] = useState<ScaleType>(currentSettings.scaleType);
  const [numTeams, setNumTeams] = useState<number>(currentSettings.numTeams);
  const [rotationMode, setRotationMode] = useState<'fixed' | 'weekly_rotation'>(
    currentSettings.rotationMode || 'weekly_rotation'
  );
  const [offDayStyle, setOffDayStyle] = useState<OffDayStyle>(
    currentSettings.offDayStyle || 'consecutive'
  );
  const [offDayMode, setOffDayMode] = useState<'auto' | 'manual'>(
    currentSettings.offDayMode || 'auto'
  );
  const [customTeamOffDays, setCustomTeamOffDays] = useState<Record<number, number>>(
    currentSettings.customTeamOffDays || {
      0: 1,
      1: 2,
      2: 3,
      3: 4,
      4: 5,
      5: 6,
      6: 7,
    }
  );

  useEffect(() => {
    if (isOpen) {
      setScaleType(currentSettings.scaleType);
      setNumTeams(currentSettings.numTeams);
      setRotationMode(currentSettings.rotationMode || (currentSettings.numTeams === 7 ? 'weekly_rotation' : 'weekly_rotation'));
      setOffDayStyle(currentSettings.offDayStyle || 'consecutive');
      setOffDayMode(currentSettings.offDayMode || 'auto');
      if (currentSettings.customTeamOffDays) {
        setCustomTeamOffDays(currentSettings.customTeamOffDays);
      }
    }
  }, [isOpen, currentSettings]);

  if (!isOpen) return null;

  // Calculate live preview of team distribution
  const baseSize = Math.floor(totalEmployees / numTeams);
  const remainder = totalEmployees % numTeams;

  const preview = Array.from({ length: numTeams }, (_, i) => {
    const extra = i >= (numTeams - remainder) ? 1 : 0;
    return {
      team: TEAMS[i],
      count: totalEmployees === 0 ? 0 : baseSize + extra,
    };
  });

  const handleCustomDayChange = (teamId: number, day: number) => {
    setCustomTeamOffDays((prev) => ({
      ...prev,
      [teamId]: day,
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveOffDayMode =
      scaleType === '5x2' && offDayStyle === 'interleaved' ? 'auto' : offDayMode;
    onSave({
      scaleType,
      numTeams,
      offDayMode: effectiveOffDayMode,
      customTeamOffDays: effectiveOffDayMode === 'manual' ? customTeamOffDays : undefined,
      rotationMode: scaleType === '5x2' ? rotationMode : undefined,
      offDayStyle: scaleType === '5x2' ? offDayStyle : undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-blue-600" />
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Configuração da Escala — {roleName}
              </h3>
              <p className="text-xs text-slate-500">Defina o modelo de trabalho e divisão de equipes</p>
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
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
          {/* 1. Tipo de Escala */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
              Regime de Escala da Categoria
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {[
                { id: '4x1', label: '4x1', desc: '4 trab. / 1 DF' },
                { id: '5x1', label: '5x1', desc: '5 trab. / 1 folga' },
                { id: '5x2', label: '5x2', desc: '5 trab. / 2 folgas' },
                { id: '6x1', label: '6x1', desc: '6 trab. / 1 folga' },
                { id: '12x36', label: '12x36', desc: '12h / 36h' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    const newScale = item.id as ScaleType;
                    setScaleType(newScale);
                    if (newScale === '5x2') {
                      setNumTeams(7);
                      setRotationMode('weekly_rotation');
                    } else if (newScale === '4x1') {
                      setNumTeams(5);
                    }
                  }}
                  className={`p-3 rounded-xl border text-left transition ${
                    scaleType === item.id
                      ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <span className="font-bold text-xs text-slate-900 block">{item.label}</span>
                  <span className="text-[10px] text-slate-500 block mt-0.5">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 2. Quantidade de Equipes / Turmas */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Divisão em Equipes (Turmas de Cores)
              </label>
              <span className="text-xs font-semibold text-blue-600">
                {numTeams} equipes
              </span>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[2, 3, 4, 5, 6, 7].map((count) => {
                const isIdeal5x2 = scaleType === '5x2' && count === 7;
                const isIdeal4x1 = scaleType === '4x1' && count === 5;
                const isIdeal = isIdeal5x2 || isIdeal4x1;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      setNumTeams(count);
                      if (scaleType === '5x2' && count === 7) {
                        setRotationMode('weekly_rotation');
                      }
                    }}
                    className={`flex-1 min-w-[55px] py-2 px-1 text-xs font-bold rounded-xl border transition relative ${
                      numTeams === count
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : isIdeal
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>{count} Eq.</span>
                    {isIdeal && (
                      <span className={`block text-[9px] font-semibold ${numTeams === count ? 'text-blue-100' : 'text-emerald-700'}`}>
                        {isIdeal5x2 ? '★ Ideal 5x2' : '★ Ideal 4x1'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {scaleType === '5x2' && numTeams < 7 && (
              <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <span className="text-base leading-none">💡</span>
                <div>
                  <strong>Dica para Escala 5x2:</strong> Como o ciclo da 5x2 é semanal (7 dias), utilizar <strong>7 equipes</strong> garante que exatamente 2 equipes folguem e 5 trabalhem em todos os dias (segunda a domingo), mantendo o efetivo diário perfeitamente equilibrado para qualquer quantidade de colaboradores (ex: 9, 10, 19, 20, 25 ou 40).
                </div>
              </div>
            )}

            {scaleType === '4x1' && numTeams !== 5 && (
              <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
                <span className="text-base leading-none">💡</span>
                <div>
                  <strong>Dica para Escala 4x1 (DF + FV):</strong> Como o ciclo 4x1 é de 5 dias (4 trabalhados + 1 Descanso Fixo), utilizar <strong>5 equipes</strong> mantém exatamente 1 equipe de DF por dia, estabilizando o efetivo diário e garantindo máximo de 4 dias seguidos de trabalho.
                </div>
              </div>
            )}

            {/* Live Distribution Preview */}
            <div className="mt-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-2 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-500" />
                Distribuição Automática ({totalEmployees} colaboradores):
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                {preview.map(({ team, count }) => (
                  <div
                    key={team.id}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 text-center shadow-2xs"
                  >
                    <span className="text-[9px] font-bold text-slate-500 block truncate">
                      {team.name}
                    </span>
                    <span className="text-xs font-extrabold text-slate-900">
                      {count} <span className="text-[9px] font-normal text-slate-400">colab.</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Opção Específica para Escala 5x2: Modelo A (Escala Corrida) vs Fixa */}
          {scaleType === '5x2' && (
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  Comportamento da Escala 5x2
                </label>
                <span className="text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200">
                  {rotationMode === 'weekly_rotation' ? '🔄 Modelo A: Rotação Semanal' : '📌 Escala Fixa'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRotationMode('weekly_rotation')}
                  className={`p-3 rounded-xl border text-left transition ${
                    rotationMode === 'weekly_rotation'
                      ? 'border-indigo-600 bg-indigo-50/80 text-indigo-950 ring-2 ring-indigo-500/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                    <span>🔄 Modelo A (Escala Corrida)</span>
                  </div>
                  <div className="text-[10px] text-slate-600 mt-1 leading-tight font-medium">
                    As equipes mudam o par de folgas a cada semana. {numTeams === 7
                      ? 'Com 7 equipes, 2 folgam e 5 trabalham todos os dias; todas percorrem os pares em 7 semanas.'
                      : 'Com menos de 7 equipes, as folgas também giram, mas a cobertura diária varia. 7 equipes dão o balanceamento mais regular.'} Ninguém passa de 6 dias trabalhados seguidos.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setRotationMode('fixed')}
                  className={`p-3 rounded-xl border text-left transition ${
                    rotationMode === 'fixed'
                      ? 'border-blue-600 bg-blue-50/80 text-blue-950 ring-2 ring-blue-500/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <span>📌 Escala Fixa</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 leading-tight">
                    Mantém o mesmo par de dias da semana para cada equipe em todos os meses.
                  </div>
                </button>
              </div>

              {/* Formato das Folgas: Consecutivas vs Intercaladas */}
              <div className="mt-3 pt-3 border-t border-slate-200/60">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                    Formato de Folgas na Semana
                  </label>
                  <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {offDayStyle === 'interleaved' ? '🔀 Intercaladas (3x1 + 2x1)' : '👥 Consecutivas (2 juntas)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOffDayStyle('consecutive')}
                    className={`p-3 rounded-xl border text-left transition ${
                      offDayStyle === 'consecutive'
                        ? 'border-blue-600 bg-blue-50/80 text-blue-950 ring-2 ring-blue-500/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <span>👥 Folgas Consecutivas</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1 leading-tight">
                      2 folgas seguidas por semana (ex: Seg e Ter, Sáb e Dom).
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setOffDayStyle('interleaved')}
                    className={`p-3 rounded-xl border text-left transition ${
                      offDayStyle === 'interleaved'
                        ? 'border-indigo-600 bg-indigo-50/80 text-indigo-950 ring-2 ring-indigo-500/20'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold text-indigo-950 flex items-center gap-1.5">
                      <span>🔀 Folgas Intercaladas</span>
                    </div>
                    <div className="text-[10px] text-slate-600 mt-1 leading-tight font-medium">
                      2 folgas separadas (ex: Qua e Dom). Máximo de 3 dias seguidos no modo fixo e 4 na rotação semanal.
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. Modo de Definição das Folgas (Automático ou Manual) */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Definição das Folgas das Equipes
              </label>
              <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                {offDayMode === 'manual' && !(scaleType === '5x2' && offDayStyle === 'interleaved')
                  ? '✏️ Modo Manual Ativo'
                  : '🔄 Modo Automático'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-3">
              <button
                type="button"
                onClick={() => setOffDayMode('auto')}
                className={`p-2.5 rounded-xl border text-left transition ${
                  offDayMode === 'auto'
                    ? 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-500/20 font-bold'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold">🔄 Automático</div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Folgas contínuas e balanceadas
                </div>
              </button>

              <button
                type="button"
                onClick={() => setOffDayMode('manual')}
                disabled={scaleType === '5x2' && offDayStyle === 'interleaved'}
                className={`p-2.5 rounded-xl border text-left transition ${
                  offDayMode === 'manual' && !(scaleType === '5x2' && offDayStyle === 'interleaved')
                    ? 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-500/20 font-bold'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold">✏️ Manual por Equipe</div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Você escolhe o dia de cada equipe
                </div>
              </button>
            </div>

            {/* Painel de Configuração Manual por Equipe */}
            {offDayMode === 'manual' && scaleType === '5x2' && offDayStyle === 'interleaved' && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-900">
                Folgas intercaladas usam o padrão automático. Para personalizar dias por equipe, escolha folgas consecutivas.
              </p>
            )}

            {offDayMode === 'manual' && !(scaleType === '5x2' && offDayStyle === 'interleaved') && (
              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2.5 animate-in fade-in duration-150">
                <span className="text-[11px] font-bold text-amber-900 block">
                  Escolha o 1º dia de folga no mês de cada equipe:
                </span>
                <div className="space-y-1.5">
                  {preview.map(({ team }) => {
                    const currentVal = customTeamOffDays[team.id] ?? (team.id + 1);
                    return (
                      <div
                        key={team.id}
                        className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-2xs text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: team.dotColor }}
                          />
                          <span className="font-bold text-slate-800">{team.name}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-500">1º Dia de Folga:</span>
                          <select
                            value={Math.min(currentVal, scaleType === '4x1' ? 5 : 7)}
                            onChange={(e) =>
                              handleCustomDayChange(team.id, Number(e.target.value))
                            }
                            className="bg-slate-50 border border-slate-300 text-xs font-bold text-slate-800 rounded-lg px-2 py-1 focus:bg-white focus:ring-2 focus:ring-blue-500"
                          >
                            {(scaleType === '4x1' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6, 7]).map((d) => (
                              <option key={d} value={d}>
                                Dia {String(d).padStart(2, '0')}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-amber-800 leading-tight">
                  {scaleType === '5x2'
                    ? '💡 Modo manual: a equipe folga o Dia X e X+1 a cada 7 datas; isso substitui o rodízio semanal. Use o modo automático para folgas rotativas.'
                    : '💡 As folgas da equipe se repetirão a cada ciclo com base no primeiro dia escolhido.'}
                </p>
              </div>
            )}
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
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-xs transition"
            >
              <Check className="w-4 h-4" />
              <span>Salvar Configurações</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
