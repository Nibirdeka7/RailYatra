import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield } from 'lucide-react';
import { adminApi } from '../api/admin.api';
import { formatDate } from '../utils/format';

export function AdminPage() {
  const queryClient = useQueryClient();
  const [stationForm, setStationForm] = useState({ name: '', code: '', city: '', state: '' });
  const [scheduleForm, setScheduleForm] = useState({ trainId: '', departureDate: '' });
  const [error, setError] = useState<string | null>(null);

  const stations = useQuery({ queryKey: ['adminStations'], queryFn: () => adminApi.listStations() });
  const trains = useQuery({ queryKey: ['adminTrains'], queryFn: () => adminApi.listTrains() });
  const schedules = useQuery({
    queryKey: ['adminSchedules'],
    queryFn: () => adminApi.listSchedules(),
  });

  const handleCreateStation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await adminApi.createStation(stationForm);
      setStationForm({ name: '', code: '', city: '', state: '' });
      await queryClient.invalidateQueries({ queryKey: ['adminStations'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create station');
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await adminApi.createSchedule(scheduleForm);
      setScheduleForm({ trainId: '', departureDate: '' });
      await queryClient.invalidateQueries({ queryKey: ['adminSchedules'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create schedule');
    }
  };

  const handleCancelSchedule = async (scheduleId: string) => {
    setError(null);
    try {
      await adminApi.cancelSchedule(scheduleId);
      await queryClient.invalidateQueries({ queryKey: ['adminSchedules'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel schedule');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Shield className="h-6 w-6 text-primary-900" />
        <h1 className="text-2xl font-bold text-primary-900">Admin Catalog Console</h1>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={(e) => void handleCreateStation(e)} className="card space-y-3">
          <h2 className="font-bold text-primary-900">Add Station</h2>
          <div className="grid grid-cols-2 gap-2">
            <input
              className="input-field"
              placeholder="Name"
              value={stationForm.name}
              onChange={(e) => setStationForm({ ...stationForm, name: e.target.value })}
              required
            />
            <input
              className="input-field uppercase"
              placeholder="Code (e.g. LKO)"
              value={stationForm.code}
              onChange={(e) => setStationForm({ ...stationForm, code: e.target.value })}
              required
            />
            <input
              className="input-field"
              placeholder="City"
              value={stationForm.city}
              onChange={(e) => setStationForm({ ...stationForm, city: e.target.value })}
              required
            />
            <input
              className="input-field"
              placeholder="State"
              value={stationForm.state}
              onChange={(e) => setStationForm({ ...stationForm, state: e.target.value })}
            />
          </div>
          <button type="submit" className="btn-primary text-xs">
            Create Station
          </button>
          <div className="text-xs text-gray-500">
            Total stations: {stations.data?.length ?? 0}
          </div>
        </form>

        <form onSubmit={(e) => void handleCreateSchedule(e)} className="card space-y-3">
          <h2 className="font-bold text-primary-900">Create Schedule</h2>
          <select
            className="input-field"
            value={scheduleForm.trainId}
            onChange={(e) => setScheduleForm({ ...scheduleForm, trainId: e.target.value })}
            required
          >
            <option value="">Select train…</option>
            {trains.data?.map((t) => (
              <option key={t.id} value={t.id}>
                {t.trainNumber} — {t.trainName}
              </option>
            ))}
          </select>
          <input
            type="date"
            className="input-field"
            value={scheduleForm.departureDate}
            onChange={(e) => setScheduleForm({ ...scheduleForm, departureDate: e.target.value })}
            required
          />
          <button type="submit" className="btn-accent text-xs">
            Initialize Schedule & Inventory
          </button>
        </form>
      </div>

      <div className="card space-y-3">
        <h2 className="font-bold text-primary-900">Active & Cancelled Schedules</h2>
        <div className="max-h-96 overflow-y-auto divide-y divide-gray-100 text-xs">
          {schedules.data?.map((s) => (
            <div key={s.id} className="flex items-center justify-between py-2.5">
              <div>
                <strong>
                  {s.train?.trainNumber} — {s.train?.trainName}
                </strong>{' '}
                · {formatDate(s.departureDate)}{' '}
                <span
                  className={`ml-2 rounded px-1.5 py-0.5 font-semibold ${
                    s.status === 'ACTIVE'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {s.status}
                </span>
              </div>
              {s.status === 'ACTIVE' && (
                <button
                  type="button"
                  onClick={() => void handleCancelSchedule(s.id)}
                  className="text-red-600 font-semibold hover:underline"
                >
                  Cancel Schedule
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
