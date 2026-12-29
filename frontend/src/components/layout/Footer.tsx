import { Link } from 'react-router-dom';
import { useAuthStore } from '../../store/auth.store';

export function Footer() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return (
    <footer className="no-print mt-auto border-t border-[#E3E7ED] bg-white">
      <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-4 px-4 text-xs text-[#667085] sm:px-6 lg:px-8">
        <div className="flex items-center gap-4">
          <span className="font-medium text-[#0B1220]">Rail Genie</span>
          <Link to="/search" className="hover:text-[#0B1220] transition-colors">
            Search
          </Link>
          {isAuthenticated && (
            <>
              <Link to="/bookings" className="hover:text-[#0B1220] transition-colors">
                Bookings
              </Link>
              <Link to="/assistant" className="hover:text-[#0B1220] transition-colors">
                Assistant
              </Link>
              <Link to="/settings" className="hidden sm:inline hover:text-[#0B1220] transition-colors">
                API Keys
              </Link>
            </>
          )}
        </div>
        <span>© 2026</span>
      </div>
    </footer>
  );
}
