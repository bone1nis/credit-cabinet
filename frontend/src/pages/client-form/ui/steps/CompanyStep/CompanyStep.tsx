import { Input } from '@alfalab/core-components-input'
import { PhoneInput } from '@alfalab/core-components-phone-input'
import { CompanyLookup } from '@/features/company-lookup'
import { Hint, SectionTitle, SubTitle } from '@/shared/ui'
import type { StepProps } from '../types'

export function CompanyStep({ form, errors, update }: StepProps) {
  return (
    <>
      <div className="stack stack--sm">
        <SectionTitle>Компания</SectionTitle>
        <Hint>Введите ИНН — название, руководителя, ОКВЭД и адрес подставим из ЕГРЮЛ.</Hint>
      </div>

      <CompanyLookup
        inn={form.inn}
        company={form.company}
        errors={errors}
        onChange={({ inn, company }) => update({ inn, company }, 'inn', 'company', 'companyName', 'companyOkved', 'companyAddress', 'registeredAt')}
      />

      <SubTitle>Контактное лицо</SubTitle>
      <div className="fgrid">
        <div className="fgrid__full">
          <Input
            block
            size={56}
            label="ФИО"
            autoComplete="name"
            value={form.contactName}
            error={errors.contactName}
            aria-invalid={errors.contactName ? true : undefined}
            onChange={(e) => update({ contactName: e.target.value }, 'contactName')}
          />
        </div>
        <Input
          block
          size={56}
          label="Должность"
          autoComplete="organization-title"
          value={form.position}
          error={errors.position}
          aria-invalid={errors.position ? true : undefined}
          onChange={(e) => update({ position: e.target.value }, 'position')}
        />
        <PhoneInput
          block
          size={56}
          label="Телефон"
          autoComplete="tel"
          clearableCountryCode={false}
          value={form.phone}
          error={errors.phone}
          aria-invalid={errors.phone ? true : undefined}
          hint={errors.phone ? undefined : 'Позвоним, только если не сможем связаться через кабинет'}
          onChange={(e) => update({ phone: e.target.value }, 'phone')}
        />
      </div>
    </>
  )
}
