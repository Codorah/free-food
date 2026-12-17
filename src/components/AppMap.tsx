import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { APILoadingStatus, APIProvider, Map as GoogleMap, Marker as GoogleMarker, useApiIsLoaded, useApiLoadingStatus, useMap as useGoogleMap } from '@vis.gl/react-google-maps';
import { MapContainer, Marker as LeafletMarker, TileLayer, useMap as useLeafletMap, useMapEvents } from 'react-leaflet';
import { eventCoords, type Coords, type EventSummary } from '../lib/events';
import {
  TILE_ATTRIBUTION,
  TILE_URL,
  eventGooglePin,
  eventPin,
  foodGooglePin,
  foodPin,
  meGooglePin,
  mePin,
  pickGooglePin,
  pickPin,
  type GoogleSvgIconSpec,
} from './mapPins';

const GOOGLE_MAPS_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();

export type MapsMode = 'google' | 'leaflet';

interface MapsContextValue {
  mode: MapsMode;
  hasKey: boolean;
}

const MapsContext = createContext<MapsContextValue>({ mode: 'leaflet', hasKey: false });

export function useMapsState() {
  return useContext(MapsContext);
}

function GoogleStatusGuard({ onFallback, children }: { onFallback: () => void; children: ReactNode }) {
  const status = useApiLoadingStatus();

  useEffect(() => {
    if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
      onFallback();
    }
  }, [status, onFallback]);

  useEffect(() => {
    const win = window as Window & { gm_authFailure?: () => void };
    const prev = win.gm_authFailure;
    win.gm_authFailure = () => {
      onFallback();
      prev?.();
    };
    return () => {
      win.gm_authFailure = prev;
    };
  }, [onFallback]);

  return <>{children}</>;
}

export function MapsProvider({ children }: { children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const handleFallback = useCallback(() => setFailed(true), []);

  const value = useMemo<MapsContextValue>(
    () => ({
      mode: GOOGLE_MAPS_KEY && !failed ? 'google' : 'leaflet',
      hasKey: Boolean(GOOGLE_MAPS_KEY),
    }),
    [failed],
  );

  if (!GOOGLE_MAPS_KEY || failed) {
    return <MapsContext.Provider value={value}>{children}</MapsContext.Provider>;
  }

  return (
    <APIProvider apiKey={GOOGLE_MAPS_KEY} language="fr" region="TG" onError={handleFallback}>
      <GoogleStatusGuard onFallback={handleFallback}>
        <MapsContext.Provider value={value}>{children}</MapsContext.Provider>
      </GoogleStatusGuard>
    </APIProvider>
  );
}

function toGoogleIcon(spec: GoogleSvgIconSpec): google.maps.Icon {
  return {
    url: spec.url,
    scaledSize: new google.maps.Size(spec.width, spec.height),
    anchor: new google.maps.Point(spec.anchorX, spec.anchorY),
  };
}

/* ---------- 1. Events Map (MapScreen) ---------- */

export interface FlyTarget {
  coords: Coords;
  zoom: number;
  key: number;
}

interface EventsMapProps {
  center: Coords;
  userLocation: Coords | null;
  events: EventSummary[];
  selectedId: number | null;
  flyTarget: FlyTarget | null;
  onSelect: (id: number) => void;
}

function LeafletEventsController({ target }: { target: FlyTarget | null }) {
  const map = useLeafletMap();
  useEffect(() => {
    // The screen animates in: make sure Leaflet measures the final size.
    const t = setTimeout(() => map.invalidateSize(), 250);
    return () => clearTimeout(t);
  }, [map]);
  useEffect(() => {
    if (target) map.flyTo([target.coords.lat, target.coords.lng], target.zoom, { duration: 0.8 });
  }, [map, target]);
  return null;
}

function GoogleEventsController({ target }: { target: FlyTarget | null }) {
  const map = useGoogleMap();
  useEffect(() => {
    if (!map || !target) return;
    map.panTo(target.coords);
    map.setZoom(target.zoom);
  }, [map, target]);
  return null;
}

function GoogleEventsMap({ center, userLocation, events, selectedId, flyTarget, onSelect }: EventsMapProps) {
  const loaded = useApiIsLoaded();

  return (
    <GoogleMap
      defaultCenter={center}
      defaultZoom={13}
      disableDefaultUI
      clickableIcons={false}
      gestureHandling="greedy"
      className="absolute inset-0 w-full h-full"
      style={{ width: '100%', height: '100%' }}
    >
      <GoogleEventsController target={flyTarget} />
      {loaded && userLocation && (
        <GoogleMarker position={userLocation} icon={toGoogleIcon(meGooglePin)} clickable={false} zIndex={500} />
      )}
      {loaded &&
        events.map((e) => {
          const c = eventCoords(e)!;
          const isSel = selectedId === e.id;
          return (
            <GoogleMarker
              key={e.id}
              position={c}
              title={e.name}
              icon={toGoogleIcon(eventGooglePin(e.type, Number(e.participant_count) || 0, isSel))}
              zIndex={isSel ? 1000 : 1}
              onClick={() => onSelect(e.id)}
            />
          );
        })}
    </GoogleMap>
  );
}

export function EventsMap(props: EventsMapProps) {
  const { mode } = useMapsState();
  if (mode === 'google') return <GoogleEventsMap {...props} />;

  const { center, userLocation, events, selectedId, flyTarget, onSelect } = props;
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={13} zoomControl={false} className="absolute inset-0" style={{ width: '100%', height: '100%' }}>
      <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
      <LeafletEventsController target={flyTarget} />
      {userLocation && <LeafletMarker position={[userLocation.lat, userLocation.lng]} icon={mePin} interactive={false} keyboard={false} />}
      {events.map((e) => {
        const c = eventCoords(e)!;
        const isSel = selectedId === e.id;
        return (
          <LeafletMarker
            key={`${e.id}-${isSel}`}
            position={[c.lat, c.lng]}
            icon={eventPin(e.type, Number(e.participant_count) || 0, isSel)}
            zIndexOffset={isSel ? 1000 : 0}
            eventHandlers={{ click: () => onSelect(e.id) }}
            title={e.name}
          />
        );
      })}
    </MapContainer>
  );
}

