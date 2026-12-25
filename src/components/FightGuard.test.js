import { describe, expect, it, vi } from 'vitest'
import { FightGuard } from './FightGuard.jsx'

function guard(props) {
  const made = new FightGuard(props)
  made.props = props
  return made
}

describe('FightGuard', () => {
  it('shows the fight until it fails, then the fallback', () => {
    const made = guard({ children: 'fight', fallback: 'ordinary fight' })
    expect(made.render()).toBe('fight')
    made.state = FightGuard.getDerivedStateFromError(new Error('no clip'))
    expect(made.render()).toBe('ordinary fight')
  })

  it('reports a failure so the move can finish', () => {
    const onFail = vi.fn()
    const made = guard({ children: 'fight', onFail })
    made.componentDidCatch(new Error('no clip'))
    expect(onFail).toHaveBeenCalledTimes(1)
    made.state = FightGuard.getDerivedStateFromError()
    expect(made.render()).toBeNull()
  })
})
