import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box, Heading, Table, Thead, Tbody, Tr, Th, Td, Image, Text,
  HStack, VStack, Spacer, Checkbox, IconButton, Button, Input,
  InputGroup, InputLeftElement, Select, Tooltip, useToast, Spinner,
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalCloseButton,
  ModalBody, ModalFooter, FormControl, FormLabel, Textarea, useDisclosure,
  SimpleGrid,
} from "@chakra-ui/react";
import { SearchIcon, DeleteIcon, EditIcon } from "@chakra-ui/icons";
import axios from "axios";

const API_BASE = "http://localhost:5000/api/top10";

export default function Top10Manager() {
  const toast = useToast();

  // table data
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // controls
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");

  // ui state
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(new Set());

  // edit modal state
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [editItem, setEditItem] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editPoints, setEditPoints] = useState(Array(10).fill(""));
  const [editFiles, setEditFiles] = useState(Array(10).fill(null));
  const [saving, setSaving] = useState(false);

  const searchDebounce = useRef(null);

  // debounce search
  useEffect(() => {
    if (searchDebounce.current) clearTimeout(searchDebounce.current);
    searchDebounce.current = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(searchDebounce.current);
  }, [q]);

  // fetch list
  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API_BASE}/list`, {
        params: { page, limit, q: debouncedQ },
      });
      const { items, total, totalPages } = res.data || {};
      setItems(items || []);
      setTotal(total || 0);
      setTotalPages(totalPages || 1);
    } catch (e) {
      toast({
        title: "Failed to load",
        description: e?.response?.data?.error || e.message,
        status: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [page, limit, debouncedQ, toast]);

  useEffect(() => { fetchList(); }, [fetchList]);

  // clear selection when result set changes
  useEffect(() => { setSelected(new Set()); }, [page, limit, debouncedQ]);

  // selection helpers
  const allChecked = useMemo(
    () => items.length > 0 && items.every((it) => selected.has(it.id)),
    [items, selected]
  );
  const someChecked = useMemo(
    () => items.some((it) => selected.has(it.id)) && !allChecked,
    [items, selected, allChecked]
  );

  const toggleAll = (checked) => {
    setSelected(checked ? new Set(items.map((i) => i.id)) : new Set());
  };
  const toggleOne = (id, checked) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  // actions
  const deleteOne = async (id) => {
    if (!window.confirm("Delete this Top 10? This cannot be undone.")) return;
    setBusy(true);
    try {
      await axios.delete(`${API_BASE}/${id}`);
      toast({ title: "Deleted", status: "success" });
      await fetchList();
    } catch (e) {
      toast({
        title: "Delete failed",
        description: e?.response?.data?.error || e.message,
        status: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  const bulkDelete = async () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} selected item(s)? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await axios.post(`${API_BASE}/bulk-delete`, { ids });
      toast({ title: `Deleted ${ids.length} item(s)`, status: "success" });
      setSelected(new Set());
      await fetchList();
    } catch (e) {
      toast({
        title: "Bulk delete failed",
        description: e?.response?.data?.error || e.message,
        status: "error",
      });
    } finally {
      setBusy(false);
    }
  };

  // edit flow
  const openEdit = (row) => {
    setEditItem(row);
    setEditTitle(row.title || "");
    setEditCategory(row.category || "");
    const pts = Array.isArray(row.points) ? row.points.slice(0, 10) : Array(10).fill("");
    while (pts.length < 10) pts.push("");
    setEditPoints(pts);
    setEditFiles(Array(10).fill(null));
    onOpen();
  };

  const setPoint = (index, value) => {
    setEditPoints(prev => {
      const next = prev.slice();
      next[index] = value;
      return next;
    });
  };

  const setFile = (index, file) => {
    setEditFiles(prev => {
      const next = prev.slice();
      next[index] = file;
      return next;
    });
  };

  const saveEdit = async () => {
    if (!editItem) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.append("title", editTitle || "");
      form.append("category", editCategory || "");

      // points1..points10 (pre-filled, so only empty if user purposely clears)
      for (let i = 0; i < 10; i++) {
        form.append(`points${i + 1}`, editPoints[i] ?? "");
      }

      // images1..images10 only if user picked a file
      for (let i = 0; i < 10; i++) {
        if (editFiles[i]) {
          form.append(`images${i + 1}`, editFiles[i]);
        }
      }

      await axios.put(`${API_BASE}/${editItem.id}`, form, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      toast({ title: "Saved", status: "success" });
      onClose();
      setEditItem(null);
      await fetchList();
    } catch (e) {
      toast({
        title: "Save failed",
        description: e?.response?.data?.error || e.message,
        status: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const Pagination = () => (
    <HStack spacing={3}>
      <Button onClick={() => setPage(p => Math.max(1, p - 1))} isDisabled={page <= 1 || loading}>
        Prev
      </Button>
      <Text>Page <b>{page}</b> / {totalPages}</Text>
      <Button onClick={() => setPage(p => Math.min(totalPages, p + 1))} isDisabled={page >= totalPages || loading}>
        Next
      </Button>
    </HStack>
  );

  return (
    <Box p={6}>
      <Heading size="lg" mb={4}>Manage Top 10</Heading>

      {/* toolbar */}
      <HStack mb={4} spacing={4} align="center">
        <InputGroup maxW="360px">
          <InputLeftElement pointerEvents="none">
            <SearchIcon color="gray.400" />
          </InputLeftElement>
          <Input
            placeholder="Search title, category, or points…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </InputGroup>

        <HStack spacing={2}>
          <Text fontSize="sm" color="gray.500">Rows:</Text>
          <Select
            value={limit}
            onChange={(e) => { setPage(1); setLimit(Number(e.target.value)); }}
            w="80px"
          >
            {[10, 20, 50].map(n => <option key={n} value={n}>{n}</option>)}
          </Select>
        </HStack>

        <Spacer />

        <Tooltip label="Delete selected">
          <Button
            colorScheme="red"
            leftIcon={<DeleteIcon />}
            onClick={bulkDelete}
            isDisabled={selected.size === 0 || busy}
          >
            Delete selected ({selected.size})
          </Button>
        </Tooltip>
      </HStack>

      {/* table */}
      <Box borderWidth="1px" borderRadius="md" overflowX="auto">
        <Table size="sm" variant="simple">
          <Thead bg="gray.50">
            <Tr>
              <Th w="36px">
                <Checkbox
                  isChecked={allChecked}
                  isIndeterminate={someChecked}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
              </Th>
              <Th w="76px">Cover</Th>
              <Th>Title</Th>
              <Th>Category</Th>
              <Th>Points (1st line)</Th>
              <Th w="160px">Created</Th>
              <Th w="160px">Updated</Th>
              <Th w="190px" textAlign="right">Actions</Th>
            </Tr>
          </Thead>
          <Tbody>
            {loading ? (
              <Tr>
                <Td colSpan={8}>
                  <HStack py={6} justify="center">
                    <Spinner />
                    <Text>Loading…</Text>
                  </HStack>
                </Td>
              </Tr>
            ) : items.length === 0 ? (
              <Tr>
                <Td colSpan={8}>
                  <Text py={6} color="gray.500" textAlign="center">No results.</Text>
                </Td>
              </Tr>
            ) : (
              items.map(row => (
                <Tr key={row.id}>
                  <Td>
                    <Checkbox
                      isChecked={selected.has(row.id)}
                      onChange={(e) => toggleOne(row.id, e.target.checked)}
                    />
                  </Td>
                  <Td>
                    <Image
                      src={Array.isArray(row.images) ? row.images[0] : undefined}
                      alt={row.title}
                      boxSize="56px"
                      objectFit="cover"
                      borderRadius="md"
                    />
                  </Td>
                  <Td maxW="260px">
                    <VStack align="start" spacing={0}>
                      <Text fontWeight="semibold" noOfLines={1}>{row.title}</Text>
                      <Text fontSize="xs" color="gray.500" noOfLines={1}>{row.id}</Text>
                    </VStack>
                  </Td>
                  <Td maxW="200px">
                    <Text noOfLines={1}>{row.category}</Text>
                  </Td>
                  <Td maxW="420px">
                    <Text noOfLines={1}>
                      {Array.isArray(row.points) && row.points[0] ? row.points[0] : "—"}
                    </Text>
                  </Td>
                  <Td>
                    <Text fontSize="sm">{new Date(row.createdAt).toLocaleString()}</Text>
                  </Td>
                  <Td>
                    <Text fontSize="sm">{new Date(row.updatedAt).toLocaleString()}</Text>
                  </Td>
                  <Td textAlign="right">
                    <HStack spacing={2} justify="flex-end">
                      <Tooltip label="Edit">
                        <IconButton
                          aria-label="Edit"
                          icon={<EditIcon />}
                          size="sm"
                          variant="ghost"
                          onClick={() => openEdit(row)}
                        />
                      </Tooltip>
                      <Tooltip label="Delete">
                        <IconButton
                          aria-label="Delete"
                          icon={<DeleteIcon />}
                          size="sm"
                          colorScheme="red"
                          variant="ghost"
                          onClick={() => deleteOne(row.id)}
                          isDisabled={busy}
                        />
                      </Tooltip>
                    </HStack>
                  </Td>
                </Tr>
              ))
            )}
          </Tbody>
        </Table>
      </Box>

      {/* footer */}
      <HStack mt={4}>
        <Text color="gray.600">Showing <b>{items.length}</b> of <b>{total}</b></Text>
        <Spacer />
        <Pagination />
      </HStack>

      {/* Edit Modal */}
      <Modal isOpen={isOpen} onClose={() => (saving ? null : onClose())} size="4xl">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Edit Top 10</ModalHeader>
          <ModalCloseButton disabled={saving} />
          <ModalBody>
            {editItem && (
              <VStack align="stretch" spacing={5}>
                <HStack spacing={4}>
                  <FormControl>
                    <FormLabel>Title</FormLabel>
                    <Input
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      placeholder="Title"
                    />
                  </FormControl>
                  <FormControl>
                    <FormLabel>Category</FormLabel>
                    <Input
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      placeholder="Category"
                    />
                  </FormControl>
                </HStack>

                <Box>
                  <FormLabel mb={2}>Points (1–10)</FormLabel>
                  <SimpleGrid columns={[1, 1, 2]} spacing={4}>
                    {Array.from({ length: 10 }).map((_, i) => (
                      <FormControl key={i}>
                        <FormLabel fontSize="sm" mb={1}>Point {i + 1}</FormLabel>
                        <Textarea
                          value={editPoints[i] || ""}
                          onChange={(e) => setPoint(i, e.target.value)}
                          rows={2}
                          placeholder={`Point ${i + 1}`}
                        />
                      </FormControl>
                    ))}
                  </SimpleGrid>
                </Box>

                <Box>
                  <FormLabel mb={2}>Replace Images (optional)</FormLabel>
                  <SimpleGrid columns={[1, 1, 2]} spacing={4}>
                    {Array.from({ length: 10 }).map((_, i) => {
                      const current =
                        Array.isArray(editItem.images) ? editItem.images[i] : null;
                      return (
                        <FormControl key={i}>
                          <FormLabel fontSize="sm" mb={1}>Image {i + 1}</FormLabel>
                          <HStack align="start" spacing={3}>
                            <Input
                              type="file"
                              accept="image/*"
                              onChange={(e) => setFile(i, e.target.files?.[0] || null)}
                            />
                            {current && (
                              <Image
                                src={current}
                                alt={`current-${i + 1}`}
                                boxSize="56px"
                                objectFit="cover"
                                borderRadius="md"
                              />
                            )}
                          </HStack>
                          {editFiles[i] && (
                            <Text mt={1} fontSize="xs" color="green.600">
                              New: {editFiles[i].name}
                            </Text>
                          )}
                        </FormControl>
                      );
                    })}
                  </SimpleGrid>
                </Box>
              </VStack>
            )}
          </ModalBody>
          <ModalFooter>
            <Button mr={3} onClick={onClose} variant="ghost" isDisabled={saving}>
              Cancel
            </Button>
            <Button colorScheme="blue" onClick={saveEdit} isLoading={saving}>
              Save
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
}
