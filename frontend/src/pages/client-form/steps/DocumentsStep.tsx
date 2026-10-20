import { DocumentSlot } from '@/features/document-upload'
import { Hint, SectionTitle } from '@/shared/ui'
import type { StepProps } from './types'

export function DocumentsStep({ product, documents, errors, setDocument }: StepProps) {
  return (
    <>
      <div className="stack stack--sm">
        <SectionTitle>Документы</SectionTitle>
        <Hint>PDF, JPG или PNG до 20 МБ. Файлы проверяет специалист, повторно их не запросят.</Hint>
      </div>
      <div className="docs">
        {product.documents.map((key) => (
          <DocumentSlot
            key={key}
            documentKey={key}
            attachment={documents[key]}
            error={errors[`doc:${key}`]}
            onChange={(a) => setDocument(key, a)}
          />
        ))}
      </div>
    </>
  )
}
