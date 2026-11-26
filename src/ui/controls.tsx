import { useEffect, useId, useState, type ReactNode } from 'react'
import { formatLength, parseLength } from '../model/units'
import type { UnitSystem } from '../model/types'

/** Length input: shows formatted value, accepts "1.8m", "180cm", "6ft", "6' 2\"" etc. */
export function LengthInput({ label, value, units, onChange, min = 1, help }: { label: string; value: number; units: UnitSystem; onChange: (mm: number) => void; min?: number; help?: string }) {
  const id = useId()
  const [text, setText] = useState(formatLength(value, units))
  const [err, setErr] = useState(false)
  useEffect(() => setText(formatLength(value, units)), [value, units])
  const commit = () => {
    const mm = parseLength(text, units)
    if (mm == null || mm < min) {
      setErr(true)
      return
    }
    setErr(false)
    if (Math.abs(mm - value) > 0.5) onChange(Math.round(mm))
    else setText(formatLength(value, units))
  }
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        className={err ? 'invalid' : ''}
        value={text}
        inputMode="decimal"
        aria-invalid={err}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
      />
      {err ? <small className="err">Try e.g. {units === 'imperial' ? '6ft or 6\' 2"' : '1.8m or 180cm'}</small> : help ? <small>{help}</small> : null}
    </label>
  )
}

export function NumberInput({ label, value, onChange, min, max, step = 1, suffix }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const n = Number(text)
    if (!Number.isFinite(n)) return setText(String(value))
    const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
    if (c !== value) onChange(c)
    setText(String(c))
  }
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <span className="with-suffix">
        <input id={id} type="number" value={text} min={min} max={max} step={step} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
        {suffix && <em>{suffix}</em>}
      </span>
    </label>
  )
}

export function TextInput({ label, value, onChange, placeholder, list }: { label: string; value: string; onChange: (s: string) => void; placeholder?: string; list?: string }) {
  const id = useId()
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <input id={id} value={text} placeholder={placeholder} list={list} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onChange(text)} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} />
    </label>
  )
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const id = useId()
  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (b: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

export function Section({ title, children, actions, defaultOpen = true }: { title: string; children: ReactNode; actions?: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="section" open={defaultOpen}>
      <summary>
        <span>{title}</span>
        {actions && <span className="section-actions" onClick={(e) => e.preventDefault()}>{actions}</span>}
      </summary>
      <div className="section-body">{children}</div>
    </details>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  )
}
