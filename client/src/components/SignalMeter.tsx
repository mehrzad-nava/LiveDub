export function SignalMeter({ label, level, unavailable }: { label: string; level: number | null; unavailable: string }) {
  const value = level === null ? 0 : Math.min(1, Math.max(0, Math.sqrt(level) * 2));
  return <div className="signal"><div className="signal-top"><span>{label}</span><bdi>{level === null ? '—' : `${Math.round(value * 100)}%`}</bdi></div><div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={level === null ? undefined : Math.round(value * 100)} aria-valuetext={level === null ? unavailable : undefined}>{Array.from({ length: 32 }, (_, i) => <span key={i} className={i < value * 32 ? 'lit' : ''} />)}</div></div>;
}
