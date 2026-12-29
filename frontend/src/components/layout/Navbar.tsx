import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, Shield, Sparkles, Train, User } from 'lucide-react';
import { authApi } from '../../api/auth.api';
import { useAuthStore } from '../../store/auth.store';
import { useChatStore } from '../../store/chat.store';
import { McpSettingsModal } from '../mcp/McpSettingsModal';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuthStore();
  const { setDrawerOpen } = useChatStore();
  const [mcpOpen, setMcpOpen] = useState(false);
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // ignore logout error
    }
    logout();
    navigate('/login');
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-primary-800 bg-primary-900 text-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2 font-bold text-lg tracking-tight">
            <Train className="h-6 w-6 text-accent-500" />
            <span>Rail Genie</span>
          </Link>

          <nav className="flex items-center gap-2 sm:gap-4 text-sm font-medium">
            <Link to="/search" className="rounded-lg px-3 py-1.5 hover:bg-primary-800">
              Search
            </Link>

            {isAuthenticated && (
              <>
                <Link to="/bookings" className="rounded-lg px-3 py-1.5 hover:bg-primary-800">
                  My Bookings
                </Link>
                <Link
                  to="/assistant"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent-700 px-3 py-1.5 hover:bg-accent-800"
                >
                  <Sparkles className="h-4 w-4" />
                  <span className="hidden sm:inline">AI Assistant</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-primary-600 px-2.5 py-1.5 hover:bg-primary-800"
                  title="Open quick chat drawer"
                >
                  Quick Chat
                </button>
                <button
                  type="button"
                  onClick={() => setMcpOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-primary-800"
                  title="MCP Tokens & Setup"
                >
                  <KeyRound className="h-4 w-4" />
                  <span className="hidden lg:inline">MCP</span>
                </button>
                {user?.role === 'ADMIN' && (
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1 rounded-lg bg-primary-800 px-2.5 py-1.5 text-accent-300 hover:bg-primary-700"
                  >
                    <Shield className="h-4 w-4" />
                    <span className="hidden sm:inline">Admin</span>
                  </Link>
                )}
              </>
            )}

            {isAuthenticated && user ? (
              <div className="flex items-center gap-2 border-l border-primary-700 pl-3">
                <span className="hidden sm:inline-flex items-center gap-1 text-primary-100">
                  <User className="h-4 w-4" />
                  {user.firstName}
                </span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-primary-100 hover:bg-primary-800 hover:text-white"
                  aria-label="Logout"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="rounded-lg bg-accent-700 px-4 py-1.5 font-semibold hover:bg-accent-800"
              >
                Sign In
              </Link>
            )}
          </nav>
        </div>
      </header>

      <McpSettingsModal open={mcpOpen} onClose={() => setMcpOpen(false)} />
    </>
  );
}
