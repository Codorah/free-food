import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_CITY, cityById, cityOf, type City } from './cities';
import type { Coords } from './events';

type Status = 'idle' | 'locating' | 'ok' | 'denied';

interface LocationState {
  coords: Coords; // real position, or the centre of my town as a fallback
  isReal: boolean;
  status: Status;
  /** My town: guessed from the position, or chosen by hand when the position is off. */
  city: City;
  locate: () => Promise<Coords | null>;
  /** Choose my town by hand: the app then starts from its centre (and stops using the position). */
  chooseCity: (id: string) => void;
}

const GEO_KEY = 'midounu:geo';
const CITY_KEY = 'midounu:city';
const LocationContext = createContext<LocationState | null>(null);

export function LocationProvider({ children }: { children: ReactNode }) {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [chosen, setChosen] = useState<City>(() => cityById(localStorage.getItem(CITY_KEY)) ?? DEFAULT_CITY);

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

  const chooseCity = useCallback((id: string) => {
    const city = cityById(id);
    if (!city) return;
    localStorage.setItem(CITY_KEY, city.id);
    localStorage.removeItem(GEO_KEY);
    setChosen(city);
    setCoords(null);
    setStatus('idle');
  }, []);

  // Silently refresh the position if the user already allowed it once.
  useEffect(() => {
    if (localStorage.getItem(GEO_KEY) === '1') void locate();
  }, [locate]);

  const value = useMemo(
    () => ({ coords: coords ?? chosen, isReal: coords != null, status, city: coords ? cityOf(coords) : chosen, locate, chooseCity }),
    [coords, chosen, status, locate, chooseCity],
  );
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationState {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error('useLocation must be used inside <LocationProvider>');
  return ctx;
}
