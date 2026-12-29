import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';
import * as searchService from '../../modules/search/search.service.js';
import { toMcpErrorResult } from '../mcp.errors.js';

const inputSchema = z.object({
  q: z.string().trim().min(1).max(80).describe('Station name, city, or code prefix (typo-tolerant)'),
  limit: z.number().int().min(1).max(20).default(10).describe('Maximum number of station suggestions'),
});

const outputSchema = z.object({
  query: z.string(),
  suggestions: z.array(
    z.object({
      stationId: z.string(),
      name: z.string(),
      code: z.string(),
      city: z.string(),
      state: z.string().nullable(),
      description: z.string().nullable(),
      score: z.number(),
    }),
  ),
});

export function registerAutocompleteStationsTool(server: McpServer): void {
  server.registerTool(
    'autocomplete_stations',
    {
      title: 'Autocomplete Stations',
      description:
        'Typo-tolerant fuzzy station search (PostgreSQL pg_trgm) returning matching Indian railway stations with stationId, name, code, city, and state.',
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const suggestions = await searchService.autocompleteStations({
          q: args.q,
          limit: args.limit,
        });
        const payload = { query: args.q, suggestions };
        const summary =
          suggestions.length === 0
            ? `No stations matched "${args.q}".`
            : `Found ${suggestions.length} station(s) for "${args.q}": ${suggestions
                .map((s) => `${s.name} (${s.code})`)
                .join(', ')}.`;

        return {
          content: [{ type: 'text', text: summary }],
          structuredContent: payload,
        };
      } catch (err) {
        return toMcpErrorResult(err);
      }
    },
  );
}
