import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LOME_CENTER, type Coords } from './events';

type Status = 'idle' | 'locating' | 'ok' | 'denied';

interface LocationState {
  coords: Coords; // real position, or Lomé centre as a fallback
  isReal: boolean;
  status: Status;
  locate: () => Promise<Coords | null>;
}

const GEO_KEY = 'midounu:geo';
const LocationContext = createContext<LocationState | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [status, setStatus] = useState<Status>('idle');

  const locate = useCallback(
    () =>
      new Promise<Coords | null>((resolve) => {
        if (!('geolocation' in navigator)) {
          setStatus('denied');
          return resolve(null);
        }
        setStatus('locating');
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const c = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            localStorage.setItem(GEO_KEY, '1');
            setCoords(c);
            setStatus('ok');
            resolve(c);
          },
          () => {
            localStorage.removeItem(GEO_KEY);
            setStatus('denied');
            resolve(null);
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 5 * 60 * 1000 },
        );
      }),
    [],
  );

  // Silently refresh the position if the user already allowed it once.
  useEffect(() => {
    if (localStorage.getItem(GEO_KEY) === '1') void locate();
  }, [locate]);

  const value = useMemo(
    () => ({ coords: coords ?? LOME_CENTER, isReal: coords != null, status, locate }),
    [coords, status, locate],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationState {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside <LocationProvider>');
  return ctx;
}
