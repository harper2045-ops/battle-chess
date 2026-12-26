import { useEffect, useId, useRef } from 'react'
import { promotionChoicesFor } from '../game/promotion.js'

/**
 * Four unit portraits over the board (public/portraits, cut from the army lineup
 * sheets in docs/design). Click outside or press Escape to take the move back.
 */
export function PromotionPicker({ color, options, onChoose, onCancel }) {
  const titleId = useId()
  const firstChoiceRef = useRef(null)
  const choices = promotionChoicesFor(options)

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCancel()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    firstChoiceRef.current?.focus()
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel])

  return (
    <div
      className="promotion-backdrop"
      onClick={onCancel}
      role="presentation"
    >
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="promotion-dialog"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className="promotion-dialog__header">
          <h2 id={titleId}>Promote your pawn</h2>
          <button aria-label="Cancel promotion" onClick={onCancel} type="button">
            Cancel
          </button>
        </div>
        <div
          aria-label="Promotion choices"
          className="promotion-dialog__choices"
          role="group"
        >
          {choices.map((choice, index) => (
            <button
              key={choice.type}
              aria-label={`Promote to ${choice.chessName}`}
              className="promotion-choice"
              onClick={() => onChoose(choice.type)}
              ref={index === 0 ? firstChoiceRef : undefined}
              type="button"
            >
              <img alt="" src={`${import.meta.env.BASE_URL}portraits/${color}_${choice.type}.jpg`} />
              <span className="promotion-choice__chess">{choice.chessName}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
