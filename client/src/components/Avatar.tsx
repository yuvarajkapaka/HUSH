interface Props {
  name: string;
  color: string;
  size?: number;
  className?: string;
}

export function Avatar({ name, color, size = 36, className = '' }: Props) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full font-display font-semibold text-bg ${className}`}
      style={{ width: size, height: size, background: color, fontSize: size * 0.42 }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}
