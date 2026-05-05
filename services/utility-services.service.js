const supabase = require('./supabase');
const { createError } = require('../utils/errors');

function mapUtilityService(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    unit: row.unit,
    billingType: row.billing_type
  };
}

async function getAllUtilityServices() {
  try {
    const response = await supabase.get(
      'services',
      '?select=*&order=name.asc'
    );

    return response.data.map(mapUtilityService);
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.error('[utility-services:getAllUtilityServices] failed', {
        message: error.message,
        status: error.response && error.response.status,
        statusText: error.response && error.response.statusText,
        data: error.response && error.response.data
      });
    }

    throw createError(
      'SERVICES_LOAD_FAILED',
      'Failed to load utility services',
      500
    );
  }
}

async function getUtilityServiceById(id) {
  try {
    const response = await supabase.get(
      'services',
      `?select=*&id=eq.${encodeURIComponent(id)}`
    );

    const service = response.data[0];

    if (!service) {
      throw createError(
        'RESOURCE_NOT_FOUND',
        'Utility service not found',
        404
      );
    }

    return mapUtilityService(service);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[utility-services:getUtilityServiceById] failed', {
        id,
        message: error.message,
        status: error.response && error.response.status,
        statusText: error.response && error.response.statusText,
        data: error.response && error.response.data
      });
    }

    throw createError(
      'SERVICES_LOAD_FAILED',
      'Failed to load utility service',
      500
    );
  }
}

async function findUtilityServiceByCode(code) {
  const response = await supabase.get(
    'services',
    `?select=*&code=eq.${encodeURIComponent(code)}&limit=1`
  );

  return response.data[0] || null;
}

async function createUtilityService(data) {
  try {
    const code = data.code.trim().toUpperCase();
    const existingService = await findUtilityServiceByCode(code);

    if (existingService) {
      throw createError(
        'VALIDATION_ERROR',
        'Service with this code already exists',
        400
      );
    }

    const response = await supabase.post('services', {
      code,
      name: data.name.trim(),
      unit: data.unit ? data.unit.trim() : null,
      billing_type: data.billingType
    });

    return mapUtilityService(response.data[0]);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[utility-services:createUtilityService] failed', {
        message: error.message,
        status: error.response && error.response.status,
        statusText: error.response && error.response.statusText,
        data: error.response && error.response.data
      });
    }

    throw createError(
      'SERVICE_SAVE_FAILED',
      'Failed to save utility service',
      500
    );
  }
}

async function updateUtilityService(id, data) {
  try {
    await getUtilityServiceById(id);

    const code = data.code.trim().toUpperCase();
    const existingService = await findUtilityServiceByCode(code);

    if (existingService && String(existingService.id) !== String(id)) {
      throw createError(
        'VALIDATION_ERROR',
        'Service with this code already exists',
        400
      );
    }

    const response = await supabase.patch(
      'services',
      `id=eq.${encodeURIComponent(id)}`,
      {
        code,
        name: data.name.trim(),
        unit: data.unit ? data.unit.trim() : null,
        billing_type: data.billingType
      }
    );

    return mapUtilityService(response.data[0]);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[utility-services:updateUtilityService] failed', {
        id,
        message: error.message,
        status: error.response && error.response.status,
        statusText: error.response && error.response.statusText,
        data: error.response && error.response.data
      });
    }

    throw createError(
      'SERVICE_SAVE_FAILED',
      'Failed to save utility service',
      500
    );
  }
}

async function deleteUtilityService(id) {
  try {
    await getUtilityServiceById(id);
    await supabase.remove('services', `id=eq.${encodeURIComponent(id)}`);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[utility-services:deleteUtilityService] failed', {
        id,
        message: error.message,
        status: error.response && error.response.status,
        statusText: error.response && error.response.statusText,
        data: error.response && error.response.data
      });
    }

    throw createError(
      'SERVICE_DELETE_FAILED',
      'Failed to delete utility service',
      500
    );
  }
}

module.exports = {
  createUtilityService,
  deleteUtilityService,
  getAllUtilityServices,
  getUtilityServiceById,
  updateUtilityService
};
