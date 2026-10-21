import { useEffect, useRef, useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Input } from '@alfalab/core-components-input'
import { Plate } from '@alfalab/core-components-plate'
import { Skeleton } from '@alfalab/core-components-skeleton'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import { companyAge, type CompanyInfo } from '@/entities/application'
import { Caption, DefList, FieldError, SubTitle } from '@/shared/ui'
import { digits } from '@/shared/lib'
import { lookupCompany } from './api/lookup'
import './company-lookup.css'

interface Props {
  inn: string
  company: CompanyInfo | null
  errors: Record<string, string>
  onChange: (value: { inn: string; company: CompanyInfo | null }) => void
}

type Search = { kind: 'idle' } | { kind: 'loading' } | { kind: 'notfound'; inn: string } | { kind: 'error'; message: string }

/** Поиск компании по ИНН с ручным вводом, если реестр ничего не вернул. */
export function CompanyLookup({ inn, company, errors, onChange }: Props) {
  const [search, setSearch] = useState<Search>({ kind: 'idle' })
  const requestId = useRef(0)
  useEffect(() => () => void (requestId.current += 1), [])

  const manual = company?.source === 'manual'

  function changeInn(value: string) {
    const next = digits(value).slice(0, 12)
    requestId.current += 1
    setSearch({ kind: 'idle' })
    // Смена ИНН сбрасывает найденную запись, но не ручной ввод.
    onChange({ inn: next, company: company?.source === 'manual' ? { ...company, inn: next } : null })
  }

  async function find() {
    if (digits(inn).length !== 10 && digits(inn).length !== 12) {
      setSearch({ kind: 'error', message: 'ИНН — 10 цифр для организации или 12 для ИП' })
      return
    }
    const id = ++requestId.current
    setSearch({ kind: 'loading' })
    try {
      const found = await lookupCompany(inn)
      if (id !== requestId.current) return
      if (found) {
        setSearch({ kind: 'idle' })
        onChange({ inn, company: found })
      } else setSearch({ kind: 'notfound', inn })
    } catch (e) {
      if (id !== requestId.current) return
      setSearch({ kind: 'error', message: e instanceof Error ? e.message : 'Не удалось выполнить поиск' })
    }
  }

  function startManual() {
    setSearch({ kind: 'idle' })
    onChange({
      inn,
      company: {
        source: 'manual',
        inn,
        name: company?.name ?? '',
        okved: company?.okved ?? '',
        address: company?.address ?? '',
        registeredAt: company?.registeredAt ?? '',
      },
    })
  }

  const patchManual = (patch: Partial<CompanyInfo>) => company && onChange({ inn, company: { ...company, ...patch } })
  const innError = errors.inn ?? (search.kind === 'error' ? search.message : undefined)

  return (
    <div className="stack">
      <div>
        <div className="company-lookup__inn">
          <div className="company-lookup__field">
            <Input
              block
              size={56}
              label="ИНН организации или ИП"
              inputMode="numeric"
              maxLength={12}
              autoComplete="off"
              value={inn}
              error={innError}
              aria-invalid={innError ? true : undefined}
              hint={innError ? undefined : '10 цифр для организации, 12 — для ИП. Тестовый ИНН: 7701234567'}
              onChange={(e) => changeInn(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  void find()
                }
              }}
            />
          </div>
          <Button view="secondary" size={56} onClick={() => void find()} loading={search.kind === 'loading'}>
            Найти
          </Button>
        </div>
      </div>

      {search.kind === 'loading' && (
        <div className="company-card" aria-busy="true">
          <Typography.Text view="primary-medium" color="secondary" role="status">
            Ищем компанию в ЕГРЮЛ…
          </Typography.Text>
          <Skeleton visible>
            <div className="company-lookup__skeleton" />
          </Skeleton>
        </div>
      )}

      {company?.source === 'registry' && (
        <div className="company-card">
          <div className="row-between">
            <div>
              <SubTitle>{company.name}</SubTitle>
              <Typography.Text view="primary-medium" color="secondary">
                ИНН {company.inn} · ОГРН {company.ogrn}
              </Typography.Text>
            </div>
            <Status view="muted-alt" color="green" uppercase={false} className="cabinet-status-green">
              Действующая
            </Status>
          </div>
          <DefList
            items={[
              { label: 'Руководитель', value: company.director },
              { label: 'Дата регистрации', value: `${company.registeredAt} · ${companyAge(company.registeredAt)}` },
              { label: 'Основной ОКВЭД', value: company.okved },
              { label: 'Юридический адрес', value: company.address },
            ]}
          />
          <div className="row-between">
            <Caption>Источник — ЕГРЮЛ. Демонстрация: показаны тестовые данные, реальный запрос не выполняется.</Caption>
            <Button view="text" size={40} onClick={startManual}>
              Данные неверны — ввести вручную
            </Button>
          </div>
        </div>
      )}

      {search.kind === 'notfound' && (
        <Plate
          view="attention"
          rounded
          title={`Компания с ИНН ${search.inn} не найдена`}
          buttons={[
            <Button key="manual" view="primary" size={40} onClick={startManual}>
              Заполнить вручную
            </Button>,
          ]}
        >
          Проверьте ИНН или заполните данные компании вручную — заявку это не задержит.
        </Plate>
      )}

      {manual && company && (
        <div className="fgrid">
          <div className="fgrid__full">
            <Input
              block
              size={56}
              label="Полное название"
              value={company.name}
              error={errors.companyName}
              aria-invalid={errors.companyName ? true : undefined}
              onChange={(e) => patchManual({ name: e.target.value })}
            />
          </div>
          <Input
            block
            size={56}
            label="Основной ОКВЭД"
            value={company.okved}
            error={errors.companyOkved}
            aria-invalid={errors.companyOkved ? true : undefined}
            onChange={(e) => patchManual({ okved: e.target.value })}
          />
          <Input
            block
            size={56}
            label="Дата регистрации"
            placeholder="ДД.ММ.ГГГГ"
            inputMode="numeric"
            value={company.registeredAt}
            error={errors.registeredAt}
            aria-invalid={errors.registeredAt ? true : undefined}
            hint={errors.registeredAt ? undefined : 'ДД.ММ.ГГГГ, можно не указывать'}
            onChange={(e) => patchManual({ registeredAt: e.target.value })}
          />
          <div className="fgrid__full">
            <Input
              block
              size={56}
              label="Юридический адрес"
              value={company.address}
              error={errors.companyAddress}
              aria-invalid={errors.companyAddress ? true : undefined}
              onChange={(e) => patchManual({ address: e.target.value })}
            />
          </div>
        </div>
      )}

      <FieldError>{errors.company}</FieldError>
    </div>
  )
}
