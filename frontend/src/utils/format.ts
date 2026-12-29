import { format, parseISO } from 'date-fns';
import type { SeatType } from '../types/api';
import { SEAT_TYPE_CODES, SEAT_TYPE_LABELS } from './constants';

export function formatDate(dateStr: string | Date | null | undefined, pattern = 'dd MMM yyyy'): string {
  if (!dateStr) return '—';
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : dateStr;
    return format(d, pattern);
  } catch {
    return String(dateStr);
  }
}

export function formatDateTime(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return '—';
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : dateStr;
    return format(d, 'dd MMM, HH:mm');
  } catch {
    return String(dateStr);
  }
}

export function formatCurrency(amount: number | string | null | undefined): string {
  if (amount == null || amount === '') return '—';
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (Number.isNaN(num)) return String(amount);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatSeatType(type: string): string {
  return SEAT_TYPE_LABELS[type as SeatType] ?? type;
}

export function formatSeatCode(type: string): string {
  return SEAT_TYPE_CODES[type as SeatType] ?? type;
}

export function formatSeatNumber(seatNumber: number): string {
  return String(seatNumber).padStart(2, '0');
}

export function formatCountdown(seconds: number | null | undefined): string {
  if (seconds == null || seconds <= 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function computeDuration(depTime: string | null, arrTime: string | null): string | null {
  if (!depTime || !arrTime) return null;
  const depParts = depTime.split(':').map(Number);
  const arrParts = arrTime.split(':').map(Number);
  if (depParts.length < 2 || arrParts.length < 2) return null;
  const depMin = (depParts[0] ?? 0) * 60 + (depParts[1] ?? 0);
  let arrMin = (arrParts[0] ?? 0) * 60 + (arrParts[1] ?? 0);
  if (arrMin <= depMin) {
    arrMin += 24 * 60;
  }
  const diff = arrMin - depMin;
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function isoDateOffset(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}
