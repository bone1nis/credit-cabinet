import { expect, it } from 'vitest'
import { nowNext } from './now-next'
import { needsClientAction } from './transitions'
import type { Application, ApplicationStatus } from './types'

it('«нужно ваше действие» совпадает с правилом needsClientAction для поданных заявок', () => {
  for (const [status, info] of Object.entries(nowNext) as [ApplicationStatus, (typeof nowNext)[ApplicationStatus]][]) {
    if (status === 'draft') continue
    expect(info.action, status).toBe(needsClientAction({ status } as Application))
  }
})

it('этапы идут по порядку пути: проверка → решение → подписание → выдача', () => {
  expect(nowNext.scoring.stage).toBeLessThan(nowNext.manual_review.stage)
  expect(nowNext.approved.stage).toBeLessThan(nowNext.signing.stage)
  expect(nowNext.signing.stage).toBeLessThan(nowNext.issued.stage)
  expect(nowNext.declined.stopped).toBe(true)
})
