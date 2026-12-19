/**
 * DetectiveWindow.tsx — Window Wrapper for Windows 95 Homicide Case Management System
 *
 * Integrates into ExNihilo 95's Desktop Window Manager with standard minimize,
 * maximize, and close controls using the authentic Windows 95 visual design system.
 */

import React, { useState } from 'react';
import { WindowControls } from '../Win95/WindowControls';
import { DetectiveWorkstation } from './DetectiveWorkstation';
import { useTheme } from '../../hooks/useTheme';
import { useDraggable } from '../../hooks/useDraggable';
import { AppIcon } from '../Brand/ExIcons';

interface DetectiveWindowProps {
  isOpen: boolean;
  isMinimized?: boolean;
  zIndex: number;
  isMaximized?: boolean;
  onMaximize?: () => void;
  onClose: () => void;
  onMinimize?: () => void;
  onFocus: () => void;
}

export const DetectiveWindow: React.FC<DetectiveWindowProps> = ({
  isOpen,
  isMinimized = false,
  zIndex,
  isMaximized: propIsMaximized,
  onMaximize: propOnMaximize,
  onClose,
  onMinimize,
  onFocus,
}) => {
  const { activeTheme } = useTheme();
  const isMac = activeTheme === 'macos-glass';
  const {
    position,
    handleMouseDown: handleHeaderDrag,
    windowRef,
    fitWidth,
    fitHeight,
  } = useDraggable({ x: 20, y: 12 }, { fillWorkspace: true, preferredWidth: 1400, margin: 16 });
  const [internalMaximized, setInternalMaximized] = useState(false);
  const [showBriefing, setShowBriefing] = useState(true);
  const isMaximized = propIsMaximized !== undefined ? propIsMaximized : internalMaximized;

  const toggleMaximize = () => {
    if (propOnMaximize) {
      propOnMaximize();
    } else {
      setInternalMaximized(!internalMaximized);
    }
  };

  if (!isOpen || isMinimized) return null;

  return (
    <div
      ref={windowRef}
      id="detective-case-window"
      className="win95-window"
      style={
        isMaximized
          ? {
              position: 'fixed',
              top: isMac ? '28px' : 0,
              left: 0,
              width: '100%',
              height: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
              maxWidth: '100%',
              maxHeight: isMac ? 'calc(100% - 28px)' : 'calc(100% - 30px)',
              zIndex: 1000,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'none',
              borderRadius: 0,
              padding: 0,
              overflow: 'hidden',
              boxSizing: 'border-box',
            }
          : {
              position: 'absolute',
              top: `${position.y}px`,
              left: `${position.x}px`,
              width: `min(${fitWidth}px, calc(100% - ${position.x}px - 8px))`,
              height: `min(${fitHeight}px, calc(100% - ${position.y}px - 8px))`,
              maxWidth: `calc(100% - ${position.x}px - 8px)`,
              maxHeight: `calc(100% - ${position.y}px - 8px)`,
              minWidth: 0,
              zIndex,
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '3px 3px 10px rgba(0,0,0,0.5)',
              padding: 0,
              overflow: 'hidden',
              boxSizing: 'border-box',
            }
      }
      onMouseDown={onFocus}
    >
      {/* Titlebar with Standard Windows 95 Styling */}
      <div
        className="win95-titlebar"
        style={{
          cursor: isMaximized ? 'default' : 'move',
        }}
        onMouseDown={(e) => {
          onFocus();
          if (!isMaximized) handleHeaderDrag(e);
        }}
        onDoubleClick={toggleMaximize}
      >
        <div className="win95-titlebar-text">
          <AppIcon id="detective" variant="inline" size={14} />
          <span>Homicide Bureau: Department of Unsolved Crimes — Windows 95 Forensic Workstation</span>
        </div>
        <WindowControls
          onMinimize={onMinimize}
          onMaximize={toggleMaximize}
          isMaximized={isMaximized}
          onClose={onClose}
        />
      </div>

      {/* Quick-Start Investigation Briefing Banner */}
      {showBriefing && (
        <div
          style={{
            background: '#ffffdf',
            borderBottom: '2px solid #808080',
            padding: '5px 12px',
            fontSize: '11px',
            color: '#1a1a1a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span>📋</span>
            <strong>Quick-Start Briefing:</strong>
            <span>1. 📁 Read the incident report &amp; witness statements in the left dossier.</span>
            <span>2. 🔍 Execute SQL against phone records, license plates, &amp; logs.</span>
            <span>3. ⚖️ Cross-examine suspects and file an arrest warrant when certain.</span>
          </div>
          <button
            type="button"
            className="win95-button"
            style={{ fontSize: '10px', padding: '1px 6px', whiteSpace: 'nowrap' }}
            onClick={() => setShowBriefing(false)}
            title="Dismiss briefing"
          >
            ✕ Dismiss
          </button>
        </div>
      )}

      {/* Main Workstation Container */}
      <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
        <DetectiveWorkstation onClose={onClose} />
      </div>
    </div>
  );
};
