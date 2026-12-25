import { useEffect, useRef } from 'react'

/** Native modal dialog: the browser keeps focus inside and handles Escape. */
export function ModalDialog({ className, label, onClose, children }) {
  const dialog = useRef(null)

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      aria-label={label}
      aria-modal="true"
      className={className}
      onCancel={(event) => {
        event.preventDefault()
        onClose?.()
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose?.()
      }}
      ref={dialog}
    >
      <div className="modal-panel">{children}</div>
    </dialog>
  )
}
