import { Router } from 'express';
import { ipRateLimit, validate } from '../../shared/index.js';
import * as searchController from './search.controller.js';
import { autocompleteQuerySchema, searchTrainsQuerySchema } from './search.schemas.js';

export const searchRouter = Router();

searchRouter.get(
  '/autocomplete',
  ipRateLimit({ max: 120, windowMs: 60 * 1000, keyPrefix: 'search-autocomplete' }),
  validate({ query: autocompleteQuerySchema }),
  searchController.autocomplete,
);

searchRouter.get(
  '/trains',
  ipRateLimit({ max: 60, windowMs: 60 * 1000, keyPrefix: 'search-trains' }),
  validate({ query: searchTrainsQuerySchema }),
  searchController.searchTrains,
);
