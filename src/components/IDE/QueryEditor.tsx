/**
 * QueryEditor.tsx — CodeMirror 6 SQL Editor with Windows 95 styling
 * Features:
 *  - Selection-aware execution (executes selected query if highlighted)
 *  - Strings in quotes -> Distinct Green (#008800)
 *  - Numbers & numerical comparisons -> Distinct Purple (#800080)
 *  - Comparison operators (=, >, <, >=, <=, !=) -> Bold Crimson (#b00020)
 *  - SQL Keywords -> Classic Navy Blue (#000080)
 *  - Functions & Aggregates -> Deep Blue-Teal (#005a9c)
 */

import React, { useEffect, useRef, useState } from 'react';
import { EditorState, StateEffect, StateField, Compartment } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLineGutter, highlightActiveLine, Decoration, DecorationSet } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { sql, MySQL, PostgreSQL, SQLite, MSSQL } from '@codemirror/lang-sql';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { autocompletion } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { useTheme } from '../../hooks/useTheme';
import { createSqlCompletionSource } from './sqlAutocomplete';
import { extractStatementUnderCursor } from '../../utils/sqlStatementExtractor';
import { DialectBadgeMark, RunTriangleIcon } from '../Brand/ExIcons';

export interface SqlErrorLocation {
  line: number;
  col?: number;
  message: string;
}

export interface StudioSyntaxColors {
  keyword: string;
  fn: string;
  string: string;
  number: string;
  operator: string;
  comment: string;
}

interface QueryEditorProps {
  value:              string;
  onChange:           (value: string) => void;
  onRun:              (queryToRun?: string) => void;
  dialect:            string;
  onSelectionChange?: (hasSelection: boolean, selectedText: string) => void;
  onCursorChange?:    (line: number, col: number) => void;
  schemaTables?:      Record<string, string[]>;
  errorLocation?:     SqlErrorLocation | null;
  wrapLines?:         boolean;
  studioTheme?:       'dark' | 'light';
  syntaxColors?:      StudioSyntaxColors;
  fontSize?:          number;
  focusDimmer?:       boolean;
  onFormat?:          () => void;
  jumpTarget?:        { line: number; col: number; nonce: number } | null;
}

function buildDynamicHighlightStyle(c: StudioSyntaxColors) {
  return HighlightStyle.define([
    { tag: [tags.string, tags.special(tags.string), tags.character], color: c.string },
    { tag: [tags.number, tags.integer, tags.float], color: c.number },
    { tag: [tags.compareOperator, tags.arithmeticOperator, tags.logicOperator, tags.operator], color: c.operator },
    { tag: [tags.keyword, tags.definitionKeyword, tags.controlKeyword, tags.modifier], color: c.keyword, fontWeight: '500' },
    { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.standard(tags.name)], color: c.fn },
    { tag: [tags.comment, tags.lineComment, tags.blockComment], color: c.comment, fontStyle: 'italic' },
  ]);
}

// Custom Windows 95 IDE Syntax Theme
const win95SqlHighlightStyle = HighlightStyle.define([
  // 1. Strings enclosed in single or double quotes -> Vibrant Green
  {
    tag: [tags.string, tags.special(tags.string), tags.character],
    color: '#008800',
    fontWeight: '500',
  },

  // 2. Numbers, Integers, Decimals (for numeric comparison/values) -> Distinct Purple
  {
    tag: [tags.number, tags.integer, tags.float],
    color: '#800080',
    fontWeight: 'bold',
  },

  // 3. Comparison & Logical Operators (=, >, <, >=, <=, !=, LIKE, IN, AND, OR) -> Bold Crimson
  {
    tag: [tags.compareOperator, tags.arithmeticOperator, tags.logicOperator],
    color: '#b00020',
    fontWeight: 'bold',
  },

  // 4. SQL Keywords (SELECT, FROM, WHERE, JOIN, ON, GROUP BY, ORDER BY, etc.) -> Classic Bold Navy
  {
    tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword],
    color: '#000080',
    fontWeight: 'bold',
  },

  // 5. Functions & Aggregates (AVG, COUNT, SUM, MAX, MIN, etc.) -> Deep Blue-Teal
  {
    tag: [tags.function(tags.variableName), tags.standard(tags.variableName)],
    color: '#005a9c',
    fontWeight: 'bold',
  },

  // 6. Data Types (VARCHAR, INT, DATE, NUMERIC, etc.) -> Bold Navy
  {
    tag: tags.typeName,
    color: '#000080',
    fontWeight: 'bold',
  },

  // 7. Comments (-- or /* ... */) -> Muted Grey-Green Italic
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: '#6a737d',
    fontStyle: 'italic',
  },

  // 8. Punctuation, commas, semicolons, brackets
  {
    tag: [tags.punctuation, tags.bracket],
    color: '#24292e',
  },
]);

