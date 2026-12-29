import type { ActiveConfirmationRecord, AgentUserContext } from '../state/agent.state.js';
import { BOOKING_RULES_PROMPT } from './bookingRules.prompt.js';
import { RAIL_GENIE_PERSONA_PROMPT } from './system.prompt.js';

export interface BuildSystemPromptParams {
  now?: Date;
  userContext?: AgentUserContext | null;
  activeConfirmation?: ActiveConfirmationRecord | null;
  toolStepLimitReached?: boolean;
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_TIME_FORMATTER = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatIstDateTime(now: Date = new Date()): { istDate: string; istTime: string } {
  return {
    istDate: IST_DATE_FORMATTER.format(now),
    istTime: IST_TIME_FORMATTER.format(now),
  };
}

/**
 * Dynamically assembles the Rail Genie system prompt with current IST date/time
 * (Asia/Kolkata) for relative Hinglish/English dates ("kal"/"parso"), verified user
 * context metadata, and active preview handle status when present.
 */
export function buildAgentSystemPrompt(params: BuildSystemPromptParams = {}): string {
  const now = params.now ?? new Date();
  const { istDate, istTime } = formatIstDateTime(now);

  const tomorrow = IST_DATE_FORMATTER.format(new Date(now.getTime() + 86_400_000));
  const dayAfter = IST_DATE_FORMATTER.format(new Date(now.getTime() + 2 * 86_400_000));

  const sections: string[] = [
    RAIL_GENIE_PERSONA_PROMPT,
    `Current date and time (IST / Asia/Kolkata): ${istDate} ${istTime} IST (today/aaj: ${istDate}, tomorrow/kal: ${tomorrow}, day after tomorrow/parso: ${dayAfter}).`,
    BOOKING_RULES_PROMPT,
  ];

  if (params.userContext?.email) {
    sections.push(`Authenticated traveler context: ${params.userContext.email} (role: ${params.userContext.role ?? 'USER'}). Never ask for or accept a userId.`);
  }

  if (params.activeConfirmation && !params.activeConfirmation.used) {
    sections.push(
      `Active booking preview in this thread: confirmationId=${params.activeConfirmation.confirmationId}, total=INR ${params.activeConfirmation.totalAmount}, expiresAt=${params.activeConfirmation.expiresAt}. Do NOT call create_booking unless the user explicitly confirms.`,
    );
  }

  if (params.toolStepLimitReached) {
    sections.push(
      'Tool step limit reached for this turn. Do NOT call any more tools. Summarize all results already gathered and answer the user directly.',
    );
  }

  return sections.join('\n\n');
}
