import { ModalDialog } from './ModalDialog.jsx'

/** Shown instead of waiting for ever when Stockfish can't load or answer. */
export function BotFailedCard({ forHint = false, onRetry, onMenu }) {
  return (
    <ModalDialog className="end-card" label={forHint ? 'Hint not available' : 'Computer opponent not available'}>
      <h1>{forHint ? 'No hint' : 'No opponent'}</h1>
      <p>{forHint ? 'The hint' : 'The computer opponent'} couldn’t be loaded. Your game is safe.</p>
      <div className="end-card__actions">
        <button autoFocus onClick={onRetry} type="button">Try again</button>
        <button onClick={onMenu} type="button">Menu</button>
      </div>
    </ModalDialog>
  )
}
