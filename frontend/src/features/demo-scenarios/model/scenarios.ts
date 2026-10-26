import type { Application } from '@/entities/application'
import type { Scenario, ScenarioStep, StepContext } from './types'

/** Автоматические этапы конвейера: клиенту на них делать нечего. */
const SYSTEM_STAGES: Application['status'][] = ['submitted', 'completeness', 'enrichment', 'scoring', 'decision']
const isSystemStage = (a: Application) => SYSTEM_STAGES.includes(a.status)

const CLIENT_APP = /^\/client\/applications\/([^/]+)/
const BANK_APP = /^\/bank\/applications\/([^/]+)/

const onClientApp = (c: StepContext) => Boolean(c.app && c.path.startsWith(`/client/applications/${c.app.id}`))
const onBankApp = (c: StepContext) => Boolean(c.app && c.path.startsWith(`/bank/applications/${c.app.id}`))
const afterDraft = (a: Application | undefined) => Boolean(a && a.status !== 'draft')
/** Автоматическое решение принято: заявка вышла из черновика и из системных этапов. */
const decided = (a: Application | undefined) => afterDraft(a) && !isSystemStage(a!)
const accepted = (a: Application | undefined) => a?.status === 'signing' || a?.status === 'issued'
const clientApp = (c: StepContext) => (c.app ? `/client/applications/${c.app.id}` : '/client')
const bankApp = (c: StepContext) => (c.app ? `/bank/applications/${c.app.id}` : '/bank')

const chooseProduct = (): ScenarioStep => ({
  id: 'product',
  role: 'client',
  title: 'Выберите кредит',
  todo: 'Выберите кредит с плашкой «Для сценария» и нажмите «Продолжить».',
  isDone: (c) => c.path.endsWith('/edit') || Boolean(c.app),
  goTo: () => '/client/new',
})

const submit = (): ScenarioStep => ({
  id: 'submit',
  role: 'client',
  title: 'Заполните и отправьте заявку',
  todo: 'На каждом шаге формы нажимайте «Заполнить демо-данными», а выписку и документы добавляйте кнопкой «Загрузить демо-файл» — тогда решение совпадёт с описанием сценария. Свои данные вводить можно, но исход может отличаться — гид это подскажет. На «Проверке» дайте согласие и отправьте.',
  isDone: (c) => afterDraft(c.app),
  goTo: (c) => (c.app ? `/client/applications/${c.app.id}/edit` : '/client/new'),
})

const decision = (todo: string): ScenarioStep => ({
  id: 'decision',
  role: 'client',
  title: 'Дождитесь решения банка',
  todo,
  isDone: (c) => decided(c.app),
  goTo: clientApp,
})

