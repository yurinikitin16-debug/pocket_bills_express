const supabase = require('./supabase');
const utilityServicesService = require('./utility-services.service');
const { createError } = require('../utils/errors');

function mapMeter(row, service) {
  return {
    id: row.id,
    parentMeterId: row.parent_meter_id,
    serviceId: row.service_id,
    serviceName: service && service.name,
    serviceUnit: service && service.unit,
    defaultTariff: row.default_tariff,
    meterType: row.meter_type || 'SINGLE',
    registerCode: row.register_code,
    displayName: row.display_name,
    billingType: service && service.billing_type,
    isActive: row.is_active,
    children: []
  };
}

function mapTariff(row, meter, service) {
  return {
    id: row.id,
    meterId: row.meter_id,
    parentMeterId: meter && meter.parent_meter_id,
    serviceId: meter && meter.service_id,
    serviceName: service && service.name,
    serviceUnit: service && service.unit,
    meterType: meter && (meter.meter_type || 'SINGLE'),
    registerCode: meter && meter.register_code,
    displayName: meter && meter.display_name,
    rate: Number(row.rate),
    establishedDate: row.established_date,
    endDate: row.end_date,
    active: row.end_date === null
  };
}

function mapInitialReading(row, meter, service) {
  return {
    id: row.id,
    meterId: row.meter_id,
    serviceId: meter.service_id,
    serviceName: service && service.name,
    serviceUnit: service && service.unit,
    previousValue: null,
    value: row.value === null ? null : Number(row.value),
    consumption: row.consumption === null ? null : Number(row.consumption),
    periodMonth: row.period_month,
    periodYear: row.period_year,
    readingDate: row.reading_date
  };
}

function toIsoDate(value) {
  return value || new Date().toISOString().slice(0, 10);
}

