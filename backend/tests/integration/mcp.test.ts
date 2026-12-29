import type { Server } from 'node:http';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/db/prisma.js';
import { closeMcpHandler, mcpRouter } from '../../src/mcp/mcp.routes.js';
import * as bookingService from '../../src/modules/booking/booking.service.js';
import { correlationIdMiddleware, corsMiddleware, errorHandler } from '../../src/shared/index.js';

const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';
const TEST_SCHEDULE_ID = '22222222-2222-4222-8222-222222222222';
const TEST_FROM_STATION_ID = '33333333-3333-4333-8333-333333333333';
const TEST_TO_STATION_ID = '44444444-4444-4444-8444-444444444444';
const TEST_SEAT_ID = '55555555-5555-4555-8555-555555555555';
const TEST_CONFIRMATION_ID = '66666666-6666-4666-8666-666666666666';
const TEST_BOOKING_ID = '77777777-7777-4777-8777-777777777777';

const EXPECTED_TOOLS = [
  'autocomplete_stations',
  'search_trains',
  'get_available_seats',
  'preview_booking',
  'create_booking',
  'get_booking_details',
  'list_my_bookings',
  'cancel_booking',
];

describe('MCP stateless 2026-07-28 server integration', () => {
  let httpServer: Server;
  let mcpUrl: URL;
  let bearerToken: string;

  beforeAll(async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: TEST_USER_ID,
      role: 'USER',
      email: 'mcp-test@rail-genie.local',
    } as never);

    vi.spyOn(bookingService, 'previewBooking').mockResolvedValue({
      confirmationId: TEST_CONFIRMATION_ID,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      totalAmount: '2000.00',
      currency: 'INR',
      summary: {
        scheduleId: TEST_SCHEDULE_ID,
        trainId: '88888888-8888-4888-8888-888888888888',
        trainNumber: '12301',
        trainName: 'Howrah Rajdhani Express',
        departureDate: '2027-01-10',
        fromStation: {
          stationId: TEST_FROM_STATION_ID,
          name: 'New Delhi',
          code: 'NDLS',
          sequenceNumber: 1,
        },
        toStation: {
          stationId: TEST_TO_STATION_ID,
          name: 'Howrah Junction',
          code: 'HWH',
          sequenceNumber: 5,
        },
      },
      seats: [
        {
          seatId: TEST_SEAT_ID,
          seatNumber: 1,
          seatType: 'LOWER',
          price: '2000.00',
          passengerName: 'Aarav Sharma',
        },
      ],
      passengers: [{ name: 'Aarav Sharma', age: 62, gender: 'MALE' }],
      seniorBerthSuggestions: [
        {
          seatId: TEST_SEAT_ID,
          seatNumber: 1,
          seatType: 'LOWER',
          price: '2000.00',
        },
      ],
    });

    vi.spyOn(bookingService, 'createBooking').mockResolvedValue({
      bookingId: TEST_BOOKING_ID,
      pnr: 'RG12345678',
      status: 'PAYMENT_PENDING',
      totalAmount: '2000.00',
      currency: 'INR',
      lockExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      seats: [],
      passengers: [],
      paymentOrder: {
        paymentOrderId: '99999999-9999-4999-8999-999999999999',
        gatewayOrderId: 'order_sbx_test123',
        gatewayPaymentLinkId: 'plink_sbx_test123',
        gatewayPaymentLinkUrl: 'http://localhost:5173/bookings/test?sandboxPay=1',
        amount: '2000.00',
        currency: 'INR',
        status: 'CREATED',
        gatewayProvider: 'sandbox',
        keyId: null,
      },
    });

    bearerToken = jwt.sign({ id: TEST_USER_ID, role: 'USER' }, env.JWT_ACCESS_SECRET, {
      expiresIn: '15m',
    });

    const app = express();
    app.use(correlationIdMiddleware);
    app.use(corsMiddleware);
    app.use(cookieParser());
    app.use(express.json({ limit: '1mb' }));
    app.use('/mcp', mcpRouter);
    app.use(errorHandler);

    await new Promise<void>((resolve) => {
      httpServer = app.listen(0, '127.0.0.1', () => resolve());
    });

    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral test port');
    }
    mcpUrl = new URL(`http://127.0.0.1:${addr.port}/mcp`);
  });

  afterAll(async () => {
    await closeMcpHandler();
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()));
    });
    vi.restoreAllMocks();
  });

  async function createAuthenticatedClient(): Promise<{
    client: Client;
    transport: StreamableHTTPClientTransport;
  }> {
    const transport = new StreamableHTTPClientTransport(mcpUrl, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${bearerToken}`,
        },
      },
    });
    const client = new Client({ name: 'mcp-integration-test', version: '1.0.0' });
    await client.connect(transport);
    return { client, transport };
  }

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const res = await fetch(mcpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    expect(res.status).toBe(401);
  });

  it('lists all 8 tools and never accepts userId in any input schema', async () => {
    const { client, transport } = await createAuthenticatedClient();
    try {
      const listResult = await client.listTools();
      const names = listResult.tools.map((t) => t.name).sort();
      expect(names).toEqual([...EXPECTED_TOOLS].sort());

      for (const tool of listResult.tools) {
        const props = (tool.inputSchema.properties ?? {}) as Record<string, unknown>;
        expect(Object.keys(props)).not.toContain('userId');
      }
    } finally {
      await transport.close();
    }
  });

  it('fails create_booking when confirmationId is omitted', async () => {
    const { client, transport } = await createAuthenticatedClient();
    try {
      const result = await client.callTool({
        name: 'create_booking',
        arguments: {
          scheduleId: TEST_SCHEDULE_ID,
          fromStationId: TEST_FROM_STATION_ID,
          toStationId: TEST_TO_STATION_ID,
          seatIds: [TEST_SEAT_ID],
          passengers: [{ name: 'Aarav Sharma', age: 62, gender: 'MALE' }],
        },
      });
      expect(result.isError).toBe(true);
    } finally {
      await transport.close();
    }
  });

  it('completes preview_booking -> create_booking flow end-to-end', async () => {
    const { client, transport } = await createAuthenticatedClient();
    try {
      const preview = await client.callTool({
        name: 'preview_booking',
        arguments: {
          scheduleId: TEST_SCHEDULE_ID,
          fromStationId: TEST_FROM_STATION_ID,
          toStationId: TEST_TO_STATION_ID,
          seatIds: [TEST_SEAT_ID],
          passengers: [{ name: 'Aarav Sharma', age: 62, gender: 'MALE' }],
        },
      });
      expect(preview.isError).toBeFalsy();
      const previewData = preview.structuredContent as { confirmationId: string; totalAmount: string };
      expect(previewData.confirmationId).toBe(TEST_CONFIRMATION_ID);
      expect(previewData.totalAmount).toBe('2000.00');

      const created = await client.callTool({
        name: 'create_booking',
        arguments: {
          confirmationId: previewData.confirmationId,
          scheduleId: TEST_SCHEDULE_ID,
          fromStationId: TEST_FROM_STATION_ID,
          toStationId: TEST_TO_STATION_ID,
          seatIds: [TEST_SEAT_ID],
          passengers: [{ name: 'Aarav Sharma', age: 62, gender: 'MALE' }],
        },
      });
      expect(created.isError).toBeFalsy();
      const createdData = created.structuredContent as {
        bookingId: string;
        pnr: string;
        status: string;
        paymentStatus: string;
        paymentLinkUrl: string | null;
        webUrl: string;
      };
      expect(createdData.bookingId).toBe(TEST_BOOKING_ID);
      expect(createdData.pnr).toBe('RG12345678');
      expect(createdData.status).toBe('PAYMENT_PENDING');
      expect(createdData.paymentStatus).toBe('CREATED');
      expect(createdData.paymentLinkUrl).toContain('sandboxPay=1');
      expect(createdData.webUrl).toContain(TEST_BOOKING_ID);
    } finally {
      await transport.close();
    }
  });
});
