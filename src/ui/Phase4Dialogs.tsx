import { useState } from 'react'
import { fitTo } from '../canvas/view'
import { layoutBounds } from '../model/bounds'
import { newLayout, newWedding } from '../model/factory'
import type { Pt } from '../model/geometry'
import { defaultBanquetOptions, defaultTheatreOptions, generateBanquet, generateTheatre, PRESET_INFO, type BanquetPreset } from '../model/presets'
import { programmeFromTemplate } from '../model/programme'
import { sampleWedding } from '../model/sample'
import type { UnitSystem } from '../model/types'
import { bundleFileName, venueTemplate, VENUE_EXT, writeBundle } from '../io/bundle'
import { download, pickFile } from '../io/files'
import { FLOORPLAN_ACCEPT, uploadFloorPlan } from '../io/floorplan'
import { straightenFloorPlan } from '../io/perspective'
import { addVenueAsLayout, newPlanFromVenue, openFile, pendingVenue, startNewPlan } from '../io/persist'
import { toast, useActiveLayout, useAssets, usePlan } from '../store/store'
import { Check, LengthInput, Modal, NumberInput, Select, TextInput } from './controls'

/* ------------------------------ Straighten a photo ------------------------------ */

export function PerspectiveDialog({ points, onClose }: { points: Pt[]; onClose: () => void }) {
  const units = usePlan((s) => s.data.units)
  const [w, setW] = useState(20000)
  const [l, setL] = useState(15000)
  return (
    <Modal
      title="How big is the room?"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button
            className="primary"
            onClick={() => {
              onClose()
              straightenFloorPlan(points, w, l)
            }}
          >
            Straighten
          </button>
        </>
      }
    >
      <p>Enter the real size of the room whose corners you clicked. The photo is then straightened to a top-down view, exactly to scale.</p>
      <div className="grid2">
        <LengthInput label="Width (top edge)" value={w} units={units} onChange={setW} />
        <LengthInput label="Length (side edge)" value={l} units={units} onChange={setL} />
      </div>
      <p className="muted">Tip: the venue's sales sheet usually lists the hall size.</p>
    </Modal>
  )
}

/* ------------------------------ Venue templates ------------------------------ */

export function VenueExportDialog({ onClose }: { onClose: () => void }) {
  const data = usePlan((s) => s.data)
  const layout = useActiveLayout()
  const [name, setName] = useState(layout.name === 'Reception' || layout.name === 'Ceremony' ? '' : layout.name)
  const save = async () => {
    const v = venueTemplate(data, layout.id, name.trim() || layout.name)
    const blob = await writeBundle(v, useAssets.getState().assets, 'venue')
    download(blob, bundleFileName(v.name).replace(/\.seatplan$/, VENUE_EXT))
    toast('Venue template saved. Share it with other couples or planners — it has no guest details.')
    onClose()
  }
  return (
    <Modal
      title="Save as a venue template"
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={save}>
            Save template
          </button>
        </>
      }
    >
      <p>
        Saves <b>“{layout.name}”</b>'s room, floor plan, fixtures (screens, toilets, exits…) and tables — <b>without any guests or seats</b>. Venues and planners can hand it to every couple, who open it to start from the real room.
      </p>
      <TextInput label="Venue name" value={name} placeholder="e.g. Grand Ballroom, Level 2" onChange={setName} />
    </Modal>
  )
}

