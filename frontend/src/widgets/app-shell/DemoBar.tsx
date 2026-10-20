import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Status } from '@alfalab/core-components-status'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { Typography } from '@alfalab/core-components-typography'
import { invalidateApplications, resetDemoData, useApplications } from '@/entities/application'
import { useToast } from '@/shared/ui'
import { demoHint } from './demo-hint'
import type { Role } from './AppShell'
import { roleSwitchPath } from './role-switch'

/** Подсказка следующего шага. Отдельный компонент: список заявок запрашивается только после входа. */
function DemoHint({ role, pathname }: { role: Role; pathname: string }) {
  const { items } = useApplications(role)
  return (
    <Typography.Text view="primary-small" color="secondary" className="demobar__hint" tag="span" aria-live="polite">
      {demoHint(role, pathname, items)}
    </Typography.Text>
  )
}

/**
 * Демонстрационная панель. В продукт не переносится: роли там — разные кабинеты с авторизацией.
 * Переключатель ролей входит под тестовой учётной записью роли (режим backend) и не является защитой.
 */
export function DemoBar({ role, pathname, ready }: { role: Role; pathname: string; ready: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [resetting, setResetting] = useState(false)

  async function reset(emptyClient: boolean) {
    if (resetting) return
    setResetting(true)
    try {
      await resetDemoData({ emptyClient })
      invalidateApplications()
      // Полная перезагрузка: сбрасывает локальное состояние всех открытых экранов.
      window.location.assign('/client')
    } catch (e) {
      setResetting(false)
      toast.show(e instanceof Error ? e.message : 'Не удалось сбросить данные')
    }
  }

  return (
    <div className="demobar" role="region" aria-label="Демонстрационная панель">
      <div className="demobar__in">
        <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
          Демо
        </Status>
        <Tabs
          view="secondary"
          size="s"
          selectedId={role}
          onChange={(_, { selectedId }) => {
            const nextRole: Role = selectedId === 'bank' ? 'bank' : 'client'
            void navigate(roleSwitchPath(nextRole, pathname))
          }}
          aria-label="Роль в демонстрации"
        >
          <Tab id="client" title="Клиент" />
          <Tab id="bank" title="Сотрудник банка" />
        </Tabs>
        {ready ? <DemoHint role={role} pathname={pathname} /> : <span className="demobar__hint" />}
        <div className="demobar__actions">
          <Button view="secondary" size={40} loading={resetting} onClick={() => void reset(true)}>
            Клиент без заявок
          </Button>
          <Button view="secondary" size={40} loading={resetting} onClick={() => void reset(false)}>
            Сбросить демо-данные
          </Button>
        </div>
      </div>
    </div>
  )
}
