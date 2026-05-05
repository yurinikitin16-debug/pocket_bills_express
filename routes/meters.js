const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const asyncHandler = require('../utils/async-handler');
const metersService = require('../services/meters.service');
const { createError } = require('../utils/errors');

const router = express.Router();

const tariffSchema = z.object({
  rate: z.number().positive(),
  establishedDate: z.string().date().optional()
});

const initialReadingSchema = z.object({
  value: z.number().nonnegative(),
  periodMonth: z.number().int().min(1).max(12),
  periodYear: z.number().int().min(2000)
});

const zoneSchema = z.object({
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(100),
  initialTariff: tariffSchema,
  initialReading: initialReadingSchema.optional()
});

const createMeterSchema = z.object({
  serviceId: z.number().int().positive(),
  meterType: z.enum(['SINGLE', 'MULTI_ZONE']).optional(),
  displayName: z.string().trim().max(100).optional(),
  initialTariff: tariffSchema.optional(),
  initialReading: initialReadingSchema.optional(),
  zones: z.array(zoneSchema).min(2).optional()
}).superRefine((value, ctx) => {
  const meterType = value.meterType || 'SINGLE';

  if (meterType === 'SINGLE' && !value.initialTariff) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['initialTariff'],
      message: 'Initial tariff is required'
    });
  }

  if (meterType === 'MULTI_ZONE' && !value.zones) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['zones'],
      message: 'Zones are required'
    });
  }
});

const updateMeterSchema = z.object({
  serviceId: z.number().int().positive(),
  isActive: z.boolean()
});

function validate(schema, body) {
  const result = schema.safeParse(body);

  if (!result.success) {
    throw createError('VALIDATION_ERROR', 'Invalid request body', 400, result.error.flatten());
  }

  return result.data;
}

router.use(auth);

router.post('/', asyncHandler(async function(req, res) {
  const data = validate(createMeterSchema, req.body);
  const meter = await metersService.createMeter(req.user.id, data);

  res.status(201).json(meter);
}));

router.get('/', asyncHandler(async function(req, res) {
  const meters = await metersService.getMyMeters(req.user.id);

  res.json(meters);
}));

router.put('/:meterId', asyncHandler(async function(req, res) {
  const data = validate(updateMeterSchema, req.body);
  const meter = await metersService.updateMeter(req.params.meterId, req.user.id, data);

  res.json(meter);
}));

router.delete('/:meterId', asyncHandler(async function(req, res) {
  await metersService.deleteMeter(req.params.meterId, req.user.id);

  res.status(204).send();
}));

router.post('/:meterId/initial-reading', asyncHandler(async function(req, res) {
  const data = validate(initialReadingSchema, req.body);
  const reading = await metersService.createInitialReading(req.params.meterId, req.user.id, data);

  res.status(201).json(reading);
}));

router.get('/:meterId/tariffs', asyncHandler(async function(req, res) {
  const tariffs = await metersService.getMeterTariffs(req.params.meterId, req.user.id);

  res.json(tariffs);
}));

router.post('/:meterId/tariffs', asyncHandler(async function(req, res) {
  const data = validate(tariffSchema, req.body);
  const tariff = await metersService.createMeterTariff(req.params.meterId, req.user.id, data);

  res.status(201).json(tariff);
}));

router.get('/:meterId/tariffs/current', asyncHandler(async function(req, res) {
  const tariff = await metersService.getCurrentMeterTariff(req.params.meterId, req.user.id);

  res.json(tariff);
}));

module.exports = router;
