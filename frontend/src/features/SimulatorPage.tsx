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
import { AutoPanel, clonePatterns } from './auto/AutoPanel';
import { GoLiveModal, type ModalState } from './live/GoLiveModal';
import { LivePanel } from './live/LivePanel';
import { useLive } from './live/useLive';
import { ManualPanel } from './manual/ManualPanel';
import { SimCtx, type GoLiveSource, type Sim, type Tab } from './SimContext';

const AUTO_DEFAULT = ['arsenal', 'liverpool', 'man-city', 'newcastle', 'tottenham'];

/* Both setups open on the user's favourite club, so the first screen is
   already about them; otherwise on a familiar default that falls back to
   whatever the dataset holds. */
export function initialScopes(catalogue: Catalogue, entrants: Entrants, user: User | null): { manual: Scope; auto: Scope } {
  const season = catalogue.seasons[catalogue.seasons.length - 1];
  const leagues = catalogue.competitions.filter((c) => c.kind === 'LEAGUE');
  const codes = (comp: string) => (entrants.competitions[comp] ?? []).map((t) => t.code);
  const fav = user?.favCompetition && codes(user.favCompetition).length ? user.favCompetition : null;
  const comp = fav ?? (codes('EPL').length ? 'EPL' : leagues[0]?.code ?? '');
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
  const latest = catalogue.data ? catalogue.data.seasons[catalogue.data.seasons.length - 1] : undefined;
  const entrants = useEntrants(latest);
  const failed = catalogue.isError || meta.isError || entrants.isError;

  if (failed) {
    return <div className="main"><div className="notice"><span className="ic">!</span><div>The simulator could not load its reference data. Check that the server is running, then reload.</div></div></div>;
  }
  if (!catalogue.data || !meta.data || !entrants.data || !me.data) {
    return <div className="main"><p className="muted">Loading the simulator.</p></div>;
  }
  return (
    <ReferenceProvider catalogue={catalogue.data} meta={meta.data}>
      <Shell catalogue={catalogue.data} meta={meta.data} entrants={entrants.data} user={me.data.user} />
    </ReferenceProvider>
  );
}

function Shell(props: { catalogue: Catalogue; meta: Meta; entrants: Entrants; user: User | null }) {
  const [tab, setTab] = useState<Tab>('manual');
  const gotoRef = useRef<(id: string) => void>(() => undefined);
  const onViewSignal = useCallback((id: string) => gotoRef.current(id), []);
  return (
    <ToastProvider onViewSignal={onViewSignal}>
      <Inner {...props} tab={tab} setTab={setTab} gotoRef={gotoRef} />
    </ToastProvider>
  );
}

function Inner({ catalogue, meta, entrants, user, tab, setTab, gotoRef }: {
  catalogue: Catalogue; meta: Meta; entrants: Entrants; user: User | null;
  tab: Tab; setTab: (t: Tab) => void; gotoRef: React.MutableRefObject<(id: string) => void>;
}) {
  const toast = useToast();
  const live = useLive(meta, toast);
  const { compName } = useReference();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [modal, setModal] = useState<ModalState | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const scopes = useMemo(() => initialScopes(catalogue, entrants, user), [catalogue, entrants, user]);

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
      toast({ title: flash, body: user?.favTeam ? 'Both setups start on ' + teamName(user.favTeam) + '. Change the teams any time.' : 'Pick a mode above to get started.' });
      navigate('.', { replace: true, state: null });
    }
  }, [location.state, navigate, toast, user]);

  const sim: Sim = {
    tab, setTab: (t) => { setTab(t); setModal(null); window.scrollTo?.(0, 0); },
    live,
    openGoLive: (src: GoLiveSource) => setModal({
      kind: 'golive', savedId: src.savedId ?? null, name: src.name,
      competitions: src.scope.competitions.slice(), teams: src.scope.teams.slice(), patterns: clonePatterns(src.patterns)
    }),
    openEditLive: (st: LiveStrategy) => setModal({
      kind: 'edit', stratId: st.id, name: st.name, competitions: st.competitions.slice(), teams: st.teams.slice(), patterns: st.patterns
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
    { id: 'manual', title: 'Manual play', sub: 'Call every game yourself', icon: <PlayIcon size={20} /> },
    { id: 'auto', title: 'Auto patterns', sub: 'Let rules place the bets', icon: <BoltIcon size={20} /> },
    { id: 'live', title: 'Live alerts', sub: 'Get told when a pattern fires', icon: <LiveModeIcon /> }
  ];

  return (
    <SimCtx.Provider value={sim}>
      <Header synthetic={catalogue.dataset.synthetic} user={user} unread={live.unread} pulse={live.pulse}
        bellOpen={bellOpen} onBell={() => setBellOpen((o) => !o)} onSignOut={signOut} compName={compName} teamName={teamName}>
        <nav className="modes" role="tablist" aria-label="Simulation mode">
          {tabs.map((t) => (
            <button key={t.id} className="mode" role="tab" id={'tab-' + t.id} aria-selected={tab === t.id} aria-controls={'panel-' + t.id} onClick={() => sim.setTab(t.id)}>
              <span className="mode-icon" aria-hidden="true">{t.icon}</span>
              <span className="mode-text"><strong>{t.title}</strong><small>{t.sub}</small></span>
              {t.id === 'live' && <span className="mode-count" hidden={!live.due}>{live.due}</span>}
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
          <AutoPanel initialScope={scopes.auto} />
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
