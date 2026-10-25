import { CheckmarkMIcon } from '@alfalab/icons-glyph/CheckmarkMIcon'
import { CrossMIcon } from '@alfalab/icons-glyph/CrossMIcon'
import { Card, Eyebrow } from '@/shared/ui'
import { clientStages, nowNext } from '../../model/now-next'
import type { Application } from '../../model/types'
import './NowNextBlock.scss'

/** Шкала из пяти этапов и две колонки «Сейчас / Что дальше» над карточкой заявки клиента. */
export function NowNextBlock({ application }: { application: Application }) {
  const info = nowNext[application.status]
  return (
    <Card aria-label="Где сейчас заявка" className="now-next">
      <ol className="now-next__stages" aria-label="Этапы заявки">
        {clientStages.map((title, i) => {
          const kind = i < info.stage ? 'done' : i === info.stage ? (info.stopped ? 'stopped' : 'current') : info.stopped ? 'off' : 'todo'
          const state = { done: 'пройден', current: 'сейчас', stopped: 'остановлен', off: 'не будет', todo: 'впереди' }[kind]
          return (
            <li key={title} className={`now-next__stage now-next__stage_${kind}`} aria-current={kind === 'current' ? 'step' : undefined}>
              <span className="now-next__dot" aria-hidden>
                {kind === 'done' && <CheckmarkMIcon />}
                {kind === 'stopped' && <CrossMIcon />}
              </span>
              <span className="now-next__title">{title}</span>
              <span className="sr-only">: {state}</span>
            </li>
          )
        })}
      </ol>
      <div className="now-next__cols">
        <div>
          <Eyebrow>Сейчас</Eyebrow>
          <p className="now-next__text">{info.now}</p>
        </div>
        <div className={info.action ? 'now-next__next now-next__next_action' : 'now-next__next'}>
          <Eyebrow>{info.action ? 'Что дальше — нужно ваше действие' : 'Что дальше'}</Eyebrow>
          <p className="now-next__text">{info.next}</p>
        </div>
      </div>
    </Card>
  )
}
