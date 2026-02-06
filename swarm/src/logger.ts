import pino from "pino";

const rootLogger = pino({
  transport: {
    target: "pino-pretty",
    options: {
      colorize: true,
      translateTime: "HH:MM:ss",
      ignore: "pid,hostname",
    },
  },
  level: process.env.LOG_LEVEL ?? "info",
});

export function createLogger(name: string) {
  return rootLogger.child({ module: name });
}

export default rootLogger;
