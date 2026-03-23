import type { LogQuery, LogRecord } from "./log-types";
import { matchesLogQuery } from "./log-types";

type LogListener = (record: LogRecord) => void;

type Subscription = {
  filter: LogQuery;
  listener: LogListener;
};

export type LogBus = {
  publish(record: LogRecord): void;
  list(filter?: LogQuery): LogRecord[];
  subscribe(listener: LogListener): () => void;
  subscribe(filter: LogQuery, listener: LogListener): () => void;
};

export function makeLogBus({ capacity = 500 }: { capacity?: number } = {}): LogBus {
  const records: LogRecord[] = [];
  const subscriptions = new Set<Subscription>();

  function applyFilter(filter: LogQuery = {}) {
    const matched = records.filter((record) => matchesLogQuery(record, filter));
    const ordered = matched.slice().sort((left, right) => right.timestamp.localeCompare(left.timestamp));
    const limit = typeof filter.limit === "number" && filter.limit > 0 ? filter.limit : ordered.length;
    return ordered.slice(0, limit);
  }

  function subscribeWithFilter(filterOrListener: LogQuery | LogListener, maybeListener?: LogListener) {
    const filter = typeof filterOrListener === "function" ? {} : filterOrListener;
    const listener = typeof filterOrListener === "function" ? filterOrListener : maybeListener;

    if (!listener) {
      throw new Error("Log subscriptions require a listener.");
    }

    const subscription: Subscription = {
      filter,
      listener,
    };

    subscriptions.add(subscription);
    return () => {
      subscriptions.delete(subscription);
    };
  }

  return {
    publish(record) {
      records.push(record);
      if (records.length > capacity) {
        records.splice(0, records.length - capacity);
      }

      subscriptions.forEach((subscription) => {
        if (matchesLogQuery(record, subscription.filter)) {
          subscription.listener(record);
        }
      });
    },

    list(filter = {}) {
      return applyFilter(filter);
    },

    subscribe(filterOrListener: LogQuery | LogListener, maybeListener?: LogListener) {
      return subscribeWithFilter(filterOrListener, maybeListener);
    },
  };
}
