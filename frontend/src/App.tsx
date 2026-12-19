import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AppShell } from './components/AppShell';
import { LoadingState } from './components/StatusStates';

const LandingPage = lazy(() =>
  import('./pages/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const PaymentsPage = lazy(() =>
  import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentsPage }))
);
const PaymentDetailPage = lazy(() =>
  import('./pages/PaymentDetailPage').then((m) => ({ default: m.PaymentDetailPage }))
);
const CasesPage = lazy(() =>
  import('./pages/CasesPage').then((m) => ({ default: m.CasesPage }))
);
const CaseDetailPage = lazy(() =>
  import('./pages/CaseDetailPage').then((m) => ({ default: m.CaseDetailPage }))
);
const NeedsAttentionPage = lazy(() =>
  import('./pages/NeedsAttentionPage').then((m) => ({ default: m.NeedsAttentionPage }))
);
const PrivacyDataPage = lazy(() =>
  import('./pages/PrivacyDataPage').then((m) => ({ default: m.PrivacyDataPage }))
);

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Suspense fallback={<div className="min-h-svh bg-[#F3F5F5] p-10"><LoadingState label="Loading Praman..." /></div>}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route element={<AppShell />}>
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/payments" element={<PaymentsPage />} />
            <Route path="/payments/:paymentId" element={<PaymentDetailPage />} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/cases/:caseId" element={<CaseDetailPage />} />
            <Route path="/attention" element={<NeedsAttentionPage />} />
            <Route path="/privacy" element={<PrivacyDataPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Routes>
      </Suspense>
    </MotionConfig>
  );
}
