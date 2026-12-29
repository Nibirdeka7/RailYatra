import { useEffect } from 'react';
import { AppRouter } from './router';
import { useAuthStore } from './store/auth.store';

export function App() {
  const fetchProfile = useAuthStore((s) => s.fetchProfile);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  return <AppRouter />;
}
