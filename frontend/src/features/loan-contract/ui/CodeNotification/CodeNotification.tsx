import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import './CodeNotification.scss'

const ARRIVE_AFTER = 400
const SHOW_FOR = 7000

/**
 * Имитация push-уведомления приложения банка на телефоне клиента: баннер в стиле iOS поверх экрана.
 * Ничего не отправляется наружу — баннер подписан как имитация, сценарий не выходит за пределы продукта.
 * Клик по уведомлению сразу подставляет код; без клика его подставит окно подписания.
 */
export function CodeNotification({ code, contractNumber, phone, onUse }: { code: string; contractNumber: string; phone: string; onUse: () => void }) {
  const [phase, setPhase] = useState<'hidden' | 'shown' | 'leaving'>('hidden')
  useEffect(() => {
    const show = setTimeout(() => setPhase('shown'), ARRIVE_AFTER)
    const leave = setTimeout(() => setPhase('leaving'), ARRIVE_AFTER + SHOW_FOR)
    return () => { clearTimeout(show); clearTimeout(leave) }
  }, [])
  if (phase === 'hidden') return null
  return createPortal(
    <button
      type="button"
      className={`code-notification${phase === 'leaving' ? ' code-notification_leaving' : ''}`}
      role="status"
      aria-label={`Имитация push-уведомления Альфа-Бизнес на ${phone}: код подтверждения ${code} для подписания договора № ${contractNumber}. Нажмите, чтобы подставить код`}
      onClick={() => { onUse(); setPhase('leaving') }}
      onAnimationEnd={(e) => { if (e.animationName === 'code-notification-out') setPhase('hidden') }}
    >
      <span className="code-notification__icon" aria-hidden>А</span>
      <span className="code-notification__body" aria-hidden>
        <span className="code-notification__head"><span>Альфа-Бизнес</span><span>сейчас</span></span>
        <b>Код подтверждения: {code}</b>
        <span>Подписание кредитного договора <span className="nowrap">№ {contractNumber}</span>. Никому не сообщайте код.</span>
        <span className="code-notification__demo">Имитация push · <span className="nowrap">{phone}</span></span>
      </span>
    </button>,
    document.body,
  )
}
