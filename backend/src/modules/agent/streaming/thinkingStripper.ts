const THINKING_BLOCK_REGEX = /<thinking\b[^>]*>[\s\S]*?<\/thinking\s*>/gi;
const UNCLOSED_THINKING_REGEX = /<thinking\b[^>]*>[\s\S]*$/gi;
const RESPONSE_WRAPPER_TAG_REGEX = /<\/?response\b[^>]*>/gi;

const OPEN_THINKING_TAG = '<thinking';
const CLOSE_THINKING_TAG = '</thinking';
const OPEN_RESPONSE_TAG = '<response';
const CLOSE_RESPONSE_TAG = '</response';

const VISIBLE_TAG_PREFIXES = [OPEN_THINKING_TAG, OPEN_RESPONSE_TAG, CLOSE_RESPONSE_TAG];

/**
 * Removes all `<thinking>...</thinking>` blocks (case-insensitive), any unclosed
 * trailing `<thinking>...` block, and stray outer `<response>` / `</response>`
 * wrapper tags (preserving inner response text).
 */
export function stripThinkingTags(text: string): string {
  if (!text) {
    return '';
  }
  const stripped = text
    .replace(THINKING_BLOCK_REGEX, '')
    .replace(UNCLOSED_THINKING_REGEX, '')
    .replace(RESPONSE_WRAPPER_TAG_REGEX, '');

  return stripped.replace(/^\s+/, '');
}

/**
 * Stateful streaming filter that removes `<thinking>...</thinking>` blocks
 * and unwraps stray `<response>` / `</response>` tags even when tag boundaries
 * split across arbitrarily small streamed chunks.
 */
export class StreamingThinkingStripper {
  private buffer = '';
  private insideThinking = false;
  private emittedAny = false;

  push(chunk: string): string {
    if (!chunk) {
      return '';
    }
    this.buffer += chunk;
    return this.drain(false);
  }

  flush(): string {
    return this.drain(true);
  }

  private drain(isFinal: boolean): string {
    let out = '';

    while (this.buffer.length > 0) {
      const lower = this.buffer.toLowerCase();

      if (this.insideThinking) {
        const closeIdx = lower.indexOf(CLOSE_THINKING_TAG);
        if (closeIdx === -1) {
          if (isFinal) {
            this.buffer = '';
          } else {
            const keepLen = this.partialSuffixLength(lower, [CLOSE_THINKING_TAG]);
            this.buffer = keepLen > 0 ? this.buffer.slice(-keepLen) : '';
          }
          break;
        }

        const gtIdx = this.buffer.indexOf('>', closeIdx);
        if (gtIdx === -1) {
          if (isFinal) {
            this.buffer = '';
          } else {
            this.buffer = this.buffer.slice(closeIdx);
          }
          break;
        }

        this.buffer = this.buffer.slice(gtIdx + 1);
        this.insideThinking = false;
        continue;
      }

      // Find the earliest `<thinking`, `<response`, or `</response` tag start
      const next = this.findNextTag(lower);
      if (!next) {
        if (isFinal) {
          out += this.buffer;
          this.buffer = '';
        } else {
          const keepLen = this.partialSuffixLength(lower, VISIBLE_TAG_PREFIXES);
          const safeEnd = this.buffer.length - keepLen;
          if (safeEnd > 0) {
            out += this.buffer.slice(0, safeEnd);
            this.buffer = this.buffer.slice(safeEnd);
          }
        }
        break;
      }

      if (next.index > 0) {
        out += this.buffer.slice(0, next.index);
        this.buffer = this.buffer.slice(next.index);
      }

      const gtIdx = this.buffer.indexOf('>', 0);
      if (gtIdx === -1) {
        if (isFinal) {
          this.buffer = '';
        }
        break;
      }

      const afterName = this.buffer[next.tag.length];
      const isValidTagBoundary =
        afterName === '>' || afterName === ' ' || afterName === '\t' || afterName === '\n' || afterName === '/';

      if (!isValidTagBoundary) {
        out += this.buffer.slice(0, next.tag.length);
        this.buffer = this.buffer.slice(next.tag.length);
        continue;
      }

      this.buffer = this.buffer.slice(gtIdx + 1);
      if (next.tag === OPEN_THINKING_TAG) {
        this.insideThinking = true;
      }
      // For <response> and </response>, simply drop the wrapper tag and keep inner text
    }

    if (!this.emittedAny) {
      out = out.replace(/^\s+/, '');
    }
    if (out.length > 0) {
      this.emittedAny = true;
    }

    return out;
  }

  private findNextTag(lowerText: string): { index: number; tag: string } | null {
    let best: { index: number; tag: string } | null = null;
    for (const tag of VISIBLE_TAG_PREFIXES) {
      const idx = lowerText.indexOf(tag);
      if (idx !== -1 && (best === null || idx < best.index)) {
        best = { index: idx, tag };
      }
    }
    return best;
  }

  private partialSuffixLength(lowerText: string, tags: string[]): number {
    let best = 0;
    for (const tag of tags) {
      const maxCheck = Math.min(lowerText.length, tag.length - 1);
      for (let len = maxCheck; len >= 1; len--) {
        if (lowerText.endsWith(tag.slice(0, len))) {
          if (len > best) {
            best = len;
          }
          break;
        }
      }
    }
    return best;
  }
}
