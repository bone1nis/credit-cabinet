import { expect, it } from 'vitest'
import { roleHome } from './role-switch'

it('смена роли ведёт на главную страницу роли, а не на прежнюю заявку', () => {
  expect(roleHome('bank')).toBe('/bank')
  expect(roleHome('client')).toBe('/client')
})
