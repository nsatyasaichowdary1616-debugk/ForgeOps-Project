import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Database,
  FileCode2,
  FileText,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { api, ApiError } from "../services/apiClient";
import type { KnowledgeDocument, KnowledgeQueryResponse } from "../types/api";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExt(filename: string): string {
  const parts = filename.split(".");
  return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : "TXT";
}

export function KnowledgePage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canUpload = user?.role !== "viewer";
  const canDelete = user?.role === "admin" || user?.role === "approver";
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [docSearch, setDocSearch] = useState("");
  const [docCategoryFilter, setDocCategoryFilter] = useState("all");
  const [category, setCategory] = useState("runbook");
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [query, setQuery] = useState("");
  const [querying, setQuerying] = useState(false);
  const [ragResult, setRagResult] = useState<KnowledgeQueryResponse | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDocs = async () => {
    setLoading(true);
    setError(null);
    try {
      setDocs(await api.listDocuments());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDocs();
  }, []);

  const filteredDocs = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return docs.filter((d) => {
      if (docCategoryFilter !== "all" && d.category !== docCategoryFilter) {
        return false;
      }
      if (q && !d.filename.toLowerCase().includes(q) && !d.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [docs, docSearch, docCategoryFilter]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const doc = await api.uploadDocument(file, category);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      notify(`Indexed ${doc.filename} (${doc.chunk_count} chunks)`, "success");
      await loadDocs();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Upload failed.";
      setError(msg);
      notify(msg, "error");
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  };

  const handleDelete = async (docId: string) => {
    setError(null);
    try {
      await api.deleteDocument(docId);
      notify("Document removed from Knowledge Center.", "info");
      await loadDocs();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Delete failed.";
      setError(msg);
      notify(msg, "error");
    }
  };

  const handleQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setQuerying(true);
    setError(null);
    try {
      setRagResult(await api.queryKnowledge(query));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Knowledge query failed.");
    } finally {
      setQuerying(false);
    }
  };

  const totalChunks = docs.reduce((acc, d) => acc + d.chunk_count, 0);

  return (
    <div>
      <PageHeader
        eyebrow="RAG Studio · Vector Indexing"
        title="Enterprise Knowledge Center"
        subtitle="Ingest PDF, TXT, and Markdown operational runbooks into vector storage with verifiable citation traceability."
        actions={
          <div className="flex items-center gap-2 rounded-lg border border-[#18181B]/14 bg-[#FCFBF7] px-3 py-1.5 font-mono text-[11px] text-[#52525B] tabular-nums">
            <Database className="h-3.5 w-3.5 text-[#9A6B2F]" />
            <span>{docs.length} docs</span>
            <span className="text-[#18181B]/25">·</span>
            <span className="font-medium text-[#7D5522]">{totalChunks} chunks</span>
          </div>
        }
      />

      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Ingestion + Document Library */}
        <div className="space-y-6 lg:col-span-5">
          {canUpload && (
            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                  <Upload className="h-4 w-4 text-[#9A6B2F]" />
                  Ingest Knowledge Document
                </h2>
                <span className="font-mono text-[10px] uppercase text-[#52525B]">
                  PDF · TXT · MD (max 10 MB)
                </span>
              </div>

              <form onSubmit={handleUpload} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(["runbook", "policy", "sop", "architecture"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`rounded-lg border py-1.5 font-medium capitalize transition ${
                        category === cat
                          ? "border-[#9A6B2F] bg-[#F6F1E5] text-[#7D5522]"
                          : "border-[#18181B]/14 bg-[#F6F3EC] text-[#52525B] hover:text-[#18181B]"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-xl border border-dashed p-5 text-center transition ${
                    dragActive
                      ? "border-[#9A6B2F] bg-[#F6F1E5]"
                      : "border-[#18181B]/22 bg-[#F6F3EC]/70 hover:border-[#9A6B2F]"
                  }`}
                >
                  <Upload className="mx-auto mb-2 h-6 w-6 text-[#9A6B2F]" />
                  {file ? (
                    <div>
                      <p className="font-medium text-[#18181B]">{file.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-[#52525B]">
                        {formatBytes(file.size)} · Ready to chunk &amp; embed
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="font-medium text-[#18181B]">
                        Drag &amp; drop a document here, or click to browse
                      </p>
                      <p className="mt-1 text-[11px] text-[#52525B]">
                        Supports `.pdf`, `.txt`, and `.md` runbooks
                      </p>
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="sr-only"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!file || uploading}
                  className="w-full rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-3 py-2.5 font-semibold text-[#FCFBF7] transition hover:bg-[#7D5522] disabled:opacity-50"
                >
                  {uploading ? "Chunking & Embedding..." : "Index Document"}
                </button>
              </form>
            </Card>
          )}

          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-base font-semibold text-[#18181B]">
                Indexed Documents ({filteredDocs.length})
              </h2>
              <select
                value={docCategoryFilter}
                onChange={(e) => setDocCategoryFilter(e.target.value)}
                className="rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] px-2.5 py-1 text-[11px] text-[#18181B]"
              >
                <option value="all">All Categories</option>
                <option value="runbook">Runbook</option>
                <option value="policy">Policy</option>
                <option value="sop">SOP</option>
                <option value="architecture">Architecture</option>
              </select>
            </div>

            <div className="relative mb-3">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#52525B]" />
              <input
                value={docSearch}
                onChange={(e) => setDocSearch(e.target.value)}
                placeholder="Filter document library..."
                className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] py-2 pl-8 pr-3 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
              />
            </div>

            {loading ? (
              <LoadingState label="Loading documents..." />
            ) : filteredDocs.length === 0 ? (
              <EmptyState
                icon={<BookOpen className="h-5 w-5" />}
                title="No matching documents"
                description="Upload a PDF, TXT, or Markdown runbook to populate your RAG vector library."
              />
            ) : (
              <div className="max-h-[420px] space-y-2.5 overflow-y-auto pr-1">
                {filteredDocs.map((doc) => {
                  const ext = getFileExt(doc.filename);
                  const Icon = ext === "MD" ? FileCode2 : FileText;
                  return (
                    <div
                      key={doc.id}
                      className="flex items-start justify-between gap-2.5 rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-3 text-xs transition hover:border-[#9A6B2F]/45"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#9A6B2F]/30 bg-[#FCFBF7] text-[#9A6B2F]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[#18181B]">
                            {doc.filename}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#52525B] tabular-nums">
                            <span className="rounded border border-[#18181B]/12 bg-[#FCFBF7] px-1.5 py-0.5 text-[#18181B]">
                              {ext}
                            </span>
                            <span>{doc.category}</span>
                            <span>·</span>
                            <span>{doc.chunk_count} chunks</span>
                            <span>·</span>
                            <span>{formatBytes(doc.byte_size)}</span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <StatusBadge value={doc.status} />
                            <span className="font-mono text-[10px] text-[#52525B]">
                              {doc.embedding_provider}
                            </span>
                          </div>
                        </div>
                      </div>
                      {canDelete && (
                        <button
                          onClick={() => void handleDelete(doc.id)}
                          title="Delete document"
                          className="rounded p-1.5 text-[#52525B] transition hover:bg-[#9F2B2B]/12 hover:text-[#9F2B2B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Right Column: Semantic RAG Studio */}
        <Card className="p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-base font-semibold text-[#18181B]">
                <Sparkles className="h-4 w-4 text-[#9A6B2F]" />
                Semantic Retrieval &amp; RAG Studio
              </h2>
              <p className="mt-0.5 text-xs text-[#52525B]">
                Ask operational questions and inspect vector similarity scores and source passages.
              </p>
            </div>
          </div>

          <form onSubmit={handleQuery} className="mb-5 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask an operational question (e.g. How to handle payments-api UPSTREAM_502?)"
                className="w-full rounded-lg border border-[#18181B]/16 bg-[#F6F3EC] py-2.5 pl-9 pr-3 text-xs text-[#18181B] outline-none focus:border-[#9A6B2F]"
              />
            </div>
            <button
              type="submit"
              disabled={querying || query.trim().length < 3}
              className="rounded-lg border border-[#9A6B2F] bg-[#9A6B2F] px-5 py-2.5 text-xs font-semibold text-[#FCFBF7] transition hover:bg-[#7D5522] disabled:opacity-50"
            >
              {querying ? "Searching..." : "Query RAG"}
            </button>
          </form>

          {!ragResult ? (
            <EmptyState
              icon={<Sparkles className="h-5 w-5 text-[#9A6B2F]" />}
              title="Ready for Grounded Retrieval"
              description="Submit a question above to retrieve top-k matching chunks from indexed documents with similarity scores and inline citations."
            />
          ) : (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#9A6B2F]/35 bg-[#F6F1E5] p-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono font-semibold uppercase tracking-wider text-[#7D5522]">
                    Grounded Answer
                  </span>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={ragResult.answer_mode} />
                    <span className="rounded border border-[#18181B]/12 bg-[#FCFBF7] px-2 py-0.5 font-mono text-[10px] text-[#52525B]">
                      {ragResult.embedding_provider}
                    </span>
                  </div>
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-[#18181B]">
                  {ragResult.answer}
                </p>
              </div>

              <div>
                <h3 className="mb-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                  Source Passages &amp; Citations ({ragResult.citations.length})
                </h3>
                {ragResult.citations.length === 0 ? (
                  <div className="rounded-lg border border-[#18181B]/10 bg-[#F6F3EC] p-4 text-xs text-[#52525B]">
                    No matching passages met the retrieval similarity threshold. Try indexing a relevant runbook or refining your query terms.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {ragResult.citations.map((cit, idx) => (
                      <div
                        key={cit.chunk_id}
                        className="rounded-lg border border-[#18181B]/12 bg-[#F6F3EC] p-4 text-xs transition hover:border-[#9A6B2F]/55"
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-medium text-[#7D5522]">
                            [{idx + 1}] {cit.filename} · chunk #{cit.chunk_index}
                            {cit.page ? ` · page ${cit.page}` : ""}
                          </span>
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#EFEAE0]">
                              <div
                                className="h-full rounded-full bg-[#2E6F5E]"
                                style={{
                                  width: `${Math.min(100, Math.round(cit.score * 100))}%`,
                                }}
                              />
                            </div>
                            <span className="font-mono text-[11px] font-medium text-[#2E6F5E] tabular-nums">
                              score {cit.score}
                            </span>
                          </div>
                        </div>
                        <p className="leading-relaxed text-[#18181B]">{cit.passage}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
