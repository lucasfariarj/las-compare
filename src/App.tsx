import { useMemo, useRef, useState } from 'react'
import {
  Upload,
  FileText,
 	CheckCircle2,
 	XCircle,
 	Plus,
 	Trash2,
 	AlertCircle,
} from 'lucide-react'
// import { Badge } from './components/ui/badge'
import { Button } from './components/ui/button'
// import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card'
import { Input } from './components/ui/input'
import { ScrollArea } from './components/ui/scroll-area'

type ParsedHeaderLine = {
  mnemonic: string
  unit: string
  value: string
  description: string
  raw: string
}

type ParsedLas = {
  fileName: string
  sections: Record<string, Record<string, ParsedHeaderLine>>
  orderedSections: string[]
  rawHeaderLines: string[]
}

type Difference = {
  type:
    | 'missing-section'
    | 'extra-section'
    | 'missing-mnemonic'
    | 'extra-mnemonic'
    | 'changed-line'
  section: string
  mnemonic?: string
  message: string
  baseValue?: string
  targetValue?: string
}

type ComparedFile = {
  id: string
  file: File
  parsed?: ParsedLas
  loading: boolean
  error?: string
}

function normalizeSpace(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function normalizeSectionName(value: string) {
  return value.replace(/^~/, '').trim().toUpperCase()
}

function parseLasLine(line: string): ParsedHeaderLine | null {
  const cleaned = line.trim()

  if (!cleaned || cleaned.startsWith('#') || cleaned.startsWith('~')) {
    return null
  }

  const colonIndex = cleaned.indexOf(':')
  const left = colonIndex >= 0 ? cleaned.slice(0, colonIndex).trim() : cleaned
  const description = colonIndex >= 0 ? cleaned.slice(colonIndex + 1).trim() : ''

  const firstSpaceIndex = left.search(/\s/)
  const mnemonicUnit = firstSpaceIndex >= 0 ? left.slice(0, firstSpaceIndex) : left
  const value = firstSpaceIndex >= 0 ? left.slice(firstSpaceIndex).trim() : ''

  const dotIndex = mnemonicUnit.indexOf('.')
  const mnemonic = normalizeSpace(
    dotIndex >= 0 ? mnemonicUnit.slice(0, dotIndex) : mnemonicUnit,
  )
  const unit = normalizeSpace(dotIndex >= 0 ? mnemonicUnit.slice(dotIndex + 1) : '')

  if (!mnemonic) return null

  return {
    mnemonic: mnemonic.toUpperCase(),
    unit,
    value: normalizeSpace(value),
    description: normalizeSpace(description),
    raw: normalizeSpace(cleaned),
  }
}

function parseLasHeader(content: string, fileName: string): ParsedLas {
  const lines = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n')
  const sections: Record<string, Record<string, ParsedHeaderLine>> = {}
  const orderedSections: string[] = []
  const rawHeaderLines: string[] = []

  let currentSection = ''

  for (const originalLine of lines) {
    const line = originalLine.trim()

    if (!line) continue

    if (/^~\s*A(?:SCII)?\b/i.test(line)) {
      break
    }

    rawHeaderLines.push(line)

    if (line.startsWith('~')) {
      currentSection = normalizeSectionName(line)
      if (!sections[currentSection]) {
        sections[currentSection] = {}
        orderedSections.push(currentSection)
      }
      continue
    }

    if (!currentSection) continue

    const parsed = parseLasLine(line)
    if (!parsed) continue

    sections[currentSection][parsed.mnemonic] = parsed
  }

  return {
    fileName,
    sections,
    orderedSections,
    rawHeaderLines,
  }
}

function readFileAsText(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error(`Não foi possível ler ${file.name}`))
    reader.readAsText(file)
  })
}

function lineToComparableString(line?: ParsedHeaderLine) {
  if (!line) return ''

  return JSON.stringify({
    mnemonic: line.mnemonic,
    unit: normalizeSpace(line.unit),
    value: normalizeSpace(line.value),
    description: normalizeSpace(line.description),
  })
}

