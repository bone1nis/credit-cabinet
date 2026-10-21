import { useNavigate } from 'react-router'
import { Status } from '@alfalab/core-components-status'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import { Typography } from '@alfalab/core-components-typography'
import { useApplications } from '@/entities/application'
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
  return (
    <div className="demobar" role="region" aria-label="Демонстрационная панель">
      <div className="demobar__in">
        <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
          Демо · роль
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
      </div>
    </div>
  )
}
