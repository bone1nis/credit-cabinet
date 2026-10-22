/** Знак продукта: красный скруглённый квадрат со стрелкой-навигатором. Декоративный, подпись — рядом в тексте. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <rect width="32" height="32" rx="9" fill="#ef3124" />
      <path d="M16 6.5 22 25.5 16 21.6 10 25.5Z" fill="#fff" transform="rotate(32 16 16)" />
    </svg>
  )
}
