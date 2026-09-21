import { describe, it, expect } from 'vitest';
import { runCodeSandbox, executeCodeSync } from '../src/sandbox/runner';

describe('Empirical Adversarial Stress & Corner-Case Suite for src/sandbox/runner.ts', () => {

  // =========================================================================
  // Challenge 1: Crash Vulnerabilities (Null-prototype exception handling)
  // =========================================================================
  describe('Challenge 1: Crash & Unhandled Exception Defense', () => {
    it('1-A: handles throw Object.create(null) without crashing [FORTIFIED & VERIFIED]', async () => {
      let uncaughtError: any = null;
      let result: any = null;
      try {
        result = await runCodeSandbox('throw Object.create(null);');
      } catch (e) {
        uncaughtError = e;
      }

      // STRICT VERIFICATION:
      // Object.create(null) has no prototype or toString, but safeStringifyError
      // must safely handle it without throwing uncaught TypeError to the caller.
      expect(uncaughtError).toBeNull();
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('1-B: sync runner handles throw Object.create(null) without crashing [FORTIFIED & VERIFIED]', () => {
      let uncaughtError: any = null;
      let result: any = null;
      try {
        result = executeCodeSync('throw Object.create(null);');
      } catch (e) {
        uncaughtError = e;
      }

      expect(uncaughtError).toBeNull();
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('1-C: handles console.log with null-prototype throwing toJSON without crashing', async () => {
      let uncaughtError: any = null;
      let result: any = null;
      try {
        result = await runCodeSandbox(`
          const bad = Object.create(null);
          bad.toJSON = () => { throw new Error("bad toJSON"); };
          console.log(bad);
          return "ok";
        `);
      } catch (e) {
        uncaughtError = e;
      }

      expect(uncaughtError).toBeNull();
      expect(result.success).toBe(true);
      expect(result.output).toBe("ok");
    });
  });

  // =========================================================================
  // Challenge 2: Circular References vs DAG Shared Objects
  // =========================================================================
  describe('Challenge 2: Circular References vs DAG Shared Objects', () => {
    it('2-A: true circular reference is safely replaced with [Circular]', async () => {
      const result = await runCodeSandbox(`
        const node = { id: 'root' };
        node.self = node;
        console.log(node);
        return true;
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toContain('[Circular]');
    });

    it('2-B: DAG shared object (non-circular duplicate reference) correctly preserved without false-positive [Circular]', async () => {
      const result = await runCodeSandbox(`
        const shared = { name: "shared-item" };
        const pair = [shared, shared];
        console.log(pair);
        return pair;
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toBe('[{"name":"shared-item"},{"name":"shared-item"}]');
    });

    it('2-C: deeply nested circular references in arrays and objects', async () => {
      const result = await runCodeSandbox(`
        const a = [];
        const b = [a];
        a.push(b);
        console.log(a);
        return "deep-circ";
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toContain('[Circular]');
    });
  });

  // =========================================================================
  // Challenge 3: Console Log Fidelity & Special Data Types
  // =========================================================================
  describe('Challenge 3: Console Log Fidelity for Non-JSON Objects', () => {
    it('3-A: Error objects logged via console.log preserve name and message', async () => {
      const result = await runCodeSandbox(`
        const err = new Error("critical engine fault");
        console.log(err);
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toContain('critical engine fault');
    });

    it('3-B: Nested BigInt in object is safely serialized as string notation', async () => {
      const result = await runCodeSandbox(`
        console.log({ count: 42n });
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toBe('{"count":"42n"}');
    });

    it('3-C: Set and Map instances serialize their contents cleanly', async () => {
      const result = await runCodeSandbox(`
        const s = new Set([1, 2, 3]);
        console.log(s);
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toContain('1, 2, 3');
    });

    it('3-D: multiple mixed console arguments with diverse types', async () => {
      const result = await runCodeSandbox(`
        console.log("val:", 123, true, null, undefined, 999n, Symbol('foo'), () => {});
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(1);
      expect(result.logs[0]).toBe('val: 123 true null undefined 999n Symbol(foo) () => {}');
    });
  });

  // =========================================================================
  // Challenge 4: Standard Console API Completeness
  // =========================================================================
  describe('Challenge 4: Standard Console API Completeness', () => {
    it('4-A: calling console.debug works cleanly without error', async () => {
      const result = await runCodeSandbox(`
        console.debug("debug message");
        return "ok";
      `);

      expect(result.success).toBe(true);
      expect(result.logs[0]).toContain('debug message');
    });

    it('4-B: calling console.table executes cleanly without error', async () => {
      const result = await runCodeSandbox(`
        console.table([{ a: 1, b: 2 }]);
        return "table-ok";
      `);

      expect(result.success).toBe(true);
      expect(result.output).toBe("table-ok");
    });

    it('4-C: calling console.clear clears logs without error', async () => {
      const result = await runCodeSandbox(`
        console.log("hello");
        console.clear();
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBe(0);
    });

    it('4-D: calling console.time and console.timeEnd works without error', async () => {
      const result = await runCodeSandbox(`
        console.time("loop");
        console.timeEnd("loop");
      `);

      expect(result.success).toBe(true);
      expect(result.logs.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // Challenge 5: Async, Promise & Timeout Robustness
  // =========================================================================
  describe('Challenge 5: Async Execution, Promise & Timeout Robustness', () => {
    it('5-A: enforces timeoutMs option for unresolved promises', async () => {
      const runPromise = runCodeSandbox(
        `return new Promise(() => {});`, // Never resolves
        { timeoutMs: 50 }
      );

      const res = await runPromise;
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/timed out after 50ms/i);
    });

    it('5-B: handles rejected promise with Error object', async () => {
      const result = await runCodeSandbox(`
        return Promise.reject(new Error("async failure"));
      `);

      expect(result.success).toBe(false);
      expect(result.error).toBe("async failure");
    });

    it('5-C: rejected promise with null prototype object crashes runner [FORTIFIED & VERIFIED]', async () => {
      let uncaughtError: any = null;
      let result: any = null;
      try {
        result = await runCodeSandbox(`
          return Promise.reject(Object.create(null));
        `);
      } catch (e) {
        uncaughtError = e;
      }

      expect(uncaughtError).toBeNull();
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('5-D: custom Thenable is awaited and unwrapped correctly', async () => {
      const result = await runCodeSandbox(`
        return {
          then(resolve) {
            resolve(42);
          }
        };
      `);

      expect(result.success).toBe(true);
      expect(result.output).toBe(42);
    });

    it('5-E: measures async execution time accurately', async () => {
      const result = await runCodeSandbox(`
        return new Promise(resolve => setTimeout(() => resolve("done"), 60));
      `);

      expect(result.success).toBe(true);
      expect(result.output).toBe("done");
      expect(result.executionTimeMs).toBeGreaterThanOrEqual(45);
    });
  });

  // =========================================================================
  // Challenge 6: Massive Output & Resource Stress
  // =========================================================================
  describe('Challenge 6: Massive Output & Resource Stress', () => {
    it('6-A: handles 10,000 console.log calls without stack overflow or crash', async () => {
      const result = await runCodeSandbox(`
        for (let i = 0; i < 10000; i++) {
          console.log("log-entry", i);
        }
        return "done";
      `);

      expect(result.success).toBe(true);
      expect(result.output).toBe("done");
      expect(result.logs.length).toBe(10000);
    });

    it('6-B: handles large string outputs (1MB+)', async () => {
      const result = await runCodeSandbox(`
        const chunk = "X".repeat(1024);
        const bigStr = chunk.repeat(1024); // 1MB
        console.log(bigStr.length);
        return bigStr.length;
      `);

      expect(result.success).toBe(true);
      expect(result.output).toBe(1024 * 1024);
      expect(result.logs[0]).toBe("1048576");
    });
  });

  // =========================================================================
  // Challenge 7: Syntax Error & Scope Escape Stress
  // =========================================================================
  describe('Challenge 7: Syntax Error & Scope Isolation Stress', () => {
    it('7-A: captures SyntaxError cleanly with descriptive message', async () => {
      const result = await runCodeSandbox(`const = 123;`);
      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.output).toBeNull();
    });

    it('7-B: enforces strict mode ("use strict")', async () => {
      const result = await runCodeSandbox(`undeclaredVar = 42;`);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/undeclaredVar|not defined/i);
    });

    it('7-C: expressions without return statement evaluate to undefined [DESIGN OBSERVATION]', async () => {
      const result = await runCodeSandbox(`1 + 1;`);
      expect(result.success).toBe(true);
      // Because it uses new Function(), statements without return return undefined
      expect(result.output).toBeUndefined();
    });

    it('7-D: prototype pollution and global scope vulnerability [SECURITY OBSERVATION]', async () => {
      const marker = '__atoll_test_polluted__' + Date.now();
      const result = await runCodeSandbox(`
        Object.prototype['${marker}'] = 'polluted';
      `);

      const wasPolluted = (Object.prototype as any)[marker] === 'polluted';
      delete (Object.prototype as any)[marker];

      // Function() constructor in browser can mutate shared prototypes.
      expect(wasPolluted).toBe(true);
      expect(result.success).toBe(true);
    });
  });
});
