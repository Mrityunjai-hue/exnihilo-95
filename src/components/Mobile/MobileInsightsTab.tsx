'use client';

/**
 * MobileInsightsTab.tsx — Zero-Dependency Visual Analytics Tab for Mobile
 * Uses pickSmartChartColumns to render responsive SVG bar charts on the latest query result.
 */

import React from 'react';
import type { ExecutionSuccess } from '../../engine/executor';
import { pickSmartChartColumns } from '../../utils/chartColumnPicker';

interface MobileInsightsTabProps {
  result: ExecutionSuccess | null;
  onGoToChat: () => void;
}

export const MobileInsightsTab: React.FC<MobileInsightsTabProps> = ({ result, onGoToChat }) => {
  if (!result || !result.columns?.length || !result.rows?.length) {
    return (
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '64px 20px 20px 20px',
          textAlign: 'center',
          backgroundColor: '#f8fafc',
        }}
      >
        <div className="win95-window" style={{ padding: '18px', maxWidth: '320px', width: '100%' }}>
          <div style={{ fontSize: '28px', marginBottom: '6px' }}>📊</div>
          <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#000080', marginBottom: '6px' }}>
            No Query Result to Visualize
          </div>
          <div style={{ fontSize: '11px', color: '#475569', marginBottom: '12px', lineHeight: 1.4 }}>
            Run any SELECT query with categories or numeric metrics in Chat and your interactive chart will appear here automatically.
          </div>
          <button
            type="button"
            className="win95-button"
            onClick={onGoToChat}
            style={{ minHeight: '44px', padding: '0 16px', fontWeight: 'bold', fontSize: '12px' }}
          >
            💬 Go to SQL Chat
          </button>
        </div>
      </div>
    );
  }

  const { catIndex, numIndex } = pickSmartChartColumns(result.columns, result.rows);
  const catCol = result.columns[catIndex] || 'Category';
  const numCol = result.columns[numIndex] || 'Value';

  const chartItems = result.rows.slice(0, 12).map((row) => {
    const label = row?.[catIndex] == null ? 'NULL' : String(row[catIndex]);
    const rawNum = Number(row?.[numIndex]);
    const value = Number.isFinite(rawNum) ? rawNum : 0;
    return { label, value };
  });

  const maxVal = Math.max(...chartItems.map((i) => Math.abs(i.value)), 1);
  const totalSum = chartItems.reduce((acc, i) => acc + i.value, 0);

  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        padding: '54px 10px 14px 10px',
        backgroundColor: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        boxSizing: 'border-box',
      }}
    >
      <div className="win95-window" style={{ padding: '10px', background: '#ece9d8' }}>
        <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#000080' }}>
          📊 {numCol} by {catCol}
        </div>
        <div style={{ fontSize: '10px', color: '#475569', marginTop: '2px' }}>
          Showing top {chartItems.length} of {result.rowCount} rows • Sum: {totalSum.toLocaleString(undefined, { maximumFractionDigits: 2 })}
        </div>
      </div>

      <div className="win95-sunken" style={{ padding: '10px', backgroundColor: '#ffffff', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {chartItems.map((item, idx) => {
          const pct = Math.min(100, Math.max(4, (Math.abs(item.value) / maxVal) * 100));
          return (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontFamily: 'Consolas, monospace' }}>
                <span style={{ fontWeight: 600, color: '#0f172a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%' }}>
                  {item.label}
                </span>
                <span style={{ color: '#000080', fontWeight: 'bold' }}>
                  {item.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div style={{ width: '100%', height: '14px', backgroundColor: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
                    borderRadius: '3px',
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
