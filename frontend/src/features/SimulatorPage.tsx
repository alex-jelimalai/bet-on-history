import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/endpoints';
import { useCatalogue, useEntrants, useMe, useMeta } from '../api/queries';
import { teamName } from '../api/teams';
import type { Catalogue, Entrants, LiveStrategy, Meta, Scope, User } from '../api/types';
import { Header } from '../components/Header';
import { BoltIcon, LiveModeIcon, PlayIcon } from '../components/Icons';
import { NotificationsPanel } from '../components/NotificationsPanel';
import { ReferenceProvider, useReference } from '../components/Reference';
import { ToastProvider, useToast } from '../components/Toasts';
import { ConfirmProvider } from '../components/Confirm';
import { AutoPanel, clonePatterns } from './auto/AutoPanel';
import { GoLiveModal, type ModalState } from './live/GoLiveModal';
import { LivePanel } from './live/LivePanel';
import { useLive } from './live/useLive';
import { ManualPanel } from './manual/ManualPanel';
import { SimCtx, type GoLiveSource, type Sim, type Tab } from './SimContext';
import { useT } from '../i18n';
import { pathForTab, sharedToken, tabFromPath } from '../lib/routes';
import { meetingOf } from '../lib/scope';
import { useDocumentTitle } from '../lib/title';

const AUTO_DEFAULT = ['arsenal', 'liverpool', 'man-city', 'newcastle', 'tottenham'];

/* The league both setups open on: the user's favourite if the data has it,
   else the Premier League, else the first league, counting only leagues the
   user's plan covers. Its latest season is the one opened, since leagues need
   not cover the same years. */
export function initialCompetition(catalogue: Catalogue, user: User | null): { comp: string; season: string | undefined } {
  const allowed = user?.plan?.competitions ?? null;
  const all = catalogue.competitions.filter((c) => c.kind === 'LEAGUE');
  const open = all.filter((c) => allowed === null || allowed.includes(c.code));
  const leagues = open.length ? open : all;
  const pick = leagues.find((c) => c.code === user?.favCompetition) ?? leagues.find((c) => c.code === 'EPL') ?? leagues[0];
  const season = pick ? pick.seasons[pick.seasons.length - 1] : catalogue.seasons[catalogue.seasons.length - 1];
  return { comp: pick?.code ?? '', season };
}

/* Both setups open on the user's favourite club, so the first screen is
   already about them; otherwise on a familiar default that falls back to
   whatever the dataset holds. The entrants are those of the opening season. */
export function initialScopes(catalogue: Catalogue, entrants: Entrants, user: User | null): { manual: Scope; auto: Scope } {
  const { comp, season: opening } = initialCompetition(catalogue, user);
  const season = opening ?? '';
  const codes = (c: string) => (entrants.competitions[c] ?? []).map((t) => t.code);
  const fav = comp === user?.favCompetition ? comp : null;
  const list = codes(comp);
  let team = fav && user?.favTeam && list.includes(user.favTeam) ? user.favTeam : list.includes('arsenal') ? 'arsenal' : list[0];
  if (!team) team = '';
  let auto = fav ? list.slice(0, 5) : AUTO_DEFAULT.every((t) => list.includes(t)) ? AUTO_DEFAULT.slice() : list.slice(0, 5);
  if (fav && team && !auto.includes(team)) auto = auto.slice(0, 4).concat(team);
  return {
    manual: { competitions: [comp], season, teams: team ? [team] : [] },
    auto: { competitions: [comp], season, teams: auto }
  };
}

export function SimulatorPage() {
  const catalogue = useCatalogue();
  const meta = useMeta();
  const me = useMe();
  const opening = catalogue.data && me.data ? initialCompetition(catalogue.data, me.data.user).season : undefined;
  const entrants = useEntrants(opening);
  const failed = catalogue.isError || meta.isError || entrants.isError;
  const t = useT();
  const location = useLocation();
  const tab = tabFromPath(location.pathname);
  useDocumentTitle(tab === 'manual' ? t.sim.tabManual : tab === 'auto' ? t.sim.tabAuto : t.sim.tabLive);

  if (failed) {
    return <div className="main"><div className="notice"><span className="ic">!</span><div>{t.sim.loadFailed}</div></div></div>;
  }
  /* With no season there are no entrants to wait for, so say so instead of
     loading forever. */
  if (catalogue.data && me.data && (!catalogue.data.dataset || !opening)) {
    return <div className="main"><div className="notice"><span className="ic">!</span><div>{t.sim.noData}</div></div></div>;
  }
  if (!catalogue.data || !meta.data || !entrants.data || !me.data) {
    return <div className="main"><p className="muted">{t.sim.loading}</p></div>;
  }
  return (
    <ReferenceProvider catalogue={catalogue.data} meta={meta.data} allowed={me.data.user?.plan?.competitions ?? null}>
      <Shell catalogue={catalogue.data} meta={meta.data} entrants={entrants.data} user={me.data.user} />
    </ReferenceProvider>
  );
}

