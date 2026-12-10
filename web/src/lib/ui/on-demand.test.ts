import { describe, expect, it } from 'vitest';
import { OnDemand } from './on-demand.svelte';

// Code the page loads when it is needed (docs/plan.md, Performance): once, and again after a load
// that failed, which what waits for it is told of.

describe('OnDemand', () => {
  it('loads once, and keeps what it loaded', async () => {
    let loads = 0;
    const parts = new OnDemand(() => Promise.resolve(++loads));
    expect(parts.value).toBeUndefined();
    await Promise.all([parts.load(), parts.load()]);
    expect(parts.value).toBe(1);
    expect(parts.failed).toBe(false);
    expect(loads).toBe(1);
  });

  it('says a load failed, until it is tried again and comes', async () => {
    let online = false;
    const parts = new OnDemand(() =>
      online ? Promise.resolve('in') : Promise.reject(new TypeError('Failed to fetch'))
    );
    await expect(parts.load()).rejects.toThrow('Failed to fetch');
    expect(parts.failed).toBe(true);
    expect(parts.value).toBeUndefined();
    online = true;
    await parts.load();
    expect(parts.failed).toBe(false);
    expect(parts.value).toBe('in');
  });
});
