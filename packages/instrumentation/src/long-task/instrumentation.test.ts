/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { InMemoryLogRecordExporter } from '@opentelemetry/sdk-logs';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { setupTestLogExporter } from '#utils/test';
import { LongTaskInstrumentation } from './instrumentation.ts';
import {
  ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_ID,
  ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_NAME,
  ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_SRC,
  ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_TYPE,
  ATTR_LONG_TASK_ATTRIBUTION_DURATION,
  ATTR_LONG_TASK_ATTRIBUTION_ENTRY_TYPE,
  ATTR_LONG_TASK_ATTRIBUTION_NAME,
  ATTR_LONG_TASK_ATTRIBUTION_START_TIME,
  ATTR_LONG_TASK_DURATION,
  ATTR_LONG_TASK_ENTRY_TYPE,
  ATTR_LONG_TASK_NAME,
  LONG_TASK_EVENT_NAME,
} from './semconv.ts';

function makeLongTaskEntry(
  overrides: Partial<PerformanceEntry> & { attribution?: object[] } = {},
): PerformanceEntry {
  return {
    name: 'self',
    entryType: 'longtask',
    startTime: 100,
    duration: 75,
    toJSON: () => ({}),
    attribution: [
      {
        name: 'unknown',
        entryType: 'taskattribution',
        startTime: 0,
        duration: 0,
        containerType: 'window',
        containerSrc: '',
        containerId: '',
        containerName: '',
      },
    ],
    ...overrides,
  } as unknown as PerformanceEntry;
}

function mockPerformanceObserver(
  impl: (callback: PerformanceObserverCallback) => {
    observe: () => void;
    disconnect: () => void;
  },
) {
  const MockObserver = vi.fn().mockImplementation(impl);
  MockObserver.supportedEntryTypes = ['longtask'];
  vi.stubGlobal('PerformanceObserver', MockObserver);
  return MockObserver;
}

describe('LongTaskInstrumentation', () => {
  let inMemoryExporter: InMemoryLogRecordExporter;
  let instrumentation: LongTaskInstrumentation;

  beforeAll(() => {
    inMemoryExporter = setupTestLogExporter();
  });

  beforeEach(() => {
    instrumentation = new LongTaskInstrumentation();
  });

  afterEach(() => {
    instrumentation.disable();
    inMemoryExporter.reset();
    vi.unstubAllGlobals();
  });

  const getLongTaskLogs = () =>
    inMemoryExporter
      .getFinishedLogRecords()
      .filter((log) => log.eventName === LONG_TASK_EVENT_NAME);

  it('should emit a log record for each long task entry', () => {
    let observerCallback: PerformanceObserverCallback;
    mockPerformanceObserver((cb) => {
      observerCallback = cb;
      return { observe: vi.fn(), disconnect: vi.fn() };
    });

    instrumentation.enable();

    const entry = makeLongTaskEntry({ startTime: 200, duration: 80 });
    observerCallback?.(
      { getEntries: () => [entry] } as PerformanceObserverEntryList,
      {} as PerformanceObserver,
    );

    const logs = getLongTaskLogs();
    expect(logs).toHaveLength(1);
    expect(logs[0].attributes[ATTR_LONG_TASK_NAME]).toBe('self');
    expect(logs[0].attributes[ATTR_LONG_TASK_ENTRY_TYPE]).toBe('longtask');
    expect(logs[0].attributes[ATTR_LONG_TASK_DURATION]).toBe(80);
    expect(logs[0].hrTime).toBeDefined();
  });

  it('should emit attribution attributes', () => {
    let observerCallback: PerformanceObserverCallback;
    mockPerformanceObserver((cb) => {
      observerCallback = cb;
      return { observe: vi.fn(), disconnect: vi.fn() };
    });

    instrumentation.enable();

    const entry = makeLongTaskEntry();
    observerCallback?.(
      { getEntries: () => [entry] } as PerformanceObserverEntryList,
      {} as PerformanceObserver,
    );

    const attrs = getLongTaskLogs()[0].attributes;
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_NAME]).toBe('unknown');
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_ENTRY_TYPE]).toBe(
      'taskattribution',
    );
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_START_TIME]).toBe(0);
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_DURATION]).toBe(0);
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_TYPE]).toBe('window');
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_SRC]).toBe('');
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_ID]).toBe('');
    expect(attrs[ATTR_LONG_TASK_ATTRIBUTION_CONTAINER_NAME]).toBe('');
  });

  it('should use indexed attribution keys when multiple attributions are present', () => {
    let observerCallback: PerformanceObserverCallback;
    mockPerformanceObserver((cb) => {
      observerCallback = cb;
      return { observe: vi.fn(), disconnect: vi.fn() };
    });

    instrumentation.enable();

    const entry = makeLongTaskEntry({
      attribution: [
        {
          name: 'first',
          entryType: 'taskattribution',
          startTime: 0,
          duration: 10,
          containerType: 'window',
          containerSrc: '',
          containerId: '',
          containerName: '',
        },
        {
          name: 'second',
          entryType: 'taskattribution',
          startTime: 10,
          duration: 20,
          containerType: 'iframe',
          containerSrc: 'https://example.com',
          containerId: 'frame1',
          containerName: 'myframe',
        },
      ],
    });
    observerCallback?.(
      { getEntries: () => [entry] } as PerformanceObserverEntryList,
      {} as PerformanceObserver,
    );

    const attrs = getLongTaskLogs()[0].attributes;
    expect(attrs['browser.long_task.attribution[0].name']).toBe('first');
    expect(attrs['browser.long_task.attribution[1].name']).toBe('second');
    expect(attrs['browser.long_task.attribution[1].container_type']).toBe(
      'iframe',
    );
  });

  it('should not emit when disabled', () => {
    let observerCallback: PerformanceObserverCallback;
    mockPerformanceObserver((cb) => {
      observerCallback = cb;
      return { observe: vi.fn(), disconnect: vi.fn() };
    });

    instrumentation.enable();
    instrumentation.disable();

    observerCallback?.(
      {
        getEntries: () => [makeLongTaskEntry()],
      } as PerformanceObserverEntryList,
      {} as PerformanceObserver,
    );

    expect(getLongTaskLogs()).toHaveLength(0);
  });

  it('should not start when PerformanceObserver does not support longtask', () => {
    const MockObserver = vi.fn();
    MockObserver.supportedEntryTypes = ['paint'];
    vi.stubGlobal('PerformanceObserver', MockObserver);

    instrumentation.enable();

    expect(MockObserver).not.toHaveBeenCalled();
  });

  it('should call applyCustomLogRecordData hook', () => {
    let observerCallback: PerformanceObserverCallback;
    mockPerformanceObserver((cb) => {
      observerCallback = cb;
      return { observe: vi.fn(), disconnect: vi.fn() };
    });

    const hook = vi.fn();
    instrumentation = new LongTaskInstrumentation({
      applyCustomLogRecordData: hook,
    });
    instrumentation.enable();

    observerCallback?.(
      {
        getEntries: () => [makeLongTaskEntry()],
      } as PerformanceObserverEntryList,
      {} as PerformanceObserver,
    );

    expect(hook).toHaveBeenCalledOnce();
    expect(hook.mock.calls[0][0].eventName).toBe(LONG_TASK_EVENT_NAME);
  });
});
