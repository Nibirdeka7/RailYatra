import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LayoutGrid, Plus, Search, Trash2 } from 'lucide-react';
import { adminApi } from '../api/admin.api';
import {
  Button,
  Drawer,
  Input,
  Modal,
  SegmentedTabs,
  Select,
  StatusBadge,
} from '../components/ui';
import { toast } from '../store/toast.store';
import type { SeatType } from '../types/api';
import { SEAT_TYPES } from '../utils/constants';
import { formatDate, formatSeatCode, isoDateOffset } from '../utils/format';

type AdminTab = 'stations' | 'trains' | 'routes' | 'schedules';

function generateStandardBerths(): Array<{ seatNumber: number; seatType: SeatType; price: number }> {
  const layout: Array<{ seatType: SeatType; price: number }> = [
    { seatType: 'LOWER', price: 1800 },
    { seatType: 'MIDDLE', price: 1650 },
    { seatType: 'UPPER', price: 1550 },
    { seatType: 'LOWER', price: 1800 },
    { seatType: 'MIDDLE', price: 1650 },
    { seatType: 'UPPER', price: 1550 },
    { seatType: 'SIDE_LOWER', price: 1750 },
    { seatType: 'SIDE_UPPER', price: 1600 },
  ];
  return Array.from({ length: 24 }, (_, idx) => {
    const slot = layout[idx % layout.length]!;
    return { seatNumber: idx + 1, seatType: slot.seatType, price: slot.price };
  });
}

