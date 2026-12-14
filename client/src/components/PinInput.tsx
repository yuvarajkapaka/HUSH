interface Props {
  id: string;
  value: string;
  onChange: (pin: string) => void;
  autoComplete?: string;
  autoFocus?: boolean;
}

/** Numeric PIN field: opens the number pad on phones, keeps digits only, shows dots. */
export function PinInput({ id, value, onChange, autoComplete = 'current-password', autoFocus = false }: Props) {
  return (
    <input
      id={id}
      type="password"
      inputMode="numeric"
      pattern="\d{4,6}"
      autoComplete={autoComplete}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      placeholder="••••"
      className="h-14 w-full rounded-[14px] bg-card px-4 font-display text-[22px] tracking-[0.5em] outline-none placeholder:tracking-[0.5em] placeholder:text-faint"
    />
  );
}
