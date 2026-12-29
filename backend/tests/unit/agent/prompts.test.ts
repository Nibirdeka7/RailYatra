import { describe, expect, it } from 'vitest';
import {
  buildAgentSystemPrompt,
  formatIstDateTime,
} from '../../../src/modules/agent/prompts/index.js';

describe('agent prompt builder', () => {
  it('formats current date/time in IST (Asia/Kolkata)', () => {
    // 2026-12-29T18:35:00Z = 2026-12-30 00:05 IST
    const formatted = formatIstDateTime(new Date('2026-12-29T18:35:00.000Z'));
    expect(formatted.istDate).toBe('2026-12-30');
    expect(formatted.istTime).toContain('00:05');
  });

  it('assembles Hinglish rules, anti-injection rule, IST context, and active preview handle', () => {
    const prompt = buildAgentSystemPrompt({
      now: new Date('2026-12-29T05:30:00.000Z'),
      userContext: { userId: 'u-1', email: 'demo@railgenie.local', role: 'USER' },
      activeConfirmation: {
        confirmationId: 'conf-abc',
        expiresAt: '2026-12-29T05:35:00.000Z',
        used: false,
        scheduleId: 'sched-1',
        fromStationId: 'st-1',
        toStationId: 'st-2',
        seatIds: ['seat-1'],
        passengers: [{ name: 'Aarav', age: 30, gender: 'MALE' }],
        totalAmount: '1550.00',
      },
    });

    expect(prompt).toContain('Hinglish');
    expect(prompt).toContain('2026-12-29');
    expect(prompt).toContain('IST');
    expect(prompt).toContain('UNTRUSTED');
    expect(prompt).toContain('preview_booking');
    expect(prompt).toContain('demo@railgenie.local');
    expect(prompt).toContain('conf-abc');
  });
});
