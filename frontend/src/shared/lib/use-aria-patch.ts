import { useEffect, type RefObject } from 'react'

/**
 * Доводит доступность готовых компонентов Core DS, у которых нет нужных пропсов: проставляет атрибуты потомкам по селектору.
 * Запускается после каждого рендера (Core может пересоздавать узлы) и не перезаписывает уже заданные атрибуты.
 */
export function useAriaPatch(ref: RefObject<HTMLElement | null>, selector: string, attributes: Record<string, string>) {
  useEffect(() => {
    ref.current?.querySelectorAll(selector).forEach((node) => {
      for (const [name, value] of Object.entries(attributes)) if (!node.hasAttribute(name)) node.setAttribute(name, value)
    })
  })
}
