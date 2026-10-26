# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: responsive-http.spec.ts >> HTTP: кабинет и действия помещаются на экране 320px
- Location: e2e\responsive-http.spec.ts:6:3

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Проверьте заявку', exact: true })
Expected: visible
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Проверьте заявку', exact: true }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Проверьте заявку', exact: true })
  - Test timeout of 30000ms exceeded.

```

```yaml
- paragraph: "Тестовые данные: компании и заявки синтетические"
- banner:
  - link "Альфа.Навигатор":
    - /url: /client
  - navigation "Разделы продукта":
    - list:
      - listitem:
        - link "Главная":
          - /url: /
      - listitem:
        - link "Демо-сценарии":
          - /url: /demo
  - region "Демонстрационная панель":
    - tablist:
      - tab "Клиент" [selected]
      - tab "Сотрудник банка"
  - button "Как проверить"
  - text: ООО «Пекарня Восход» Соколова Анна, генеральный директор
- main:
  - status "Открываем кабинет"
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test'
  2  | import { applicationId, setupResponsiveApi } from './fixtures/responsive-cabinet'
  3  | 
  4  | const widths = [320, 375, 390, 768, 1024, 1440]
  5  | for (const width of widths) {
  6  |   test(`HTTP: кабинет и действия помещаются на экране ${width}px`, async ({ page }, testInfo) => {
  7  |     await page.setViewportSize({ width, height: 900 })
  8  |     const state = await setupResponsiveApi(page)
  9  |     const check = async (name: string) => {
  10 |       const overflow = await page.evaluate(() => ({
  11 |         width: innerWidth,
  12 |         document: document.documentElement.scrollWidth,
  13 |         offenders: [...document.querySelectorAll('body *')].filter(el => {
  14 |           const box = el.getBoundingClientRect()
  15 |           return box.width > 0 && box.right > innerWidth + 1 && !el.closest('.sr-only, [data-queue-table]')
  16 |         }).slice(0, 6).map(el => `${el.tagName}.${el.className}`),
  17 |       }))
  18 |       if (process.env.MOBILE_AUDIT) console.log(JSON.stringify({ screen: name, ...overflow }))
  19 |       else expect.soft(overflow.document, `${name}: ${overflow.offenders.join(', ')}`).toBeLessThanOrEqual(width + 1)
  20 |       if (width === 320 || width === 1440) await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: !name.includes('dialog'), animations: 'disabled' })
  21 |     }
  22 |     await page.goto('/client')
  23 |     await expect(page.getByRole('heading', { name: 'Заявок пока нет' })).toBeVisible()
  24 |     await check('empty')
  25 |     await page.getByRole('link', { name: 'Подать заявку', exact: true }).click()
  26 |     await expect(page.getByRole('heading', { name: 'Выберите кредит' })).toBeVisible()
  27 |     await check('products')
  28 |     state.showApplication()
  29 |     const headings = ['Параметры кредита', 'Компания', 'Финансовые показатели', 'Документы', 'Проверьте заявку']
  30 |     for (let step = 1; step <= 5; step++) {
  31 |       await page.goto(`/client/applications/${applicationId}/edit?step=${step}`)
> 32 |       await expect(page.getByRole('heading', { name: headings[step - 1], exact: true })).toBeVisible()
     |                                                                                          ^ Error: expect(locator).toBeVisible() failed
  33 |       if (step === 3) {
  34 |         await page.getByTestId('file-input-autofill').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') })
  35 |         await expect(page.getByRole('button', { name: 'Применить выбранные' })).toBeVisible()
  36 |       }
  37 |       if (step === 4) {
  38 |         await page.getByTestId('file-input-statement').setInputFiles({ name: 'statement.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') })
  39 |         await expect(page.getByText(/Выписка_по_расчетному/)).toBeVisible()
  40 |       }
  41 |       await check(`form-${step}`)
  42 |       if (step === 1) {
  43 |         const companyStep = page.getByRole('navigation', { name: 'Шаги заявки' }).getByRole('button', { name: /Компания/ })
  44 |         await companyStep.focus()
  45 |         await companyStep.press('Enter')
  46 |         await expect(page.getByRole('heading', { name: 'Компания', exact: true })).toBeVisible()
  47 |       }
  48 |     }
  49 |     state.application.status = 'manual_review'
  50 |     await page.goto('/bank')
  51 |     await expect(page.getByRole('heading', { name: 'Очередь заявок' })).toBeVisible()
  52 |     await expect(page.getByRole('link', { name: /Открыть заявку/ })).toBeVisible()
  53 |     await check('bank-queue')
  54 |     if (width <= 720) await expect(page.getByTestId('queue-cards')).toBeVisible()
  55 |     await page.getByRole('tab', { name: /Завершённые/ }).scrollIntoViewIfNeeded()
  56 |     await page.getByRole('tab', { name: /Завершённые/ }).click()
  57 |     await expect(page.getByRole('heading', { name: 'Заявок не найдено' })).toBeVisible()
  58 |     await page.getByRole('tab', { name: /^Все/ }).scrollIntoViewIfNeeded()
  59 |     await page.getByRole('tab', { name: /^Все/ }).click()
  60 |     await page.getByRole('link', { name: /Открыть заявку/ }).click()
  61 |     await expect(page.getByRole('button', { name: 'Другие условия', exact: true })).toBeVisible()
  62 |     await check('bank-application')
  63 |     await page.getByRole('button', { name: 'Другие условия', exact: true }).click()
  64 |     await expect(page.getByRole('dialog')).toBeVisible()
  65 |     await check('bank-dialog')
  66 |     const bankSubmit = page.getByRole('dialog').getByRole('button', { name: 'Отправить клиенту', exact: true })
  67 |     await bankSubmit.scrollIntoViewIfNeeded()
  68 |     await bankSubmit.click({ trial: true })
  69 |     await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click()
  70 |     Object.assign(state.application, { status: 'counter_offer', offer: { amount: 3700000, term: 48, reason: 'dti', comment: 'Сумма уменьшена для снижения нагрузки', validUntil: '2099-10-28T00:00:00Z' } })
  71 |     await page.goto(`/client/applications/${applicationId}`)
  72 |     await expect(page.getByRole('heading', { name: 'Банк предлагает другие условия' })).toBeVisible()
  73 |     await check('counter-offer')
  74 |     await page.getByRole('button', { name: 'Принять предложение' }).click()
  75 |     await expect(page.getByRole('dialog')).toBeVisible()
  76 |     await check('accept-dialog')
  77 |     await page.getByRole('dialog').getByRole('button', { name: 'Отмена', exact: true }).click()
  78 |     state.application.status = 'signing'
  79 |     await page.goto(`/client/applications/${applicationId}`)
  80 |     await page.getByRole('button', { name: 'Подписать договор', exact: true }).click()
  81 |     await expect(page.getByRole('dialog')).toBeVisible()
  82 |     await check('sign-dialog')
  83 |     await page.getByRole('dialog').getByRole('checkbox', { name: /согласен с условиями/ }).check({ force: true })
  84 |     await page.getByRole('dialog').getByRole('button', { name: 'Получить код для подписи', exact: true }).click()
  85 |     await check('sign-code')
  86 |     // Реальная кнопка подтверждения должна быть достижима касанием/клавиатурой.
  87 |     const confirm = page.getByRole('dialog').getByRole('button', { name: 'Подписать и получить кредит' })
  88 |     await confirm.scrollIntoViewIfNeeded()
  89 |     await expect(confirm).toBeInViewport()
  90 |     await page.keyboard.press('Escape')
  91 |     await expect(page.getByRole('dialog')).toHaveCount(0)
  92 |     state.application.status = 'issued'
  93 |     await page.goto('/client')
  94 |     await expect(page.getByRole('link', { name: 'Подать заявку', exact: true })).toBeVisible()
  95 |     await check('applications')
  96 |   })
  97 | }
  98 | 
```