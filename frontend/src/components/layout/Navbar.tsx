import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, MessageSquare, Settings } from 'lucide-react';
import { authApi } from '../../api/auth.api';
import { useAuthStore } from '../../store/auth.store';
import { useUiStore } from '../../store/ui.store';
import { cn } from '../../utils/cn';
import { BrandMark } from '../brand/BrandMark';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuthStore();
  const toggleAssistantDrawer = useUiStore((s) => s.toggleAssistantDrawer);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (isAuthenticated) {
          toggleAssistantDrawer();
        } else {
          navigate('/login', { state: { from: location } });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthenticated, location, navigate, toggleAssistantDrawer]);

  useEffect(() => {
    if (!menuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, [menuOpen]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    try {
      await authApi.logout();
    } catch {
      // proceed with client logout even if server cookie already cleared
    }
    logout();
    navigate('/login');
  };

  const navLinkClass = (path: string) =>
    cn(
      'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150',
      location.pathname === path || location.pathname.startsWith(`${path}/`)
        ? 'bg-[#F1F3F6] text-[#0B1220]'
        : 'text-[#475467] hover:bg-[#EBEEF2] hover:text-[#0B1220]',
    );

  const initials = user
    ? `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() || 'RG'
    : 'RG';

  return (
    <header className="no-print sticky top-0 z-40 h-[60px] border-b border-[#E3E7ED] bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5 shrink-0">
          <BrandMark className="h-6 w-6" />
          <span className="font-display text-[15px] font-semibold tracking-tight text-[#0B1220]">
            Rail Yatra
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          <Link to="/search" className={navLinkClass('/search')}>
            Search
          </Link>
          {isAuthenticated && (
            <Link to="/bookings" className={navLinkClass('/bookings')}>
              Bookings
            </Link>
          )}
          {isAuthenticated && user?.role === 'ADMIN' && (
            <Link to="/admin" className={navLinkClass('/admin')}>
              Admin
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (isAuthenticated) {
                toggleAssistantDrawer();
              } else {
                navigate('/login', { state: { from: location } });
              }
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E3E7ED] bg-white px-2.5 text-xs font-medium text-[#0B1220] transition-colors hover:border-[#CBD2DC] hover:bg-[#F1F3F6] cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5 text-[#475467]" strokeWidth={1.75} />
            <span className="hidden sm:inline">Assistant</span>
            <kbd className="hidden rounded border border-[#E3E7ED] bg-[#F1F3F6] px-1 py-px font-mono text-[10px] font-medium text-[#667085] lg:inline">
              ⌘K
            </kbd>
          </button>

          {isAuthenticated && user ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E3E7ED] bg-white pl-1 pr-2 text-xs font-medium text-[#0B1220] transition-colors hover:bg-[#F1F3F6] cursor-pointer"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0B1220] text-[10px] font-semibold text-white">
                  {initials}
                </span>
                <span className="hidden max-w-[100px] truncate sm:inline">{user.firstName}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#667085]" strokeWidth={1.75} />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="floating-surface animate-fade-in absolute right-0 top-[calc(100%+8px)] w-52 rounded-xl py-1"
                >
                  <div className="border-b border-[#E3E7ED] px-3 py-2">
                    <p className="truncate text-xs font-semibold text-[#0B1220]">
                      {user.firstName} {user.lastName}
                    </p>
                    <p className="truncate text-[11px] text-[#667085]">{user.email}</p>
                  </div>
                  <div className="py-1 md:hidden">
                    <Link
                      to="/search"
                      onClick={() => setMenuOpen(false)}
                      className="block px-3 py-1.5 text-xs text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220]"
                    >
                      Search
                    </Link>
                    <Link
                      to="/bookings"
                      onClick={() => setMenuOpen(false)}
                      className="block px-3 py-1.5 text-xs text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220]"
                    >
                      Bookings
                    </Link>
                    {user.role === 'ADMIN' && (
                      <Link
                        to="/admin"
                        onClick={() => setMenuOpen(false)}
                        className="block px-3 py-1.5 text-xs text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220]"
                      >
                        Admin
                      </Link>
                    )}
                  </div>
                  <Link
                    to="/settings"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#475467] hover:bg-[#F1F3F6] hover:text-[#0B1220]"
                  >
                    <Settings className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Settings & API Keys
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleSignOut()}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Sign out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              to="/login"
              className="inline-flex h-8 items-center rounded-lg bg-[#0B1220] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
