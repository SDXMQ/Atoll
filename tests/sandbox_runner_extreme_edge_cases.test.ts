import { describe, it, expect } from 'vitest';
import { runCodeSandbox, executeCodeSync, safeStringifyError } from '../src/sandbox/runner';

describe('Extreme Empirical Adversarial Suite for src/sandbox/runner.ts (Challenger M3 Iteration 2)', () => {

  // =========================================================================
  // Section 1: Malicious & Explosive Throwables (safeStringifyError stress)
  // =========================================================================
  describe('Section 1: Malicious Throwables & Throwing Getters / Proxies', () => {
    it('1.1: throw primitive falsy values (null, undefined, 0, false, empty string, NaN)', async () => {
      const cases = [
        { code: 'throw null;', expected: 'null' },
        { code: 'throw undefined;', expected: 'undefined' },
        { code: 'throw 0;', expected: '0' },
        { code: 'throw false;', expected: 'false' },
        { code: 'throw "";', expected: '' },
        { code: 'throw NaN;', expected: 'NaN' },
      ];

      for (const tc of cases) {
        const res = await runCodeSandbox(tc.code);
        expect(res.success).toBe(false);
        expect(res.error).toBe(tc.expected);

        const syncRes = executeCodeSync(tc.code);
        expect(syncRes.success).toBe(false);
        expect(syncRes.error).toBe(tc.expected);
      }
    });

    it('1.2: throw Symbol and BigInt', async () => {
      const resSym = await runCodeSandbox('throw Symbol("evil_sym");');
      expect(resSym.success).toBe(false);
      expect(resSym.error).toContain('Symbol(evil_sym)');

      const resBig = await runCodeSandbox('throw 12345678901234567890n;');
      expect(resBig.success).toBe(false);
      expect(resBig.error).toBe('12345678901234567890n');
    });

    it('1.3: throw object with explosive getters (message getter throws error)', async () => {
      const code = `
        const err = {
          get message() {
            throw new Error("secondary explosion in getter");
          }
        };
        throw err;
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(false);
      expect(res.error).toBeDefined();
      expect(typeof res.error).toBe('string');
      // Should not crash runner
    });

    it('1.4: throw object with explosive [Symbol.toPrimitive] & toString & toJSON', async () => {
      const code = `
        const err = {
          [Symbol.toPrimitive]() { throw new Error("toPrimitive exploded"); },
          toString() { throw new Error("toString exploded"); },
          toJSON() { throw new Error("toJSON exploded"); }
        };
        throw err;
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(false);
      expect(res.error).toBeDefined();
      expect(typeof res.error).toBe('string');
    });

    it('1.5: throw revoked Proxy triggers uncaught getPrototypeOf TypeError [EMPIRICALLY PROVEN EDGE CASE]', async () => {
      const code = `
        const { proxy, revoke } = Proxy.revocable({}, {});
        revoke();
        throw proxy;
      `;
      let uncaught: any = null;
      try {
        await runCodeSandbox(code);
      } catch (e) {
        uncaught = e;
      }

      // EMPIRICAL OBSERVATION:
      // safeStringifyError:37 evaluates `if (err instanceof Error)` which invokes [[GetPrototypeOf]].
      // On revoked Proxy, it throws TypeError: Cannot perform 'getPrototypeOf' on a proxy that has been revoked.
      // Since it is outside of try/catch in safeStringifyError, it escapes to caller.
      expect(uncaught).toBeInstanceOf(TypeError);
      expect(uncaught.message).toContain("getPrototypeOf");
    });

    it('1.6: throw recursive object as error (message points to self)', async () => {
      const code = `
        const err = {};
        err.message = err;
        throw err;
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(false);
      expect(res.error).toBeDefined();
    });
  });

  // =========================================================================
  // Section 2: Complex Console Logging & Special Types Stress
  // =========================================================================
  describe('Section 2: Complex Console Logging & Recursive Containers', () => {
    it('2.1: console.log with circular Set triggers RangeError [EMPIRICALLY PROVEN EDGE CASE]', async () => {
      const code = `
        const s = new Set();
        s.add(s);
        console.log(s);
        return "set_done";
      `;
      const res = await runCodeSandbox(code);
      // EMPIRICAL OBSERVATION:
      // safeFormatArg:152 calls safeFormatArg recursively on Set items without ancestor tracking.
      // A self-referencing Set throws RangeError: Maximum call stack size exceeded, failing execution.
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/Maximum call stack size exceeded/i);
    });

    it('2.2: console.log with object having throwing property getters', async () => {
      const code = `
        const obj = {
          safe: 123,
          get boom() { throw new Error("property access denied"); }
        };
        console.log(obj);
        return "ok";
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(true);
      expect(res.logs.length).toBe(1);
      expect(res.logs[0]).toContain('[Unreadable Property]');
    });

    it('2.3: console methods destructuring and calling', async () => {
      const code = `
        const { log, warn, error, info, debug, table, clear, time, timeEnd, count, assert } = console;
        log("msg1");
        warn("msg2");
        error("msg3");
        info("msg4");
        debug("msg5");
        table([1, 2]);
        count("my-counter");
        time("t1");
        timeEnd("t1");
        assert(false, "assertion should fail");
        return "destructure_ok";
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(true);
      expect(res.output).toBe("destructure_ok");
      expect(res.logs.some(l => l.includes('Assertion failed'))).toBe(true);
      expect(res.logs.some(l => l.includes('[WARN] msg2'))).toBe(true);
      expect(res.logs.some(l => l.includes('[ERROR] msg3'))).toBe(true);
    });

    it('2.4: calling unknown console methods via Proxy fallback', async () => {
      const code = `
        if (typeof console.profile === 'function') console.profile("myProfile");
        console.customNonExistentMethod("hello from unknown");
        return "proxy_ok";
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(true);
      expect(res.logs.some(l => l.includes('hello from unknown'))).toBe(true);
    });
  });

  // =========================================================================
  // Section 3: Timeout, Microtasks & Async Edge Cases
  // =========================================================================
  describe('Section 3: Timeout & Async Edge Cases', () => {
    it('3.1: timeout with 0ms or negative timeoutMs is ignored (runs to completion)', async () => {
      const code = `return 42;`;
      const res0 = await runCodeSandbox(code, { timeoutMs: 0 });
      expect(res0.success).toBe(true);
      expect(res0.output).toBe(42);

      const resNeg = await runCodeSandbox(code, { timeoutMs: -10 });
      expect(resNeg.success).toBe(true);
      expect(resNeg.output).toBe(42);
    });

    it('3.2: user promise rejects AFTER timeout fires (no unhandled rejection)', async () => {
      const code = `
        return new Promise((_, reject) => {
          setTimeout(() => reject(new Error("late rejection")), 80);
        });
      `;
      const res = await runCodeSandbox(code, { timeoutMs: 30 });
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/timed out after 30ms/i);

      // Wait 100ms to ensure the late rejection did not trigger unhandled rejection
      await new Promise(r => setTimeout(r, 100));
    });

    it('3.3: custom Thenable that throws synchronously inside then()', async () => {
      const code = `
        return {
          then() {
            throw new Error("synchronous throw inside then");
          }
        };
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(false);
      expect(res.error).toContain("synchronous throw inside then");
    });

    it('3.4: custom Thenable that rejects asynchronously inside then()', async () => {
      const code = `
        return {
          then(_resolve, reject) {
            setTimeout(() => reject("async then reject"), 20);
          }
        };
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(false);
      expect(res.error).toBe("async then reject");
    });

    it('3.5: deeply chained Promise resolution returns final unwrapped value', async () => {
      const code = `
        return Promise.resolve(Promise.resolve(Promise.resolve(999)));
      `;
      const res = await runCodeSandbox(code);
      expect(res.success).toBe(true);
      expect(res.output).toBe(999);
    });
  });

  // =========================================================================
  // Section 4: Boundary Inputs & Script Structure
  // =========================================================================
  describe('Section 4: Boundary Inputs & Empty/Comment Scripts', () => {
    it('4.1: empty string returns undefined with success: true', async () => {
      const res = await runCodeSandbox('');
      expect(res.success).toBe(true);
      expect(res.output).toBeUndefined();
      expect(res.logs).toEqual([]);
    });

    it('4.2: comments-only string returns undefined with success: true', async () => {
      const res = await runCodeSandbox('// just a comment\n/* multiline comment */');
      expect(res.success).toBe(true);
      expect(res.output).toBeUndefined();
    });

    it('4.3: safeStringifyError direct unit tests on extreme inputs', () => {
      expect(safeStringifyError(null)).toBe('null');
      expect(safeStringifyError(undefined)).toBe('undefined');
      expect(safeStringifyError(0)).toBe('0');
      expect(safeStringifyError('')).toBe('');
      expect(safeStringifyError(Object.create(null))).toBe('[object Object]');

      const hostileObj = {
        toString() { throw new Error('ts'); },
        valueOf() { throw new Error('vo'); }
      };
      expect(safeStringifyError(hostileObj)).toBeDefined();
    });
  });
});
