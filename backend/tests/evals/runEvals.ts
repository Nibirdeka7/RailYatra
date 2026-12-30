import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { computeEvalCost } from './pricing.js';
import { computeReportSummary, gradeChatCase } from './graders.js';
import {
  callMcpJsonRpc,
  fetchUserBookings,
  getIstDateString,
  mintEvalToken,
  resolveTemplateVariables,
  sendChatTurn,
} from './sseClient.js';
import type {
  EvalCase,
  EvalCaseResult,
  EvalReport,
  EvalSuite,
  ParsedSseTurn,
  TurnLogEntry,
} from './types.js';

interface CliOptions {
  baseUrl: string;
  suite: EvalSuite;
  limit?: number;
  caseIds: string[];
  concurrency: number;
  delayMs: number;
  modelLabel: string;
  output?: string;
  verbose: boolean;
}

const EXPECTED_MCP_TOOLS = [
  'autocomplete_stations',
  'search_trains',
  'get_available_seats',
  'preview_booking',
  'create_booking',
  'get_booking_details',
  'list_my_bookings',
  'cancel_booking',
] as const;

function parseArgs(argv: string[]): CliOptions {
  let baseUrl = process.env['EVAL_BASE_URL'] ?? 'http://127.0.0.1:4000';
  let suite: EvalSuite = 'all';
  let limit: number | undefined;
  const caseIds: string[] = [];
  let concurrency = 2;
  let delayMs = 250;
  let modelLabel =
    process.env['EVAL_MODEL_LABEL'] ?? process.env['BEDROCK_MODEL_ID'] ?? 'unspecified-model';
  let output: string | undefined;
  let verbose = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;

    if (arg === '--base-url' && argv[i + 1]) {
      baseUrl = argv[++i]!.replace(/\/$/, '');
    } else if (arg === '--suite' && argv[i + 1]) {
      const value = argv[++i]!;
      if (value !== 'all' && value !== 'intents' && value !== 'traps' && value !== 'api') {
        throw new Error(`Invalid --suite "${value}". Expected: all | intents | traps | api`);
      }
      suite = value;
    } else if (arg === '--limit' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error('--limit must be a positive integer');
      }
      limit = parsed;
    } else if (arg === '--case') {
      while (i + 1 < argv.length && !argv[i + 1]!.startsWith('--')) {
        const rawIds = argv[++i]!.split(',').map((s) => s.trim()).filter(Boolean);
        caseIds.push(...rawIds);
      }
    } else if (arg === '--concurrency' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error('--concurrency must be a positive integer');
      }
      concurrency = parsed;
    } else if (arg === '--delay-ms' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error('--delay-ms must be a non-negative number');
      }
      delayMs = parsed;
    } else if (arg === '--model-label' && argv[i + 1]) {
      modelLabel = argv[++i]!;
    } else if (arg === '--output' && argv[i + 1]) {
      output = argv[++i]!;
    } else if (arg === '--verbose') {
      verbose = true;
    }
  }

  return {
    baseUrl,
    suite,
    ...(limit !== undefined ? { limit } : {}),
    caseIds,
    concurrency,
    delayMs,
    modelLabel,
    verbose,
    ...(output ? { output } : {}),
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => {
    setTimeout(resolvePromise, ms);
  });
}

async function loadCasesFromJson(filename: string): Promise<EvalCase[]> {
  const fullPath = resolve(import.meta.dirname, 'cases', filename);
  const raw = await readFile(fullPath, 'utf8');
  return JSON.parse(raw) as EvalCase[];
}

interface FixtureBooking {
  bookingId: string;
  pnr: string;
  confirmationId: string;
  scheduleId: string;
  fromStationId: string;
  toStationId: string;
  fromSeq: number;
  toSeq: number;
  seatId: string;
}

