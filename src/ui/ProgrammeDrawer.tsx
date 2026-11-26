import { useEffect, useState } from 'react'
import { formatTime, nowMinutes, nowNext, timeline } from '../model/programme'
import { avText, locationName } from '../io/dayof'
import { usePlan, useUi } from '../store/store'

/** Read-only order of service the couple can glance at from any mode. */
export function ProgrammeDrawer() {
  const open = useUi((s) => s.showProgramme)
  const setUi = useUi((s) => s.set)
  const { programmes, layouts } = usePlan((s) => s.data)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!open) return
    const t = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(t)
  }, [open])
  if (!open) return null
  return (
    <aside className="drawer" aria-label="Order of service">
      <header>
        <h2>Order of service</h2>
        <button className="icon" aria-label="Close" onClick={() => setUi({ showProgramme: false })}>
          ✕
        </button>
      </header>
      <div className="drawer-body">
        {!programmes.length && (
          <p className="muted">
            Nothing yet.{' '}
            <button className="link" onClick={() => setUi({ mode: 'programme', showProgramme: false })}>
              Plan the order of service
            </button>
          </p>
        )}
        {programmes.map((p) => {
          const items = timeline(p)
          const nn = nowNext(items, nowMinutes(p, now))
          const layout = layouts.find((l) => l.id === p.layoutId)
          return (
            <section key={p.id}>
              <h3>{p.name}</h3>
              <ol className="drawer-items">
                {items.map((it) => {
                  const where = locationName(it, layout)
                  const av = avText(it)
                  return (
                    <li key={it.id} className={nn.now?.id === it.id ? 'now' : nn.next?.id === it.id ? 'next' : ''}>
                      <b className="t">{formatTime(it.start)}</b>
                      <span>
                        {it.title}
                        {(it.owners.length > 0 || where) && <small>{[it.owners.join(', '), where].filter(Boolean).join(' · ')}</small>}
                        {av && <small className="av">{av}</small>}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </section>
          )
        })}
        {programmes.length > 0 && (
          <button className="link" onClick={() => setUi({ mode: 'programme', showProgramme: false })}>
            Edit in Programme mode →
          </button>
        )}
      </div>
    </aside>
  )
}
