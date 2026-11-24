import { useCallback, useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

import { formatOrganizationType, getCsrDisplayName } from "../../constants/crm";
import PanelLayout from "../../layouts/PanelLayout";
import { listCrmSalesRecordLogs } from "../../services/api";
import { capitalizeWords } from "../../utils/textFormat";

const formatLoggedInstant = (value) => {
  if (!value) {
    return { date: "—", time: "—" };
  }

  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    return { date: "—", time: "—" };
  }

  return {
    date: instant.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }),
    time: instant.toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }),
  };
};

const getLogChanges = (log) => {
  if (log.changes?.length) {
    return log.changes;
  }

  if (log.previousSaleDate || log.newSaleDate) {
    return [
      {
        field: "saleDate",
        label: "Sale date and time",
        before: log.previousSaleDate,
        after: log.newSaleDate,
      },
    ];
  }

  return [];
};

const formatLoggedValue = (change, key) => {
  const value = change?.[key];

  if (!value) {
    return "—";
  }

  if (change.field === "saleDate") {
    const date = new Date(value);

    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString();
    }
  }

  if (change.field === "organizationType") {
    return formatOrganizationType(value);
  }

  return value;
};

const isDeletionLog = (log) => log.changes?.some((change) => change.field === "deleted");

const getLogActionSummary = (log) => {
  const changes = getLogChanges(log);

  if (isDeletionLog(log)) {
    return "Sale deleted";
  }

  if (!changes.length) {
    return "Change recorded";
  }

  if (changes.length === 1) {
    return changes[0].label;
  }

  return `${changes.length} fields updated`;
};

const getBookTitlesSummary = (log) => {
  const titles = String(log.bookTitles || "").trim();

  if (!titles) {
    return "No book titles on file";
  }

  const parts = titles.split(",").map((part) => part.trim()).filter(Boolean);

  if (parts.length > 1) {
    return `${parts[0]} + ${parts.length - 1} more`;
  }

  return parts[0] || titles;
};

const DetailField = ({ label, children, className = "" }) => (
  <div className={className}>
    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
    <dd className="mt-1 text-sm text-slate-900">{children}</dd>
  </div>
);

const ChangeDiff = ({ change }) => {
  const isDelete = change.field === "deleted";
  const isLongText =
    change.field === "books" ||
    change.field === "deleted" ||
    String(change.before || "").length > 80 ||
    String(change.after || "").length > 80;

  return (
    <div
      className={`rounded-xl border px-4 py-3 ${
        isDelete ? "border-red-200 bg-red-50/50" : "border-slate-200 bg-white"
      }`}
    >
      <p className={`text-sm font-semibold ${isDelete ? "text-red-800" : "text-slate-950"}`}>
        {change.label}
      </p>
      {isDelete ? (
        <p
          className={`mt-2 text-sm leading-relaxed text-slate-600 ${
            isLongText ? "break-words" : ""
          }`}
        >
          {formatLoggedValue(change, "before")}
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Before</p>
            <p className={`mt-1 text-sm text-slate-600 ${isLongText ? "break-words" : ""}`}>
              {formatLoggedValue(change, "before")}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">After</p>
            <p className={`mt-1 text-sm font-semibold text-emerald-800 ${isLongText ? "break-words" : ""}`}>
              {formatLoggedValue(change, "after")}
            </p>
          </div>
        </div>
      )}
      {isDelete && (
        <p className="mt-3 text-xs font-bold uppercase tracking-wide text-red-700">
          {formatLoggedValue(change, "after")}
        </p>
      )}
    </div>
  );
};

