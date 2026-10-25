import { LoadingSkeleton } from '@/shared/ui'
import { useMemo } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router'
import { Button } from '@alfalab/core-components-button'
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
import { presetForm, useDemoPreset } from '@/entities/demo'
import { Page, useLinkProps } from '@/shared/ui'
import { DraftEditor } from '../DraftEditor'

const isProductId = (value: string | null): value is ProductId => productOrder.includes(value as ProductId)

/**
 * Заявка по шагам: /client/applications/:id/edit?step=1…5.
 * ID новой заявки получен от API. Запись создаётся при первом сохранении.
 */
export function ClientFormPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const productParam = params.get('product')
  const whatParam = params.get('what')?.slice(0, 300) ?? ''
  const link = useLinkProps()
  const { application, loading, notFound, error, reload } = useApplication(id)
  const preset = useDemoPreset()
  const { items, status: listStatus, error: listError, reload: reloadList } = useApplications('client')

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
    // Описание цели, введённое на выборе продукта, не вводится повторно.
    // Запущен сценарий: данные его компании. Реестр для другой компании подтягивается кнопкой «Найти».
    const demo = preset ? presetForm(preset) : undefined
    const merged = demo
      ? { ...prefill, ...demo, company: prefill && prefill.inn === demo.inn ? prefill.company : null }
      : prefill
    return createDraft(productParam, new Date(), whatParam ? { ...merged, what: whatParam } : merged, id)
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

  if (loading || (notFound && isProductId(productParam) && listStatus !== 'ready' && listStatus !== 'error')) {
    return (
      <Page>
        <LoadingSkeleton variant="form" />
      </Page>
    )
  }

  const prefillFailed = notFound && isProductId(productParam) && listStatus === 'error'
  return (
    <Page>
      <Plate
        view={notFound && !prefillFailed ? 'attention' : 'negative'}
        rounded
        title={notFound && !prefillFailed ? 'Заявка не найдена' : 'Не удалось загрузить заявку'}
        buttons={[
          notFound && !prefillFailed ? (
            <Button key="back" view="primary" size={40} {...link('/client')}>К списку заявок</Button>
          ) : (
            <Button key="retry" view="primary" size={40} onClick={() => void (prefillFailed ? reloadList() : reload())}>Повторить</Button>
          ),
        ]}
      >
        {prefillFailed ? listError : notFound ? 'Проверьте ссылку или вернитесь к списку.' : error}
      </Plate>
    </Page>
  )
}
