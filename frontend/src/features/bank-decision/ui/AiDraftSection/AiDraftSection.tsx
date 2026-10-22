import { Button } from '@alfalab/core-components-button'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import {
  applicationCommands,
  documentCatalog,
  supportsAiDraft,
  type AiDraft,
  type Application,
} from '@/entities/application'
import { months, rub, useOperation } from '@/shared/lib'
import { Caption, Eyebrow, FieldError, Note, SkeletonLines, SubTitle } from '@/shared/ui'
import './AiDraftSection.scss'

export type DecisionDialog = 'offer' | 'docs' | 'approve' | 'decline'

const dialogOf: Record<AiDraft['recommendation'], DecisionDialog> = {
  approve: 'approve',
  counter_offer: 'offer',
  request_documents: 'docs',
  decline: 'decline',
}

function recommendationText(d: AiDraft) {
  switch (d.recommendation) {
    case 'approve':
      return 'Одобрить на запрошенных условиях'
    case 'counter_offer':
      return `Предложить другие условия: ${rub(d.amount ?? 0)} на ${months(d.term ?? 0)}`
    case 'request_documents':
      return `Запросить документы: ${d.documents.map((k) => documentCatalog[k].short.toLowerCase()).join(', ')}`
    case 'decline':
      return 'Отказать'
  }
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <Typography.Text view="primary-small" weight="bold" tag="div">{title}</Typography.Text>
      <ul className="ul">
        {items.map((item) => (
          <li key={item}><Typography.Text view="primary-small">{item}</Typography.Text></li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Черновик решения: сначала работает ИИ (или, если он недоступен, правила — это явно написано),
 * затем сотрудник проверяет и правит. Только режим backend.
 */
export function AiDraftSection({ application, onUse }: { application: Application; onUse: (dialog: DecisionDialog) => void }) {
  const prepare = useOperation(async () => {
    await applicationCommands.prepareAiDraft(application.id)
  })
  if (!supportsAiDraft) return null
  const draft = application.aiDraft

  if (!draft) {
    return (
      <div className="decision__aidraft" role="status" aria-live="polite" aria-busy="true">
        <SubTitle>Черновик решения</SubTitle>
        <Typography.Text view="primary-medium" color="secondary" tag="p">
          Черновик готовится: он появится здесь сам, обычно за несколько секунд.
        </Typography.Text>
        <SkeletonLines />
        <div>
          <Button view="secondary" size={40} loading={prepare.pending} onClick={() => void prepare.run()}>
            Подготовить сейчас
          </Button>
        </div>
        <FieldError>{prepare.error ?? undefined}</FieldError>
      </div>
    )
  }

  const llm = draft.source === 'llm'
  return (
    <div className="decision__aidraft">
      <div className="row-between">
        <SubTitle>Черновик решения</SubTitle>
        <Status view="muted-alt" color={llm ? 'blue' : 'orange'} uppercase={false} className={llm ? 'cabinet-status-blue' : 'cabinet-status-orange'}>
          {llm ? `ИИ · ${draft.model}` : 'По правилам, не нейросеть'}
        </Status>
      </div>
      <Typography.Text view="primary-medium" weight="bold" tag="p">{recommendationText(draft)}</Typography.Text>
      <Note title="Текст клиенту">
        <Typography.Text view="primary-small" tag="p">«{draft.commentForClient}»</Typography.Text>
      </Note>
      {(draft.rationale.length > 0 || draft.risks.length > 0) && (
        <details className="decision__more">
          <summary>Почему и какие риски</summary>
          <List title="Почему" items={draft.rationale} />
          <List title="Риски" items={draft.risks} />
        </details>
      )}
      <List title="Проверьте вручную" items={draft.verify} />
      <Button view="primary" size={40} block onClick={() => onUse(dialogOf[draft.recommendation])}>
        Использовать черновик
      </Button>
      <Eyebrow>Решение принимаете вы</Eyebrow>
      <Caption>Поля в окне решения можно изменить перед отправкой клиенту. Ответ ИИ проверяется теми же правилами, что и ваше решение.</Caption>
    </div>
  )
}
