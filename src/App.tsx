import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Toaster } from 'react-hot-toast';
import BottomNav, { type Tab } from './components/BottomNav';
import { useAuth } from './lib/auth';
import { DEFAULT_FILTERS, type Filters } from './lib/events';
import Agenda from './screens/Agenda';
import AuthScreen from './screens/AuthScreen';
import CommunityChat from './screens/CommunityChat';
import CreateEvent from './screens/CreateEvent';
import EventDetail from './screens/EventDetail';
import InstallBanner from './components/InstallBanner';
import CitySheet from './screens/CitySheet';
import FiltersSheet from './screens/FiltersSheet';
import IdentityScreen from './screens/IdentityScreen';
import HomeFeed from './screens/HomeFeed';
import MapScreen from './screens/MapScreen';
import Onboarding from './screens/Onboarding';
import OrganizerSpace from './screens/OrganizerSpace';
import Profile from './screens/Profile';
import RulesScreen from './screens/RulesScreen';
import NotificationsSheet from './screens/NotificationsSheet';
import OffersScreen from './screens/OffersScreen';
import { stepsToLeave, useSubPages } from './lib/subPages';

/** Screens shown on top of a tab. Mirrored in browser history so the phone's back button closes them. */
type Overlay =
  | { kind: 'detail'; id: number }
  | { kind: 'filters' }
  | { kind: 'chat' }
  | { kind: 'organizer' }
  | { kind: 'identity' }
  | { kind: 'city' }
  | { kind: 'notifications' }
  | { kind: 'offers'; tab?: 'offers' | 'roles' };

const ONBOARDED_KEY = 'midounu:onboarded';

