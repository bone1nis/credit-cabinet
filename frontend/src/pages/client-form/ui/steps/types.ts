import type { ApplicationForm, Attachment, DocumentKey, Product } from '@/entities/application'

export interface StepProps {
  /** id заявки — для расчётов по сохранённому черновику (стресс-тест). */
  applicationId?: string
  product: Product
  form: ApplicationForm
  documents: Partial<Record<DocumentKey, Attachment>>
  errors: Record<string, string>
  /** Изменяет поля анкеты и сбрасывает ошибки перечисленных ключей. */
  update: (patch: Partial<ApplicationForm>, ...clear: string[]) => void
  setDocument: (key: DocumentKey, attachment: Attachment | undefined) => void
}
