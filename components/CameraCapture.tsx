"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "./I18n";
import { CameraIcon, XIcon } from "./icons";

type Facing = "environment" | "user";
type CamState = "starting" | "live" | "denied" | "unavailable";

/** True when this browser can show a live camera preview (needs HTTPS or localhost). */
export function canUseLiveCamera(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/**
 * Full-screen live camera. Each press of the shutter adds one page photo (as a JPEG file)
 * through `onCapture`, so several pages can be taken in a row. `onUploadInstead` opens the
 * normal file picker when the camera can't be used.
 */
export default function CameraCapture({
  onCapture,
  onClose,
  onUploadInstead,
  pagesTaken,
}: {
  onCapture: (file: File) => void;
  onClose: () => void;
  onUploadInstead: () => void;
  pagesTaken: number;
}) {
  const { t } = useI18n();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("environment");
  const [state, setState] = useState<CamState>("starting");
  const [flash, setFlash] = useState(false);
  const [canSwitch, setCanSwitch] = useState(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  }, []);

  // Start (or restart, when switching cameras) the live preview.
  useEffect(() => {
    let cancelled = false;
    setState("starting");
    stopStream();
    navigator.mediaDevices
      .getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
      })
      .then(async (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        const v = videoRef.current;
        if (v) {
          v.srcObject = stream;
          await v.play().catch(() => {});
        }
        setState("live");
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setCanSwitch(devices.filter((d) => d.kind === "videoinput").length > 1);
      })
      .catch((err: DOMException) => {
        if (cancelled) return;
        setState(err?.name === "NotAllowedError" || err?.name === "SecurityError" ? "denied" : "unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [facing, stopStream]);

  // Stop the camera when the screen closes; close on Escape; keep the page from scrolling behind.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      stopStream();
    };
  }, [onClose, stopStream]);

  function capture() {
    const v = videoRef.current;
    if (!v || state !== "live" || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    navigator.vibrate?.(30);
    canvas.toBlob(
      (blob) => {
        if (blob) onCapture(new File([blob], `page-${Date.now()}.jpg`, { type: "image/jpeg" }));
      },
      "image/jpeg",
      0.92,
    );
  }

  const problem = state === "denied" || state === "unavailable";

  // Rendered at the top level of the page so it covers everything, including the floating Listen button.
  return createPortal(
    <div className="camera" role="dialog" aria-modal="true" aria-label={t("cameraTitle")}>
      <div className="camera-top">
        <strong>{t("cameraTitle")}</strong>
        <button type="button" className="camera-icon-btn" onClick={onClose} aria-label={t("closeCamera")}>
          <XIcon size={22} />
        </button>
      </div>

      <div className="camera-stage">
        {/* muted + playsInline are needed for the preview to play on phones */}
        <video ref={videoRef} className={`camera-video ${facing === "user" ? "mirrored" : ""}`} playsInline muted autoPlay />
        {state === "live" && <div className="camera-frame" aria-hidden />}
        {flash && <div className="camera-flash" aria-hidden />}
        {state === "starting" && <p className="camera-msg">{t("cameraStarting")}</p>}
        {problem && (
          <div className="camera-msg camera-problem" role="alert">
            <p>{t(state === "denied" ? "cameraDenied" : "cameraUnavailable")}</p>
            <button type="button" className="btn btn-accent" onClick={onUploadInstead}>
              {t("uploadInstead")}
            </button>
          </div>
        )}
      </div>

      {!problem && <p className="camera-tip">{t("cameraTip")}</p>}

      <div className="camera-bottom">
        <div className="camera-side">
          {pagesTaken > 0 && <span className="camera-count">{t("photosTaken", { n: pagesTaken })}</span>}
        </div>
        <button
          type="button"
          className="camera-shutter"
          onClick={capture}
          disabled={state !== "live"}
          aria-label={t("capture")}
        >
          <CameraIcon size={30} />
        </button>
        <div className="camera-side camera-side-end">
          {canSwitch && state === "live" && (
            <button
              type="button"
              className="camera-icon-btn"
              onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
              aria-label={t("switchCamera")}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 7h3l2-3h6l2 3h3v12H4z" />
                <path d="M9 13a3 3 0 0 0 5.2 2M15 11a3 3 0 0 0-5.2-2" />
                <path d="M14 15.5V13h2.5M10 8.5V11H7.5" />
              </svg>
            </button>
          )}
          {pagesTaken > 0 && (
            <button type="button" className="btn btn-accent camera-done" onClick={onClose}>
              {t("cameraDone")}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
