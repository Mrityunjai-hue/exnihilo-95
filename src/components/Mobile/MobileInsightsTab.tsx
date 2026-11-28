'use client';

/**
 * MobileInsightsTab.tsx — OG Windows 95 with Curves Visual Analytics Tab
 * Uses pickSmartChartColumns to render responsive bar charts on the latest query result.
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
        className="ex-flow-stage"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '64px 16px 16px 16px',
          textAlign: 'center',
          backgroundColor: '#008080',
        }}
      >
        <div
          style={{
            backgroundColor: '#c0c0c0',
            borderRadius: '16px',
            borderTop: '2px solid #ffffff',
            borderLeft: '2px solid #ffffff',
            borderBottom: '2px solid #808080',
            borderRight: '2px solid #808080',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
            maxWidth: '320px',
            width: '100%',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              background: 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
              color: '#ffffff',
              padding: '7px 12px',
              fontSize: '12px',
              fontWeight: 'bold',
              textAlign: 'left',
            }}
          >
            📊 Visual Insights
          </div>
          <div style={{ padding: '16px' }}>
            <div style={{ fontSize: '28px', marginBottom: '6px' }}>📊</div>
            <div style={{ fontSize: '13px', fontWeight: 'bold', color: '#000080', marginBottom: '6px' }}>
              No Query Result Yet
            </div>
            <div style={{ fontSize: '11.5px', color: '#1f2937', marginBottom: '14px', lineHeight: 1.4 }}>
              Run any SELECT query in Chat and your chart will appear here automatically.
            </div>
            <button
              type="button"
              onClick={onGoToChat}
              style={{
                minHeight: '44px',
                padding: '0 18px',
                borderRadius: '12px',
                backgroundColor: '#d4d0c8',
                borderTop: '2px solid #ffffff',
                borderLeft: '2px solid #ffffff',
                borderBottom: '2px solid #808080',
                borderRight: '2px solid #808080',
                fontWeight: 'bold',
                fontSize: '12px',
                color: '#000080',
                cursor: 'pointer',
              }}
            >
              💬 Go to Chat
            </button>
          </div>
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
      className="ex-flow-stage"
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        padding: '58px 10px 14px 10px',
        backgroundColor: '#008080',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          backgroundColor: '#c0c0c0',
          borderRadius: '16px',
          borderTop: '2px solid #ffffff',
          borderLeft: '2px solid #ffffff',
          borderBottom: '2px solid #808080',
          borderRight: '2px solid #808080',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            background: 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
            color: '#ffffff',
            padding: '8px 12px',
            fontSize: '12px',
            fontWeight: 'bold',
          }}
        >
          📊 {numCol} by {catCol}
        </div>
        <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ fontSize: '10.5px', color: '#1f2937', fontWeight: 600 }}>
            Top {chartItems.length} of {result.rowCount} rows • Sum: {totalSum.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
          <div
            style={{
              padding: '10px',
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              borderTop: '2px solid #808080',
              borderLeft: '2px solid #808080',
              borderBottom: '2px solid #ffffff',
              borderRight: '2px solid #ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            {chartItems.map((item, idx) => {
              const pct = Math.min(100, Math.max(4, (Math.abs(item.value) / maxVal) * 100));
              return (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', fontFamily: 'Consolas, monospace' }}>
                    <span style={{ fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '65%' }}>
                      {item.label}
                    </span>
                    <span style={{ color: '#000080', fontWeight: 'bold' }}>
                      {item.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div style={{ width: '100%', height: '14px', backgroundColor: '#e5e7eb', borderRadius: '7px', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
                        borderRadius: '7px',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
