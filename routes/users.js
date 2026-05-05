const express = require('express');
const { z } = require('zod');
const auth = require('../middleware/auth');
const asyncHandler = require('../utils/async-handler');
const supabase = require('../services/supabase');
const { createError } = require('../utils/errors');
const { mapUserProfile } = require('../services/auth.service');

const router = express.Router();

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1).optional(),
  phone: z.string().trim().nullable().optional(),
  lang: z.enum(['UK', 'EN']).optional()
});

function validate(schema, body) {
  const result = schema.safeParse(body);

  if (!result.success) {
    throw createError('VALIDATION_ERROR', 'Invalid request body', 400, result.error.flatten());
  }

  return result.data;
}

router.get('/me', auth, function(req, res) {
  res.json(req.user);
});

router.put('/me', auth, asyncHandler(async function(req, res) {
  const data = validate(updateProfileSchema, req.body);
  const payload = {};

  if (Object.prototype.hasOwnProperty.call(data, 'fullName')) {
    payload.full_name = data.fullName;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'phone')) {
    payload.phone = data.phone || null;
  }

  if (Object.prototype.hasOwnProperty.call(data, 'lang')) {
    payload.lang = data.lang;
  }

  if (Object.keys(payload).length === 0) {
    throw createError('VALIDATION_ERROR', 'No profile fields to update', 400);
  }

  const response = await supabase.patch(
    'users',
    `id=eq.${encodeURIComponent(req.user.id)}`,
    payload
  );

  const user = response.data[0];

  if (!user) {
    throw createError('RESOURCE_NOT_FOUND', 'User not found', 404);
  }

  res.json(mapUserProfile(user));
}));

module.exports = router;