function compareHeaders(base?: ParsedLas, target?: ParsedLas) {
  if (!base || !target) {
    return {
      isEqual: false,
      differences: [] as Difference[],
    }
  }

  const differences: Difference[] = []
  const baseSections = Object.keys(base.sections)
  const targetSections = Object.keys(target.sections)
  const allSections = Array.from(new Set([...baseSections, ...targetSections]))

  for (const section of allSections) {
    const baseSection = base.sections[section]
    const targetSection = target.sections[section]

    if (!baseSection && targetSection) {
      differences.push({
        type: 'extra-section',
        section,
        message: `Seção ${section} existe no arquivo comparado, mas não existe no arquivo base.`,
      })
      continue
    }

    if (baseSection && !targetSection) {
      differences.push({
        type: 'missing-section',
        section,
        message: `Seção ${section} existe no arquivo base, mas não existe no arquivo comparado.`,
      })
      continue
    }

    const baseMnemonics = Object.keys(baseSection || {})
    const targetMnemonics = Object.keys(targetSection || {})
    const allMnemonics = Array.from(new Set([...baseMnemonics, ...targetMnemonics]))

    for (const mnemonic of allMnemonics) {
      const baseLine = baseSection?.[mnemonic]
      const targetLine = targetSection?.[mnemonic]

      if (!baseLine && targetLine) {
        differences.push({
          type: 'extra-mnemonic',
          section,
          mnemonic,
          message: `O mnemônico ${mnemonic} existe na seção ${section} do arquivo comparado, mas não existe no base.`,
          targetValue: targetLine.raw,
        })
        continue
      }

      if (baseLine && !targetLine) {
        differences.push({
          type: 'missing-mnemonic',
          section,
          mnemonic,
          message: `O mnemônico ${mnemonic} existe na seção ${section} do arquivo base, mas não existe no comparado.`,
          baseValue: baseLine.raw,
        })
        continue
      }

      if (lineToComparableString(baseLine) !== lineToComparableString(targetLine)) {
        differences.push({
          type: 'changed-line',
          section,
          mnemonic,
          message: `O mnemônico ${mnemonic} na seção ${section} possui conteúdo diferente.`,
          baseValue: baseLine?.raw,
          targetValue: targetLine?.raw,
        })
      }
    }
  }

  return {
    isEqual: differences.length === 0,
    differences,
  }
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
    </div>
  )
}

function SectionBadges({ sections }: { sections: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {sections.map((section) => (
        <span
          key={section}
          className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200"
        >
          {section}
        </span>
      ))}
    </div>
  )
}

function FileDropZone({
  title,
  description,
  onSelect,
  multiple = false,
}: {
  title: string
  description: string
  onSelect: (files: FileList | null) => void
  multiple?: boolean
}) {
  const inputRef = useRef<HTMLInputElement | null>(null)

  return (
    <div
      className="rounded-2xl border border-dashed border-white/15 bg-white/5 p-6 transition hover:border-cyan-400/40 hover:bg-white/[0.07]"
      onClick={() => inputRef.current?.click()}
    >
      <div className="flex flex-col items-center text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-cyan-500/10">
          <Upload className="h-6 w-6 text-cyan-300" />
        </div>

        <h3 className="text-lg font-semibold text-white">{title}</h3>
        <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">{description}</p>

        <Input
          ref={inputRef}
          type="file"
          accept=".las,.LAS,text/plain"
          multiple={multiple}
          className="hidden"
          onChange={(e) => {
            onSelect(e.target.files)
            e.currentTarget.value = ''
          }}
        />

        <Button
          type="button"
          variant="outline"
          className="mt-5 border-white/15 bg-white/5 text-white hover:bg-white/10"
          onClick={(e) => {
            e.stopPropagation()
            inputRef.current?.click()
          }}
        >
          Selecionar arquivo{multiple ? 's' : ''}
        </Button>
      </div>
    </div>
  )
} 

