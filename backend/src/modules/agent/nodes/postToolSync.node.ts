import type {
  ActiveConfirmationRecord,
  AgentStateValues,
  PendingPaymentArtifact,
  SegmentBounds,
} from '../state/agent.state.js';
import {
  mapBookingUpdatedEvent,
  mapPaymentReadyEvent,
  mapPreviewReadyEvent,
} from '../streaming/eventMapper.js';
import type { AgentSseEventType } from '../streaming/sse.js';

export interface PostToolSyncNodeDeps {
  sandboxMode: boolean;
  emit: (event: AgentSseEventType, data: unknown) => void;
}

function extractSeatIds(rawSeats: unknown): string[] {
  if (!Array.isArray(rawSeats)) {
    return [];
  }
  return rawSeats
    .map((seat) => {
      if (typeof seat !== 'object' || seat === null) {
        return '';
      }
      const id = (seat as Record<string, unknown>)['seatId'];
      return typeof id === 'string' ? id : '';
    })
    .filter(Boolean);
}

function extractPassengers(
  rawPassengers: unknown,
): Array<{ name: string; age: number; gender: string }> {
  if (!Array.isArray(rawPassengers)) {
    return [];
  }
  return rawPassengers.map((p) => {
    const rec = (typeof p === 'object' && p !== null ? p : {}) as Record<string, unknown>;
    return {
      name: typeof rec['name'] === 'string' ? rec['name'] : '',
      age: typeof rec['age'] === 'number' ? rec['age'] : 0,
      gender: typeof rec['gender'] === 'string' ? rec['gender'] : 'OTHER',
    };
  });
}

export function createPostToolSyncNode(deps: PostToolSyncNodeDeps) {
  return (state: AgentStateValues) => {
    let nextConfirmation: ActiveConfirmationRecord | null = state.activeConfirmation;
    let nextPendingPayment: PendingPaymentArtifact | null = state.pendingPayment;
    const discoveredSegments: Record<string, SegmentBounds> = {};

    for (const trace of state.lastToolResults) {
      if (trace.blocked || trace.result.isError || !trace.result.structuredContent) {
        continue;
      }

      const data = trace.result.structuredContent;

      if (trace.call.name === 'search_trains' && Array.isArray(data['trains'])) {
        for (const rawTrain of data['trains']) {
          if (typeof rawTrain !== 'object' || rawTrain === null) {
            continue;
          }
          const rec = rawTrain as Record<string, unknown>;
          const scheduleId = rec['scheduleId'];
          const fromSeq = rec['fromSeq'];
          const toSeq = rec['toSeq'];
          if (
            typeof scheduleId === 'string' &&
            scheduleId.length > 0 &&
            typeof fromSeq === 'number' &&
            typeof toSeq === 'number' &&
            Number.isFinite(fromSeq) &&
            Number.isFinite(toSeq) &&
            fromSeq < toSeq
          ) {
            discoveredSegments[scheduleId] = { fromSeq, toSeq };
          }
        }
      }

      if (trace.call.name === 'preview_booking') {
        const confirmationId = data['confirmationId'];
        const expiresAt = data['expiresAt'];
        const totalAmount = data['totalAmount'];
        const summary = data['summary'] as Record<string, unknown> | undefined;
        const fromStation = summary?.['fromStation'] as Record<string, unknown> | undefined;
        const toStation = summary?.['toStation'] as Record<string, unknown> | undefined;

        if (
          typeof confirmationId === 'string' &&
          typeof expiresAt === 'string' &&
          typeof totalAmount === 'string' &&
          typeof summary?.['scheduleId'] === 'string' &&
          typeof fromStation?.['stationId'] === 'string' &&
          typeof toStation?.['stationId'] === 'string'
        ) {
          nextConfirmation = {
            confirmationId,
            expiresAt,
            used: false,
            scheduleId: summary['scheduleId'],
            fromStationId: fromStation['stationId'],
            toStationId: toStation['stationId'],
            seatIds: extractSeatIds(data['seats']),
            passengers: extractPassengers(data['passengers']),
            totalAmount,
          };

          const previewEvt = mapPreviewReadyEvent(data);
          deps.emit(previewEvt.event, previewEvt.data);
        }
      }

      if (trace.call.name === 'create_booking') {
        if (nextConfirmation) {
          nextConfirmation = { ...nextConfirmation, used: true };
        }

        const paymentArtifact: PendingPaymentArtifact = {
          bookingId: typeof data['bookingId'] === 'string' ? data['bookingId'] : '',
          pnr: typeof data['pnr'] === 'string' ? data['pnr'] : '',
          amount: typeof data['totalAmount'] === 'string' ? data['totalAmount'] : '0',
          currency: typeof data['currency'] === 'string' ? data['currency'] : 'INR',
          lockExpiresAt: typeof data['lockExpiresAt'] === 'string' ? data['lockExpiresAt'] : '',
          razorpayOrderId: null,
          paymentLinkUrl:
            typeof data['paymentLinkUrl'] === 'string' ? data['paymentLinkUrl'] : null,
          webUrl: typeof data['webUrl'] === 'string' ? data['webUrl'] : null,
          sandboxMode: deps.sandboxMode,
        };
        nextPendingPayment = paymentArtifact;

        const paymentEvt = mapPaymentReadyEvent(paymentArtifact);
        deps.emit(paymentEvt.event, paymentEvt.data);
      }

      if (trace.call.name === 'cancel_booking') {
        const updateEvt = mapBookingUpdatedEvent({
          bookingId: data['bookingId'],
          pnr: data['pnr'],
          status: data['status'],
          refundQueued: data['refundQueued'],
        });
        deps.emit(updateEvt.event, updateEvt.data);
      }
    }

    return {
      activeConfirmation: nextConfirmation,
      pendingPayment: nextPendingPayment,
      ...(Object.keys(discoveredSegments).length > 0
        ? { lastSegmentByScheduleId: discoveredSegments }
        : {}),
      pendingToolCalls: [],
      approvedToolCalls: [],
    };
  };
}
