/**
 * src/sandbox/runner.ts
 * Project Atoll - Client-Side Isolated JS Sandbox Runner (R-M3C)
 *
 * Fully fortified against:
 * - Null-prototype exceptions (Object.create(null))
 * - Infinite Promise hanging via Promise.race timeout
 * - DAG false-positive [Circular] corruption via DFS ancestor tracking
 * - Missing Console APIs (debug, table, clear, time, timeEnd, dir, trace, count, assert)
 * - Custom Promises/A+ Thenables unwrapping
 * - Error, BigInt, Set, Map rich serialization
 */

export interface ExecutionResult {
  success: boolean;
  output: any;
  logs: string[];
  executionTimeMs: number;
  error?: string;
}

export type SandboxResult = ExecutionResult;

export interface RunnerOptions {
  timeoutMs?: number;
}

/**
 * Safely converts any error or exception value to a readable string.
 * Completely immune to:
 * - null-prototype objects (Object.create(null))
 * - throwing toString(), valueOf(), or [Symbol.toPrimitive]
 * - throwing property getters
 * - circular structures and non-serializable objects
 */
export function safeStringifyError(err: unknown): string {
  if (err instanceof Error) {
    return err.message || err.name || 'Error';
  }
  if (typeof err === 'string') return err;
  if (err === null) return 'null';
  if (err === undefined) return 'undefined';
  if (typeof err === 'number' || typeof err === 'boolean') {
    return String(err);
  }
  if (typeof err === 'bigint') {
    return `${err.toString()}n`;
  }
  if (typeof err === 'symbol' || typeof err === 'function') {
    try {
      return err.toString();
    } catch {
      return typeof err === 'function' ? '[Function]' : '[Symbol]';
    }
  }

  if (typeof err === 'object') {
    try {
      if ('message' in (err as any) && typeof (err as any).message === 'string') {
        return (err as any).message;
      }
    } catch {
      // Ignore getter throws
    }
    try {
      return String(err);
    } catch {
      try {
        const json = JSON.stringify(err);
        if (json && json !== '{}') return json;
      } catch {
        // Ignore toJSON throw
      }
      try {
        return Object.prototype.toString.call(err);
      } catch {
        return '[Unserializable Exception Object]';
      }
    }
  }

  try {
    return String(err);
  } catch {
    return Object.prototype.toString.call(err);
  }
}

/**
 * Sanitizes object trees for logging, tracking ancestor path to accurately
 * identify true circular references without false-positives on DAG shared references.
 */
function sanitizeForLogging(value: unknown, ancestors = new Set<object>()): any {
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'bigint') return `${value.toString()}n`;
    return value;
  }
  if (value instanceof Error) {
    return value.stack || `${value.name}: ${value.message}`;
  }
  if (value instanceof Set) {
    return Array.from(value).map((item) => sanitizeForLogging(item, ancestors));
  }
  if (value instanceof Map) {
    const entries = Array.from(value.entries()).map(([k, v]) => [
      sanitizeForLogging(k, ancestors),
      sanitizeForLogging(v, ancestors),
    ]);
    return Object.fromEntries(entries);
  }
  if (ancestors.has(value)) {
    return '[Circular]';
  }

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeForLogging(item, ancestors));
    }
    const result: Record<string, any> = {};
    for (const key of Object.keys(value)) {
      try {
        result[key] = sanitizeForLogging((value as any)[key], ancestors);
      } catch {
        result[key] = '[Unreadable Property]';
      }
    }
    return result;
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Serializes arbitrary arguments safely for console interception.
 */
function safeFormatArg(arg: unknown): string {
  if (typeof arg === 'string') return arg;
  if (arg === null || arg === undefined || typeof arg === 'boolean' || typeof arg === 'number') {
    return String(arg);
  }
  if (typeof arg === 'bigint') {
    return `${arg.toString()}n`;
  }
  if (typeof arg === 'symbol' || typeof arg === 'function') {
    return arg.toString();
  }
  if (arg instanceof Error) {
    return arg.stack || `${arg.name}: ${arg.message}`;
  }
  if (arg instanceof Set) {
    const items = Array.from(arg).map((item) => safeFormatArg(item)).join(', ');
    return `Set(${arg.size}) { ${items} }`;
  }
  if (arg instanceof Map) {
    const entries = Array.from(arg.entries())
      .map(([k, v]) => `${safeFormatArg(k)} => ${safeFormatArg(v)}`)
      .join(', ');
    return `Map(${arg.size}) { ${entries} }`;
  }

  try {
    const sanitized = sanitizeForLogging(arg);
    if (typeof sanitized === 'string') return sanitized;
    return JSON.stringify(sanitized);
  } catch {
    return safeStringifyError(arg);
  }
}

/**
 * Creates a mock console object that intercepts standard and extended console calls,
 * equipped with a Proxy fallback to prevent crashes on non-standard/unimplemented console methods.
 */
