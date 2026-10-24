// Admin/src/pages/ContentManager.jsx
// ONE manager for every segment (replaces six near-identical pages, audit A3/F3).
// Driven by @explora/shared SEGMENTS + the /api/v1 admin endpoints.
//
// DRAFTS (owner decision 2026-10-18). Every article arrives as a draft that
// readers never see. The "Live" switch on each row puts it in the app or takes
// it out; "Publish selected" / "Unpublish selected" do the same for the ticked
// rows. The server refuses to put live an article that is not ready (no
// picture yet; Top 10: fewer than ten) and says why — shown here as a message.
// A draft cannot be the subject of a notification (bell disabled).
//
// DRAG AND DROP PICTURES (owner, 2026-10-24). Drop a picture on any row and it
// is saved to that article at once, no confirmation: a file from the computer,
// or a picture dragged straight from another browser tab (the browser hands
// over its link and the server fetches it; a site that refuses gives a short
// message and nothing changes). Top 10 fills its first empty picture slot.
// Uses the same update route as Edit, so resizing, thumbs and the deletion of
// a replaced picture are exactly as before.
import React, { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  Badge, Box, Button, Checkbox, Flex, Heading, IconButton, Image, Input,
  Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader,
  ModalOverlay, Select, Spinner, Switch, Table, Tbody, Td, Text, Textarea, Th, Thead,
  Tr, useDisclosure, useToast,
} from "@chakra-ui/react";
import { BellIcon, DeleteIcon, EditIcon } from "@chakra-ui/icons";
import { getSegmentMeta, detailOnlyFields } from "@explora/shared";
import { toLocalInput } from "./dateTimeField";
import QuickNotify from "./QuickNotify";
import client from "../api/client";
import { PageHeader } from "../components/ui";

const PAGE_SIZE = 10;

