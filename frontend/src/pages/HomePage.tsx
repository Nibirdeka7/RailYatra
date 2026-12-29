import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Sparkles, Train, Zap } from 'lucide-react';
import { useState } from 'react';
import { useSearchStore } from '../store/search.store';

export function HomePage() {
  const navigate = useNavigate();
  const { from, to, date, setSearchParams } = useSearchStore();
  const [fromInput, setFromInput] = useState(from || 'NDLS');
  const [toInput, setToInput] = useState(to || 'CNB');
  const [dateInput, setDateInput] = useState(date);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchParams(fromInput.trim(), toInput.trim(), dateInput);
    navigate(
      `/search?from=${encodeURIComponent(fromInput.trim())}&to=${encodeURIComponent(toInput.trim())}&date=${encodeURIComponent(dateInput)}`,
    );
  };

  return (
    <div className="space-y-12 py-4">
      <section className="rounded-3xl bg-gradient-to-br from-primary-900 via-primary-800 to-primary-700 px-6 py-12 text-white shadow-lg sm:px-12">
        <div className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-accent-300">
            <Sparkles className="h-3.5 w-3.5" />
            AI-powered segment-aware railway booking
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">
            Book Indian Railways faster with <span className="text-accent-400">Rail Genie</span>
          </h1>
          <p className="text-sm text-primary-100 sm:text-base">
            Search with typo-tolerant station lookup, check live segment-level berth availability,
            or chat naturally in English & Hinglish with guaranteed preview-before-book safety.
          </p>
        </div>

        <form
          onSubmit={handleSearch}
          className="mt-8 grid gap-3 rounded-2xl bg-white p-4 text-gray-900 shadow-md sm:grid-cols-4"
        >
          <input
            type="text"
            value={fromInput}
            onChange={(e) => setFromInput(e.target.value)}
            placeholder="From (e.g. Delhi / NDLS)"
            className="input-field"
            required
          />
          <input
            type="text"
            value={toInput}
            onChange={(e) => setToInput(e.target.value)}
            placeholder="To (e.g. Kanpur / HWH)"
            className="input-field"
            required
          />
          <input
            type="date"
            value={dateInput}
            onChange={(e) => setDateInput(e.target.value)}
            className="input-field"
          />
          <button type="submit" className="btn-accent w-full">
            <Train className="h-4 w-4" />
            Search Trains
          </button>
        </form>
      </section>

      <section className="grid gap-6 sm:grid-cols-3">
        <div className="card space-y-2">
          <Zap className="h-6 w-6 text-accent-700" />
          <h2 className="font-bold text-primary-900">Live Segment Inventory</h2>
          <p className="text-sm text-gray-600">
            Zero sync lag — Postgres GiST exclusion constraints guarantee non-overlapping seat holds
            across partial routes.
          </p>
        </div>
        <div className="card space-y-2">
          <Sparkles className="h-6 w-6 text-accent-700" />
          <h2 className="font-bold text-primary-900">English & Hinglish AI</h2>
          <p className="text-sm text-gray-600">
            Ask &ldquo;Kal Delhi se Kanpur ek lower berth chahiye&rdquo; and review an itemized
            confirmation card before holding seats.
          </p>
          <Link to="/assistant" className="inline-block text-xs font-semibold text-primary-700 hover:underline">
            Open AI Assistant →
          </Link>
        </div>
        <div className="card space-y-2">
          <ShieldCheck className="h-6 w-6 text-accent-700" />
          <h2 className="font-bold text-primary-900">MCP v2 Ready</h2>
          <p className="text-sm text-gray-600">
            Connect Claude.ai, Cursor, or MCP Inspector directly to <code>/mcp</code> with scoped
            personal access tokens.
          </p>
        </div>
      </section>
    </div>
  );
}