/* ---------- 2. Location Picker Map (CreateEvent) ---------- */

interface LocationPickerMapProps {
  value: Coords;
  onChange: (c: Coords) => void;
}

function LeafletPinPicker({ value, onChange }: LocationPickerMapProps) {
  const map = useLeafletMap();
  useMapEvents({ click: (e) => onChange({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  useEffect(() => {
    map.panTo([value.lat, value.lng]);
  }, [map, value]);
  return <LeafletMarker position={[value.lat, value.lng]} icon={pickPin} draggable eventHandlers={{ dragend: (e) => onChange(e.target.getLatLng()) }} />;
}

function GooglePinSync({ value }: { value: Coords }) {
  const map = useGoogleMap();
  useEffect(() => {
    map?.panTo(value);
  }, [map, value]);
  return null;
}

function GoogleLocationPickerMap({ value, onChange }: LocationPickerMapProps) {
  const loaded = useApiIsLoaded();

  return (
    <GoogleMap
      defaultCenter={value}
      defaultZoom={14}
      disableDefaultUI
      clickableIcons={false}
      gestureHandling="greedy"
      onClick={(e) => {
        if (e.detail.latLng) onChange(e.detail.latLng);
      }}
      style={{ width: '100%', height: '100%' }}
    >
      <GooglePinSync value={value} />
      {loaded && (
        <GoogleMarker
          position={value}
          icon={toGoogleIcon(pickGooglePin)}
          draggable
          onDragEnd={(e) => {
            if (e.latLng) onChange({ lat: e.latLng.lat(), lng: e.latLng.lng() });
          }}
        />
      )}
    </GoogleMap>
  );
}

export function LocationPickerMap(props: LocationPickerMapProps) {
  const { mode } = useMapsState();
  if (mode === 'google') return <GoogleLocationPickerMap {...props} />;

  return (
    <MapContainer center={[props.value.lat, props.value.lng]} zoom={14} zoomControl={false} attributionControl={false} style={{ width: '100%', height: '100%' }}>
      <TileLayer url={TILE_URL} />
      <LeafletPinPicker {...props} />
    </MapContainer>
  );
}

/* ---------- 3. Mini Map (EventDetail) ---------- */

function GoogleMiniMap({ coords }: { coords: Coords }) {
  const loaded = useApiIsLoaded();

  return (
    <GoogleMap
      center={coords}
      zoom={15}
      disableDefaultUI
      clickableIcons={false}
      gestureHandling="none"
      keyboardShortcuts={false}
      style={{ width: '100%', height: '100%' }}
    >
      {loaded && <GoogleMarker position={coords} icon={toGoogleIcon(foodGooglePin)} clickable={false} />}
    </GoogleMap>
  );
}

export function EventMiniMap({ coords }: { coords: Coords }) {
  const { mode } = useMapsState();
  if (mode === 'google') return <GoogleMiniMap coords={coords} />;

  return (
    <MapContainer
      center={[coords.lat, coords.lng]}
      zoom={15}
      zoomControl={false}
      dragging={false}
      scrollWheelZoom={false}
      doubleClickZoom={false}
      touchZoom={false}
      keyboard={false}
      attributionControl={false}
      style={{ width: '100%', height: '100%' }}
    >
      <TileLayer url={TILE_URL} />
      <LeafletMarker position={[coords.lat, coords.lng]} icon={foodPin} interactive={false} keyboard={false} />
    </MapContainer>
  );
}
