// src/pages/BulkUpload.jsx
// Bulk CSV/JSON import. The backend became registry-driven on 2026-08-25; this
// page followed the same day.
//
// Everything segment-specific here now comes from @explora/shared SEGMENTS.
// It previously held TWO hardcoded copies of segment knowledge — the dropdown
// and the "Expected columns" hint — and the hint was not merely stale but
// WRONG: it offered `summary` for Believe It or Not, which has no summary field
// (it has `fact`). Anyone building a spreadsheet from that hint would have had
// every row rejected.
//
// Drafts (2026-10-18): every imported row is saved as a DRAFT, and picture
// columns are optional — pictures can be added later in Manage, and are
// needed before an article can go live.
import React, { useEffect, useMemo, useRef, useState } from "react";
import client from "../api/client";
import { PageHeader } from "../components/ui";
import { SEGMENTS, getSegmentMeta } from "@explora/shared";
import {
  Box, Heading, VStack, Input, Button, Text, Select,
  Progress, HStack, useToast, Code, Badge
} from "@chakra-ui/react";

const BulkUpload = () => {
  const toast = useToast();
  const [segment, setSegment] = useState("news");
  const [file, setFile] = useState(null);

  // progress / results
  const [uploading, setUploading] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [current, setCurrent] = useState(0);
  const [success, setSuccess] = useState(0);
  const [duplicates, setDuplicates] = useState(0);
  const [errors, setErrors] = useState([]);
  const [serverPct, setServerPct] = useState(0);

  // report link
  const [reportUrl, setReportUrl] = useState("");
  const [uploadId, setUploadId] = useState("");
  const pollTimer = useRef(null);

  /**
   * Column hints, derived rather than hardcoded.
   *
   * NOTE (2026-08-25): `image: "array10"` implies BOTH points1..10 and
   * images1..10, because the shared mirror lists only `title` for top10 — the
   * points array lives in the backend registry and was never mirrored, since
   * the admin form handles it as a special case. That asymmetry is a symptom of
   * the registry duplication already flagged in PLAN.md; when the shared file is
   * generated from engine/registry.js this branch disappears.
   *
   * Since 2026-10-18 the picture columns are listed as optional (drafts).
   */
  const expected = useMemo(() => {
    const meta = getSegmentMeta(segment);
    if (!meta) return { required: "—", optional: "" };

    const required = [];
    const optional = [];
    for (const f of meta.fields || []) (f.required ? required : optional).push(f.name);

    if (meta.image === "single") optional.unshift("image");
    if (meta.image === "array10") {
      required.push("points1..points10");
      optional.unshift("images1..images10");
    }
    (meta.categoryRequired ? required : optional).push("category");

    return { required: required.join(", "), optional: optional.join(", ") };
  }, [segment]);

  useEffect(() => {
    console.log("[BulkUpload:UI] Mount -> segment:", segment);
    return () => {
      console.log("[BulkUpload:UI] Unmount -> clearing poller");
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, []);

  const resetResults = () => {
    setReportUrl("");
    setErrors([]);
    setProcessed(0);
    setCurrent(0);
    setSuccess(0);
    setDuplicates(0);
    setServerPct(0);
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0] || null;
    console.log("[BulkUpload:UI] File selected:", selected?.name);
    setFile(selected);
    resetResults();
  };

  const startPolling = (id) => {
    console.log("[BulkUpload:UI] startPolling uploadId:", id);
    pollTimer.current = setInterval(async () => {
      try {
        const res = await client.get(`/api/bulk-upload/progress/${id}`);
        const data = res.data;
        console.log("[BulkUpload:UI] poll:", data);

        const pct = data.total > 0 ? Math.round((data.current / data.total) * 100) : 0;
        setServerPct(pct);
        setProcessed(data.total || 0);
        // Was setProcessed(data.total) only, and the label printed the total
        // twice — so it read "2/2" from the first tick regardless of progress.
        setCurrent(data.current || 0);
        setSuccess(data.success || 0);
        setDuplicates(data.duplicates || 0);

        if (data.status === "done" || data.status === "failed") {
          clearInterval(pollTimer.current);
          pollTimer.current = null;
        }
      } catch (err) {
        console.warn("[BulkUpload:UI] poll error:", err);
      }
    }, 1000);
  };

  const handleUpload = async () => {
    if (!file) {
      toast({ title: "No file", description: "Choose a file first.", status: "warning" });
      return;
    }

    try {
      setUploading(true);
      resetResults();
      console.log("[BulkUpload:UI] Upload start. Segment:", segment, "File:", file.name);

      // 1) Init uploadId
      const initRes = await client.post(`/api/bulk-upload/init`);
      const { uploadId: idFromServer } = initRes.data;
      console.log("[BulkUpload:UI] Received uploadId:", idFromServer);
      setUploadId(idFromServer);
      startPolling(idFromServer);

      // 2) POST the file
      const form = new FormData();
      form.append("file", file);

      console.log("[BulkUpload:UI] POST ->", `/api/bulk-upload/${segment}?uploadId=${idFromServer}`);
      const res = await client.post(
        `/api/bulk-upload/${segment}?uploadId=${idFromServer}`,
        form
      );
      const data = res.data;
      console.log("[BulkUpload:UI] Server response:", data);

      // 3) Show result
      setProcessed(data.processed || 0);
      setCurrent(data.processed || 0);
      setSuccess(data.success || 0);
      setDuplicates(data.duplicates || 0);
      setErrors(data.errors || []);
      setReportUrl(data.reportUrl || "");

      // Duplicates are reported separately: a run where every row already
      // existed is "Processed 2, Success 0, Errors 0", which is true and
      // explains nothing on its own.
      const skipped = data.duplicates ? `, Duplicates ${data.duplicates}` : "";
      if (data.errorCount > 0) {
        toast({
          title: "Completed with errors",
          description: `Processed ${data.processed}, Errors ${data.errorCount}${skipped}`,
          status: "warning",
        });
      } else if (data.duplicates > 0 && data.success === 0) {
        toast({
          title: "Nothing imported",
          description: `All ${data.duplicates} row(s) already exist in this segment.`,
          status: "info",
        });
      } else {
        toast({
          title: "Bulk Upload Completed",
          description: `Saved as drafts: ${data.success}${skipped}. Put them live from Manage.`,
          status: "success",
        });
      }
    } catch (err) {
      console.error("[BulkUpload:UI] Upload failed:", err);
      toast({ title: "Upload failed", description: String(err), status: "error" });
    } finally {
      setUploading(false);
      setServerPct(100);
    }
  };

  // Robust downloader (blob) so it works with auth/proxies too
  const handleDownloadReport = async () => {
    if (!reportUrl) return;
    const href = reportUrl; // client resolves relative URLs against the API base

    console.log("[BulkUpload:UI] Download report clicked:", href);

    try {
      const res = await client.get(href, { responseType: "blob" });
      const blob = res.data;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bulk-report-${uploadId || "latest"}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      console.log("[BulkUpload:UI] Report download triggered.");
    } catch (e) {
      console.error("[BulkUpload:UI] Report download failed:", e);
      toast({ title: "Download failed", description: String(e), status: "error" });
    }
  };

  return (
    <Box maxW="900px">
      <PageHeader
        title="Bulk Upload"
        description="Add many articles at once from a CSV or JSON file. Every row is saved as a draft; rows that already exist are skipped."
      />

      <VStack align="stretch" spacing={4}>
        <Box>
          <Text fontWeight="semibold" mb={2}>Select segment</Text>
          <Select
            value={segment}
            onChange={(e) => {
              console.log("[BulkUpload:UI] Segment changed:", e.target.value);
              setSegment(e.target.value);
              resetResults();
            }}
          >
            {SEGMENTS.map((s) => (
              <option key={s.key} value={s.key}>{s.label}</option>
            ))}
          </Select>
          <Text mt={1} fontSize="sm" color="gray.600">
            Required columns: <Code>{expected.required}</Code>
          </Text>
          {expected.optional && (
            <Text mt={1} fontSize="sm" color="gray.500">
              Optional: <Code>{expected.optional}</Code>
            </Text>
          )}
          <Text mt={1} fontSize="xs" color="gray.500">
            Column names ignore capitals, spaces and underscores. Numbered columns
            accept either spelling (point1 or points1). Pictures can be left out and
            added later in Manage; an article needs its picture before it can go live.
          </Text>
        </Box>

        <Input type="file" accept=".csv,.json" onChange={handleFileChange} bg="white" />

        {file && (
          <Text fontSize="sm" color="gray.600">
            Selected file: <strong>{file.name}</strong>
          </Text>
        )}

        <Box>
          <Text mb={1}>
            Processing on server… {processed ? `${current}/${processed}` : "—"}
          </Text>
          <Progress value={serverPct} size="sm" />
          <Text mt={1} fontSize="sm">
            Success: <Badge colorScheme="green">{success}</Badge>{" "}
            • Duplicates: <Badge colorScheme="yellow">{duplicates}</Badge>{" "}
            • Errors: <Badge colorScheme="red">{errors.length}</Badge>
          </Text>
        </Box>

        <HStack>
          <Button
            colorScheme="teal"
            onClick={handleUpload}
            isLoading={uploading}
            loadingText="Uploading"
          >
            Upload
          </Button>

          <Button
            onClick={handleDownloadReport}
            isDisabled={!reportUrl}
            variant="outline"
          >
            Download report
          </Button>
        </HStack>

        <Box mt={4} p={4} bg="gray.50" borderRadius="md" border="1px solid #eee">
          <Heading size="sm" mb={3}>Result</Heading>
          <Text>Processed: {processed}</Text>
          <Text>Success (saved as drafts): {success}</Text>
          <Text>Duplicates skipped: {duplicates}</Text>
          <Text>Errors: {errors.length}</Text>

          {errors.length > 0 && (
            <Box mt={3}>
              {errors.map((e, i) => (
                <Box key={i} mb={3} p={3} bg="red.50" border="1px solid #fbb">
                  <Text fontWeight="bold">Row {e.index}: {e.reason}</Text>
                  <Code whiteSpace="pre-wrap" display="block" mt={2}>
                    {JSON.stringify(e.raw, null, 2)}
                  </Code>
                </Box>
              ))}
            </Box>
          )}
        </Box>

        <Text fontSize="xs" color="gray.500">
          [BulkUpload:UI] Console logs are enabled for file selection, segment change, upload progress, polling updates, and server response.
        </Text>
      </VStack>
    </Box>
  );
};

export default BulkUpload;
