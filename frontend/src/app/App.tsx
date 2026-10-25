import { Navigate, Route, Routes } from 'react-router'
import { BankApplicationPage } from '@/pages/bank-application'
import { BankQueuePage } from '@/pages/bank-queue'
import { ClientAcceptedPage, ClientApplicationPage } from '@/pages/client-application'
import { ClientApplicationsPage } from '@/pages/client-applications'
import { ClientFormPage } from '@/pages/client-form'
import { ClientProductPage } from '@/pages/client-product'
import { DemoPage } from '@/pages/demo'
import { LandingPage } from '@/pages/landing'
import { DemoGuide } from '@/widgets/demo-guide'
import { AppShell } from '@/widgets/app-shell'

export function App() {
  return (
    <>
    <Routes>
      <Route index element={<LandingPage />} />
      <Route path="demo" element={<DemoPage />} />
      <Route path="client" element={<AppShell role="client" />}>
        <Route index element={<ClientApplicationsPage />} />
        <Route path="new" element={<ClientProductPage />} />
        <Route path="applications/:id" element={<ClientApplicationPage />} />
        <Route path="applications/:id/edit" element={<ClientFormPage />} />
        <Route path="applications/:id/accepted" element={<ClientAcceptedPage />} />
      </Route>
      <Route path="bank" element={<AppShell role="bank" />}>
        <Route index element={<BankQueuePage />} />
        <Route path="applications/:id" element={<BankApplicationPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <DemoGuide />
    </>
  )
}
