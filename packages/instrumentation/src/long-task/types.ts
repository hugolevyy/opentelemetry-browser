/*
 * Copyright The OpenTelemetry Authors
 * SPDX-License-Identifier: Apache-2.0
 */

import type { LogRecord } from '@opentelemetry/api-logs';
import type { InstrumentationConfig } from '@opentelemetry/instrumentation';

// PerformanceLongTaskTiming is experimental and missing from TypeScript DOM lib.
// https://developer.mozilla.org/en-US/docs/Web/API/PerformanceLongTaskTiming
export interface PerformanceLongTaskTiming extends PerformanceEntry {
  attribution: TaskAttributionTiming[];
}

export interface TaskAttributionTiming extends PerformanceEntry {
  containerType: string;
  containerSrc: string;
  containerId: string;
  containerName: string;
}

export interface LongTaskInstrumentationConfig extends InstrumentationConfig {
  /** Hook to modify the log record before it is emitted. */
  applyCustomLogRecordData?: (logRecord: LogRecord) => void;
}
