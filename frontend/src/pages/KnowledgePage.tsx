import React, { useEffect, useState } from "react";
import { FileText, Search, Trash2, Upload } from "lucide-react";
import {
  Card,
  ErrorBanner,
  LoadingState,
  PageHeader,
  StatusBadge,
} from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { api, ApiError } from "../services/apiClient";
import type { KnowledgeDocument, KnowledgeQueryResponse } from "../types/api";

export function KnowledgePage() {
  const { user } = useAuth();
  const { notify } = useToast();
  const canUpload = user?.role !== "viewer";
  const canDelete = user?.role === "admin" || user?.role === "approver";

  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [category, setCategory] = useState("runbook");
  const [file, setFile] = useState<File | null>(null);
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

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const doc = await api.uploadDocument(file, category);
      setFile(null);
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

  return (
    <div>
      <PageHeader
        title="Enterprise Knowledge Center"
        subtitle="Ingest PDF and TXT/MD runbooks into pgvector and run grounded semantic RAG queries with citations."
      />
      <ErrorBanner message={error} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Upload + Indexed Docs */}
        <div className="space-y-6">
          {canUpload && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
                <Upload className="h-4 w-4 text-cyan-400" />
                Ingest Document (PDF / TXT)
              </h2>
              <form onSubmit={handleUpload} className="space-y-3 text-xs">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-[#080B11] px-3 py-2 text-slate-200"
                >
                  <option value="runbook">Runbook</option>
                  <option value="policy">Policy</option>
                  <option value="sop">SOP</option>
                  <option value="architecture">Architecture</option>
                </select>
                <input
                  type="file"
                  accept=".pdf,.txt,.md"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="w-full rounded-lg border border-slate-800 bg-[#080B11] p-2 text-slate-300 file:mr-3 file:rounded file:border-0 file:bg-cyan-500/20 file:px-2.5 file:py-1 file:text-xs file:text-cyan-300"
                />
                <button
                  type="submit"
                  disabled={!file || uploading}
                  className="w-full rounded-lg bg-cyan-500 px-3 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {uploading ? "Chunking & Embedding..." : "Index Document"}
                </button>
              </form>
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-200">
              Indexed Documents ({docs.length})
            </h2>
            {loading ? (
              <LoadingState label="Loading documents..." />
            ) : docs.length === 0 ? (
              <p className="text-xs text-slate-500">No documents indexed yet.</p>
            ) : (
              <div className="space-y-2.5">
                {docs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-[#080B11] p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-medium text-slate-200">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                        {doc.filename}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-slate-500">
                        {doc.category} · {doc.chunk_count} chunks · {doc.embedding_provider}
                      </p>
                    </div>
                    {canDelete && (
                      <button
                        onClick={() => void handleDelete(doc.id)}
                        title="Delete document"
                        className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* Grounded RAG Search */}
        <Card className="p-6 lg:col-span-2">
          <h2 className="mb-4 text-sm font-semibold text-slate-200">
            Semantic Retrieval & Grounded Answering
          </h2>
          <form onSubmit={handleQuery} className="mb-6 flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ask an operational question (e.g. How to handle payments-api UPSTREAM_502?)"
                className="w-full rounded-lg border border-slate-800 bg-[#080B11] py-2 pl-9 pr-3 text-xs text-slate-100 outline-none focus:border-cyan-500/60"
              />
            </div>
            <button
              type="submit"
              disabled={querying || query.trim().length < 3}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {querying ? "Searching..." : "Query RAG"}
            </button>
          </form>

          {ragResult && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-800 bg-[#080B11] p-4">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-cyan-300">
                    Grounded Answer
                  </span>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={ragResult.answer_mode} />
                    <span className="font-mono text-slate-500">
                      {ragResult.embedding_provider}
                    </span>
                  </div>
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-200">
                  {ragResult.answer}
                </p>
              </div>

              <div>
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Source Passages & Citations ({ragResult.citations.length})
                </h3>
                {ragResult.citations.length === 0 ? (
                  <p className="text-xs text-slate-500">No matching passages found.</p>
                ) : (
                  <div className="space-y-3">
                    {ragResult.citations.map((cit, idx) => (
                      <div
                        key={cit.chunk_id}
                        className="rounded-lg border border-slate-800 bg-[#080B11] p-3.5 text-xs"
                      >
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="font-mono font-medium text-cyan-300">
                            [{idx + 1}] {cit.filename} · chunk #{cit.chunk_index}
                            {cit.page ? ` · page ${cit.page}` : ""}
                          </span>
                          <span className="font-mono text-[11px] text-emerald-300">
                            score {cit.score}
                          </span>
                        </div>
                        <p className="leading-relaxed text-slate-300">{cit.passage}</p>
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
