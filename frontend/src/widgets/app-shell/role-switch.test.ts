import { expect, it } from 'vitest'
import { roleSwitchPath } from './role-switch'

it('сохраняет открытую заявку при смене роли', () => {
  expect(roleSwitchPath('bank', '/client/applications/app-42')).toBe('/bank/applications/app-42')
  expect(roleSwitchPath('client', '/bank/applications/app-42')).toBe('/client/applications/app-42')
})

it('ведёт на стартовый экран, если заявки в URL нет или она ещё черновик', () => {
  expect(roleSwitchPath('bank', '/client')).toBe('/bank')
  expect(roleSwitchPath('bank', '/client/applications/app-42/edit')).toBe('/bank')
})
