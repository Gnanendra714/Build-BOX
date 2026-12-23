import { AppShell } from './components/AppShell';
import { AuthLanding } from './components/AuthLanding';
import { BrandMark } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BillBoxProvider, useBillBox } from './context/BillBoxContext';

function BillBoxRouter() {
  const { authReady, user, isPasswordRecovery } = useBillBox();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6">
        <BrandMark className="w-9 h-9 mb-2.5" />
        <p className="text-xs font-medium text-slate-600">Opening Bill Box...</p>
      </div>
    );
  }

  if (!user || isPasswordRecovery) {
    return <AuthLanding />;
  }

  return <AppShell />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BillBoxProvider>
        <BillBoxRouter />
      </BillBoxProvider>
    </ErrorBoundary>
  );
}
