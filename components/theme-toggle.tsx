'use client'

import { useSyncExternalStore } from 'react'

type Theme = 'light' | 'dark'

/**
 * The `data-theme` attribute on <html> is the single source of truth: the
 * blocking script in <head> sets it before first paint.
 *
 * Subscribing to that attribute, rather than keeping a second copy in React
 * state, means the label can never disagree with what is on screen.
 */
function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
  return () => observer.disconnect()
}

function getSnapshot(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

/** Nothing is known during server render; the label resolves on hydration. */
function getServerSnapshot(): null {
  return null
}

/**
 * A word, not an icon and not a switch. It states the current state, which is
 * both what a reader wants to know and the least interface that can carry the
 * control.
 */
export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem('theme', next)
    } catch {
      // Private browsing: the choice applies to this page, which is fine.
    }
    // Setting the attribute notifies the subscription above.
    document.documentElement.setAttribute('data-theme', next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="nav-link ui cursor-pointer bg-transparent"
      // No aria-live: the label resolves once at hydration, and a live region
      // here would announce "Theme: Dark" unprompted on every page load. The
      // accessible name states the action; the visible label states the state.
      aria-label={
        theme === null
          ? 'Switch theme'
          : theme === 'dark'
            ? 'Switch to light theme'
            : 'Switch to dark theme'
      }
    >
      <span aria-hidden="true">
        {theme === null ? 'Theme' : theme === 'dark' ? 'Theme: Dark' : 'Theme: Light'}
      </span>
    </button>
  )
}
