import type { Application } from '@/entities/application'
import type { DemoRole, DemoRun } from '@/entities/demo'

export interface StepContext {
  /** Текущий маршрут (pathname). */
  path: string
  /** Заявка, к которой привязан запуск; undefined, пока её нет или она не загружена. */
  app: Application | undefined
  run: DemoRun
  /** Шаги, уже засчитанные раньше. */
  done: ReadonlySet<string>
}

export interface ScenarioStep {
  id: string
  role: DemoRole
  title: string
  /** Что сделать сейчас — одна короткая инструкция. */
  todo: string
  /** Выполнен ли шаг по реальным данным: маршрут, статус и история заявки. Не зависит от кнопки «Далее». */
  isDone: (c: StepContext) => boolean
  /** Экран, на который ведёт «Перейти»; null — переходить некуда. */
  goTo?: (c: StepContext) => string | null
  /** Необязательный шаг: не входит в прогресс. */
  optional?: boolean
  /** Кнопка рядом с инструкцией: реальная операция backend, которая готовит данные для шага. */
  action?: 'generate-applications'
  /** Подсказка со ссылкой на тестовый файл. */
  file?: { href: string; label: string }
}

export interface Scenario {
  id: string
  letter: string
  title: string
  summary: string
  /** Какие возможности продукта показывает сценарий. */
  shows: string[]
  /** Какой результат увидит пользователь. */
  result: string
  /** Короткий итог для подписи в конце маршрута на схеме процесса. */
  outcome: string
  /** Компания сценария: на ней воспроизводится описанный исход. */
  companyInn: string
  roles: DemoRole[]
  /** Статусы после автоматического решения, при которых сценарий идёт как описано. */
  expectedStatuses: Application['status'][]
  /** Откуда берётся заявка: новый черновик клиента или заявка, открытая сотрудником. */
  bind: 'client-draft' | 'bank-open'
  steps: ScenarioStep[]
}
