// Frontend/src/pages/SegmentManager.jsx
import React, { useEffect, useMemo, useState } from "react";
import axios from "axios";
import {
  Badge,
  Box,
  Button,
  Divider,
  Flex,
  Heading,
  HStack,
  IconButton,
  Input,
  Spinner,
  Switch,
  Text,
  Tooltip,
  useToast,
  VStack,
} from "@chakra-ui/react";
import {
  CheckIcon,
  CloseIcon,
  EditIcon,
  RepeatIcon,
  DragHandleIcon,
  InfoOutlineIcon,
} from "@chakra-ui/icons";
import { useSegments } from "../context/SegmentsContext";

/** ✅ Full URL base (Option A) */
const API_ROOT =
  process.env.REACT_APP_API_BASE ||
  process.env.VITE_API_BASE ||
  "http://localhost:5000";
const SEGMENT_API = `${API_ROOT}/api/segment`;

// fallback pretty: "tell-me-why" -> "Tell Me Why"
const pretty = (s) =>
  String(s || "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

export default function SegmentManager() {
  const toast = useToast();
  const { refetch } = useSegments(); // keep context in sync for Sidebar, etc.

  // local list (always loaded from /segment/list so it's position-sorted)
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);

  // save/drag helpers
  const [saving, setSaving] = useState(false);
  const [draggingId, setDraggingId] = useState(null);
  const [serverSnapshot, setServerSnapshot] = useState([]); // ids[] as last saved order

  // per-row busy state (for toggle/label ops)
  const [busy, setBusy] = useState({}); // { [segmentKey]: true }

  // ---------- Load sorted list ----------
  const load = async () => {
    try {
      setLoading(true);
      const url = `${SEGMENT_API}/list`;
      console.log(`[UI] GET ${url}`);
      const { data } = await axios.get(url, { timeout: 20000 });
      const normalized = (data || []).map((s) => {
        const eff = (s.label && String(s.label).trim()) || pretty(s.segment);
        return { ...s, effectiveLabel: eff, _editing: false, _draft: eff };
      });
      setRows(normalized);
      setServerSnapshot(normalized.map((s) => s._id));
    } catch (err) {
      console.error("Failed to load segments:", err?.response?.data || err.message);
      toast({
        title: "Load failed",
        description:
          err?.response?.data?.error || "Could not fetch segments. Check server.",
        status: "error",
        duration: 4000,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  // ---------- Helpers ----------
  const validate = (v) => {
    const x = String(v || "").trim();
    if (x.length < 2) return "Label must be at least 2 characters.";
    if (x.length > 40) return "Label must be at most 40 characters.";
    return null;
  };

  const setRowPatch = (segment, patch) =>
    setRows((prev) =>
      prev.map((r) => (r.segment === segment ? { ...r, ...patch } : r))
    );

  const dirty = useMemo(() => {
    const a = rows.map((s) => s._id).join(",");
    const b = serverSnapshot.join(",");
    return a !== b;
  }, [rows, serverSnapshot]);

  // ---------- Toggle enabled ----------
  const handleToggle = async (segment, current) => {
    try {
      setBusy((b) => ({ ...b, [segment]: true }));
      await axios.put(`${SEGMENT_API}/toggle/${segment}`, { enabled: !current });
      toast({
        title: "Segment Updated",
        description: `${pretty(segment)} is now ${!current ? "enabled" : "disabled"}.`,
        status: "success",
        duration: 2000,
      });
      refetch?.(); // keep shared context fresh (Sidebar, etc.)
      // also reflect in local rows
      setRowPatch(segment, { enabled: !current });
    } catch (err) {
      toast({
        title: "Update failed",
        description: err?.response?.data?.error || err.message,
        status: "error",
        duration: 3000,
      });
    } finally {
      setBusy((b) => ({ ...b, [segment]: false }));
    }
  };

  // ---------- Label edit ----------
  const startEdit = (segment) => setRowPatch(segment, { _editing: true });

  const cancelEdit = (segment) =>
    setRowPatch(segment, (prev) => {
      const row = rows.find((r) => r.segment === segment);
      const eff = row?.effectiveLabel || pretty(segment);
      return { _editing: false, _draft: eff };
    });

  const saveLabel = async (segment) => {
    const row = rows.find((r) => r.segment === segment);
    const draft = (row?._draft ?? "").trim();
    const err = validate(draft);
    if (err) {
      toast({ title: "Invalid label", description: err, status: "warning" });
      return;
    }
    if (draft === row.effectiveLabel) {
      setRowPatch(segment, { _editing: false });
      return;
    }

    try {
      setBusy((b) => ({ ...b, [segment]: true }));
      await axios.put(`${SEGMENT_API}/update/${segment}`, { label: draft });
      toast({
        title: "Label saved",
        description: `${pretty(segment)} → “${draft}”`,
        status: "success",
        duration: 1800,
      });
      refetch?.();
      setRowPatch(segment, { _editing: false, effectiveLabel: draft, label: draft });
    } catch (e) {
      toast({
        title: "Save failed",
        description: e?.response?.data?.error || e.message,
        status: "error",
        duration: 3000,
      });
    } finally {
      setBusy((b) => ({ ...b, [segment]: false }));
    }
  };

  // ---------- Drag & Drop (HTML5) ----------
  const onDragStart = (e, id) => {
    setDraggingId(id);
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
  };

  const onDragOver = (e) => {
    e.preventDefault(); // allow drop
  };

  const onDrop = (e, overId) => {
    e.preventDefault();
    const dragged = draggingId || e.dataTransfer.getData("text/plain");
    if (!dragged || dragged === overId) return;

    const orig = [...rows];
    const from = orig.findIndex((s) => s._id === dragged);
    const to = orig.findIndex((s) => s._id === overId);
    if (from === -1 || to === -1) return;

    const moved = orig[from];
    const next = [...orig];
    next.splice(from, 1);
    next.splice(to, 0, moved);
    setRows(next);
    setDraggingId(null);
    console.log(`[UI] Reorder local: ${moved.segment} from ${from} → ${to}`);
  };

  // ---------- Save/Revert ----------
  const saveOrder = async () => {
    try {
      setSaving(true);
      const ids = rows.map((s) => s._id);
      const url = `${SEGMENT_API}/reorder`;
      console.log(`[UI] POST ${url}`, ids);
      const { data } = await axios.post(url, { ids }, { timeout: 20000 });
      toast({
        title: "Order saved",
        description: `Reordered ${data?.count ?? ids.length} segments`,
        status: "success",
        duration: 2500,
      });
      await load();
      refetch?.();
    } catch (err) {
      console.error("Failed to save order:", err?.response?.data || err.message);
      toast({
        title: "Save failed",
        description:
          err?.response?.data?.error ||
          "Could not save order. Ensure you included ALL segment ids.",
        status: "error",
        duration: 4000,
      });
    } finally {
      setSaving(false);
    }
  };

  const resetLocalOrder = () => {
    const idOrder = [...serverSnapshot];
    const map = new Map(rows.map((s) => [s._id, s]));
    const reset = idOrder.map((id) => map.get(id)).filter(Boolean);
    setRows(reset);
    toast({
      title: "Reverted",
      description: "List reverted to server order.",
      status: "info",
      duration: 2000,
    });
  };

  // ---------- UI ----------
  const listUI = useMemo(() => {
    if (loading) {
      return (
        <HStack>
          <Spinner />
          <Text>Loading segments…</Text>
        </HStack>
      );
    }
    if (!rows.length) {
      return (
        <Box p={6} textAlign="center" color="gray.500" borderWidth="1px" borderRadius="lg">
          No segments found.
        </Box>
      );
    }

    return (
      <VStack align="stretch" spacing={2}>
        {rows.map((seg, idx) => (
          <Flex
            key={seg._id}
            onDragOver={onDragOver}
            onDrop={(e) => onDrop(e, seg._id)}
            align="center"
            gap={3}
            p={3}
            borderWidth="1px"
            borderRadius="lg"
            bg={draggingId === seg._id ? "gray.50" : "white"}
          >
            {/* Drag handle */}
            <IconButton
              aria-label="drag"
              size="sm"
              icon={<DragHandleIcon />}
              variant="ghost"
              draggable
              onDragStart={(e) => onDragStart(e, seg._id)}
              cursor="grab"
            />
            <Badge>{idx + 1}</Badge>

            {/* Label + edit controls */}
            <HStack spacing={3} align="center" flex="1" minW={0}>
              {seg._editing ? (
                <>
                  <Input
                    size="sm"
                    maxW="360px"
                    value={seg._draft}
                    onChange={(e) =>
                      setRowPatch(seg.segment, { _draft: e.target.value })
                    }
                    isDisabled={!!busy[seg.segment]}
                    placeholder="Enter a friendly label"
                  />
                  <Tooltip label="Save">
                    <IconButton
                      aria-label="Save"
                      icon={<CheckIcon />}
                      size="sm"
                      colorScheme="green"
                      onClick={() => saveLabel(seg.segment)}
                      isLoading={!!busy[seg.segment]}
                    />
                  </Tooltip>
                  <Tooltip label="Cancel">
                    <IconButton
                      aria-label="Cancel"
                      icon={<CloseIcon />}
                      size="sm"
                      colorScheme="red"
                      onClick={() => cancelEdit(seg.segment)}
                      isDisabled={!!busy[seg.segment]}
                    />
                  </Tooltip>
                </>
              ) : (
                <>
                  <Text fontWeight="semibold" noOfLines={1}>
                    {seg.effectiveLabel}
                  </Text>

                  {/* ⓘ Tooltip with key/id (hidden by default) */}
                  <Tooltip
                    hasArrow
                    placement="top"
                    label={
                      <Box whiteSpace="pre-line">
                        {`key: ${seg.segment}\nid: ${seg._id}`}
                      </Box>
                    }
                  >
                    <IconButton
                      aria-label="View technical details"
                      icon={<InfoOutlineIcon />}
                      size="xs"
                      variant="ghost"
                    />
                  </Tooltip>

                  <Tooltip label="Edit label">
                    <IconButton
                      aria-label="Edit label"
                      icon={<EditIcon />}
                      size="xs"
                      colorScheme="teal"
                      variant="solid"
                      onClick={() => startEdit(seg.segment)}
                      isDisabled={!!busy[seg.segment]}
                    />
                  </Tooltip>
                </>
              )}
            </HStack>

            {/* Enabled toggle */}
            <HStack spacing={2} justify="flex-end" minW={{ md: "190px" }}>
              <Divider orientation="vertical" />
              <Text fontSize="sm" color="gray.600">
                Enabled
              </Text>
              <Switch
                isChecked={!!seg.enabled}
                onChange={() => handleToggle(seg.segment, !!seg.enabled)}
                colorScheme="teal"
                isDisabled={!!busy[seg.segment]}
              />
            </HStack>
          </Flex>
        ))}
      </VStack>
    );
  }, [rows, loading, busy, draggingId]);

  return (
    <Box p={6}>
      <Flex justify="space-between" align="center" mb={4}>
        <Heading size="lg">Segment Manager</Heading>
        <HStack>
          <Button
            onClick={load}
            variant="outline"
            leftIcon={<RepeatIcon />}
            isDisabled={loading || saving}
          >
            Refresh
          </Button>
          <Button onClick={resetLocalOrder} variant="ghost" isDisabled={!dirty || saving}>
            Revert Changes
          </Button>
          <Button
            colorScheme="blue"
            onClick={saveOrder}
            isLoading={saving}
            isDisabled={!dirty || loading}
          >
            Save Order
          </Button>
        </HStack>
      </Flex>

      <Text color="gray.500" mb={3}>
        Drag rows to change order. Saving sends a complete ordered list of IDs to the server.
      </Text>

      {listUI}
    </Box>
  );
}
