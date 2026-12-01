import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  assignReviewer,
  cancelAssignment,
  listReviewers,
  reassignReviewer,
  setRequiredRecommendations,
} from "@/lib/governance/governance-ops.functions";

type Assignment = {
  id: string;
  reviewer_id: string;
  status: string;
  due_at: string | null;
  conflict_of_interest_declared: boolean;
  conflict_of_interest_reason: string | null;
  template_version_id: string | null;
};

type Props = {
  subjectId: string;
  requiredRecommendations: number;
  assignments: Assignment[];
  onChanged: () => void;
  /** False once the request is decided, withdrawn, or archived: the assignments are history only. */
  isOpen?: boolean;
};

export function AssignmentPanel({
  subjectId,
  requiredRecommendations,
  assignments,
  onChanged,
  isOpen = true,
}: Props) {
  const qc = useQueryClient();
  const listFn = useServerFn(listReviewers);
  const assignFn = useServerFn(assignReviewer);
  const reassignFn = useServerFn(reassignReviewer);
  const cancelFn = useServerFn(cancelAssignment);
  const setReqFn = useServerFn(setRequiredRecommendations);

  const reviewersQ = useQuery({
    queryKey: ["governance", "reviewers"],
    queryFn: () => listFn(),
  });

  const [reviewerId, setReviewerId] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [required, setRequired] = useState(requiredRecommendations);
  const [reassignFor, setReassignFor] = useState<string | null>(null);
  const [newReviewerId, setNewReviewerId] = useState("");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["governance", "subjects", "detail", subjectId] });
    onChanged();
  };

  const mAssign = useMutation({
    mutationFn: () =>
      assignFn({
        data: {
          subjectId,
          reviewerId,
          dueAt: dueAt && !isNaN(Date.parse(dueAt)) ? new Date(dueAt).toISOString() : undefined,
        },
      }),
    onSuccess: () => {
      setReviewerId("");
      setDueAt("");
      invalidate();
    },
  });

  const mReassign = useMutation({
    mutationFn: (assignmentId: string) =>
      reassignFn({
        data: {
          assignmentId,
          newReviewerId,
        },
      }),
    onSuccess: () => {
      setReassignFor(null);
      setNewReviewerId("");
      invalidate();
    },
  });

  const mCancel = useMutation({
    mutationFn: (assignmentId: string) => cancelFn({ data: { assignmentId } }),
    onSuccess: invalidate,
  });

  const mSetReq = useMutation({
    mutationFn: () => setReqFn({ data: { subjectId, n: required } }),
    onSuccess: invalidate,
  });

  const reviewerOptions = reviewersQ.data ?? [];

  return (
    <div className="space-y-4">
      {!isOpen ? (
        <p className="rounded border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          Pengajuan ini sudah selesai, jadi reviewer tidak bisa ditugaskan, diganti, atau dibatalkan lagi. Daftar di bawah adalah riwayatnya.
        </p>
      ) : (
      <>
      <div className="rounded border border-border p-3">
        <div className="flex items-end gap-2">
          <label className="flex flex-col text-xs">
            <span className="mb-1 text-muted-foreground">Required recommendations</span>
            <input
              type="number"
              min={1}
              max={10}
              value={required}
              onChange={(e) => setRequired(Number(e.target.value))}
              className="w-20 rounded border border-border bg-background px-2 py-1 text-sm"
            />
          </label>
          <button
            onClick={() => mSetReq.mutate()}
            disabled={mSetReq.isPending || required === requiredRecommendations}
            className="rounded bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50"
          >
            Update
          </button>
          {mSetReq.error ? (
            <span className="text-xs text-destructive">
              {(mSetReq.error as Error).message}
            </span>
          ) : null}
        </div>
      </div>

      <div className="rounded border border-border p-3">
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide">Assign reviewer</h4>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col text-xs">
            <span className="mb-1 text-muted-foreground">Reviewer</span>
            <select
              value={reviewerId}
              onChange={(e) => setReviewerId(e.target.value)}
              className="w-64 rounded border border-border bg-background px-2 py-1 text-sm"
            >
              <option value="">Select…</option>
              {reviewerOptions.map((r) => (
                <option key={r.user_id} value={r.user_id}>
                  {r.display_name ? `${r.display_name} (${r.user_id.slice(0, 8)}…)` : `${r.user_id.slice(0, 8)}…`}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-xs">
            <span className="mb-1 text-muted-foreground">Due date (optional)</span>
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
              className="rounded border border-border bg-background px-2 py-1 text-sm"
            />
          </label>
          <button
            onClick={() => mAssign.mutate()}
            disabled={!reviewerId || mAssign.isPending}
            className="rounded bg-primary px-3 py-1.5 text-xs text-primary-foreground disabled:opacity-50"
          >
            Assign
          </button>
        </div>
        {mAssign.error ? (
          <p className="mt-2 text-xs text-destructive">{(mAssign.error as Error).message}</p>
        ) : null}
      </div>
      </>
      )}

      <div className="space-y-2">
        {assignments.length === 0 ? (
          <p className="text-xs text-muted-foreground">No reviewers assigned.</p>
        ) : (
          assignments.map((a) => {
            // review_assignments.status is one of active | recused | completed | cancelled.
            const active = isOpen && a.status === "active";
            const reviewerName = reviewerOptions.find((r) => r.user_id === a.reviewer_id)?.display_name;
            return (
              <div key={a.id} className="rounded border border-border p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {reviewerName ? <span className="font-semibold">{reviewerName} </span> : null}
                    <span className="font-mono">{a.reviewer_id.slice(0, 8)}…</span> ·{" "}
                    <strong>{a.status}</strong>
                    {a.due_at ? ` · due ${new Date(a.due_at).toLocaleDateString()}` : ""}
                    {a.conflict_of_interest_declared
                      ? ` · COI: ${a.conflict_of_interest_reason ?? "declared"}`
                      : ""}
                  </div>
                  {active ? (
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          setReassignFor(reassignFor === a.id ? null : a.id)
                        }
                        className="rounded border border-border px-2 py-1 hover:bg-muted"
                      >
                        Reassign
                      </button>
                      <button
                        onClick={() => {
                          if (confirm("Cancel this assignment?")) mCancel.mutate(a.id);
                        }}
                        disabled={mCancel.isPending}
                        className="rounded border border-destructive/40 px-2 py-1 text-destructive hover:bg-destructive/10"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </div>
                {reassignFor === a.id ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-border pt-2">
                    <select
                      value={newReviewerId}
                      onChange={(e) => setNewReviewerId(e.target.value)}
                      className="w-64 rounded border border-border bg-background px-2 py-1"
                    >
                      <option value="">New reviewer…</option>
                      {reviewerOptions
                        .filter((r) => r.user_id !== a.reviewer_id)
                        .map((r) => (
                          <option key={r.user_id} value={r.user_id}>
                            {r.display_name ? `${r.display_name} (${r.user_id.slice(0, 8)}…)` : `${r.user_id.slice(0, 8)}…`}
                          </option>
                        ))}
                    </select>
                    <button
                      onClick={() => mReassign.mutate(a.id)}
                      disabled={!newReviewerId || mReassign.isPending}
                      className="rounded bg-primary px-3 py-1 text-primary-foreground disabled:opacity-50"
                    >
                      Confirm reassign
                    </button>
                    {mReassign.error ? (
                      <span className="text-destructive">
                        {(mReassign.error as Error).message}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
