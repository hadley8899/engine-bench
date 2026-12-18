import { FormControlLabel, MenuItem, Switch, TextField } from '@mui/material'
import type { Exhaust } from '../sim/schema'
import { NumberField } from './NumberField'
import {
  collectorLabels,
  exhaustErrors,
  exhaustFields,
  exhaustRangeText,
  silencerLabels,
  silencerNotes,
} from './exhaustFields'

export function ExhaustEditor({
  value,
  onChange,
  disabled,
  twoStroke,
}: {
  value: Exhaust
  onChange: (update: (current: Exhaust) => Exhaust) => void
  disabled?: boolean
  /** A two-stroke's pipe is set under Ports and pipe: no header or collector. */
  twoStroke?: boolean
}) {
  const errors = exhaustErrors(value)
  return (
    <div className="induction-editor" data-testid="exhaust-editor">
      {twoStroke && (
        <p className="cranking-note">
          The pipe from the port (header, cones and stinger) is set in Ports
          and pipe. These settings shape only the sound after the stinger.
        </p>
      )}
      <div className="field-grid">
        {exhaustFields
          .filter((f) => !twoStroke || f.key !== 'headerLength')
          .map((f) => (
          <NumberField
            key={f.key}
            size="small"
            label={`${f.label} (${f.unit})`}
            title={f.help}
            error={!!errors[f.label]}
            helperText={errors[f.label] ?? exhaustRangeText(f)}
            value={value[f.key] * f.scale}
            disabled={disabled}
            slotProps={{ htmlInput: { min: f.min, max: f.max, step: f.step } }}
            onValueChange={(n) =>
              onChange((current) => ({ ...current, [f.key]: n / f.scale }))
            }
          />
        ))}
        {!twoStroke && (
        <TextField
          select
          size="small"
          label="Collector"
          value={value.collector}
          disabled={disabled}
          onChange={(e) =>
            onChange((current) => ({
              ...current,
              collector: e.target.value as Exhaust['collector'],
            }))
          }
        >
          {(Object.keys(collectorLabels) as Exhaust['collector'][]).map((k) => (
            <MenuItem key={k} value={k}>
              {collectorLabels[k]}
            </MenuItem>
          ))}
        </TextField>
        )}
        <TextField
          select
          size="small"
          label="Silencer"
          value={value.silencer}
          disabled={disabled}
          onChange={(e) =>
            onChange((current) => ({
              ...current,
              silencer: e.target.value as Exhaust['silencer'],
            }))
          }
        >
          {(Object.keys(silencerLabels) as Exhaust['silencer'][]).map((k) => (
            <MenuItem key={k} value={k}>
              {silencerLabels[k]}
            </MenuItem>
          ))}
        </TextField>
      </div>
      {!twoStroke && (
        <FormControlLabel
          control={
            <Switch
              checked={value.pressureWaves}
              disabled={disabled}
              onChange={(e) =>
                onChange((current) => ({
                  ...current,
                  pressureWaves: e.target.checked,
                }))
              }
            />
          }
          label="Simulate exhaust pressure waves"
        />
      )}
      <FormControlLabel
        control={
          <Switch
            checked={value.catalyst}
            disabled={disabled}
            onChange={(e) =>
              onChange((current) => ({
                ...current,
                catalyst: e.target.checked,
              }))
            }
          />
        }
        label="Catalytic converter"
      />
      <FormControlLabel
        control={<Switch disabled={disabled} checked={value.tailpipeAir}
          onChange={(e) => onChange((current) => ({ ...current, tailpipeAir: e.target.checked }))} />}
        label="Tailpipe afterfire"
      />
      <FormControlLabel
        control={<Switch disabled={disabled} checked={value.secondaryAir}
          onChange={(e) => onChange((current) => ({ ...current, secondaryAir: e.target.checked }))} />}
        label="Secondary-air injection"
      />
      <p className="cranking-note">
        {silencerNotes[value.silencer]}{' '}
        {twoStroke
          ? 'The two-stroke pipe above owns gas exchange; these settings shape its sound after the stinger.'
          : value.pressureWaves
            ? 'Primary length, collector layout and valve overlap now tune the pressure returning to each exhaust valve and can change torque.'
            : 'Pressure-wave tuning is off, so this exhaust shapes sound without changing gas exchange or power.'}{' '}
        Rich exhaust can ignite as it mixes with outside air at the tip. Secondary air
        supplies oxygen in the header. Both settings affect sound only.
      </p>
    </div>
  )
}
