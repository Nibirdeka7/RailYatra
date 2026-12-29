import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronLeft, ChevronRight, Ticket } from 'lucide-react';
import { bookingApi } from '../api/booking.api';
import {
  Button,
  CopyButton,
  EmptyState,
  SegmentedTabs,
  Skeleton,
  StatusBadge,
} from '../components/ui';
import type { BookingStatus } from '../types/api';
import { BOOKING_STATUS_META } from '../utils/constants';
import { formatCurrency, formatDate } from '../utils/format';

type StatusTab = 'ALL' | 'CONFIRMED' | 'PAYMENT_PENDING' | 'CANCELLED' | 'EXPIRED';

export function MyBookingsPage() {
  const [tab, setTab] = useState<StatusTab>('ALL');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['myBookings', tab, page],
    queryFn: () =>
      bookingApi.listBookings({
        ...(tab !== 'ALL' ? { status: tab as BookingStatus } : {}),
        page,
        limit: 12,
      }),
  });

  const bookings = query.data?.bookings ?? [];
  const pagination = query.data?.pagination;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold text-[#0B1220]">Bookings</h1>
        <SegmentedTabs
          value={tab}
          onChange={(next) => {
            setTab(next);
            setPage(1);
          }}
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'CONFIRMED', label: 'Confirmed' },
            { value: 'PAYMENT_PENDING', label: 'Pending' },
            { value: 'CANCELLED', label: 'Cancelled' },
            { value: 'EXPIRED', label: 'Expired' },
          ]}
        />
      </div>

      {query.isLoading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="surface-card p-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="mt-2 h-4 w-72" />
            </div>
          ))}
        </div>
      ) : query.error ? (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
          {query.error instanceof Error ? query.error.message : 'Unable to load bookings'}
        </div>
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={<Ticket className="h-5 w-5" strokeWidth={1.75} />}
          title="No bookings yet"
          description={
            tab === 'ALL'
              ? 'Booked tickets and active seat holds will appear here.'
              : 'No bookings match this status filter.'
          }
          action={
            <Link to="/search">
              <Button variant="primary">Search trains</Button>
            </Link>
          }
        />
      ) : (
        <div className="surface-card divide-y divide-[#E3E7ED] overflow-hidden">
          {bookings.map((b) => {
            const meta = BOOKING_STATUS_META[b.status] ?? {
              label: b.status,
              tone: 'neutral' as const,
            };
            return (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#F6F7F9]/70"
              >
                <Link
                  to={`/bookings/${b.id}`}
                  className="min-w-0 flex-1 space-y-1"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-sm text-[#0B1220]">{b.trainName}</span>
                    <span className="font-mono text-xs text-[#667085]">{b.trainNumber}</span>
                    <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#475467]">
                    <span className="inline-flex items-center gap-1 font-medium text-[#0B1220]">
                      {b.fromStation?.code ?? '—'}
                      <ArrowRight className="h-3 w-3 text-[#98A2B3]" strokeWidth={1.75} />
                      {b.toStation?.code ?? '—'}
                    </span>
                    <span>·</span>
                    <span className="tabular">{formatDate(b.departureDate, 'dd MMM yyyy')}</span>
                    <span>·</span>
                    <span className="tabular">
                      {b.seatCount} berth{b.seatCount === 1 ? '' : 's'}
                    </span>
                  </div>
                </Link>

                <div className="flex items-center gap-3">
                  <div className="hidden items-center gap-1.5 sm:flex">
                    <span className="font-mono text-xs text-[#475467]">{b.pnr}</span>
                    <CopyButton value={b.pnr} iconOnly label={`Copy PNR ${b.pnr}`} />
                  </div>
                  <Link
                    to={`/bookings/${b.id}`}
                    className="min-w-[84px] text-right font-mono text-sm font-semibold text-[#0B1220] tabular hover:text-[#1D4ED8]"
                  >
                    {formatCurrency(b.totalAmount)}
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#667085]">
          <span className="tabular">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              icon={<ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />}
            >
              Prev
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
