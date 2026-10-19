import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import { useEntrants } from '../../api/queries';
import { teamName } from '../../api/teams';
import type { Meeting, Pattern, Scope } from '../../api/types';
import { RadioIcon, XIcon } from '../../components/Icons';
import { useReference } from '../../components/Reference';
import { Notice, Step } from '../../components/Results';
import { CompetitionChips, MeetingPick, TeamPicker } from '../../components/ScopePicker';
import { useToast } from '../../components/Toasts';
import { money } from '../../lib/format';
import { meetingOf, scopeTeams } from '../../lib/scope';
import { freeName, sameName } from '../../lib/names';
import { describePattern, leadLabel, teamsSummary } from '../../lib/text';
import type { LiveController } from './useLive';
import { useT } from '../../i18n';

export interface ModalState {
  kind: 'golive' | 'edit';
  stratId?: number;
  savedId?: number | null;
  name: string;
  competitions: string[];
  teams: string[];
  meeting: Meeting;
  patterns: Pattern[];
}

/* The live season borrows the entrants of `sourceSeason`, but people know it
   by the live label, so the picker reads under that. */
export function GoLiveModal({ state, live, onClose, onDone }: {
  state: ModalState; live: LiveController; onClose: () => void; onDone: () => void;
}) {
  const { meta, catalogue } = useReference();
  const toast = useToast();
  const t = useT();
  const T = t.live;
  const source = catalogue.liveSeason?.sourceSeason ?? '';
  const label = live.season?.label ?? catalogue.liveSeason?.label ?? '';
  const entrants = useEntrants(source);
  /* Alerts are labelled with the strategy's name, so a strategy taken live
     twice gets a numbered name rather than a second copy of the first. */
  const others = live.strategies.filter((s) => s.id !== state.stratId).map((s) => s.name);
  const [name, setName] = useState(() => (state.kind === 'golive' ? freeName(state.name, others) : state.name));
  const [scope, setScope] = useState<Scope>({ competitions: state.competitions, season: source, teams: state.teams, meeting: state.meeting });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const golive = state.kind === 'golive';
  const teams = scopeTeams(scope, entrants.data);
  const finalName = name.trim() || (golive ? T.defaultName : state.name);
  const clash = others.some((o) => sameName(o, finalName));

  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  async function confirm() {
    if (!teams.length || clash || busy) return;
    setBusy(true); setError(null);
    try {
      if (golive) {
        const st = await api.createLive({
          savedStrategyId: state.savedId ?? null, name: finalName,
          competitions: scope.competitions, teams, meeting: meetingOf(scope), patterns: state.patterns, clock: new Date(live.clock).toISOString()
        });
        toast({ title: T.isLive(st.name), body: T.watching(teamsSummary(teams.map(teamName)), leadLabel(live.lead)) });
      } else if (state.stratId != null) {
        await api.patchLive(state.stratId, { name: finalName, competitions: scope.competitions, teams, meeting: meetingOf(scope) });
        toast({ title: T.updated, body: T.nowFollowing(teamsSummary(teams.map(teamName))) });
      }
      live.refresh();
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="modal-root" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <div>
            <h2 id="modal-title">{golive ? T.goLiveTitle : T.editTitle}</h2>
            <p>{golive ? T.goLiveText(label, catalogue.dataset?.synthetic ?? false) : T.editText}</p>
          </div>
          <button type="button" className="icon-sm" aria-label={t.common.close} onClick={onClose}><XIcon /></button>
        </div>
        <div className="modal-body">
          <div className="field" style={{ marginBottom: 6 }}>
            <label htmlFor="md-name">{T.name}</label>
            <input className="input" id="md-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus
              aria-invalid={clash ? true : undefined} aria-describedby={clash ? 'md-name-err' : undefined} />
            {clash && <p className="field-error" id="md-name-err">{T.nameTaken(finalName.trim())}</p>}
          </div>
          <Step n={1} done={scope.competitions.length > 0} title={T.compsToFollow} hint={T.compsHint}>
            <CompetitionChips scope={scope} entrants={entrants.data} onChange={setScope} fixedSeason={source} />
          </Step>
          <Step n={2} done={teams.length > 0} title={T.teamsToFollow} hint={teams.length ? t.scope.clubs(teams.length) : t.scope.pickOneOrMore}>
            <TeamPicker scope={scope} entrants={entrants.data} onChange={setScope} seasonLabel={label} />
            {teams.length > 1 && <MeetingPick scope={scope} onChange={setScope} />}
          </Step>
          <Step n={3} done title={T.patterns} hint={T.patternsHint}>
            <div className="strat-rules">
              {state.patterns.filter((p) => p.on).map((p) => <div key={p.id}>{describePattern(meta, p) + ', ' + money(p.stake)}</div>)}
            </div>
          </Step>
          {error && <Notice>{error}</Notice>}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>{t.common.cancel}</button>
          <button type="button" className="btn btn-primary" disabled={!teams.length || clash || busy} onClick={confirm}>
            {golive ? <><RadioIcon />{T.goLive}</> : T.saveChanges}
          </button>
        </div>
      </div>
    </div>
  );
}
