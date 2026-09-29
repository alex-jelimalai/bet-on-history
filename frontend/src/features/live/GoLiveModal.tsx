import { useEffect, useState } from 'react';
import { api } from '../../api/endpoints';
import { useEntrants } from '../../api/queries';
import { teamName } from '../../api/teams';
import type { Pattern, Scope } from '../../api/types';
import { RadioIcon, XIcon } from '../../components/Icons';
import { useReference } from '../../components/Reference';
import { Notice, Step } from '../../components/Results';
import { CompetitionChips, TeamPicker } from '../../components/ScopePicker';
import { useToast } from '../../components/Toasts';
import { money, plural } from '../../lib/format';
import { scopeTeams } from '../../lib/scope';
import { describePattern, leadLabel, teamsSummary } from '../../lib/text';
import type { LiveController } from './useLive';

export interface ModalState {
  kind: 'golive' | 'edit';
  stratId?: number;
  savedId?: number | null;
  name: string;
  competitions: string[];
  teams: string[];
  patterns: Pattern[];
}

/* The live season borrows the entrants of `sourceSeason`, but people know it
   by the live label, so the picker reads under that. */
export function GoLiveModal({ state, live, onClose, onDone }: {
  state: ModalState; live: LiveController; onClose: () => void; onDone: () => void;
}) {
  const { meta, catalogue } = useReference();
  const toast = useToast();
  const source = catalogue.liveSeason.sourceSeason;
  const label = live.season?.label ?? catalogue.liveSeason.label;
  const entrants = useEntrants(source);
  const [name, setName] = useState(state.name);
  const [scope, setScope] = useState<Scope>({ competitions: state.competitions, season: source, teams: state.teams });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const golive = state.kind === 'golive';
  const teams = scopeTeams(scope, entrants.data);

  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);

  async function confirm() {
    if (!teams.length || busy) return;
    setBusy(true); setError(null);
    try {
      if (golive) {
        const st = await api.createLive({
          savedStrategyId: state.savedId ?? null, name: name || 'Live strategy',
          competitions: scope.competitions, teams, patterns: state.patterns, clock: new Date(live.clock).toISOString()
        });
        toast({ title: '"' + st.name + '" is live', body: 'Watching ' + teamsSummary(teams.map(teamName)) + '. You will be alerted ' + leadLabel(live.lead) + ' before any game a pattern picks.' });
      } else if (state.stratId != null) {
        await api.patchLive(state.stratId, { name: name || state.name, competitions: scope.competitions, teams });
        toast({ title: 'Live strategy updated', body: 'Now following ' + teamsSummary(teams.map(teamName)) + '.' });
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
            <h2 id="modal-title">{golive ? 'Take this strategy live' : 'Edit what this strategy follows'}</h2>
            <p>{golive
              ? 'Your patterns will watch upcoming games in the ' + label + ' season' + (catalogue.dataset.synthetic ? ' (synthetic)' : '') + '. Keep the backtest teams or pick different ones to follow live. European entrants are the ones drawn for that season.'
              : 'Alerts already sent stay in your history. New alerts follow the leagues and teams below.'}</p>
          </div>
          <button type="button" className="icon-sm" aria-label="Close" onClick={onClose}><XIcon /></button>
        </div>
        <div className="modal-body">
          <div className="field" style={{ marginBottom: 6 }}>
            <label htmlFor="md-name">Name</label>
            <input className="input" id="md-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <Step n={1} done={scope.competitions.length > 0} title="Competitions to follow" hint="alerts only for games in these">
            <CompetitionChips scope={scope} entrants={entrants.data} onChange={setScope} fixedSeason={source} />
          </Step>
          <Step n={2} done={teams.length > 0} title="Teams to follow" hint={teams.length ? plural(teams.length, 'club', 'clubs') : 'pick one or more'}>
            <TeamPicker scope={scope} entrants={entrants.data} onChange={setScope} seasonLabel={label} />
          </Step>
          <Step n={3} done title="Patterns" hint="unchanged from the backtest">
            <div className="strat-rules">
              {state.patterns.filter((p) => p.on).map((p) => <div key={p.id}>{describePattern(meta, p) + ', ' + money(p.stake)}</div>)}
            </div>
          </Step>
          {error && <Notice>{error}</Notice>}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!teams.length || busy} onClick={confirm}>
            {golive ? <><RadioIcon />Go live</> : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  );
}
