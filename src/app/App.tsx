import { ErrorBoundary } from '@/app/components/ErrorBoundary';
import { GamePage, type GamePageProps } from '@/app/pages/GamePage';

export function App(props: GamePageProps = {}) {
  return (
    <ErrorBoundary>
      <GamePage {...props} />
    </ErrorBoundary>
  );
}

export default App;
