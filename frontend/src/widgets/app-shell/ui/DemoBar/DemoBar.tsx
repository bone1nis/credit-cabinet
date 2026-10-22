import { useNavigate } from 'react-router'
import { Tab, Tabs } from '@alfalab/core-components-tabs'
import type { Role } from '../AppShell'
import { roleHome } from '../../model/role-switch'
import './DemoBar.scss'

/**
 * Переключатель ролей для демонстрации. В продукт не переносится: роли там — разные кабинеты с авторизацией.
 * Входит под тестовой учётной записью роли (режим backend) и не является защитой.
 */
export function DemoBar({ role }: { role: Role }) {
  const navigate = useNavigate()
  return (
    <div className="app-shell__demobar" role="region" aria-label="Демонстрационная панель">
      <div className="app-shell__demobarIn">
        <span className="app-shell__demoLabel">Демо<span className="app-shell__demoWide">-режим · роль</span>:</span>
        <div className="app-shell__demoTabs">
        <Tabs
          view="secondary"
          size="s"
          selectedId={role}
          onChange={(_, { selectedId }) => {
            const nextRole: Role = selectedId === 'bank' ? 'bank' : 'client'
            void navigate(roleHome(nextRole))
          }}
          aria-label="Роль в демонстрации"
        >
          <Tab id="client" title="Клиент" />
          <Tab id="bank" title="Сотрудник банка" />
        </Tabs>
        </div>
        <span className="app-shell__demoNote">Тестовые данные<span className="app-shell__demoWide">: компании и заявки синтетические</span></span>
      </div>
    </div>
  )
}
