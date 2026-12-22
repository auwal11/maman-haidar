type BrandMarkProps = { className?: string }

export function BrandMark({ className = 'brand-mark' }: BrandMarkProps) {
  return (
    <svg className={className} viewBox="0 0 48 48" fill="none" aria-hidden="true" focusable="false">
      <path d="M24 3.5 41.5 13.75v20.5L24 44.5 6.5 34.25v-20.5L24 3.5Z" stroke="var(--brandmark-outline)" strokeWidth="1.8" strokeLinejoin="miter" />
      <path d="M12 34V14l8 11 8-11v20M32 14v20M32 24h7M39 14v20" stroke="var(--brandmark-ink)" strokeWidth="2.8" strokeLinecap="square" strokeLinejoin="miter" />
      <path d="m17.5 27.5 5.5 4.5 11-11" stroke="var(--brandmark-accent)" strokeWidth="2.6" strokeLinecap="square" strokeLinejoin="miter" />
    </svg>
  )
}
