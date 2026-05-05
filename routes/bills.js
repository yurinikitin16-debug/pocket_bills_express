const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const asyncHandler = require('../utils/async-handler');
const billsService = require('../services/bills.service');
const { createError } = require('../utils/errors');

const router = express.Router();

const billsQuerySchema = z.object({
  periodMonth: z.coerce.number().int().min(1).max(12).optional(),
  periodYear: z.coerce.number().int().min(2000)
});

function validate(schema, data) {
  const result = schema.safeParse(data);

  if (!result.success) {
    throw createError('VALIDATION_ERROR', 'Invalid request data', 400, result.error.flatten());
  }

  return result.data;
}

router.use(auth);

router.get('/', asyncHandler(async function(req, res) {
  const query = validate(billsQuerySchema, req.query);
  const bills = await billsService.getBills(
    req.user.id,
    query.periodYear,
    query.periodMonth
  );

  res.json(bills);
}));

module.exports = router;
