import { useMemo } from 'react'
import { Lightbulb } from 'lucide-react'
import type { ResultEvent } from '@/types'
import { fmt, cn } from '@/lib/utils'

interface ResultsPanelProps {
  result: ResultEvent | null
  compact_result?: ResultEvent | null
  columnsGenerated?: number
}

type Better = 'compact' | 'dw' | 'none'

interface Row {
  metric: string
  compact: string
  dw: string
  better: Better
  higherIsBetter?: boolean
}

export default function ResultsPanel({
  result,
  compact_result,
  columnsGenerated = 0,
}: ResultsPanelProps) {
  const rows: Row[] = useMemo(() => {
    const c = compact_result
    const d = result
    const naC = (v: string) => (c ? v : 'N/A')
    const naD = (v: string) => (d ? v : 'N/A')

    // Determine "better" for numeric metrics only when both present.
    const cmp = (
      cv: number | null | undefined,
      dv: number | null | undefined,
      lowerIsBetter: boolean
    ): Better => {
      if (cv == null || dv == null || !Number.isFinite(cv) || !Number.isFinite(dv)) return 'none'
      if (cv === dv) return 'none'
      const dwWins = lowerIsBetter ? dv < cv : dv > cv
      return dwWins ? 'dw' : 'compact'
    }

    return [
      {
        metric: 'Status',
        compact: naC(c?.status ?? '—'),
        dw: naD(d?.status ?? '—'),
        better: 'none',
      },
      {
        metric: 'Objective',
        compact: naC(fmt(c?.objective)),
        dw: naD(fmt(d?.objective)),
        better: 'none',
      },
      {
        metric: 'Dual Bound',
        compact: naC(fmt(c?.db)),
        dw: naD(fmt(d?.db)),
        better: cmp(c?.db, d?.db, false),
      },
      {
        metric: 'Primal Bound',
        compact: naC(fmt(c?.pb)),
        dw: naD(fmt(d?.pb)),
        better: cmp(c?.pb, d?.pb, true),
      },
      {
        metric: 'Gap (%)',
        compact: naC(c?.gap != null ? fmt(c.gap * 100) : '—'),
        dw: naD(d?.gap != null ? fmt(d.gap * 100) : '—'),
        better: cmp(c?.gap, d?.gap, true),
      },
      {
        metric: 'Runtime (s)',
        compact: naC(fmt(c?.runtime)),
        dw: naD(fmt(d?.runtime)),
        better: cmp(c?.runtime, d?.runtime, true),
      },
      {
        metric: 'B&B Nodes',
        compact: naC(c ? String(c.nodes) : '—'),
        dw: naD(d ? String(d.nodes) : '—'),
        better: cmp(c?.nodes, d?.nodes, true),
      },
      {
        metric: 'Columns Generated',
        compact: 'N/A',
        dw: naD(columnsGenerated ? String(columnsGenerated) : '—'),
        better: 'none',
      },
    ]
  }, [result, compact_result, columnsGenerated])

  const observations = useMemo(
    () => buildObservations(result, compact_result, columnsGenerated),
    [result, compact_result, columnsGenerated]
  )

  const hasData = !!result || !!compact_result

  return (
    <div className="flex h-full flex-col gap-4">
      <div>
        <div className="mb-3 text-sm font-semibold text-gray-800">BnC vs. BnP</div>
        {!hasData ? (
          <div className="flex min-h-[200px] items-center justify-center rounded-md border border-gray-100 bg-white px-6 text-center text-sm text-gray-400">
            Run a solve to compare BnC against BnP.
          </div>
        ) : (
          <div className="overflow-hidden rounded-md border border-gray-200">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left">
                  <th className="px-4 py-2 font-semibold text-gray-600">Metric</th>
                  <th className="px-4 py-2 font-semibold text-gray-600">BnC</th>
                  <th className="px-4 py-2 font-semibold text-gray-600">BnP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.metric} className="border-t border-gray-100">
                    <td className="px-4 py-2 text-gray-500">{r.metric}</td>
                    <td
                      className={cn(
                        'px-4 py-2 font-mono',
                        r.better === 'compact' ? 'font-semibold text-green-600' : 'text-gray-800'
                      )}
                    >
                      {r.compact}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-2 font-mono',
                        r.better === 'dw' ? 'font-semibold text-green-600' : 'text-gray-800'
                      )}
                    >
                      {r.dw}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-md border border-amber-100 bg-amber-50/60 p-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-900">
          <Lightbulb className="h-4 w-4" /> Key Observations
        </div>
        <ul className="list-inside list-disc space-y-1 text-xs text-amber-900/90">
          {observations.map((o, i) => (
            <li key={i}>{o}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function buildObservations(
  dw: ResultEvent | null,
  compact: ResultEvent | null | undefined,
  cols: number
): string[] {
  const out: string[] = []

  if (!dw && !compact) {
    return [
      'BnP uses Dantzig-Wolfe reformulation so its LP relaxation is at least as tight as the BnC model.',
      'Column generation solves the exponentially-large master implicitly, adding only promising columns.',
      'Branch-and-Price embeds column generation inside branch-and-bound to reach integer-optimal solutions.',
    ]
  }

  if (dw?.db != null && compact?.db != null && Number.isFinite(dw.db) && Number.isFinite(compact.db)) {
    if (dw.db > compact.db + 1e-6) {
      out.push(
        `The BnP dual bound (${fmt(dw.db)}) is tighter than the BnC LP bound (${fmt(
          compact.db
        )}), reflecting the strengthened master relaxation.`
      )
    } else {
      out.push(
        'The BnP and BnC dual bounds are comparable here; on harder instances the BnP bound typically dominates.'
      )
    }
  }

  if (dw?.nodes != null && compact?.nodes != null) {
    if (dw.nodes < compact.nodes) {
      out.push(
        `Branch-and-Price closed the tree in ${dw.nodes} node(s) versus ${compact.nodes} for BnC — a stronger bound prunes more aggressively.`
      )
    } else if (dw.nodes > compact.nodes) {
      out.push(
        `BnC used fewer B&B nodes (${compact.nodes}) this run; per-node cost differs greatly between the two formulations.`
      )
    }
  }

  if (cols > 0) {
    out.push(
      `Column generation added ${cols} column(s) total, exploring only a tiny fraction of the exponentially-many extreme points of the subproblems.`
    )
  }

  if (dw?.runtime != null && compact?.runtime != null) {
    const faster = dw.runtime < compact.runtime ? 'BnP' : 'BnC'
    out.push(
      `On this toy instance ${faster} was faster; BnP's advantage grows as facility/client counts increase and the LP gap widens.`
    )
  }

  if (out.length === 0) {
    out.push(
      'BnP trades a larger (implicit) master for a tighter relaxation, usually paying off as instance size grows.'
    )
  }

  return out
}
