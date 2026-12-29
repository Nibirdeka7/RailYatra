import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { bookingApi } from '../api/booking.api';
import { BOOKING_STATUS_COLORS } from '../utils/constants';
import { formatCurrency, formatDate } from '../utils/format';

export function MyBookingsPage() {
  const query = useQuery({
    queryKey: ['myBookings'],
    queryFn: () => bookingApi.listBookings({ page: 1, limit: 25 }),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-primary-900">My Bookings</h1>

      {query.isLoading && <div className="card text-sm text-gray-500">Loading bookings…</div>}

      {query.data && query.data.bookings.length === 0 && (
        <div className="card text-center space-y-3 text-sm text-gray-600">
          <p>You have no bookings yet.</p>
          <Link to="/search" className="btn-primary">
            Search Trains
          </Link>
        </div>
      )}

      <div className="space-y-3">
        {query.data?.bookings.map((b) => (
          <Link
            key={b.id}
            to={`/bookings/${b.id}`}
            className="card flex flex-wrap items-center justify-between gap-3 hover:border-primary-300 transition"
          >
            <div>
              <div className="font-mono font-bold text-primary-900">{b.pnr}</div>
              <div className="text-sm text-gray-700">
                {b.trainName} ({b.trainNumber}) · {formatDate(b.departureDate)}
              </div>
              <div className="text-xs text-gray-500">
                {b.fromStation?.code ?? '—'} → {b.toStation?.code ?? '—'} · {b.seatCount} seat(s)
              </div>
            </div>
            <div className="text-right space-y-1">
              <span
                className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  BOOKING_STATUS_COLORS[b.status] ?? 'bg-gray-100 text-gray-800'
                }`}
              >
                {b.status}
              </span>
              <div className="text-sm font-bold text-gray-900">{formatCurrency(b.totalAmount)}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
