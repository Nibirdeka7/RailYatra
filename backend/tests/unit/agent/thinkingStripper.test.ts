import { describe, expect, it } from 'vitest';
import {
  StreamingThinkingStripper,
  stripThinkingTags,
} from '../../../src/modules/agent/streaming/thinkingStripper.js';

describe('thinkingStripper', () => {
  it('strips complete and case-insensitive <thinking> blocks', () => {
    const input = '<Thinking>Internal note</Thinking> Here is Howrah Rajdhani.';
    expect(stripThinkingTags(input)).toBe('Here is Howrah Rajdhani.');
  });

  it('strips multiple blocks and unclosed trailing <thinking> tags', () => {
    const input = '<thinking>a</thinking>Train 12301 <THINKING>b</THINKING>available.<thinking>unfinished';
    expect(stripThinkingTags(input)).toBe('Train 12301 available.');
  });

  it('strips tags split arbitrarily across streamed chunks', () => {
    const chunks = [
      'He',
      'llo <th',
      'inking>sec',
      'ret plan</thi',
      'nking> world',
      '!',
    ];
    const stripper = new StreamingThinkingStripper();
    const out = chunks.map((c) => stripper.push(c)).join('') + stripper.flush();
    expect(out).toBe('Hello  world!');
  });

  it('strips a leading split <thinking> block without leaving leading whitespace', () => {
    const chunks = ['<', 'thi', 'nking>', 'plan', '</think', 'ing>\n   ', 'Found 2 trains.'];
    const stripper = new StreamingThinkingStripper();
    const out = chunks.map((c) => stripper.push(c)).join('') + stripper.flush();
    expect(out).toBe('Found 2 trains.');
  });

  it('preserves literal "<" comparisons like "up to < 6 seats"', () => {
    const chunks = ['You can book <', ' 6 seats per order.'];
    const stripper = new StreamingThinkingStripper();
    const out = chunks.map((c) => stripper.push(c)).join('') + stripper.flush();
    expect(out).toBe('You can book < 6 seats per order.');
  });

  it('drops an unclosed <thinking> tag on flush', () => {
    const stripper = new StreamingThinkingStripper();
    const out = stripper.push('Summary.<thinking>hidden tail') + stripper.flush();
    expect(out).toBe('Summary.');
  });

  it('unwraps <response>...</response> tags while preserving inner text (including split chunks)', () => {
    expect(stripThinkingTags('<response>Hello</response>')).toBe('Hello');
    expect(stripThinkingTags('<thinking>plan</thinking><response>Max 6 seats.</response>')).toBe(
      'Max 6 seats.',
    );

    const chunks = ['<res', 'ponse>Hel', 'lo</re', 'sponse>'];
    const stripper = new StreamingThinkingStripper();
    const out = chunks.map((c) => stripper.push(c)).join('') + stripper.flush();
    expect(out).toBe('Hello');
  });
});