function previousDay(dateValue) {
  const date = new Date(`${dateValue}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

async function getServicesByIds(ids) {
  const uniqueIds = [...new Set(ids)].filter(Boolean);

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const response = await supabase.get(
    'services',
    `?select=*&id=in.(${uniqueIds.map(encodeURIComponent).join(',')})`
  );

  return new Map(response.data.map((service) => [String(service.id), service]));
}

async function getServiceById(id) {
  const response = await supabase.get(
    'services',
    `?select=*&id=eq.${encodeURIComponent(id)}&limit=1`
  );

  const service = response.data[0];

  if (!service) {
    throw createError('RESOURCE_NOT_FOUND', 'Service not found', 404);
  }

  return service;
}

async function getUserMeterRaw(meterId, userId) {
  const response = await supabase.get(
    'meters',
    `?select=*&id=eq.${encodeURIComponent(meterId)}&user_id=eq.${encodeURIComponent(userId)}&limit=1`
  );

  const meter = response.data[0];

  if (!meter) {
    throw createError('RESOURCE_NOT_FOUND', 'Meter not found', 404);
  }

  return meter;
}

async function getMyMeters(userId) {
  try {
    const response = await supabase.get(
      'meters',
      `?select=*&user_id=eq.${encodeURIComponent(userId)}&order=id.asc`
    );

    const servicesById = await getServicesByIds(response.data.map((meter) => meter.service_id));

    const mappedMeters = response.data.map((meter) => (
      mapMeter(meter, servicesById.get(String(meter.service_id)))
    ));
    const metersById = new Map(mappedMeters.map((meter) => [String(meter.id), meter]));
    const roots = [];

    mappedMeters.forEach((meter) => {
      if (meter.parentMeterId && metersById.has(String(meter.parentMeterId))) {
        metersById.get(String(meter.parentMeterId)).children.push(meter);
        return;
      }

      if (meter.meterType !== 'REGISTER') {
        roots.push(meter);
      }
    });

    return roots;
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[meters:getMyMeters] failed', {
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('METERS_LOAD_FAILED', 'Failed to load meters', 500);
  }
}

async function createMeter(userId, data) {
  try {
    await utilityServicesService.getUtilityServiceById(data.serviceId);

    if ((data.meterType || 'SINGLE') === 'MULTI_ZONE') {
      return createMultiZoneMeter(userId, data);
    }

    const meterResponse = await supabase.post('meters', {
      user_id: userId,
      service_id: data.serviceId,
      is_active: true,
      parent_meter_id: null,
      meter_type: 'SINGLE',
      register_code: null,
      display_name: data.displayName || null
    });

    const meter = meterResponse.data[0];

    await createInitialTariff(meter.id, userId, data.initialTariff);

    if (data.initialReading) {
      await createInitialReading(meter.id, userId, data.initialReading);
    }

    const service = await getServiceById(meter.service_id);

    return mapMeter(meter, service);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[meters:createMeter] failed', {
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('METER_SAVE_FAILED', 'Failed to save meter', 500);
  }
}

async function createMultiZoneMeter(userId, data) {
  const parentResponse = await supabase.post('meters', {
    user_id: userId,
    service_id: data.serviceId,
    is_active: true,
    parent_meter_id: null,
    meter_type: 'GROUP',
    register_code: null,
    display_name: data.displayName || null
  });
  const parent = parentResponse.data[0];

  for (const zone of data.zones) {
    const childResponse = await supabase.post('meters', {
      user_id: userId,
      service_id: data.serviceId,
      is_active: true,
      parent_meter_id: parent.id,
      meter_type: 'REGISTER',
      register_code: zone.code.trim().toUpperCase(),
      display_name: zone.name.trim()
    });
    const child = childResponse.data[0];

    await createInitialTariff(child.id, userId, zone.initialTariff);

    if (zone.initialReading) {
      await createInitialReading(child.id, userId, zone.initialReading);
    }
  }

  const meters = await getMyMeters(userId);

  return meters.find((meter) => String(meter.id) === String(parent.id));
}

async function updateMeter(meterId, userId, data) {
  try {
    const existingMeter = await getUserMeterRaw(meterId, userId);
    await utilityServicesService.getUtilityServiceById(data.serviceId);

    const response = await supabase.patch(
      'meters',
      `id=eq.${encodeURIComponent(meterId)}&user_id=eq.${encodeURIComponent(userId)}`,
      {
        service_id: data.serviceId,
        is_active: data.isActive
      }
    );

    const meter = response.data[0];

    if ((existingMeter.meter_type || 'SINGLE') === 'GROUP') {
      await supabase.patch(
        'meters',
        `parent_meter_id=eq.${encodeURIComponent(meterId)}&user_id=eq.${encodeURIComponent(userId)}`,
        {
          service_id: data.serviceId,
          is_active: data.isActive
        }
      );
    }

    const service = await getServiceById(meter.service_id);

    return mapMeter(meter, service);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[meters:updateMeter] failed', {
        meterId,
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('METER_SAVE_FAILED', 'Failed to save meter', 500);
  }
}

async function deleteMeter(meterId, userId) {
  try {
    const meter = await getUserMeterRaw(meterId, userId);

    await supabase.patch(
      'meters',
      `id=eq.${encodeURIComponent(meterId)}&user_id=eq.${encodeURIComponent(userId)}`,
      { is_active: false }
    );

    if ((meter.meter_type || 'SINGLE') === 'GROUP') {
      await supabase.patch(
        'meters',
        `parent_meter_id=eq.${encodeURIComponent(meterId)}&user_id=eq.${encodeURIComponent(userId)}`,
        { is_active: false }
      );
    }
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[meters:deleteMeter] failed', {
        meterId,
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('METER_DELETE_FAILED', 'Failed to delete meter', 500);
  }
}

async function getMeterTariffs(meterId, userId) {
  try {
    const meter = await getUserMeterRaw(meterId, userId);
    ensureOperationalMeter(meter);
    const service = await getServiceById(meter.service_id);

    const response = await supabase.get(
      'meter_tariffs',
      `?select=*&meter_id=eq.${encodeURIComponent(meterId)}&order=established_date.desc`
    );

    return response.data.map((tariff) => mapTariff(tariff, meter, service));
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    throw createError('TARIFFS_LOAD_FAILED', 'Failed to load tariffs', 500);
  }
}

async function getCurrentMeterTariff(meterId, userId) {
  try {
    const meter = await getUserMeterRaw(meterId, userId);
    ensureOperationalMeter(meter);
    const service = await getServiceById(meter.service_id);

    const response = await supabase.get(
      'meter_tariffs',
      `?select=*&meter_id=eq.${encodeURIComponent(meterId)}&end_date=is.null&limit=1`
    );

    const tariff = response.data[0];

    if (!tariff) {
      throw createError('RESOURCE_NOT_FOUND', 'Current meter tariff not found', 404);
    }

    return mapTariff(tariff, meter, service);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    throw createError('TARIFFS_LOAD_FAILED', 'Failed to load tariffs', 500);
  }
}

async function createInitialTariff(meterId, userId, data) {
  return createMeterTariff(meterId, userId, data, true);
}

async function createMeterTariff(meterId, userId, data, skipClosingCurrent = false) {
  try {
    const meter = await getUserMeterRaw(meterId, userId);
    ensureOperationalMeter(meter);
    const service = await getServiceById(meter.service_id);

    const establishedDate = toIsoDate(data.establishedDate);

    if (!skipClosingCurrent) {
      const currentResponse = await supabase.get(
        'meter_tariffs',
        `?select=*&meter_id=eq.${encodeURIComponent(meterId)}&end_date=is.null&limit=1`
      );

      const currentTariff = currentResponse.data[0];

      if (currentTariff) {
        if (currentTariff.established_date >= establishedDate) {
          throw createError(
            'VALIDATION_ERROR',
            'New tariff must start after current tariff',
            400
          );
        }

        await supabase.patch(
          'meter_tariffs',
          `id=eq.${encodeURIComponent(currentTariff.id)}`,
          { end_date: previousDay(establishedDate) }
        );
      }
    }

    const response = await supabase.post('meter_tariffs', {
      meter_id: meterId,
      rate: data.rate,
      established_date: establishedDate,
      end_date: null
    });

    return mapTariff(response.data[0], meter, service);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[meters:createMeterTariff] failed', {
        meterId,
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('TARIFF_SAVE_FAILED', 'Failed to save tariff', 500);
  }
}

async function createInitialReading(meterId, userId, data) {
  try {
    const meter = await getUserMeterRaw(meterId, userId);
    ensureOperationalMeter(meter);
    const existingResponse = await supabase.get(
      'meter_readings',
      `?select=id&meter_id=eq.${encodeURIComponent(meterId)}&limit=1`
    );

    if (existingResponse.data.length > 0) {
      throw createError(
        'VALIDATION_ERROR',
        'Initial reading can be created only before regular readings',
        400
      );
    }

    const response = await supabase.post('meter_readings', {
      meter_id: meterId,
      value: data.value,
      consumption: null,
      period_month: data.periodMonth,
      period_year: data.periodYear
    });

    const service = await getServiceById(meter.service_id);

    return mapInitialReading(response.data[0], meter, service);
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[meters:createInitialReading] failed', {
        meterId,
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError(
      'INITIAL_READING_SAVE_FAILED',
      'Failed to save initial reading',
      500
    );
  }
}

function ensureOperationalMeter(meter) {
  if ((meter.meter_type || 'SINGLE') === 'GROUP') {
    throw createError(
      'VALIDATION_ERROR',
      'Group meter cannot have tariffs or readings',
      400
    );
  }
}

module.exports = {
  createInitialReading,
  createMeter,
  createMeterTariff,
  deleteMeter,
  getCurrentMeterTariff,
  getMeterTariffs,
  getMyMeters,
  getUserMeterRaw,
  updateMeter
};