export function VenueImportDialog({ onClose }: { onClose: () => void }) {
  const hasPlan = usePlan((s) => s.data.guests.length > 0 || s.data.layouts.some((l) => l.tables.length > 0))
  const [name, setName] = useState('Our Wedding')
  const venue = pendingVenue?.data.name ?? 'this venue'
  return (
    <Modal title={`Venue template: ${venue}`} onClose={onClose}>
      <p>What would you like to do with it?</p>
      <div className="choice-list">
        <button
          className={hasPlan ? 'primary' : ''}
          onClick={() => {
            addVenueAsLayout()
            onClose()
          }}
        >
          <b>Add it to my current plan</b>
          <small>As a new layout. Your guests stay as they are.</small>
        </button>
        <div className="choice">
          <TextInput label="…or start a new plan named" value={name} onChange={setName} />
          <button
            className={hasPlan ? '' : 'primary'}
            onClick={async () => {
              if (hasPlan && !confirm('Start a new plan? The plan open now will be replaced (save it first if you want to keep it).')) return
              await newPlanFromVenue(name.trim() || 'Our Wedding')
              onClose()
            }}
          >
            Start new plan
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ------------------------------ First-run wizard ------------------------------ */

type Step = 'welcome' | 'names' | 'venue' | 'style'

export function WizardDialog({ onClose }: { onClose: () => void }) {
  const hasPlan = usePlan((s) => s.data.guests.length > 0 || s.data.layouts.some((l) => l.tables.length > 0))
  const [step, setStep] = useState<Step>('welcome')
  const [names, setNames] = useState('')
  const [date, setDate] = useState('')
  const [units, setUnits] = useState<UnitSystem>('metric')
  const [venue, setVenue] = useState<'upload' | 'size' | 'skip'>('size')
  const [file, setFile] = useState<File | null>(null)
  const [w, setW] = useState(20000)
  const [l, setL] = useState(15000)
  const [preset, setPreset] = useState<BanquetPreset>('chinese')
  const [guests, setGuests] = useState(150)
  const [ceremony, setCeremony] = useState(false)
  const [order, setOrder] = useState(true)

  const confirmReplace = () => !hasPlan || confirm('This replaces the plan open now. Save it first if you want to keep it. Continue?')

  const sample = async () => {
    if (!confirmReplace()) return
    await startNewPlan(sampleWedding())
    onClose()
    toast('This is a made-up sample wedding — click around! Use New to start your own.')
  }

  const create = async () => {
    if (!confirmReplace()) return
    const wd = newWedding(names.trim() || 'Our Wedding', units)
    const roomW = venue === 'size' ? w : venue === 'skip' ? 20000 : 0
    const roomL = venue === 'size' ? l : venue === 'skip' ? 15000 : 0
    const rec = newLayout('Reception', 'banquet', roomW, roomL)
    wd.layouts = [rec]
    let shortfall = ''
    if (venue !== 'upload') {
      const g = generateBanquet(rec, wd.tableTypes, wd.settings, defaultBanquetOptions(preset, guests))
      rec.tables = g.tables
      rec.fixtures.push(...g.fixtures)
      wd.tableTypes.push(...g.newTypes)
      if (g.placed < g.needed) shortfall = g.message
    }
    if (ceremony) {
      const cer = newLayout('Ceremony', 'theatre', roomW, roomL)
      if (venue !== 'upload') {
        const t = generateTheatre(cer, wd.settings, defaultTheatreOptions(guests))
        cer.tables = t.tables
        cer.fixtures.push(...t.fixtures)
      }
      wd.layouts.unshift(cer)
    }
    if (order) {
      const res = (lay: typeof rec) => (k: string) => lay.fixtures.find((f) => f.kind === k || f.kind.startsWith(k))?.id
      const tpl = preset === 'chinese' ? 'chinese-dinner' : 'western-reception'
      wd.programmes = [...(ceremony ? [programmeFromTemplate('ceremony', 'Ceremony', wd.layouts[0].id, res(wd.layouts[0]))] : []), programmeFromTemplate(tpl, 'Reception', rec.id, res(rec))]
      if (date) wd.programmes.forEach((p) => (p.date = date))
    }
    await startNewPlan(wd)
    onClose()
    if (venue === 'upload' && file) {
      await uploadFloorPlan(file)
      toast('Set the scale on your floor plan, then use “Generate a layout…” to place the tables.')
    } else {
      requestAnimationFrame(() => fitTo(layoutBounds(rec, wd.settings.chairDepth)))
      if (shortfall) toast(shortfall, 'error')
    }
  }

  const steps: Step[] = ['names', 'venue', 'style']
  const idx = steps.indexOf(step)
  const footer =
    step === 'welcome' ? undefined : (
      <>
        <span className="muted grow">
          Step {idx + 1} of {steps.length}
        </span>
        <button onClick={() => setStep(idx > 0 ? steps[idx - 1] : 'welcome')}>Back</button>
        {step !== 'style' ? (
          <button className="primary" disabled={step === 'venue' && venue === 'upload' && !file} onClick={() => setStep(steps[idx + 1])}>
            Next
          </button>
        ) : (
          <button className="primary" onClick={create}>
            Create my plan
          </button>
        )}
      </>
    )

  return (
    <Modal title={step === 'welcome' ? 'Welcome to Seat Planner' : 'Start your plan'} onClose={onClose} footer={footer} wide={step === 'style'}>
      {step === 'welcome' && (
        <>
          <p>Plan your wedding seating to scale, seat your guests, and keep the day's running order in one place. Everything stays on this device — no sign-up.</p>
          <div className="choice-list">
            <button className="primary" onClick={() => setStep('names')}>
              <b>Start a new plan</b>
              <small>Three quick questions and you'll have a room with tables.</small>
            </button>
            <button onClick={sample}>
              <b>Explore a sample wedding</b>
              <small>A made-up wedding with about 140 guests, a ceremony and a dinner — see how it all works.</small>
            </button>
            <button
              onClick={async () => {
                onClose()
                await openFile()
              }}
            >
              <b>Open a plan or venue file</b>
              <small>A .seatplan you saved before, or a .seatvenue from your venue.</small>
            </button>
          </div>
        </>
      )}
      {step === 'names' && (
        <>
          <TextInput label="Your names" value={names} placeholder="e.g. Mei & Daniel" onChange={setNames} />
          <div className="grid2">
            <label className="field">
              <span>Wedding date (optional)</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <Select<UnitSystem> label="Measure in" value={units} options={[{ value: 'metric', label: 'Metres & centimetres' }, { value: 'imperial', label: 'Feet & inches' }]} onChange={setUnits} />
          </div>
        </>
      )}
      {step === 'venue' && (
        <>
          <p>How do you want to set up the room?</p>
          <div className="choice-list">
            <label className={`choice-radio ${venue === 'upload' ? 'on' : ''}`}>
              <input type="radio" checked={venue === 'upload'} onChange={() => setVenue('upload')} />
              <span>
                <b>I have the venue's floor plan</b>
                <small>PDF, photo, image or CAD (DXF). You'll set the scale next.</small>
                {venue === 'upload' && (
                  <span className="btn-row">
                    <button
                      onClick={async (e) => {
                        e.preventDefault()
                        const f = await pickFile(FLOORPLAN_ACCEPT)
                        if (f) setFile(f)
                      }}
                    >
                      {file ? 'Change file' : 'Choose file…'}
                    </button>
                    {file && <span className="muted">{file.name}</span>}
                  </span>
                )}
              </span>
            </label>
            <label className={`choice-radio ${venue === 'size' ? 'on' : ''}`}>
              <input type="radio" checked={venue === 'size'} onChange={() => setVenue('size')} />
              <span>
                <b>I know the room size</b>
                {venue === 'size' && (
                  <span className="grid2">
                    <LengthInput label="Width" value={w} units={units} onChange={setW} />
                    <LengthInput label="Length" value={l} units={units} onChange={setL} />
                  </span>
                )}
              </span>
            </label>
            <label className={`choice-radio ${venue === 'skip' ? 'on' : ''}`}>
              <input type="radio" checked={venue === 'skip'} onChange={() => setVenue('skip')} />
              <span>
                <b>Not sure yet</b>
                <small>Start with a typical 20 × 15 m hall; change it any time.</small>
              </span>
            </label>
          </div>
        </>
      )}
      {step === 'style' && (
        <>
          <p>What kind of reception?</p>
          <div className="preset-cards" role="radiogroup">
            {(Object.keys(PRESET_INFO) as BanquetPreset[]).map((p) => (
              <button key={p} role="radio" aria-checked={preset === p} className={`preset-card ${preset === p ? 'active' : ''}`} onClick={() => setPreset(p)}>
                <b>{PRESET_INFO[p].label}</b>
                <small>{PRESET_INFO[p].blurb}</small>
              </button>
            ))}
          </div>
          <div className="grid3">
            <NumberInput label="About how many guests?" value={guests} min={1} max={3000} onChange={setGuests} />
            <Check label="Also plan a ceremony (rows of chairs)" checked={ceremony} onChange={setCeremony} />
            <Check label="Start an order of service" checked={order} onChange={setOrder} />
          </div>
          {venue === 'upload' && <p className="muted">Tables are placed after you set the floor plan's scale.</p>}
        </>
      )}
    </Modal>
  )
}