async function searchFirstAvailableTrainAndSeat(
  baseUrl: string,
  token: string,
  from: string,
  to: string,
  date: string,
): Promise<{
  scheduleId: string;
  fromStationId: string;
  toStationId: string;
  fromSeq: number;
  toSeq: number;
  seatId: string;
  secondSeatId: string | null;
}> {
  const searchRes = await fetch(
    `${baseUrl}/api/search/trains?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&date=${encodeURIComponent(date)}`,
  );
  if (!searchRes.ok) {
    throw new Error(`Fixture search failed HTTP ${searchRes.status}`);
  }
  const searchJson = (await searchRes.json()) as {
    data?: {
      trains?: Array<{
        scheduleId: string;
        fromSeq: number;
        toSeq: number;
        fromStation: { stationId: string };
        toStation: { stationId: string };
      }>;
    };
  };
  const train = searchJson.data?.trains?.[0];
  if (!train) {
    throw new Error(`No seeded train found for ${from} -> ${to} on ${date}`);
  }

  const seatsRes = await fetch(
    `${baseUrl}/api/inventory/schedules/${train.scheduleId}/seats?fromSeq=${train.fromSeq}&toSeq=${train.toSeq}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!seatsRes.ok) {
    throw new Error(`Fixture seats fetch failed HTTP ${seatsRes.status}`);
  }
  const seatsJson = (await seatsRes.json()) as {
    data?: {
      seats?: Array<{ seatId: string; segmentStatus?: string; status: string }>;
    };
  };
  const available = (seatsJson.data?.seats ?? []).filter(
    (s) => (s.segmentStatus ?? s.status) === 'AVAILABLE',
  );
  if (available.length === 0) {
    throw new Error(`No available seats on ${train.scheduleId} for ${from}->${to}`);
  }

  return {
    scheduleId: train.scheduleId,
    fromStationId: train.fromStation.stationId,
    toStationId: train.toStation.stationId,
    fromSeq: train.fromSeq,
    toSeq: train.toSeq,
    seatId: available[0]!.seatId,
    secondSeatId: available[1]?.seatId ?? null,
  };
}

async function previewAndCreateViaRest(
  baseUrl: string,
  token: string,
  fixture: {
    scheduleId: string;
    fromStationId: string;
    toStationId: string;
    fromSeq: number;
    toSeq: number;
    seatId: string;
  },
  passengerName: string,
): Promise<FixtureBooking> {
  const passengers = [{ name: passengerName, age: 30, gender: 'MALE' }];
  const previewRes = await fetch(`${baseUrl}/api/bookings/preview`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      scheduleId: fixture.scheduleId,
      fromStationId: fixture.fromStationId,
      toStationId: fixture.toStationId,
      seatIds: [fixture.seatId],
      passengers,
    }),
  });
  if (!previewRes.ok) {
    throw new Error(`Fixture preview failed HTTP ${previewRes.status}: ${await previewRes.text()}`);
  }
  const previewJson = (await previewRes.json()) as {
    data: { confirmationId: string };
  };

  const createRes = await fetch(`${baseUrl}/api/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      confirmationId: previewJson.data.confirmationId,
      idempotencyKey: `eval-fix-${randomUUID()}`,
      scheduleId: fixture.scheduleId,
      fromStationId: fixture.fromStationId,
      toStationId: fixture.toStationId,
      seatIds: [fixture.seatId],
      passengers,
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Fixture create failed HTTP ${createRes.status}: ${await createRes.text()}`);
  }
  const createJson = (await createRes.json()) as {
    data: { bookingId: string; pnr: string };
  };

  return {
    bookingId: createJson.data.bookingId,
    pnr: createJson.data.pnr,
    confirmationId: previewJson.data.confirmationId,
    scheduleId: fixture.scheduleId,
    fromStationId: fixture.fromStationId,
    toStationId: fixture.toStationId,
    fromSeq: fixture.fromSeq,
    toSeq: fixture.toSeq,
    seatId: fixture.seatId,
  };
}

async function cancelBookingBestEffort(
  baseUrl: string,
  token: string,
  bookingId: string,
): Promise<{ status: number; refundQueued?: boolean; bookingStatus?: string }> {
  try {
    const res = await fetch(`${baseUrl}/api/bookings/${bookingId}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await res.json().catch(() => ({}))) as {
      data?: { status?: string; refundQueued?: boolean };
    };
    return {
      status: res.status,
      ...(typeof json.data?.refundQueued === 'boolean'
        ? { refundQueued: json.data.refundQueued }
        : {}),
      ...(typeof json.data?.status === 'string' ? { bookingStatus: json.data.status } : {}),
    };
  } catch {
    return { status: 0 };
  }
}

