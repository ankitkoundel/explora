// Admin/src/pages/adsUpload.js
// Video ads (feature/ads, session 4). A video goes from this browser STRAIGHT
// to S3 with a short-lived signed URL from the backend — not through the
// server, which is small and sleeps on the free plan. Before uploading, this
// page checks the file (MP4, ≤ 20 MB, ≤ 30 s) and takes the poster image from
// an early frame, so no separate poster upload is needed.
import client from "../api/client";

export const VIDEO_MAX_BYTES = 20 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 30;

const unwrap = (r) => r.data.data;

// Duration + a JPEG of an early frame (scaled to at most 720 px wide).
export function readVideo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "auto";
    v.muted = true;
    v.playsInline = true;
    const done = (fn) => (arg) => {
      URL.revokeObjectURL(url);
      fn(arg);
    };
    const fail = done(reject);
    v.onerror = () => fail(new Error("This video cannot be read by the browser — use an MP4 (H.264)."));
    v.onloadedmetadata = () => {
      // An early frame, not 0: many videos start on black.
      v.currentTime = Math.min(0.5, (v.duration || 1) / 3);
    };
    v.onseeked = () => {
      try {
        const scale = Math.min(1, 720 / (v.videoWidth || 720));
        const c = document.createElement("canvas");
        c.width = Math.round((v.videoWidth || 720) * scale);
        c.height = Math.round((v.videoHeight || 1280) * scale);
        c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(
          (poster) => (poster ? done(resolve)({ duration: v.duration, poster }) : fail(new Error("Could not make a poster image."))),
          "image/jpeg",
          0.82
        );
      } catch (e) {
        fail(e);
      }
    };
    v.src = url;
  });
}

/** Problems with a picked video file, or null when it is fine. */
export async function checkVideo(file) {
  if (file.type !== "video/mp4") return "Video must be an MP4 file.";
  if (file.size > VIDEO_MAX_BYTES) return `Video is ${(file.size / 1048576).toFixed(1)} MB — the limit is 20 MB.`;
  const { duration } = await readVideo(file);
  if (!(duration > 0)) return "Could not read the video's length.";
  if (duration > VIDEO_MAX_SECONDS + 0.5) return `Video is ${Math.round(duration)} s long — the limit is 30 s.`;
  return null;
}

// PUT a file to a signed S3 URL with progress (fetch cannot report upload
// progress). Not through the admin's axios client: that would add the admin
// login token to a request going to AWS.
function putToS3(url, blob, contentType, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Storage refused the upload (${xhr.status}). If this is the first video, check the S3 CORS rule (RUNBOOK).`));
    xhr.onerror = () => reject(new Error("Upload to storage failed — network error or the S3 CORS rule is missing (RUNBOOK)."));
    xhr.send(blob);
  });
}

/**
 * Upload a checked video and its poster. Returns { videoKey, posterKey } for
 * the create/update call. onProgress(0..1).
 */
export async function uploadVideo(file, onProgress) {
  const { poster } = await readVideo(file);
  const v = unwrap(await client.post("/api/v1/admin/ads/upload-url", { kind: "video", size: file.size }));
  await putToS3(v.uploadUrl, file, "video/mp4", (p) => onProgress?.(p * 0.95));
  const p = unwrap(await client.post("/api/v1/admin/ads/upload-url", { kind: "poster", size: poster.size }));
  await putToS3(p.uploadUrl, poster, "image/jpeg");
  onProgress?.(1);
  return { videoKey: v.key, posterKey: p.key };
}