function readDeepLink(): number | null {
  const id = Number(new URLSearchParams(window.location.search).get('event'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export default function App() {
  const mainRef = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [agendaTab, setAgendaTab] = useState<'going' | 'hosting'>('going');
  const { user, prompt, askAccount, closePrompt } = useAuth();
  // Visitors who arrive from a shared link go straight to the event, without the welcome.
  const [onboarded, setOnboarded] = useState(() => user != null || localStorage.getItem(ONBOARDED_KEY) === '1' || readDeepLink() != null);
  const [authMode, setAuthMode] = useState<'signup' | 'login' | null>(null);
  // The rules open over anything (chat, sign-up form…); the phone's back button closes them.
  const rules = useSubPages<true>('rules');
  const openRules = () => rules.go(true);

  const open = useCallback((next: Overlay) => {
    window.history.pushState({ midounu: next }, '', next.kind === 'detail' ? `/?event=${next.id}` : window.location.pathname + window.location.search);
    setOverlay(next);
  }, []);

  const close = useCallback(() => {
    // Back past the screen's own sub-pages too (organizer space: menu → events → one event).
    if (window.history.state?.midounu) window.history.go(-stepsToLeave());
    else {
      setOverlay(null);
      window.history.replaceState(null, '', '/');
    }
  }, []);

  // Shared link (/?event=12): keep a clean entry underneath so "back" lands in the app.
  useEffect(() => {
    const id = readDeepLink();
    window.history.replaceState(null, '', '/');
    if (id) open({ kind: 'detail', id });
    const onPop = (e: PopStateEvent) => setOverlay((e.state?.midounu as Overlay | undefined) ?? null);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [open]);

  const goTab = (next: Tab) => {
    if (next === 'create' && !user) return askAccount('Crée ton compte pour partager un repas.');
    if (overlay) close();
    if (next === 'agenda') setAgendaTab('going');
    setTab(next);
  };

  const markOnboarded = () => {
    localStorage.setItem(ONBOARDED_KEY, '1');
    setOnboarded(true);
  };

  const openAuth = (mode: 'signup' | 'login') => {
    markOnboarded();
    setAuthMode(mode);
  };

  const closeAuth = () => {
    markOnboarded();
    setAuthMode(null);
    closePrompt();
  };

  // An action that needs an account (prompt) opens sign-up; with an expired session, log in again.
  const shownAuth = authMode ?? (prompt ? (user ? 'login' : 'signup') : null);

  const openEvent = (id: number) => open({ kind: 'detail', id });
  const feedProps = { filters, setFilters, onOpenFilters: () => open({ kind: 'filters' }), onOpenEvent: openEvent };

  // While a full-screen layer is open, the screen behind can't be reached by Tab or a screen reader.
  const layerOpen = !onboarded || shownAuth != null || rules.page != null || (overlay != null && overlay.kind !== 'detail');

  const screenKey = overlay?.kind === 'detail' ? `event-${overlay.id}` : tab === 'agenda' ? `agenda-${agendaTab}` : tab;

  return (
    // Respect the OS "reduce motion" setting for every JS animation (slides, sheets).
    <MotionConfig reducedMotion="user">
      <div className="h-[100dvh] w-full bg-surface-container flex justify-center">
        <div id="app-shell" className="relative w-full max-w-[440px] h-full bg-surface flex flex-col overflow-hidden sm:shadow-float">
          <main ref={mainRef} inert={layerOpen} className={tab === 'map' && overlay?.kind !== 'detail' ? 'flex-1 relative overflow-hidden' : 'flex-1 relative overflow-y-auto overscroll-contain'}>
            {/* Each screen starts at the top: the scroll container is shared between screens. */}
            <AnimatePresence mode="wait" initial={false} onExitComplete={() => mainRef.current?.scrollTo(0, 0)}>
              <motion.div
                key={screenKey}
                initial={{ opacity: 0, y: overlay?.kind === 'detail' ? 0 : 8, x: overlay?.kind === 'detail' ? 24 : 0 }}
                animate={{ opacity: 1, y: 0, x: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
                className={tab === 'map' && overlay?.kind !== 'detail' ? 'h-full' : 'min-h-full'}
              >
                {overlay?.kind === 'detail' ? (
                  <EventDetail eventId={overlay.id} onBack={close} onOpenRules={openRules} />
                ) : tab === 'home' ? (
                  <HomeFeed
                    {...feedProps}
                    onOpenCity={() => open({ kind: 'city' })}
                    onShare={() => goTab('create')}
                    onOpenChat={() => open({ kind: 'chat' })}
                    onOpenOrganizer={() => open({ kind: 'organizer' })}
                    onOpenNotifications={() => open({ kind: 'notifications' })}
                    onOpenOffers={() => open({ kind: 'offers' })}
                  />
                ) : tab === 'map' ? (
                  <MapScreen {...feedProps} />
                ) : tab === 'create' ? (
                  <CreateEvent
                    onOpenOrganizer={user ? () => open({ kind: 'organizer' }) : undefined}
                    onOpenMine={() => {
                      setAgendaTab('hosting');
                      setTab('agenda');
                    }}
                    onCreated={(id) => {
                      setTab('home');
                      openEvent(id);
                    }}
                  />
                ) : tab === 'agenda' ? (
                  <Agenda initialTab={agendaTab} onOpenEvent={openEvent} onFind={() => goTab('home')} onShare={() => goTab('create')} />
                ) : (
                  <Profile
                    onOpenGoing={() => {
                      setAgendaTab('going');
                      setTab('agenda');
                    }}
                    onOpenHosting={() => {
                      setAgendaTab('hosting');
                      setTab('agenda');
                    }}
                    onOpenChat={() => open({ kind: 'chat' })}
                    onOpenOrganizer={() => open({ kind: 'organizer' })}
                    onOpenEvent={openEvent}
                    onCreate={() => goTab('create')}
                    onOpenRules={openRules}
                    onOpenIdentity={() => open({ kind: 'identity' })}
                    onOpenOffers={(tab) => open({ kind: 'offers', tab })}
                    onOpenNotifications={() => open({ kind: 'notifications' })}
                    onSignup={() => openAuth('signup')}
                    onLogin={() => openAuth('login')}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>

          <div inert={layerOpen} className="contents">
            <BottomNav active={tab} onChange={goTab} />
          </div>

          <AnimatePresence>
            {overlay?.kind === 'filters' && (
              <FiltersSheet
                key="filters"
                initial={filters}
                onClose={close}
                onApply={(f) => {
                  setFilters(f);
                  close();
                }}
              />
            )}
          </AnimatePresence>
          <AnimatePresence>{overlay?.kind === 'city' && <CitySheet key="city" onClose={close} />}</AnimatePresence>
          <AnimatePresence>
            {overlay?.kind === 'notifications' && (
              <NotificationsSheet key="notifications" onClose={close} onOpenEvent={(id) => open({ kind: 'detail', id })} onOpenCity={() => open({ kind: 'city' })} />
            )}
          </AnimatePresence>
          {overlay?.kind === 'offers' && (
            <OffersScreen
              initialTab={overlay.tab}
              onBack={close}
              onOrganizer={() => (user ? open({ kind: 'organizer' }) : openAuth('signup'))}
              onSignup={() => openAuth('signup')}
            />
          )}
          {overlay?.kind === 'chat' && <CommunityChat onBack={close} onOpenRules={openRules} />}
          {overlay?.kind === 'identity' && user && <IdentityScreen onBack={close} />}
          {overlay?.kind === 'organizer' && user && <OrganizerSpace onBack={close} onCreate={() => goTab('create')} onOpenEvent={(id) => open({ kind: 'detail', id })} onOpenOffers={() => open({ kind: 'offers' })} />}

          <AnimatePresence>{!onboarded && !shownAuth && <Onboarding key="onboarding" onSignup={() => openAuth('signup')} onLogin={() => openAuth('login')} />}</AnimatePresence>

          <InstallBanner enabled={onboarded && !shownAuth && !overlay} />

          <AnimatePresence>{shownAuth && <AuthScreen key="auth" mode={shownAuth} reason={prompt} onModeChange={setAuthMode} onClose={closeAuth} onOpenRules={openRules} />}</AnimatePresence>

          {rules.page && <RulesScreen onBack={rules.back} />}

          <Toaster
            position="top-center"
            containerStyle={{ top: 16 }}
            toastOptions={{
              duration: 3000,
              style: {
                borderRadius: 9999,
                background: '#312e2a',
                color: '#fdf5ee',
                fontFamily: 'Instrument Sans, system-ui, sans-serif',
                fontWeight: 600,
                fontSize: 14,
                padding: '10px 16px',
              },
              success: { iconTheme: { primary: '#15803d', secondary: '#fff' } },
              error: {
                iconTheme: { primary: '#ff716c', secondary: '#312e2a' },
              },
            }}
          />
        </div>
      </div>
    </MotionConfig>
  );
}
