const supabase = require('./supabase');
const { createError } = require('../utils/errors');

function toNumber(value) {
  return value === null || value === undefined ? null : Number(value);
}

function mapSubmittedReading(row) {
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    value: toNumber(row.value),
    consumption: toNumber(row.consumption)
  };
}

function mapReading(row, meter, service, previousValue) {
  return {
    id: row.id,
    meterId: row.meter_id,
    parentMeterId: meter.parent_meter_id,
    serviceId: meter.service_id,
    serviceName: service.name,
    serviceUnit: service.unit,
    meterType: meter.meter_type || 'SINGLE',
    registerCode: meter.register_code,
    displayName: meter.display_name,
    previousValue,
    value: toNumber(row.value),
    consumption: toNumber(row.consumption),
    periodMonth: row.period_month,
    periodYear: row.period_year,
    readingDate: row.reading_date
  };
}

function mapBill(row, meter, service, reading, previousValue, tariffRate, billingType) {
  const currentValue = reading ? toNumber(reading.value) : null;

  return {
    id: row.id,
    meterReadingId: row.meter_reading_id,
    meterId: row.meter_id,
    parentMeterId: meter.parent_meter_id,
    serviceId: meter.service_id,
    serviceName: service.name,
    serviceUnit: service.unit,
    meterType: meter.meter_type || 'SINGLE',
    registerCode: meter.register_code,
    displayName: meter.display_name,
    billingType,
    previousValue: billingType === 'METERED' ? previousValue : null,
    currentValue,
    consumption: toNumber(row.consumption),
    tariffRate: toNumber(row.tariff_rate || tariffRate),
    amount: toNumber(row.amount),
    periodMonth: row.period_month,
    periodYear: row.period_year,
    calculatedAt: row.calculated_at
  };
}

function resolveReading(item, previousValue) {
  const previous = previousValue || 0;
  let value = item.value;
  let consumption = item.consumption;

  if (value === undefined && consumption === undefined) {
    throw createError(
      'VALIDATION_ERROR',
      'Either value or consumption must be provided',
      400
    );
  }

  if (value === undefined) {
    value = previous + consumption;
  }

  if (consumption === undefined) {
    consumption = value - previous;
  }

  if (value < previous) {
    throw createError(
      'VALIDATION_ERROR',
      'Value cannot be lower than previous reading value',
      400
    );
  }

  if (consumption <= 0) {
    throw createError(
      'VALIDATION_ERROR',
      'Consumption must be greater than 0',
      400
    );
  }

  if (Number((value - previous).toFixed(6)) !== Number(consumption.toFixed(6))) {
    throw createError(
      'VALIDATION_ERROR',
      'Value and consumption do not match',
      400
    );
  }

  return { value, consumption };
}

async function getActiveMeters(userId) {
  const response = await supabase.get(
    'meters',
    `?select=*&user_id=eq.${encodeURIComponent(userId)}&is_active=eq.true&meter_type=neq.GROUP&order=id.asc`
  );

  return response.data;
}

