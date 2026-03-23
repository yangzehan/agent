import { makeLogBus, type LogBus } from "./log-bus";
import { makeLogRepository, type LogRepository } from "./log-repository";
import { createLogRecord, matchesLogQuery, type LogQuery, type LogRecord, type LogWriteInput } from "./log-types";

export type LogService = {
  write(input: LogWriteInput): Promise<LogRecord>;
  query(filter?: LogQuery): Promise<LogRecord[]>;
  subscribe(listener: (record: LogRecord) => void): () => void;
  subscribe(filter: LogQuery, listener: (record: LogRecord) => void): () => void;
};

type MakeLogServiceOptions = {
  rootDir: string;
  bus?: LogBus;
  repository?: LogRepository;
};

export function makeLogService({ rootDir, bus = makeLogBus(), repository = makeLogRepository(rootDir) }: MakeLogServiceOptions): LogService {
  async function query(filter: LogQuery = {}) {
    const stored = await repository.list();
    const matched = stored.filter((record) => matchesLogQuery(record, filter));
    const ordered = matched.slice().sort((left, right) => right.timestamp.localeCompare(left.timestamp));
    const limit = typeof filter.limit === "number" && filter.limit > 0 ? filter.limit : ordered.length;
    return ordered.slice(0, limit);
  }

  return {
    async write(input) {
      const record = createLogRecord(input);
      await repository.append(record);
      bus.publish(record);
      return record;
    },

    query,

    subscribe(filterOrListener: LogQuery | ((record: LogRecord) => void), maybeListener?: (record: LogRecord) => void) {
      if (typeof filterOrListener === "function") {
        return bus.subscribe(filterOrListener);
      }

      if (!maybeListener) {
        throw new Error("Log subscriptions require a listener.");
      }

      return bus.subscribe(filterOrListener, maybeListener);
    },
  };
}
