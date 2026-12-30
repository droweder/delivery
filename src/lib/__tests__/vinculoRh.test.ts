import test from 'node:test';
import assert from 'node:assert/strict';
import {
  avaliarAptidaoRhEntregador,
  colaboradorAtuaComoEntregador,
  dataHojeLocalIso,
  ehCargoDeEntrega,
  encontrarColaboradorDoEntregador,
  nomeSemComplementoParenteses,
} from '../vinculoRh.ts';
import type { Colaborador, Entregador, Veiculo } from '../../types.ts';

function futuroIso(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test('ehCargoDeEntrega e colaboradorAtuaComoEntregador respeitam flag explicita e cargo', () => {
  assert.equal(ehCargoDeEntrega('Entregador de Rota'), true);
  assert.equal(ehCargoDeEntrega('Motorista Truck'), true);
  assert.equal(ehCargoDeEntrega('Atendente PDV'), false);

  assert.equal(colaboradorAtuaComoEntregador({ cargo: 'Atendente PDV', atuaComoEntregador: true }), true);
  assert.equal(colaboradorAtuaComoEntregador({ cargo: 'Entregador de Rota', atuaComoEntregador: false }), false);
  assert.equal(colaboradorAtuaComoEntregador({ cargo: 'Entregador de Rota' }), true);
});

test('nomeSemComplementoParenteses remove sufixo operacional preservando acentos', () => {
  assert.equal(nomeSemComplementoParenteses('Lucas Gabriel (Moto 02)'), 'Lucas Gabriel');
  assert.equal(nomeSemComplementoParenteses('João da Silva'), 'João da Silva');
});

test('avaliarAptidaoRhEntregador bloqueia entregador sem vinculo no RH', () => {
  const ent: Entregador = {
    id: 'e2',
    nome: 'Lucas Gabriel (Moto 02)',
    telefone: '(11) 99200-2222',
    veiculo: 'Moto 02',
    placa: 'XYZ-9999',
    status: 'DISPONIVEL',
    pedidosAtivosCount: 0,
    bateriaNivel: 100,
    ultimaSincronizacao: new Date().toISOString(),
    totalEntregasHoje: 0,
  };

  const res = avaliarAptidaoRhEntregador({
    ent,
    colaboradores: [],
    usuarios: [],
    exigirCnh: false,
  });

  assert.equal(res.apto, false);
  assert.equal(res.codigo, 'SEM_RH');
  assert.equal(res.resumoCurto, 'Sem RH');
});

test('avaliarAptidaoRhEntregador bloqueia colaborador inativo, demitido ou com CNH vencida/incompativel', () => {
  const colab: Colaborador = {
    id: 'c1',
    nome: 'Marcos Vinicius',
    telefone: '(11) 99100-1111',
    cargo: 'Entregador de Rota',
    atuaComoEntregador: true,
    cnh: '12345678900',
    categoriaCnh: 'A',
    validadeCnh: futuroIso(60),
    status: 'ATIVO',
  };
  const ent: Entregador = {
    id: 'e1',
    colaboradorId: 'c1',
    nome: 'Marcos Vinicius',
    telefone: '(11) 99100-1111',
    veiculo: 'Honda Fan',
    placa: 'ABC-1234',
    status: 'DISPONIVEL',
    pedidosAtivosCount: 0,
    bateriaNivel: 100,
    ultimaSincronizacao: new Date().toISOString(),
    totalEntregasHoje: 0,
  };
  const moto: Pick<Veiculo, 'tipo' | 'modelo' | 'placa'> = {
    tipo: 'MOTO',
    modelo: 'Honda Fan 160',
    placa: 'ABC-1234',
  };
  const carro: Pick<Veiculo, 'tipo' | 'modelo' | 'placa'> = {
    tipo: 'CARRO',
    modelo: 'Fiat Fiorino',
    placa: 'GHI-3A45',
  };

  // Apto para moto com Cat A valida
  assert.equal(
    avaliarAptidaoRhEntregador({ ent, colaboradores: [colab], veiculo: moto }).apto,
    true
  );

  // Bloqueia carro quando Cat apenas A
  const resCat = avaliarAptidaoRhEntregador({ ent, colaboradores: [colab], veiculo: carro });
  assert.equal(resCat.apto, false);
  assert.equal(resCat.codigo, 'CNH_CATEGORIA');

  // Bloqueia colaborador INATIVO
  const resInativo = avaliarAptidaoRhEntregador({
    ent,
    colaboradores: [{ ...colab, status: 'INATIVO' }],
    veiculo: moto,
  });
  assert.equal(resInativo.apto, false);
  assert.equal(resInativo.codigo, 'RH_INATIVO');

  // Bloqueia colaborador com demissao hoje ou passada
  const resDemitido = avaliarAptidaoRhEntregador({
    ent,
    colaboradores: [{ ...colab, dataDemissao: dataHojeLocalIso() }],
    veiculo: moto,
  });
  assert.equal(resDemitido.apto, false);
  assert.equal(resDemitido.codigo, 'DEMITIDO');

  // Bloqueia CNH vencida
  const resCnhVencida = avaliarAptidaoRhEntregador({
    ent,
    colaboradores: [{ ...colab, validadeCnh: futuroIso(-1) }],
    veiculo: moto,
  });
  assert.equal(resCnhVencida.apto, false);
  assert.equal(resCnhVencida.codigo, 'CNH_VENCIDA');
});

test('encontrarColaboradorDoEntregador prioriza colaboradorId da mesma empresa', () => {
  const ent: Entregador = {
    id: 'e1',
    empresaId: 'emp1',
    colaboradorId: 'c1',
    nome: 'Apelido Qualquer',
    telefone: '000',
    veiculo: 'Moto',
    placa: 'AAA-0000',
    status: 'DISPONIVEL',
    pedidosAtivosCount: 0,
    bateriaNivel: 100,
    ultimaSincronizacao: new Date().toISOString(),
    totalEntregasHoje: 0,
  };
  const colab: Colaborador = {
    id: 'c1',
    empresaId: 'emp1',
    nome: 'Nome Completo Oficial',
    telefone: '111',
    cargo: 'Entregador',
    status: 'ATIVO',
  };
  assert.equal(encontrarColaboradorDoEntregador(ent, [colab])?.id, 'c1');
});