export function AdminPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('stations');
  const [stationSearch, setStationSearch] = useState('');
  const [stationPage, setStationPage] = useState(1);

  const [stationDrawerOpen, setStationDrawerOpen] = useState(false);
  const [trainDrawerOpen, setTrainDrawerOpen] = useState(false);
  const [routeDrawerOpen, setRouteDrawerOpen] = useState(false);
  const [scheduleDrawerOpen, setScheduleDrawerOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Form states
  const [stationForm, setStationForm] = useState({ name: '', code: '', city: '', state: '' });
  const [trainForm, setTrainForm] = useState({
    trainNumber: '',
    trainName: '',
    coachName: 'A1',
    notice: '',
    seats: generateStandardBerths(),
  });
  const [routeTrainId, setRouteTrainId] = useState('');
  const [routeStops, setRouteStops] = useState<
    Array<{
      stationId: string;
      sequenceNumber: number;
      arrivalTime: string;
      departureTime: string;
      distanceFromOrigin: number;
    }>
  >([
    { stationId: '', sequenceNumber: 1, arrivalTime: '', departureTime: '06:00', distanceFromOrigin: 0 },
    { stationId: '', sequenceNumber: 2, arrivalTime: '10:30', departureTime: '', distanceFromOrigin: 440 },
  ]);
  const [scheduleForm, setScheduleForm] = useState({
    trainId: '',
    departureDate: isoDateOffset(1),
  });

  const stationsQuery = useQuery({
    queryKey: ['adminStations', stationPage, stationSearch],
    queryFn: () =>
      adminApi.listStations({
        page: stationPage,
        limit: 25,
        ...(stationSearch.trim() ? { search: stationSearch.trim() } : {}),
      }),
  });
  const allStationsQuery = useQuery({
    queryKey: ['adminAllStations'],
    queryFn: () => adminApi.listStations({ page: 1, limit: 100 }),
    enabled: routeDrawerOpen,
  });
  const trainsQuery = useQuery({
    queryKey: ['adminTrains'],
    queryFn: () => adminApi.listTrains(),
  });
  const schedulesQuery = useQuery({
    queryKey: ['adminSchedules'],
    queryFn: () => adminApi.listSchedules(),
  });

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const stateTrimmed = stationForm.state.trim();
      await adminApi.createStation({
        name: stationForm.name.trim(),
        code: stationForm.code.trim().toUpperCase(),
        city: stationForm.city.trim(),
        ...(stateTrimmed ? { state: stateTrimmed } : {}),
      });
      setStationForm({ name: '', code: '', city: '', state: '' });
      setStationDrawerOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['adminStations'] });
      toast.success('Station created');
    } catch (err) {
      toast.error('Failed to create station', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const noticeTrimmed = trainForm.notice.trim();
      await adminApi.createTrain({
        trainNumber: trainForm.trainNumber.trim(),
        trainName: trainForm.trainName.trim(),
        coachName: trainForm.coachName.trim() || 'A1',
        ...(noticeTrimmed ? { notice: noticeTrimmed } : {}),
        seats: trainForm.seats,
      });
      setTrainForm({
        trainNumber: '',
        trainName: '',
        coachName: 'A1',
        notice: '',
        seats: generateStandardBerths(),
      });
      setTrainDrawerOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['adminTrains'] });
      toast.success('Train created');
    } catch (err) {
      toast.error('Failed to create train', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeTrainId) {
      toast.warn('Select a train first');
      return;
    }
    setBusy(true);
    try {
      await adminApi.createRoute(routeTrainId, {
        stations: routeStops.map((s, idx) => ({
          stationId: s.stationId,
          sequenceNumber: idx + 1,
          arrivalTime: s.arrivalTime.trim() || null,
          departureTime: s.departureTime.trim() || null,
          distanceFromOrigin: Number(s.distanceFromOrigin) || 0,
        })),
      });
      setRouteDrawerOpen(false);
      setRouteTrainId('');
      await queryClient.invalidateQueries({ queryKey: ['adminTrains'] });
      toast.success('Route saved');
    } catch (err) {
      toast.error('Failed to create route', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.createSchedule(scheduleForm);
      setScheduleDrawerOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['adminSchedules'] });
      toast.success('Schedule initialized');
    } catch (err) {
      toast.error('Failed to create schedule', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancelSchedule = async () => {
    if (!cancelTarget) return;
    setBusy(true);
    try {
      const res = await adminApi.cancelSchedule(cancelTarget.id);
      await queryClient.invalidateQueries({ queryKey: ['adminSchedules'] });
      toast.success(
        'Schedule cancelled',
        `${res.cancelledBookings} booking(s) cancelled, ${res.refundJobsQueued} refund(s) queued.`,
      );
    } catch (err) {
      toast.error('Failed to cancel schedule', err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
      setCancelTarget(null);
    }
  };

  const trains = trainsQuery.data ?? [];
  const trainsWithRoutes = trains.filter((t) => t.route && t.route.routeStations.length > 0);
  const trainsWithoutRoutes = trains.filter((t) => !t.route);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold text-[#0B1220]">Operations</h1>
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedTabs
            value={tab}
            onChange={setTab}
            options={[
              { value: 'stations', label: 'Stations', count: stationsQuery.data?.pagination?.total },
              { value: 'trains', label: 'Trains', count: trains.length },
              { value: 'routes', label: 'Routes', count: trainsWithRoutes.length },
              {
                value: 'schedules',
                label: 'Schedules',
                count: schedulesQuery.data?.length,
              },
            ]}
          />
          {tab === 'stations' && (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => setStationDrawerOpen(true)}
            >
              Add station
            </Button>
          )}
          {tab === 'trains' && (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => setTrainDrawerOpen(true)}
            >
              Add train
            </Button>
          )}
          {tab === 'routes' && (
            <Button
              variant="primary"
              size="sm"
              disabled={trainsWithoutRoutes.length === 0}
              icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => setRouteDrawerOpen(true)}
            >
              Assign route
            </Button>
          )}
          {tab === 'schedules' && (
            <Button
              variant="primary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => setScheduleDrawerOpen(true)}
            >
              Add schedule
            </Button>
          )}
        </div>
      </div>

      {/* Stations tab */}
      {tab === 'stations' && (
        <div className="space-y-3">
          <div className="max-w-xs">
            <Input
              id="admin-station-search"
              placeholder="Filter stations…"
              leftIcon={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
              value={stationSearch}
              onChange={(e) => {
                setStationSearch(e.target.value);
                setStationPage(1);
              }}
              className="h-9 text-xs"
            />
          </div>
          <div className="surface-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E3E7ED] bg-[#F1F3F6] text-[11px] font-medium text-[#475467]">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Station</th>
                  <th className="px-4 py-2.5">City</th>
                  <th className="px-4 py-2.5">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3E7ED]">
                {(stationsQuery.data?.data ?? []).map((st) => (
                  <tr key={st.id} className="hover:bg-[#F6F7F9]">
                    <td className="px-4 py-3 font-mono font-medium text-[#0B1220]">{st.code}</td>
                    <td className="px-4 py-3 font-medium text-[#0B1220]">{st.name}</td>
                    <td className="px-4 py-3 text-[#475467]">{st.city}</td>
                    <td className="px-4 py-3 text-[#667085]">{st.state ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Trains tab */}
      {tab === 'trains' && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E3E7ED] bg-[#F1F3F6] text-[11px] font-medium text-[#475467]">
              <tr>
                <th className="px-4 py-2.5">Number</th>
                <th className="px-4 py-2.5">Name</th>
                <th className="px-4 py-2.5">Coach</th>
                <th className="px-4 py-2.5 text-right">Berths</th>
                <th className="px-4 py-2.5">Route</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E7ED]">
              {trains.map((t) => (
                <tr key={t.id} className="hover:bg-[#F6F7F9]">
                  <td className="px-4 py-3 font-mono font-medium text-[#0B1220]">{t.trainNumber}</td>
                  <td className="px-4 py-3 font-medium text-[#0B1220]">{t.trainName}</td>
                  <td className="px-4 py-3 text-[#475467]">{t.coachName}</td>
                  <td className="px-4 py-3 text-right font-mono tabular text-[#0B1220]">
                    {t.totalSeats}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={t.route ? 'open' : 'warn'}>
                      {t.route ? `${t.route.routeStations.length} stops` : 'Unassigned'}
                    </StatusBadge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Routes tab */}
      {tab === 'routes' && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E3E7ED] bg-[#F1F3F6] text-[11px] font-medium text-[#475467]">
              <tr>
                <th className="px-4 py-2.5">Train</th>
                <th className="px-4 py-2.5">Corridor</th>
                <th className="px-4 py-2.5 text-right">Stops</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E7ED]">
              {trainsWithRoutes.map((t) => (
                <tr key={t.id} className="hover:bg-[#F6F7F9]">
                  <td className="px-4 py-3">
                    <span className="font-mono text-[#667085]">{t.trainNumber}</span>{' '}
                    <span className="font-medium text-[#0B1220]">{t.trainName}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-[#475467]">
                    {t.route?.routeStations.map((rs) => rs.station.code).join(' → ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular text-[#0B1220]">
                    {t.route?.routeStations.length ?? 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Schedules tab */}
      {tab === 'schedules' && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E3E7ED] bg-[#F1F3F6] text-[11px] font-medium text-[#475467]">
              <tr>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Train</th>
                <th className="px-4 py-2.5 text-right">Inventory</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E3E7ED]">
              {(schedulesQuery.data ?? []).map((s) => (
                <tr key={s.id} className="hover:bg-[#F6F7F9]">
                  <td className="px-4 py-3 font-mono tabular text-[#0B1220]">
                    {formatDate(s.departureDate, 'dd MMM yyyy')}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[#667085]">{s.train?.trainNumber}</span>{' '}
                    <span className="font-medium text-[#0B1220]">{s.train?.trainName}</span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular text-[#475467]">
                    {s.inventory ? `${s.inventory.available}/${s.inventory.totalSeats}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge tone={s.status === 'ACTIVE' ? 'open' : 'neutral'}>
                      {s.status}
                    </StatusBadge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {s.status === 'ACTIVE' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setCancelTarget({
                            id: s.id,
                            label: `${s.train?.trainNumber ?? ''} ${s.train?.trainName ?? ''} on ${formatDate(s.departureDate)}`,
                          })
                        }
                        className="text-[#B91C1C] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                      >
                        Cancel
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Drawers */}
      <Drawer
        open={stationDrawerOpen}
        onClose={() => setStationDrawerOpen(false)}
        title="Add station"
      >
        <form onSubmit={(e) => void handleCreateStation(e)} className="space-y-4 p-5">
          <Input
            id="drawer-station-name"
            label="Station name"
            placeholder="e.g. Lucknow Charbagh"
            value={stationForm.name}
            onChange={(e) => setStationForm({ ...stationForm, name: e.target.value })}
            required
          />
          <Input
            id="drawer-station-code"
            label="Station code"
            placeholder="e.g. LKO"
            className="font-mono uppercase"
            value={stationForm.code}
            onChange={(e) => setStationForm({ ...stationForm, code: e.target.value })}
            required
          />
          <Input
            id="drawer-station-city"
            label="City"
            placeholder="Lucknow"
            value={stationForm.city}
            onChange={(e) => setStationForm({ ...stationForm, city: e.target.value })}
            required
          />
          <Input
            id="drawer-station-state"
            label="State (optional)"
            placeholder="Uttar Pradesh"
            value={stationForm.state}
            onChange={(e) => setStationForm({ ...stationForm, state: e.target.value })}
          />
          <Button type="submit" variant="primary" loading={busy} className="w-full">
            Create station
          </Button>
        </form>
      </Drawer>

      <Drawer
        open={trainDrawerOpen}
        onClose={() => setTrainDrawerOpen(false)}
        title="Add train"
        widthClassName="max-w-[520px]"
      >
        <form onSubmit={(e) => void handleCreateTrain(e)} className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-3">
            <Input
              id="drawer-train-number"
              label="Train number"
              placeholder="12302"
              className="font-mono"
              value={trainForm.trainNumber}
              onChange={(e) => setTrainForm({ ...trainForm, trainNumber: e.target.value })}
              required
            />
            <Input
              id="drawer-coach-name"
              label="Coach"
              placeholder="A1"
              value={trainForm.coachName}
              onChange={(e) => setTrainForm({ ...trainForm, coachName: e.target.value })}
              required
            />
          </div>
          <Input
            id="drawer-train-name"
            label="Train name"
            placeholder="Rajdhani Express"
            value={trainForm.trainName}
            onChange={(e) => setTrainForm({ ...trainForm, trainName: e.target.value })}
            required
          />
          <Input
            id="drawer-train-notice"
            label="Notice (optional)"
            placeholder="Operational notice"
            value={trainForm.notice}
            onChange={(e) => setTrainForm({ ...trainForm, notice: e.target.value })}
          />

          <div className="space-y-2 border-t border-[#E3E7ED] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#475467]">
                Berth layout ({trainForm.seats.length} berths)
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<LayoutGrid className="h-3 w-3" strokeWidth={1.75} />}
                onClick={() => setTrainForm({ ...trainForm, seats: generateStandardBerths() })}
              >
                Generate 24 standard
              </Button>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-lg border border-[#E3E7ED] divide-y divide-[#E3E7ED]">
              {trainForm.seats.map((seat, idx) => (
                <div key={idx} className="grid grid-cols-[54px_1fr_92px_32px] items-center gap-2 px-2 py-1.5">
                  <span className="font-mono text-xs text-[#667085] tabular">
                    #{seat.seatNumber}
                  </span>
                  <select
                    aria-label={`Berth ${seat.seatNumber} type`}
                    value={seat.seatType}
                    onChange={(e) =>
                      setTrainForm({
                        ...trainForm,
                        seats: trainForm.seats.map((s, i) =>
                          i === idx ? { ...s, seatType: e.target.value as SeatType } : s,
                        ),
                      })
                    }
                    className="h-8 rounded border border-[#E3E7ED] bg-white px-2 text-xs"
                  >
                    {SEAT_TYPES.map((st) => (
                      <option key={st} value={st}>
                        {formatSeatCode(st)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    aria-label={`Berth ${seat.seatNumber} price`}
                    value={seat.price}
                    onChange={(e) =>
                      setTrainForm({
                        ...trainForm,
                        seats: trainForm.seats.map((s, i) =>
                          i === idx ? { ...s, price: Number(e.target.value) } : s,
                        ),
                      })
                    }
                    className="h-8 rounded border border-[#E3E7ED] bg-white px-2 font-mono text-xs tabular"
                  />
                  <button
                    type="button"
                    aria-label={`Remove berth ${seat.seatNumber}`}
                    onClick={() =>
                      setTrainForm({
                        ...trainForm,
                        seats: trainForm.seats.filter((_, i) => i !== idx),
                      })
                    }
                    className="flex h-7 w-7 items-center justify-center rounded text-[#667085] hover:bg-[#FEF2F2] hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <Button type="submit" variant="primary" loading={busy} className="w-full">
            Create train
          </Button>
        </form>
      </Drawer>

      <Drawer
        open={routeDrawerOpen}
        onClose={() => setRouteDrawerOpen(false)}
        title="Assign route"
        widthClassName="max-w-[520px]"
      >
        <form onSubmit={(e) => void handleCreateRoute(e)} className="space-y-4 p-5">
          <Select
            id="drawer-route-train"
            label="Train without route"
            value={routeTrainId}
            onChange={(e) => setRouteTrainId(e.target.value)}
            required
          >
            <option value="">Select train…</option>
            {trainsWithoutRoutes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.trainNumber} — {t.trainName}
              </option>
            ))}
          </Select>

          <div className="space-y-2">
            {routeStops.map((stop, idx) => (
              <div
                key={idx}
                className="grid grid-cols-[1fr_76px_76px_76px] items-center gap-2 rounded-lg border border-[#E3E7ED] p-2"
              >
                <select
                  aria-label={`Stop ${idx + 1} station`}
                  value={stop.stationId}
                  onChange={(e) =>
                    setRouteStops((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, stationId: e.target.value } : s)),
                    )
                  }
                  className="h-8 rounded border border-[#E3E7ED] bg-white px-2 text-xs"
                  required
                >
                  <option value="">Station #{idx + 1}</option>
                  {(allStationsQuery.data?.data ?? []).map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.code} — {st.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Arr HH:MM"
                  value={stop.arrivalTime}
                  onChange={(e) =>
                    setRouteStops((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, arrivalTime: e.target.value } : s)),
                    )
                  }
                  className="h-8 rounded border border-[#E3E7ED] px-2 font-mono text-[11px]"
                />
                <input
                  type="text"
                  placeholder="Dep HH:MM"
                  value={stop.departureTime}
                  onChange={(e) =>
                    setRouteStops((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, departureTime: e.target.value } : s)),
                    )
                  }
                  className="h-8 rounded border border-[#E3E7ED] px-2 font-mono text-[11px]"
                />
                <input
                  type="number"
                  min={0}
                  placeholder="km"
                  value={stop.distanceFromOrigin}
                  onChange={(e) =>
                    setRouteStops((prev) =>
                      prev.map((s, i) =>
                        i === idx ? { ...s, distanceFromOrigin: Number(e.target.value) } : s,
                      ),
                    )
                  }
                  className="h-8 rounded border border-[#E3E7ED] px-2 font-mono text-[11px] tabular"
                />
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setRouteStops((prev) => [
                  ...prev,
                  {
                    stationId: '',
                    sequenceNumber: prev.length + 1,
                    arrivalTime: '',
                    departureTime: '',
                    distanceFromOrigin: 0,
                  },
                ])
              }
            >
              Add stop
            </Button>
          </div>

          <Button type="submit" variant="primary" loading={busy} className="w-full">
            Save route
          </Button>
        </form>
      </Drawer>

      <Drawer
        open={scheduleDrawerOpen}
        onClose={() => setScheduleDrawerOpen(false)}
        title="Create schedule"
      >
        <form onSubmit={(e) => void handleCreateSchedule(e)} className="space-y-4 p-5">
          <Select
            id="drawer-schedule-train"
            label="Train"
            value={scheduleForm.trainId}
            onChange={(e) => setScheduleForm({ ...scheduleForm, trainId: e.target.value })}
            required
          >
            <option value="">Select train…</option>
            {trainsWithRoutes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.trainNumber} — {t.trainName}
              </option>
            ))}
          </Select>
          <Input
            id="drawer-schedule-date"
            label="Departure date"
            type="date"
            min={isoDateOffset(0)}
            value={scheduleForm.departureDate}
            onChange={(e) => setScheduleForm({ ...scheduleForm, departureDate: e.target.value })}
            required
          />
          <Button type="submit" variant="primary" loading={busy} className="w-full">
            Initialize schedule & inventory
          </Button>
        </form>
      </Drawer>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel schedule"
        description={cancelTarget?.label}
      >
        <div className="space-y-5">
          <p className="text-sm text-[#475467]">
            This will mark the schedule cancelled, release all active berth locks, cancel affected
            bookings, and queue refund jobs for captured payments.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCancelTarget(null)}>
              Keep schedule
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => void handleConfirmCancelSchedule()}
            >
              Confirm cancel
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
