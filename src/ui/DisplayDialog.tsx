import { FONT_LABELS, TEXT_SIZES, usePrefs, type FontChoice, type Theme } from '../store/prefs'
import { Check, Modal } from './controls'
import { IS_MAC, kbd, SHORTCUT_GROUPS } from './shortcuts'
import { togglePanel, usePanels } from './panels'

/** Display & accessibility settings. Changes apply instantly and are remembered on this device. */
export function DisplayDialog({ onClose }: { onClose: () => void }) {
  const p = usePrefs()
  const panels = usePanels()
  const themes: { value: Theme; label: string }[] = [
    { value: 'system', label: 'Match device' },
    { value: 'light', label: '☀ Light' },
    { value: 'dark', label: '☾ Dark' },
  ]
  return (
    <Modal title="Display & accessibility" onClose={onClose} footer={<button className="primary" onClick={onClose}>Done</button>}>
      <p className="muted">These settings are saved on this device only, so everyone who opens your plan can choose what's comfortable for them.</p>

      <h3 id="theme-h">Appearance</h3>
      <div className="seg big" role="radiogroup" aria-labelledby="theme-h">
        {themes.map((t) => (
          <button key={t.value} role="radio" aria-checked={p.theme === t.value} className={p.theme === t.value ? 'active' : ''} onClick={() => p.set({ theme: t.value })}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="muted small-note">In dark mode the floor plan stays on white “paper”, so it looks the same as when printed.</p>

      <h3 id="size-h">Text size</h3>
      <div className="seg big" role="radiogroup" aria-labelledby="size-h">
        {TEXT_SIZES.map((t) => (
          <button key={t.value} role="radio" aria-checked={p.textScale === t.value} className={p.textScale === t.value ? 'active' : ''} onClick={() => p.set({ textScale: t.value })}>
            <span style={{ fontSize: `${t.value}em` }}>Aa</span>&nbsp;{t.label}
          </button>
        ))}
      </div>

      <h3 id="font-h">Font</h3>
      <div className="font-choices" role="radiogroup" aria-labelledby="font-h">
        {(Object.keys(FONT_LABELS) as FontChoice[]).map((f) => (
          <label key={f} className={`choice-radio ${p.font === f ? 'on' : ''}`}>
            <input type="radio" name="font" checked={p.font === f} onChange={() => p.set({ font: f })} />
            <span>
              <b style={{ fontFamily: FONT_LABELS[f].family }}>{FONT_LABELS[f].label}</b>
              <span className="font-sample" style={{ fontFamily: FONT_LABELS[f].family }}>
                Table 12 · Aunty May · Il1 O0
              </span>
              <small className="muted">{FONT_LABELS[f].hint}</small>
            </span>
          </label>
        ))}
      </div>

      <h3>Colour & contrast</h3>
      <Check label="Colourblind-friendly mode" checked={p.colourblind} onChange={(b) => p.set({ colourblind: b })} />
      <p className="muted small-note">Adds letters to guest colours (B = Bride's side, G = Groom's…), and uses blue / orange with symbols instead of green / red for warnings.</p>
      <Check label="Higher contrast" checked={p.highContrast} onChange={(b) => p.set({ highContrast: b })} />
      <Check label="Reduce motion" checked={p.reduceMotion} onChange={(b) => p.set({ reduceMotion: b })} />

      <h3>Layout</h3>
      <Check label={`Show left panel (${kbd('mod+[')})`} checked={panels.left} onChange={() => togglePanel('left')} />
      <Check label={`Show right panel (${kbd('mod+]')})`} checked={panels.right} onChange={() => togglePanel('right')} />
      <p className="muted small-note">Drag a panel's edge to make it wider or narrower; double-click the edge to reset.</p>
      <div className="btn-row">
        <button
          onClick={() =>
            p.set({ theme: 'system', font: 'system', textScale: 1, colourblind: false, highContrast: false, reduceMotion: false, leftOpen: true, rightOpen: true, leftWidth: 290, rightWidth: 300 })
          }
        >
          Reset to defaults
        </button>
      </div>
    </Modal>
  )
}

/** Shortcut reference, labelled for this computer's keyboard. */
export function ShortcutList() {
  return (
    <>
      <p className="muted">Showing {IS_MAC ? 'Mac' : 'Windows / Linux'} keys.</p>
      <div className="shortcut-groups">
        {SHORTCUT_GROUPS.map((g) => (
          <section key={g.title}>
            <h3>{g.title}</h3>
            <dl className="shortcuts">
              {g.items.map((s) => (
                <div key={s.label} className="shortcut-row">
                  <dt>
                    {s.keys.map((k, i) => (
                      <span key={k}>
                        {i > 0 && <span className="muted"> or </span>}
                        <kbd>{kbd(k)}</kbd>
                      </span>
                    ))}
                  </dt>
                  <dd>{s.label}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </>
  )
}
