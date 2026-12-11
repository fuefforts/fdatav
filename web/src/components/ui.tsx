import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { Icon } from './Icons'

/* ------------------------------------------------------------------ *
 * 数值输入
 * ------------------------------------------------------------------ */

export function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  placeholder,
}: {
  value: number | undefined | null
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
  placeholder?: string
}) {
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
      <input
        className="input num"
        type="number"
        value={value == null || Number.isNaN(value) ? '' : value}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        onChange={(e) => {
          const v = e.target.value === '' ? 0 : Number(e.target.value)
          if (Number.isFinite(v)) onChange(clamp(v, min, max))
        }}
      />
      {suffix && (
        <span style={{ position: 'absolute', right: 8, fontSize: 10, color: 'var(--text-3)', pointerEvents: 'none' }}>
          {suffix}
        </span>
      )}
    </div>
  )
}

function clamp(v: number, min?: number, max?: number) {
  if (min != null && v < min) return min
  if (max != null && v > max) return max
  return v
}

export function TextField({
  value,
  onChange,
  placeholder,
  multiline,
  rows = 3,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  multiline?: boolean
  rows?: number
}) {
  if (multiline) {
    return (
      <textarea
        className="textarea"
        rows={rows}
        value={value ?? ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  return (
    <input
      className="input"
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

export function SelectField({
  value,
  onChange,
  options,
  placeholder,
}: {
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
  placeholder?: string
}) {
  return (
    <select className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function ColorField({
  value,
  onChange,
  allowAlpha,
}: {
  value: string
  onChange: (v: string) => void
  allowAlpha?: boolean
}) {
  const hex = toHex(value)
  return (
    <div className="color-row">
      <input
        type="color"
        value={hex}
        onChange={(e) => onChange(e.target.value)}
        title="选择颜色"
      />
      <input
        className="input"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        placeholder="#33E1ED / rgba(...)"
      />
    </div>
  )
}

function toHex(v: string): string {
  if (!v) return '#000000'
  if (/^#[0-9a-f]{6}$/i.test(v)) return v
  if (/^#[0-9a-f]{3}$/i.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`
  const m = v.match(/rgba?\(([^)]+)\)/)
  if (m) {
    const [r, g, b] = m[1].split(',').map((s) => parseInt(s.trim(), 10))
    return `#${[r, g, b].map((n) => Math.max(0, Math.min(255, n || 0)).toString(16).padStart(2, '0')).join('')}`
  }
  return '#000000'
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <div className="row between" style={{ minHeight: 24 }}>
      {label && <span style={{ fontSize: 11.5, color: 'var(--text-3)' }}>{label}</span>}
      <button className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)} type="button" />
    </div>
  )
}

export function SliderField({
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  label,
  format,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  label?: string
  format?: (v: number) => string
}) {
  return (
    <div>
      {label && (
        <div className="row between" style={{ marginBottom: 4 }}>
          <span className="mini-label">{label}</span>
          <span style={{ fontSize: 10, color: 'var(--text-3)' }}>{format ? format(value) : value}</span>
        </div>
      )}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value ?? 0}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode }[]
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={value === o.value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function FieldRow({ label, children, wide }: { label?: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={`field-row ${wide ? 'wide' : ''}`}>
      {label && <label title={label}>{label}</label>}
      <div style={{ minWidth: 0 }}>{children}</div>
    </div>
  )
}

export function Section({
  title,
  actions,
  children,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="section">
      <div className="section-title">
        <span>{title}</span>
        {actions && <div className="actions">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

export function IconButton({
  icon,
  title,
  onClick,
  active,
  size = 14,
  className,
}: {
  icon: string
  title?: string
  onClick?: () => void
  active?: boolean
  size?: number
  className?: string
}) {
  return (
    <button
      type="button"
      title={title}
      className={`icon-btn ${active ? 'on' : ''} ${className || ''}`}
      onClick={onClick}
    >
      <Icon name={icon} size={size} />
    </button>
  )
}

export function EmptyHint({ children }: { children: ReactNode }) {
  return <div className="hint">{children}</div>
}

export const rowStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6 }

/* ------------------------------------------------------------------ *
 * 确认弹窗
 * ------------------------------------------------------------------ */

export function ConfirmDialog({
  title,
  message,
  confirmText = '确定',
  danger,
  onConfirm,
  onClose,
}: {
  title: string
  message: ReactNode
  confirmText?: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal sm">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} title="关闭">
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ fontSize: 12.5, color: 'var(--text-2)', lineHeight: 1.75 }}>{message}</div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className={`btn ${danger ? 'danger' : 'primary'}`}
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  )
}
