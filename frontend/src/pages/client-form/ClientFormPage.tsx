import { useMemo } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
import { Skeleton } from '@alfalab/core-components-skeleton'
import { Plate } from '@alfalab/core-components-plate'
import {
  createDraft,
  isDraft,
  productOrder,
  useApplication,
  useApplications,
  type Application,
  type ProductId,
} from '@/entities/application'
import { Page, useLinkProps } from '@/shared/ui'
import { DraftEditor } from './DraftEditor'

const isProductId = (value: string | null): value is ProductId => productOrder.includes(value as ProductId)

/**
 * Заявка по шагам. Адрес стабилен: /client/applications/:id/edit.
 * Для нового черновика id выдан клиентом, а запись в хранилище создаётся при первом «Далее» или «Сохранить черновик».
 */
export function ClientFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const productParam = params.get('product')
  const link = useLinkProps()
  const { application, loading, notFound, error, reload } = useApplication(id)
  const { items, status: listStatus } = useApplications('client')

  const fresh = useMemo<Application | null>(() => {
    if (!id || !notFound || !isProductId(productParam) || listStatus !== 'ready') return null
    // Данные компании и контакты сохраняются из прошлой заявки клиента.
    const previous = items.find((a) => a.form.company && a.form.contactName)
    const prefill = previous
      ? {
          inn: previous.form.inn,
          company: previous.form.company,
          contactName: previous.form.contactName,
          position: previous.form.position,
          phone: previous.form.phone,
        }
      : undefined
    return createDraft(productParam, new Date(), prefill, id)
    // items намеренно не в зависимостях: черновик создаётся один раз.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, notFound, productParam, listStatus])

  if (application) {
    return isDraft(application) ? (
      <DraftEditor key={application.id} initial={application} />
    ) : (
      <Navigate to={`/client/applications/${application.id}`} replace />
    )
  }
  if (fresh) return <DraftEditor key={fresh.id} initial={fresh} />

  if (loading || (notFound && isProductId(productParam) && listStatus !== 'ready')) {
    return (
      <Page>
        <Skeleton visible>
          <div style={{ height: 320, borderRadius: 16 }} />
        </Skeleton>
      </Page>
    )
  }

  return (
    <Page>
      <Plate
        view={notFound ? 'attention' : 'negative'}
        rounded
        title={notFound ? 'Заявка не найдена' : 'Не удалось загрузить заявку'}
        buttons={[
          notFound ? (
            <Button key="back" view="primary" size={40} {...link('/client')}>К списку заявок</Button>
          ) : (
            <Button key="retry" view="primary" size={40} onClick={() => void reload()}>Повторить</Button>
          ),
        ]}
      >
        {notFound ? 'Возможно, данные демонстрации были сброшены. Начните новую заявку из списка.' : error}
      </Plate>
    </Page>
  )
}