// What was dropped: an image file, or a picture link from another tab.
// Chrome gives a dragged web picture as text/html (<img src>) and
// text/uri-list; the <img src> is preferred because uri-list can be the link
// the picture sat inside rather than the picture itself.
function pictureFromDrop(dt) {
  const file = [...(dt.files || [])].find((f) => /^image\//.test(f.type));
  if (file) return { file };
  if ((dt.files || []).length) return { error: "That file is not a picture." };
  const html = dt.getData("text/html") || "";
  const m = /<img[^>]+src=["']([^"']+)["']/i.exec(html);
  const fromHtml = m ? m[1].replace(/&amp;/g, "&") : "";
  const fromList = (dt.getData("text/uri-list") || "").split(/\r?\n/).find((l) => l && !l.startsWith("#")) || "";
  const fromText = (dt.getData("text/plain") || "").trim();
  const url = [fromHtml, fromList, fromText].find((u) => /^https:\/\/\S+$/i.test(u));
  if (url) return { url };
  return { error: "Drop a picture file, or a picture from a web page (https)." };
}

// "Not ready" answers from the server, as one readable message.
function refusedText(refused) {
  return refused
    .map((r) => `${r.title ? `"${r.title.slice(0, 50)}"` : "An article"}: ${r.reasons.join(", ")}`)
    .join("\n");
}

export default function ContentManager() {
  const { segment } = useParams();
  const meta = getSegmentMeta(segment);
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all"); // all | live | draft
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState(new Set());
  const [switching, setSwitching] = useState(new Set()); // ids with a switch request in flight
  const [dragOverId, setDragOverId] = useState(null); // row a picture is hovering over
  const [dropping, setDropping] = useState(new Set()); // rows whose dropped picture is uploading
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null); // item being edited
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [notifyItem, setNotifyItem] = useState(null); // article for the quick "Notify" dialog

  const load = useCallback(async (p = 1, query = "", st = "all") => {
    setLoading(true);
    try {
      const res = await client.get(`/api/v1/admin/content/${segment}`, {
        params: { page: p, limit: PAGE_SIZE, status: st, ...(query ? { q: query } : {}) },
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

  useEffect(() => { setQ(""); setStatus("all"); load(1, "", "all"); }, [segment, load]);
  // A picture dropped beside a row must not make the browser open it and leave
  // the admin.
  useEffect(() => {
    const stop = (e) => e.preventDefault();
    document.addEventListener("dragover", stop);
    document.addEventListener("drop", stop);
    return () => {
      document.removeEventListener("dragover", stop);
      document.removeEventListener("drop", stop);
    };
  }, []);
  useEffect(() => {
    client.get("/api/v1/categories").then((r) => setCategories(r.data.data || [])).catch(() => {});
  }, []);

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => load(1, q, status), 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line

  const toggle = (id) => setSelected((s) => {
    const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n;
  });
  const allOnPage = items.length > 0 && items.every((it) => selected.has(it.id));
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(items.map((it) => it.id)));

  const removeOne = async (id) => {
    if (!window.confirm("Delete this item (and its images)?")) return;
    try {
      await client.delete(`/api/v1/admin/content/${segment}/${id}`);
      toast({ status: "success", title: "Deleted" });
      load(page, q, status);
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
      load(1, q, status);
    } catch (e) {
      toast({ status: "error", title: "Bulk delete failed", description: e?.response?.data?.error?.message || e.message });
    }
  };

  // Publish switch / Publish selected / Unpublish selected — one server call.
  const setLive = async (ids, published) => {
    if (!ids.length) return;
    setSwitching((s) => new Set([...s, ...ids]));
    try {
      const res = await client.post(`/api/v1/admin/content/${segment}/publish`, { ids, published });
      const { changed, refused } = res.data.data;
      if (refused.length) {
        toast({
          status: changed ? "warning" : "error",
          duration: 9000,
          isClosable: true,
          title: changed
            ? `${changed} put live · ${refused.length} not ready`
            : refused.length === 1 ? "Not ready to go live" : `${refused.length} not ready to go live`,
          description: <Text whiteSpace="pre-wrap">{refusedText(refused)}</Text>,
        });
      } else if (ids.length > 1 || !changed) {
        toast({
          status: "success",
          title: published ? `${changed} put live` : `${changed} taken out of the app`,
        });
      }
      load(page, q, status);
    } catch (e) {
      toast({ status: "error", title: "Could not change", description: e?.response?.data?.error?.message || e.message });
    } finally {
      setSwitching((s) => {
        const n = new Set(s); ids.forEach((id) => n.delete(id)); return n;
      });
    }
  };

  // Drop a picture on a row: saved at once, no confirmation.
  const dropPicture = async (it, e) => {
    e.preventDefault();
    setDragOverId(null);
    const pic = pictureFromDrop(e.dataTransfer);
    if (pic.error) {
      toast({ status: "error", title: "Not added", description: pic.error });
      return;
    }
    const fd = new FormData();
    if (meta.image === "array10") {
      const imgs = it.images || [];
      let slot = -1;
      for (let i = 0; i < 10; i++) if (!imgs[i]) { slot = i; break; }
      if (slot < 0) {
        toast({ status: "info", title: "All 10 pictures are filled", description: "Use Edit to replace one." });
        return;
      }
      if (pic.file) fd.append(`image${slot}`, pic.file);
      else { fd.append("imageUrl", pic.url); fd.append("imageSlot", String(slot)); }
    } else if (pic.file) {
      fd.append("image", pic.file);
    } else {
      fd.append("imageUrl", pic.url);
    }
    setDropping((s) => new Set([...s, it.id]));
    try {
      await client.put(`/api/v1/admin/content/${segment}/${it.id}`, fd);
      toast({ status: "success", title: "Picture added", duration: 1500 });
      load(page, q, status);
    } catch (err) {
      toast({ status: "error", title: "Picture not added", description: err?.response?.data?.error?.message || err.message });
    } finally {
      setDropping((s) => { const n = new Set(s); n.delete(it.id); return n; });
    }
  };

  const thumb = (it) => it.image || (Array.isArray(it.images) ? it.images.find(Boolean) : null);

  if (!meta) return <Heading size="md">Unknown segment: {segment}</Heading>;

  return (
    <Box>
      <PageHeader
        title={`Manage ${meta.label}`}
        description="New articles are drafts. Drop a picture on a row to add it. Switch one on to put it in the app; edit, delete or send a notification about any article."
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
        <Select
          maxW="150px"
          value={status}
          onChange={(e) => { setStatus(e.target.value); load(1, q, e.target.value); }}
          aria-label="Show"
        >
          <option value="all">All</option>
          <option value="live">Live</option>
          <option value="draft">Drafts</option>
        </Select>
        <Text color="gray.500">{total} items</Text>
        <Button colorScheme="teal" size="sm" isDisabled={!selected.size} onClick={() => setLive([...selected], true)}>
          Publish selected ({selected.size})
        </Button>
        <Button size="sm" variant="outline" isDisabled={!selected.size} onClick={() => setLive([...selected], false)}>
          Unpublish selected
        </Button>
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
              <Th w="24px">
                <Checkbox isChecked={allOnPage} onChange={toggleAll} aria-label="Select all on this page" />
              </Th>
              <Th>Live</Th>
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
              <Tr
                key={it.id}
                bg={dragOverId === it.id ? "teal.50" : it.published ? undefined : "gray.50"}
                outline={dragOverId === it.id ? "2px dashed" : undefined}
                outlineColor="teal.400"
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                  if (dragOverId !== it.id) setDragOverId(it.id);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setDragOverId(null);
                }}
                onDrop={(e) => dropPicture(it, e)}
              >
                <Td><Checkbox isChecked={selected.has(it.id)} onChange={() => toggle(it.id)} /></Td>
                <Td whiteSpace="nowrap">
                  <Flex align="center" gap={2}>
                    <Switch
                      colorScheme="teal"
                      isChecked={!!it.published}
                      isDisabled={switching.has(it.id)}
                      onChange={(e) => setLive([it.id], e.target.checked)}
                      aria-label={it.published ? "Take out of the app" : "Put live"}
                    />
                    {it.published ? (
                      <Badge colorScheme="green">Live</Badge>
                    ) : (
                      <Badge>Draft</Badge>
                    )}
                  </Flex>
                  {it.published && it.liveAt ? (
                    <Text fontSize="xs" color="gray.500" mt={1}>
                      since {new Date(it.liveAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </Text>
                  ) : null}
                </Td>
                <Td>
                  {dropping.has(it.id) ? (
                    <Spinner size="sm" color="teal.500" />
                  ) : thumb(it) ? (
                    <Image src={thumb(it)} alt="" boxSize="44px" objectFit="cover" borderRadius="md" />
                  ) : dragOverId === it.id ? (
                    <Badge colorScheme="teal">drop here</Badge>
                  ) : (
                    <Badge colorScheme="orange">no picture</Badge>
                  )}
                </Td>
                <Td maxW="260px"><Text noOfLines={2}>{it[meta.primary]}</Text></Td>
                <Td maxW="300px">
                  <Text noOfLines={2} color="gray.600">
                    {meta.secondary
                      ? it[meta.secondary]
                      : `${(it.points || []).filter(Boolean).length}/10 points · ${(it.images || []).filter(Boolean).length}/10 pictures`}
                  </Text>
                </Td>
                <Td>{it.category ? <Badge colorScheme="teal">{it.category}</Badge> : <Badge>none</Badge>}</Td>
                <Td whiteSpace="nowrap">{new Date(it.updatedAt).toLocaleDateString()}</Td>
                <Td whiteSpace="nowrap">
                  <IconButton size="sm" mr={1} icon={<BellIcon />} aria-label="Send a notification for this article"
                    title={it.published ? "Notify readers" : "Publish it first to send a notification"}
                    colorScheme="teal" variant="outline" isDisabled={!it.published}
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
        <Button size="sm" onClick={() => load(page - 1, q, status)} isDisabled={page <= 1}>Prev</Button>
        <Text fontSize="sm">Page {page} / {totalPages}</Text>
        <Button size="sm" onClick={() => load(page + 1, q, status)} isDisabled={page >= totalPages}>Next</Button>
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
          onSaved={() => { onClose(); setEditing(null); load(page, q, status); }}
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

  const hasPicture = !!item.image;
  const slotHas = (i) => !!(item.images || [])[i];

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" scrollBehavior="inside">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>
          Edit {meta.label}{" "}
          {item.published ? <Badge colorScheme="green" ml={2}>Live</Badge> : <Badge ml={2}>Draft</Badge>}
        </ModalHeader>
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
          {item.published && (
            <Text fontSize="sm" color="gray.600" mb={3}>
              This article is live: changes reach readers as soon as you save.
            </Text>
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
              <Text fontWeight="semibold" mb={2}>Points & images (add or replace any slot's image)</Text>
              {form.points.map((p, i) => (
                <Flex key={i} gap={2} mb={2} align="center">
                  <Text w="24px" color="gray.500">{i + 1}.</Text>
                  <Input value={p} onChange={(e) => {
                    const pts = [...form.points]; pts[i] = e.target.value; setForm({ ...form, points: pts });
                  }} />
                  <Input type="file" accept="image/*" w="220px" p={1}
                    borderColor={slotHas(i) || slotFiles[i] ? undefined : "orange.300"}
                    onChange={(e) => setSlotFiles({ ...slotFiles, [i]: e.target.files?.[0] || null })} />
                </Flex>
              ))}
            </Box>
          ) : (
            <Box>
              <Text fontWeight="semibold" mb={1}>
                {hasPicture ? "Replace image (optional)" : "Add image (needed before it can go live)"}
              </Text>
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
