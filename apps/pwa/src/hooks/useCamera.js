import { useCallback, useEffect, useRef, useState } from "react";
import { CAMERA_CONFIG } from "../config/camera.js";

const CAMERA_DENIED_MESSAGE =
  "Pehredaar needs the camera to watch the pot. Allow camera access for this site in your browser settings, then try again.";

/**
 * Rear camera preview plus frame capture.
 * Frames are cropped to the framing box, scaled to 640 px wide, JPEG 0.7.
 */
export function useCamera({ enabled = true } = {}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const attemptRef = useRef(0);
  const [status, setStatus] = useState("idle"); // idle | starting | ready | denied | error
  const [error, setError] = useState(null);

  const stop = useCallback(() => {
    attemptRef.current += 1;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("idle");
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setError(
        "This browser cannot open the camera. Use Chrome or Safari over HTTPS.",
      );
      return;
    }

    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    setStatus("starting");
    setError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (attempt !== attemptRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      setStatus("ready");
    } catch (err) {
      const name = err?.name;
      if (name === "NotAllowedError" || name === "SecurityError") {
        setStatus("denied");
        setError(CAMERA_DENIED_MESSAGE);
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setStatus("error");
        setError(
          "No camera found on this device. Connect a camera and try again.",
        );
      } else {
        setStatus("error");
        setError(err?.message || "Could not start the camera.");
      }
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (status !== "ready" || !video || !stream) return;
    video.srcObject = stream;
    const played = video.play();
    if (played && typeof played.catch === "function") played.catch(() => {});
  }, [status]);

  useEffect(() => {
    if (!enabled) return undefined;
    start();
    return () => stop();
  }, [enabled, start, stop]);

  /** Crop to the framing box and return a JPEG Blob, or null if not ready. */
  const captureFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;

    const box = CAMERA_CONFIG.FRAMING_BOX;
    const sourceWidth = Math.round(video.videoWidth * box.width);
    const sourceHeight = Math.round(video.videoHeight * box.height);
    const sourceX = Math.round(video.videoWidth * box.x);
    const sourceY = Math.round(video.videoHeight * box.y);
    const scale = Math.min(1, CAMERA_CONFIG.FRAME_MAX_WIDTH / sourceWidth);

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(sourceWidth * scale);
    canvas.height = Math.round(sourceHeight * scale);

    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(
      video,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    return new Promise((resolve) => {
      canvas.toBlob(
        (blob) => resolve(blob),
        "image/jpeg",
        CAMERA_CONFIG.JPEG_QUALITY,
      );
    });
  }, []);

  return {
    videoRef,
    status,
    error,
    ready: status === "ready",
    start,
    stop,
    retry: start,
    captureFrame,
  };
}
