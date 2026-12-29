import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Search, ShieldAlert, Train } from 'lucide-react';
import { searchApi, type SearchTrainItem } from '../api/search.api';
import { useDebounce } from '../hooks/useDebounce';
import { useBookingStore } from '../store/booking.store';
import { useSearchStore } from '../store/search.store';
import { SEAT_TYPES, type SeatType } from '../utils/constants';
import { formatCurrency, formatDate } from '../utils/format';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const store = useSearchStore();
  const { setSelectedTrain } = useBookingStore();

  const [from, setFrom] = useState(searchParams.get('from') ?? store.from);
  const [to, setTo] = useState(searchParams.get('to') ?? store.to);
  const [date, setDate] = useState(searchParams.get('date') ?? store.date);
  const [seatType, setSeatType] = useState<SeatType | ''>(
    (searchParams.get('seatType') as SeatType) || store.seatType,
  );
  const [activeField, setActiveField] = useState<'from' | 'to' | null>(null);

  const debouncedFrom = useDebounce(from, 250);
  const debouncedTo = useDebounce(to, 250);

  const fromSuggestions = useQuery({
    queryKey: ['autocomplete', debouncedFrom],
    queryFn: () => searchApi.autocomplete(debouncedFrom),
    enabled: activeField === 'from' && debouncedFrom.trim().length >= 2,
  });

  const toSuggestions = useQuery({
    queryKey: ['autocomplete', debouncedTo],
    queryFn: () => searchApi.autocomplete(debouncedTo),
    enabled: activeField === 'to' && debouncedTo.trim().length >= 2,
  });

  const qFrom = searchParams.get('from') ?? '';
  const qTo = searchParams.get('to') ?? '';
  const qDate = searchParams.get('date') ?? '';
  const qSeatType = (searchParams.get('seatType') as SeatType) || undefined;

  const trainsQuery = useQuery({
    queryKey: ['searchTrains', qFrom, qTo, qDate, qSeatType],
    queryFn: () =>
      searchApi.searchTrains({
        from: qFrom,
        to: qTo,
        ...(qDate ? { date: qDate } : {}),
        ...(qSeatType ? { seatType: qSeatType } : {}),
      }),
    enabled: Boolean(qFrom && qTo),
  });

  useEffect(() => {
    if (trainsQuery.data) {
      store.setResults(trainsQuery.data);
    }
  }, [trainsQuery.data, store]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveField(null);
    store.setSearchParams(from, to, date, seatType);
    const next: Record<string, string> = { from: from.trim(), to: to.trim() };
    if (date) next['date'] = date;
    if (seatType) next['seatType'] = seatType;
    setSearchParams(next);
  };

  const handleSelectTrain = (train: SearchTrainItem) => {
    setSelectedTrain(train);
    navigate(`/seats/${train.scheduleId}`);
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="card grid gap-3 sm:grid-cols-5">
        <div className="relative">
          <input
            type="text"
            value={from}
            onFocus={() => setActiveField('from')}
            onBlur={() => setTimeout(() => setActiveField(null), 150)}
            onChange={(e) => setFrom(e.target.value)}
            placeholder="From (typo tolerant)"
            className="input-field"
            required
          />
          {activeField === 'from' && fromSuggestions.data && fromSuggestions.data.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg text-xs">
              {fromSuggestions.data.map((s) => (
                <li key={s.stationId}>
                  <button
                    type="button"
                    onMouseDown={() => setFrom(s.code)}
                    className="w-full px-3 py-2 text-left hover:bg-primary-50"
                  >
                    <strong>{s.name}</strong> ({s.code}) — {s.city}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="relative">
          <input
            type="text"
            value={to}
            onFocus={() => setActiveField('to')}
            onBlur={() => setTimeout(() => setActiveField(null), 150)}
            onChange={(e) => setTo(e.target.value)}
            placeholder="To (typo tolerant)"
            className="input-field"
            required
          />
          {activeField === 'to' && toSuggestions.data && toSuggestions.data.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg text-xs">
              {toSuggestions.data.map((s) => (
                <li key={s.stationId}>
                  <button
                    type="button"
                    onMouseDown={() => setTo(s.code)}
                    className="w-full px-3 py-2 text-left hover:bg-primary-50"
                  >
                    <strong>{s.name}</strong> ({s.code}) — {s.city}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input-field" />

        <select
          value={seatType}
          onChange={(e) => setSeatType(e.target.value as SeatType | '')}
          className="input-field"
        >
          <option value="">All Berths</option>
          {SEAT_TYPES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <button type="submit" className="btn-primary w-full">
          <Search className="h-4 w-4" />
          Search
        </button>
      </form>

      {trainsQuery.isLoading && (
        <div className="card text-center text-sm text-gray-500">Searching live schedules…</div>
      )}

      {trainsQuery.error && (
        <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-sm text-red-700">
          {trainsQuery.error instanceof Error ? trainsQuery.error.message : 'Search failed'}
        </div>
      )}

      {trainsQuery.data && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm text-gray-600">
            <span>
              {trainsQuery.data.count} train(s) found
              {trainsQuery.data.from && trainsQuery.data.to && (
                <>
                  {' '}
                  from <strong>{trainsQuery.data.from.name}</strong> to{' '}
                  <strong>{trainsQuery.data.to.name}</strong>
                </>
              )}
            </span>
          </div>

          {trainsQuery.data.trains.length === 0 ? (
            <div className="card text-center text-sm text-gray-500">
              {trainsQuery.data.message || 'No matching active schedules found.'}
            </div>
          ) : (
            trainsQuery.data.trains.map((train) => (
              <div key={train.scheduleId} className="card space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Train className="h-5 w-5 text-primary-900" />
                      <h3 className="text-lg font-bold text-primary-900">
                        {train.trainName} ({train.trainNumber})
                      </h3>
                      <span className="rounded bg-primary-50 px-2 py-0.5 text-xs font-semibold text-primary-800">
                        {train.coachName}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-sm text-gray-600">
                      <span>
                        <strong>{train.fromStation.code}</strong> ({train.fromStation.departureTime || '—'})
                      </span>
                      <ArrowRight className="h-4 w-4 text-gray-400" />
                      <span>
                        <strong>{train.toStation.code}</strong> ({train.toStation.arrivalTime || '—'})
                      </span>
                      <span>· {train.distance} km</span>
                      <span>· {formatDate(train.departureDate)}</span>
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="text-xs text-gray-500">Fare from</div>
                    <div className="text-lg font-bold text-primary-900">
                      {formatCurrency(train.fareRange.min)}
                    </div>
                  </div>
                </div>

                {train.notice && (
                  <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {train.noticeFlagged && <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />}
                    <span>
                      {train.noticeFlagged && <strong>Sanitized notice: </strong>}
                      {train.notice}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-green-50 px-2.5 py-1 font-semibold text-green-700">
                      {train.seatSummary.available} / {train.seatSummary.total} available
                    </span>
                    {SEAT_TYPES.map((st) => (
                      <span key={st} className="rounded-full bg-gray-100 px-2 py-1 text-gray-700">
                        {st}: {train.seatSummary[st]}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectTrain(train)}
                    className="btn-accent py-2 text-xs"
                  >
                    Select Seats
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
