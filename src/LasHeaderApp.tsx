import React, { useMemo, useState } from 'react'
import {
  Upload,
  FileText,
  CheckCircle2,
  AlertCircle,
  Braces,
  FileJson,
  Layers3,
  Binary,
  Eye,
} from 'lucide-react'

function extractLasHeader(content) {
  if (!content) return ''

  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const lines = normalized.split('\n')
  const asciiIndex = lines.findIndex((line) => /^\s*~a(scii)?\b/i.test(line))
  const headerLines = asciiIndex >= 0 ? lines.slice(0, asciiIndex) : lines

  return headerLines.join('\n').trimEnd()
}

function countHeaderLines(header) {
  if (!header) return 0
  return header.split('\n').length
}

function downloadText(filename, content, type = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

function parseHeaderLine(line) {
  const raw = line
  const trimmed = line.trim()

  if (!trimmed) return { type: 'blank', raw }

  if (trimmed.startsWith('#')) {
    return {
      type: 'comment',
      raw,
      comment: trimmed.replace(/^#+\s?/, ''),
    }
  }

  const firstColonIndex = line.indexOf(':')
  if (firstColonIndex === -1) {
    return {
      type: 'text',
      raw,
      value: trimmed,
    }
  }

  const left = line.slice(0, firstColonIndex)
  const description = line.slice(firstColonIndex + 1).trim()
  const dotIndex = left.indexOf('.')

  if (dotIndex === -1) {
    return {
      type: 'text',
      raw,
      value: trimmed,
    }
  }

  const mnemonic = left.slice(0, dotIndex).trim()
  const rest = left.slice(dotIndex + 1)
  const unitAndValue = rest.trim()

  let unit = ''
  let value = ''

  if (unitAndValue) {
    const match = unitAndValue.match(/^(\S+)(?:\s+(.*))?$/)
    if (match) {
      unit = match[1] || ''
      value = (match[2] || '').trim()
    }
  }

  return {
    type: 'entry',
    raw,
    mnemonic,
    unit,
    value,
    description,
  }
}

function parseLasHeaderToJson(header) {
  if (!header) return { sections: [] }

  const lines = header.split('\n')
  const sections = []
  let currentSection = null

  for (const line of lines) {
    const trimmed = line.trim()

    if (/^\s*~/.test(line)) {
      if (currentSection) sections.push(currentSection)

      const sectionLine = trimmed.replace(/^~/, '').trim()
      const sectionCode = (sectionLine.match(/^([A-Za-z]+)/)?.[1] || '').toUpperCase()

      currentSection = {
        sectionTitle: trimmed,
        sectionCode,
        sectionName: sectionLine,
        entries: [],
      }
      continue
    }

    if (!currentSection) {
      currentSection = {
        sectionTitle: 'Preamble',
        sectionCode: 'PREAMBLE',
        sectionName: 'Preamble',
        entries: [],
      }
    }

    currentSection.entries.push(parseHeaderLine(line))
  }

  if (currentSection) sections.push(currentSection)

  return {
    extractedUntil: '~Ascii',
    sectionCount: sections.length,
    sections,
  }
}

function sanitizeHeaderJson(parsed) {
  const filteredSections = (parsed.sections || []).filter((section) => {
    const code = (section.sectionCode || '').toUpperCase()

    // Manter apenas Well Information (~W)
    if (!code.startsWith('W')) return false

    return true
  })

  return {
    ...parsed,
    sections: filteredSections,
    sectionCount: filteredSections.length,
  }
}

function getViewButtonClasses(active) {
  return active
    ? 'bg-slate-900 text-white shadow-sm'
    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
}

function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <div className="rounded-3xl border border-white/70 bg-white/90 p-4 shadow-[0_10px_30px_rgba(15,23,42,0.06)] backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
          {hint ? <p className="mt-1 text-sm text-slate-500">{hint}</p> : null}
        </div>
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  )
}

function buildComparableMap(headerJson) {
  const result = new Map()

  ;(headerJson.sections || []).forEach((section) => {
    const sectionName = section.sectionTitle || section.sectionName || 'Sem seção'

    ;(section.entries || [])
      .filter((entry) => entry.type === 'entry')
      .forEach((entry) => {
        const mnemonic = entry.mnemonic || entry.raw || ''
        result.set(`${sectionName}::${mnemonic}`, {
          sectionName,
          mnemonic,
          unit: entry.unit || '',
          value: entry.value || '',
          description: entry.description || '',
          display: `${entry.mnemonic || '-'} | ${entry.unit || '-'} | ${entry.value || '-'} | ${entry.description || '-'}`,
        })
      })
  })

  return result
}