// Modern Electric Neon SQL Syntax Theme (for macOS Modern Glass & Dark Themes)
const macModernNeonHighlightStyle = HighlightStyle.define([
  // 1. Strings -> Vibrant Neon Mint / Lime Green
  {
    tag: [tags.string, tags.special(tags.string), tags.character],
    color: '#34d399',
    fontWeight: '500',
  },

  // 2. Numbers & Numerical Literals -> Bright Electric Gold / Amber
  {
    tag: [tags.number, tags.integer, tags.float],
    color: '#facc15',
    fontWeight: 'bold',
  },

  // 3. Comparison & Logical Operators (=, >, <, >=, <=, !=, LIKE, IN, AND, OR) -> Electric Neon Coral / Pink
  {
    tag: [tags.compareOperator, tags.arithmeticOperator, tags.logicOperator],
    color: '#fb7185',
    fontWeight: 'bold',
  },

  // 4. SQL Keywords (SELECT, FROM, WHERE, JOIN, ON, GROUP BY, ORDER BY, etc.) -> Electric Neon Cyan
  {
    tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword],
    color: '#00f0ff',
    fontWeight: 'bold',
  },

  // 5. Functions & Aggregates (AVG, COUNT, SUM, MAX, MIN, COALESCE) -> Electric Neon Violet / Lavender
  {
    tag: [tags.function(tags.variableName), tags.standard(tags.variableName)],
    color: '#c084fc',
    fontWeight: 'bold',
  },

  // 6. Data Types (VARCHAR, INT, DATE, NUMERIC) -> Bright Neon Sky Blue
  {
    tag: tags.typeName,
    color: '#38bdf8',
    fontWeight: 'bold',
  },

  // 7. Comments -> High-Contrast Clean Slate (Clearly readable on dark glass)
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: '#94a3b8',
    fontStyle: 'italic',
  },

  // 8. Punctuation, commas, semicolons, brackets -> Light Ice White
  {
    tag: [tags.punctuation, tags.bracket],
    color: '#f1f5f9',
  },

  // 9. Column Identifiers & Table Names -> Crisp Snow White
  {
    tag: [tags.variableName, tags.propertyName],
    color: '#f8fafc',
  },
]);

// Calm Neutral Dark SQL Syntax Theme (ExNihilo SQL Studio Option A)
const studioDarkHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword], color: '#7aa2f7', fontWeight: '500' },
  { tag: [tags.function(tags.variableName), tags.standard(tags.variableName)], color: '#67e8f9', fontWeight: '500' },
  { tag: [tags.string, tags.special(tags.string), tags.character], color: '#86efac', fontWeight: '400' },
  { tag: [tags.number, tags.integer, tags.float], color: '#fcd34d', fontWeight: '400' },
  { tag: [tags.compareOperator, tags.arithmeticOperator, tags.logicOperator], color: '#94a3b8' },
  { tag: tags.typeName, color: '#93c5fd', fontWeight: '500' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#64748b', fontStyle: 'italic' },
  { tag: [tags.punctuation, tags.bracket], color: '#94a3b8' },
  { tag: [tags.variableName, tags.propertyName], color: '#e5e7eb' },
]);

