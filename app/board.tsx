// app/board.tsx
// NEW FILE: the editor page's main view: the task board. Every video the grid player sent (server/tasks.mjs):
//   Incomplete: waiting for Parrot (no script yet), then "Rendering" once Parrot sent the script, or failed (Retry)
//   Complete:   rendered and scheduled (with the posting time), then posted (with the link)
//   Tests to review: test videos (never posted) with their script; "Open in editor" shows them in the background editor
// Every card says who made the video. The Studio (make one by hand) and the full editor open in the side pane (app/editor.tsx).
import {useEffect, useState} from "react";
import {mailRenderStarted} from "./mail";
import {VersionTag} from "./version";
import {apiFetch, CopyErrorsButton} from "./errors";

type Task = {taskId: string; name: string; status: string; receivedAt: string; scriptAt?: string; doneAt?: string; publishAt?: string; permalink?: string; error?: string; durationSeconds?: number; stuck?: boolean; creator?: string; test?: boolean};

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", {timeZone: "Europe/Stockholm", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) : "");
const BADGE: Record<string, [string, string]> = {
  needs_script: ["Waiting for Parrot", "wait"],
  queued: ["Rendering…", "run"],
  making: ["Rendering…", "run"],
  failed: ["Failed", "fail"],
  review: ["Ready to review", "run"],
  reviewed: ["Reviewed", "ok"],
  scheduled: ["Scheduled", "ok"],
  posted: ["Posted", "ok"],
};

const Card = ({t, onRetry, onReview}: {t: Task; onRetry: (t: Task) => void; onReview?: (t: Task) => void}) => {
  const [label, kind] = BADGE[t.status] ?? [t.status, "wait"];
  return (
    <li className="tcard">
      <div className="trow">
        <b className="tname">
          {t.name}
          {t.test && <span className="badge test">TEST</span>}
        </b>
        <span className={`badge ${kind}`}>{label}</span>
      </div>
      <span className="hint">
        {t.creator ? <b>by {t.creator}</b> : "maker unknown"} · {t.taskId} · received {when(t.receivedAt)}
        {t.durationSeconds ? ` · ${t.durationSeconds.toFixed(1)} s` : ""}
      </span>
      {t.status === "scheduled" && <span>Posts {when(t.publishAt)} (Reel + Story)</span>}
      {t.status === "review" && onReview && (
        <div className="trow">
          <span className="hint">Script from Parrot {when(t.scriptAt)}. Not posted: a test.</span>
          <button className="btn" onClick={() => onReview(t)}>
            Open in editor
          </button>
        </div>
      )}
      {t.status === "reviewed" && <span className="hint">Test reviewed {when(t.doneAt)}</span>}
      {t.status === "posted" && (
        <span>
          Posted {when(t.publishAt)}
          {t.permalink && (
            <>
              {" · "}
              <a href={t.permalink} target="_blank" rel="noopener noreferrer">
                open the Reel
              </a>
            </>
          )}
        </span>
      )}
      {(t.status === "queued" || t.status === "making") && !t.stuck && <span className="hint">Script from Parrot {when(t.scriptAt)}; then it schedules itself.</span>}
      {t.stuck && (
        <div className="trow">
          <span className="terr">Stuck: rendering hasn't finished in 15 minutes.</span>
          <button className="btn" onClick={() => onRetry(t)}>
            Retry
          </button>
        </div>
      )}
      {t.status === "failed" && (
        <div className="trow">
          <span className="terr" title={t.error}>
            {t.error}
          </span>
          <button className="btn" onClick={() => onRetry(t)}>
            Retry
          </button>
        </div>
      )}
    </li>
  );
};

