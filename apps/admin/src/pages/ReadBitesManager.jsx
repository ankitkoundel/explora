import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Heading,
  Table,
  Thead,
  Tbody,
  Tr,
  Th,
  Td,
  Image,
  Text,
  HStack,
  VStack,
  Spacer,
  Checkbox,
  IconButton,
  Button,
  Input,
  InputGroup,
  InputLeftElement,
  Select,
  Tooltip,
  useToast,
  Spinner,
  Link as ChakraLink,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  FormControl,
  FormLabel,
  Textarea,
  useDisclosure,
} from "@chakra-ui/react";
import { SearchIcon, ExternalLinkIcon, DeleteIcon, EditIcon } from "@chakra-ui/icons";
import axios from "axios";

const API_BASE = "http://localhost:5000/api/read-bites"; // list, update, delete, bulk

export default function ReadBitesManager() {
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
  const [editSummary, setEditSummary] = useState("");
  const [editAffiliate, setEditAffiliate] = useState("");
  const [editFile, setEditFile] = useState(null);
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

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  // clear selection when query changes
  useEffect(() => {
    setSelected(new Set());
  }, [page, limit, debouncedQ]);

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
    if (checked) {
      setSelected(new Set(items.map((i) => i.id)));
    } else {
      setSelected(new Set());
    }
  };

  const toggleOne = (id, checked) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  // actions
  const deleteOne = async (id) => {
    if (!window.confirm("Delete this item? This cannot be undone.")) return;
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
    if (ids.length === 0) return;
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
    setEditSummary(row.summary || "");
    setEditAffiliate(row.affiliateLink || "");
    setEditFile(null);
    onOpen();
  };

  const saveEdit = async () => {
    if (!editItem) return;
    setSaving(true);
    try {
      const form = new FormData();
      form.append("title", editTitle || "");
      form.append("summary", editSummary || "");
      form.append("affiliateLink", editAffiliate || "");
      if (editFile) form.append("image1", editFile); // field name is image1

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
      <Button
        onClick={() => setPage((p) => Math.max(1, p - 1))}
        isDisabled={page <= 1 || loading}
      >
        Prev
      </Button>
      <Text>
        Page <b>{page}</b> / {totalPages}
      </Text>
      <Button
        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
        isDisabled={page >= totalPages || loading}
      >
        Next
      </Button>
    </HStack>
  );

  return (
    <Box p={6}>
      <Heading size="lg" mb={4}>
        Manage Read Bites
      </Heading>

      {/* toolbar */}
      <HStack mb={4} spacing={4} align="center">
        <InputGroup maxW="360px">
          <InputLeftElement pointerEvents="none">
            <SearchIcon color="gray.400" />
          </InputLeftElement>
        <Input
            placeholder="Search title or summary…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </InputGroup>

        <HStack spacing={2}>
          <Text fontSize="sm" color="gray.500">
            Rows:
          </Text>
          <Select
            value={limit}
            onChange={(e) => {
              setPage(1);
              setLimit(Number(e.target.value));
            }}
            w="80px"
          >
            {[10, 20, 50].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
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
              <Th w="76px">Image</Th>
              <Th>Title</Th>
              <Th>Summary</Th>
              <Th>Affiliate Link</Th>
              <Th w="160px">Created</Th>
              <Th w="160px">Updated</Th>
              <Th w="190px" textAlign="right">
                Actions
              </Th>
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
                  <Text py={6} color="gray.500" textAlign="center">
                    No results.
                  </Text>
                </Td>
              </Tr>
            ) : (
              items.map((row) => (
                <Tr key={row.id}>
                  <Td>
                    <Checkbox
                      isChecked={selected.has(row.id)}
                      onChange={(e) => toggleOne(row.id, e.target.checked)}
                    />
                  </Td>
                  <Td>
                    <Image
                      src={row.image}
                      alt={row.title}
                      boxSize="56px"
                      objectFit="cover"
                      borderRadius="md"
                    />
                  </Td>
                  <Td maxWidth="260px">
                    <VStack align="start" spacing={0}>
                      <Text fontWeight="semibold" noOfLines={1}>
                        {row.title}
                      </Text>
                      <Text fontSize="xs" color="gray.500" noOfLines={1}>
                        {row.id}
                      </Text>
                    </VStack>
                  </Td>
                  <Td maxWidth="420px">
                    <Text noOfLines={2}>{row.summary}</Text>
                  </Td>
                  <Td maxWidth="300px">
                    {row.affiliateLink ? (
                      <ChakraLink href={row.affiliateLink} color="blue.500" isExternal>
                        {row.affiliateLink} <ExternalLinkIcon mx="2px" />
                      </ChakraLink>
                    ) : (
                      <Text color="gray.500">—</Text>
                    )}
                  </Td>
                  <Td>
                    <Text fontSize="sm">
                      {new Date(row.createdAt).toLocaleString()}
                    </Text>
                  </Td>
                  <Td>
                    <Text fontSize="sm">
                      {new Date(row.updatedAt).toLocaleString()}
                    </Text>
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
        <Text color="gray.600">
          Showing <b>{items.length}</b> of <b>{total}</b>
        </Text>
        <Spacer />
        <Pagination />
      </HStack>

      {/* Edit Modal */}
      <Modal isOpen={isOpen} onClose={() => (saving ? null : onClose())} size="lg">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>Edit Read Bite</ModalHeader>
          <ModalCloseButton disabled={saving} />
          <ModalBody>
            {editItem && (
              <VStack align="stretch" spacing={4}>
                <FormControl>
                  <FormLabel>Title</FormLabel>
                  <Input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    placeholder="Title"
                  />
                </FormControl>
                <FormControl>
                  <FormLabel>Summary</FormLabel>
                  <Textarea
                    value={editSummary}
                    onChange={(e) => setEditSummary(e.target.value)}
                    placeholder="Summary"
                    rows={4}
                  />
                </FormControl>
                <FormControl>
                  <FormLabel>Affiliate Link</FormLabel>
                  <Input
                    value={editAffiliate}
                    onChange={(e) => setEditAffiliate(e.target.value)}
                    placeholder="https://example.com/book"
                  />
                </FormControl>
                <FormControl>
                  <FormLabel>Image (optional)</FormLabel>
                  <Input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setEditFile(e.target.files?.[0] || null)}
                  />
                  <HStack mt={2} spacing={3}>
                    <Text fontSize="sm" color="gray.500">
                      Current:
                    </Text>
                    <Image
                      src={editItem.image}
                      alt="current"
                      boxSize="72px"
                      objectFit="cover"
                      borderRadius="md"
                    />
                    {editFile && (
                      <Text fontSize="sm" color="green.600">
                        New file selected: {editFile.name}
                      </Text>
                    )}
                  </HStack>
                </FormControl>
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
