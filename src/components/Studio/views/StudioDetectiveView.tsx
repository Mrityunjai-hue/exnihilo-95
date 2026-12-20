'use client';

/**
 * StudioDetectiveView.tsx — Native Studio Wrapper for SQL Noir Case Files
 *
 * Reuses the full `DetectiveWorkstation` engine inside `.ex-studio-surface`
 * so all colors, borders, inputs, tables, and buttons match Studio Dark/Light cleanly.
 */

import React from 'react';
import { DetectiveWorkstation } from '../../Detective/DetectiveWorkstation';

export const StudioDetectiveView: React.FC = () => (
  <div className="ex-view">
    <div className="ex-view-header">
      <div>
        <div className="ex-view-title">SQL Noir Case Files</div>
        <div className="ex-view-subtitle">
          Investigate relational crime scenes locally using live SQLite evidence tables
        </div>
      </div>
    </div>
    <div className="ex-studio-surface">
      <DetectiveWorkstation disableAutoTour studioMode />
    </div>
  </div>
);