export const TaskBoard = ({onStudio, onReview}: {onStudio: () => void; onReview: (t: Task) => void}) => {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [counts, setCounts] = useState({open: 0, finished: 0});
  const [msg, setMsg] = useState("");
  const [at, setAt] = useState("");

  const load = () =>
    apiFetch("/api/tasks", {cache: "no-store"}, "Task board: load the tasks")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`the server answered ${r.status}`))))
      .then((d) => {
        setTasks(d.tasks ?? []);
        setCounts(d.counts ?? {open: 0, finished: 0});
        setMsg("");
        setAt(new Date().toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit", second: "2-digit"}));
      })
      .catch((e) => setMsg(`Can't load the tasks: ${e.message}`));
  useEffect(() => {
    void load();
    const t = setInterval(load, 15000); // new videos and finished renders show up by themselves
    return () => clearInterval(t);
  }, []);

  const retry = async (t: Task) => {
    const r = await apiFetch(`/api/tasks/${encodeURIComponent(t.taskId)}/retry`, {method: "POST"}, "Task board: retry").catch(() => null);
    const d = await r?.json().catch(() => null);
    if (d?.status === "queued") mailRenderStarted("Editor, Retry", {Task: t.name, "Task id": t.taskId});
    void load();
  };

  const done = (t: Task) => t.status === "scheduled" || t.status === "posted" || t.status === "reviewed";
  const toReview = tasks?.filter((t) => t.status === "review") ?? [];
  const open = tasks?.filter((t) => !done(t) && t.status !== "review") ?? [];
  const finished = tasks?.filter(done) ?? [];
  const waiting = open.filter((t) => t.status === "needs_script").length;
  const rendering = open.filter((t) => t.status === "queued" || t.status === "making").length;
  const failed = open.filter((t) => t.status === "failed").length;

  return (
    <div className="desk">
      <div className="win board">
        <div className="title">
          <span className="ticon" aria-hidden="true" />
          <span className="ttext">Tasks</span>
          <button className="btn" onClick={onStudio} style={{minHeight: 30, padding: "2px 12px", fontSize: 13}}>
            Studio ▸
          </button>
        </div>
        <div className="toolbar">
          <span>
            <b>{waiting}</b> waiting for Parrot · <b>{rendering}</b> rendering · <b>{failed}</b> failed · <b>{toReview.length}</b> tests to review · <b>{counts.finished}</b> complete
          </span>
          <button className="btn" onClick={load}>
            Refresh
          </button>
        </div>
        {msg && (
          <div className="note err" style={{padding: "6px 12px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap"}}>
            {msg} <CopyErrorsButton className="btn" />
          </div>
        )}
        <div className="body cols2">
          {toReview.length > 0 && (
            <section className="group review">
              <span className="gtitle">Tests to review ({toReview.length})</span>
              <ul className="tlist">
                {toReview.map((t) => (
                  <Card key={t.taskId} t={t} onRetry={retry} onReview={onReview} />
                ))}
              </ul>
            </section>
          )}
          <section className="group">
            <span className="gtitle">Incomplete ({open.length})</span>
            {tasks === null ? (
              <span className="hint">Loading…</span>
            ) : open.length ? (
              <ul className="tlist">
                {open.map((t) => (
                  <Card key={t.taskId} t={t} onRetry={retry} />
                ))}
              </ul>
            ) : (
              <span className="hint">Nothing waiting. New videos from the grid player show up here.</span>
            )}
          </section>
          <section className="group">
            <span className="gtitle">Complete ({counts.finished})</span>
            {tasks === null ? (
              <span className="hint">Loading…</span>
            ) : finished.length ? (
              <ul className="tlist">
                {finished.map((t) => (
                  <Card key={t.taskId} t={t} onRetry={retry} />
                ))}
              </ul>
            ) : (
              <span className="hint">Nothing scheduled yet.</span>
            )}
          </section>
        </div>
        <div className="sbar">
          <span>
            {at ? `Updated ${at} · checks every 15 s · ` : ""}
            <CopyErrorsButton className="linkbtn" label="Copy error log" />
          </span>
          <VersionTag style={{fontSize: 11}} />
        </div>
      </div>
    </div>
  );
};
