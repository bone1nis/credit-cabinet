import { createStore } from 'zustand/vanilla'
import { createJSONStorage, persist } from 'zustand/middleware'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

export type DemoRole = 'client' | 'bank'

/** Запущенный сценарий. Хранит только идентификаторы и отметки шагов: сами шаги и их проверки описаны в сценарии. */
export interface DemoRun {
  scenarioId: string
  companyInn: string
  role: DemoRole
  startedAt: string
  /** Заявка, по которой отслеживаются шаги; появляется, когда пользователь открывает черновик или заявку. */
  applicationId: string | null
  done: string[]
  collapsed: boolean
  /** Подставлять данные компании в новую заявку (сценарии клиента). */
  prefill: boolean
}

interface DemoState {
  /** Выбор на экране «Демо»: сохраняется, чтобы возвращаться к нему. */
  companyInn: string | null
  role: DemoRole
  run: DemoRun | null
  /** Панель «Как проверить»; в хранилище не сохраняется. */
  drawerOpen: boolean
  setDrawer: (open: boolean) => void
  select: (patch: { companyInn?: string | null; role?: DemoRole }) => void
  start: (scenarioId: string, companyInn: string, role: DemoRole, prefill: boolean) => void
  stop: () => void
  bind: (applicationId: string) => void
  markDone: (stepIds: string[]) => void
  setCollapsed: (collapsed: boolean) => void
}

const memoryFallback = (): Storage => {
  const data = new Map<string, string>()
  return {
    get length() { return data.size },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  }
}

/** sessionStorage: прогресс переживает обновление страницы, но не уходит за пределы вкладки. Недоступное хранилище не ломает демо. */
function storage(): Storage {
  try {
    const probe = '__demo_probe__'
    window.sessionStorage.setItem(probe, '1')
    window.sessionStorage.removeItem(probe)
    return window.sessionStorage
  } catch {
    return memoryFallback()
  }
}

export const demoStore = createStore<DemoState>()(
  persist(
    (set) => ({
      companyInn: null,
      role: 'client',
      run: null,
      drawerOpen: false,
      setDrawer: (drawerOpen) => set({ drawerOpen }),
      select: (patch) => set((s) => ({ companyInn: patch.companyInn === undefined ? s.companyInn : patch.companyInn, role: patch.role ?? s.role })),
      start: (scenarioId, companyInn, role, prefill) =>
        set({
          companyInn,
          role,
          run: { scenarioId, companyInn, role, startedAt: new Date().toISOString(), applicationId: null, done: [], collapsed: window.matchMedia?.('(max-width: 720px)').matches ?? false, prefill },
        }),
      stop: () => set({ run: null }),
      bind: (applicationId) => set((s) => (s.run && s.run.applicationId !== applicationId ? { run: { ...s.run, applicationId } } : s)),
      markDone: (stepIds) =>
        set((s) => {
          if (!s.run) return s
          const fresh = stepIds.filter((id) => !s.run!.done.includes(id))
          return fresh.length ? { run: { ...s.run, done: [...s.run.done, ...fresh] } } : s
        }),
      setCollapsed: (collapsed) => set((s) => (s.run ? { run: { ...s.run, collapsed } } : s)),
    }),
    { name: 'demo-run', storage: createJSONStorage(storage), partialize: (s) => ({ companyInn: s.companyInn, role: s.role, run: s.run }) },
  ),
)

export const useDemoRun = () => useStore(demoStore, (s) => s.run)
export const useDemoDrawer = () => useStore(demoStore, (s) => s.drawerOpen)
export const useDemoSelection = () => useStore(demoStore, useShallow((s) => ({ companyInn: s.companyInn, role: s.role })))

export const demoActions = {
  select: (patch: Parameters<DemoState['select']>[0]) => demoStore.getState().select(patch),
  start: (scenarioId: string, companyInn: string, role: DemoRole, prefill: boolean) => demoStore.getState().start(scenarioId, companyInn, role, prefill),
  stop: () => demoStore.getState().stop(),
  bind: (applicationId: string) => demoStore.getState().bind(applicationId),
  markDone: (stepIds: string[]) => demoStore.getState().markDone(stepIds),
  setCollapsed: (collapsed: boolean) => demoStore.getState().setCollapsed(collapsed),
  openDrawer: () => demoStore.getState().setDrawer(true),
  closeDrawer: () => demoStore.getState().setDrawer(false),
}