function compareHeaders(firstHeaderJson, secondHeaderJson) {
  const firstMap = buildComparableMap(firstHeaderJson)
  const secondMap = buildComparableMap(secondHeaderJson)
  const allKeys = new Set([...firstMap.keys(), ...secondMap.keys()])

  return Array.from(allKeys)
    .map((key) => {
      const first = firstMap.get(key)
      const second = secondMap.get(key)

      // Apenas diferenças de existência (presença/ausência)
      if (!first && second) {
        return {
          sectionName: second.sectionName,
          mnemonic: second.mnemonic,
          firstValue: '-',
          secondValue: second.display,
        }
      }

      if (first && !second) {
        return {
          sectionName: first.sectionName,
          mnemonic: first.mnemonic,
          firstValue: first.display,
          secondValue: '-',
        }
      }

      // Se ambos existem, ignorar mesmo que valores sejam diferentes
      return null
    })
    .filter(Boolean)
    .sort((a, b) => {
      if (a.sectionName !== b.sectionName) return a.sectionName.localeCompare(b.sectionName)
      return a.mnemonic.localeCompare(b.mnemonic)
    })
}

export default function LasHeaderApp() {
  const [fileName, setFileName] = useState('')
  const [rawContent, setRawContent] = useState('')
  const [compareFileName, setCompareFileName] = useState('')
  const [compareRawContent, setCompareRawContent] = useState('')
  const [error, setError] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [viewMode, setViewMode] = useState('diff')

  const header = useMemo(() => extractLasHeader(rawContent), [rawContent])
  const compareHeader = useMemo(() => extractLasHeader(compareRawContent), [compareRawContent])
  const headerLines = useMemo(() => countHeaderLines(header), [header])
  const compareHeaderLines = useMemo(() => countHeaderLines(compareHeader), [compareHeader])
  const hasAsciiSection = useMemo(() => /\n\s*~a(scii)?\b/i.test(`\n${rawContent}`), [rawContent])
  const compareHasAsciiSection = useMemo(() => /\n\s*~a(scii)?\b/i.test(`\n${compareRawContent}`), [compareRawContent])

  const headerJson = useMemo(() => sanitizeHeaderJson(parseLasHeaderToJson(header)), [header])
  const compareHeaderJson = useMemo(
    () => sanitizeHeaderJson(parseLasHeaderToJson(compareHeader)),
    [compareHeader],
  )

  const jsonText = useMemo(() => JSON.stringify(headerJson, null, 2), [headerJson])
  const compareJsonText = useMemo(() => JSON.stringify(compareHeaderJson, null, 2), [compareHeaderJson])
  const differences = useMemo(
    () => compareHeaders(headerJson, compareHeaderJson),
    [headerJson, compareHeaderJson],
  )

  async function handleFile(file, target = 'primary') {
    setError('')

    if (target === 'primary') {
      setFileName('')
      setRawContent('')
    } else {
      setCompareFileName('')
      setCompareRawContent('')
    }

    if (!file) return

    const isLasLike = file.name.toLowerCase().endsWith('.las') || file.type.startsWith('text/') || file.type === ''

    if (!isLasLike) {
      setError('Selecione um arquivo .las ou um arquivo de texto válido.')
      return
    }

    try {
      const text = await file.text()

      if (!text.trim()) {
        setError('O arquivo está vazio.')
        return
      }

      if (target === 'primary') {
        setFileName(file.name)
        setRawContent(text)
      } else {
        setCompareFileName(file.name)
        setCompareRawContent(text)
      }
    } catch {
      setError('Não foi possível ler o arquivo.')
    }
  }

  function onInputChange(event) {
    const file = event.target.files?.[0]
    handleFile(file, 'primary')
  }

  function onCompareInputChange(event) {
    const file = event.target.files?.[0]
    handleFile(file, 'compare')
  }

  function onDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    handleFile(file, 'primary')
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#f8fafc_0%,_#eef2ff_35%,_#f8fafc_100%)] px-4 py-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-7xl">
        <div className="mb-8 rounded-[32px] border border-white/70 bg-white/80 p-6 shadow-[0_20px_60px_rgba(15,23,42,0.08)] backdrop-blur md:p-8">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-4xl">
              <span className="inline-flex rounded-full bg-slate-900 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-white">
                LAS Header Compare
              </span>
              <h1 className="text-[#212121]! mt-4 text-3xl font-bold tracking-tight text-slate-900 md:text-5xl">
                Comparar headers de arquivos LAS
              </h1>
              <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-600 md:text-base">
                Envie um LAS base e um LAS de comparação. O app extrai o header até <span className="font-semibold text-slate-900">~Ascii</span>, remove Curve e Parameter Information e mostra apenas as linhas divergentes.
              </p>
            </div>

            <div className="flex flex-wrap gap-4">
              <StatCard icon={FileText} label="Arquivo base" value={fileName ? '1' : '0'} hint={fileName || 'Nenhum carregado'} />
              <StatCard icon={FileText} label="Comparação" value={compareFileName ? '1' : '0'} hint={compareFileName || 'Nenhum carregado'} />
              <StatCard icon={Layers3} label="Divergências" value={differences.length} hint="Linhas diferentes" />
              <StatCard icon={Binary} label="Linhas base" value={headerLines} hint={hasAsciiSection ? 'Até ~Ascii' : 'Sem ~Ascii'} />
            </div>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="space-y-6 xl:sticky xl:top-6 xl:self-start">
            <div className="rounded-[32px] border border-white/70 bg-white/85 p-5 shadow-[0_20px_50px_rgba(15,23,42,0.08)] backdrop-blur">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={onDrop}
                className={`rounded-[28px] border-2 border-dashed px-5 py-8 text-center transition-all ${
                  isDragging
                    ? 'border-slate-900 bg-slate-100 shadow-inner'
                    : 'border-slate-300 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)]'
                }`}
              >
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-slate-900 text-white shadow-lg shadow-slate-300/40">
                  <Upload className="h-7 w-7" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900">Arquivo base</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  Envie o primeiro LAS. Ele será a referência da comparação.
                </p>
                <label className="mt-6 inline-flex cursor-pointer items-center justify-center rounded-2xl bg-slate-900 px-5 py-3 text-sm font-medium text-white transition hover:translate-y-[-1px] hover:opacity-95">
                  Selecionar LAS base
                  <input type="file" accept=".las,.txt,text/plain" onChange={onInputChange} className="hidden" />
                </label>
              </div>

              <div className="mt-4 rounded-[28px] border-2 border-dashed border-slate-300 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)] px-5 py-8 text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-slate-100 text-slate-700 shadow-lg shadow-slate-200/40">
                  <Upload className="h-7 w-7" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900">Arquivo comparação</h2>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  Envie o segundo LAS. O app vai mostrar só as diferenças entre os headers.
                </p>
                <label className="mt-6 inline-flex cursor-pointer items-center justify-center rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-900 transition hover:translate-y-[-1px] hover:bg-slate-50">
                  Selecionar LAS comparação
                  <input type="file" accept=".las,.txt,text/plain" onChange={onCompareInputChange} className="hidden" />
                </label>
              </div>

              <div className="mt-5 space-y-3">
                <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Arquivo base</p>
                  <p className="mt-2 break-words text-sm font-semibold text-slate-900">{fileName || 'Nenhum arquivo carregado'}</p>
                  <p className="mt-1 text-xs text-slate-500">{headerLines} linhas de header</p>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Arquivo comparação</p>
                  <p className="mt-2 break-words text-sm font-semibold text-slate-900">{compareFileName || 'Nenhum arquivo carregado'}</p>
                  <p className="mt-1 text-xs text-slate-500">{compareHeaderLines} linhas de header</p>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">Seção ~Ascii</p>
                  <div className="mt-2 space-y-2 text-sm font-medium text-slate-800">
                    <div className="flex items-center gap-2">
                      {hasAsciiSection ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
                      Base: {hasAsciiSection ? 'encontrada' : 'não encontrada'}
                    </div>
                    <div className="flex items-center gap-2">
                      {compareHasAsciiSection ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
                      Comparação: {compareHasAsciiSection ? 'encontrada' : 'não encontrada'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid gap-3">
                <button
                  type="button"
                  disabled={!header}
                  onClick={() => downloadText(`${fileName.replace(/\.[^.]+$/, '') || 'base'}-header.json`, jsonText, 'application/json;charset=utf-8')}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileJson className="h-4 w-4" />
                  Baixar JSON base
                </button>

                <button
                  type="button"
                  disabled={!compareHeader}
                  onClick={() => downloadText(`${compareFileName.replace(/\.[^.]+$/, '') || 'compare'}-header.json`, compareJsonText, 'application/json;charset=utf-8')}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <FileJson className="h-4 w-4" />
                  Baixar JSON comparação
                </button>
              </div>
            </div>
          </aside>

          <main className="rounded-[32px] border border-white/70 bg-white/85 shadow-[0_20px_50px_rgba(15,23,42,0.08)] backdrop-blur">
            <div className="border-b border-slate-200/80 px-5 py-5 md:px-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2 className="text-xl font-semibold text-slate-900">Divergências de header</h2>
                  <p className="mt-1 text-sm text-slate-500">O app retorna apenas as linhas do header que forem divergentes.</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('diff')}
                    className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium transition ${getViewButtonClasses(viewMode === 'diff')}`}
                  >
                    <Eye className="h-4 w-4" />
                    Divergências
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('base-json')}
                    className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium transition ${getViewButtonClasses(viewMode === 'base-json')}`}
                  >
                    <FileJson className="h-4 w-4" />
                    JSON base
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('compare-json')}
                    className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium transition ${getViewButtonClasses(viewMode === 'compare-json')}`}
                  >
                    <Braces className="h-4 w-4" />
                    JSON comparação
                  </button>
                </div>
              </div>
            </div>

            <div className="p-5 md:p-6">
              {error ? (
                <div className="rounded-3xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
              ) : !header || !compareHeader ? (
                <div className="flex min-h-[520px] items-center justify-center rounded-[28px] border border-dashed border-slate-200 bg-[linear-gradient(180deg,#f8fafc_0%,#ffffff_100%)] p-8 text-center">
                  <div className="max-w-md">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-slate-100 text-slate-700">
                      <FileJson className="h-8 w-8" />
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900">Envie os dois arquivos</h3>
                    <p className="mt-2 text-sm leading-7 text-slate-500">
                      Primeiro o LAS base, depois o LAS de comparação. O resultado mostrará somente as linhas divergentes do header.
                    </p>
                  </div>
                </div>
              ) : viewMode === 'base-json' ? (
                <pre className="max-h-[72vh] overflow-auto rounded-[28px] border border-slate-200 bg-slate-950 p-5 text-xs leading-6 text-slate-100 whitespace-pre-wrap break-words shadow-inner">
                  {jsonText}
                </pre>
              ) : viewMode === 'compare-json' ? (
                <pre className="max-h-[72vh] overflow-auto rounded-[28px] border border-slate-200 bg-slate-950 p-5 text-xs leading-6 text-slate-100 whitespace-pre-wrap break-words shadow-inner">
                  {compareJsonText}
                </pre>
              ) : differences.length === 0 ? (
                <div className="flex min-h-[360px] items-center justify-center rounded-[28px] border border-slate-200 bg-slate-50 p-8 text-center">
                  <div className="max-w-md">
                    <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-emerald-100 text-emerald-700">
                      <CheckCircle2 className="h-8 w-8" />
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900">Nenhuma divergência encontrada</h3>
                    <p className="mt-2 text-sm leading-7 text-slate-500">
                      Os dois headers estão equivalentes.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
                  <div className="overflow-x-auto">
                    <table className="min-w-full border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-100 text-left">
                          <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Linha</th>
                          <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Base</th>
                          <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Comparação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {differences.map((difference, index) => (
                          <tr key={`${difference.sectionName}-${difference.mnemonic}-${index}`} className="border-t border-slate-200 align-top hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-semibold text-slate-700">{difference.mnemonic || '-'}</td>
                            <td className="max-w-[360px] break-words px-4 py-3 text-slate-700">{difference.firstValue}</td>
                            <td className="max-w-[360px] break-words px-4 py-3 text-slate-700">{difference.secondValue}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  )
}