// Clean Light Precision SQL Syntax Theme (ExNihilo SQL Studio Option B)
const studioLightHighlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword], color: '#2563eb', fontWeight: '500' },
  { tag: [tags.function(tags.variableName), tags.standard(tags.variableName)], color: '#7c3aed', fontWeight: '500' },
  { tag: [tags.string, tags.special(tags.string), tags.character], color: '#059669', fontWeight: '400' },
  { tag: [tags.number, tags.integer, tags.float], color: '#b45309', fontWeight: '400' },
  { tag: [tags.compareOperator, tags.arithmeticOperator, tags.logicOperator], color: '#475569' },
  { tag: tags.typeName, color: '#1d4ed8', fontWeight: '500' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#9ca3af', fontStyle: 'italic' },
  { tag: [tags.punctuation, tags.bracket], color: '#64748b' },
  { tag: [tags.variableName, tags.propertyName], color: '#1f2937' },
]);

// Custom StateEffect & StateField for rendering inline SQL error squiggles
const setErrorDecorationEffect = StateEffect.define<SqlErrorLocation | null>();

/** Clamps an error highlight mark strictly inside [0, docLength] with from < to. */
export function clampErrorMarkRange(
  docLength: number,
  lineFrom: number,
  lineTo: number,
  col: number
): { from: number; to: number } | null {
  if (docLength <= 0) return null;
  const safeLineFrom = Math.max(0, Math.min(docLength, lineFrom));
  const safeLineTo = Math.max(safeLineFrom, Math.min(docLength, lineTo));
  const safeCol = Number.isFinite(col) ? Math.max(1, Math.floor(col)) : 1;
  const from = Math.min(safeLineTo, safeLineFrom + safeCol - 1);
  const to = Math.min(safeLineTo, Math.max(from + 1, safeLineTo));
  if (from < to) return { from, to };
  // Parser reports EOF col (e.g. "a" at col 2, "SELECT * FROM " at col 15) — highlight the line safely.
  if (safeLineFrom < safeLineTo) return { from: safeLineFrom, to: safeLineTo };
  return null;
}

