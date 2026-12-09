/// <reference types="vite/client" />
import React, { useState, useEffect, useRef } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker } from '@vis.gl/react-google-maps';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { geocodeAddress } from '../lib/geocode';
import { AlertTriangle, MapPin, RefreshCw } from 'lucide-react';

// Fix Leaflet marker icon issue
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import iconUrl from 'leaflet/dist/images/marker-icon.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl,
  iconUrl,
  shadowUrl,
});

function coordenada(valor: number, fallback: number) {
  const numero = Number(valor);
  return Number.isFinite(numero) && numero !== 0 ? numero : fallback;
}

class MapaComFallback extends React.Component<
  { children: React.ReactNode; onFalhar: () => void },
  { falhou: boolean }
> {
  declare props: Readonly<{ children: React.ReactNode; onFalhar: () => void }>;
  declare state: { falhou: boolean };

  constructor(props: { children: React.ReactNode; onFalhar: () => void }) {
    super(props);
    this.state = { falhou: false };
  }

  static getDerivedStateFromError() {
    return { falhou: true };
  }

  componentDidCatch() {
    this.props.onFalhar();
  }

  render() {
    if (this.state.falhou) return null;
    return this.props.children;
  }
}

interface LocationPickerMapProps {
  enderecoCompleto?: string;
  lat: number;
  lng: number;
  onChangeLocation: (lat: number, lng: number) => void;
}

function LeafletMapEvents({
  markerPosition,
  setMarkerPosition,
  onChangeLocation,
}: {
  markerPosition: { lat: number; lng: number };
  setMarkerPosition: (pos: { lat: number; lng: number }) => void;
  onChangeLocation: (lat: number, lng: number) => void;
}) {
  const map = useMapEvents({
    click(e) {
      const { lat, lng } = e.latlng;
      setMarkerPosition({ lat, lng });
      onChangeLocation(lat, lng);
    },
  });

  useEffect(() => {
    map.setView(markerPosition, map.getZoom());
  }, [markerPosition, map]);

  return (
    <Marker
      position={markerPosition}
      draggable={true}
      eventHandlers={{
        dragend: (e) => {
          const marker = e.target;
          const position = marker.getLatLng();
          setMarkerPosition({ lat: position.lat, lng: position.lng });
          onChangeLocation(position.lat, position.lng);
        },
      }}
    />
  );
}