function createSandboxConsole(logs: string[]) {
  const timers = new Map<string, number>();
  const counters = new Map<string, number>();

  const baseConsole = {
    log: (...args: unknown[]) => {
      logs.push(args.map(safeFormatArg).join(' '));
    },
    info: (...args: unknown[]) => {
      logs.push(args.map(safeFormatArg).join(' '));
    },
    warn: (...args: unknown[]) => {
      logs.push(`[WARN] ${args.map(safeFormatArg).join(' ')}`);
    },
    error: (...args: unknown[]) => {
      logs.push(`[ERROR] ${args.map(safeFormatArg).join(' ')}`);
    },
    debug: (...args: unknown[]) => {
      logs.push(args.map(safeFormatArg).join(' '));
    },
    table: (...args: unknown[]) => {
      logs.push(args.map(safeFormatArg).join(' '));
    },
    dir: (...args: unknown[]) => {
      logs.push(args.map(safeFormatArg).join(' '));
    },
    trace: (...args: unknown[]) => {
      logs.push(`[TRACE] ${args.map(safeFormatArg).join(' ')}`);
    },
    clear: () => {
      logs.length = 0;
    },
    time: (label: unknown = 'default') => {
      timers.set(String(label), performance.now());
    },
    timeEnd: (label: unknown = 'default') => {
      const key = String(label);
      const start = timers.get(key);
      if (start !== undefined) {
        timers.delete(key);
        const elapsed = performance.now() - start;
        logs.push(`${key}: ${elapsed.toFixed(3)}ms`);
      } else {
        logs.push(`[WARN] Timer '${key}' does not exist`);
      }
    },
    count: (label: unknown = 'default') => {
      const key = String(label);
      const current = (counters.get(key) || 0) + 1;
      counters.set(key, current);
      logs.push(`${key}: ${current}`);
    },
    countReset: (label: unknown = 'default') => {
      counters.delete(String(label));
    },
    assert: (condition?: boolean, ...data: unknown[]) => {
      if (!condition) {
        const msg = data.length > 0 ? data.map(safeFormatArg).join(' ') : 'Assertion failed';
        logs.push(`[ERROR] Assertion failed: ${msg}`);
      }
    },
    group: (...args: unknown[]) => {
      if (args.length > 0) logs.push(args.map(safeFormatArg).join(' '));
    },
    groupEnd: () => {},
    groupCollapsed: (...args: unknown[]) => {
      if (args.length > 0) logs.push(args.map(safeFormatArg).join(' '));
    },
  };

  return new Proxy(baseConsole, {
    get(target, prop: string) {
      if (prop in target) {
        return (target as Record<string | symbol, any>)[prop];
      }
      return (...args: unknown[]) => {
        if (args.length > 0) {
          logs.push(args.map(safeFormatArg).join(' '));
        }
      };
    },
  });
}

/**
 * Asynchronously executes JavaScript code inside an isolated Function scope.
 * Supports Promises, Custom Thenables, timeoutMs limits, and safe error capture.
 */
export async function runCodeSandbox(
  code: string,
  options?: RunnerOptions
): Promise<ExecutionResult> {
  const startTime = performance.now();
  const logs: string[] = [];
  const sandboxConsole = createSandboxConsole(logs);

  try {
    const fn = new Function('console', `"use strict";\n${code}`);
    const rawResult = fn(sandboxConsole);

    let output: any;
    const timeoutMs = options?.timeoutMs;

    if (timeoutMs && timeoutMs > 0) {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      const userPromise = Promise.resolve(rawResult);

      // Prevent UnhandledPromiseRejection if user promise rejects after timeout fires
      if (typeof (userPromise as any)?.catch === 'function') {
        (userPromise as any).catch(() => {});
      }

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timerId = setTimeout(() => {
            reject(new Error(`Execution timed out after ${timeoutMs}ms`));
          }, timeoutMs);
        });

        output = await Promise.race([userPromise, timeoutPromise]);
      } finally {
        if (timerId !== undefined) {
          clearTimeout(timerId);
        }
      }
    } else {
      output = await rawResult;
    }

    const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;
    return {
      success: true,
      output,
      logs,
      executionTimeMs,
    };
  } catch (err: unknown) {
    const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;
    return {
      success: false,
      output: null,
      logs,
      executionTimeMs,
      error: safeStringifyError(err),
    };
  }
}

/**
 * Synchronously executes JavaScript code inside an isolated Function scope.
 */
export function executeCodeSync(code: string): ExecutionResult {
  const startTime = performance.now();
  const logs: string[] = [];
  const sandboxConsole = createSandboxConsole(logs);

  try {
    const fn = new Function('console', `"use strict";\n${code}`);
    const output = fn(sandboxConsole);
    const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;

    return {
      success: true,
      output,
      logs,
      executionTimeMs,
    };
  } catch (err: unknown) {
    const executionTimeMs = Math.round((performance.now() - startTime) * 100) / 100;
    return {
      success: false,
      output: null,
      logs,
      executionTimeMs,
      error: safeStringifyError(err),
    };
  }
}
