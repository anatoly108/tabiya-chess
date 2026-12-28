import { ExternalLink, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { addressOf } from '../base.ts';
import { ConnectButton } from '../coach/CoachPanel.tsx';
import { useCoach } from '../coach/store.ts';
import { DEMO, SOURCE } from '../demo/here.ts';
import { TheCoach } from '../demo/InTheApp.tsx';
import { ChessCom } from '../games/ChessCom.tsx';
import { useLibrary } from '../state/library.ts';
import { useSettings, type Settings } from '../state/settings.ts';
import { PieceIcon } from '../ui/Board.tsx';
import { Segmented, Switch, toast } from '../ui/bits.tsx';
import { BOARDS, PIECE_SETS } from '../ui/looks.ts';
import { play } from '../ui/sound.ts';
import { OnPhone } from './OnPhone.tsx';
import { OnThisMac } from './OnThisMac.tsx';

export function SettingsPage() {
  return (
    <div className="page narrow settings">
      <header className="page-head"><h1>Settings</h1></header>
      <CoachSettings />
      <section>
        <h2>chess.com</h2>
        <ChessCom manage />
      </section>
      <OnThisMac />
      <OnPhone />
      <Names />
      <Look />
      <Analysis />
      <About />
    </div>
  );
}

const EFFORTS: Record<string, string> = {
  none: 'None', minimal: 'Minimal', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max', ultra: 'Ultra', persistent: 'Persistent',
};

function CoachSettings() {
  const { status, models, modelsError, choose, loadModels, disconnect } = useCoach();
  const model = models?.list.find((m) => m.slug === models.model);
  return (
    <section>
      <h2>Coach</h2>
      {DEMO ? <TheCoach /> : !status ? null : status.state !== 'connected' ? (
        <div className="connect">
          <p>
            {status.state === 'consent_required'
              ? 'ChatGPT is connected. One more step: allow Tabiya to use your plan.'
              : 'Connect your ChatGPT account so the coach can explain moves. It uses your own plan and limits, and nothing else.'}
          </p>
          <ConnectButton consent={status.state === 'consent_required'} />
          {status.email && <p className="hint">Last used with {status.email}. <ConnectButton switchAccount /></p>}
        </div>
      ) : (
        <>
          <div className="account">
            <span>
              <strong>{status.email ?? 'ChatGPT connected'}</strong>
              <small>Using ChatGPT plan</small>
            </span>
            <a className="button" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Manage usage <ExternalLink aria-hidden /></a>
            <button
              className="button"
              onClick={() =>
                void disconnect().then(
                  (revoked) => toast(revoked ? 'Disconnected' : 'Disconnected here. You can also remove Tabiya in your ChatGPT settings.'),
                  (e: Error) => toast(e.message, true),
                )
              }
            >
              Disconnect
            </button>
          </div>
          {modelsError ? (
            <div className="card bad">
              <p>Your models could not be loaded.</p>
              <button className="button" onClick={() => void loadModels()}>Try again</button>
            </div>
          ) : models ? (
            <>
              <fieldset className="models">
                <legend>Model</legend>
                {models.list.map((m) => (
                  <label key={m.slug} className={m.slug === models.model ? 'on' : ''}>
                    <input
                      type="radio"
                      name="model"
                      checked={m.slug === models.model}
                      onChange={() => void choose(m.slug, m.efforts.includes(models.effort) ? models.effort : m.defaultEffort)}
                    />
                    <span><strong>{m.name}</strong><small>{m.description}</small></span>
                  </label>
                ))}
              </fieldset>
              {model && model.efforts.length > 1 && (
                <fieldset>
                  <legend>Reasoning effort</legend>
                  <Segmented
                    label="Reasoning effort"
                    value={models.effort}
                    onChange={(effort) => void choose(models.model, effort)}
                    options={model.efforts.map((value) => ({ value, label: EFFORTS[value] ?? value }))}
                  />
                  <p className="hint">More effort gives better answers, takes longer and uses more of your limit.</p>
                </fieldset>
              )}
            </>
          ) : (
            <p className="hint" role="status">Loading your models…</p>
          )}
        </>
      )}
    </section>
  );
}

function Names() {
  const { names } = useSettings((s) => s.settings);
  const { addName, removeName } = useSettings();
  const claim = useLibrary((s) => s.claim);
  const [name, setName] = useState('');
  return (
    <section>
      <h2>Your player names</h2>
      <p className="hint">Tabiya looks for these in pasted games to know which side was you.</p>
      <div className="names">
        {names.map((n) => (
          <span key={n}>{n}<button aria-label={`Remove ${n}`} onClick={() => removeName(n)}><X /></button></span>
        ))}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            addName(name.trim());
            void claim(name.trim()).then(
              (n) => n > 0 && toast(`Found you in ${n} ${n === 1 ? 'game' : 'games'} you already had`),
              (e: Error) => toast(e.message, true),
            );
            setName('');
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Another name of yours" aria-label="Add a player name" />
          <button className="icon-button" aria-label="Add" disabled={!name.trim()}><Plus /></button>
        </form>
      </div>
    </section>
  );
}

export function Look() {
  const { settings, change } = useSettings();
  return (
    <section>
      <h2>Board</h2>
      <fieldset>
        <legend>Colours</legend>
        <div className="swatches">
          {BOARDS.map((board) => (
            <label key={board.id} className={settings.board === board.id ? 'on' : ''}>
              <input type="radio" name="board" checked={settings.board === board.id} onChange={() => change({ board: board.id })} />
              <span className="swatch" data-board={board.id} aria-hidden />
              {board.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Pieces</legend>
        <div className="swatches">
          {PIECE_SETS.map((set) => (
            <label key={set.id} className={settings.pieces === set.id ? 'on' : ''}>
              <input type="radio" name="pieces" checked={settings.pieces === set.id} onChange={() => change({ pieces: set.id })} />
              <span className="swatch pieces" aria-hidden>
                <PieceIcon role="knight" color="white" set={set.id} />
                <PieceIcon role="queen" color="black" set={set.id} />
              </span>
              {set.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Theme</legend>
        <Segmented<Settings['theme']>
          label="Theme"
          value={settings.theme}
          onChange={(theme) => change({ theme })}
          options={[{ value: 'auto', label: 'Match system' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
        />
      </fieldset>
      <Switch checked={settings.showMoves} onChange={(showMoves) => change({ showMoves })}>Show where a piece can go</Switch>
      <Switch checked={settings.coordinates} onChange={(coordinates) => change({ coordinates })}>Show coordinates</Switch>
      <Switch
        checked={settings.sound}
        onChange={(sound) => {
          change({ sound });
          if (sound) play('move');
        }}
      >
        Sounds
      </Switch>
    </section>
  );
}

function Analysis() {
  const { settings, change } = useSettings();
  const load = useLibrary((s) => s.load);
  return (
    <section>
      <h2>Analysis</h2>
      <Segmented<Settings['depth']>
        label="Analysis depth"
        value={settings.depth}
        onChange={(depth) => {
          change({ depth });
          // Games that were not looked at this hard yet go back into the queue.
          void load().catch(() => undefined);
        }}
        options={[{ value: 'quick', label: 'Quick' }, { value: 'normal', label: 'Normal' }, { value: 'deep', label: 'Deep' }]}
      />
      <p className="hint">
        Every game gets a quick look first. Normal then takes a longer second look in the background, about a minute a
        game, and Deep takes three or four. Games you already have are looked at again too.
      </p>
    </section>
  );
}

function About() {
  const links: [name: string, href: string][] = [['Source code', SOURCE], ['Credits', `${SOURCE}#credits`], ['Report a problem', `${SOURCE}/issues`]];
  if (DEMO) links.push(['Licences', addressOf('/licences.txt')]);
  return (
    <section>
      <h2>About Tabiya</h2>
      <p>Tabiya is free and open. Anybody may use it, change it and pass it on, under the GNU General Public License.</p>
      <div className="row">
        {links.map(([name, href]) => <a key={href} className="button" href={href} target="_blank" rel="noreferrer">{name} <ExternalLink aria-hidden /></a>)}
      </div>
    </section>
  );
}
