import { useEffect, useRef } from 'react'
import { Eraser } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface LogStreamProps {
  logs: string[]
  running: boolean
  onClear?: () => void
}

function lineClass(line: string): string {
  const l = line.toLowerCase()
  if (line.includes('ERROR') || l.includes('error')) return 'text-red-400'
  if (line.includes('OPTIMAL') || l.includes('objective')) return 'text-green-400'
  if (l.includes('colgen') || line.includes('<it=')) return 'text-cyan-400/80'
  return 'text-gray-200'
}

export default function LogStream({ logs, running, onClear }: LogStreamProps) {
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [logs.length])

  return (
    <div className="flex h-full flex-col">
      <div className="mb-2 flex items-center justify-between">
        <div className="text-xs text-gray-500">
          <span className="font-semibold text-gray-700">Solver Log</span> · {logs.length} lines
        </div>
        <Button variant="outline" size="sm" onClick={onClear} disabled={logs.length === 0}>
          <Eraser className="h-3.5 w-3.5" /> Clear
        </Button>
      </div>
      <div className="thin-scroll flex-1 overflow-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-relaxed shadow-inner">
        {logs.length === 0 && !running && (
          <div className="text-gray-500">$ waiting for solver output…</div>
        )}
        {logs.map((line, i) => (
          <div key={i} className={cn('whitespace-pre-wrap break-words', lineClass(line))}>
            {line}
          </div>
        ))}
        {running && (
          <div className="flex items-center text-green-400">
            <span className="mr-1">$</span>
            <span className="terminal-cursor" />
          </div>
        )}
        <div ref={endRef} />
      </div>
    </div>
  )
}
