import { useId, useRef, useState, type ComponentProps } from 'react'
import { Button } from '@alfalab/core-components-button'
import { Dropzone } from '@alfalab/core-components-dropzone'
import { FileUploadItem } from '@alfalab/core-components-file-upload-item'
import { Status } from '@alfalab/core-components-status'
import { Typography } from '@alfalab/core-components-typography'
import {
  ACCEPTED_EXTENSIONS,
  STATEMENT_EXTENSIONS,
  demoDocumentFile,
  documentCatalog,
  fetchDemoFile,
  fileRepository,
  type Attachment,
  type DocumentKey,
} from '@/entities/application'
import { FieldError } from '@/shared/ui'
import { fileSize, useAriaPatch } from '@/shared/lib'
import './DocumentSlot.scss'

interface Props {
  documentKey: DocumentKey
  attachment?: Attachment
  /** Ошибка проверки формы (обязательный документ не загружен). */
  error?: string
  required?: boolean
  disabled?: boolean
  onChange: (attachment: Attachment | undefined) => void
}

/** FileUploadItem — составной компонент: без дочерних частей он пуст. */
function FileItem(props: ComponentProps<typeof FileUploadItem>) {
  return (
    <FileUploadItem {...props}>
      <FileUploadItem.StatusControl />
      <FileUploadItem.Content />
      <FileUploadItem.Actions />
    </FileUploadItem>
  )
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'uploading'; name: string }
  | { kind: 'failed'; name: string; message: string }

/** Слот загрузки одного документа: зона, прогресс, успех, ошибка. Файл можно выбрать кнопкой или перетащить. */
export function DocumentSlot({ documentKey, attachment, error, disabled, required = true, onChange }: Props) {
  const info = documentCatalog[documentKey]
  const inputRef = useRef<HTMLInputElement>(null)
  const errorId = useId()
  const slotRef = useRef<HTMLDivElement>(null)
  // Иконка оверлея перетаскивания в Core Dropzone — картинка без текста; зона уже названа.
  useAriaPatch(slotRef, 'svg[role="img"]', { 'aria-hidden': 'true' })
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [downloadError, setDownloadError] = useState<string | null>(null)

  async function upload(file: File | undefined) {
    if (!file || disabled) return
    setPhase({ kind: 'uploading', name: file.name })
    try {
      const saved = await fileRepository.upload(file)
      setPhase({ kind: 'idle' })
      onChange(saved)
    } catch (e) {
      setPhase({ kind: 'failed', name: file.name, message: e instanceof Error ? e.message : 'Не удалось загрузить файл' })
    }
  }

  async function download(file: Attachment) {
    setDownloadError(null)
    try {
      await fileRepository.download(file)
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : 'Не удалось скачать файл')
    }
  }

  const pickFile = () => inputRef.current?.click()
  // Тестовый файл проходит тот же путь загрузки, что и выбранный вручную.
  async function uploadDemo() {
    try {
      await upload(await fetchDemoFile(demoDocumentFile(documentKey)))
    } catch (e) {
      setPhase({ kind: 'failed', name: demoDocumentFile(documentKey).name, message: e instanceof Error ? e.message : 'Не удалось загрузить демо-файл' })
    }
  }
  const subtitle = attachment
    ? `Загружено · ${fileSize(attachment.size)}${attachment.origin === 'statement_autofill' ? ' · взято из шага «Финансы»' : ''}`
    : undefined

  return (
    <div className="document-slot__slot" data-doc-slot ref={slotRef} role="group" aria-label={info.title}>
      <div className="row-between">
        <div>
          <Typography.Text view="primary-medium" weight="bold" tag="div">
            {info.title}
          </Typography.Text>
          <Typography.Text view="primary-small" color="secondary" tag="div">
            {info.hint}
          </Typography.Text>
        </div>
        {/* Обязательность — по умолчанию; отмечаем только необязательные документы. */}
        {!required && (
          <Status view="muted-alt" color="grey" uppercase={false} className="cabinet-status-grey">
            Необязательно
          </Status>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        accept={(documentKey === 'statement' ? STATEMENT_EXTENSIONS : ACCEPTED_EXTENSIONS).map((e) => `.${e}`).join(',')}
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`file-input-${documentKey}`}
        onChange={(e) => {
          void upload(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      {phase.kind === 'uploading' && (
        <FileItem
          title={phase.name}
          subtitle="Загружаем…"
          uploadStatus="LOADING"
          progressBarAvailable={false}
          aria-busy="true"
        />
      )}

      {phase.kind === 'failed' && (
        <FileItem
          title={phase.name}
          uploadStatus="ERROR"
          error={phase.message}
          reupload={{ onClick: pickFile }}
          showDelete
          onDelete={() => setPhase({ kind: 'idle' })}
        />
      )}

      {phase.kind === 'idle' && attachment && (
        <FileItem
          title={attachment.name}
          subtitle={subtitle}
          uploadStatus="UPLOADED"
          showDelete={!disabled}
          onDelete={() => onChange(undefined)}
          onDownload={attachment.demo ? undefined : () => void download(attachment)}
        />
      )}

      {phase.kind === 'idle' && !attachment && (
        <Dropzone
          block
          error={!!error}
          disabled={disabled}
          text="Отпустите файл, чтобы загрузить"
          onDrop={(files) => void upload(files[0])}
        >
          <div className="document-slot__drop">
            <Typography.Text view="primary-medium" color="secondary" className="document-slot__hint">
              Перетащите файл сюда или выберите на компьютере
            </Typography.Text>
            <Button view="secondary" size={40} onClick={pickFile} disabled={disabled} aria-describedby={error ? errorId : undefined}>
              Выбрать файл<span className="sr-only">: {info.short}</span>
            </Button>
            <Button view="text" size={40} onClick={() => void uploadDemo()} disabled={disabled}>
              Загрузить демо-файл<span className="sr-only">: {info.short}</span>
            </Button>
          </div>
        </Dropzone>
      )}

      <FieldError id={errorId}>{phase.kind === 'idle' && !attachment ? error : undefined}</FieldError>
      <FieldError>{downloadError ?? undefined}</FieldError>
    </div>
  )
}
