const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const asyncHandler = require('../utils/async-handler');
const readingsService = require('../services/readings.service');
const { createError } = require('../utils/errors');

const router = express.Router();

const periodQuerySchema = z.object({
  periodMonth: z.coerce.number().int().min(1).max(12),
  periodYear: z.coerce.number().int().min(2000)
});

const historyQuerySchema = z.object({
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  periodYear: z.coerce.number().int().min(2000)
});

const bulkReadingSchema = z.object({
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2000),
  readings: z.array(z.object({
    meterId: z.number().int().positive(),
    value: z.number().nonnegative().optional(),
    consumption: z.number().positive().optional()
  })).min(1)
});

function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw createError('VALIDATION_ERROR', 'Invalid request data', 400, result.error.flatten());
  }

  return result.data;
}

router.use(auth);

router.get('/form-data', asyncHandler(async function(req, res) {
  const query = validate(periodQuerySchema, req.query);
  const formData = await readingsService.getFormData(
    req.user.id,
    query.periodMonth,
    query.periodYear
  );

  res.json(formData);
}));

router.post('/bulk', asyncHandler(async function(req, res) {
  const data = validate(bulkReadingSchema, req.body);
  const result = await readingsService.submitBulkReadings(req.user.id, data);

  res.status(201).json(result);
}));

router.get('/', asyncHandler(async function(req, res) {
  const query = validate(historyQuerySchema, req.query);
  const readings = await readingsService.getReadingsHistory(
    req.user.id,
    query.periodYear,
    query.periodMonth
  );

  res.json(readings);
}));

module.exports = router;
