/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { LogRecord } from '@opentelemetry/api-logs';
import { SeverityNumber } from '@opentelemetry/api-logs';
import {
  InstrumentationBase,
  safeExecuteInTheMiddle,
} from '@opentelemetry/instrumentation';
import { version } from '../../package.json' with { type: 'json' };
import {
  ATTR_LONG_TASK_DURATION,
  ATTR_LONG_TASK_ENTRY_TYPE,
  ATTR_LONG_TASK_NAME,
  LONG_TASK_EVENT_NAME,
} from './semconv.ts';
import type {
  LongTaskInstrumentationConfig,
  PerformanceLongTaskTiming,
} from './types.ts';

const LONGTASK_PERFORMANCE_TYPE = 'longtask';

export class LongTaskInstrumentation extends InstrumentationBase<LongTaskInstrumentationConfig> {
  private _observer?: PerformanceObserver;

  constructor(config: LongTaskInstrumentationConfig = {}) {
    super('@opentelemetry/browser-instrumentation/long-task', version, config);
  }

  protected override init() {
    return [];
  }

  private _isSupported(): boolean {
    return (
      typeof PerformanceObserver !== 'undefined' &&
      PerformanceObserver.supportedEntryTypes?.includes(
        LONGTASK_PERFORMANCE_TYPE,
      )
    );
  }

  private _emitLogRecord(entry: PerformanceLongTaskTiming): void {
    const attributes: Record<string, string | number> = {
      [ATTR_LONG_TASK_NAME]: entry.name,
      [ATTR_LONG_TASK_ENTRY_TYPE]: entry.entryType,
      [ATTR_LONG_TASK_DURATION]: entry.duration,
    };

    if (Array.isArray(entry.attribution)) {
      entry.attribution.forEach((attribution, index) => {
        const prefix =
          entry.attribution.length > 1
            ? `browser.long_task.attribution[${index}]`
            : 'browser.long_task.attribution';
        attributes[`${prefix}.name`] = attribution.name;
        attributes[`${prefix}.entry_type`] = attribution.entryType;
        attributes[`${prefix}.start_time`] = attribution.startTime;
        attributes[`${prefix}.duration`] = attribution.duration;
        attributes[`${prefix}.container_type`] = attribution.containerType;
        attributes[`${prefix}.container_src`] = attribution.containerSrc;
        attributes[`${prefix}.container_id`] = attribution.containerId;
        attributes[`${prefix}.container_name`] = attribution.containerName;
      });
    }

    const logRecord: LogRecord = {
      eventName: LONG_TASK_EVENT_NAME,
      severityNumber: SeverityNumber.INFO,
      timestamp: entry.startTime,
      attributes,
    };

    const { applyCustomLogRecordData } = this.getConfig();
    if (applyCustomLogRecordData) {
      safeExecuteInTheMiddle(
        () => applyCustomLogRecordData(logRecord),
        (error) => {
          if (error) {
            this._diag.error('applyCustomLogRecordData hook failed', error);
          }
        },
        true,
      );
    }

    this.logger.emit(logRecord);
  }

  override enable(): void {
    if (!this._isSupported()) {
      this._diag.debug(
        'Long task observation is not supported in this environment',
      );
      return;
    }

    if (this._observer) {
      return;
    }

    this._observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        this._emitLogRecord(entry as PerformanceLongTaskTiming);
      }
    });
    this._observer.observe({ type: LONGTASK_PERFORMANCE_TYPE, buffered: true });
  }

  override disable(): void {
    if (!this._observer) {
      return;
    }
    this._observer.disconnect();
    this._observer = undefined;
  }
}
