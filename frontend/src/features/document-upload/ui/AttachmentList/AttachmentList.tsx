import { useState } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Typography } from '@alfalab/core-components-typography'
import { DocumentMIcon } from '@alfalab/icons-glyph/DocumentMIcon'
import { documentCatalog, fileRepository, type Attachment, type DocumentKey } from '@/entities/application'
import { FieldError } from '@/shared/ui'
import { fileSize } from '@/shared/lib'
import './AttachmentList.scss'

/** Только чтение: документы отправленной заявки. Скачать можно настоящий файл; демонстрационное имя — без кнопки. */
export function AttachmentList({ documents }: { documents: Partial<Record<DocumentKey, Attachment>> }) {
  const [error, setError] = useState<string | null>(null)
  const entries = (Object.entries(documents) as [DocumentKey, Attachment][]).filter(([, file]) => file)

  async function download(file: Attachment) {
    setError(null)
    try {
      await fileRepository.download(file)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось скачать файл')
    }
  }

  if (!entries.length) return <Typography.Text view="primary-medium" color="secondary">Документы не приложены.</Typography.Text>
  return (
    <>
      <ul className="attachment-list__list">
        {entries.map(([key, file]) => (
          <li key={key}>
            <DocumentMIcon aria-hidden />
            <div className="attachment-list__body">
              <Typography.Text view="primary-medium" weight="medium" tag="div">{documentCatalog[key].short}</Typography.Text>
              <Typography.Text view="primary-small" color="secondary">
                {file.name} · {fileSize(file.size)}{file.demo ? ' · демонстрационное имя, файл не загружался' : ''}
              </Typography.Text>
            </div>
            {!file.demo && (
              <Button view="text" size={40} onClick={() => void download(file)} aria-label={`Скачать: ${file.name}`}>Скачать</Button>
            )}
          </li>
        ))}
      </ul>
      <FieldError>{error ?? undefined}</FieldError>
    </>
  )
}
