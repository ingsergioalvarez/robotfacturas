import { createLogger, format, transports } from 'winston';

const logger = createLogger({
  level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
  format: format.combine(
    format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    format.errors({ stack: true }),
    format.printf(({ timestamp, level, message, stack }) =>
      `${timestamp} ${level.toUpperCase().padEnd(7)} ${stack || message}`
    )
  ),
  transports: [
    new transports.Console(),
    new transports.File({ filename: 'robot_pagos.log', maxsize: 5_242_880, maxFiles: 3 }),
  ],
});

export default logger;
