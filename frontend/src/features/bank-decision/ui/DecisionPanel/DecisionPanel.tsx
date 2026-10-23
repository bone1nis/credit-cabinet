import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import type { Application } from '@/entities/application'
import { Caption, SectionTitle } from '@/shared/ui'
import { AiDraftSection, type DecisionDialog } from '../AiDraftSection'
import { ApproveDialog, CounterOfferDialog, DeclineDialog, RequestDocsDialog } from '../DecisionDialogs'
import './DecisionPanel.scss'

/** Решение аналитика по заявке в «Ручной проверке». Каждое решение требует комментария и попадает в историю. */
export function DecisionPanel({ application, onRefresh }: { application: Application; onRefresh: () => void }) {
  const [dialog, setDialog] = useState<DecisionDialog | null>(null)
  // Условия черновика подставляются первыми только если сотрудник сам нажал «Использовать черновик».
  const [prefer, setPrefer] = useState<'draft' | undefined>()
  const close = () => setDialog(null)
  const props = { application, draft: application.aiDraft ?? null, onClose: close, onRefresh }

  return (
    <>
      <SectionTitle>Решение по заявке</SectionTitle>
      <Typography.Text view="primary-medium" tag="p">
        Заявка в ручной проверке: система передала её специалисту. Выберите исход — клиент сразу увидит его в своём кабинете.
      </Typography.Text>
      <AiDraftSection application={application} onUse={(d) => { setPrefer('draft'); setDialog(d) }} />
      {/* Главное действие — «Использовать черновик» (если он есть); четыре исхода равноправны. */}
      <div className="decision__grid">
        <Button view="secondary" size={56} block onClick={() => { setPrefer(undefined); setDialog('offer') }}>
          Предложить другие условия
        </Button>
        <Button view="secondary" size={56} block onClick={() => setDialog('docs')}>
          Запросить документы
        </Button>
        <Button view="secondary" size={56} block onClick={() => setDialog('approve')}>
          Одобрить
        </Button>
        <Button view="secondary" size={56} block onClick={() => setDialog('decline')}>
          Отказать
        </Button>
      </div>
      <Caption>Любое решение требует комментария и попадает в историю статусов.</Caption>

      {dialog === 'offer' && <CounterOfferDialog {...props} prefer={prefer} />}
      {dialog === 'docs' && <RequestDocsDialog {...props} />}
      {dialog === 'approve' && <ApproveDialog {...props} />}
      {dialog === 'decline' && <DeclineDialog {...props} />}
    </>
  )
}
