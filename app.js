require('dotenv').config();

const express = require('express');
const cors = require('cors');

const authRouter = require('./routes/auth');
const usersRouter = require('./routes/users');
const servicesRouter = require('./routes/services');
const metersRouter = require('./routes/meters');
const readingsRouter = require('./routes/readings');
const billsRouter = require('./routes/bills');
const dashboardRouter = require('./routes/dashboard');

const errorHandler = require('./middleware/error-handler');
const { createError } = require('./utils/errors');

const app = express();

app.use(cors({
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:4200',
  credentials: true
}));

app.use(express.json());

app.get('/api/health', function(req, res) {
  res.json({
    status: 'ok',
    service: 'pocket-bills-express'
  });
});

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/services', servicesRouter);
app.use('/api/meters', metersRouter);
app.use('/api/meter-readings', readingsRouter);
app.use('/api/bills', billsRouter);
// app.use('/api/dashboard', dashboardRouter);

app.use(function(req, res, next) {
  next(createError('RESOURCE_NOT_FOUND', 'Route not found', 404));
});

app.use(errorHandler);

module.exports = app;
