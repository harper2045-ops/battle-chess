import { ModalDialog } from './ModalDialog.jsx'

/** The only overlay in play: shown once the last fight and the king's fall are over. */
export function EndCard({ alert, onRematch, onMenu }) {
  return (
    <ModalDialog className="end-card" label="Game over">
      <h1>{alert.title}</h1>
      <p>{alert.detail}</p>
      <div className="end-card__actions">
        <button autoFocus onClick={onRematch} type="button">Rematch</button>
        <button onClick={onMenu} type="button">Menu</button>
      </div>
    </ModalDialog>
  )
}
