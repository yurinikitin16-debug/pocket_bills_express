const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const requireRole = require('../middleware/require-role');
const asyncHandler = require('../utils/async-handler');
const utilityServicesService = require('../services/utility-services.service');
const { createError } = require('../utils/errors');

const router = express.Router();

const serviceSchema = z.object({
  code: z.string().trim().min(1).max(50),
  name: z.string().trim().min(1).max(100),
  unit: z.string().trim().max(30).nullable().optional(),
  billingType: z.enum(['METERED', 'FIXED'])
});

function validate(schema, body) {
  const result = schema.safeParse(body);

  if (!result.success) {
    throw createError('VALIDATION_ERROR', 'Invalid request body', 400, result.error.flatten());
  }

  return result.data;
}

router.post('/', auth, requireRole('ADMIN'), asyncHandler(async function(req, res) {
  const data = validate(serviceSchema, req.body);
  const service = await utilityServicesService.createUtilityService(data);

  res.status(201).json(service);
}));

router.get('/', asyncHandler(async function(req, res) {
  const services = await utilityServicesService.getAllUtilityServices();

  res.json(services);
}));

router.get('/:id', asyncHandler(async function(req, res) {
  const service = await utilityServicesService.getUtilityServiceById(req.params.id);

  res.json(service);
}));

router.put('/:id', auth, requireRole('ADMIN'), asyncHandler(async function(req, res) {
  const data = validate(serviceSchema, req.body);
  const service = await utilityServicesService.updateUtilityService(req.params.id, data);

  res.json(service);
}));

router.delete('/:id', auth, requireRole('ADMIN'), asyncHandler(async function(req, res) {
  await utilityServicesService.deleteUtilityService(req.params.id);

  res.status(204).send();
}));

module.exports = router;
