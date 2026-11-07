/** Marca plana: un expediente con la esquina doblada, en tinta sólida. Sin degradados ni brillos. */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="shrink-0">
      <rect width="24" height="24" rx="6" fill="var(--accent)" />
      <path d="M8 6.5h5.5L17 10v7.5H8z" fill="none" stroke="var(--accent-fg)" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M13.5 6.5V10H17" fill="none" stroke="var(--accent-fg)" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10.25 13.75l1.5 1.5 2.75-3" fill="none" stroke="var(--accent-fg)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
