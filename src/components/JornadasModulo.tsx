import React, { useState } from 'react';
import { Colaborador, Entregador, TurnoEntregador, Usuario, Veiculo } from '../types';
import { AbaHistoricoJornadas } from './AbaHistoricoJornadas';
import { AberturaTurnoModal } from './AberturaTurnoModal';
import { TopBarActions } from './TopBarPortal';
import { PlayCircle } from 'lucide-react';

interface Props {
  turnos: TurnoEntregador[];
  entregadores: Entregador[];
  veiculos?: Veiculo[];
  colaboradores?: Colaborador[];
  usuarios?: Usuario[];
  onTurnoIniciado?: (turno: TurnoEntregador) => void;
  onIrParaAcerto?: () => void;
}

export const JornadasModulo: React.FC<Props> = ({
  turnos,
  entregadores,
  veiculos = [],
  colaboradores = [],
  usuarios = [],
  onTurnoIniciado,
  onIrParaAcerto,
}) => {
  const [modalAberturaTurno, setModalAberturaTurno] = useState(false);

  return (
    <div className="space-y-4 animate-fade-in">
      <TopBarActions>
        <button
          type="button"
          onClick={() => setModalAberturaTurno(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-all shadow-xs active:scale-95 shrink-0 cursor-pointer"
        >
          <PlayCircle className="w-3.5 h-3.5" />
          <span>Iniciar Turno</span>
        </button>
      </TopBarActions>

      <AbaHistoricoJornadas
        turnos={turnos}
        onAbrirTurno={() => setModalAberturaTurno(true)}
        onIrParaAcerto={() => onIrParaAcerto?.()}
      />

      <AberturaTurnoModal
        isOpen={modalAberturaTurno}
        onClose={() => setModalAberturaTurno(false)}
        entregadores={entregadores}
        veiculos={veiculos}
        turnos={turnos}
        colaboradores={colaboradores}
        usuarios={usuarios}
        onTurnoIniciado={(t) => {
          onTurnoIniciado?.(t);
          setModalAberturaTurno(false);
        }}
      />
    </div>
  );
};
