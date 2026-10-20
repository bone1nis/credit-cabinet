import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import type { Application } from '@/entities/application'
import { Caption, SectionTitle } from '@/shared/ui'
import './decision.css'
import { ApproveDialog, CounterOfferDialog, DeclineDialog, RequestDocsDialog } from './dialogs'

type Dialog = 'offer' | 'docs' | 'approve' | 'decline' | null

/** Решение аналитика по заявке в «Ручной проверке». Каждое решение требует комментария и попадает в историю. */
export function DecisionPanel({ application, onRefresh }: { application: Application; onRefresh: () => void }) {
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = () => setDialog(null)
  const props = { application, onClose: close, onRefresh }

  return (
    <>
      <SectionTitle>Решение по заявке</SectionTitle>
      <Typography.Text view="primary-medium" tag="p">
        Заявка у специалиста: автоматические проверки и скоринг в демо не выполняются. Выберите исход — клиент сразу увидит его в своём кабинете.
      </Typography.Text>
      <Button view="accent" size={56} block onClick={() => setDialog('offer')}>
        Предложить другие условия
      </Button>
      <Button view="secondary" size={56} block onClick={() => setDialog('docs')}>
        Запросить документы
      </Button>
      <div className="decision__pair">
        <Button view="secondary" size={56} block onClick={() => setDialog('approve')}>
          Одобрить
        </Button>
        <Button view="secondary" size={56} block onClick={() => setDialog('decline')}>
          Отказать
        </Button>
      </div>
      <Caption>Любое решение требует комментария и попадает в историю статусов.</Caption>

      {dialog === 'offer' && <CounterOfferDialog {...props} />}
      {dialog === 'docs' && <RequestDocsDialog {...props} />}
      {dialog === 'approve' && <ApproveDialog {...props} />}
      {dialog === 'decline' && <DeclineDialog {...props} />}
    </>
  )
}
