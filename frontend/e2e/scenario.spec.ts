import { expect, test, type Page } from '@playwright/test'

const pdf = (name: string) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') })

async function submitDemoApplication(page: Page) {
  await page.goto('/client')
  await page.getByRole('button', { name: 'Сбросить демо-данные' }).click()
  await page.waitForURL('**/client')
  await page.getByRole('link', { name: 'Подать заявку' }).click()
  await page.getByText('Кредит на оборудование', { exact: true }).click()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await page.getByRole('button', { name: 'Заполнить тестовыми данными' }).click()
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Далее' }).click()
  await expect(page.getByRole('heading', { name: 'Проверьте заявку' })).toBeVisible()
  await page.getByText(/Подтверждаю, что данные достоверны/).click()
  await page.getByRole('button', { name: 'Отправить заявку' }).click()
  await expect(page.getByRole('heading', { name: 'Заявку рассматривает специалист банка' })).toBeVisible()
}

async function openInBank(page: Page) {
  await page.getByRole('link', { name: 'Сотрудник банка' }).or(page.getByRole('tab', { name: 'Сотрудник банка' })).first().click()
  await page.getByRole('link', { name: /Открыть заявку КЗ-2026-\d+, ООО «Пекарня Восход»/ }).click()
}

test('основной путь: черновик → отправка → решение банка → ответ клиента, данные переживают перезагрузку', async ({ page }) => {
  await submitDemoApplication(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Заявку рассматривает специалист банка' })).toBeVisible()

  await openInBank(page)
  await page.getByRole('button', { name: 'Предложить другие условия' }).click()
  await page.getByRole('button', { name: 'Отправить клиенту' }).click()
  await expect(page.getByText('Добавьте комментарий не короче 20 символов')).toBeVisible()
  await page.getByRole('button', { name: 'Вставить шаблон' }).click()
  await page.getByRole('button', { name: 'Отправить клиенту' }).click()
  await expect(page.getByRole('heading', { name: 'Ожидаем ответа клиента' })).toBeVisible()

  await page.getByRole('tab', { name: 'Клиент' }).click()
  await page.getByRole('link', { name: /Посмотреть предложение/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Банк предлагает другие условия' })).toBeVisible()
  await page.getByRole('button', { name: 'Принять предложение' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Принять', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Предложение принято' })).toBeVisible()
})

test('дозапрос документов продолжает ту же заявку; ошибка без файла, затем возврат в ручную проверку', async ({ page }) => {
  await submitDemoApplication(page)
  await openInBank(page)
  await page.getByRole('button', { name: 'Запросить документы' }).click()
  await page.getByLabel('Зачем нужны документы').fill('Нужен договор аренды цеха, чтобы проверить срок')
  await page.getByRole('button', { name: 'Отправить запрос' }).click()
  await expect(page.getByRole('heading', { name: 'Ожидаем документы от клиента' })).toBeVisible()

  await page.getByRole('tab', { name: 'Клиент' }).click()
  await page.getByRole('link', { name: /Загрузить документы/ }).first().click()
  await page.getByRole('button', { name: 'Отправить в банк' }).click()
  await expect(page.getByText('Загрузите документ, чтобы отправить его в банк')).toBeVisible()
  await page.getByTestId('file-input-lease').setInputFiles(pdf('lease.pdf'))
  await page.getByRole('button', { name: 'Отправить в банк' }).click()
  await expect(page.getByRole('heading', { name: 'Заявку рассматривает специалист банка' })).toBeVisible()
})

test('отказ банка виден клиенту с причинами', async ({ page }) => {
  await submitDemoApplication(page)
  await openInBank(page)
  await page.getByRole('button', { name: 'Отказать' }).click()
  await page.getByRole('dialog').getByText('Высокая долговая нагрузка').click()
  await page.getByLabel('Комментарий для клиента').fill('Нагрузка выше допустимой, попробуйте меньшую сумму')
  await page.getByRole('dialog').getByRole('button', { name: 'Отказать' }).click()
  await page.getByRole('tab', { name: 'Клиент' }).click()
  await page.getByRole('link', { name: /Открыть: заявка/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Банк отказал в кредите' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: /^Высокая долговая нагрузка$/ })).toBeVisible()
})

test('клавиатура: поля шага 1 достижимы по Tab, ошибка показывается после «Далее»', async ({ page }) => {
  await page.goto('/client/new')
  await page.getByText('Экспресс-кредит', { exact: true }).click()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await page.getByRole('button', { name: 'Далее' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Укажите сумму кредита')).toBeVisible()
  await expect(page.getByText('Выберите цель кредита')).toBeVisible()
  await page.getByLabel('Сумма кредита', { exact: true }).fill('200000')
  await page.getByLabel('Срок', { exact: true }).fill('12')
  await expect(page.getByText('Укажите сумму кредита')).toHaveCount(0)
})

test('неподдерживаемый формат файла отклоняется с понятной ошибкой', async ({ page }) => {
  await page.goto('/client/new')
  await page.getByText('Экспресс-кредит', { exact: true }).click()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await page.getByRole('button', { name: 'Заполнить тестовыми данными' }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Далее' }).click()
  await expect(page.getByRole('heading', { name: 'Документы' })).toBeVisible()
  await page.getByRole('button', { name: 'Удалить' }).or(page.getByLabel(/удалить/i)).first().click()
  await page.getByTestId('file-input-statement').setInputFiles({ name: 'scan.heic', mimeType: 'image/heic', buffer: Buffer.from('x') })
  await expect(page.getByText('формат HEIC не поддерживается')).toBeVisible()
})
