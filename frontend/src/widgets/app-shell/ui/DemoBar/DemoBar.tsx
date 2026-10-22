import { useNavigate } from 'react-router'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import type { Role } from '../AppShell'
import { roleSwitchPath } from '../../model/role-switch'
import './DemoBar.scss'

/**
 * Переключатель ролей для демонстрации. В продукт не переносится: роли там — разные кабинеты с авторизацией.
 * Входит под тестовой учётной записью роли (режим backend) и не является защитой.
 */
export function DemoBar({ role, pathname }: { role: Role; pathname: string }) {
  const navigate = useNavigate()
  return (
    <div className="app-shell__demobar" role="region" aria-label="Демонстрационная панель">
      <div className="app-shell__demobarIn">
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
      </div>
    </div>
  )
}