const SalesChangeLogEntry = ({ log, expanded, onToggle }) => {
  const deletion = isDeletionLog(log);
  const changes = getLogChanges(log);
  const { date: changedDate, time: changedTime } = formatLoggedInstant(log.createdAt);
  const organizationName = capitalizeWords(log.schoolName) || "Unknown sale";
  const actionSummary = getLogActionSummary(log);
  const bookSummary = getBookTitlesSummary(log);
  const changedBy = getCsrDisplayName(log.changedBy, log.changedByName || "Unknown");
  const loggedBy = getCsrDisplayName(log.owner, log.ownerName || "Unknown");

  return (
    <article
      className={`overflow-hidden rounded-2xl border shadow-sm ${
        deletion
          ? "border-red-200 bg-white shadow-red-900/5"
          : "border-slate-200 bg-white shadow-emerald-900/5"
      }`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className={`w-full p-4 text-left transition sm:p-5 ${
          expanded
            ? deletion
              ? "bg-red-50/70"
              : "bg-emerald-50/60"
            : "hover:bg-slate-50"
        }`}
      >
        <div className="grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-2 sm:grid-cols-[auto_minmax(0,1.1fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-x-4">
          <ChevronDown
            className={`mt-0.5 h-5 w-5 shrink-0 text-slate-400 transition ${
              expanded ? "rotate-180" : ""
            }`}
            aria-hidden
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold leading-snug text-slate-950 sm:text-lg">
                {organizationName}
              </h3>
              {deletion && (
                <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                  Deleted
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-medium text-slate-600 sm:hidden">{actionSummary}</p>
          </div>
          <div className="col-span-2 min-w-0 pl-8 sm:col-span-1 sm:pl-0">
            <p className="truncate text-sm text-slate-600">
              {log.organizationType ? formatOrganizationType(log.organizationType) : "Sale"}
              {log.location ? (
                <>
                  <span className="text-slate-300"> · </span>
                  {log.location}
                </>
              ) : null}
            </p>
            <p className="mt-0.5 truncate text-sm text-slate-500">{bookSummary}</p>
            <p className="mt-1 text-xs text-slate-400 sm:hidden">
              {changedBy} · {changedDate}
            </p>
          </div>
          <div className="col-span-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-2 pl-8 sm:col-span-1 sm:flex-col sm:items-end sm:justify-center sm:border-0 sm:pt-0 sm:pl-0 sm:text-right">
            <p
              className={`text-sm font-semibold ${deletion ? "text-red-700" : "text-emerald-700"}`}
            >
              {actionSummary}
            </p>
            <p className="hidden text-xs text-slate-500 sm:block">{changedBy}</p>
            <p className="text-xs text-slate-400">
              {changedDate}
              <span className="hidden sm:inline"> · {changedTime}</span>
            </p>
          </div>
        </div>
      </button>

      {expanded && (
        <div
          className={`border-t px-4 pb-5 pt-4 sm:px-5 ${
            deletion ? "border-red-100 bg-red-50/30" : "border-slate-200 bg-slate-50/40"
          }`}
        >
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <DetailField label="Changed on">
              {changedDate} · {changedTime}
            </DetailField>
            <DetailField label="Changed by">{changedBy}</DetailField>
            <DetailField label="Originally logged by">{loggedBy}</DetailField>
            <DetailField label="Action">
              <span className={deletion ? "font-semibold text-red-700" : "font-semibold text-emerald-700"}>
                {actionSummary}
              </span>
            </DetailField>
            <DetailField label="Organization">
              {log.organizationType ? formatOrganizationType(log.organizationType) : "—"}
            </DetailField>
            <DetailField label="Name">{organizationName}</DetailField>
            <DetailField label="Location">{log.location || "—"}</DetailField>
            <DetailField label="Book titles">{log.bookTitles || "—"}</DetailField>
          </dl>

          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <p className="border-b border-slate-100 px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
              What changed
            </p>
            <div className="space-y-3 p-4">
              {changes.length ? (
                changes.map((change) => (
                  <ChangeDiff key={`${log._id}-${change.field}-${change.label}`} change={change} />
                ))
              ) : (
                <p className="text-sm text-slate-600">No field-level details were saved for this entry.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
};

const CrmSalesRecordLogsPage = () => {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [expandedLogIds, setExpandedLogIds] = useState(() => new Set());

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await listCrmSalesRecordLogs({
        page,
        limit: 15,
        search: appliedSearch.trim() || undefined,
      });

      setLogs(data.logs || []);
      setPagination(data.pagination || { page: 1, pages: 1, total: 0 });
    } catch (apiError) {
      setError(apiError.response?.data?.message || "Failed to load sales change logs.");
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    setExpandedLogIds(new Set());
  }, [page, appliedSearch]);

  const handleSearchSubmit = (event) => {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search);
  };

  const toggleLogExpanded = (logId) => {
    setExpandedLogIds((current) => {
      const next = new Set(current);
      if (next.has(logId)) {
        next.delete(logId);
      } else {
        next.add(logId);
      }
      return next;
    });
  };

  return (
    <PanelLayout title="Sales Change Log">
      {error && (
        <p className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg shadow-emerald-900/5">
        <div>
          <h2 className="text-xl font-bold text-slate-950">Audit log</h2>
          <p className="mt-1 text-sm text-slate-600">
            {pagination.total
              ? `${pagination.total} logged change${pagination.total === 1 ? "" : "s"}. Click an entry to expand before/after details.`
              : "Every sales record edit or deletion made by a CSR admin is recorded here."}
          </p>
        </div>

        <form className="mt-5 flex flex-col gap-3 sm:flex-row" onSubmit={handleSearchSubmit}>
          <input
            type="search"
            placeholder="Search organization, location, title, or who changed it..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center rounded-full bg-emerald-700 px-6 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800"
          >
            Search
          </button>
        </form>

        <div className="mt-6" role="list" aria-label="Sales change log entries">
          {loading ? (
            <p className="py-8 text-center text-sm text-slate-600">Loading change logs...</p>
          ) : logs.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-600">
              No sales record changes have been logged yet.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {logs.map((log) => (
                <div key={log._id} role="listitem">
                  <SalesChangeLogEntry
                    log={log}
                    expanded={expandedLogIds.has(log._id)}
                    onToggle={() => toggleLogExpanded(log._id)}
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        {pagination.pages > 1 && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Page {pagination.page} of {pagination.pages}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setPage((current) => Math.min(pagination.pages, current + 1))}
                disabled={page >= pagination.pages}
                className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </PanelLayout>
  );
};

export default CrmSalesRecordLogsPage;