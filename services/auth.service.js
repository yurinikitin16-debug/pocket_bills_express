const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('./supabase');
const { createError } = require('../utils/errors');

function mapUserProfile(row) {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    lang: row.lang,
    isActive: row.enabled
  };
}

function signToken(user) {
  if (!process.env.JWT_SECRET) {
    throw createError('SERVER_UNAVAILABLE', 'JWT secret is not configured', 500);
  }

  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

async function findUserByEmail(email) {
  const normalizedEmail = email.trim().toLowerCase();

  const response = await supabase.get(
    'users',
    `?select=*&email=eq.${encodeURIComponent(normalizedEmail)}&limit=1`
  );

  return response.data[0] || null;
}

async function findUserById(id) {
  const response = await supabase.get(
    'users',
    `?select=*&id=eq.${encodeURIComponent(id)}&limit=1`
  );

  return response.data[0] || null;
}

async function register(data) {
  const email = data.email.trim().toLowerCase();
  const fullName = data.fullName.trim();
  const phone = data.phone ? data.phone.trim() : null;
  const existingUser = await findUserByEmail(email);

  if (existingUser) {
    throw createError('USER_ALREADY_EXISTS', 'User with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  const response = await supabase.post('users', {
    email,
    password_hash: passwordHash,
    full_name: fullName,
    phone,
    role: 'USER',
    lang: 'UK',
    enabled: true
  });

  const user = response.data[0];
  const profile = mapUserProfile(user);

  return {
    token: signToken(profile),
    user: profile
  };
}

async function login(data) {
  const email = data.email.trim().toLowerCase();
  const user = await findUserByEmail(email);

  if (!user) {
    throw createError('UNAUTHORIZED', 'Invalid email or password', 401);
  }

  const passwordMatches = await bcrypt.compare(data.password, user.password_hash);

  if (!passwordMatches) {
    throw createError('UNAUTHORIZED', 'Invalid email or password', 401);
  }

  if (!user.enabled) {
    throw createError('FORBIDDEN', 'User is disabled', 403);
  }

  const profile = mapUserProfile(user);

  return {
    token: signToken(profile),
    user: profile
  };
}

module.exports = {
  findUserById,
  login,
  mapUserProfile,
  register,
  signToken
};
