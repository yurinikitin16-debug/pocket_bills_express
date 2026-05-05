const supabase = require('./supabase');
const { createError } = require('../utils/errors');

function toNumber(value) {
  return value === null || value === undefined ? null : Number(value);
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

async function getReadingsByIds(ids) {
  const uniqueIds = [...new Set(ids)].filter(Boolean);

  if (uniqueIds.length === 0) {
    return new Map();
  }

  const response = await supabase.get(
    'meter_readings',
    `?select=*&id=in.(${uniqueIds.map(encodeURIComponent).join(',')})`
  );

  return new Map(response.data.map((reading) => [String(reading.id), reading]));
}

function mapBill(row, meter, service, reading) {
  const currentValue = reading ? toNumber(reading.value) : null;
  const previousValue = reading && reading.consumption !== null
    ? Number((toNumber(reading.value) - toNumber(reading.consumption)).toFixed(6))
    : null;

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
    billingType: service.billing_type,
    previousValue,
    currentValue,
    consumption: toNumber(row.consumption),
    tariffRate: toNumber(row.tariff_rate),
    amount: toNumber(row.amount),
    periodMonth: row.period_month,
    periodYear: row.period_year,
    calculatedAt: row.calculated_at
  };
}

async function getBills(userId, periodYear, periodMonth) {
  try {
    const monthFilter = periodMonth
      ? `&period_month=eq.${encodeURIComponent(periodMonth)}`
      : '';

    const billsResponse = await supabase.get(
      'bills',
      `?select=*&user_id=eq.${encodeURIComponent(userId)}&period_year=eq.${encodeURIComponent(periodYear)}${monthFilter}&order=period_year.desc,period_month.desc,meter_id.asc`
    );

    const bills = billsResponse.data;

    if (bills.length === 0) {
      return [];
    }

    const metersById = await getMetersByIds(bills.map((bill) => bill.meter_id));
    const servicesById = await getServicesByIds([...metersById.values()].map((meter) => meter.service_id));
    const readingsById = await getReadingsByIds(bills.map((bill) => bill.meter_reading_id));

    return bills.map((bill) => {
      const meter = metersById.get(String(bill.meter_id));
      const service = servicesById.get(String(meter.service_id));
      const reading = bill.meter_reading_id
        ? readingsById.get(String(bill.meter_reading_id))
        : null;

      return mapBill(bill, meter, service, reading);
    });
  } catch (error) {
    if (error.errorCode) {
      throw error;
    }

    if (process.env.NODE_ENV === 'development') {
      console.error('[bills:getBills] failed', {
        message: error.message,
        status: error.response && error.response.status,
        data: error.response && error.response.data
      });
    }

    throw createError('BILLS_LOAD_FAILED', 'Failed to load bills', 500);
  }
}

module.exports = { getBills };
