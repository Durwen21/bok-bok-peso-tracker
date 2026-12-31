import { AlertCircle } from 'lucide-react'
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Mascot, type MascotPose } from './Mascot'

type Variant = 'primary' | 'accent' | 'secondary' | 'text' | 'destructive' | 'destructive-solid'

// Clay button recipes live in index.css (.btn-*): bottom edge that sinks on press.
const BUTTON: Record<Variant, string> = {
  primary: 'btn-primary',
  accent: 'btn-accent',
  secondary: 'btn-secondary',
  text: 'btn-text',
  destructive: 'btn-danger',
  'destructive-solid': 'btn-danger-solid',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
  block?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', loading = false, block = false, className = '', children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`btn ${BUTTON[variant]} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
})

interface FieldShellProps {
  label: string
  htmlFor: string
  helper?: string
  error?: string | null
  children: ReactNode
  className?: string
}

export function FieldShell({ label, htmlFor, helper, error, children, className = '' }: FieldShellProps) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-bold text-ink">
        {label}
      </label>
      {children}
      {helper && !error && <p id={`${htmlFor}-help`} className="mt-1.5 text-xs font-bold text-ink-2">{helper}</p>}
      {error && <FieldError id={`${htmlFor}-err`}>{error}</FieldError>}
    </div>
  )
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="mt-1.5 flex items-start gap-1.5 text-sm font-bold text-danger">
      <AlertCircle size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  helper?: string
  error?: string | null
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, helper, error, className = '', id, ...rest },
  ref,
) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell label={label} htmlFor={fid} helper={helper} error={error} className={className}>
      <input
        ref={ref}
        id={fid}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fid}-err` : helper ? `${fid}-help` : undefined}
        className="field"
        {...rest}
      />
    </FieldShell>
  )
})

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string
  error?: string | null
}

export function SelectField({ label, error, className = '', id, children, ...rest }: SelectFieldProps) {
  const auto = useId()
  const fid = id ?? auto
  return (
    <FieldShell label={label} htmlFor={fid} error={error} className={className}>
      <select id={fid} aria-invalid={error ? true : undefined} className="field" {...rest}>
        {children}
      </select>
    </FieldShell>
  )
}

interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="segmented">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Banner({ tone = 'danger', children, action }: { tone?: 'danger' | 'neutral'; children: ReactNode; action?: ReactNode }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-md px-4 py-3 text-sm font-bold ${
        tone === 'danger' ? 'bg-danger-tint text-danger' : 'bg-sunken text-ink-2'
      }`}
    >
      <span className="flex items-start gap-2">
        <AlertCircle size={16} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>{children}</span>
      </span>
      {action}
    </div>
  )
}

export function Skeleton({ className = '', onHero = false }: { className?: string; onHero?: boolean }) {
  return <div className={`${onHero ? 'skeleton-on-hero' : 'skeleton'} ${className}`} aria-hidden="true" />
}

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-14 items-center justify-between gap-3">
      <h1 className="font-display text-2xl font-semibold leading-[30px] text-ink">{children}</h1>
      {action}
    </div>
  )
}

/** Empty state: a panel with the avocado buddy. */
export function Empty({ title, children, action, pose, bare = false }: { title: string; children?: ReactNode; action?: ReactNode; pose?: MascotPose; bare?: boolean }) {
  return (
    <div className={`flex flex-col items-center px-5 py-7 text-center ${bare ? '' : 'panel'}`}>
      {pose && <Mascot pose={pose} size={pose === 'desk' || pose === 'coins' ? 150 : 112} alt="" className="mb-3" />}
      <p className="font-display text-lg font-semibold text-ink">{title}</p>
      {children && <p className="mt-1 max-w-prose text-sm font-bold text-ink-2">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
