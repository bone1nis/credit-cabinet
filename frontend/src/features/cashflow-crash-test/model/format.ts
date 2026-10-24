import { rub } from '@/shared/lib'

/** «2027-02-28» → «28.02.2027». */
export const day = (iso: string) => iso.split('-').reverse().join('.')
export const money = (value: number | null | undefined) => (value == null ? '—' : rub(Math.round(value)))
