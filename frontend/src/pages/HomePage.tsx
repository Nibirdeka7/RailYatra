import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MessageSquare } from 'lucide-react';
import { bookingApi } from '../api/booking.api';
import { SearchForm } from '../components/search/SearchForm';
import { StatusBadge } from '../components/ui';
import { useAssistantStore } from '../store/assistant.store';
import { useAuthStore } from '../store/auth.store';
import { useSearchStore } from '../store/search.store';
import { useUiStore } from '../store/ui.store';
import { BOOKING_STATUS_META } from '../utils/constants';
import { formatCurrency, formatDate } from '../utils/format';

export function HomePage() {
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const storeFrom = useSearchStore((s) => s.from);
  const storeTo = useSearchStore((s) => s.to);
  const storeDate = useSearchStore((s) => s.date);
  const setSearchParams = useSearchStore((s) => s.setSearchParams);
  const openAssistantDrawer = useUiStore((s) => s.openAssistantDrawer);
  const sendMessage = useAssistantStore((s) => s.sendMessage);

  const recentQuery = useQuery({
    queryKey: ['recentBookings'],
    queryFn: () => bookingApi.listBookings({ page: 1, limit: 3 }),
    enabled: isAuthenticated,
  });

  const handleSearch = ({ from, to, date }: { from: string; to: string; date: string }) => {
    setSearchParams(from, to, date);
    navigate(
      `/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&date=${encodeURIComponent(date)}`,
    );
  };

  const handleAskSuggestion = () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }
    openAssistantDrawer();
    void sendMessage('Lower berth from Delhi to Kanpur tomorrow');
  };

  const recentBookings = recentQuery.data?.bookings ?? [];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-8 py-12 sm:py-20">
      <div className="space-y-2">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-[#0B1220] sm:text-5xl">
          Where to?
        </h1>
      </div>

      <div className="space-y-4">
        <SearchForm
          initialFrom={storeFrom}
          initialTo={storeTo}
          initialDate={storeDate}
          onSearch={handleSearch}
        />

        <button
          type="button"
          onClick={handleAskSuggestion}
          className="group flex w-full items-center justify-between gap-3 rounded-xl border border-[#E3E7ED] bg-white px-4 py-2.5 text-left text-xs transition-colors hover:border-[#CBD2DC] hover:bg-[#F1F3F6]/60 cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2 text-[#475467]">
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#475467]" strokeWidth={1.75} />
            <span className="truncate">
              Prefer to type? Open booking assistant —{' '}
              <span className="text-[#0B1220]">
                &ldquo;Lower berth from Delhi to Kanpur tomorrow&rdquo;
              </span>
            </span>
          </span>
          <ArrowRight
            className="h-3.5 w-3.5 shrink-0 text-[#667085] transition-transform group-hover:translate-x-0.5 group-hover:text-[#1D4ED8]"
            strokeWidth={1.75}
          />
        </button>
      </div>

      {isAuthenticated && recentBookings.length > 0 && (
        <section className="space-y-3 pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium uppercase tracking-wider text-[#667085]">
              Recent bookings
            </h2>
            <Link
              to="/bookings"
              className="text-xs font-medium text-[#1D4ED8] hover:underline underline-offset-2"
            >
              View all
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {recentBookings.map((booking) => {
              const meta = BOOKING_STATUS_META[booking.status] ?? {
                label: booking.status,
                tone: 'neutral' as const,
              };
              return (
                <Link
                  key={booking.id}
                  to={`/bookings/${booking.id}`}
                  className="surface-card flex flex-col justify-between gap-3 p-4 transition-colors hover:border-[#CBD2DC]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-[#0B1220]">
                      {booking.pnr}
                    </span>
                    <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-[#0B1220]">
                      {booking.fromStation?.code ?? '—'} → {booking.toStation?.code ?? '—'}
                    </p>
                    <p className="text-xs text-[#667085] tabular">
                      {formatDate(booking.departureDate, 'dd MMM')} · {formatCurrency(booking.totalAmount)}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
