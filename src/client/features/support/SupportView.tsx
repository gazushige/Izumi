import { useEffect, useMemo, useState } from "react";
import type { Dict } from "../../types";

type SupportTab = "support" | "reports" | "feedback";

type TicketStatus = "open" | "in_progress" | "waiting" | "resolved" | "closed";
type TicketPriority = "low" | "medium" | "high" | "urgent";
type TicketCategory = "account" | "billing" | "gameplay" | "bug" | "other";

interface TicketMessage {
  id: string;
  authorType: "player" | "staff";
  authorUserId: string | null;
  authorName: string;
  body: string;
  createdAt: string | null;
}

interface Ticket {
  id: string;
  playerId: string;
  playerName: string;
  dayKey: string;
  category: TicketCategory;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignedToUserId: string | null;
  assigneeName: string | null;
  internalNote: string;
  createdAt: string | null;
  updatedAt: string | null;
  messages: TicketMessage[];
}

type ReportReason = "cheating" | "harassment" | "inappropriate_name" | "spam" | "other";
type ReportStatus = "new" | "investigating" | "action_taken" | "dismissed";
type ReportSeverity = "low" | "medium" | "high" | "critical";

interface ReportItem {
  id: string;
  reporterPlayerId: string;
  reporterName: string;
  targetPlayerId: string;
  targetName: string;
  reason: ReportReason;
  severity: ReportSeverity;
  status: ReportStatus;
  summary: string;
  evidence: string | null;
  handledByUserId: string | null;
  handledByName: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

type FeedbackType = "bug" | "suggestion" | "opinion" | "other";
type FeedbackStatus = "new" | "reviewing" | "planned" | "done" | "declined";

interface FeedbackItem {
  id: string;
  playerId: string;
  playerName: string;
  type: FeedbackType;
  feedbackTitle: string;
  body: string;
  rating: number | null;
  status: FeedbackStatus;
  adminNote: string;
  linkedIssue: string;
  createdAt: string | null;
  updatedAt: string | null;
}

function Badge({ className, label }: { className: string; label: string }) {
  return <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${className}`}>{label}</span>;
}

const ticketStatusMeta: Record<TicketStatus, { label: string; cls: string }> = {
  open: { label: "Open", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  in_progress: { label: "In Progress", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  waiting: { label: "Waiting", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  resolved: { label: "Resolved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  closed: { label: "Closed", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};
const priorityMeta: Record<TicketPriority, { label: string; cls: string }> = {
  low: { label: "LOW", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  medium: { label: "MEDIUM", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  high: { label: "HIGH", cls: "bg-orange-50 text-orange-700 border-orange-200" },
  urgent: { label: "URGENT", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};
const reportStatusMeta: Record<ReportStatus, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  investigating: { label: "Investigating", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  action_taken: { label: "Action Taken", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  dismissed: { label: "Dismissed", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};
const severityMeta: Record<ReportSeverity, { label: string; cls: string }> = {
  low: { label: "LOW", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  medium: { label: "MEDIUM", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  high: { label: "HIGH", cls: "bg-orange-50 text-orange-700 border-orange-200" },
  critical: { label: "CRITICAL", cls: "bg-rose-50 text-rose-700 border-rose-200" },
};
const feedbackStatusMeta: Record<FeedbackStatus, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  reviewing: { label: "Reviewing", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  planned: { label: "Planned", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  done: { label: "Done", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  declined: { label: "Declined", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

const reasonLabel: Record<ReportReason, string> = { cheating: "Cheating", harassment: "Harassment", inappropriate_name: "Inappropriate Name", spam: "Spam", other: "Other" };
const categoryLabel: Record<TicketCategory, string> = { account: "Account", billing: "Billing", gameplay: "Gameplay", bug: "Bug", other: "Other" };
const feedbackTypeLabel: Record<FeedbackType, string> = { bug: "Bug", suggestion: "Suggestion", opinion: "Opinion", other: "Other" };

const REPLY_TEMPLATES = [
  { id: "thanks", label: "Template: Thank you / investigating", body: "Thank you for contacting us. We have received your report and are currently investigating. We will get back to you as soon as we have an update." },
  { id: "need_info", label: "Template: Need more info", body: "Thank you for your report. Could you please provide more details (time, device, and steps to reproduce) so we can investigate further?" },
  { id: "resolved", label: "Template: Resolved", body: "The issue has been resolved. If the problem continues, please contact us again and we will assist you." },
  { id: "cannot", label: "Template: Cannot fulfill", body: "Thank you for your request. After review, we are unable to fulfill this request. We appreciate your understanding." },
];

function fmt(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { headers: { "Content-Type": "application/json" }, ...init });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || data?.success === false) {
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export function SupportView({ dict, titleId, titleName, myUserId, onOpenPlayer }: { dict: Dict; titleId: string; titleName: string; myUserId: string; onOpenPlayer?: (playerId: string) => void }) {
  const [tab, setTab] = useState<SupportTab>("support");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);

  const [ticketQuery, setTicketQuery] = useState("");
  const [ticketStatus, setTicketStatus] = useState<"all" | TicketStatus>("all");
  const [ticketPriority, setTicketPriority] = useState<"all" | TicketPriority>("all");
  const [ticketAssignee, setTicketAssignee] = useState<"all" | "unassigned" | "me">("all");
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyTemplate, setReplyTemplate] = useState("");

  const [reportQuery, setReportQuery] = useState("");
  const [reportStatus, setReportStatus] = useState<"all" | ReportStatus>("all");
  const [reportReason, setReportReason] = useState<"all" | ReportReason>("all");
  const [reportAssignee, setReportAssignee] = useState<"all" | "unassigned" | "me">("all");
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [feedbackQuery, setFeedbackQuery] = useState("");
  const [feedbackStatus, setFeedbackStatus] = useState<"all" | FeedbackStatus>("all");
  const [feedbackType, setFeedbackType] = useState<"all" | FeedbackType>("all");
  const [selectedFeedbackId, setSelectedFeedbackId] = useState<string | null>(null);

  const showNotice = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(null), 2500); };

  const loadAll = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [tRes, rRes, fRes] = await Promise.all([
        api<{ tickets: Ticket[] }>(`/api/admin/support/${titleId}/tickets`),
        api<{ reports: ReportItem[] }>(`/api/admin/support/${titleId}/reports`),
        api<{ feedback: FeedbackItem[] }>(`/api/admin/support/${titleId}/feedback`),
      ]);
      setTickets(tRes.tickets ?? []);
      setReports(rRes.reports ?? []);
      setFeedbacks(fRes.feedback ?? []);
      setSelectedTicketId((prev) => prev && tRes.tickets.some((t) => t.id === prev) ? prev : (tRes.tickets[0]?.id ?? null));
      setSelectedReportId((prev) => prev && rRes.reports.some((r) => r.id === prev) ? prev : (rRes.reports[0]?.id ?? null));
      setSelectedFeedbackId((prev) => prev && fRes.feedback.some((f) => f.id === prev) ? prev : (fRes.feedback[0]?.id ?? null));
    } catch (e: any) {
      setLoadError(e.message || "Failed to load support data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, [titleId]);

  const filteredTickets = useMemo(() => {
    const q = ticketQuery.toLowerCase();
    return tickets.filter((t) => {
      const matchQ = !q || t.id.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q) || t.playerName.toLowerCase().includes(q) || t.playerId.toLowerCase().includes(q);
      const matchStatus = ticketStatus === "all" || t.status === ticketStatus;
      const matchPriority = ticketPriority === "all" || t.priority === ticketPriority;
      const matchAssignee = ticketAssignee === "all" || (ticketAssignee === "unassigned" ? !t.assignedToUserId : t.assignedToUserId === myUserId);
      return matchQ && matchStatus && matchPriority && matchAssignee;
    });
  }, [tickets, ticketQuery, ticketStatus, ticketPriority, ticketAssignee, myUserId]);

  const filteredReports = useMemo(() => {
    const q = reportQuery.toLowerCase();
    return reports.filter((r) => {
      const matchQ = !q || r.id.toLowerCase().includes(q) || r.targetName.toLowerCase().includes(q) || r.targetPlayerId.toLowerCase().includes(q) || r.reporterName.toLowerCase().includes(q);
      const matchStatus = reportStatus === "all" || r.status === reportStatus;
      const matchReason = reportReason === "all" || r.reason === reportReason;
      const matchAssignee = reportAssignee === "all" || (reportAssignee === "unassigned" ? !r.handledByUserId : r.handledByUserId === myUserId);
      return matchQ && matchStatus && matchReason && matchAssignee;
    });
  }, [reports, reportQuery, reportStatus, reportReason, reportAssignee, myUserId]);

  const filteredFeedback = useMemo(() => {
    const q = feedbackQuery.toLowerCase();
    return feedbacks.filter((f) => {
      const matchQ = !q || f.id.toLowerCase().includes(q) || f.feedbackTitle.toLowerCase().includes(q) || f.playerName.toLowerCase().includes(q) || f.playerId.toLowerCase().includes(q);
      const matchStatus = feedbackStatus === "all" || f.status === feedbackStatus;
      const matchType = feedbackType === "all" || f.type === feedbackType;
      return matchQ && matchStatus && matchType;
    });
  }, [feedbacks, feedbackQuery, feedbackStatus, feedbackType]);

  const selectedTicket = tickets.find((t) => t.id === selectedTicketId) ?? filteredTickets[0] ?? null;
  const selectedReport = reports.find((r) => r.id === selectedReportId) ?? filteredReports[0] ?? null;
  const selectedFeedback = feedbacks.find((f) => f.id === selectedFeedbackId) ?? filteredFeedback[0] ?? null;

  const openTicketCount = tickets.filter((t) => t.status === "open" || t.status === "in_progress" || t.status === "waiting").length;
  const pendingReportCount = reports.filter((r) => r.status === "new" || r.status === "investigating").length;
  const newFeedbackCount = feedbacks.filter((f) => f.status === "new" || f.status === "reviewing").length;

  const patchTicket = async (id: string, patch: Partial<Pick<Ticket, "status" | "priority" | "assignedToUserId" | "internalNote">>) => {
    try {
      await api(`/api/admin/support/tickets/${id}`, { method: "PUT", body: JSON.stringify(patch) });
      setTickets((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch, assigneeName: patch.assignedToUserId === undefined ? t.assigneeName : (patch.assignedToUserId === myUserId ? "You" : (patch.assignedToUserId ? t.assigneeName : null)) } : t)));
      showNotice("Ticket updated.");
    } catch (e: any) { showNotice(`Error: ${e.message}`); }
  };

  const sendReply = async () => {
    if (!selectedTicket || !replyDraft.trim()) return;
    try {
      await api(`/api/admin/support/tickets/${selectedTicket.id}/messages`, { method: "POST", body: JSON.stringify({ body: replyDraft.trim() }) });
      setReplyDraft(""); setReplyTemplate("");
      await loadAll();
      showNotice("Reply sent.");
    } catch (e: any) { showNotice(`Error: ${e.message}`); }
  };

  const patchReport = async (id: string, patch: Partial<Pick<ReportItem, "status" | "severity" | "handledByUserId">>) => {
    try {
      await api(`/api/admin/support/reports/${id}`, { method: "PUT", body: JSON.stringify(patch) });
      setReports((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch, handledByName: patch.handledByUserId === undefined ? r.handledByName : (patch.handledByUserId === myUserId ? "You" : (patch.handledByUserId ? r.handledByName : null)) } : r)));
      showNotice("Report updated.");
    } catch (e: any) { showNotice(`Error: ${e.message}`); }
  };

  const patchFeedback = async (id: string, patch: Partial<Pick<FeedbackItem, "status" | "adminNote" | "linkedIssue">>) => {
    try {
      await api(`/api/admin/support/feedback/${id}`, { method: "PUT", body: JSON.stringify(patch) });
      setFeedbacks((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
      showNotice("Feedback updated.");
    } catch (e: any) { showNotice(`Error: ${e.message}`); }
  };

  const openPlayer = (playerId: string) => {
    onOpenPlayer?.(playerId);
    showNotice(onOpenPlayer ? "Opened Players view (UI link)." : "Player link is not wired.");
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center space-x-2">
          <span className="text-emerald-400">OK</span>
          <span className="text-sm font-medium">{notice}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl shadow-xs border border-slate-200">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-2xl">🎧</span>
            <h1 className="text-xl font-bold text-slate-800">Support Center</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Active Title: <span className="font-semibold text-slate-700">{titleName}</span> — Manage user inquiries, reports, and feedback.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-xs text-slate-400 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            1 submission per player per day (UTC) / spam prevention
          </div>
          <button onClick={loadAll} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-medium transition">Refresh</button>
        </div>
      </div>

      {loadError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-4 py-3 text-sm">
          Failed to load: {loadError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Open Tickets</div>
          <div className="mt-2 flex items-end justify-between">
            <div className="text-2xl font-bold text-slate-800">{openTicketCount}</div>
            <div className="text-xs text-slate-400">of {tickets.length} total</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Pending Reports</div>
          <div className="mt-2 flex items-end justify-between">
            <div className="text-2xl font-bold text-slate-800">{pendingReportCount}</div>
            <div className="text-xs text-slate-400">needs review</div>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">New Feedback</div>
          <div className="mt-2 flex items-end justify-between">
            <div className="text-2xl font-bold text-slate-800">{newFeedbackCount}</div>
            <div className="text-xs text-slate-400">untriaged</div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="border-b border-slate-200 px-6 pt-4">
          <div className="flex gap-6">
            {([
              { key: "support", label: "Support", count: openTicketCount },
              { key: "reports", label: "Reports", count: pendingReportCount },
              { key: "feedback", label: "Feedback", count: newFeedbackCount },
            ] as const).map((item) => (
              <button key={item.key} onClick={() => setTab(item.key)} className={`pb-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${tab === item.key ? "border-blue-600 text-blue-600" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
                <span>{item.label}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${tab === item.key ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-500"}`}>{item.count}</span>
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-slate-400 text-sm">Loading support data...</div>
        ) : (
          <>
            {tab === "support" && (
              <div className="p-6 space-y-4">
                <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
                  <div className="flex flex-1 flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
                      <input value={ticketQuery} onChange={(e) => setTicketQuery(e.target.value)} placeholder="Search by ticket ID, subject, player..." className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                    </div>
                    <select value={ticketStatus} onChange={(e) => setTicketStatus(e.target.value as "all" | TicketStatus)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Statuses</option><option value="open">Open</option><option value="in_progress">In Progress</option><option value="waiting">Waiting</option><option value="resolved">Resolved</option><option value="closed">Closed</option>
                    </select>
                    <select value={ticketPriority} onChange={(e) => setTicketPriority(e.target.value as "all" | TicketPriority)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                    </select>
                    <select value={ticketAssignee} onChange={(e) => setTicketAssignee(e.target.value as "all" | "unassigned" | "me")} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Assignees</option><option value="unassigned">Unassigned</option><option value="me">Assigned to me</option>
                    </select>
                  </div>
                  <div className="text-xs text-slate-500">{filteredTickets.length} tickets</div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
                  <div className="xl:col-span-3 border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead><tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="py-3 px-4">Ticket</th><th className="py-3 px-4">Requester</th><th className="py-3 px-4">Priority</th><th className="py-3 px-4">Status</th><th className="py-3 px-4">Assignee</th><th className="py-3 px-4">Updated</th>
                        </tr></thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {filteredTickets.map((t) => (
                            <tr key={t.id} onClick={() => setSelectedTicketId(t.id)} className={`cursor-pointer transition ${selectedTicket?.id === t.id ? "bg-blue-50/60" : "hover:bg-slate-50"}`}>
                              <td className="py-3 px-4"><div className="font-semibold text-slate-800">{t.subject}</div><div className="text-[11px] text-slate-400 mt-0.5">{t.id} · {categoryLabel[t.category]}</div></td>
                              <td className="py-3 px-4"><div className="text-slate-700">{t.playerName}</div><div className="text-[11px] text-slate-400 font-mono">{t.playerId}</div></td>
                              <td className="py-3 px-4"><Badge className={priorityMeta[t.priority].cls} label={priorityMeta[t.priority].label} /></td>
                              <td className="py-3 px-4"><Badge className={ticketStatusMeta[t.status].cls} label={ticketStatusMeta[t.status].label} /></td>
                              <td className="py-3 px-4 text-slate-600">{t.assigneeName ?? <span className="text-slate-400">Unassigned</span>}</td>
                              <td className="py-3 px-4 text-slate-500 text-xs whitespace-nowrap">{fmt(t.updatedAt)}</td>
                            </tr>
                          ))}
                          {filteredTickets.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-400">No tickets.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="xl:col-span-2 border border-slate-200 rounded-xl bg-slate-50/40 min-h-[420px]">
                    {selectedTicket ? (
                      <div className="h-full flex flex-col">
                        <div className="p-4 border-b border-slate-200 bg-white rounded-t-xl">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs text-slate-400 font-mono">{selectedTicket.id}</div>
                              <h3 className="text-base font-bold text-slate-800 mt-1">{selectedTicket.subject}</h3>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <p className="text-xs text-slate-500">{selectedTicket.playerName} <span className="font-mono text-slate-400">({selectedTicket.playerId})</span></p>
                                <button onClick={() => openPlayer(selectedTicket.playerId)} className="text-[11px] px-2 py-1 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 font-semibold">Open Player</button>
                              </div>
                            </div>
                            <Badge className={ticketStatusMeta[selectedTicket.status].cls} label={ticketStatusMeta[selectedTicket.status].label} />
                          </div>
                          <div className="grid grid-cols-2 gap-3 mt-4">
                            <label className="text-xs text-slate-500"><span className="block mb-1 font-semibold">Status</span>
                              <select value={selectedTicket.status} onChange={(e) => patchTicket(selectedTicket.id, { status: e.target.value as TicketStatus })} className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700">
                                <option value="open">Open</option><option value="in_progress">In Progress</option><option value="waiting">Waiting</option><option value="resolved">Resolved</option><option value="closed">Closed</option>
                              </select>
                            </label>
                            <div className="text-xs text-slate-500"><span className="block mb-1 font-semibold">Assignee</span>
                              <div className="flex gap-2">
                                <div className="flex-1 px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 truncate">{selectedTicket.assigneeName ?? "Unassigned"}</div>
                                <button onClick={() => patchTicket(selectedTicket.id, { assignedToUserId: myUserId })} className="px-2 py-2 text-[11px] font-semibold rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100">Me</button>
                                <button onClick={() => patchTicket(selectedTicket.id, { assignedToUserId: null })} className="px-2 py-2 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">Clear</button>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="p-4 space-y-3 flex-1 overflow-y-auto">
                          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Conversation / History</div>
                          {selectedTicket.messages.length === 0 && <div className="text-sm text-slate-400">No messages.</div>}
                          {selectedTicket.messages.map((m) => (
                            <div key={m.id} className={`rounded-lg border p-3 ${m.authorType === "staff" ? "bg-blue-50/60 border-blue-100" : "bg-white border-slate-200"}`}>
                              <div className="flex items-center justify-between gap-2">
                                <span className={`text-xs font-semibold ${m.authorType === "staff" ? "text-blue-700" : "text-slate-700"}`}>{m.authorName}</span>
                                <span className="text-[11px] text-slate-400">{fmt(m.createdAt)}</span>
                              </div>
                              <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{m.body}</p>
                            </div>
                          ))}
                        </div>

                        <div className="p-4 border-t border-slate-200 bg-white rounded-b-xl space-y-3">
                          <div className="flex items-center gap-2">
                            <label className="text-xs font-semibold text-slate-500">Reply template</label>
                            <select value={replyTemplate} onChange={(e) => { const id = e.target.value; setReplyTemplate(id); const tpl = REPLY_TEMPLATES.find((t) => t.id === id); if (tpl) setReplyDraft(tpl.body); }} className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
                              <option value="">Select a template...</option>
                              {REPLY_TEMPLATES.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.label}</option>)}
                            </select>
                          </div>
                          <label className="block"><span className="text-xs font-semibold text-slate-500 block mb-1">Reply</span>
                            <textarea value={replyDraft} onChange={(e) => setReplyDraft(e.target.value)} rows={3} placeholder="Write a reply to the user..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                          </label>
                          <div className="flex items-end justify-between gap-3">
                            <label className="flex-1"><span className="text-xs font-semibold text-slate-500 block mb-1">Internal note</span>
                              <input value={selectedTicket.internalNote} onChange={(e) => setTickets((prev) => prev.map((t) => t.id === selectedTicket.id ? { ...t, internalNote: e.target.value } : t))} onBlur={() => patchTicket(selectedTicket.id, { internalNote: selectedTicket.internalNote })} placeholder="Visible to staff only..." className="w-full px-3 py-2 bg-amber-50/40 border border-amber-100 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-300" />
                            </label>
                            <button onClick={sendReply} className="self-end px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold transition">Send Reply</button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full min-h-[420px] flex items-center justify-center text-slate-400 text-sm">No ticket selected.</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === "reports" && (
              <div className="p-6 space-y-4">
                <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
                  <div className="flex flex-1 flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
                      <input value={reportQuery} onChange={(e) => setReportQuery(e.target.value)} placeholder="Search by report ID, target, reporter..." className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                    </div>
                    <select value={reportStatus} onChange={(e) => setReportStatus(e.target.value as "all" | ReportStatus)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Statuses</option><option value="new">New</option><option value="investigating">Investigating</option><option value="action_taken">Action Taken</option><option value="dismissed">Dismissed</option>
                    </select>
                    <select value={reportReason} onChange={(e) => setReportReason(e.target.value as "all" | ReportReason)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Reasons</option><option value="cheating">Cheating</option><option value="harassment">Harassment</option><option value="inappropriate_name">Inappropriate Name</option><option value="spam">Spam</option><option value="other">Other</option>
                    </select>
                    <select value={reportAssignee} onChange={(e) => setReportAssignee(e.target.value as "all" | "unassigned" | "me")} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Assignees</option><option value="unassigned">Unassigned</option><option value="me">Assigned to me</option>
                    </select>
                  </div>
                  <div className="text-xs text-slate-500">{filteredReports.length} reports</div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
                  <div className="xl:col-span-3 border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead><tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="py-3 px-4">Report</th><th className="py-3 px-4">Target Player</th><th className="py-3 px-4">Reason</th><th className="py-3 px-4">Severity</th><th className="py-3 px-4">Status</th><th className="py-3 px-4">Created</th>
                        </tr></thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {filteredReports.map((r) => (
                            <tr key={r.id} onClick={() => setSelectedReportId(r.id)} className={`cursor-pointer transition ${selectedReport?.id === r.id ? "bg-blue-50/60" : "hover:bg-slate-50"}`}>
                              <td className="py-3 px-4"><div className="font-semibold text-slate-800 font-mono text-xs">{r.id}</div><div className="text-[11px] text-slate-400 mt-0.5">by {r.reporterName}</div></td>
                              <td className="py-3 px-4"><div className="text-slate-700">{r.targetName}</div><div className="text-[11px] text-slate-400 font-mono">{r.targetPlayerId}</div></td>
                              <td className="py-3 px-4 text-slate-700">{reasonLabel[r.reason]}</td>
                              <td className="py-3 px-4"><Badge className={severityMeta[r.severity].cls} label={severityMeta[r.severity].label} /></td>
                              <td className="py-3 px-4"><Badge className={reportStatusMeta[r.status].cls} label={reportStatusMeta[r.status].label} /></td>
                              <td className="py-3 px-4 text-slate-500 text-xs whitespace-nowrap">{fmt(r.createdAt)}</td>
                            </tr>
                          ))}
                          {filteredReports.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-400">No reports.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="xl:col-span-2 border border-slate-200 rounded-xl bg-slate-50/40 min-h-[420px]">
                    {selectedReport ? (
                      <div className="h-full flex flex-col">
                        <div className="p-4 border-b border-slate-200 bg-white rounded-t-xl">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs text-slate-400 font-mono">{selectedReport.id}</div>
                              <h3 className="text-base font-bold text-slate-800 mt-1">{reasonLabel[selectedReport.reason]}</h3>
                              <div className="flex items-center gap-2 mt-1 flex-wrap">
                                <p className="text-xs text-slate-500">Target: <span className="font-semibold text-slate-700">{selectedReport.targetName}</span> <span className="font-mono text-slate-400">({selectedReport.targetPlayerId})</span></p>
                                <button onClick={() => openPlayer(selectedReport.targetPlayerId)} className="text-[11px] px-2 py-1 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 font-semibold">Open Player</button>
                              </div>
                            </div>
                            <Badge className={reportStatusMeta[selectedReport.status].cls} label={reportStatusMeta[selectedReport.status].label} />
                          </div>
                        </div>
                        <div className="p-4 space-y-4 flex-1 overflow-y-auto">
                          <div className="grid grid-cols-2 gap-3 text-sm">
                            <div className="bg-white border border-slate-200 rounded-lg p-3">
                              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Reporter</div>
                              <div className="mt-1 text-slate-800">{selectedReport.reporterName}</div>
                              <div className="text-[11px] text-slate-400 font-mono">{selectedReport.reporterPlayerId}</div>
                              <button onClick={() => openPlayer(selectedReport.reporterPlayerId)} className="mt-2 text-[11px] px-2 py-1 rounded border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 font-semibold">Open Player</button>
                            </div>
                            <div className="bg-white border border-slate-200 rounded-lg p-3">
                              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Severity / Handler</div>
                              <div className="mt-2 flex items-center gap-2"><Badge className={severityMeta[selectedReport.severity].cls} label={severityMeta[selectedReport.severity].label} /></div>
                              <div className="text-xs text-slate-500 mt-2">Handled by: <span className="font-medium text-slate-700">{selectedReport.handledByName ?? "Unassigned"}</span></div>
                            </div>
                          </div>

                          <div className="bg-white border border-slate-200 rounded-lg p-3">
                            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Report Details</div>
                            <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{selectedReport.summary}</p>
                          </div>

                          <div className="bg-white border border-slate-200 rounded-lg p-3">
                            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Evidence</div>
                            <p className="text-sm text-slate-700 mt-2 break-all">{selectedReport.evidence || <span className="text-slate-400">None</span>}</p>
                          </div>

                          <div className="bg-white border border-slate-200 rounded-lg p-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Same-target report history</div>
                              <span className="text-[11px] text-slate-400">{reports.filter((r) => r.targetPlayerId === selectedReport.targetPlayerId).length} reports</span>
                            </div>
                            <div className="mt-2 space-y-2">
                              {reports.filter((r) => r.targetPlayerId === selectedReport.targetPlayerId).map((r) => (
                                <div key={r.id} className={`flex items-center justify-between gap-2 text-xs rounded-md px-2.5 py-2 border ${r.id === selectedReport.id ? "bg-blue-50/60 border-blue-100" : "bg-slate-50 border-slate-100"}`}>
                                  <div className="min-w-0"><span className="font-mono text-slate-500">{r.id}</span><span className="text-slate-400 mx-1">·</span><span className="text-slate-700">{reasonLabel[r.reason]}</span></div>
                                  <Badge className={reportStatusMeta[r.status].cls} label={reportStatusMeta[r.status].label} />
                                </div>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3">
                            <label className="text-xs text-slate-500"><span className="block mb-1 font-semibold">Status</span>
                              <select value={selectedReport.status} onChange={(e) => patchReport(selectedReport.id, { status: e.target.value as ReportStatus })} className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700">
                                <option value="new">New</option><option value="investigating">Investigating</option><option value="action_taken">Action Taken</option><option value="dismissed">Dismissed</option>
                              </select>
                            </label>
                            <div className="text-xs text-slate-500"><span className="block mb-1 font-semibold">Assignee</span>
                              <div className="flex gap-2">
                                <button onClick={() => patchReport(selectedReport.id, { handledByUserId: myUserId })} className="flex-1 px-2 py-2 text-[11px] font-semibold rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100">Assign to me</button>
                                <button onClick={() => patchReport(selectedReport.id, { handledByUserId: null })} className="px-2 py-2 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">Clear</button>
                              </div>
                            </div>
                          </div>
                        </div>
                        <div className="p-4 border-t border-slate-200 bg-white rounded-b-xl flex flex-wrap gap-2">
                          <button onClick={() => patchReport(selectedReport.id, { status: "investigating", handledByUserId: selectedReport.handledByUserId ?? myUserId })} className="px-3 py-2 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold hover:bg-blue-100 transition">Mark Investigating</button>
                          <button onClick={() => patchReport(selectedReport.id, { status: "action_taken" })} className="px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition">Action Taken</button>
                          <button onClick={() => patchReport(selectedReport.id, { status: "dismissed" })} className="px-3 py-2 bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-200 transition">Dismiss</button>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full min-h-[420px] flex items-center justify-center text-slate-400 text-sm">No report selected.</div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {tab === "feedback" && (
              <div className="p-6 space-y-4">
                <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
                  <div className="flex flex-1 flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">🔍</span>
                      <input value={feedbackQuery} onChange={(e) => setFeedbackQuery(e.target.value)} placeholder="Search by ID, title, player..." className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                    </div>
                    <select value={feedbackStatus} onChange={(e) => setFeedbackStatus(e.target.value as "all" | FeedbackStatus)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Statuses</option><option value="new">New</option><option value="reviewing">Reviewing</option><option value="planned">Planned</option><option value="done">Done</option><option value="declined">Declined</option>
                    </select>
                    <select value={feedbackType} onChange={(e) => setFeedbackType(e.target.value as "all" | FeedbackType)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700">
                      <option value="all">All Types</option><option value="bug">Bug</option><option value="suggestion">Suggestion</option><option value="opinion">Opinion</option><option value="other">Other</option>
                    </select>
                  </div>
                  <div className="text-xs text-slate-500">{filteredFeedback.length} items</div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
                  <div className="xl:col-span-3 border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead><tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                          <th className="py-3 px-4">Feedback</th><th className="py-3 px-4">Type</th><th className="py-3 px-4">Player</th><th className="py-3 px-4">Status</th><th className="py-3 px-4">Rating</th><th className="py-3 px-4">Created</th>
                        </tr></thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {filteredFeedback.map((f) => (
                            <tr key={f.id} onClick={() => setSelectedFeedbackId(f.id)} className={`cursor-pointer transition ${selectedFeedback?.id === f.id ? "bg-blue-50/60" : "hover:bg-slate-50"}`}>
                              <td className="py-3 px-4"><div className="font-semibold text-slate-800">{f.feedbackTitle}</div><div className="text-[11px] text-slate-400 mt-0.5 font-mono">{f.id}</div></td>
                              <td className="py-3 px-4"><span className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold">{feedbackTypeLabel[f.type]}</span></td>
                              <td className="py-3 px-4"><div className="text-slate-700">{f.playerName}</div><div className="text-[11px] text-slate-400 font-mono">{f.playerId}</div></td>
                              <td className="py-3 px-4"><Badge className={feedbackStatusMeta[f.status].cls} label={feedbackStatusMeta[f.status].label} /></td>
                              <td className="py-3 px-4 text-slate-600">{f.rating ? `${"★".repeat(f.rating)}${"☆".repeat(5 - f.rating)}` : <span className="text-slate-400">-</span>}</td>
                              <td className="py-3 px-4 text-slate-500 text-xs whitespace-nowrap">{fmt(f.createdAt)}</td>
                            </tr>
                          ))}
                          {filteredFeedback.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-slate-400">No feedback.</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="xl:col-span-2 border border-slate-200 rounded-xl bg-slate-50/40 min-h-[420px]">
                    {selectedFeedback ? (
                      <div className="h-full flex flex-col">
                        <div className="p-4 border-b border-slate-200 bg-white rounded-t-xl">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-xs text-slate-400 font-mono">{selectedFeedback.id} · {feedbackTypeLabel[selectedFeedback.type]}</div>
                              <h3 className="text-base font-bold text-slate-800 mt-1">{selectedFeedback.feedbackTitle}</h3>
                              <p className="text-xs text-slate-500 mt-1">{selectedFeedback.playerName} <span className="font-mono text-slate-400">({selectedFeedback.playerId})</span></p>
                            </div>
                            <Badge className={feedbackStatusMeta[selectedFeedback.status].cls} label={feedbackStatusMeta[selectedFeedback.status].label} />
                          </div>
                        </div>
                        <div className="p-4 space-y-4 flex-1 overflow-y-auto">
                          <div className="bg-white border border-slate-200 rounded-lg p-3">
                            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Message</div>
                            <p className="text-sm text-slate-700 mt-2 whitespace-pre-wrap">{selectedFeedback.body}</p>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <label className="text-xs text-slate-500"><span className="block mb-1 font-semibold">Status</span>
                              <select value={selectedFeedback.status} onChange={(e) => patchFeedback(selectedFeedback.id, { status: e.target.value as FeedbackStatus })} className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-700">
                                <option value="new">New</option><option value="reviewing">Reviewing</option><option value="planned">Planned</option><option value="done">Done</option><option value="declined">Declined</option>
                              </select>
                            </label>
                            <div className="bg-white border border-slate-200 rounded-lg p-3">
                              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Rating</div>
                              <div className="mt-2 text-sm text-slate-700">{selectedFeedback.rating ? `${"★".repeat(selectedFeedback.rating)}${"☆".repeat(5 - selectedFeedback.rating)}` : "No rating"}</div>
                            </div>
                          </div>
                          <label className="block"><span className="text-xs font-semibold text-slate-500 block mb-1">Linked issue / ticket (optional)</span>
                            <input value={selectedFeedback.linkedIssue} onChange={(e) => setFeedbacks((prev) => prev.map((x) => x.id === selectedFeedback.id ? { ...x, linkedIssue: e.target.value } : x))} onBlur={() => patchFeedback(selectedFeedback.id, { linkedIssue: selectedFeedback.linkedIssue })} placeholder="e.g. BUG-142 / TCK-1024" className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500" />
                          </label>
                          <label className="block"><span className="text-xs font-semibold text-slate-500 block mb-1">Admin note / triage memo</span>
                            <textarea value={selectedFeedback.adminNote} onChange={(e) => setFeedbacks((prev) => prev.map((x) => x.id === selectedFeedback.id ? { ...x, adminNote: e.target.value } : x))} onBlur={() => patchFeedback(selectedFeedback.id, { adminNote: selectedFeedback.adminNote })} rows={4} placeholder="Write an internal note..." className="w-full px-3 py-2 bg-amber-50/40 border border-amber-100 rounded-lg text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-300" />
                          </label>
                        </div>
                        <div className="p-4 border-t border-slate-200 bg-white rounded-b-xl flex flex-wrap gap-2">
                          <button onClick={() => patchFeedback(selectedFeedback.id, { status: "planned" })} className="px-3 py-2 bg-violet-50 text-violet-700 border border-violet-200 rounded-lg text-xs font-semibold hover:bg-violet-100 transition">Mark Planned</button>
                          <button onClick={() => patchFeedback(selectedFeedback.id, { status: "done" })} className="px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold hover:bg-emerald-100 transition">Mark Done</button>
                          <button onClick={() => patchFeedback(selectedFeedback.id, { status: "declined" })} className="px-3 py-2 bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-200 transition">Decline</button>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full min-h-[420px] flex items-center justify-center text-slate-400 text-sm">No feedback selected.</div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="text-xs text-slate-400 px-1">
        Notes: Data is loaded from admin API. Player submissions are limited to 1 per player per UTC day per category (enforced by DB unique constraint). API/DB schema are in place; migration generated.
      </div>
    </div>
  );
}
