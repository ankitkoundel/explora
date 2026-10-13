// Admin/src/pages/ContentManager.jsx
// ONE manager for every segment (replaces six near-identical pages, audit A3/F3).
// Driven by @explora/shared SEGMENTS + the /api/v1 admin endpoints.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  Badge, Box, Button, Checkbox, Flex, Heading, IconButton, Image, Input,
  Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader,
  ModalOverlay, Select, Spinner, Table, Tbody, Td, Text, Textarea, Th, Thead,
  Tr, useDisclosure, useToast,
} from "@chakra-ui/react";
import { BellIcon, DeleteIcon, EditIcon } from "@chakra-ui/icons";
import { getSegmentMeta, detailOnlyFields } from "@explora/shared";
import { toLocalInput } from "./dateTimeField";
import QuickNotify from "./QuickNotify";
import client from "../api/client";
import { PageHeader } from "../components/ui";

const PAGE_SIZE = 10;

export default function ContentManager() {
  const { segment } = useParams();
  const meta = getSegmentMeta(segment);
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null); // item being edited
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [notifyItem, setNotifyItem] = useState(null); // article for the quick "Notify" dialog

  const load = useCallback(async (p = 1, query = "") => {
    setLoading(true);
    try {
      const res = await client.get(`/api/v1/admin/content/${segment}`, {
        params: { page: p, limit: PAGE_SIZE, ...(query ? { q: query } : {}) },
      });
      setItems(res.data.data.items);
      setTotal(res.data.meta.total);
      setTotalPages(res.data.meta.totalPages);
      setPage(res.data.meta.page);
      setSelected(new Set());
    } catch (e) {
      toast({ status: "error", title: "Load failed", description: e?.response?.data?.error?.message || e.message });
    } finally {
      setLoading(false);
    }
  }, [segment, toast]);

  useEffect(() => { setQ(""); load(1, ""); }, [segment, load]);
  useEffect(() => {
    client.get("/api/v1/categories").then((r) => setCategories(r.data.data || [])).catch(() => {});
  }, []);

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => load(1, q), 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line

  const toggle = (id) => setSelected((s) => {
    const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n;
  });

  const removeOne = async (id) => {
    if (!window.confirm("Delete this item (and its images)?")) return;
    try {
      await client.delete(`/api/v1/admin/content/${segment}/${id}`);
      toast({ status: "success", title: "Deleted" });
      load(page, q);
    } catch (e) {
      toast({ status: "error", title: "Delete failed", description: e?.response?.data?.error?.message || e.message });
    }
  };

  const removeSelected = async () => {
    if (!selected.size) return;
    if (!window.confirm(`Delete ${selected.size} selected item(s)?`)) return;
    try {
      await client.post(`/api/v1/admin/content/${segment}/bulk-delete`, { ids: [...selected] });
      toast({ status: "success", title: `Deleted ${selected.size}` });
      load(1, q);
    } catch (e) {
      toast({ status: "error", title: "Bulk delete failed", description: e?.response?.data?.error?.message || e.message });
    }
  };

  const thumb = (it) => it.image || (Array.isArray(it.images) ? it.images[0] : null);

  if (!meta) return <Heading size="md">Unknown segment: {segment}</Heading>;

  return (
    <Box>
      <PageHeader
        title={`Manage ${meta.label}`}
        description="Search, edit, delete or send a notification about any article in this section."
        actions={
          <Button as={RouterLink} to={`/upload/${segment}`} colorScheme="teal">
            Add {meta.label}
          </Button>
        }
      />
      <QuickNotify
        isOpen={!!notifyItem}
        onClose={() => setNotifyItem(null)}
        segment={segment}
        label={meta.label}
        item={notifyItem}
        primaryField={meta.primary}
        secondaryField={meta.secondary}
      />
      <Flex gap={3} mb={4} align="center" wrap="wrap">
        <Input placeholder={`Search ${meta.label}...`} value={q} onChange={(e) => setQ(e.target.value)} maxW="320px" />
        <Text color="gray.500">{total} items</Text>
        <Button colorScheme="red" size="sm" isDisabled={!selected.size} onClick={removeSelected} leftIcon={<DeleteIcon />}>
          Delete selected ({selected.size})
        </Button>
      </Flex>

      {loading ? (
        <Spinner />
      ) : (
        <Table size="sm" variant="simple">
          <Thead>
            <Tr>
              <Th w="24px"></Th>
              <Th>Image</Th>
              <Th>{meta.fields[0].label}</Th>
              {meta.secondary ? <Th>Details</Th> : <Th>Points</Th>}
              <Th>Category</Th>
              <Th>Updated</Th>
              <Th>Actions</Th>
            </Tr>
          </Thead>
          <Tbody>
            {items.map((it) => (
              <Tr key={it.id}>
                <Td><Checkbox isChecked={selected.has(it.id)} onChange={() => toggle(it.id)} /></Td>
                <Td>{thumb(it) ? <Image src={thumb(it)} alt="" boxSize="44px" objectFit="cover" borderRadius="md" /> : "—"}</Td>
                <Td maxW="260px"><Text noOfLines={2}>{it[meta.primary]}</Text></Td>
                <Td maxW="300px">
                  <Text noOfLines={2} color="gray.600">
                    {meta.secondary ? it[meta.secondary] : `${(it.points || []).filter(Boolean).length}/10 points`}
                  </Text>
                </Td>
                <Td>{it.category ? <Badge colorScheme="teal">{it.category}</Badge> : <Badge>none</Badge>}</Td>
                <Td whiteSpace="nowrap">{new Date(it.updatedAt).toLocaleDateString()}</Td>
                <Td whiteSpace="nowrap">
                  <IconButton size="sm" mr={1} icon={<BellIcon />} aria-label="Send a notification for this article"
                    title="Notify readers" colorScheme="teal" variant="outline"
                    onClick={() => setNotifyItem(it)} />
                  <IconButton size="sm" mr={1} icon={<EditIcon />} aria-label="Edit"
                    onClick={() => { setEditing(it); onOpen(); }} />
                  <IconButton size="sm" colorScheme="red" icon={<DeleteIcon />} aria-label="Delete"
                    onClick={() => removeOne(it.id)} />
                </Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}

      <Flex mt={4} gap={2} align="center">
        <Button size="sm" onClick={() => load(page - 1, q)} isDisabled={page <= 1}>Prev</Button>
        <Text fontSize="sm">Page {page} / {totalPages}</Text>
        <Button size="sm" onClick={() => load(page + 1, q)} isDisabled={page >= totalPages}>Next</Button>
      </Flex>

      {editing && (
        <EditModal
          key={editing.id}
          isOpen={isOpen}
          onClose={() => { onClose(); setEditing(null); }}
          segment={segment}
          meta={meta}
          item={editing}
          categories={categories}
          onSaved={() => { onClose(); setEditing(null); load(page, q); }}
        />
      )}
    </Box>
  );
}

function EditModal({ isOpen, onClose, segment, meta, item, categories, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(() => {
    const f = { category: item.category || "" };
    for (const fld of meta.fields) f[fld.name] = item[fld.name] || "";
    if (meta.image === "array10") f.points = [...(item.points || Array(10).fill(""))];
    return f;
  });
  const [imageFile, setImageFile] = useState(null);
  const [slotFiles, setSlotFiles] = useState({}); // top10: {index: File}
  const [busy, setBusy] = useState(false);

  // DETAIL HYDRATION — do not remove.
  // The admin LIST response omits detailOnly fields (fullArticle) to keep the
  // table light. The row we were handed therefore has fullArticle undefined,
  // which the initialiser above turns into "". Saving that would overwrite a
  // stored article with an empty string — silent content loss. So when the
  // segment has any detailOnly field we fetch the full document first and
  // block Save until it lands.
  const needsDetail = detailOnlyFields(segment).length > 0;
  const [hydrating, setHydrating] = useState(needsDetail);
  const [hydrateError, setHydrateError] = useState(null);

  useEffect(() => {
    if (!needsDetail) return;
    let alive = true;
    (async () => {
      try {
        const { data } = await client.get(`/api/v1/admin/content/${segment}/${item.id}`);
        const full = data?.data || {};
        if (!alive) return;
        setForm((prev) => {
          const next = { ...prev };
          for (const name of detailOnlyFields(segment)) next[name] = full[name] || "";
          return next;
        });
        setHydrating(false);
      } catch (e) {
        if (!alive) return;
        setHydrateError(e?.response?.data?.error?.message || e.message);
        setHydrating(false);
      }
    })();
    return () => { alive = false; };
  }, [segment, item.id, needsDetail]);

  const save = async () => {
    if (hydrating || hydrateError) return; // never submit a half-loaded form
    setBusy(true);
    try {
      const fd = new FormData();
      for (const fld of meta.fields) fd.append(fld.name, form[fld.name] ?? "");
      fd.append("category", form.category ?? "");
      if (meta.image === "array10") {
        fd.append("points", JSON.stringify(form.points.map((p) => String(p ?? ""))));
        for (const [i, f] of Object.entries(slotFiles)) if (f) fd.append(`image${i}`, f);
      } else if (imageFile) {
        fd.append("image", imageFile);
      }
      await client.put(`/api/v1/admin/content/${segment}/${item.id}`, fd);
      toast({ status: "success", title: "Saved" });
      onSaved();
    } catch (e) {
      toast({ status: "error", title: "Save failed", description: e?.response?.data?.error?.message || e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" scrollBehavior="inside">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Edit {meta.label}</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          {hydrating && (
            <Flex align="center" gap={2} mb={3}>
              <Spinner size="sm" />
              <Text color="gray.600">Loading full content…</Text>
            </Flex>
          )}
          {hydrateError && (
            <Box mb={3} p={3} bg="red.50" borderWidth="1px" borderColor="red.200" borderRadius="md">
              <Text color="red.700" fontWeight="semibold">Could not load the full item</Text>
              <Text color="red.700" fontSize="sm">
                {hydrateError} — saving is disabled so stored content is not overwritten.
                Close and reopen to retry.
              </Text>
            </Box>
          )}
          {meta.fields.map((fld) => (
            <Box key={fld.name} mb={3}>
              <Text fontWeight="semibold" mb={1}>{fld.label}</Text>
              {fld.type === "textarea" ? (
                <Textarea
                  value={form[fld.name]}
                  isDisabled={hydrating}
                  rows={fld.name === "fullArticle" ? 12 : undefined}
                  onChange={(e) => setForm({ ...form, [fld.name]: e.target.value })}
                />
              ) : fld.type === "datetime" ? (
                <Input
                  type="datetime-local"
                  maxW="260px"
                  value={toLocalInput(form[fld.name])}
                  isDisabled={hydrating}
                  onChange={(e) => setForm({ ...form, [fld.name]: e.target.value })}
                />
              ) : (
                <Input
                  value={form[fld.name]}
                  isDisabled={hydrating}
                  onChange={(e) => setForm({ ...form, [fld.name]: e.target.value })}
                />
              )}
            </Box>
          ))}

          <Box mb={3}>
            <Text fontWeight="semibold" mb={1}>Category{meta.categoryRequired ? "" : " (optional)"}</Text>
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder={meta.categoryRequired ? "Select category" : "No category"}>
              {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
            </Select>
          </Box>

          {meta.image === "array10" ? (
            <Box>
              <Text fontWeight="semibold" mb={2}>Points & images (replace any slot's image optionally)</Text>
              {form.points.map((p, i) => (
                <Flex key={i} gap={2} mb={2} align="center">
                  <Text w="24px" color="gray.500">{i + 1}.</Text>
                  <Input value={p} onChange={(e) => {
                    const pts = [...form.points]; pts[i] = e.target.value; setForm({ ...form, points: pts });
                  }} />
                  <Input type="file" accept="image/*" w="220px" p={1}
                    onChange={(e) => setSlotFiles({ ...slotFiles, [i]: e.target.files?.[0] || null })} />
                </Flex>
              ))}
            </Box>
          ) : (
            <Box>
              <Text fontWeight="semibold" mb={1}>Replace image (optional)</Text>
              <Input type="file" accept="image/*" p={1} onChange={(e) => setImageFile(e.target.files?.[0] || null)} />
            </Box>
          )}
        </ModalBody>
        <ModalFooter>
          <Button mr={3} onClick={onClose}>Cancel</Button>
          <Button
            colorScheme="teal"
            onClick={save}
            isLoading={busy}
            isDisabled={hydrating || !!hydrateError}
          >
            Save
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
