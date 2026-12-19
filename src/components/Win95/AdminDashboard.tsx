/**
 * AdminDashboard.tsx — Windows 95 Account & Admin Control Panel
 * Fully free with all features unlocked, live session metrics, and account management.
 */

import React, { useState, useEffect } from 'react';
import { useDraggable } from '../../hooks/useDraggable';
import { StoredUser, ActiveSession } from '../../hooks/useAuth';
import { detectRegion } from '../../hooks/useRegionalPricing';
import { WindowControls } from './WindowControls';
import { useTheme } from '../../hooks/useTheme';
import { AlertHexIcon, VerifiedSealIcon } from '../Brand/ExIcons';

export interface SessionStats {
  queriesRun: number;
  rowsGenerated: number;
  sessionStartTime: number;
  queryHistory: Array<{ sql: string; timeMs: number; timestamp: string; rowCount?: number }>;
}

interface AdminDashboardProps {
  isOpen: boolean;
  zIndex: number;
  currentUser: StoredUser | null;
  activeSession: ActiveSession | null;
  sessionStats: SessionStats;
  onClose: () => void;
  onFocus: () => void;
  isMinimized?: boolean;
  onMinimize?: () => void;
  onLogout: () => void;
  onDeleteAccount: () => Promise<{ success: boolean; error?: string }>;
  onChangePassword: (current: string, newPass: string) => Promise<{ success: boolean; error?: string }>;
  onClearHistory: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  isOpen,
  zIndex,
  currentUser,
  activeSession,
  sessionStats,
  onClose,
  onFocus,
  isMinimized = false,
  onMinimize,
  onLogout,
  onDeleteAccount,
  onChangePassword,
  onClearHistory,
}) => {
  const { activeTheme, currentThemeMeta } = useTheme();
  const isMac =
    activeTheme === 'macos-glass' ||
    (typeof document !== 'undefined' &&
      (document.documentElement.getAttribute('data-theme') === 'macos-glass' ||
        document.body.getAttribute('data-theme') === 'macos-glass'));
  const isDark = currentThemeMeta?.isDark || isMac;
  const [activeTab, setActiveTab] = useState<'account' | 'usage' | 'logout'>('account');
  const [modalNotice, setModalNotice] = useState<string | null>(null);
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showChangePassword, setShowChangePassword] = useState(false);

  // Change password inputs
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmNewPass, setConfirmNewPass] = useState('');
  const [isPassLoading, setIsPassLoading] = useState(false);
  const [isPassSubmitting, setIsPassSubmitting] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passSuccess, setPassSuccess] = useState<string | null>(null);

  // Detected Region
  const region = detectRegion();

  const { position, handleMouseDown, windowRef, fitWidth, maxWidth, maxHeight } = useDraggable(
    { x: 120, y: 30 },
    { preferredWidth: 620, margin: 10 }
  );

  // Format session duration
  const [elapsedText, setElapsedText] = useState('0m');
  useEffect(() => {
    if (!activeSession) return;
    const interval = setInterval(() => {
      const ms = Date.now() - new Date(activeSession.loginTime).getTime();
      const mins = Math.floor(ms / 60000);
      const hrs = Math.floor(mins / 60);
      if (hrs > 0) {
        setElapsedText(`${hrs}h ${mins % 60}m`);
      } else {
        setElapsedText(`${mins}m`);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [activeSession]);

  // Dynamic Real Live Data Computations
  const liveQueriesCount = sessionStats.queriesRun;
  const liveRowsCount = sessionStats.rowsGenerated;
  const liveDataKb = (sessionStats.rowsGenerated * 0.28).toFixed(1);
  const avgLatencyMs =
    sessionStats.queryHistory.length > 0
      ? Math.round(
          sessionStats.queryHistory.reduce((acc, q) => acc + q.timeMs, 0) /
            sessionStats.queryHistory.length
        )
      : 0;

  // Handler for Exporting Live Session Logs (JSON format)
  const handleExportLogs = () => {
    if (!currentUser) return;
    const logData = {
      user: currentUser.displayName,
      username: currentUser.usernameNorm,
      exportTimestamp: new Date().toISOString(),
      queriesRun: sessionStats.queriesRun,
      rowsGenerated: sessionStats.rowsGenerated,
      elapsedDuration: elapsedText,
      queryHistory: sessionStats.queryHistory,
    };
    const jsonStr = JSON.stringify(logData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exnihilo_session_logs_${currentUser.usernameNorm}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Handler for Exporting Live Session Report (TXT format)
  const handleGenerateReport = () => {
    if (!currentUser) return;
    const reportText = `=====================================================
EXNIHILO 95 — LIVE SESSION ANALYTICS REPORT
=====================================================
User: ${currentUser.displayName} (@${currentUser.usernameNorm})
Generated: ${new Date().toLocaleString()}
Session Duration: ${elapsedText}

SESSION METRICS:
-----------------------------------------------------
- Total Queries Executed : ${sessionStats.queriesRun}
- Total Rows Generated   : ${sessionStats.rowsGenerated}
- Estimated Data Memory  : ${liveDataKb} KB
- Avg Execution Latency  : ${avgLatencyMs} ms

RECENT EXECUTED QUERIES (${sessionStats.queryHistory.length}):
-----------------------------------------------------
${
  sessionStats.queryHistory.length === 0
    ? 'No queries executed in this session yet.'
    : sessionStats.queryHistory
        .map((q, i) => `${i + 1}. [${q.timestamp}] (${q.timeMs}ms) SQL: ${q.sql}`)
        .join('\n')
}
=====================================================`;
    const blob = new Blob([reportText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exnihilo_session_report_${currentUser.usernameNorm}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen || !currentUser || isMinimized) return null;

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPassSubmitting || isPassLoading) return;
    setIsPassSubmitting(true);
    setPassError(null);
    setPassSuccess(null);

    try {
      if (newPass !== confirmNewPass) {
        setPassError('New passwords do not match.');
        return;
      }

      setIsPassLoading(true);
      const res = await onChangePassword(currentPass, newPass);
      setIsPassLoading(false);

      if (!res.success) {
        setPassError(res.error || 'Password change failed.');
      } else {
        setPassSuccess('✓ Password changed successfully.');
        setCurrentPass('');
        setNewPass('');
        setConfirmNewPass('');
      }
    } finally {
      setIsPassLoading(false);
      setIsPassSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    setShowConfirmDelete(false);
    const res = await onDeleteAccount();
    if (!res.success) {
      setModalNotice(res.error || 'Account deletion failed.');
    } else {
      setModalNotice('✓ Account deleted. All local data for this account has been removed.');
    }
  };

  return (
    <>
      <div
        ref={windowRef}
        id="admin-window"
        className="win95-window"
        style={{
          position: 'absolute',
          top: `${position.y}px`,
          left: `${position.x}px`,
          width: `${fitWidth}px`,
          maxWidth: `${maxWidth}px`,
          maxHeight: `${maxHeight}px`,
          zIndex,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto',
        }}
        onMouseDown={onFocus}
      >
        {/* Titlebar */}
        <div
          className="win95-titlebar"
          onMouseDown={(e) => {
            onFocus();
            handleMouseDown(e);
          }}
          style={{ cursor: 'move' }}
        >
          <div className="win95-titlebar-text">
            <span>{currentUser.avatar || '👤'}</span>
            <span>ExNihilo Control Panel — @{currentUser.usernameNorm}</span>
          </div>
          <WindowControls
            showMinimize={true}
            showMaximize={false}
            onMinimize={onMinimize}
            onClose={onClose}
          />
        </div>

        {/* Dialog Body */}
        <div style={{ padding: isMac ? '12px' : '8px' }}>
          {/* Header Banner */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: isMac ? '12px 16px' : '8px 12px',
              marginBottom: isMac ? '10px' : '8px',
              background: isMac
                ? 'linear-gradient(135deg, rgba(56, 189, 248, 0.18) 0%, rgba(99, 102, 241, 0.18) 100%)'
                : 'linear-gradient(90deg, #000080 0%, #1084d0 100%)',
              color: '#ffffff',
              border: isMac
                ? '1px solid rgba(255, 255, 255, 0.16)'
                : '2px inset #dfdfdf',
              borderRadius: isMac ? '12px' : '0',
              boxShadow: isMac
                ? '0 8px 20px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.2)'
                : undefined,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: isMac ? '12px' : '10px' }}>
              <div
                style={{
                  width: isMac ? '42px' : 'auto',
                  height: isMac ? '42px' : 'auto',
                  borderRadius: isMac ? '12px' : '0',
                  background: isMac ? 'rgba(255, 255, 255, 0.12)' : 'transparent',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: isMac ? '24px' : '26px',
                  border: isMac ? '1px solid rgba(255, 255, 255, 0.2)' : 'none',
                }}
              >
                {currentUser.avatar || '👤'}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: isMac ? '14px' : '13px', letterSpacing: isMac ? '-0.01em' : 'normal' }}>
                  {currentUser.displayName}
                </div>
                <div style={{ fontSize: '11px', color: isMac ? '#94a3b8' : '#dfdfdf' }}>
                  Member since {currentUser.joinDate} | Device Account
                </div>
              </div>
            </div>

            <div
              style={{
                background: isMac ? 'rgba(34, 197, 94, 0.2)' : '#008000',
                color: isMac ? '#4ade80' : '#ffffff',
                padding: isMac ? '4px 10px' : '3px 8px',
                fontSize: isMac ? '11px' : '11px',
                fontWeight: 600,
                border: isMac ? '1px solid rgba(74, 222, 128, 0.35)' : '1px outset #ffffff',
                borderRadius: isMac ? '10px' : '0',
              }}
            >
              {isMac ? 'Full & Unlocked' : '[ 100% FREE & UNLOCKED ]'}
            </div>
          </div>

          {/* Tabs */}
          <div
            className="win95-tabs"
            style={
              isMac
                ? {
                    display: 'flex',
                    gap: '4px',
                    background: 'rgba(0, 0, 0, 0.28)',
                    padding: '4px',
                    borderRadius: '10px',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    marginBottom: '10px',
                  }
                : undefined
            }
          >
            <div
              className={`win95-tab ${activeTab === 'account' ? 'active' : ''}`}
              style={
                isMac
                  ? {
                      flex: 1,
                      textAlign: 'center',
                      borderRadius: '8px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: activeTab === 'account' ? 600 : 400,
                      background: activeTab === 'account' ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
                      color: activeTab === 'account' ? '#ffffff' : '#94a3b8',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      border: activeTab === 'account' ? '1px solid rgba(255, 255, 255, 0.16)' : '1px solid transparent',
                      boxShadow: activeTab === 'account' ? '0 2px 8px rgba(0, 0, 0, 0.25)' : 'none',
                    }
                  : undefined
              }
              onClick={() => setActiveTab('account')}
            >
              👤 My Account
            </div>
            <div
              className={`win95-tab ${activeTab === 'usage' ? 'active' : ''}`}
              style={
                isMac
                  ? {
                      flex: 1,
                      textAlign: 'center',
                      borderRadius: '8px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: activeTab === 'usage' ? 600 : 400,
                      background: activeTab === 'usage' ? 'rgba(255, 255, 255, 0.14)' : 'transparent',
                      color: activeTab === 'usage' ? '#ffffff' : '#94a3b8',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      border: activeTab === 'usage' ? '1px solid rgba(255, 255, 255, 0.16)' : '1px solid transparent',
                      boxShadow: activeTab === 'usage' ? '0 2px 8px rgba(0, 0, 0, 0.25)' : 'none',
                    }
                  : undefined
              }
              onClick={() => setActiveTab('usage')}
            >
              📊 Usage
            </div>
            <div
              className={`win95-tab ${activeTab === 'logout' ? 'active' : ''}`}
              style={
                isMac
                  ? {
                      flex: 1,
                      textAlign: 'center',
                      borderRadius: '8px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: activeTab === 'logout' ? 600 : 400,
                      background: activeTab === 'logout' ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                      color: activeTab === 'logout' ? '#fca5a5' : '#94a3b8',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      border: activeTab === 'logout' ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid transparent',
                      boxShadow: activeTab === 'logout' ? '0 2px 8px rgba(239, 68, 68, 0.25)' : 'none',
                    }
                  : undefined
              }
              onClick={() => setActiveTab('logout')}
            >
              🚪 Log Out
            </div>
          </div>

          {/* Tab Content Area */}
          <div
            className="win95-inset"
            style={{
              padding: isMac ? '16px' : '14px',
              background: isDark ? 'transparent' : 'var(--w95-gray, #c0c0c0)',
              color: isDark ? '#f8fafc' : 'var(--w95-text-color, #000000)',
              minHeight: '320px',
              maxHeight: '440px',
              overflowY: 'auto',
            }}
          >
            {/* TAB 1: MY ACCOUNT */}
            {activeTab === 'account' && (
              <div>
                <div
                  style={{
                    border: isDark ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid #808080',
                    background: isDark ? 'rgba(255, 255, 255, 0.03)' : 'transparent',
                    borderRadius: isMac ? '12px' : '0',
                    padding: isMac ? '14px' : '12px',
                    marginBottom: '12px',
                  }}
                >
                  <div
                    style={{
                      fontSize: isMac ? '12px' : '11px',
                      fontWeight: 600,
                      color: isDark ? '#94a3b8' : 'inherit',
                      marginBottom: isMac ? '10px' : '4px',
                    }}
                  >
                    Account Profile Details
                  </div>

                  <table style={{ width: '100%', fontSize: '11px', borderCollapse: 'collapse', color: isDark ? '#cbd5e1' : 'inherit' }}>
                    <tbody>
                      <tr>
                        <td style={{ fontWeight: 'bold', width: '130px', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Avatar & Name:</td>
                        <td>{currentUser.avatar || '💻'} {currentUser.displayName}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Username:</td>
                        <td>@{currentUser.usernameNorm}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Contact Email:</td>
                        <td>
                          {currentUser.email}{' '}
                          <span
                            style={{
                              color: isDark ? '#fbbf24' : '#800000',
                              background: isDark ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
                              border: isDark ? '1px solid rgba(245, 158, 11, 0.3)' : 'none',
                              padding: isMac ? '2px 7px' : '0',
                              borderRadius: isMac ? '6px' : '0',
                              fontSize: '10px',
                              fontWeight: 600,
                            }}
                            title="Contact string stored locally — not identity verified"
                          >
                            ⚠️ unverified
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Member Since:</td>
                        <td>{currentUser.joinDate}</td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Access Level:</td>
                        <td>
                          <span
                            style={{
                              background: isDark ? 'rgba(34, 197, 94, 0.16)' : '#008000',
                              color: isDark ? '#4ade80' : '#fff',
                              border: isDark ? '1px solid rgba(74, 222, 128, 0.3)' : 'none',
                              padding: isMac ? '2px 8px' : '1px 6px',
                              borderRadius: isMac ? '9999px' : '0',
                              fontSize: '10px',
                              fontWeight: 600,
                            }}
                          >
                            ✓ 100% FREE &amp; FULLY UNLOCKED
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Detected Region:</td>
                        <td>
                          {region.flag} {region.countryName} <span style={{ color: isDark ? '#94a3b8' : '#666', fontSize: '10px' }}>(read-only)</span>
                        </td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Feature Access:</td>
                        <td>
                          <span style={{ color: isDark ? '#38bdf8' : '#000080', fontWeight: 'bold' }}>All Features &amp; Capabilities Unlocked</span>
                        </td>
                      </tr>
                      <tr>
                        <td style={{ fontWeight: 'bold', padding: '5px 0', color: isDark ? '#94a3b8' : 'inherit' }}>Session Activity:</td>
                        <td>
                          {sessionStats.queriesRun} queries | {sessionStats.rowsGenerated} rows | {elapsedText} duration
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Storage Privacy Disclaimer */}
                <div
                  style={{
                    background: isDark ? 'rgba(245, 158, 11, 0.08)' : '#ffffcc',
                    border: isDark ? '1px solid rgba(245, 158, 11, 0.22)' : '1px solid #c0c000',
                    borderRadius: isMac ? '10px' : '0',
                    color: isDark ? '#fde68a' : '#000000',
                    padding: isMac ? '10px 14px' : '8px',
                    marginBottom: '12px',
                    fontSize: isMac ? '11px' : '10px',
                    lineHeight: '1.4',
                  }}
                >
                  ⚠️ <strong>Local Storage Notice:</strong> Account data is stored locally in this browser's localStorage. Do not use on shared/public computers without deleting your account after use.
                </div>

                {/* Account Action Buttons */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    className="win95-button"
                    style={{
                      fontSize: '11px',
                      padding: isMac ? '6px 14px' : '5px 12px',
                      borderRadius: isMac ? '8px' : undefined,
                      background: isDark ? 'rgba(255, 255, 255, 0.06)' : undefined,
                      border: isDark ? '1px solid rgba(255, 255, 255, 0.12)' : undefined,
                      color: isDark ? '#f8fafc' : undefined,
                    }}
                    onClick={() => {
                      setShowChangePassword((prev) => !prev);
                      setPassError(null);
                      setPassSuccess(null);
                    }}
                  >
                    🔑 Change Password
                  </button>
                  <button
                    className="win95-button"
                    style={{
                      fontSize: '11px',
                      padding: isMac ? '6px 14px' : '5px 12px',
                      borderRadius: isMac ? '8px' : undefined,
                      background: isDark ? 'rgba(255, 255, 255, 0.06)' : undefined,
                      border: isDark ? '1px solid rgba(255, 255, 255, 0.12)' : undefined,
                      color: isDark ? '#f8fafc' : undefined,
                    }}
                    onClick={handleExportLogs}
                  >
                    📤 Export Live Logs (.json)
                  </button>
                  <button
                    className="win95-button"
                    style={{
                      fontSize: '11px',
                      padding: isMac ? '6px 14px' : '5px 12px',
                      borderRadius: isMac ? '8px' : undefined,
                      background: isDark ? 'rgba(255, 255, 255, 0.06)' : undefined,
                      border: isDark ? '1px solid rgba(255, 255, 255, 0.12)' : undefined,
                      color: isDark ? '#f8fafc' : undefined,
                    }}
                    onClick={handleGenerateReport}
                  >
                    📄 Session Report (.txt)
                  </button>
                  <button
                    className="win95-button"
                    style={{
                      fontSize: '11px',
                      padding: isMac ? '6px 14px' : '5px 12px',
                      color: isDark ? '#f87171' : '#800000',
                      background: isDark ? 'rgba(239, 68, 68, 0.12)' : undefined,
                      border: isDark ? '1px solid rgba(239, 68, 68, 0.3)' : undefined,
                      borderRadius: isMac ? '8px' : undefined,
                      fontWeight: 'bold',
                    }}
                    onClick={() => setShowConfirmDelete(true)}
                  >
                    🗑️ Delete Account
                  </button>
                </div>

                {/* Change Password Sub-Panel */}
                {showChangePassword && (
                  <div
                    className="win95-sunken"
                    style={{
                      marginTop: '12px',
                      padding: isMac ? '14px' : '10px',
                      background: isMac ? 'rgba(255, 255, 255, 0.04)' : '#dfdfdf',
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #808080',
                      borderRadius: isMac ? '10px' : '0',
                    }}
                  >
                    <div style={{ fontWeight: 'bold', fontSize: '11px', marginBottom: '8px', color: isMac ? '#f8fafc' : undefined }}>
                      🔑 Update Account Password
                    </div>

                    <form onSubmit={handleChangePasswordSubmit}>
                      <div style={{ marginBottom: '6px' }}>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: 'bold', color: isMac ? '#94a3b8' : undefined }}>
                          Current Password:
                        </label>
                        <input
                          type="password"
                          maxLength={128}
                          value={currentPass}
                          onChange={(e) => setCurrentPass(e.target.value)}
                          className="win95-sunken"
                          style={{
                            width: '100%',
                            padding: isMac ? '6px 10px' : '2px 4px',
                            fontSize: '11px',
                            boxSizing: 'border-box',
                            background: isMac ? 'rgba(0, 0, 0, 0.35)' : undefined,
                            color: isMac ? '#f8fafc' : undefined,
                            border: isMac ? '1px solid rgba(255, 255, 255, 0.15)' : undefined,
                            borderRadius: isMac ? '6px' : undefined,
                          }}
                        />
                      </div>

                      <div style={{ marginBottom: '6px' }}>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: 'bold', color: isMac ? '#94a3b8' : undefined }}>
                          New Password (≥10 chars, mixed case, number, symbol):
                        </label>
                        <input
                          type="password"
                          maxLength={128}
                          value={newPass}
                          onChange={(e) => setNewPass(e.target.value)}
                          className="win95-sunken"
                          style={{
                            width: '100%',
                            padding: isMac ? '6px 10px' : '2px 4px',
                            fontSize: '11px',
                            boxSizing: 'border-box',
                            background: isMac ? 'rgba(0, 0, 0, 0.35)' : undefined,
                            color: isMac ? '#f8fafc' : undefined,
                            border: isMac ? '1px solid rgba(255, 255, 255, 0.15)' : undefined,
                            borderRadius: isMac ? '6px' : undefined,
                          }}
                        />
                      </div>

                      <div style={{ marginBottom: '8px' }}>
                        <label style={{ display: 'block', fontSize: '10px', fontWeight: 'bold', color: isMac ? '#94a3b8' : undefined }}>
                          Confirm New Password:
                        </label>
                        <input
                          type="password"
                          maxLength={128}
                          value={confirmNewPass}
                          onChange={(e) => setConfirmNewPass(e.target.value)}
                          className="win95-sunken"
                          style={{
                            width: '100%',
                            padding: isMac ? '6px 10px' : '2px 4px',
                            fontSize: '11px',
                            boxSizing: 'border-box',
                            background: isMac ? 'rgba(0, 0, 0, 0.35)' : undefined,
                            color: isMac ? '#f8fafc' : undefined,
                            border: isMac ? '1px solid rgba(255, 255, 255, 0.15)' : undefined,
                            borderRadius: isMac ? '6px' : undefined,
                          }}
                        />
                      </div>

                      {passError && (
                        <div style={{ color: isMac ? '#f87171' : '#990000', fontSize: '10px', marginBottom: '6px' }}>
                          ⛔ {passError}
                        </div>
                      )}
                      {passSuccess && (
                        <div style={{ color: isMac ? '#4ade80' : '#006600', fontSize: '10px', marginBottom: '6px', fontWeight: 'bold' }}>
                          {passSuccess}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="submit"
                          className="win95-button"
                          style={{ borderRadius: isMac ? '6px' : undefined }}
                          disabled={isPassSubmitting || isPassLoading}
                        >
                          {isPassLoading ? 'Updating...' : 'Update Password'}
                        </button>
                        <button
                          type="button"
                          className="win95-button"
                          style={{ borderRadius: isMac ? '6px' : undefined }}
                          onClick={() => setShowChangePassword(false)}
                        >
                          Close
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: REAL-TIME LIVE USAGE STATISTICS DASHBOARD */}
            {activeTab === 'usage' && (
              <div>
                <div style={{ fontWeight: 'bold', fontSize: '12px', marginBottom: '8px', color: isMac ? '#38bdf8' : '#000080', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>📈 Live Session Analytics Monitor</span>
                  <span style={{ fontSize: '10px', fontWeight: 'normal', color: isMac ? '#94a3b8' : '#555' }}>Active Session: {elapsedText} duration</span>
                </div>

                {/* Real Live Session Summary Metric Badges */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '6px', marginBottom: '10px' }}>
                  <div
                    className="win95-sunken"
                    style={{
                      padding: '6px',
                      background: isMac ? 'rgba(255, 255, 255, 0.04)' : '#ffffff',
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                      borderRadius: isMac ? '8px' : '0',
                      fontSize: '10px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ color: isMac ? '#94a3b8' : '#555', fontSize: '9px' }}>Total Queries</div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: isMac ? '#38bdf8' : '#000080', margin: '2px 0' }}>{liveQueriesCount}</div>
                    <div style={{ fontSize: '8px', color: isMac ? '#64748b' : '#888' }}>Executed</div>
                  </div>
                  <div
                    className="win95-sunken"
                    style={{
                      padding: '6px',
                      background: isMac ? 'rgba(255, 255, 255, 0.04)' : '#ffffff',
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                      borderRadius: isMac ? '8px' : '0',
                      fontSize: '10px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ color: isMac ? '#94a3b8' : '#555', fontSize: '9px' }}>Rows Produced</div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: isMac ? '#4ade80' : '#008000', margin: '2px 0' }}>{liveRowsCount}</div>
                    <div style={{ fontSize: '8px', color: isMac ? '#64748b' : '#888' }}>Synthetic Rows</div>
                  </div>
                  <div
                    className="win95-sunken"
                    style={{
                      padding: '6px',
                      background: isMac ? 'rgba(255, 255, 255, 0.04)' : '#ffffff',
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                      borderRadius: isMac ? '8px' : '0',
                      fontSize: '10px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ color: isMac ? '#94a3b8' : '#555', fontSize: '9px' }}>Memory Footprint</div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: isMac ? '#2dd4bf' : '#008080', margin: '2px 0' }}>{liveDataKb} KB</div>
                    <div style={{ fontSize: '8px', color: isMac ? '#64748b' : '#888' }}>In-Memory WASM</div>
                  </div>
                  <div
                    className="win95-sunken"
                    style={{
                      padding: '6px',
                      background: isMac ? 'rgba(255, 255, 255, 0.04)' : '#ffffff',
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                      borderRadius: isMac ? '8px' : '0',
                      fontSize: '10px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ color: isMac ? '#94a3b8' : '#555', fontSize: '9px' }}>Avg Execution</div>
                    <div style={{ fontSize: '15px', fontWeight: 'bold', color: isMac ? '#c084fc' : '#800080', margin: '2px 0' }}>{avgLatencyMs} ms</div>
                    <div style={{ fontSize: '8px', color: isMac ? '#64748b' : '#888' }}>Engine Latency</div>
                  </div>
                </div>

                {/* 2x2 Grid of Live Dynamic Real-Time Analytics Charts */}
                {sessionStats.queryHistory.length === 0 ? (
                  <div
                    style={{
                      background: isMac ? 'rgba(56, 189, 248, 0.08)' : '#ffffcc',
                      border: isMac ? '1px solid rgba(56, 189, 248, 0.22)' : '1px solid #c0c000',
                      borderRadius: isMac ? '10px' : '0',
                      color: isMac ? '#e2e8f0' : undefined,
                      padding: '12px',
                      fontSize: '11px',
                      lineHeight: '1.5',
                      marginBottom: '12px',
                      textAlign: 'center',
                    }}
                  >
                    ℹ️ <strong>Live Session Analytics Empty</strong>
                    <br />
                    No SQL queries have been executed in this browser session yet.
                    <br />
                    <span style={{ color: isMac ? '#94a3b8' : '#555', fontSize: '10px' }}>
                      Run queries in <strong>ExNihilo SQL IDE</strong> to record live execution latency curves, row generation counts, and data memory footprint.
                    </span>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
                    {/* Live Chart 1: Real Execution Latency (ms) per Query */}
                    <div
                      className="win95-sunken"
                      style={{
                        background: isMac ? 'rgba(15, 23, 42, 0.65)' : '#ffffff',
                        border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                        borderRadius: isMac ? '8px' : '0',
                        padding: '6px',
                      }}
                    >
                      <div style={{ fontSize: '10px', fontWeight: 'bold', textAlign: 'center', marginBottom: '4px', color: isMac ? '#38bdf8' : '#000080' }}>
                        Live Query Latency (ms)
                      </div>
                      {(() => {
                        const history = [...sessionStats.queryHistory].reverse();
                        const maxLat = Math.max(...history.map((q) => q.timeMs), 10);
                        return (
                          <svg width="100%" height="90" viewBox="0 0 240 90">
                            <line x1="25" y1="10" x2="230" y2="10" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="40" x2="230" y2="40" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="70" x2="230" y2="70" stroke={isMac ? 'rgba(255, 255, 255, 0.2)' : '#888'} strokeWidth="1" />
                            <text x="2" y="14" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{maxLat}ms</text>
                            <text x="2" y="44" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{Math.round(maxLat / 2)}ms</text>
                            <text x="18" y="74" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>0</text>
                            {history.map((q, idx) => {
                              const barH = Math.max(4, Math.round((q.timeMs / maxLat) * 55));
                              return (
                                <g key={idx}>
                                  <rect
                                    x={35 + idx * 18}
                                    y={70 - barH}
                                    width="12"
                                    height={barH}
                                    fill={isMac ? '#38bdf8' : '#0000aa'}
                                    stroke={isMac ? 'rgba(255, 255, 255, 0.2)' : '#000'}
                                    strokeWidth="0.5"
                                    rx={isMac ? 2 : 0}
                                  >
                                    <title>{`Query #${idx + 1}: ${q.timeMs}ms - ${q.sql}`}</title>
                                  </rect>
                                  <text x={41 + idx * 18} y="82" font-size="6" fill={isMac ? '#94a3b8' : '#333'} text-anchor="middle">
                                    #{idx + 1}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        );
                      })()}
                    </div>

                    {/* Live Chart 2: Real Rows Produced per Query */}
                    <div
                      className="win95-sunken"
                      style={{
                        background: isMac ? 'rgba(15, 23, 42, 0.65)' : '#ffffff',
                        border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                        borderRadius: isMac ? '8px' : '0',
                        padding: '6px',
                      }}
                    >
                      <div style={{ fontSize: '10px', fontWeight: 'bold', textAlign: 'center', marginBottom: '4px', color: isMac ? '#34d399' : '#000080' }}>
                        Live Rows Generated per Query
                      </div>
                      {(() => {
                        const history = [...sessionStats.queryHistory].reverse();
                        const maxRows = Math.max(...history.map((q) => q.rowCount || 1), 5);
                        return (
                          <svg width="100%" height="90" viewBox="0 0 240 90">
                            <line x1="25" y1="10" x2="230" y2="10" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="40" x2="230" y2="40" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="70" x2="230" y2="70" stroke={isMac ? 'rgba(255, 255, 255, 0.2)' : '#888'} strokeWidth="1" />
                            <text x="2" y="14" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{maxRows}</text>
                            <text x="2" y="44" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{Math.round(maxRows / 2)}</text>
                            <text x="18" y="74" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>0</text>
                            {history.map((q, idx) => {
                              const rCount = q.rowCount || 0;
                              const barH = Math.max(4, Math.round((rCount / maxRows) * 55));
                              return (
                                <g key={idx}>
                                  <rect
                                    x={35 + idx * 18}
                                    y={70 - barH}
                                    width="12"
                                    height={barH}
                                    fill={isMac ? '#34d399' : '#009999'}
                                    stroke={isMac ? 'rgba(255, 255, 255, 0.2)' : '#000'}
                                    strokeWidth="0.5"
                                    rx={isMac ? 2 : 0}
                                  >
                                    <title>{`Query #${idx + 1}: ${rCount} rows - ${q.sql}`}</title>
                                  </rect>
                                  <text x={41 + idx * 18} y="82" font-size="6" fill={isMac ? '#94a3b8' : '#333'} text-anchor="middle">
                                    #{idx + 1}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        );
                      })()}
                    </div>

                    {/* Live Chart 3: Real Cumulative Memory Growth (KB) */}
                    <div
                      className="win95-sunken"
                      style={{
                        background: isMac ? 'rgba(15, 23, 42, 0.65)' : '#ffffff',
                        border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                        borderRadius: isMac ? '8px' : '0',
                        padding: '6px',
                      }}
                    >
                      <div style={{ fontSize: '10px', fontWeight: 'bold', textAlign: 'center', marginBottom: '4px', color: isMac ? '#c084fc' : '#000080' }}>
                        Data Memory Growth (KB)
                      </div>
                      {(() => {
                        const history = [...sessionStats.queryHistory].reverse();
                        let cum = 0;
                        const cumData = history.map((q) => {
                          cum += (q.rowCount || 0) * 0.28;
                          return Number(cum.toFixed(1));
                        });
                        const maxCum = Math.max(...cumData, 1);

                        return (
                          <svg width="100%" height="90" viewBox="0 0 240 90">
                            <line x1="25" y1="10" x2="230" y2="10" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="40" x2="230" y2="40" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="70" x2="230" y2="70" stroke={isMac ? 'rgba(255, 255, 255, 0.2)' : '#888'} strokeWidth="1" />
                            <text x="2" y="14" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{maxCum.toFixed(0)}KB</text>
                            <text x="2" y="44" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{(maxCum / 2).toFixed(0)}KB</text>
                            <text x="18" y="74" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>0</text>
                            {cumData.map((val, idx) => {
                              const barH = Math.max(4, Math.round((val / maxCum) * 55));
                              return (
                                <g key={idx}>
                                  <rect
                                    x={35 + idx * 18}
                                    y={70 - barH}
                                    width="12"
                                    height={barH}
                                    fill={isMac ? '#c084fc' : '#800080'}
                                    rx={isMac ? 2 : 0}
                                  />
                                  <text x={41 + idx * 18} y="82" font-size="6" fill={isMac ? '#94a3b8' : '#333'} text-anchor="middle">
                                    #{idx + 1}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        );
                      })()}
                    </div>

                    {/* Live Chart 4: Live Latency Trend Polyline */}
                    <div
                      className="win95-sunken"
                      style={{
                        background: isMac ? 'rgba(15, 23, 42, 0.65)' : '#ffffff',
                        border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                        borderRadius: isMac ? '8px' : '0',
                        padding: '6px',
                      }}
                    >
                      <div style={{ fontSize: '10px', fontWeight: 'bold', textAlign: 'center', marginBottom: '4px', color: isMac ? '#38bdf8' : '#000080' }}>
                        Execution Latency Trend Curve (ms)
                      </div>
                      {(() => {
                        const history = [...sessionStats.queryHistory].reverse();
                        const maxLat = Math.max(...history.map((q) => q.timeMs), 10);

                        const points = history
                          .map((q, idx) => {
                            const x = 35 + idx * 18;
                            const y = 70 - Math.max(4, Math.round((q.timeMs / maxLat) * 55));
                            return `${x},${y}`;
                          })
                          .join(' ');

                        return (
                          <svg width="100%" height="90" viewBox="0 0 240 90">
                            <line x1="25" y1="10" x2="230" y2="10" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="40" x2="230" y2="40" stroke={isMac ? 'rgba(255, 255, 255, 0.08)' : '#eee'} strokeWidth="1" />
                            <line x1="25" y1="70" x2="230" y2="70" stroke={isMac ? 'rgba(255, 255, 255, 0.2)' : '#888'} strokeWidth="1" />
                            <text x="2" y="14" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{maxLat}ms</text>
                            <text x="2" y="44" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>{Math.round(maxLat / 2)}ms</text>
                            <text x="18" y="74" font-size="8" fill={isMac ? '#94a3b8' : '#555'}>0</text>
                            {points.length > 0 && (
                              <polyline points={points} fill="none" stroke={isMac ? '#38bdf8' : '#0000aa'} strokeWidth="2" />
                            )}
                            {history.map((q, idx) => {
                              const x = 35 + idx * 18;
                              const y = 70 - Math.max(4, Math.round((q.timeMs / maxLat) * 55));
                              return (
                                <g key={idx}>
                                  <circle
                                    cx={x}
                                    cy={y}
                                    r="3"
                                    fill={isMac ? '#0f172a' : '#ffffff'}
                                    stroke={isMac ? '#38bdf8' : '#0000aa'}
                                    strokeWidth="1.5"
                                  />
                                  <text x={x} y="82" font-size="6" fill={isMac ? '#94a3b8' : '#333'} text-anchor="middle">
                                    #{idx + 1}
                                  </text>
                                </g>
                              );
                            })}
                          </svg>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* Dashboard Action Controls with Real Export / Report Functionality */}
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginBottom: '12px', flexWrap: 'wrap' }}>
                  <button
                    className="win95-button"
                    style={{ fontSize: '11px', padding: '4px 12px', borderRadius: isMac ? '8px' : undefined }}
                    onClick={() =>
                      setModalNotice(
                        `Active Session History: ${sessionStats.queryHistory.length} query records logged in memory.`
                      )
                    }
                  >
                    📅 View Session Logs ({sessionStats.queryHistory.length})
                  </button>
                  <button
                    className="win95-button"
                    style={{ fontSize: '11px', padding: '4px 12px', borderRadius: isMac ? '8px' : undefined }}
                    onClick={handleExportLogs}
                  >
                    📤 Export Logs (.json)
                  </button>
                  <button
                    className="win95-button"
                    style={{ fontSize: '11px', padding: '4px 12px', borderRadius: isMac ? '8px' : undefined }}
                    onClick={handleGenerateReport}
                  >
                    📄 Generate Report (.txt)
                  </button>
                </div>

                <div style={{ fontSize: '11px', fontWeight: 'bold', marginBottom: '4px', color: isMac ? '#94a3b8' : undefined }}>
                  Recent Queries (Last 10):
                </div>

                <div
                  className="win95-sunken"
                  style={{
                    background: isMac ? 'rgba(0, 0, 0, 0.35)' : '#ffffff',
                    color: isMac ? '#f8fafc' : undefined,
                    border: isMac ? '1px solid rgba(255, 255, 255, 0.08)' : undefined,
                    borderRadius: isMac ? '8px' : '0',
                    padding: '6px',
                    height: '100px',
                    overflowY: 'auto',
                    fontFamily: 'monospace',
                    fontSize: '10px',
                    marginBottom: '10px',
                  }}
                >
                  {sessionStats.queryHistory.length === 0 ? (
                    <div style={{ color: isMac ? '#64748b' : '#808080', fontStyle: 'italic' }}>No queries executed yet this session.</div>
                  ) : (
                    sessionStats.queryHistory.map((q, idx) => (
                      <div key={idx} style={{ marginBottom: '4px', borderBottom: isMac ? '1px solid rgba(255, 255, 255, 0.06)' : '1px solid #eee', paddingBottom: '2px' }}>
                        <span style={{ color: isMac ? '#38bdf8' : '#000080' }}>[{q.timestamp}]</span>{' '}
                        <span>{q.sql}</span>{' '}
                        <span style={{ color: isMac ? '#4ade80' : '#008000' }}>({q.timeMs}ms)</span>
                      </div>
                    ))
                  )}
                </div>

                <button
                  className="win95-button"
                  style={{ borderRadius: isMac ? '8px' : undefined, fontSize: '11px', padding: '4px 10px' }}
                  onClick={onClearHistory}
                >
                  🗑️ Clear Session History
                </button>
              </div>
            )}

            {/* TAB 3: LOG OUT */}
            {activeTab === 'logout' && (
              <div style={{ textAlign: 'center', padding: isMac ? '28px 16px' : '16px 8px' }}>
                <span style={{ fontSize: '42px', display: 'block', marginBottom: '12px' }}>🚪</span>
                <div style={{ fontSize: '15px', fontWeight: 'bold', marginBottom: '12px', color: isDark ? '#f8fafc' : undefined }}>
                  Log Out of @{currentUser.usernameNorm}?
                </div>

                <div
                  style={{
                    background: isDark ? 'rgba(255, 255, 255, 0.04)' : '#dfdfdf',
                    border: isDark ? '1px solid rgba(255, 255, 255, 0.1)' : '1px solid #808080',
                    borderRadius: isMac ? '12px' : '0',
                    color: isDark ? '#e2e8f0' : '#000000',
                    padding: isMac ? '16px 20px' : '10px',
                    fontSize: isMac ? '12px' : '11px',
                    lineHeight: '1.7',
                    textAlign: 'left',
                    marginBottom: '20px',
                    boxShadow: isMac ? '0 4px 16px rgba(0, 0, 0, 0.25)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span style={{ color: '#38bdf8' }}>•</span>
                    <span>Your account remains saved on this browser/device.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                    <span style={{ color: '#38bdf8' }}>•</span>
                    <span>You can log back in from this browser at any time.</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ color: '#fbbf24' }}>•</span>
                    <span>Note: Accounts are stored locally and are not synced across devices.</span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '14px', justifyContent: 'center' }}>
                  <button
                    className="win95-button"
                    style={{
                      fontWeight: 600,
                      minWidth: '130px',
                      color: '#ffffff',
                      background: isMac ? 'linear-gradient(180deg, #ef4444 0%, #dc2626 100%)' : '#cc0000',
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.2)' : '2px outset #ffffff',
                      borderRadius: isMac ? '8px' : undefined,
                      boxShadow: isMac ? '0 4px 14px rgba(239, 68, 68, 0.4)' : undefined,
                      padding: isMac ? '7px 16px' : '4px 12px',
                      fontSize: '12px',
                    }}
                    onClick={onLogout}
                  >
                    🚪 Yes, Log Out
                  </button>
                  <button
                    className="win95-button"
                    style={{
                      minWidth: '130px',
                      borderRadius: isMac ? '8px' : undefined,
                      padding: isMac ? '7px 16px' : '4px 12px',
                      fontSize: '12px',
                      background: isMac ? 'rgba(255, 255, 255, 0.08)' : undefined,
                      color: isMac ? '#f8fafc' : undefined,
                      border: isMac ? '1px solid rgba(255, 255, 255, 0.15)' : undefined,
                    }}
                    onClick={() => setActiveTab('account')}
                  >
                    ← Stay Logged In
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Footer Status Bar */}
          {isDark ? (
            <div
              style={{
                marginTop: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-around',
                fontSize: '11px',
                color: '#94a3b8',
                padding: '7px 14px',
                background: 'rgba(0, 0, 0, 0.28)',
                borderRadius: isMac ? '10px' : '0',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <span>🔒 Security: PBKDF2 (600k iter)</span>
              <span style={{ opacity: 0.3 }}>•</span>
              <span>⚡ Token: Active (24h TTL)</span>
              <span style={{ opacity: 0.3 }}>•</span>
              <span>✨ Access: Full &amp; Free (Unlocked)</span>
            </div>
          ) : (
            <div
              style={{
                marginTop: '8px',
                display: 'flex',
                gap: '6px',
                fontSize: '11px',
              }}
            >
              <div
                className="win95-sunken"
                style={{
                  flex: 1,
                  padding: '2px 6px',
                  background: 'var(--w95-sunken-bg, #c0c0c0)',
                  color: 'var(--w95-text-color, #000000)',
                }}
              >
                🔒 Security: PBKDF2 (600k iter)
              </div>
              <div
                className="win95-sunken"
                style={{
                  flex: 1,
                  padding: '2px 6px',
                  background: 'var(--w95-sunken-bg, #c0c0c0)',
                  color: 'var(--w95-text-color, #000000)',
                }}
              >
                ⚡ Token: Active (24h TTL)
              </div>
              <div
                className="win95-sunken"
                style={{
                  flex: 1,
                  padding: '2px 6px',
                  background: 'var(--w95-sunken-bg, #c0c0c0)',
                  color: 'var(--w95-text-color, #000000)',
                }}
              >
                ✨ Access: Full &amp; Free (Unlocked)
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Delete Account */}
      {showConfirmDelete && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            backdropFilter: isMac ? 'blur(8px)' : undefined,
            WebkitBackdropFilter: isMac ? 'blur(8px)' : undefined,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: zIndex + 60,
          }}
        >
          <div className="win95-window" style={{ width: '380px', boxShadow: '4px 4px 10px rgba(0,0,0,0.5)' }}>
            <div
              className="win95-titlebar"
              style={{
                background: isMac
                  ? 'linear-gradient(180deg, rgba(239, 68, 68, 0.3) 0%, rgba(220, 38, 38, 0.2) 100%)'
                  : '#800000',
              }}
            >
              <div className="win95-titlebar-text">
                <AlertHexIcon size={13} color="#fde047" />
                <span>Confirm Account Deletion</span>
              </div>
            </div>

            <div style={{ padding: '16px', fontSize: '11px', lineHeight: '1.4', color: isMac ? '#cbd5e1' : undefined }}>
              Are you sure you want to permanently delete account <strong>@{currentUser.usernameNorm}</strong> from this device?
              <br /><br />
              This will remove all local credentials and session tokens. <strong>This action cannot be undone.</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', padding: '0 16px 12px 16px' }}>
              <button
                className="win95-button"
                style={{
                  color: isMac ? '#ffffff' : '#800000',
                  background: isMac ? 'linear-gradient(180deg, #ef4444 0%, #dc2626 100%)' : undefined,
                  border: isMac ? '1px solid rgba(255, 255, 255, 0.2)' : undefined,
                  borderRadius: isMac ? '8px' : undefined,
                  boxShadow: isMac ? '0 4px 12px rgba(239, 68, 68, 0.35)' : undefined,
                  padding: isMac ? '6px 14px' : undefined,
                  fontWeight: 'bold',
                }}
                onClick={handleDeleteConfirm}
              >
                Yes, Delete Account
              </button>
              <button
                className="win95-button"
                style={{
                  borderRadius: isMac ? '8px' : undefined,
                  padding: isMac ? '6px 14px' : undefined,
                }}
                onClick={() => setShowConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* General Information Modal Notice */}
      {modalNotice && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.4)',
            backdropFilter: isMac ? 'blur(8px)' : undefined,
            WebkitBackdropFilter: isMac ? 'blur(8px)' : undefined,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: zIndex + 70,
          }}
        >
          <div className="win95-window" style={{ width: '340px' }}>
            <div className="win95-titlebar">
              <div className="win95-titlebar-text">
                <VerifiedSealIcon size={13} color="#93c5fd" />
                <span>Notice</span>
              </div>
            </div>

            <div style={{ padding: '16px', fontSize: '11px', lineHeight: '1.4', color: isMac ? '#cbd5e1' : undefined }}>
              {modalNotice}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: '12px' }}>
              <button
                className="win95-button"
                style={{ minWidth: '80px', fontWeight: 'bold', borderRadius: isMac ? '8px' : undefined, padding: isMac ? '6px 16px' : undefined }}
                onClick={() => setModalNotice(null)}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
