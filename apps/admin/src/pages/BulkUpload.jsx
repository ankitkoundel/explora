// src/pages/BulkUpload.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Box, Heading, VStack, Input, Button, Text, Select,
  Progress, HStack, useToast, Code, Badge
} from "@chakra-ui/react";

// 🔧 Point to your API
const API_BASE = process.env.REACT_APP_API_BASE || "http://localhost:5000";

const BulkUpload = () => {
  const toast = useToast();
  const [segment, setSegment] = useState("news");
  const [file, setFile] = useState(null);

  // progress / results
  const [uploading, setUploading] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [success, setSuccess] = useState(0);
  const [errors, setErrors] = useState([]);
  const [serverPct, setServerPct] = useState(0);

  // NEW: report link
  const [reportUrl, setReportUrl] = useState("");
  const [uploadId, setUploadId] = useState("");
  const pollTimer = useRef(null);

  const expectedBySegment = useMemo(() => {
    switch (segment) {
      case "news":
      case "movie-minute":
      case "read-bites":
      case "believe":
        return "title, summary, image";
      case "tell-me-why":
        return "question, answer, image";
      case "top10":
        return "title, category, points1..points10, images1..images10";
      default:
        return "—";
    }
  }, [segment]);

  useEffect(() => {
    console.log("[BulkUpload:UI] Mount -> segment:", segment);
    return () => {
      console.log("[BulkUpload:UI] Unmount -> clearing poller");
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, []);

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0] || null;
    console.log("[BulkUpload:UI] File selected:", selected?.name);
    setFile(selected);
    setReportUrl(""); // reset previous report
    setErrors([]);
    setProcessed(0);
    setSuccess(0);
    setServerPct(0);
  };

  const startPolling = (id) => {
    console.log("[BulkUpload:UI] startPolling uploadId:", id);
    pollTimer.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/bulk-upload/progress/${id}`);
        const data = await res.json();
        console.log("[BulkUpload:UI] poll:", data);

        const pct =
          data.total > 0 ? Math.round((data.current / data.total) * 100) : 0;
        setServerPct(pct);
        setProcessed(data.total || 0);
        setSuccess(data.success || 0);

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
      setErrors([]);
      setReportUrl("");
      setServerPct(0);
      console.log("[BulkUpload:UI] Upload start. Segment:", segment, "File:", file.name);

      // 1) Init uploadId
      const initRes = await fetch(`${API_BASE}/api/bulk-upload/init`, { method: "POST" });
      const { uploadId: idFromServer } = await initRes.json();
      console.log("[BulkUpload:UI] Received uploadId:", idFromServer);
      setUploadId(idFromServer);
      startPolling(idFromServer);

      // 2) POST the file
      const form = new FormData();
      form.append("file", file);

      console.log("[BulkUpload:UI] POST ->", `${API_BASE}/api/bulk-upload/${segment}?uploadId=${idFromServer}`);
      const res = await fetch(
        `${API_BASE}/api/bulk-upload/${segment}?uploadId=${idFromServer}`,
        { method: "POST", body: form }
      );
      const data = await res.json();
      console.log("[BulkUpload:UI] Server response:", data);

      // 3) Show result
      setProcessed(data.processed || 0);
      setSuccess(data.success || 0);
      setErrors(data.errors || []);
      setReportUrl(data.reportUrl || ""); // <-- NEW: backend sends this when any row failed

      if (data.errorCount > 0) {
        toast({
          title: "Completed with errors",
          description: `Processed ${data.processed}, Errors ${data.errorCount}`,
          status: "warning",
        });
      } else {
        toast({
          title: "Bulk Upload Completed",
          description: `Processed: ${data.processed}, Success: ${data.success}, Errors: 0`,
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

  // NEW: robust downloader (blob) so it works with auth/proxies too
  const handleDownloadReport = async () => {
    if (!reportUrl) return;
    const href = reportUrl.startsWith("http")
      ? reportUrl
      : `${API_BASE}${reportUrl}`;

    console.log("[BulkUpload:UI] Download report clicked:", href);

    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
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
    <Box maxW="900px" mx="auto" py={8}>
      <Heading size="lg" mb={6}>Bulk Upload Content</Heading>

      <VStack align="stretch" spacing={4}>
        <Box>
          <Text fontWeight="semibold" mb={2}>Select segment</Text>
          <Select
            value={segment}
            onChange={(e) => {
              console.log("[BulkUpload:UI] Segment changed:", e.target.value);
              setSegment(e.target.value);
              setReportUrl("");
              setErrors([]);
            }}
          >
            <option value="news">News</option>
            <option value="movie-minute">Movie Minute</option>
            <option value="read-bites">Read Bites</option>
            <option value="believe">Believe It or Not</option>
            <option value="tell-me-why">Tell Me Why</option>
            <option value="top10">Top 10</option>
          </Select>
          <Text mt={1} fontSize="sm" color="gray.600">
            Expected columns: <Code>{expectedBySegment}</Code>
          </Text>
        </Box>

        <Input type="file" accept=".csv,.json" onChange={handleFileChange} bg="white" />

        {file && (
          <Text fontSize="sm" color="gray.600">
            Selected file: <strong>{file.name}</strong>
          </Text>
        )}

        <Box>
          <Text mb={1}>Processing on server… {processed ? `${processed}/${processed}` : "—"}</Text>
          <Progress value={serverPct} size="sm" />
          <Text mt={1} fontSize="sm">
            Success: <Badge colorScheme="green">{success}</Badge>{" "}
            • Errors: <Badge colorScheme="red">{errors.length}</Badge>
          </Text>
        </Box>

        <HStack>
          <Button
            colorScheme="blue"
            onClick={handleUpload}
            isLoading={uploading}
            loadingText="Uploading"
          >
            Upload
          </Button>

          {/* NEW: Download report button */}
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
          <Text>Success: {success}</Text>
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
