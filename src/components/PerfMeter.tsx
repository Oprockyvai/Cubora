import React, { useEffect, useState } from 'react';
import { getLiveStats, isPerfMeterEnabled, useQuality } from '../utils/quality';

/**
 * Developer frame-time readout. Hidden unless `localStorage.cb_perf === '1'`
 * (enable from a browser/WebView console: `localStorage.setItem('cb_perf','1')`, then reload).
 * Shows the quality tier and the last measured 120-frame window.
 */
export const PerfMeter: React.FC = () => {
  const enabled = isPerfMeterEnabled();
  const { tier, pref } = useQuality();
  const [stats, setStats] = useState(getLiveStats());

  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setStats(getLiveStats()), 1000);
    return () => window.clearInterval(id);
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div className="perf-meter" aria-hidden="true">
      {pref === 'auto' ? `auto:${tier}` : tier}
      {stats
        ? ` · ${stats.medianMs.toFixed(1)}ms med · p95 ${stats.p95Ms.toFixed(0)}ms · ${stats.fps.toFixed(0)}fps`
        : ' · play to sample'}
    </div>
  );
};
