import React from 'react';

/**
 * Responsive data table / list with clean hairline borders, monospace metrics, and row actions.
 */
export function DataTable({
  columns = [],
  rows = [],
  emptyMessage = 'No records available.',
  getRowKey,
}) {
  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-stroke-light dark:border-stroke-dark p-8 text-center">
        <p className="text-sm text-ink-light-muted dark:text-ink-dark-muted">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-stroke-light dark:border-stroke-dark">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-stroke-light dark:border-stroke-dark bg-canvas-light dark:bg-canvas-dark">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-4 py-3 text-xs font-medium uppercase tracking-wider text-ink-light-muted dark:text-ink-dark-muted ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                }`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stroke-light dark:divide-stroke-dark bg-surface-light dark:bg-surface-dark">
          {rows.map((row, index) => (
            <tr
              key={getRowKey ? getRowKey(row, index) : index}
              className="transition-colors duration-150 hover:bg-canvas-light/70 dark:hover:bg-canvas-dark/60"
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-4 py-3 text-ink-light dark:text-ink-dark ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.render ? col.render(row) : row[col.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
