import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StudioButton, StudioEmptyState, StudioPill, StudioTabs } from '../../components/Studio/ui';
import { SQLExecutor } from '../../engine/executor';

describe('ExNihilo Studio Design System Kit & Realistic Age Synthesis', () => {
  it('renders strict .ex-* UI primitives with zero .win95-* class bleed', () => {
    const html = renderToStaticMarkup(
      React.createElement(
        'div',
        null,
        React.createElement(StudioButton, { variant: 'primary' }, 'Run'),
        React.createElement(StudioButton, { variant: 'secondary', size: 'sm' }, 'Copilot'),
        React.createElement(StudioPill, { tone: 'info' }, 'PostgreSQL'),
        React.createElement(StudioTabs, {
          items: [
            { id: 'data', label: 'Data', badge: 18 },
            { id: 'chart', label: 'Chart' },
          ],
          activeId: 'data',
          onChange: () => {},
        }),
        React.createElement(StudioEmptyState, {
          title: 'Ready to run',
          description: 'Synthesizes tables in memory.',
        })
      )
    );

    expect(html).toContain('ex-btn-primary');
    expect(html).toContain('ex-pill-info');
    expect(html).toContain('ex-tabs');
    expect(html).toContain('ex-empty');
    expect(html).not.toContain('win95-');
  });

  it('clamps synthesized human ages realistically when only a lower bound is given (WHERE c.age > 25)', async () => {
    const exec = new SQLExecutor();
    await exec.init();
    const res = await exec.execute(
      'SELECT c.name, c.age FROM customers c WHERE c.age > 25;',
      'PostgreSQL',
      { rowsPerTable: 20 }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      const ages = res.rows.map((r: unknown[]) => Number(r[1]));
      expect(ages.length).toBeGreaterThan(0);
      for (const age of ages) {
        expect(age).toBeGreaterThan(25);
        expect(age).toBeLessThanOrEqual(85);
      }
    }
  });
});