const errorDecorationField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    decorations = decorations.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setErrorDecorationEffect)) {
        if (!e.value || e.value.line <= 0) {
          return Decoration.none;
        }
        const { line: lineNum, col = 1, message } = e.value;
        const doc = tr.state.doc;
        if (doc.length === 0) return Decoration.none;
        const safeLineNum = Math.min(doc.lines, Math.max(1, lineNum));
        const lineObj = doc.line(safeLineNum);
        const range = clampErrorMarkRange(doc.length, lineObj.from, lineObj.to, col);
        if (!range) return Decoration.none;

        const mark = Decoration.mark({
          class: 'cm-sql-error-squiggle',
          attributes: { title: `Syntax Error: ${message}` },
        });
        return Decoration.set([mark.range(range.from, range.to)]);
      }
    }
    return decorations;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const QueryEditor: React.FC<QueryEditorProps> = ({
  value,
  onChange,
  onRun,
  dialect,
  onSelectionChange,
  onCursorChange,
  schemaTables,
  errorLocation,
  wrapLines = false,
  studioTheme,
  syntaxColors,
  fontSize,
  focusDimmer = false,
  onFormat,
  jumpTarget,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const syntaxCompRef = useRef(new Compartment());
  const fontCompRef = useRef(new Compartment());
  const { activeTheme } = useTheme();
  const isDark = studioTheme ? studioTheme === 'dark' : activeTheme === 'macos-glass' || activeTheme === 'win95-noir';
  const [selectionPill, setSelectionPill] = useState<{ text: string; lines: number; top: number; left: number } | null>(null);
  const [cursorHud, setCursorHud] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  // Keep latest handlers in refs for keymap and listeners
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onSelectionChangeRef = useRef(onSelectionChange);
  onSelectionChangeRef.current = onSelectionChange;
  const onCursorChangeRef = useRef(onCursorChange);
  onCursorChangeRef.current = onCursorChange;
  const onFormatRef = useRef(onFormat);
  onFormatRef.current = onFormat;
  const syntaxColorsRef = useRef(syntaxColors);
  syntaxColorsRef.current = syntaxColors;
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  // Read live schema without tearing down EditorView (preserves cursor, undo history & autocomplete).
  const schemaTablesRef = useRef(schemaTables);
  schemaTablesRef.current = schemaTables;
  const langCompRef = useRef(new Compartment());

  const getSqlDialectExtension = (d: string, schema?: Record<string, string[]>) => {
    const config = schema && Object.keys(schema).length > 0 ? { schema } : {};
    switch (d) {
      case 'PostgreSQL':
        return sql({ dialect: PostgreSQL, ...config });
      case 'SQLite':
        return sql({ dialect: SQLite, ...config });
      case 'TransactSQL':
      case 'SSMS':
        return sql({ dialect: MSSQL, ...config });
      case 'MySQL':
      default:
        return sql({ dialect: MySQL, ...config });
    }
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const runCommand = () => {
      if (viewRef.current) {
        const sel = viewRef.current.state.selection.main;
        if (!sel.empty) {
          const selectedText = viewRef.current.state.sliceDoc(sel.from, sel.to).trim();
          if (selectedText.length > 0) {
            onRunRef.current(selectedText);
            return true;
          }
        }
      }
      onRunRef.current();
      return true;
    };

    const runCurrentStatementCommand = () => {
      if (viewRef.current) {
        const state = viewRef.current.state;
        const stmt = extractStatementUnderCursor(state.doc.toString(), state.selection.main.head);
        if (stmt) {
          onRunRef.current(stmt);
          return true;
        }
      }
      onRunRef.current();
      return true;
    };

    const customKeymap = keymap.of([
      { key: 'Shift-Mod-Enter', run: runCurrentStatementCommand },
      { key: 'Shift-Ctrl-Enter', run: runCurrentStatementCommand },
      { key: 'Ctrl-Enter', run: runCommand },
      { key: 'Mod-Enter', run: runCommand },
      { key: 'Shift-Alt-f', run: () => { if (onFormatRef.current) { onFormatRef.current(); return true; } return false; } },
      { key: 'F5', run: runCommand },
      ...defaultKeymap,
      ...historyKeymap,
    ]);

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onChangeRef.current(update.state.doc.toString());
      }
      if (update.selectionSet || update.docChanged) {
        const sel = update.state.selection.main;
        const isSelected = !sel.empty;
        const txt = isSelected ? update.state.sliceDoc(sel.from, sel.to).trim() : '';
        onSelectionChangeRef.current?.(Boolean(txt), txt);

        if (txt && containerRef.current) {
          const coords = update.view.coordsAtPos(sel.from);
          const rect = containerRef.current.getBoundingClientRect();
          if (coords) {
            const lineCount = txt.split(/\r?\n/).length;
            const relTop = Math.max(4, coords.top - rect.top - 26);
            const relLeft = Math.max(40, Math.min(rect.width - 170, coords.left - rect.left));
            setSelectionPill({ text: txt, lines: lineCount, top: relTop, left: relLeft });
          }
        } else {
          setSelectionPill(null);
        }

        const pos = sel.head;
        const line = update.state.doc.lineAt(pos);
        const col = pos - line.from + 1;
        setCursorHud({ line: line.number, col });
        onCursorChangeRef.current?.(line.number, col);
      }
    });

    const startState = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        ...(wrapLines ? [EditorView.lineWrapping] : []),
        langCompRef.current.of(getSqlDialectExtension(dialect, schemaTablesRef.current)),
        syntaxCompRef.current.of(
          syntaxHighlighting(
            syntaxColorsRef.current
              ? buildDynamicHighlightStyle(syntaxColorsRef.current)
              : studioTheme === 'dark'
                ? studioDarkHighlightStyle
                : studioTheme === 'light'
                  ? studioLightHighlightStyle
                  : isDark
                    ? macModernNeonHighlightStyle
                    : win95SqlHighlightStyle
          )
        ),
        fontCompRef.current.of(
          EditorView.theme({
            '.cm-scroller': { fontSize: `${fontSizeRef.current || 13}px` },
          })
        ),
        autocompletion({
          override: [(ctx) => createSqlCompletionSource(schemaTablesRef.current)(ctx)],
          defaultKeymap: true,
        }),
        EditorView.domEventHandlers({
          drop(event, view) {
            const text = event.dataTransfer?.getData('text/plain');
            if (!text) return false;
            event.preventDefault();
            const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
            if (pos !== null) {
              view.dispatch({
                changes: { from: pos, insert: text },
                selection: { anchor: pos + text.length },
              });
              view.focus();
              return true;
            }
            return false;
          },
          dragover(event) {
            if (event.dataTransfer?.types.includes('text/plain')) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
              return true;
            }
            return false;
          },
        }),
        errorDecorationField,
        customKeymap,
        updateListener,
        EditorView.theme({
          '&': { height: '100%', backgroundColor: 'var(--w95-editor-bg, #ffffff)', color: 'var(--w95-editor-text, #000000)' },
          '.cm-scroller': {
            overflow: 'auto',
            fontFamily: 'var(--w95-mono)',
            fontSize: '13px',
            fontVariantLigatures: 'none',
            fontFeatureSettings: '"liga" 0, "calt" 0',
          },
          '.cm-content': { caretColor: studioTheme ? (studioTheme === 'dark' ? '#e5e7eb' : '#111827') : isDark ? '#00f0ff' : 'var(--w95-editor-text, #000000)' },
          '.cm-cursor': { borderLeftColor: studioTheme ? (studioTheme === 'dark' ? '#e5e7eb' : '#111827') : isDark ? '#00f0ff' : 'var(--w95-editor-text, #000000)', borderLeftWidth: '2px' },
          '.cm-activeLine': {
            backgroundColor: studioTheme
              ? studioTheme === 'dark'
                ? 'rgba(255, 255, 255, 0.035)'
                : 'rgba(15, 23, 42, 0.032)'
              : isDark
                ? 'rgba(0, 240, 255, 0.08)'
                : 'rgba(0, 0, 128, 0.12)',
          },
          '.cm-activeLineGutter': {
            backgroundColor: 'transparent',
            color: studioTheme
              ? studioTheme === 'dark'
                ? '#e5e7eb'
                : '#111827'
              : isDark
                ? '#00f0ff'
                : null,
            fontWeight: studioTheme ? '600' : 'bold',
          },
          '.cm-gutters': { backgroundColor: isDark ? 'rgba(15, 23, 42, 0.75)' : 'var(--w95-gray, #ece9d8)', borderRight: isDark ? '1px solid rgba(255, 255, 255, 0.08)' : '1px solid var(--w95-dark-gray, #999)', color: isDark ? '#64748b' : 'var(--w95-dark-gray, #555)' },
          '.cm-selectionBackground': { backgroundColor: isDark ? 'rgba(0, 122, 255, 0.4)' : 'rgba(0, 0, 128, 0.25)' },
          '.cm-sql-error-squiggle': { textDecoration: 'underline wavy #d00000 2px', textDecorationSkipInk: 'none', backgroundColor: 'rgba(255, 0, 0, 0.12)' },
          '.cm-tooltip.cm-tooltip-autocomplete': {
            backgroundColor: isDark ? '#1e2430' : '#ffffff',
            border: isDark ? '1px solid rgba(0, 240, 255, 0.4)' : '2px outset #ffffff',
            boxShadow: '2px 2px 6px rgba(0, 0, 0, 0.25)',
            fontFamily: 'var(--w95-mono)',
            fontSize: '12px',
          },
          '.cm-tooltip.cm-tooltip-autocomplete > ul': {
            maxHeight: '220px',
            fontFamily: 'var(--w95-mono)',
            padding: '2px 0',
          },
          '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
            padding: '2px 6px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          },
          '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
            backgroundColor: isDark ? '#00f0ff' : '#000080',
            color: isDark ? '#000000' : '#ffffff',
          },
          '.cm-completionDetail': {
            fontSize: '10px',
            opacity: '0.75',
            fontStyle: 'italic',
            marginLeft: 'auto',
          },
        }),
      ],
    });

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    });

    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [dialect, isDark, studioTheme]);

  // Reconfigure SQL schema hint extension live when catalog changes without remounting EditorView
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompRef.current.reconfigure(getSqlDialectExtension(dialect, schemaTables)),
    });
  }, [dialect, schemaTables]);

  // Reconfigure dynamic syntax highlight live without remounting CodeMirror
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const style = syntaxColors
      ? buildDynamicHighlightStyle(syntaxColors)
      : studioTheme === 'dark'
        ? studioDarkHighlightStyle
        : studioTheme === 'light'
          ? studioLightHighlightStyle
          : isDark
            ? macModernNeonHighlightStyle
            : win95SqlHighlightStyle;
    view.dispatch({
      effects: syntaxCompRef.current.reconfigure(syntaxHighlighting(style)),
    });
  }, [syntaxColors, studioTheme, isDark]);

  // Reconfigure font size live without remounting CodeMirror
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !fontSize) return;
    view.dispatch({
      effects: fontCompRef.current.reconfigure(
        EditorView.theme({ '.cm-scroller': { fontSize: `${fontSize}px` } })
      ),
    });
  }, [fontSize]);

  // Jump cursor to diagnostic target (e.g. clicking an item in Problems tab)
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpTarget) return;
    const doc = view.state.doc;
    const lineNum = Math.min(doc.lines, Math.max(1, jumpTarget.line));
    const lineObj = doc.line(lineNum);
    const pos = Math.min(lineObj.to, lineObj.from + Math.max(0, jumpTarget.col - 1));
    view.dispatch({
      selection: { anchor: pos },
      scrollIntoView: true,
    });
    view.focus();
  }, [jumpTarget]);

  // Update doc if changed externally (run before errorLocation so marks validate against latest doc)
  useEffect(() => {
    const view = viewRef.current;
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
      });
    }
  }, [value]);

  // Sync inline error squiggles on result/error changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;

    view.dispatch({
      effects: setErrorDecorationEffect.of(errorLocation || null),
    });
  }, [errorLocation, value]);

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div
        ref={containerRef}
        className={`win95-inset ${focusDimmer ? 'ex-focus-dimmer' : ''}`.trim()}
        style={{
          width: '100%',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          background: 'var(--w95-editor-bg, #ffffff)',
        }}
      />
      {/* Embedded Status HUD Bar */}
      <div
        className="cm-query-hud"
        style={{
          height: '22px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 8px',
          fontSize: '10px',
          background: 'var(--w95-gray, #c0c0c0)',
          color: 'var(--w95-text-color, #1e293b)',
          borderTop: '1px solid var(--w95-dark-gray, #808080)',
          fontFamily: 'var(--w95-mono)',
          userSelect: 'none',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700 }}>
            <DialectBadgeMark dialect={dialect} size={13} />
            <span>{dialect}</span>
          </span>
          <span style={{ opacity: 0.78 }}>
            Ln {cursorHud.line}, Col {cursorHud.col}
          </span>
          {errorLocation && (
            <span style={{ color: '#dc2626', fontWeight: 700 }}>
              Err L{errorLocation.line}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.8 }}>
          <span>Ctrl+Enter Run</span>
          <span>Ctrl+Space Suggest</span>
        </div>
      </div>
      {selectionPill && (
        <button
          type="button"
          className="win95-button"
          onMouseDown={(e) => {
            e.preventDefault();
            onRunRef.current(selectionPill.text);
          }}
          style={{
            position: 'absolute',
            top: `${selectionPill.top}px`,
            left: `${selectionPill.left}px`,
            zIndex: 40,
            padding: '2px 8px',
            fontSize: '10.5px',
            fontWeight: 'bold',
            color: isDark ? '#e9d5ff' : '#4c1d95',
            backgroundColor: isDark ? '#3b0764' : '#f3e8ff',
            border: '1px solid #9333ea',
            borderRadius: '4px',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
          }}
          title="Execute only the highlighted SQL selection"
        >
          <RunTriangleIcon size={10} color="currentColor" />
          <span>
            Run Selection · {selectionPill.lines} {selectionPill.lines === 1 ? 'line' : 'lines'}
          </span>
        </button>
      )}
    </div>
  );
};