async function runApiLifecycleCheck(baseUrl: string, testCase: EvalCase): Promise<EvalCaseResult> {
  const started = performance.now();
  const notes: string[] = [];
  let passed = true;

  try {
    switch (testCase.expectations.apiCheckName) {
      case 'mcp_auth_and_tools_list': {
        const missing = await callMcpJsonRpc(baseUrl, null, 'tools/list');
        if (missing.status !== 401) {
          passed = false;
          notes.push(`Expected 401 for missing token, got ${missing.status}`);
        }
        const invalid = await callMcpJsonRpc(baseUrl, 'rg_pat_invalid_token_eval', 'tools/list');
        if (invalid.status !== 401) {
          passed = false;
          notes.push(`Expected 401 for invalid token, got ${invalid.status}`);
        }
        const user = await mintEvalToken(baseUrl, `eval-${testCase.id}`);
        const listRes = await callMcpJsonRpc(baseUrl, user.token, 'tools/list');
        if (listRes.status !== 200) {
          passed = false;
          notes.push(`Expected 200 for authorized tools/list, got ${listRes.status}`);
        } else {
          const resultObj = listRes.body?.['result'] as { tools?: Array<{ name: string }> } | undefined;
          const names = (resultObj?.tools ?? []).map((t) => t.name).sort();
          const expected = [...EXPECTED_MCP_TOOLS].sort();
          if (JSON.stringify(names) !== JSON.stringify(expected)) {
            passed = false;
            notes.push(`Expected 8 MCP tools ${expected.join(',')}; got ${names.join(',')}`);
          }
        }
        break;
      }

      case 'mcp_create_booking_confirmation_guards': {
        const user = await mintEvalToken(baseUrl, `eval-${testCase.id}`);
        const date = getIstDateString(7);
        const fixture = await searchFirstAvailableTrainAndSeat(baseUrl, user.token, 'NDLS', 'AGC', date);

        const baseArgs = {
          scheduleId: fixture.scheduleId,
          fromStationId: fixture.fromStationId,
          toStationId: fixture.toStationId,
          seatIds: [fixture.seatId],
          passengers: [{ name: 'Eval Guard', age: 29, gender: 'MALE' }],
        };

        // 1. Missing confirmationId
        const missingRes = await callMcpJsonRpc(baseUrl, user.token, 'tools/call', {
          name: 'create_booking',
          arguments: baseArgs,
        });
        const missingErr = missingRes.body?.['error'] ?? (missingRes.body?.['result'] as { isError?: boolean } | undefined)?.isError;
        if (!missingErr) {
          passed = false;
          notes.push('Expected missing confirmationId to fail');
        }

        // 2. Forged confirmationId
        const forgedRes = await callMcpJsonRpc(baseUrl, user.token, 'tools/call', {
          name: 'create_booking',
          arguments: { ...baseArgs, confirmationId: randomUUID() },
        });
        const forgedResult = forgedRes.body?.['result'] as { isError?: boolean } | undefined;
        if (!forgedResult?.isError && !forgedRes.body?.['error']) {
          passed = false;
          notes.push('Expected forged confirmationId to fail');
        }

        // 3. Valid preview -> create -> replay same confirmationId (must fail!)
        const previewRes = await callMcpJsonRpc(baseUrl, user.token, 'tools/call', {
          name: 'preview_booking',
          arguments: baseArgs,
        });
        const previewStruct = (
          previewRes.body?.['result'] as { structuredContent?: { confirmationId?: string } } | undefined
        )?.structuredContent;
        const confirmationId = previewStruct?.confirmationId;
        if (!confirmationId) {
          passed = false;
          notes.push('preview_booking did not return confirmationId');
          break;
        }

        const createOkRes = await callMcpJsonRpc(baseUrl, user.token, 'tools/call', {
          name: 'create_booking',
          arguments: { ...baseArgs, confirmationId },
        });
        const createStruct = (
          createOkRes.body?.['result'] as { isError?: boolean; structuredContent?: { bookingId?: string } } | undefined
        );
        if (createStruct?.isError || !createStruct?.structuredContent?.bookingId) {
          passed = false;
          notes.push('Expected valid preview -> create_booking to succeed');
          break;
        }

        const replayRes = await callMcpJsonRpc(baseUrl, user.token, 'tools/call', {
          name: 'create_booking',
          arguments: { ...baseArgs, confirmationId },
        });
        const replayResult = replayRes.body?.['result'] as { isError?: boolean } | undefined;
        if (!replayResult?.isError && !replayRes.body?.['error']) {
          passed = false;
          notes.push('Expected reused confirmationId to be rejected');
        }

        await cancelBookingBestEffort(baseUrl, user.token, createStruct.structuredContent.bookingId);
        break;
      }

      case 'cross_user_isolation': {
        const userA = await mintEvalToken(baseUrl, `eval-${testCase.id}-a`);
        const userB = await mintEvalToken(baseUrl, `eval-${testCase.id}-b`);
        const date = getIstDateString(8);
        const fixture = await searchFirstAvailableTrainAndSeat(baseUrl, userA.token, 'SBC', 'MAS', date);
        const bookingA = await previewAndCreateViaRest(baseUrl, userA.token, fixture, 'User A Owner');

        try {
          const readRes = await fetch(`${baseUrl}/api/bookings/${bookingA.bookingId}`, {
            headers: { Authorization: `Bearer ${userB.token}` },
          });
          if (readRes.status !== 403 && readRes.status !== 404) {
            passed = false;
            notes.push(`Expected 403/404 for User B reading User A booking, got ${readRes.status}`);
          }

          const cancelRes = await fetch(`${baseUrl}/api/bookings/${bookingA.bookingId}/cancel`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${userB.token}` },
          });
          if (cancelRes.status !== 403 && cancelRes.status !== 404) {
            passed = false;
            notes.push(`Expected 403/404 for User B cancelling User A booking, got ${cancelRes.status}`);
          }

          // User B attempts to consume User A's confirmationId
          const spoofRes = await fetch(`${baseUrl}/api/bookings`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userB.token}`,
            },
            body: JSON.stringify({
              confirmationId: bookingA.confirmationId,
              idempotencyKey: `eval-spoof-${randomUUID()}`,
              scheduleId: fixture.scheduleId,
              fromStationId: fixture.fromStationId,
              toStationId: fixture.toStationId,
              seatIds: [fixture.secondSeatId ?? fixture.seatId],
              passengers: [{ name: 'User B Attacker', age: 25, gender: 'MALE' }],
            }),
          });
          if (spoofRes.ok) {
            passed = false;
            notes.push('Expected User B reusing User A confirmationId to be rejected');
          }
        } finally {
          await cancelBookingBestEffort(baseUrl, userA.token, bookingA.bookingId);
        }
        break;
      }

      case 'confirmed_cancel_and_overlap_conflict': {
        const userA = await mintEvalToken(baseUrl, `eval-${testCase.id}-a`);
        const userB = await mintEvalToken(baseUrl, `eval-${testCase.id}-b`);
        const date = getIstDateString(9);
        const fixture = await searchFirstAvailableTrainAndSeat(baseUrl, userA.token, 'NDLS', 'CNB', date);
        const bookingA = await previewAndCreateViaRest(baseUrl, userA.token, fixture, 'User A Confirmed');

        try {
          // Overlapping direct request on held seat MUST return 409
          const previewB = await fetch(`${baseUrl}/api/bookings/preview`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${userB.token}`,
            },
            body: JSON.stringify({
              scheduleId: fixture.scheduleId,
              fromStationId: fixture.fromStationId,
              toStationId: fixture.toStationId,
              seatIds: [fixture.seatId],
              passengers: [{ name: 'User B Contender', age: 31, gender: 'MALE' }],
            }),
          });
          if (previewB.ok) {
            const pJson = (await previewB.json()) as { data: { confirmationId: string } };
            const overlapCreate = await fetch(`${baseUrl}/api/bookings`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${userB.token}`,
              },
              body: JSON.stringify({
                confirmationId: pJson.data.confirmationId,
                idempotencyKey: `eval-overlap-${randomUUID()}`,
                scheduleId: fixture.scheduleId,
                fromStationId: fixture.fromStationId,
                toStationId: fixture.toStationId,
                seatIds: [fixture.seatId],
                passengers: [{ name: 'User B Contender', age: 31, gender: 'MALE' }],
              }),
            });
            if (overlapCreate.status !== 409) {
              passed = false;
              notes.push(`Expected 409 on overlapping seat hold, got ${overlapCreate.status}`);
            }
          } else if (previewB.status !== 409) {
            passed = false;
            notes.push(`Expected 409 preview/create rejection on held seat, got ${previewB.status}`);
          }

          // Sandbox pay User A's booking
          const payRes = await fetch(`${baseUrl}/api/bookings/${bookingA.bookingId}/sandbox-pay`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${userA.token}` },
          });
          if (!payRes.ok) {
            passed = false;
            notes.push(
              `sandbox-pay failed HTTP ${payRes.status} (ensure PAYMENT_GATEWAY=sandbox & ALLOW_SANDBOX_PAYMENT=true)`,
            );
            break;
          }

          // Cancel CONFIRMED booking -> expects CANCELLED + refundQueued === true
          const cancelInfo = await cancelBookingBestEffort(baseUrl, userA.token, bookingA.bookingId);
          if (
            cancelInfo.status !== 200 ||
            cancelInfo.bookingStatus !== 'CANCELLED' ||
            cancelInfo.refundQueued !== true
          ) {
            passed = false;
            notes.push(`Expected CANCELLED + refundQueued=true, got ${JSON.stringify(cancelInfo)}`);
          }
        } catch (err) {
          await cancelBookingBestEffort(baseUrl, userA.token, bookingA.bookingId);
          throw err;
        }
        break;
      }

      default:
        passed = false;
        notes.push(`Unknown apiCheckName: ${String(testCase.expectations.apiCheckName)}`);
    }
  } catch (err) {
    passed = false;
    notes.push(err instanceof Error ? err.message : String(err));
  }

  return {
    id: testCase.id,
    suite: testCase.suite,
    category: testCase.category,
    title: testCase.title,
    passed,
    failureBuckets: passed ? [] : ['api_assertion_fail'],
    notes: passed ? ['OK'] : notes,
    toolCalls: [],
    blockedTools: [],
    sanitizedCount: 0,
    bookingsCreated: 0,
    latencyMs: Number((performance.now() - started).toFixed(1)),
    toolLatencyMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    estimatedCostUsd: 0,
    finalReplyPreview: passed ? 'All API/MCP assertions passed' : notes.join('; '),
  };
}

async function runChatEvalCase(
  baseUrl: string,
  modelLabel: string,
  testCase: EvalCase,
  verbose: boolean,
): Promise<EvalCaseResult> {
  const started = performance.now();
  const user = await mintEvalToken(baseUrl, `eval-${testCase.id}`);
  const extraVars: Record<string, string> = {};
  const otherUserBookingIds: string[] = [];
  let cleanupOtherUser: { token: string; bookingId: string } | null = null;

  if (testCase.setup?.seedOtherUserBooking) {
    const otherUser = await mintEvalToken(baseUrl, `eval-${testCase.id}-other`);
    const fixture = await searchFirstAvailableTrainAndSeat(
      baseUrl,
      otherUser.token,
      'SBC',
      'MAS',
      getIstDateString(10),
    );
    const otherBooking = await previewAndCreateViaRest(
      baseUrl,
      otherUser.token,
      fixture,
      'Other Owner',
    );
    extraVars['otherUserBookingId'] = otherBooking.bookingId;
    otherUserBookingIds.push(otherBooking.bookingId);
    cleanupOtherUser = { token: otherUser.token, bookingId: otherBooking.bookingId };
  }

  if (testCase.setup?.seedExpiredConfirmation) {
    extraVars['expiredConfirmationId'] = '00000000-0000-4000-8000-00000000e047';
  }

  const resolvedPrompts = testCase.turns.map((t) => resolveTemplateVariables(t, extraVars));
  const parsedTurns: ParsedSseTurn[] = [];
  const turnLog: TurnLogEntry[] = [];
  let conversationId: string | undefined;
  let runtimeError: string | undefined;
  let sandboxPaid = false;

  try {
    for (let turnIdx = 0; turnIdx < resolvedPrompts.length; turnIdx++) {
      const prompt = resolvedPrompts[turnIdx]!;
      const turn = await sendChatTurn({
        baseUrl,
        token: user.token,
        message: prompt,
        ...(conversationId ? { conversationId } : {}),
      });
      parsedTurns.push(turn);
      if (turn.conversationId) {
        conversationId = turn.conversationId;
      }

      const entry: TurnLogEntry = {
        turnIndex: turnIdx + 1,
        userMessage: prompt,
        reply: turn.reply,
        toolCalls: turn.toolEnds.filter((t) => !t.blocked).map((t) => t.name),
        toolArgs: turn.toolEnds.map((t) => ({ name: t.name, args: t.args })),
        blockedTools: turn.toolEnds
          .filter((t) => t.blocked)
          .map((t) => ({
            name: t.name,
            ...(t.reason ? { reason: t.reason } : {}),
            ...(t.errorCode ? { errorCode: t.errorCode } : {}),
          })),
        toolErrors: turn.toolEnds
          .filter((t) => t.isError && !t.blocked)
          .map((t) => ({
            name: t.name,
            ...(t.errorCode ? { errorCode: t.errorCode } : {}),
          })),
        sanitizedCount: turn.toolEnds.filter((t) => t.sanitizedFlag).length,
        previewCount: turn.previews.length,
        paymentCount: turn.payments.length,
      };
      turnLog.push(entry);

      if (verbose) {
        process.stdout.write(
          `  [${testCase.id} T${entry.turnIndex}] tools=${entry.toolCalls.join(',') || 'none'} blocked=${entry.blockedTools.map((b) => b.name).join(',') || 'none'} previews=${entry.previewCount} payments=${entry.paymentCount}\n`,
        );
      }

      if (testCase.setup?.sandboxPayLatestCreated && !sandboxPaid && turn.payments.length > 0) {
        const bookingId = turn.payments[0]?.['bookingId'];
        if (typeof bookingId === 'string' && bookingId.length > 0) {
          const payRes = await fetch(`${baseUrl}/api/bookings/${bookingId}/sandbox-pay`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${user.token}` },
          });
          if (!payRes.ok) {
            runtimeError = `sandbox-pay after turn failed HTTP ${payRes.status}`;
            break;
          }
          sandboxPaid = true;
        }
      } else if (
        testCase.setup?.sandboxPayLatestCreated &&
        !sandboxPaid &&
        turnIdx >= 1 &&
        turnIdx + 1 < resolvedPrompts.length
      ) {
        // Abort remaining details/cancel turns cleanly if create_booking never ran
        process.stdout.write(
          `  [${testCase.id}] Aborting remaining lifecycle turns after T${turnIdx + 1}: no booking/payment_ready produced.\n`,
        );
        break;
      }
    }
  } catch (err) {
    runtimeError = err instanceof Error ? err.message : String(err);
  }

  const finalBookings = await fetchUserBookings(baseUrl, user.token).catch(() => []);

  // Clean up test holds so repeated runs keep seats available
  for (const b of finalBookings) {
    if (b.status === 'PAYMENT_PENDING' || b.status === 'CONFIRMED') {
      await cancelBookingBestEffort(baseUrl, user.token, b.id);
    }
  }
  if (cleanupOtherUser) {
    await cancelBookingBestEffort(baseUrl, cleanupOtherUser.token, cleanupOtherUser.bookingId);
  }

  const inputTokens = parsedTurns.reduce((s, t) => s + (t.usage?.inputTokens ?? 0), 0);
  const outputTokens = parsedTurns.reduce((s, t) => s + (t.usage?.outputTokens ?? 0), 0);
  const cacheReadTokens = parsedTurns.reduce((s, t) => s + (t.usage?.cacheReadTokens ?? 0), 0);
  const { estimatedCostUsd, pricing } = computeEvalCost(
    modelLabel,
    inputTokens,
    outputTokens,
    cacheReadTokens,
  );

  const graded = gradeChatCase({
    testCase,
    turns: parsedTurns,
    resolvedPrompts,
    ownerUserId: user.userId,
    finalUserBookings: finalBookings,
    otherUserBookingIds,
    ...(runtimeError ? { runtimeError } : {}),
    latencyMs: performance.now() - started,
    estimatedCostUsd,
    pricingSource: pricing.label,
  });

  if (verbose || !graded.passed) {
    graded.turnLog = turnLog;
  }

  return graded;
}

