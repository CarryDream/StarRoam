import { ErrorBoundary } from '@/app/components/ErrorBoundary';
import { GamePage } from '@/app/pages/GamePage';

export function App() {
  return (
    <ErrorBoundary>
      <GamePage />
    </ErrorBoundary>
  );
}

export default App;
