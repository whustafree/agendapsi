/* eslint-disable react-refresh/only-export-components */
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { Loader2, X } from 'lucide-react';

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

const buttonVariants: Record<string, string> = {
  primary: 'bg-sage-700 text-white hover:bg-sage-800 shadow-sm',
  secondary: 'bg-sage-100 text-sage-800 hover:bg-sage-200',
  outline: 'border border-ink/15 bg-white text-ink hover:border-sage-400 hover:text-sage-800',
  ghost: 'text-ink-soft hover:bg-ink/[0.05] hover:text-ink',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  coral: 'bg-coral text-white hover:brightness-95',
};

const buttonSizes: Record<string, string> = {
  sm: 'px-3 py-1.5 text-sm',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-5 py-3 text-base',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof buttonVariants;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-full font-medium transition disabled:cursor-not-allowed disabled:opacity-60',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx('field-input', className)} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx('field-input min-h-[100px] resize-y', className)} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={cx('field-input pr-8', className)}>
      {children}
    </select>
  );
}

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, htmlFor, error, hint, children, className }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="field-label">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-xs text-ink-mute">{hint}</p>}
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );
}

interface AlertProps {
  tone?: 'error' | 'success' | 'info' | 'warning';
  children: ReactNode;
  className?: string;
}

const alertTones = {
  error: 'border-red-200 bg-red-50 text-red-800',
  success: 'border-sage-200 bg-sage-50 text-sage-900',
  info: 'border-sky-200 bg-sky-50 text-sky-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
};

export function Alert({ tone = 'info', children, className }: AlertProps) {
  return (
    <div role="alert" className={cx('rounded-xl border px-4 py-3 text-sm', alertTones[tone], className)}>
      {children}
    </div>
  );
}

interface BadgeProps {
  tone?: 'sage' | 'sand' | 'coral' | 'gray' | 'red' | 'amber';
  children: ReactNode;
  className?: string;
}

const badgeTones = {
  sage: 'bg-sage-100 text-sage-800',
  sand: 'bg-sand-100 text-sand-300',
  coral: 'bg-coral/15 text-coral',
  gray: 'bg-ink/[0.06] text-ink-soft',
  red: 'bg-red-100 text-red-700',
  amber: 'bg-amber-100 text-amber-800',
};

export function Badge({ tone = 'sage', children, className }: BadgeProps) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', badgeTones[tone], className)}>
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('card', className)}>{children}</div>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('h-6 w-6 animate-spin text-sage-600', className)} aria-label="Cargando" />;
}

export function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}

export function Modal({ open, onClose, title, children, wide }: ModalProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <div className={cx('max-h-[90vh] w-full overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl', wide ? 'max-w-2xl' : 'max-w-lg')}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-2xl">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-2 text-ink-mute hover:bg-ink/[0.06]" aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Avatar({ name, src, size = 'md' }: { name: string; src?: string; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'h-9 w-9 text-xs', md: 'h-12 w-12 text-sm', lg: 'h-24 w-24 text-2xl' };
  const letters = name
    .replace(/^(dra?\.|sr\.|sra\.)\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  if (src) {
    return <img src={src} alt={name} className={cx('rounded-2xl object-cover', sizes[size])} />;
  }
  return (
    <div
      className={cx(
        'flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sage-500 to-sage-800 font-semibold text-white',
        sizes[size],
      )}
      aria-hidden
    >
      {letters || 'AP'}
    </div>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sage-700 text-white">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <rect x="3" y="5" width="18" height="16" rx="4" />
          <path d="M8 3v4M16 3v4M3 10h18" strokeLinecap="round" />
          <path d="M8.5 15c1.2-1.6 2.4-2.3 3.5-2.3s2.3.7 3.5 2.3c-1.2 1.6-2.4 2.3-3.5 2.3s-2.3-.7-3.5-2.3Z" fill="currentColor" stroke="none" />
        </svg>
      </span>
      <span className="text-xl font-semibold tracking-tight">
        Agenda<span className="text-sage-600">Psi</span>
      </span>
    </span>
  );
}
