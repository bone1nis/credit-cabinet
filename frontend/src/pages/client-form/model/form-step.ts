/** URL хранит только навигацию; доступный прогресс берётся из черновика, а не из query. */
export function resolveFormStep(raw: string | null, saved: number, maxStep: number): number {
  const max = Math.max(1, Math.min(5, maxStep))
  const requested = raw !== null && /^[1-5]$/.test(raw) ? Number(raw) : saved
  return Math.max(1, Math.min(max, requested))
}
