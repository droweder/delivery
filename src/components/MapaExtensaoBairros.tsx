import React, { useEffect, useMemo, useState } from 'react';
import { GeoJSON, MapContainer, Rectangle, TileLayer, useMap } from 'react-leaflet';
import type { LatLngBoundsExpression } from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface AreaMapa {
  nome: string;
  sul: number;
  norte: number;
  oeste: number;
  leste: number;
  poligono?: { type: string; coordinates: unknown };
}

interface Props {
  cidade: string;
  estado: string;
  nomeAtual: string;
  outrosNomes: string[];
}

function limitesValidos(area: Pick<AreaMapa, 'sul' | 'norte' | 'oeste' | 'leste'>) {
  return [area.sul, area.norte, area.oeste, area.leste].every((valor) => Number.isFinite(valor));
}

function retangulo(area: AreaMapa): LatLngBoundsExpression {
  return [
    [area.sul, area.oeste],
    [area.norte, area.leste],
  ];
}

function Enquadrar({ areas, cidade }: { areas: AreaMapa[]; cidade: AreaMapa | null }) {
  const map = useMap();
  const chave = areas.map((area) => area.nome).join('|') + (cidade ? cidade.nome : '');

  useEffect(() => {
    const timer = window.setTimeout(() => map.invalidateSize(), 180);
    const foco = areas.length > 0 ? areas : cidade ? [cidade] : [];
    const validas = foco.filter(limitesValidos);
    if (validas.length > 0) {
      const sul = Math.min(...validas.map((a) => a.sul));
      const norte = Math.max(...validas.map((a) => a.norte));
      const oeste = Math.min(...validas.map((a) => a.oeste));
      const leste = Math.max(...validas.map((a) => a.leste));
      map.fitBounds(
        [
          [sul, oeste],
          [norte, leste],
        ],
        { padding: [18, 18], maxZoom: 14 }
      );
    }
    return () => window.clearTimeout(timer);
  }, [chave, cidade, map]);

  return null;
}

async function buscarArea(consulta: string): Promise<AreaMapa | null> {
  const resposta = await fetch(`/api/geocode/area?q=${encodeURIComponent(consulta)}`);
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok || !dados?.sucesso) return null;
  const area: AreaMapa = {
    nome: consulta,
    sul: Number(dados.sul),
    norte: Number(dados.norte),
    oeste: Number(dados.oeste),
    leste: Number(dados.leste),
    poligono: dados.poligono,
  };
  return limitesValidos(area) ? area : null;
}

export const MapaExtensaoBairros: React.FC<Props> = ({ cidade, estado, nomeAtual, outrosNomes }) => {
  const [areaCidade, setAreaCidade] = useState<AreaMapa | null>(null);
  const [areas, setAreas] = useState<AreaMapa[]>([]);
  const [buscando, setBuscando] = useState(false);
  const localidade = `${cidade || 'São Paulo'}, ${estado || 'SP'}, Brasil`;
  const nomeLimpo = nomeAtual.trim();

  useEffect(() => {
    let ativo = true;
    buscarArea(localidade).then((area) => {
      if (ativo) setAreaCidade(area);
    });
    return () => {
      ativo = false;
    };
  }, [localidade]);

  useEffect(() => {
    let ativo = true;
    const nomes = [...new Set([nomeLimpo, ...outrosNomes.map((nome) => nome.trim())].filter((nome) => nome.length >= 3))];
    if (nomes.length === 0) {
      setAreas([]);
      return;
    }
    setBuscando(true);
    setAreas([]);
    let pendentes = nomes.length;
    nomes.forEach((nome) => {
      buscarArea(`${nome}, ${localidade}`)
        .then((area) => {
          if (!ativo || !area) return;
          setAreas((anteriores) => [
            ...anteriores.filter((item) => item.nome.toLowerCase() !== nome.toLowerCase()),
            { ...area, nome },
          ]);
        })
        .finally(() => {
          pendentes -= 1;
          if (ativo && pendentes <= 0) setBuscando(false);
        });
    });
    return () => {
      ativo = false;
    };
  }, [localidade, nomeLimpo, outrosNomes.join('|')]);

  const destaque = useMemo(
    () => areas.find((area) => area.nome.toLowerCase() === nomeLimpo.toLowerCase()) || null,
    [areas, nomeLimpo]
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <p className="font-bold text-slate-700 dark:text-slate-300">Mapa da cidade</p>
        {buscando && <span className="text-[10px] text-blue-600">Localizando bairros...</span>}
      </div>
      <div className="h-64 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 relative z-0">
        <MapContainer
          center={[-23.55052, -46.633308]}
          zoom={11}
          style={{ height: '100%', width: '100%' }}
          attributionControl={false}
        >
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <Enquadrar areas={areas} cidade={areaCidade} />
          {areaCidade && limitesValidos(areaCidade) && (
            <Rectangle bounds={retangulo(areaCidade)} pathOptions={{ color: '#94a3b8', weight: 1, fillOpacity: 0.04 }} />
          )}
          {areas.map((area) => {
            const atual = area.nome.toLowerCase() === nomeLimpo.toLowerCase();
            const cor = atual ? '#d97706' : '#2563eb';
            if (area.poligono) {
              return (
                <GeoJSON
                  key={`${area.nome}-${atual ? 'atual' : 'outro'}`}
                  data={area.poligono as GeoJSON.GeoJsonObject}
                  style={{ color: cor, weight: atual ? 3 : 1.5, fillColor: cor, fillOpacity: atual ? 0.28 : 0.12 }}
                />
              );
            }
            return (
              <Rectangle
                key={area.nome}
                bounds={retangulo(area)}
                pathOptions={{ color: cor, weight: atual ? 3 : 1.5, fillColor: cor, fillOpacity: atual ? 0.28 : 0.12 }}
              />
            );
          })}
        </MapContainer>
      </div>
      <p className="text-[10px] text-slate-500">
        {destaque
          ? `${destaque.nome} em destaque. Os demais contornos são os bairros já cadastrados.`
          : nomeLimpo
            ? 'O contorno aparece quando o bairro é localizado na cidade.'
            : 'Informe o nome para ver a extensão do bairro sobre a cidade.'}
      </p>
    </div>
  );
};
