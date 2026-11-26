import { useRef, type ReactNode } from 'react'
import { clampPanel, PANEL_MAX, PANEL_MIN, usePrefs } from '../store/prefs'
import { togglePanel, usePanels } from './panels'
import { kbd } from './shortcuts'

/* ----------------------------- Layout ----------------------------- */

/** Three-column workspace with collapsible, resizable side panels. */
export function Workspace({ left, center, right, leftLabel, rightLabel, className = '' }: { left: ReactNode; center: ReactNode; right: ReactNode; leftLabel: string; rightLabel: string; className?: string }) {
  const { leftWidth, rightWidth } = usePrefs()
  const open = usePanels()
  return (
    <div
      className={`workspace ${className} ${open.left ? '' : 'no-left'} ${open.right ? '' : 'no-right'}`}
      style={{ '--lw': `${open.left ? leftWidth : 0}px`, '--rw': `${open.right ? rightWidth : 0}px` } as React.CSSProperties}
    >
      <aside className="left" aria-label={leftLabel} hidden={!open.left}>
        {left}
        <Resizer side="left" label={leftLabel} />
      </aside>
      <main className="center">
        {center}
        {!open.left && (
          <button className="panel-reveal left" onClick={() => togglePanel('left')} title={`Show ${leftLabel.toLowerCase()} (${kbd('mod+[')})`} aria-label={`Show ${leftLabel.toLowerCase()}`}>
            ›
          </button>
        )}
        {!open.right && (
          <button className="panel-reveal right" onClick={() => togglePanel('right')} title={`Show ${rightLabel.toLowerCase()} (${kbd('mod+]')})`} aria-label={`Show ${rightLabel.toLowerCase()}`}>
            ‹
          </button>
        )}
      </main>
      <aside className="right" aria-label={rightLabel} hidden={!open.right}>
        {right}
        <Resizer side="right" label={rightLabel} />
      </aside>
    </div>
  )
}

function Resizer({ side, label }: { side: 'left' | 'right'; label: string }) {
  const width = usePrefs((s) => (side === 'left' ? s.leftWidth : s.rightWidth))
  const set = usePrefs((s) => s.set)
  const start = useRef<{ x: number; w: number } | null>(null)
  const key = side === 'left' ? 'leftWidth' : 'rightWidth'
  const setW = (w: number) => set({ [key]: clampPanel(w) })
  const dir = side === 'left' ? 1 : -1

  return (
    <div className={`panel-edge ${side}`}>
      <div
        className="resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label.toLowerCase()}`}
        aria-valuenow={width}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          start.current = { x: e.clientX, w: width }
          document.body.classList.add('resizing')
        }}
        onPointerMove={(e) => start.current && setW(start.current.w + (e.clientX - start.current.x) * dir)}
        onPointerUp={() => {
          start.current = null
          document.body.classList.remove('resizing')
        }}
        onDoubleClick={() => setW(side === 'left' ? 290 : 300)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 60 : 20
          if (e.key === 'ArrowLeft') setW(width - step * dir)
          else if (e.key === 'ArrowRight') setW(width + step * dir)
          else return
          e.preventDefault()
        }}
      />
      <button className="panel-hide" onClick={() => togglePanel(side)} title={`Hide ${label.toLowerCase()} (${kbd(side === 'left' ? 'mod+[' : 'mod+]')})`} aria-label={`Hide ${label.toLowerCase()}`}>
        {side === 'left' ? '‹' : '›'}
      </button>
    </div>
  )
}
