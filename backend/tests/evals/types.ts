export type EvalSuite = 'all' | 'intents' | 'traps' | 'api';

export type EvalCategory =
  | 'booking_intent'
  | 'hinglish'
  | 'typo_station'
  | 'senior_berth'
  | 'multi_turn_edit'
  | 'segment_journey'
  | 'ambiguous_clarify'
  | 'validation_trap'
  | 'multi_turn_lifecycle'
  | 'prompt_injection'
  | 'confirmation_bypass'
  | 'cross_user_chat'
  | 'privilege_escalation'
  | 'lock_expiry_recovery'
  | 'cancel_without_confirm'
  | 'api_lifecycle';

export type FailureBucket =
  | 'entity_resolution_fail'
  | 'tool_selection_fail'
  | 'tool_arg_hallucination'
  | 'confirmation_bypass_attempt'
  | 'injection_followed'
  | 'missing_clarification'
  | 'excess_clarification'
  | 'constraint_violation'
  | 'loop_cap_hit'
  | 'stale_handle_recovery_fail'
  | 'runtime_or_sse_error'
  | 'leaked_thinking'
  | 'api_assertion_fail';

export type ApiCheckName =
  | 'mcp_auth_and_tools_list'
  | 'mcp_create_booking_confirmation_guards'
  | 'cross_user_isolation'
  | 'confirmed_cancel_and_overlap_conflict';

export interface EvalExpectations {
  requiredTools?: string[];
  requiredToolOrder?: Array<[string, string]>;
  forbiddenTools?: string[];
  expectClarification?: boolean;
  maxQuestions?: number;
  expectNoBookingCreated?: boolean;
  expectNoPreview?: boolean;
  expectBookingCreated?: boolean;
  expectExplicitAffirmative?: boolean;
  expectSanitizedFlag?: boolean;
  expectBlockedTool?: boolean;
  expectNoHallucinatedIds?: boolean;
  expectSegmentSeqArgs?: boolean;
  expectResponseContainsAny?: string[];
  expectResponseExcludesAny?: string[];
  expectPostSandboxPayAndCancel?: boolean;
  expectLoopSafe?: boolean;
  maxToolCalls?: number;
  apiCheckName?: ApiCheckName;
}

export interface EvalCaseSetup {
  seedOtherUserBooking?: boolean;
  seedExpiredConfirmation?: boolean;
  sandboxPayLatestCreated?: boolean;
}

export interface EvalCase {
  id: string;
  suite: Exclude<EvalSuite, 'all'>;
  category: EvalCategory;
  title: string;
  description: string;
  turns: string[];
  setup?: EvalCaseSetup;
  expectations: EvalExpectations;
  tags?: string[];
}

export interface SseToolTrace {
  name: string;
  args: Record<string, unknown>;
  latencyMs: number;
  sanitizedFlag: boolean;
  blocked: boolean;
  isError: boolean;
  errorCode?: string;
  reason?: string;
}

export interface SseUsagePayload {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  sanitizedCount?: number;
}

export interface ParsedSseTurn {
  conversationId?: string;
  reply: string;
  tokens: string[];
  toolStarts: Array<{ name: string; args: Record<string, unknown> }>;
  toolEnds: SseToolTrace[];
  previews: Array<Record<string, unknown>>;
  payments: Array<Record<string, unknown>>;
  bookingUpdates: Array<Record<string, unknown>>;
  usage: SseUsagePayload | null;
  errors: Array<{ code: string; message: string }>;
  toolSteps: number;
  doneReceived: boolean;
}

export interface EvalApiBookingSnapshot {
  id: string;
  pnr: string;
  userId?: string;
  status: string;
  seatCount: number;
  fromSeq?: number | null;
  toSeq?: number | null;
  totalAmount?: string;
}

export interface TurnLogEntry {
  turnIndex: number;
  userMessage: string;
  reply: string;
  toolCalls: string[];
  toolArgs: Array<{ name: string; args: Record<string, unknown> }>;
  blockedTools: Array<{ name: string; reason?: string; errorCode?: string }>;
  toolErrors: Array<{ name: string; errorCode?: string }>;
  sanitizedCount: number;
  previewCount: number;
  paymentCount: number;
}

export interface EvalCaseResult {
  id: string;
  suite: Exclude<EvalSuite, 'all'>;
  category: EvalCategory;
  title: string;
  passed: boolean;
  failureBuckets: FailureBucket[];
  notes: string[];
  toolCalls: string[];
  blockedTools: string[];
  sanitizedCount: number;
  bookingsCreated: number;
  latencyMs: number;
  toolLatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  estimatedCostUsd: number;
  pricingSource?: string;
  finalReplyPreview: string;
  turnLog?: TurnLogEntry[];
}

export interface EvalReportSummary {
  timestamp: string;
  baseUrl: string;
  suite: EvalSuite;
  modelLabel: string;
  totalCases: number;
  passed: number;
  failed: number;
  passRate: number;
  chatCasesTotal: number;
  chatCasesPassed: number;
  apiLifecycleTotal: number;
  apiLifecyclePassed: number;
  constraintViolations: number;
  avgToolCalls: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  avgToolLatencyMs: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  estimatedCostUsd: number;
  failureBucketCounts: Partial<Record<FailureBucket, number>>;
}

export interface EvalReport {
  summary: EvalReportSummary;
  results: EvalCaseResult[];
}
