import { asyncHandler, getValidatedQuery } from '../../shared/index.js';
import type { AutocompleteQuery, SearchTrainsQuery } from './search.schemas.js';
import * as searchService from './search.service.js';

export const autocomplete = asyncHandler(async (req, res) => {
  const query = getValidatedQuery<AutocompleteQuery>(req);
  const suggestions = await searchService.autocompleteStations(query);

  res.status(200).json({
    success: true,
    data: suggestions,
  });
});

export const searchTrains = asyncHandler(async (req, res) => {
  const query = getValidatedQuery<SearchTrainsQuery>(req);
  const result = await searchService.searchTrains(query);

  res.status(200).json({
    success: true,
    data: result,
  });
});
