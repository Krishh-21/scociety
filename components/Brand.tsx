export function BrandMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} fill="none" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="var(--color-brand-600, #2448c6)" />
      <path d="M7 24V12.5h5V8h11a2 2 0 0 1 2 2v14h-6v-3.5a3 3 0 0 0-6 0V24H7Z" fill="#fff" />
      <path d="M9 14.5h2v3H9zm6-4h2.5V14H15zm5 0h2.5V14H20z" fill="#d9bd83" />
    </svg>
  );
}
