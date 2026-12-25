import { ModalDialog } from './ModalDialog.jsx'

/** Shown instead of waiting for ever when the computer opponent can't load or answer. */
export function BotFailedCard({ onRetry, onMenu }) {
  return (
    <ModalDialog className="end-card" label="Computer opponent not available">
      <h1>No opponent</h1>
      <p>The computer opponent couldn’t be loaded. Your game is safe.</p>
      <div className="end-card__actions">
        <button autoFocus onClick={onRetry} type="button">Try again</button>
        <button onClick={onMenu} type="button">Menu</button>
      </div>
    </ModalDialog>
  )
}