/* The mode comes from the address, so each tab has a link of its own. */
function Shell(props: { catalogue: Catalogue; meta: Meta; entrants: Entrants; user: User | null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = tabFromPath(location.pathname);
  const setTab = useCallback((t: Tab) => navigate(pathForTab(t)), [navigate]);
  const gotoRef = useRef<(id: string) => void>(() => undefined);
  const onViewSignal = useCallback((id: string) => gotoRef.current(id), []);
  return (
    <ToastProvider onViewSignal={onViewSignal}>
      <ConfirmProvider>
        <Inner {...props} tab={tab} setTab={setTab} gotoRef={gotoRef} />
      </ConfirmProvider>
    </ToastProvider>
  );
}

function Inner({ catalogue, meta, entrants, user, tab, setTab, gotoRef }: {
  catalogue: Catalogue; meta: Meta; entrants: Entrants; user: User | null;
  tab: Tab; setTab: (t: Tab) => void; gotoRef: React.MutableRefObject<(id: string) => void>;
}) {
  const toast = useToast();
  const t = useT();
  const live = useLive(meta, toast);
  const { compName } = useReference();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [modal, setModal] = useState<ModalState | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const scopes = useMemo(() => initialScopes(catalogue, entrants, user), [catalogue, entrants, user]);
  const shared = sharedToken(location.pathname);

  const gotoSignal = useCallback((id: string) => {
    setTab('live');
    setBellOpen(false);
    live.setFlash(id);
  }, [live, setTab]);
  gotoRef.current = gotoSignal;

  /* A welcome carried over from the sign-in page, shown once. */
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current) return;
    greeted.current = true;
    const flash = (location.state as { flash?: string } | null)?.flash;
    if (flash) {
      toast({ title: flash, body: user?.favTeam ? t.sim.favStart(teamName(user.favTeam)) : t.sim.pickMode });
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location.state, navigate, toast, user, t]);

  const sim: Sim = {
    tab, setTab: (t) => { setTab(t); setModal(null); window.scrollTo?.(0, 0); },
    live,
    openGoLive: (src: GoLiveSource) => setModal({
      kind: 'golive', savedId: src.savedId ?? null, name: src.name,
      competitions: src.scope.competitions.slice(), teams: src.scope.teams.slice(), meeting: meetingOf(src.scope), patterns: clonePatterns(src.patterns)
    }),
    openEditLive: (st: LiveStrategy) => setModal({
      kind: 'edit', stratId: st.id, name: st.name, competitions: st.competitions.slice(), teams: st.teams.slice(), meeting: meetingOf(st),
      patterns: st.patterns
    }),
    gotoSignal,
    modalOpen: !!modal
  };

  async function signOut() {
    try { await api.logout(); } catch { /* the session may already be gone */ }
    qc.clear();
    try { await api.csrf(); } catch { /* the sign-in page fetches a fresh token too */ }
    navigate('/login', { replace: true });
  }

  const tabs: { id: Tab; title: string; sub: string; icon: React.ReactNode }[] = [
    { id: 'manual', title: t.sim.tabManual, sub: t.sim.tabManualSub, icon: <PlayIcon size={20} /> },
    { id: 'auto', title: t.sim.tabAuto, sub: t.sim.tabAutoSub, icon: <BoltIcon size={20} /> },
    { id: 'live', title: t.sim.tabLive, sub: t.sim.tabLiveSub, icon: <LiveModeIcon /> }
  ];

  return (
    <SimCtx.Provider value={sim}>
      <Header synthetic={catalogue.dataset?.synthetic ?? false} user={user} unread={live.unread} pulse={live.pulse}
        bellOpen={bellOpen} onBell={() => setBellOpen((o) => !o)} onSignOut={signOut} onPlans={() => navigate('/plans')}
        compName={compName} teamName={teamName}>
        <nav className="modes" role="tablist" aria-label={t.sim.modeLabel}>
          {tabs.map((m) => (
            <button key={m.id} className="mode" role="tab" id={'tab-' + m.id} aria-selected={tab === m.id} aria-controls={'panel-' + m.id} onClick={() => sim.setTab(m.id)}>
              <span className="mode-icon" aria-hidden="true">{m.icon}</span>
              <span className="mode-text"><strong>{m.title}</strong><small>{m.sub}</small></span>
              {m.id === 'live' && <span className="mode-count" hidden={!live.due}>{live.due}</span>}
            </button>
          ))}
        </nav>
      </Header>

      {/* All three panels stay mounted and are hidden when inactive, so each
          keeps its place when the user switches tabs. */}
      <main className="main">
        <section className="panel" id="panel-manual" role="tabpanel" aria-labelledby="tab-manual" hidden={tab !== 'manual'}>
          <ManualPanel initialScope={scopes.manual} />
        </section>
        <section className="panel" id="panel-auto" role="tabpanel" aria-labelledby="tab-auto" hidden={tab !== 'auto'}>
          <AutoPanel initialScope={scopes.auto} shared={shared} />
        </section>
        <section className="panel" id="panel-live" role="tabpanel" aria-labelledby="tab-live" hidden={tab !== 'live'}>
          <LivePanel />
        </section>
      </main>

      {bellOpen && (
        <NotificationsPanel notes={live.notes} clock={live.clock}
          onClose={() => setBellOpen(false)}
          onReadAll={() => live.setNotes((list) => list.map((n) => ({ ...n, read: true })))}
          onOpen={(n) => { live.setNotes((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x))); gotoSignal(n.sigId); }} />
      )}
      {modal && (
        <GoLiveModal state={modal} live={live} onClose={() => setModal(null)}
          onDone={() => { const wasGoLive = modal.kind === 'golive'; setModal(null); if (wasGoLive) setTab('live'); }} />
      )}
    </SimCtx.Provider>
  );
}