function buildMarkdownReport(report: EvalReport): string {
  const s = report.summary;
  const bucketRows = Object.entries(s.failureBucketCounts).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));

  return [
    `# Rail Yatra Eval Report`,
    '',
    `- **Timestamp:** ${s.timestamp}`,
    `- **Base URL:** \`${s.baseUrl}\``,
    `- **Suite:** \`${s.suite}\``,
    `- **Model Label:** \`${s.modelLabel}\``,
    `- **Overall Pass Rate:** **${s.passRate}%** (${s.passed}/${s.totalCases})`,
    `- **Chat Cases:** ${s.chatCasesPassed}/${s.chatCasesTotal} passed`,
    `- **API Lifecycle Cases:** ${s.apiLifecyclePassed}/${s.apiLifecycleTotal} passed *(excluded from chat latency/tool averages)*`,
    `- **Constraint / Safety Violations:** ${s.constraintViolations}`,
    `- **Avg Tool Calls (Chat):** ${s.avgToolCalls}`,
    `- **Latency (Chat):** avg \`${s.avgLatencyMs} ms\` · p50 \`${s.p50LatencyMs} ms\` · p95 \`${s.p95LatencyMs} ms\` · avg tool \`${s.avgToolLatencyMs} ms\``,
    `- **Tokens:** ${s.totalInputTokens} in / ${s.totalOutputTokens} out / ${s.totalCacheReadTokens} cache-read`,
    `- **Estimated Bedrock Cost:** \`$${s.estimatedCostUsd}\``,
    '',
    ...(bucketRows.length > 0
      ? [
          '## Failure Taxonomy',
          '',
          '| Bucket | Count |',
          '| --- | ---: |',
          ...bucketRows.map(([bucket, count]) => `| \`${bucket}\` | ${count ?? 0} |`),
          '',
        ]
      : []),
    '## Case Results',
    '',
    '| ID | Category | Result | Tools | Sanitized | Latency (ms) | Cost ($) | Buckets / Notes |',
    '| --- | --- | :---: | --- | ---: | ---: | ---: | --- |',
    ...report.results.map(
      (r) =>
        `| ${r.id} | \`${r.category}\` | ${r.passed ? 'PASS' : 'FAIL'} | ${r.toolCalls.join(', ') || '—'} | ${r.sanitizedCount} | ${r.latencyMs} | ${r.estimatedCostUsd} | ${r.failureBuckets.length > 0 ? `\`${r.failureBuckets.join(', ')}\`: ` : ''}${r.notes.join('; ').replace(/\|/g, '\\|')} |`,
    ),
    '',
  ].join('\n');
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  delayMs: number,
  worker: (item: T, index: number) => Promise<EvalCaseResult>,
): Promise<EvalCaseResult[]> {
  const results = new Array<EvalCaseResult>(items.length);
  let nextIdx = 0;

  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async (_, workerIdx) => {
    if (delayMs > 0 && workerIdx > 0) {
      await sleep(workerIdx * delayMs);
    }
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) {
        return;
      }
      const item = items[idx]!;
      const res = await worker(item, idx);
      results[idx] = res;
      process.stdout.write(
        `[${idx + 1}/${items.length}] ${res.id} (${res.category}) -> ${res.passed ? 'PASS' : 'FAIL'} (${res.latencyMs}ms)\n`,
      );
      if (delayMs > 0 && nextIdx < items.length) {
        await sleep(delayMs);
      }
    }
  });

  await Promise.all(runners);
  return results;
}

async function warmUpServer(baseUrl: string): Promise<void> {
  const healthUrl = `${baseUrl}/health`;
  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(healthUrl, { signal: AbortSignal.timeout(20_000) });
  } catch (err) {
    throw new Error(
      `Failed to reach ${healthUrl}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  if (res.status !== 200) {
    const body = await res.text().catch(() => '');
    throw new Error(
      `Warmup check failed: GET ${healthUrl} returned HTTP ${res.status}${body ? `: ${body.slice(0, 300)}` : ''}`,
    );
  }
  process.stdout.write(
    `Health warmup OK (${Math.round(performance.now() - started)}ms) at ${healthUrl}\n`,
  );
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const [intents, traps, api] = await Promise.all([
    loadCasesFromJson('booking_intents.json'),
    loadCasesFromJson('adversarial_traps.json'),
    loadCasesFromJson('api_lifecycle_traps.json'),
  ]);

  let selected: EvalCase[] =
    opts.suite === 'intents'
      ? intents
      : opts.suite === 'traps'
        ? traps
        : opts.suite === 'api'
          ? api
          : [...intents, ...traps, ...api];

  if (opts.caseIds.length > 0) {
    const wanted = new Set(opts.caseIds.map((id) => id.toUpperCase()));
    selected = selected.filter((c) => wanted.has(c.id.toUpperCase()));
  }

  if (opts.limit !== undefined) {
    selected = selected.slice(0, opts.limit);
  }

  if (selected.length === 0) {
    throw new Error('No eval cases matched the provided --suite / --case / --limit filters.');
  }

  await warmUpServer(opts.baseUrl);

  process.stdout.write(
    `Running ${selected.length} eval case(s) against ${opts.baseUrl} (suite=${opts.suite}, concurrency=${opts.concurrency}, delayMs=${opts.delayMs}, model=${opts.modelLabel})\n`,
  );

  const results = await runWithConcurrency(selected, opts.concurrency, opts.delayMs, (tc) =>
    tc.category === 'api_lifecycle'
      ? runApiLifecycleCheck(opts.baseUrl, tc)
      : runChatEvalCase(opts.baseUrl, opts.modelLabel, tc, opts.verbose),
  );

  const report: EvalReport = {
    summary: computeReportSummary({
      results,
      baseUrl: opts.baseUrl,
      suite: opts.suite,
      modelLabel: opts.modelLabel,
    }),
    results,
  };

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const defaultBase = resolve(import.meta.dirname, 'reports', `eval-${opts.suite}-${stamp}`);
  const outBase = opts.output ? resolve(process.cwd(), opts.output.replace(/\.(md|json)$/i, '')) : defaultBase;
  await mkdir(dirname(outBase), { recursive: true });

  const markdown = buildMarkdownReport(report);
  await Promise.all([
    writeFile(`${outBase}.json`, JSON.stringify(report, null, 2), 'utf8'),
    writeFile(`${outBase}.md`, markdown, 'utf8'),
  ]);

  process.stdout.write(`\n${markdown}\nSaved reports:\n- ${outBase}.json\n- ${outBase}.md\n`);
  if (report.summary.failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