async function getMetersByIds(ids) {
  const uniqueIds = [...new Set(ids)].filter(Boolean);

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const response = await supabase.get(
    'meters',
    `?select=*&id=in.(${uniqueIds.map(encodeURIComponent).join(',')})`
  );

  return new Map(response.data.map((meter) => [String(meter.id), meter]));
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

async function getCurrentTariff(meterId) {
  const response = await supabase.get(
    'meter_tariffs',
    `?select=*&meter_id=eq.${encodeURIComponent(meterId)}&end_date=is.null&limit=1`
  );

  const tariff = response.data[0];

  if (!tariff) {
    throw createError('RESOURCE_NOT_FOUND', 'Current meter tariff not found', 404);
  }

  return tariff;
}

async function getPreviousValue(meterId, periodYear, periodMonth) {
  const response = await supabase.get(
    'meter_readings',
    `?select=*&meter_id=eq.${encodeURIComponent(meterId)}&or=(period_year.lt.${encodeURIComponent(periodYear)},and(period_year.eq.${encodeURIComponent(periodYear)},period_month.lt.${encodeURIComponent(periodMonth)}))&order=period_year.desc,period_month.desc&limit=1`
  );

  const previousReading = response.data[0];

  return previousReading ? toNumber(previousReading.value) : null;
}

async function getSubmittedReading(meterId, periodYear, periodMonth) {
  const response = await supabase.get(
    'meter_readings',
    `?select=*&meter_id=eq.${encodeURIComponent(meterId)}&period_year=eq.${encodeURIComponent(periodYear)}&period_month=eq.${encodeURIComponent(periodMonth)}&limit=1`
  );

  return response.data[0] || null;
}

async function saveOrUpdateReading(meterId, periodMonth, periodYear, resolved) {
  const existing = await getSubmittedReading(meterId, periodYear, periodMonth);
  const payload = {
    meter_id: meterId,
    value: resolved.value,
    consumption: resolved.consumption,
    period_month: periodMonth,
    period_year: periodYear
  };

  if (existing) {
    const response = await supabase.patch(
      'meter_readings',
      `id=eq.${encodeURIComponent(existing.id)}`,
      payload
    );

    return response.data[0];
  }

  const response = await supabase.post('meter_readings', payload);

  return response.data[0];
}

async function createOrUpdateBill(payload) {
  const existingResponse = await supabase.get(
    'bills',
    `?select=*&meter_id=eq.${encodeURIComponent(payload.meter_id)}&period_year=eq.${encodeURIComponent(payload.period_year)}&period_month=eq.${encodeURIComponent(payload.period_month)}&limit=1`
  );

  const existing = existingResponse.data[0];

  if (existing) {
    const response = await supabase.patch(
      'bills',
      `id=eq.${encodeURIComponent(existing.id)}`,
      payload
    );

    return response.data[0];
  }

  const response = await supabase.post('bills', payload);

  return response.data[0];
}

async function createOrUpdateFixedBill(meter, service, tariff, periodMonth, periodYear, userId) {
  const tariffRate = toNumber(tariff.rate);
  const bill = await createOrUpdateBill({
    meter_reading_id: null,
    user_id: userId,
    tariff_rate: tariffRate,
    meter_id: meter.id,
    consumption: null,
    amount: tariffRate,
    period_month: periodMonth,
    period_year: periodYear,
    calculated_at: new Date().toISOString()
  });

  return mapBill(bill, meter, service, null, null, tariffRate, 'FIXED');
}

async function createOrUpdateMeteredBill(meter, service, reading, previousValue, tariff, userId) {
  const tariffRate = toNumber(tariff.rate);
  const consumption = toNumber(reading.consumption);
  const bill = await createOrUpdateBill({
    meter_reading_id: reading.id,
    user_id: userId,
    tariff_rate: tariffRate,
    meter_id: meter.id,
    consumption,
    amount: Number((consumption * tariffRate).toFixed(2)),
    period_month: reading.period_month,
    period_year: reading.period_year,
    calculated_at: new Date().toISOString()
  });

  return mapBill(bill, meter, service, reading, previousValue, tariffRate, 'METERED');
}

async function getFormData(userId, periodMonth, periodYear) {
  try {
    const meters = await getActiveMeters(userId);
    const servicesById = await getServicesByIds(meters.map((meter) => meter.service_id));

    const items = await Promise.all(meters.map(async (meter) => {
      const service = servicesById.get(String(meter.service_id));
      const previousValue = service.billing_type === 'METERED'
        ? await getPreviousValue(meter.id, periodYear, periodMonth)
        : null;
      const tariff = await getCurrentTariff(meter.id);
      const submittedReading = await getSubmittedReading(meter.id, periodYear, periodMonth);

      return {
        meterId: meter.id,
        parentMeterId: meter.parent_meter_id,
        serviceId: meter.service_id,
        serviceName: service.name,
        serviceUnit: service.unit,
        meterType: meter.meter_type || 'SINGLE',
        registerCode: meter.register_code,
        displayName: meter.display_name,
        billingType: service.billing_type,
        previousValue,
        currentTariffRate: toNumber(tariff.rate),
        alreadySubmitted: Boolean(submittedReading),
        submittedReading: mapSubmittedReading(submittedReading)
      };
    }));

    return {
      periodMonth,
      periodYear,
      meters: items
    };
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[readings:getFormData] failed', {
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('READINGS_LOAD_FAILED', 'Failed to load readings', 500);
  }
}

async function submitBulkReadings(userId, data) {
  try {
    const activeMeters = await getActiveMeters(userId);
    const servicesById = await getServicesByIds(activeMeters.map((meter) => meter.service_id));
    const readingsByMeterId = new Map(data.readings.map((item) => [String(item.meterId), item]));

    const readingResponses = [];
    const billResponses = [];

    for (const meter of activeMeters) {
      const service = servicesById.get(String(meter.service_id));
      const tariff = await getCurrentTariff(meter.id);

      if (service.billing_type === 'FIXED') {
        const bill = await createOrUpdateFixedBill(
          meter,
          service,
          tariff,
          data.periodMonth,
          data.periodYear,
          userId
        );

        billResponses.push(bill);
        continue;
      }

      const item = readingsByMeterId.get(String(meter.id));

      if (!item) {
        continue;
      }

      const previousValue = await getPreviousValue(meter.id, data.periodYear, data.periodMonth);
      const resolved = resolveReading(item, previousValue);
      const savedReading = await saveOrUpdateReading(
        meter.id,
        data.periodMonth,
        data.periodYear,
        resolved
      );

      readingResponses.push(mapReading(savedReading, meter, service, previousValue));

      const bill = await createOrUpdateMeteredBill(
        meter,
        service,
        savedReading,
        previousValue,
        tariff,
        userId
      );

      billResponses.push(bill);
    }

    return {
      periodMonth: data.periodMonth,
      periodYear: data.periodYear,
      readings: readingResponses,
      bills: billResponses
    };
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[readings:submitBulkReadings] failed', {
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('READINGS_SAVE_FAILED', 'Failed to save readings', 500);
  }
}

async function getReadingsHistory(userId, periodYear, periodMonth) {
  try {
    const userMeters = await supabase.get(
      'meters',
      `?select=*&user_id=eq.${encodeURIComponent(userId)}&meter_type=neq.GROUP`
    );
    const meterIds = userMeters.data.map((meter) => meter.id);

    if (meterIds.length === 0) {
      return [];
    }

    const monthFilter = periodMonth
      ? `&period_month=eq.${encodeURIComponent(periodMonth)}`
      : '';
    const readingsResponse = await supabase.get(
      'meter_readings',
      `?select=*&meter_id=in.(${meterIds.map(encodeURIComponent).join(',')})&period_year=eq.${encodeURIComponent(periodYear)}${monthFilter}&order=period_year.desc,period_month.desc,meter_id.asc`
    );

    const metersById = await getMetersByIds(readingsResponse.data.map((reading) => reading.meter_id));
    const servicesById = await getServicesByIds([...metersById.values()].map((meter) => meter.service_id));

    return Promise.all(readingsResponse.data.map(async (reading) => {
      const meter = metersById.get(String(reading.meter_id));
      const service = servicesById.get(String(meter.service_id));
      const previousValue = await getPreviousValue(meter.id, reading.period_year, reading.period_month);

      return mapReading(reading, meter, service, previousValue);
    }));
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[readings:getReadingsHistory] failed', {
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('READINGS_LOAD_FAILED', 'Failed to load readings', 500);
  }
}

module.exports = {
  getFormData,
  getPreviousValue,
  getReadingsHistory,
  submitBulkReadings
};
