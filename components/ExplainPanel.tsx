"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { Language } from "@/lib/languages";
import type { Explanation } from "@/lib/schemas";
import { secureFetch } from "@/lib/client/api";
import { MAX_TOTAL_BASE64, prepareFile, type PreparedFile } from "@/lib/client/files";
import type { Segment } from "@/lib/client/speech";
import { useI18n } from "./I18n";
import { useSpeakerContext } from "./Speaker";
import { CameraIcon, FileIcon, Spinner, UploadIcon, XIcon } from "./icons";
import ResultView from "./ResultView";
import AskPanel from "./AskPanel";
import CameraCapture, { canUseLiveCamera } from "./CameraCapture";

type Status =
  | { kind: "idle" }
  | { kind: "working"; stage: "uploading" | "reading" | "writing" | "translating"; chars: number }
  | { kind: "error"; message: string };

// Rough size of a typical explanation, used only to move the progress bar.
const EXPECTED_CHARS = 15000;

/** Actions the big buttons at the top of the page can trigger. */
export type ExplainActions = {
  takePhoto: () => void;
  explainOrGuide: () => void;
};

export default function ExplainPanel({
  serverVoice,
  onResultSpeech,
  actionsRef,
}: {
  serverVoice: boolean;
  /** Tells the page what its floating Listen button should read once there is an explanation. */
  onResultSpeech: (segments: Segment[] | null) => void;
  actionsRef: MutableRefObject<ExplainActions | null>;
}) {
  const { t, tr, lang, dict } = useI18n();
  const speaker = useSpeakerContext();
  const [attention, setAttention] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [capturedThisTime, setCapturedThisTime] = useState(0);
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [text, setText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // True once the current photos/text have been explained: the next photo or PDF added is a new
  // paper, so the previous paper's pages and text must not be sent along with it.
  const [explained, setExplained] = useState(false);
  const [result, setResult] = useState<{ data: Explanation; lang: Language } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const totalBytes = files.reduce((n, f) => n + f.bytes, 0);
  const working = status.kind === "working";

  useEffect(() => {
    onResultSpeech(result?.data.spoken_script ? [{ text: result.data.spoken_script }] : null);
  }, [result, onResultSpeech]);

  /** Opens the in-app live camera, or the phone's own picker where live camera isn't supported. */
  function openCamera() {
    if (canUseLiveCamera()) {
      setCapturedThisTime(0);
      setCameraOpen(true);
    } else {
      cameraRef.current?.click();
    }
  }

  async function addFiles(list: FileList | File[] | null) {
    if (!list?.length) return;
    setFileError(null);
    setPreparing(true);
    const added: PreparedFile[] = [];
    const freshPaper = explained;
    if (freshPaper) {
      setText("");
      setShowPaste(false);
      setExplained(false);
    }
    const kept = freshPaper ? [] : files;
    let total = freshPaper ? 0 : totalBytes;
    for (const file of Array.from(list)) {
      try {
        const p = await prepareFile(file);
        if (total + p.bytes > MAX_TOTAL_BASE64) {
          setFileError(t("tooMuch"));
          break;
        }
        if (kept.length + added.length >= 10) {
          setFileError(t("maxPages"));
          break;
        }
        total += p.bytes;
        added.push(p);
      } catch {
        setFileError(t("fileError", { name: file.name }));
      }
    }
    setFiles((f) => [...(freshPaper ? [] : f), ...added]);
    setPreparing(false);
  }

  /** With `correctedText`, explains that text instead of the photos (after the user fixed OCR mistakes). */
  async function explain(correctedText?: string) {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStatus({ kind: "working", stage: "uploading", chars: 0 });
    if (correctedText !== undefined) {
      setText(correctedText);
      setShowPaste(true);
      setFiles([]);
      document.getElementById("go-h")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    const requestLang = lang;
    const sendText = (correctedText ?? text).trim();
    const sendFiles = correctedText !== undefined ? [] : files;
    try {
      const res = await secureFetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: requestLang.id,
          text: sendText || undefined,
          files: sendFiles.map((f) => ({ mediaType: f.mediaType, data: f.data })),
        }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
        throw new Error(
          j?.code ??
            (res.status === 413
              ? "uploadTooLarge"
              : res.status >= 502 && res.status <= 504
                ? "errAiBusy"
                : (j?.error ?? t("serverErrorCode", { code: res.status }))),
        );
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let done = false;
      while (!done) {
        const chunk = await reader.read();
        done = chunk.done;
        buf += decoder.decode(chunk.value ?? new Uint8Array(), { stream: !done });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line) as
            | { type: "progress"; stage: "reading" | "writing" | "translating"; chars: number }
            | { type: "ping" }
            | { type: "result"; data: Explanation }
            | { type: "error"; error: string; code?: string };
          if (msg.type === "progress") setStatus({ kind: "working", stage: msg.stage, chars: msg.chars });
          else if (msg.type === "result") {
            setResult({ data: msg.data, lang: requestLang });
            setExplained(true);
            setStatus({ kind: "idle" });
            requestAnimationFrame(() =>
              document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" }),
            );
            return;
          } else if (msg.type === "error") throw new Error(msg.code ?? msg.error);
        }
      }
      throw new Error("connectionClosed");
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setStatus({ kind: "idle" });
        return;
      }
      const m = (e as Error).message;
      setStatus({ kind: "error", message: m === "Failed to fetch" ? "noInternet" : m });
    }
  }

  function reset() {
    abortRef.current?.abort();
    setFiles([]);
    setText("");
    setExplained(false);
    setResult(null);
    setStatus({ kind: "idle" });
    setFileError(null);
  }

  const canExplain = !working && !preparing && (files.length > 0 || text.trim().length > 0);

  // Wire up the top-of-page buttons. Runs every render so they always see the current state.
  actionsRef.current = {
    takePhoto: () => {
      document.getElementById("upload-h")?.scrollIntoView({ behavior: "smooth", block: "start" });
      openCamera(); // runs inside the click, which phones require before opening the camera
    },
    explainOrGuide: () => {
      if (canExplain) {
        document.getElementById("go-h")?.scrollIntoView({ behavior: "smooth", block: "start" });
        explain();
      } else if (working) {
        document.getElementById("go-h")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (result) {
        document.getElementById("result")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        // Nothing added yet: show and say what to do first.
        document.getElementById("upload-h")?.scrollIntoView({ behavior: "smooth", block: "start" });
        setFileError(t("addPhotoFirst"));
        setAttention(true);
        setTimeout(() => setAttention(false), 2600);
      }
    },
  };
  const pct =
    status.kind === "working"
      ? status.stage === "uploading"
        ? 4
        : status.stage === "reading"
          ? 10
          : status.stage === "translating"
            ? 96
            : Math.min(92, 10 + (status.chars / EXPECTED_CHARS) * 82)
      : 0;

  return (
    <div className="stack">
      <section className="card no-print" aria-labelledby="upload-h">
        <h2 id="upload-h" className="step-h">
          <span className="step-num">1</span>
          <span>{t("addPaper")}</span>
        </h2>
        <p className="muted">{t("addPaperHint")}</p>

        <div
          className={`dropzone ${dragging ? "is-dragging" : ""} ${attention ? "attention" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!working) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!working) addFiles(e.dataTransfer.files);
          }}
        >
          <div className="drop-hint" aria-hidden>
            <UploadIcon size={22} /> {t("dropHere")}
          </div>
          <div className="upload-actions">
            <button type="button" className="btn btn-big" onClick={openCamera} disabled={working}>
              <CameraIcon size={26} />
              <span>{t("takePhoto")}</span>
            </button>
            <button type="button" className="btn btn-big" onClick={() => fileRef.current?.click()} disabled={working}>
              <FileIcon size={26} />
              <span>{t("uploadFile")}</span>
            </button>
            <input
              ref={cameraRef}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        </div>

        {preparing && (
          <p className="muted row">
            <Spinner size={16} /> {t("preparingPages")}
          </p>
        )}
        {fileError && <p className="error-text">{fileError}</p>}

        {files.length > 0 && (
          <ol className="thumbs" aria-label={t("pagesAdded")}>
            {files.map((f, i) => (
              <li key={f.id} className="thumb">
                {f.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.previewUrl} alt={t("page", { n: i + 1 })} />
                ) : (
                  <div className="thumb-pdf">
                    <FileIcon size={28} />
                    <span>PDF</span>
                  </div>
                )}
                <span className="thumb-n">{t("page", { n: i + 1 })}</span>
                <button
                  type="button"
                  className="thumb-x"
                  aria-label={t("removePage", { n: i + 1 })}
                  onClick={() => setFiles((all) => all.filter((x) => x.id !== f.id))}
                  disabled={working}
                >
                  <XIcon size={16} />
                </button>
              </li>
            ))}
          </ol>
        )}

        <button type="button" className="link-btn" onClick={() => setShowPaste((s) => !s)} aria-expanded={showPaste}>
          {showPaste ? t("hideTextBox") : t("pasteInstead")}
        </button>
        {showPaste && (
          <textarea
            className="input textarea"
            rows={7}
            placeholder={t("pastePlaceholder")}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setExplained(false);
            }}
            disabled={working}
            lang="en"
            dir="ltr"
          />
        )}
      </section>

      <section className="card no-print" aria-labelledby="go-h">
        <h2 id="go-h" className="step-h">
          <span className="step-num">2</span>
          <span>{t("explainStep")}</span>
        </h2>
        {result && result.lang.id !== lang.id && !working && <p className="note">{t("otherLangNote")}</p>}
        <div className="row wrap-row">
          <button type="button" className="btn btn-primary btn-big" disabled={!canExplain} onClick={() => explain()}>
            {working ? <Spinner size={22} /> : null}
            <span>{working ? t("working") : t("explainButton")}</span>
          </button>
          {working && (
            <button type="button" className="btn" onClick={() => abortRef.current?.abort()}>
              {t("cancel")}
            </button>
          )}
          {(files.length > 0 || text || result) && !working && (
            <button type="button" className="btn btn-ghost" onClick={reset}>
              {t("startOver")}
            </button>
          )}
        </div>

        {status.kind === "working" && (
          <div className="progress-wrap" role="status" aria-live="polite">
            <div className="progress">
              <div className="progress-bar" style={{ width: `${pct}%` }} />
            </div>
            <p className="muted">
              {status.stage === "uploading"
                ? t("sendingPages")
                : status.stage === "reading"
                  ? t("readingDoc")
                  : t("writingExplanation")}
            </p>
          </div>
        )}
        {status.kind === "error" && (
          <div className="alert alert-error" role="alert">
            {tr(status.message)}
          </div>
        )}
      </section>

      {cameraOpen && (
        <CameraCapture
          pagesTaken={capturedThisTime}
          onCapture={(file) => {
            setCapturedThisTime((n) => n + 1);
            addFiles([file]);
          }}
          onClose={() => {
            setCameraOpen(false);
            document.getElementById("upload-h")?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          onUploadInstead={() => {
            setCameraOpen(false);
            fileRef.current?.click();
          }}
        />
      )}

      {result && (
        <>
          <ResultView
            key={`${result.lang.id}-${result.data.extracted_text.length}-${result.data.summary.english.length}`}
            data={result.data}
            lang={result.lang}
            onReexplain={(txt) => explain(txt)}
          />
          <AskPanel
            key={`${result.lang.id}-${result.data.extracted_text.length}`}
            serverVoice={serverVoice}
            context={buildContext(result.data)}
          />
        </>
      )}
      {!result && <AskPanel serverVoice={serverVoice} context="" />}
    </div>
  );
}

function buildContext(d: Explanation): string {
  const { extracted_text, ...rest } = d;
  return `Original document text:\n${extracted_text}\n\nExplanation already given to the person (JSON):\n${JSON.stringify(rest)}`;
}
