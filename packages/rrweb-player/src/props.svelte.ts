/**
 * Props for `mount` that `$set` can update later. Each prop is its own raw
 * signal: values are passed as they are, so e.g. the events array is never
 * wrapped in a deep reactive proxy.
 */
export function createProps<T extends object>(
  initial: T,
): { props: T; set(next: Partial<T>): void } {
  const signals = new Map<string | symbol, { value: unknown }>();
  const signal = (key: string | symbol) => {
    let s = signals.get(key);
    if (!s) {
      s = new Signal(undefined);
      signals.set(key, s);
    }
    return s;
  };
  for (const [key, value] of Object.entries(initial)) {
    signals.set(key, new Signal(value));
  }
  const keys = () =>
    [...signals].filter(([, s]) => s.value !== undefined).map(([key]) => key);

  const props = new Proxy({} as T, {
    get: (_, key) => signal(key).value,
    has: (_, key) => signal(key).value !== undefined,
    ownKeys: () => keys(),
    getOwnPropertyDescriptor: (_, key) => {
      const value = signal(key).value;
      return value === undefined
        ? undefined
        : { value, enumerable: true, configurable: true, writable: true };
    },
  });
  return {
    props,
    set(next) {
      for (const [key, value] of Object.entries(next))
        signal(key).value = value;
    },
  };
}

class Signal {
  value = $state.raw<unknown>();
  constructor(value: unknown) {
    this.value = value;
  }
}
