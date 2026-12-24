import { Component } from 'react'

/**
 * Keeps a broken fight from taking the whole game down: shows `fallback` instead, or
 * calls `onFail` so the move can finish without a fight.
 */
export class FightGuard extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onFail?.()
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children
  }
}