export default function App() {
  const [baseFile, setBaseFile] = useState<File | null>(null)
  const [baseParsed, setBaseParsed] = useState<ParsedLas | null>(null)
  const [baseError, setBaseError] = useState<string | null>(null)
  const [comparedFiles, setComparedFiles] = useState<ComparedFile[]>([])

  const comparisonInputRef = useRef<HTMLInputElement | null>(null)

  async function handleBaseUpload(files: FileList | null) {
    const file = files?.[0]
    if (!file) return

    setBaseFile(file)
    setBaseError(null)

    try {
      const content = await readFileAsText(file)
      const parsed = parseLasHeader(content, file.name)
      setBaseParsed(parsed)
    } catch (error) {
      setBaseParsed(null)
      setBaseError(error instanceof Error ? error.message : 'Erro ao ler arquivo base.')
    }
  }

  async function handleComparisonUpload(files: FileList | null) {
    const selectedFiles = Array.from(files || [])
    if (!selectedFiles.length) return

    const incoming: ComparedFile[] = selectedFiles.map((file, index) => ({
      id: `${file.name}-${file.size}-${file.lastModified}-${Date.now()}-${index}`,
      file,
      loading: true,
    }))

    setComparedFiles((prev) => [...prev, ...incoming])

    for (const item of incoming) {
      try {
        const content = await readFileAsText(item.file)
        const parsed = parseLasHeader(content, item.file.name)

        setComparedFiles((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? { ...entry, parsed, loading: false, error: undefined }
              : entry,
          ),
        )
      } catch (error) {
        setComparedFiles((prev) =>
          prev.map((entry) =>
            entry.id === item.id
              ? {
                  ...entry,
                  loading: false,
                  error:
                    error instanceof Error
                      ? error.message
                      : `Erro ao ler ${item.file.name}`,
                }
              : entry,
          ),
        )
      }
    }
  }

  function removeComparedFile(id: string) {
    setComparedFiles((prev) => prev.filter((item) => item.id !== id))
  }

  function clearAll() {
    setBaseFile(null)
    setBaseParsed(null)
    setBaseError(null)
    setComparedFiles([])
  }

  const summary = useMemo(() => {
    const completed = comparedFiles.filter((item) => item.parsed && !item.loading)
    const equalCount = completed.filter((item) =>
      compareHeaders(baseParsed || undefined, item.parsed).isEqual,
    ).length
    const differentCount = completed.length - equalCount

    return {
      total: comparedFiles.length,
      completed: completed.length,
      equalCount,
      differentCount,
    }
  }, [comparedFiles, baseParsed])

  return (
  <main className="min-h-screen bg-[#0b1020] text-white">
    <div className="mx-auto max-w-7xl px-4 py-8 md:px-6 lg:px-8">
      <header className="mb-8 rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl shadow-black/20">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
              Comparador de Header LAS
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-300 md:text-lg">
              Faça upload de um arquivo base e compare o header dele com um ou vários
              outros arquivos LAS. O app mostra se o header é igual e destaca as
              diferenças por seção e mnemônico.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={clearAll}
              className="border-white/15 bg-white/5 text-white hover:bg-white/10"
            >
              Limpar tudo
            </Button>

            <Button
              type="button"
              onClick={() => comparisonInputRef.current?.click()}
              disabled={!baseParsed}
              className="bg-cyan-500 text-slate-950 hover:bg-cyan-400"
            >
              <Plus className="mr-2 h-4 w-4" />
              Adicionar arquivos
            </Button>

            <Input
              ref={comparisonInputRef}
              type="file"
              accept=".las,.LAS,text/plain"
              multiple
              className="hidden"
              onChange={(e) => {
                handleComparisonUpload(e.target.files)
                e.currentTarget.value = ''
              }}
            />
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="space-y-6">
          <section className="rounded-3xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-4 text-lg font-semibold">Arquivo base</h2>

            <FileDropZone
              title="Upload do arquivo base"
              description="Esse será o arquivo de referência para comparar os outros headers LAS."
              onSelect={handleBaseUpload}
            />

            {baseFile && (
              <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-xl bg-white/5 p-2">
                    <FileText className="h-5 w-5 text-cyan-300" />
                  </div>

                  <div className="min-w-0">
                    <p className="break-all font-medium text-white">{baseFile.name}</p>
                    <p className="mt-1 text-sm text-slate-400">
                      {(baseFile.size / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>
              </div>
            )}

            {baseError && (
              <div className="mt-4 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-200">
                {baseError}
              </div>
            )}

            {baseParsed && (
              <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-white">
                    Header lido com sucesso
                  </span>
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
                    {baseParsed.orderedSections.length} seções
                  </span>
                </div>

                <SectionBadges sections={baseParsed.orderedSections} />
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-white/10 bg-white/5 p-5">
            <h2 className="mb-4 text-lg font-semibold">Resumo</h2>

            <div className="grid grid-cols-2 gap-3">
              <SummaryCard label="Arquivos" value={summary.total} />
              <SummaryCard label="Processados" value={summary.completed} />
              <SummaryCard label="Iguais" value={summary.equalCount} />
              <SummaryCard label="Diferenças" value={summary.differentCount} />
            </div>
          </section>
        </aside>

        <section className="space-y-6">
          {!comparedFiles.length && (
            <section className="rounded-3xl border border-white/10 bg-white/5 p-5">
              <FileDropZone
                title="Upload dos arquivos para comparação"
                description="Você pode selecionar vários arquivos LAS de uma vez ou ir adicionando depois."
                onSelect={handleComparisonUpload}
                multiple
              />
            </section>
          )}

          {comparedFiles.map((item) => {
            const result = compareHeaders(baseParsed || undefined, item.parsed)

            return (
              <article
                key={item.id}
                className="rounded-3xl border border-white/10 bg-white/5 p-5"
              >
                <div className="flex flex-col gap-4 border-b border-white/10 pb-5 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <h3 className="break-all text-2xl font-semibold text-white">
                      {item.file.name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-400">
                      {(item.file.size / 1024).toFixed(1)} KB
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    {item.loading ? (
                      <span className="rounded-full bg-slate-500/15 px-3 py-1 text-xs font-medium text-slate-300">
                        Processando...
                      </span>
                    ) : item.error ? (
                      <span className="rounded-full bg-red-500/15 px-3 py-1 text-xs font-medium text-red-300">
                        Erro
                      </span>
                    ) : result.isEqual ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Igual
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-300">
                        <XCircle className="h-3.5 w-3.5" />
                        Diferente
                      </span>
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeComparedFile(item.id)}
                      className="text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-5 space-y-5">
                  {item.loading && (
                    <div className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-slate-300">
                      Lendo arquivo e extraindo header...
                    </div>
                  )}

                  {item.error && (
                    <div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-200">
                      {item.error}
                    </div>
                  )}

                  {!item.loading && !item.error && !baseParsed && (
                    <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4 text-sm text-amber-200">
                      Faça upload do arquivo base para iniciar a comparação.
                    </div>
                  )}

                  {!item.loading && !item.error && baseParsed && item.parsed && (
                    <>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <SummaryCard
                          label="Seções"
                          value={item.parsed.orderedSections.length}
                        />
                        <SummaryCard
                          label="Diferenças"
                          value={result.differences.length}
                        />
                        <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                          <p className="text-xs uppercase tracking-wide text-slate-400">
                            Status
                          </p>
                          <p className="mt-2 text-2xl font-semibold text-white">
                            {result.isEqual ? 'Igual' : 'Diferente'}
                          </p>
                        </div>
                      </div>

                      {result.isEqual ? (
                        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                          <div className="flex items-start gap-3">
                            <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-300" />
                            <div>
                              <p className="font-medium text-emerald-200">
                                Headers compatíveis
                              </p>
                              <p className="mt-1 text-sm leading-6 text-emerald-100/90">
                                O arquivo comparado possui as mesmas seções e os mesmos
                                mnemônicos do arquivo base, com os mesmos conteúdos no
                                header.
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-4">
                          <div className="flex items-start gap-3">
                            <AlertCircle className="mt-0.5 h-5 w-5 text-amber-300" />
                            <div>
                              <p className="font-medium text-amber-200">
                                Diferenças encontradas
                              </p>
                              <p className="mt-1 text-sm leading-6 text-amber-100/90">
                                Abaixo estão as diferenças do header entre o arquivo base e
                                este arquivo.
                              </p>
                            </div>
                          </div>
                        </div>
                      )}

                      {!!result.differences.length && (
                        <div className="rounded-2xl border border-white/10 bg-black/20">
                          <div className="border-b border-white/10 px-4 py-3">
                            <h4 className="text-sm font-semibold text-white">
                              Diferenças detalhadas
                            </h4>
                          </div>

                          <ScrollArea className="h-[520px]">
                            <div className="space-y-4 p-4">
                              {result.differences.map((difference, index) => (
                                <div
                                  key={`${difference.section}-${difference.mnemonic || 'section'}-${index}`}
                                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                                >
                                  <div className="mb-3 flex flex-wrap gap-2">
                                    <span className="rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200">
                                      {difference.section}
                                    </span>

                                    {difference.mnemonic ? (
                                      <span className="rounded-full border border-violet-400/20 bg-violet-400/10 px-3 py-1 text-xs font-medium text-violet-200">
                                        {difference.mnemonic}
                                      </span>
                                    ) : null}
                                  </div>

                                  <p className="text-sm font-medium leading-6 text-white">
                                    {difference.message}
                                  </p>

                                  {(difference.baseValue || difference.targetValue) && (
                                    <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">
                                      <div className="rounded-xl border border-white/10 bg-[#10182d] p-4">
                                        <p className="mb-2 text-xs uppercase tracking-wide text-slate-400">
                                          Base
                                        </p>
                                        <p className="break-words font-mono text-sm text-slate-200">
                                          {difference.baseValue || '—'}
                                        </p>
                                      </div>

                                      <div className="rounded-xl border border-white/10 bg-[#10182d] p-4">
                                        <p className="mb-2 text-xs uppercase tracking-wide text-slate-400">
                                          Comparado
                                        </p>
                                        <p className="break-words font-mono text-sm text-slate-200">
                                          {difference.targetValue || '—'}
                                        </p>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </ScrollArea>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </section>
      </div>
    </div>
  </main>
)
}