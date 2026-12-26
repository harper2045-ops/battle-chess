import { useIdle } from '../hooks/useIdle.js'
import { SHORTCUT_ACTIONS, shortcutHintLabel } from '../game/keyboardShortcuts.js'
import { LEVELS } from '../game/levels.js'
import { CreditsPanel } from './CreditsPanel.jsx'
import { ModalDialog } from './ModalDialog.jsx'

const IDLE_MS = 2500

const MODES = [['human', 'Human vs Human'], ['bot', 'Human vs Bot'], ['watch', 'Computer vs Computer']]
const COLORS = [['w', 'White'], ['b', 'Black']]
const DIFFICULTIES = Object.entries(LEVELS).map(([id, { label }]) => [id, label])
const BATTLES = [['full', 'Normal'], ['short', 'Fast'], ['fastest', 'Fastest'], ['off', 'Off']]
const ON_OFF = [[true, 'On'], [false, 'Off']]

/** The one control on the play screen. It fades while nobody touches anything. */
export function MenuButton({ onClick }) {
  const idle = useIdle(IDLE_MS)
  return (
    <button
      aria-haspopup="dialog"
      aria-label="Menu"
      className={`menu-button${idle ? ' menu-button--idle' : ''}`}
      onClick={onClick}
      type="button"
    >
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span aria-hidden="true" />
    </button>
  )
}

function Choice({ label, note, options, value, onChange }) {
  return (
    <fieldset className="menu-choice">
      <legend>{label}</legend>
      <div className="menu-choice__options">
        {options.map(([id, text]) => (
          <button
            aria-pressed={id === value}
            key={text}
            onClick={() => {
              if (id !== value) onChange(id)
            }}
            type="button"
          >
            {text}
          </button>
        ))}
      </div>
      {note ? <p>{note}</p> : null}
    </fieldset>
  )
}

export function GameMenu({ settings, actions, history, copyStatus, onClose }) {
  return (
    <ModalDialog className="game-menu" label="Menu" onClose={onClose}>
      <header>
        <h1>Battle Chess</h1>
        <button autoFocus onClick={onClose} type="button">Back to the board</button>
      </header>

      <div className="menu-row">
        <button onClick={actions.newGame} type="button">New game</button>
        <button
          disabled={!actions.canUndo}
          onClick={actions.undo}
          title={shortcutHintLabel(SHORTCUT_ACTIONS.undo)}
          type="button"
        >
          Undo
        </button>
        <button
          disabled={!actions.canRedo}
          onClick={actions.redo}
          title={shortcutHintLabel(SHORTCUT_ACTIONS.redo)}
          type="button"
        >
          Redo
        </button>
        <button
          disabled={!actions.canHint}
          onClick={actions.hint}
          title={shortcutHintLabel(SHORTCUT_ACTIONS.hint)}
          type="button"
        >
          Hint
        </button>
        <button
          onClick={actions.flip}
          title={shortcutHintLabel(SHORTCUT_ACTIONS.flip)}
          type="button"
        >
          Flip board
        </button>
      </div>

      <Choice
        label="Players"
        note={[
          settings.mode === 'watch' && 'The game waits while this menu is open.',
          history.length > 0 && 'Changing players or side starts a new game.',
        ].filter(Boolean).join(' ')}
        onChange={actions.setMode}
        options={MODES}
        value={settings.mode}
      />
      {settings.mode === 'bot' ? (
        <Choice
          label="You play"
          onChange={actions.setPlayerColor}
          options={COLORS}
          value={settings.playerColor}
        />
      ) : null}
      {settings.mode === 'human' ? null : (
        <Choice
          label="Difficulty"
          onChange={actions.setDifficulty}
          options={DIFFICULTIES}
          value={settings.difficulty}
        />
      )}
      <Choice
        label="Battles"
        note={settings.reducedMotion
          ? 'Your system asks for reduced motion, so battles stay off.'
          : null}
        onChange={actions.setBattles}
        options={BATTLES}
        value={settings.battles}
      />
      <Choice
        label="Sound"
        onChange={actions.setSound}
        options={ON_OFF}
        value={settings.sound}
      />
      <Choice
        label="Music"
        onChange={actions.setMusic}
        options={ON_OFF}
        value={settings.music}
      />

      <details className="menu-history">
        <summary>Moves so far</summary>
        <p>{history.length ? history.join('  ') : 'No moves yet'}</p>
        <div className="menu-row">
          <button disabled={!history.length} onClick={actions.copyPgn} type="button">
            Copy game (PGN)
          </button>
          <button disabled={!history.length} onClick={actions.downloadPgn} type="button">
            Download game (PGN)
          </button>
        </div>
        <span aria-live="polite">{copyStatus}</span>
      </details>

      <CreditsPanel />
    </ModalDialog>
  )
}
