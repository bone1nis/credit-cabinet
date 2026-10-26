import { expect, test } from '@playwright/test'
import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'

const widths = [320, 375, 390, 768, 1024, 1440]
for (const width of widths) {
  test(`HTTP: кабинет и действия помещаются на экране ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 })
    const state = await setupResponsiveApi(page)
    const check = async (name: string) => {
      const overflow = await page.evaluate(() => ({
        width: innerWidth,
        document: document.documentElement.scrollWidth,
        offenders: [...document.querySelectorAll('body *')].filter(el => {
          const box = el.getBoundingClientRect()
          return box.width > 0 && box.right > innerWidth + 1 && !el.closest('.sr-only, [data-queue-table]')
        }).slice(0, 6).map(el => `${el.tagName}.${el.className}`),
      }))
      if (process.env.MOBILE_AUDIT) console.log(JSON.stringify({ screen: name, ...overflow }))
      else expect.soft(overflow.document, `${name}: ${overflow.offenders.join(', ')}`).toBeLessThanOrEqual(width + 1)
      if (width === 320 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: !name.includes('dialog'), animations: 'disabled' })
    }
    await page.goto('/client')
    await expect(page.getByRole('heading', { name: 'Заявок пока нет' })).toBeVisible()
    await check('empty')
    await page.getByRole('link', { name: 'Подать заявку', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Выберите кредит' })).toBeVisible()
    await check('products')
    state.showApplication()
    const headings = ['Параметры кредита', 'Компания', 'Финансовые показатели', 'Документы', 'Проверьте заявку']
    for (let step = 1; step <= 5; step++) {
      await page.goto(`/client/applications/${applicationId}/edit?step=${step}`)
      await expect(page.getByRole('heading', { name: headings[step - 1], exact: true })).toBeVisible()
      if (step === 3) {
        await page.getByTestId('file-input-autofill').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') })
        await expect(page.getByRole('button', { name: 'Применить выбранные' })).toBeVisible()
      }
      if (step === 4) {
        await page.getByTestId('file-input-statement').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') })
        await expect(page.getByText(/Выписка_по_расчетному/)).toBeVisible()
      }
      await check(`form-${step}`)
      if (step === 1) {
        const companyStep = page.getByRole('navigation', { name: 'Шаги заявки' }).getByRole('button', { name: /Компания/ })
        await companyStep.focus()
        await companyStep.press('Enter')
        await expect(page.getByRole('heading', { name: 'Компания', exact: true })).toBeVisible()
      }
    }
    state.application.status = 'manual_review'
    await page.goto('/bank')
    await expect(page.getByRole('heading', { name: 'Очередь заявок' })).toBeVisible()
    await expect(page.getByRole('link', { name: /Открыть заявку/ })).toBeVisible()
    await check('bank-queue')
    if (width <= 720) await expect(page.getByTestId('queue-cards')).toBeVisible()
    await page.getByRole('tab', { name: /Завершённые/ }).scrollIntoViewIfNeeded()
    await page.getByRole('tab', { name: /Завершённые/ }).click()
    await expect(page.getByRole('heading', { name: 'Заявок не найдено' })).toBeVisible()
    await page.getByRole('tab', { name: /^Все/ }).scrollIntoViewIfNeeded()
    await page.getByRole('tab', { name: /^Все/ }).click()
    await page.getByRole('link', { name: /Открыть заявку/ }).click()
    await expect(page.getByRole('button', { name: 'Другие условия', exact: true })).toBeVisible()
    await check('bank-application')
    await page.getByRole('button', { name: 'Другие условия', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check('bank-dialog')
    const bankSubmit = page.getByRole('dialog').getByRole('button', { name: 'Отправить клиенту', exact: true })
    await bankSubmit.scrollIntoViewIfNeeded()
    await bankSubmit.click({ trial: true })
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click()
    Object.assign(state.application, { status: 'counter_offer', offer: { amount: 3700000, term: 48, reason: 'dti', comment: 'Сумма уменьшена для снижения нагрузки', validUntil: '2099-10-28T00:00:00Z' } })
    await page.goto(`/client/applications/${applicationId}`)
    await expect(page.getByRole('heading', { name: 'Банк предлагает другие условия' })).toBeVisible()
    await check('counter-offer')
    await page.getByRole('button', { name: 'Принять предложение' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check('accept-dialog')
    await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click()
    state.application.status = 'signing'
    await page.goto(`/client/applications/${applicationId}`)
    await page.getByRole('button', { name: 'Подписать договор', exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check('sign-dialog')
    await page.getByRole('dialog').getByRole('checkbox', { name: /согласен с условиями/ }).check({ force: true })
    await page.getByRole('dialog').getByRole('button', { name: 'Получить код для подписи', exact: true }).click()
    await check('sign-code')
    // Реальная кнопка подтверждения должна быть достижима касанием/клавиатурой.
    const confirm = page.getByRole('dialog').getByRole('button', { name: 'Подписать и получить кредит' })
    await confirm.scrollIntoViewIfNeeded()
    await expect(confirm).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    state.application.status = 'issued'
    await page.goto('/client')
    await expect(page.getByRole('link', { name: 'Подать заявку', exact: true })).toBeVisible()
    await check('applications')
  })
}
