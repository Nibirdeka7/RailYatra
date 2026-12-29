import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ShieldCheck, TrainFront } from 'lucide-react';
import { searchApi } from '../api/search.api';
import { SearchForm } from '../components/search/SearchForm';
import { Button, EmptyState, Select, Skeleton, StatusBadge, Tooltip } from '../components/ui';
import { useBookingStore } from '../store/booking.store';
import { useSearchStore } from '../store/search.store';
import type { SearchTrainItem, SeatType } from '../types/api';
import { SEAT_TYPES } from '../utils/constants';
import { computeDuration, formatCurrency, formatDate, formatSeatType } from '../utils/format';
import { cn } from '../utils/cn';

type SortKey = 'departure' | 'fare' | 'availability';

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const storeFrom = useSearchStore((s) => s.from);
  const storeTo = useSearchStore((s) => s.to);
  const storeDate = useSearchStore((s) => s.date);
  const storeSeatType = useSearchStore((s) => s.seatType);
  const setSearchParamsInStore = useSearchStore((s) => s.setSearchParams);
  const setResultsInStore = useSearchStore((s) => s.setResults);
  const setSelectedTrain = useBookingStore((s) => s.setSelectedTrain);

  const qFrom = searchParams.get('from') ?? '';
  const qTo = searchParams.get('to') ?? '';
  const qDate = searchParams.get('date') ?? '';
  const qSeatType = (searchParams.get('seatType') as SeatType | '') || '';
  const [sortBy, setSortBy] = useState<SortKey>('departure');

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
      setResultsInStore(trainsQuery.data);
    }
  }, [trainsQuery.data, setResultsInStore]);

  const handleSearch = ({ from, to, date }: { from: string; to: string; date: string }) => {
    setSearchParamsInStore(from, to, date, qSeatType);
    const next: Record<string, string> = { from, to };
    if (date) next['date'] = date;
    if (qSeatType) next['seatType'] = qSeatType;
    setSearchParams(next);
  };

  const handleSeatTypeFilter = (nextType: SeatType | '') => {
    setSearchParamsInStore(qFrom || storeFrom, qTo || storeTo, qDate || storeDate, nextType);
    const next: Record<string, string> = {};
    if (qFrom) next['from'] = qFrom;
    if (qTo) next['to'] = qTo;
    if (qDate) next['date'] = qDate;
    if (nextType) next['seatType'] = nextType;
    setSearchParams(next);
  };

  const sortedTrains = useMemo(() => {
    const list = [...(trainsQuery.data?.trains ?? [])];
    if (sortBy === 'fare') {
      list.sort((a, b) => (a.fareRange.min ?? Infinity) - (b.fareRange.min ?? Infinity));
    } else if (sortBy === 'availability') {
      list.sort((a, b) => b.seatSummary.available - a.seatSummary.available);
    } else {
      list.sort((a, b) =>
        (a.fromStation.departureTime ?? '99:99').localeCompare(
          b.fromStation.departureTime ?? '99:99',
        ),
      );
    }
    return list;
  }, [trainsQuery.data?.trains, sortBy]);

  const handleSelectTrain = (train: SearchTrainItem) => {
    setSelectedTrain(train);
    navigate(`/seats/${train.scheduleId}`);
  };

  return (
    <div className="space-y-5">
      {/* Sticky compact search & filter toolbar */}
      <div className="sticky top-[60px] z-30 -mx-4 border-b border-[#E3E7ED] bg-[#F6F7F9]/95 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-3">
          <SearchForm
            compact
            initialFrom={qFrom || storeFrom}
            initialTo={qTo || storeTo}
            initialDate={qDate || storeDate}
            onSearch={handleSearch}
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => handleSeatTypeFilter('')}
                className={cn(
                  'h-7 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                  !qSeatType
                    ? 'border-[#0B1220] bg-[#0B1220] text-white'
                    : 'border-[#E3E7ED] bg-white text-[#475467] hover:border-[#CBD2DC] hover:text-[#0B1220]',
                )}
              >
                All berths
              </button>
              {SEAT_TYPES.map((st) => {
                const active = (qSeatType || storeSeatType) === st && qSeatType === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleSeatTypeFilter(st)}
                    className={cn(
                      'h-7 rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                      active
                        ? 'border-[#1D4ED8] bg-[#EFF6FF] text-[#1D4ED8]'
                        : 'border-[#E3E7ED] bg-white text-[#475467] hover:border-[#CBD2DC] hover:text-[#0B1220]',
                    )}
                  >
                    {formatSeatType(st)}
                  </button>
                );
              })}
            </div>

            <div className="w-40 shrink-0">
              <Select
                id="search-sort"
                name="sortBy"
                aria-label="Sort trains"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-8 text-xs"
              >
                <option value="departure">Sort: Departure</option>
                <option value="fare">Sort: Lowest fare</option>
                <option value="availability">Sort: Availability</option>
              </Select>
            </div>
          </div>
        </div>
      </div>

      {/* Results body */}
      {!qFrom || !qTo ? (
        <EmptyState
          icon={<TrainFront className="h-5 w-5" strokeWidth={1.75} />}
          title="Search a corridor"
          description="Enter an origin and destination station above to inspect live segment-aware schedules and berth fares."
        />
      ) : trainsQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="surface-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-4">
                <Skeleton className="h-5 w-56" />
                <Skeleton className="h-6 w-24" />
              </div>
              <div className="flex items-center gap-4">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-1 flex-1" />
                <Skeleton className="h-4 w-20" />
              </div>
            </div>
          ))}
        </div>
      ) : trainsQuery.error ? (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
          {trainsQuery.error instanceof Error ? trainsQuery.error.message : 'Unable to load trains'}
        </div>
      ) : sortedTrains.length === 0 ? (
        <EmptyState
          icon={<TrainFront className="h-5 w-5" strokeWidth={1.75} />}
          title="No matching trains"
          description={
            trainsQuery.data?.message ??
            'Try clearing the berth filter or selecting a different travel date.'
          }
          action={
            qSeatType ? (
              <Button variant="secondary" size="sm" onClick={() => handleSeatTypeFilter('')}>
                Clear berth filter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#667085]">
            <span>
              <strong className="font-medium text-[#0B1220] tabular">{sortedTrains.length}</strong>{' '}
              train{sortedTrains.length === 1 ? '' : 's'}
              {trainsQuery.data?.from && trainsQuery.data?.to && (
                <>
                  {' '}
                  · {trainsQuery.data.from.code} → {trainsQuery.data.to.code}
                </>
              )}
              {qDate ? ` · ${formatDate(qDate)}` : ''}
            </span>
          </div>

          {sortedTrains.map((train) => {
            const avail = train.seatSummary.available;
            const availTone = avail === 0 ? 'danger' : avail <= 5 ? 'warn' : 'open';
            const duration = computeDuration(
              train.fromStation.departureTime,
              train.toStation.arrivalTime,
            );
            const stops = Math.max(0, train.toSeq - train.fromSeq);

            return (
              <article
                key={train.scheduleId}
                className="surface-card flex flex-col gap-4 p-5 transition-colors duration-150 hover:border-[#CBD2DC] md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[15px] font-semibold text-[#0B1220]">
                      {train.trainName}
                    </h2>
                    <span className="rounded bg-[#F1F3F6] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#475467]">
                      {train.trainNumber}
                    </span>
                    <span className="rounded border border-[#E3E7ED] px-1.5 py-0.5 text-[11px] font-medium text-[#475467]">
                      {train.coachName}
                    </span>
                    {train.noticeFlagged && (
                      <Tooltip label={train.notice ?? 'Catalog notice sanitized'}>
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-medium text-[#047857]">
                          <ShieldCheck className="h-3 w-3" strokeWidth={1.75} />
                          Sanitized notice
                        </span>
                      </Tooltip>
                    )}
                  </div>

                  {/* Route hairline timeline */}
                  <div className="flex max-w-xl items-center gap-3">
                    <div className="shrink-0">
                      <p className="font-mono text-base font-semibold text-[#0B1220] tabular">
                        {train.fromStation.departureTime ?? '--:--'}
                      </p>
                      <p className="text-xs text-[#667085]">{train.fromStation.code}</p>
                    </div>

                    <div className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-[11px] text-[#667085] tabular">
                        {duration ? `${duration} · ` : ''}
                        {stops} stop{stops === 1 ? '' : 's'} · {train.distance} km
                      </span>
                      <div className="flex w-full items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#CBD2DC]" />
                        <span className="h-px flex-1 bg-[#E3E7ED]" />
                        <ArrowRight className="h-3 w-3 text-[#98A2B3]" strokeWidth={1.75} />
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p className="font-mono text-base font-semibold text-[#0B1220] tabular">
                        {train.toStation.arrivalTime ?? '--:--'}
                      </p>
                      <p className="text-xs text-[#667085]">{train.toStation.code}</p>
                    </div>
                  </div>
                </div>

                {/* Availability + Fare + CTA */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#E3E7ED] pt-3 md:flex-col md:items-end md:justify-center md:border-l md:border-t-0 md:pl-6 md:pt-0">
                  <div className="flex flex-col md:items-end gap-1">
                    <StatusBadge tone={availTone}>
                      <span className="tabular">
                        {avail} / {train.seatSummary.total} available
                      </span>
                    </StatusBadge>
                    <p className="text-sm font-semibold text-[#0B1220] tabular">
                      From {formatCurrency(train.fareRange.min)}
                    </p>
                  </div>

                  <Button
                    variant="primary"
                    size="sm"
                    disabled={avail === 0}
                    onClick={() => handleSelectTrain(train)}
                  >
                    Select seats
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
