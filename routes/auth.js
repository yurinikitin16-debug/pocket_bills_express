const express = require('express');
const { z } = require('zod');
const asyncHandler = require('../utils/async-handler');
const authService = require('../services/auth.service');
const { createError } = require('../utils/errors');

const router = express.Router();

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8),
  fullName: z.string().trim().min(1),
  phone: z.string().trim().optional()
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1)
});

function validate(schema, body) {
  const result = schema.safeParse(body);

  if (!result.success) {
    throw createError('VALIDATION_ERROR', 'Invalid request body', 400, result.error.flatten());
  }

  return result.data;
}

router.post('/register', asyncHandler(async function(req, res) {
  const data = validate(registerSchema, req.body);
  const result = await authService.register(data);

  res.status(201).json(result);
}));

router.post('/login', asyncHandler(async function(req, res) {
  const data = validate(loginSchema, req.body);
  const result = await authService.login(data);

  res.json(result);
}));

module.exports = router;
