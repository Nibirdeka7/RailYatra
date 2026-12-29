import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Calendar, MapPin, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { searchApi } from '../../api/search.api';
import { useDebounce } from '../../hooks/useDebounce';
import { cn } from '../../utils/cn';
import { isoDateOffset } from '../../utils/format';
import { Button } from '../ui/Button';

interface SearchFormProps {
  initialFrom?: string;
  initialTo?: string;
  initialDate?: string;
  compact?: boolean;
  onSearch: (params: { from: string; to: string; date: string }) => void;
}

export function SearchForm({
  initialFrom = '',
  initialTo = '',
  initialDate,
  compact = false,
  onSearch,
}: SearchFormProps) {
  const today = isoDateOffset(0);
  const tomorrow = isoDateOffset(1);

  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [date, setDate] = useState(initialDate || tomorrow);
  const [activeField, setActiveField] = useState<'from' | 'to' | null>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setFrom(initialFrom);
  }, [initialFrom]);
  useEffect(() => {
    setTo(initialTo);
  }, [initialTo]);
  useEffect(() => {
    if (initialDate) setDate(initialDate);
  }, [initialDate]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  const handleFocus = (field: 'from' | 'to') => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setActiveField(field);
  };

  const handleBlur = (field: 'from' | 'to') => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    blurTimerRef.current = setTimeout(() => {
      setActiveField((current) => (current === field ? null : current));
      blurTimerRef.current = null;
    }, 150);
  };

  const debouncedFrom = useDebounce(from, 220);
  const debouncedTo = useDebounce(to, 220);

  const fromQuery = useQuery({
    queryKey: ['autocomplete', debouncedFrom],
    queryFn: () => searchApi.autocomplete(debouncedFrom, 6),
    enabled: activeField === 'from' && debouncedFrom.trim().length >= 2,
    staleTime: 30_000,
  });

  const toQuery = useQuery({
    queryKey: ['autocomplete', debouncedTo],
    queryFn: () => searchApi.autocomplete(debouncedTo, 6),
    enabled: activeField === 'to' && debouncedTo.trim().length >= 2,
    staleTime: 30_000,
  });

  const handleSwap = () => {
    const prevFrom = from;
    setFrom(to);
    setTo(prevFrom);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const f = from.trim();
    const t = to.trim();
    if (!f || !t) return;
    setActiveField(null);
    onSearch({ from: f, to: t, date });
  };

  const renderDropdown = (field: 'from' | 'to') => {
    const data = field === 'from' ? fromQuery.data : toQuery.data;
    if (activeField !== field || !data || data.length === 0) return null;
    return (
      <ul
        role="listbox"
        className="floating-surface absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-60 overflow-y-auto rounded-xl py-1"
      >
        {data.map((station) => (
          <li key={station.stationId}>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                if (field === 'from') setFrom(station.code);
                else setTo(station.code);
                setActiveField(null);
              }}
              className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left transition-colors hover:bg-[#F1F3F6] cursor-pointer"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#0B1220]">{station.name}</p>
                <p className="truncate text-xs text-[#667085]">
                  {station.city}
                  {station.state ? `, ${station.state}` : ''}
                </p>
              </div>
              <span className="shrink-0 rounded bg-[#F1F3F6] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#475467]">
                {station.code}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(
        compact
          ? 'flex flex-col gap-2.5 lg:flex-row lg:items-center'
          : 'floating-surface rounded-2xl p-3 sm:p-4',
      )}
    >
      <div
        className={cn(
          'grid gap-2.5',
          compact
            ? 'flex-1 grid-cols-1 sm:grid-cols-[1fr_auto_1fr_170px]'
            : 'grid-cols-1 md:grid-cols-[1fr_auto_1fr_190px_auto] md:items-center',
        )}
      >
        <div className="relative">
          <MapPin
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]"
            strokeWidth={1.75}
          />
          <input
            id={compact ? 'compact-search-from' : 'hero-search-from'}
            name="from"
            type="text"
            value={from}
            onFocus={() => handleFocus('from')}
            onBlur={() => handleBlur('from')}
            onChange={(e) => {
              setFrom(e.target.value);
              handleFocus('from');
            }}
            placeholder="From station or city"
            aria-label="From station"
            autoComplete="off"
            required
            className={cn(
              'w-full rounded-xl border border-[#E3E7ED] bg-white pl-9 pr-3 text-sm text-[#0B1220] placeholder:text-[#667085] transition-colors hover:border-[#CBD2DC] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#EFF6FF]',
              compact ? 'h-10' : 'h-12',
            )}
          />
          {renderDropdown('from')}
        </div>

        <button
          type="button"
          onClick={handleSwap}
          aria-label="Swap origin and destination"
          className={cn(
            'mx-auto flex items-center justify-center rounded-full border border-[#E3E7ED] bg-white text-[#475467] transition-colors hover:bg-[#F1F3F6] hover:text-[#0B1220] cursor-pointer',
            compact ? 'h-9 w-9' : 'h-9 w-9',
          )}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>

        <div className="relative">
          <MapPin
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]"
            strokeWidth={1.75}
          />
          <input
            id={compact ? 'compact-search-to' : 'hero-search-to'}
            name="to"
            type="text"
            value={to}
            onFocus={() => handleFocus('to')}
            onBlur={() => handleBlur('to')}
            onChange={(e) => {
              setTo(e.target.value);
              handleFocus('to');
            }}
            placeholder="To station or city"
            aria-label="To station"
            autoComplete="off"
            required
            className={cn(
              'w-full rounded-xl border border-[#E3E7ED] bg-white pl-9 pr-3 text-sm text-[#0B1220] placeholder:text-[#667085] transition-colors hover:border-[#CBD2DC] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#EFF6FF]',
              compact ? 'h-10' : 'h-12',
            )}
          />
          {renderDropdown('to')}
        </div>

        <div className="relative">
          <Calendar
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]"
            strokeWidth={1.75}
          />
          <input
            id={compact ? 'compact-search-date' : 'hero-search-date'}
            name="date"
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Departure date"
            className={cn(
              'w-full rounded-xl border border-[#E3E7ED] bg-white pl-9 pr-3 text-sm text-[#0B1220] tabular transition-colors hover:border-[#CBD2DC] focus:border-[#1D4ED8] focus:outline-none focus:ring-2 focus:ring-[#EFF6FF]',
              compact ? 'h-10' : 'h-12',
            )}
          />
        </div>

        {!compact && (
          <Button
            type="submit"
            variant="primary"
            size="lg"
            icon={<Search className="h-4 w-4" strokeWidth={1.75} />}
            className="h-12 w-full px-6 md:w-auto"
          >
            Search trains
          </Button>
        )}
      </div>

      {compact ? (
        <Button
          type="submit"
          variant="primary"
          size="md"
          icon={<Search className="h-4 w-4" strokeWidth={1.75} />}
          className="h-10 w-full lg:w-auto"
        >
          Search
        </Button>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[#667085]">Quick date</span>
            <button
              type="button"
              onClick={() => setDate(today)}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer',
                date === today
                  ? 'border-[#0B1220] bg-[#0B1220] text-white'
                  : 'border-[#E3E7ED] bg-[#F1F3F6] text-[#475467] hover:text-[#0B1220]',
              )}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDate(tomorrow)}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors cursor-pointer',
                date === tomorrow
                  ? 'border-[#0B1220] bg-[#0B1220] text-white'
                  : 'border-[#E3E7ED] bg-[#F1F3F6] text-[#475467] hover:text-[#0B1220]',
              )}
            >
              Tomorrow
            </button>
          </div>
          <span className="text-[11px] text-[#667085]">
            Typo-tolerant station lookup
          </span>
        </div>
      )}
    </form>
  );
}