export function LocationPickerMap({ enderecoCompleto, lat, lng, onChangeLocation }: LocationPickerMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const latInicial = coordenada(lat, -23.55052);
  const lngInicial = coordenada(lng, -46.633308);
  const [markerPosition, setMarkerPosition] = useState({ lat: latInicial, lng: lngInicial });
  const [mapCenter, setMapCenter] = useState({ lat: latInicial, lng: lngInicial });
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [mapaIndisponivel, setMapaIndisponivel] = useState(false);
  const lastGeocodedAddress = useRef('');
  const onChangeRef = useRef(onChangeLocation);
  onChangeRef.current = onChangeLocation;

  // Update center when props change
  useEffect(() => {
    const latNova = coordenada(lat, markerPosition.lat);
    const lngNova = coordenada(lng, markerPosition.lng);
    if (latNova !== markerPosition.lat || lngNova !== markerPosition.lng) {
      setMarkerPosition({ lat: latNova, lng: lngNova });
      setMapCenter({ lat: latNova, lng: lngNova });
    }
  }, [lat, lng]);

  useEffect(() => {
    async function updateFromAddress() {
      if (enderecoCompleto && enderecoCompleto.length > 5 && enderecoCompleto !== lastGeocodedAddress.current) {
        lastGeocodedAddress.current = enderecoCompleto;
        setIsGeocoding(true);
        try {
          const result = await geocodeAddress(enderecoCompleto);
          if (result && Number.isFinite(result.lat) && Number.isFinite(result.lng)) {
            setMarkerPosition(result);
            setMapCenter(result);
            onChangeRef.current(result.lat, result.lng);
          }
        } finally {
          setIsGeocoding(false);
        }
      }
    }
    
    // Debounce the geocode request
    const timeoutId = setTimeout(() => {
      updateFromAddress();
    }, 1200);
    
    return () => clearTimeout(timeoutId);
  }, [enderecoCompleto]);

  const handleManualCoordChange = (newLat: number, newLng: number) => {
    setMarkerPosition({ lat: newLat, lng: newLng });
    setMapCenter({ lat: newLat, lng: newLng });
    onChangeLocation(newLat, newLng);
  };

  const handleUsarMeuGps = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleManualCoordChange(pos.coords.latitude, pos.coords.longitude);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Se estiver rodando no Cloud Run (preview do AI Studio) e a chave não foi autorizada pra isso, pular o Google Maps
  const isPreview = typeof window !== 'undefined' && window.location.hostname.includes('run.app');

  if (!apiKey || isPreview || mapaIndisponivel) {
    return (
      <div className="w-full bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-3 text-slate-700 dark:text-slate-300 text-xs">
        <div>
          <div className="flex items-center justify-between font-bold text-amber-700 dark:text-amber-400 mb-1">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Google Maps Indisponível</span>
            </div>
            {isGeocoding && (
              <span className="text-[10px] flex items-center gap-1 text-blue-600 dark:text-blue-400 font-normal">
                <RefreshCw className="w-3 h-3 animate-spin" /> Buscando endereço...
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            A conexão com a API do Google Maps está indisponível no momento. Use o mapa abaixo para tocar ou arrastar o pino e definir a localização exata do cliente.
          </p>
        </div>

        {/* Mapa Interativo Fallback (OpenStreetMap via Leaflet) */}
        <div className="w-full h-48 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 relative bg-slate-100 dark:bg-slate-800 z-0">
          <MapContainer
            center={markerPosition}
            zoom={16}
            style={{ height: '100%', width: '100%' }}
            attributionControl={false}
          >
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <LeafletMapEvents
              markerPosition={markerPosition}
              setMarkerPosition={setMarkerPosition}
              onChangeLocation={onChangeLocation}
            />
          </MapContainer>
        </div>

        {/* Coordenadas Manuais Fallback */}
        <div className="bg-white dark:bg-slate-800 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-200 gap-2 flex-wrap">
            <span className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-blue-500" />
              Coordenadas Selecionadas:
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] text-slate-500">
                {markerPosition.lat.toFixed(5)}, {markerPosition.lng.toFixed(5)}
              </span>
              {typeof navigator !== 'undefined' && 'geolocation' in navigator && (
                <button
                  type="button"
                  onClick={handleUsarMeuGps}
                  className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] cursor-pointer"
                >
                  Usar meu GPS
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 uppercase font-bold">Latitude</label>
              <input
                type="number"
                step="0.0001"
                value={markerPosition.lat}
                onChange={(e) => handleManualCoordChange(parseFloat(e.target.value) || 0, markerPosition.lng)}
                className="w-full text-xs font-mono p-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 uppercase font-bold">Longitude</label>
              <input
                type="number"
                step="0.0001"
                value={markerPosition.lng}
                onChange={(e) => handleManualCoordChange(markerPosition.lat, parseFloat(e.target.value) || 0)}
                className="w-full text-xs font-mono p-1 rounded border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const handleMapClick = (e: any) => {
    if (e.detail?.latLng) {
      const newLat = e.detail.latLng.lat;
      const newLng = e.detail.latLng.lng;
      setMarkerPosition({ lat: newLat, lng: newLng });
      onChangeLocation(newLat, newLng);
    }
  };

  const handleMarkerDragEnd = (e: any) => {
    if (e.latLng) {
      const newLat = e.latLng.lat();
      const newLng = e.latLng.lng();
      setMarkerPosition({ lat: newLat, lng: newLng });
      onChangeLocation(newLat, newLng);
    }
  };

  return (
    <MapaComFallback onFalhar={() => setMapaIndisponivel(true)}>
    <div className="w-full h-full min-h-[150px] rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 relative shadow-inner">
      <APIProvider apiKey={apiKey} disableUsageAttribution>
        <GoogleMap
          key={`${mapCenter.lat.toFixed(5)}-${mapCenter.lng.toFixed(5)}`}
          defaultZoom={16}
          defaultCenter={mapCenter}
          onClick={handleMapClick}
          mapId="DEMO_MAP_ID"
          disableDefaultUI={true}
          gestureHandling="greedy"
        >
          <AdvancedMarker
            position={markerPosition}
            draggable={true}
            onDragEnd={handleMarkerDragEnd}
          />
        </GoogleMap>
      </APIProvider>
      <div className="absolute bottom-2 left-2 right-2 pointer-events-none">
        <div className="bg-white/90 dark:bg-slate-900/90 backdrop-blur text-[10px] font-bold text-slate-700 dark:text-slate-300 px-3 py-1.5 rounded-lg shadow-sm text-center border border-slate-200 dark:border-slate-700">
          📍 Arraste o pino ou toque no mapa para ajustar a localização exata.
        </div>
      </div>
    </div>
    </MapaComFallback>
  );
}

