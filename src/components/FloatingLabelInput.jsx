import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/**
 * Form field in the IEEE NMAMIT design language: mono caption, square control,
 * leading icon cell, and an accent bar that grows on focus.
 * (Name kept for compatibility — the label sits above the field.)
 */
export default function FloatingLabelInput({
  id,
  name,
  label,
  type = 'text',
  value = '',
  onChange,
  onBlur,
  icon: Icon,
  required = false,
  error = '',
  helperText = '',
  theme = 'dark',
  disabled = false,
  autoComplete,
  placeholder = '',
  className = '',
  list,
}) {
  const [showPassword, setShowPassword] = useState(false);
  const isLight = theme === 'light';

  const isPassword = type === 'password';
  const inputType = isPassword ? (showPassword ? 'text' : 'password') : type;

  const shell = error
    ? isLight
      ? 'border-rose-400 bg-rose-50/60'
      : 'border-rose-500/70 bg-rose-500/10'
    : isLight
    ? 'border-slate-300 bg-white focus-within:border-[#0090FF]'
    : 'border-white/20 bg-white/[0.04] focus-within:border-[#0090FF] focus-within:bg-white/[0.07]';

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className={`mb-2 block select-none font-mono text-[10px] font-medium uppercase tracking-[0.14em] ${isLight ? 'text-slate-600' : 'text-white/65'}`}
        >
          {label}
          {required && <span className="ml-1 text-[#0090FF]">*</span>}
        </label>
      )}

      <div className={`group relative flex w-full items-center border transition-colors duration-200 ${shell} ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
        {/* accent bar */}
        <span
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 w-[3px] origin-center transition-transform duration-300 ${error ? 'scale-y-100 bg-rose-500' : 'scale-y-0 bg-[#0090FF] group-focus-within:scale-y-100'}`}
        />

        {Icon && (
          <div className={`flex h-12 w-12 shrink-0 items-center justify-center border-r transition-colors ${isLight ? 'border-slate-200 text-slate-400' : 'border-white/10 text-white/45'} ${error ? '!text-rose-500' : 'group-focus-within:text-[#00B0F7]'}`}>
            <Icon size={16} strokeWidth={1.8} />
          </div>
        )}

        <input
          id={id}
          name={name || id}
          type={inputType}
          value={value}
          onChange={onChange}
          onBlur={onBlur}
          disabled={disabled}
          autoComplete={autoComplete}
          placeholder={placeholder}
          required={required}
          list={list}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error || helperText ? `${id}-hint` : undefined}
          className={`h-12 w-full bg-transparent px-4 text-sm font-medium outline-none ${isLight ? 'text-slate-900 placeholder:text-slate-400' : 'text-white placeholder:text-white/35'} ${isPassword ? 'pr-12' : ''}`}
          style={{ boxShadow: 'none' }}
        />

        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className={`absolute right-2 grid h-8 w-8 place-items-center transition-colors ${isLight ? 'text-slate-400 hover:text-slate-800' : 'text-white/45 hover:text-white'}`}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </div>

      {error ? (
        <p id={`${id}-hint`} className="mt-2 font-mono text-[10px] font-medium uppercase leading-snug tracking-[0.08em] text-rose-500">{error}</p>
      ) : helperText ? (
        <p id={`${id}-hint`} className={`mt-2 text-[11px] leading-snug ${isLight ? 'text-slate-500' : 'text-white/50'}`}>{helperText}</p>
      ) : null}
    </div>
  );
}