export const scenarios: Scenario[] = [
  {
    id: 'approved',
    outcome: 'кредит выдан',
    result: 'Одобрение по правилам, кредит выдан',
    letter: 'A',
    title: 'Успешное получение кредита',
    summary: 'Клиент подаёт заявку, правила банка одобряют её сразу; клиент принимает предложение, подписывает договор и получает кредит.',
    shows: ['Заявка за 5 шагов с обновляемым платежом', 'Автоматическое решение по правилам', 'Принятие и подписание', 'История этапов'],
    companyInn: '7715432109',
    roles: ['client', 'bank'],
    expectedStatuses: ['approved'],
    bind: 'client-draft',
    steps: [
      chooseProduct(),
      submit(),
      decision('Система проверяет заявку сама — это несколько секунд. Статус «Одобрено» появится на странице заявки.'),
      {
        id: 'accept',
        role: 'client',
        title: 'Примите предложение',
        todo: 'Нажмите «Принять предложение» и подтвердите.',
        isDone: (c) => accepted(c.app),
        goTo: clientApp,
      },
      {
        id: 'issued',
        role: 'client',
        title: 'Подпишите договор',
        todo: 'Нажмите «Подписать договор» → «Подписать и получить кредит».',
        isDone: (c) => c.app?.status === 'issued',
        goTo: clientApp,
      },
      {
        id: 'bank-view',
        role: 'bank',
        title: 'Посмотрите заявку глазами банка',
        todo: 'Переключитесь на «Сотрудник банка» и откройте эту заявку в очереди: видны оценка, проверки и вся история.',
        isDone: onBankApp,
        goTo: bankApp,
        optional: true,
      },
    ],
  },
  {
    id: 'declined',
    outcome: 'отказ с причиной',
    result: 'Отказ по стоп-фактору с понятной причиной',
    letter: 'B',
    title: 'Отказ с объяснением причин',
    summary: 'Молодой бизнес получает отказ по стоп-фактору — и видит понятную причину и что делать дальше, а не технический код.',
    shows: ['Диагностика препятствий', 'Причины отказа простым языком', 'Раздел «Что дальше»', 'Решение без участия человека'],
    companyInn: '7725987650',
    roles: ['client', 'bank'],
    expectedStatuses: ['declined'],
    bind: 'client-draft',
    steps: [
      chooseProduct(),
      submit(),
      decision('Система проверяет заявку сама — это несколько секунд.'),
      {
        id: 'reasons',
        role: 'client',
        title: 'Изучите причины отказа',
        todo: 'На странице заявки прочитайте блок «Что не проходит» и «Что дальше» — причины описаны человеческим языком.',
        isDone: (c) => c.app?.status === 'declined' && onClientApp(c),
        goTo: clientApp,
      },
      {
        id: 'bank-view',
        role: 'bank',
        title: 'Посмотрите отказ глазами банка',
        todo: 'Переключитесь на «Сотрудник банка»: в карточке видны те же причины и решение по правилам.',
        isDone: onBankApp,
        goTo: bankApp,
        optional: true,
      },
    ],
  },
  {
    id: 'alternatives',
    outcome: 'кредит выдан',
    result: 'Ручная проверка, проверенные варианты, предложение сотрудника, выдача',
    letter: 'C',
    title: 'Альтернативные условия',
    summary: 'Запрошенная сумма велика для выручки. Банк считает до двух проверенных вариантов; клиент сравнивает и выбирает, сотрудник отправляет предложение, клиент принимает.',
    shows: ['Карта решений и сравнение вариантов', 'Ручная проверка сотрудником', 'Роль клиента и роль сотрудника', 'Ответ клиента → предложение банка'],
    companyInn: '7701234567',
    roles: ['client', 'bank'],
    expectedStatuses: ['manual_review'],
    bind: 'client-draft',
    steps: [
      chooseProduct(),
      submit(),
      decision('Правила передают заявку специалисту: оценка в пограничной зоне. Подождите несколько секунд — появятся «Проверенные варианты».'),
      {
        id: 'pick',
        role: 'client',
        title: 'Выберите вариант',
        todo: 'Прокрутите страницу заявки вниз до «Карты решений» — в последнем узле «Проверенные варианты» два предложения банка. Нажмите «Показать детали» у подходящего, сравните платёж и переплату и нажмите «Выбрать: …».',
        isDone: (c) => c.app?.navigator?.response?.kind === 'select' || c.app?.status === 'counter_offer' || accepted(c.app),
        goTo: clientApp,
      },
      {
        id: 'bank-open',
        role: 'bank',
        title: 'Откройте заявку как сотрудник',
        todo: 'Переключитесь на «Сотрудник банка» → «Очередь заявок» → откройте заявку с пометкой «Клиент ответил».',
        isDone: onBankApp,
        goTo: bankApp,
      },
      {
        id: 'bank-offer',
        role: 'bank',
        title: 'Отправьте предложение',
        todo: 'В блоке «Ответ клиента» нажмите «Предложить выбранные клиентом условия», напишите комментарий для клиента (от 20 символов) и нажмите «Отправить клиенту».',
        isDone: (c) => c.app?.status === 'counter_offer' || accepted(c.app),
        goTo: bankApp,
      },
      {
        id: 'accept',
        role: 'client',
        title: 'Примите предложение',
        todo: 'Вернитесь в роль «Клиент» → «Принять предложение» → «Принять».',
        isDone: (c) => accepted(c.app),
        goTo: clientApp,
      },
      {
        id: 'issued',
        role: 'client',
        title: 'Подпишите договор',
        todo: 'Нажмите «Подписать договор» → «Подписать и получить кредит».',
        isDone: (c) => c.app?.status === 'issued',
        goTo: clientApp,
      },
    ],
  },
  {
    id: 'client-declines',
    outcome: 'причина у сотрудника',
    result: 'Ответ «ни один не подходит» с причиной виден сотруднику',
    letter: 'D',
    title: 'Отказ клиента от предложения',
    summary: 'Ни один проверенный вариант не подходит: клиент указывает причину, а сотрудник видит её в карточке заявки — выбор клиента не теряется.',
    shows: ['Ответ «ни один не подходит» с причиной', 'Сохранение ответа клиента', 'Видимость ответа для сотрудника', 'Заявка остаётся у банка'],
    companyInn: '7701234567',
    roles: ['client', 'bank'],
    expectedStatuses: ['manual_review'],
    bind: 'client-draft',
    steps: [
      chooseProduct(),
      submit(),
      decision('Правила передают заявку специалисту. Подождите несколько секунд — появятся «Проверенные варианты».'),
      {
        id: 'not-suitable',
        role: 'client',
        title: 'Откажитесь от вариантов',
        todo: 'В блоке «Проверенные варианты» нажмите «Ни один не подходит», выберите причину и сохраните.',
        isDone: (c) => c.app?.navigator?.response?.kind === 'not_suitable',
        goTo: clientApp,
      },
      {
        id: 'bank-sees',
        role: 'bank',
        title: 'Проверьте ответ глазами сотрудника',
        todo: 'Переключитесь на «Сотрудник банка» и откройте заявку: вверху блок «Ответ клиента» с причиной.',
        isDone: (c) => onBankApp(c) && c.app?.navigator?.response?.kind === 'not_suitable',
        goTo: bankApp,
      },
    ],
  },
  {
    id: 'staff',
    outcome: 'следующий статус',
    result: 'Решение сотрудника и переход заявки в следующий статус',
    letter: 'E',
    title: 'Работа сотрудника банка',
    summary: 'Сотрудник открывает заявку на ручной проверке, видит объяснение решения и действия клиента, принимает решение — заявка уходит на следующий этап.',
    shows: ['Очередь заявок', 'Карта решений и оценка риска', 'Решение сотрудника', 'Переход в следующий статус'],
    companyInn: '7701234567',
    roles: ['bank', 'client'],
    expectedStatuses: ['manual_review'],
    bind: 'bank-open',
    steps: [
      {
        id: 'queue',
        role: 'bank',
        title: 'Откройте очередь заявок',
        todo: 'Вы в роли сотрудника банка. В очереди ищите заявку со статусом «Ручная проверка». Если её нет — создайте тестовые заявки кнопкой ниже или пройдите сценарий C.',
        action: 'generate-applications',
        isDone: (c) => c.path === '/bank' || c.path.startsWith('/bank/applications/'),
        goTo: () => '/bank',
      },
      {
        id: 'open',
        role: 'bank',
        title: 'Откройте заявку на ручной проверке',
        todo: 'Нажмите «Открыть» у заявки на ручной проверке. Изучите карту решений, оценку риска и ответ клиента.',
        isDone: (c) => onBankApp(c) && c.app?.status === 'manual_review',
        goTo: () => '/bank',
      },
      {
        id: 'decide',
        role: 'bank',
        title: 'Примите решение',
        todo: 'Внизу выберите действие: предложить условия, одобрить, запросить документы или отказать — и подтвердите.',
        isDone: (c) => c.done.has('open') && Boolean(c.app) && c.app!.status !== 'manual_review',
        goTo: bankApp,
      },
      {
        id: 'client-view',
        role: 'client',
        title: 'Посмотрите результат глазами клиента',
        todo: 'Переключитесь на «Клиент»: новый статус и ваш комментарий видны в заявке.',
        isDone: onClientApp,
        goTo: clientApp,
        optional: true,
      },
    ],
  },
  {
    id: 'counter-offer',
    outcome: 'кредит выдан',
    result: 'Банк предлагает другие условия сразу, кредит выдан после принятия',
    letter: 'F',
    title: 'Другие условия по правилам',
    summary: 'Оценка хорошая, но по запрошенным условиям долговая нагрузка выше порога. Правила банка сами предлагают сумму и срок, которые проходят, — клиент сравнивает и принимает.',
    shows: ['Сравнение «запрошено и предложено»', 'Решение по правилам без сотрудника', 'Принятие предложения', 'Подписание'],
    companyInn: '6658123450',
    roles: ['client', 'bank'],
    expectedStatuses: ['counter_offer'],
    bind: 'client-draft',
    steps: [
      chooseProduct(),
      submit(),
      decision('Правила банка считают допустимые условия сами — это несколько секунд. Появится блок «Банк предлагает другие условия».'),
      {
        id: 'accept',
        role: 'client',
        title: 'Сравните и примите предложение',
        todo: 'Сравните «Вы запросили» и «Предложение банка», затем нажмите «Принять предложение» → «Принять».',
        isDone: (c) => accepted(c.app),
        goTo: clientApp,
      },
      {
        id: 'issued',
        role: 'client',
        title: 'Подпишите договор',
        todo: 'Нажмите «Подписать договор» → «Подписать и получить кредит».',
        isDone: (c) => c.app?.status === 'issued',
        goTo: clientApp,
      },
      {
        id: 'bank-view',
        role: 'bank',
        title: 'Посмотрите заявку глазами банка',
        todo: 'Переключитесь на «Сотрудник банка»: видны оценка, расчёт предложения и история.',
        isDone: onBankApp,
        goTo: bankApp,
        optional: true,
      },
    ],
  },
]

export const findScenario = (id: string | null | undefined) => scenarios.find((s) => s.id === id)

/** Заявка, на которую указывает маршрут: id для привязки запуска. */
export function applicationIdFromPath(scenario: Scenario, path: string): string | null {
  const match = (scenario.bind === 'bank-open' ? BANK_APP : CLIENT_APP).exec(path)
  if (!match) return null
  // Привязываемся к черновику клиента только на странице редактирования — чужие заявки из списка не подхватываем.
  if (scenario.bind === 'client-draft' && !path.endsWith('/edit')) return null
  return decodeURIComponent(match[1])
}
