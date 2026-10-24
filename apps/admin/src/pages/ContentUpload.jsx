// Admin/src/pages/ContentUpload.jsx
// ONE upload form for every segment (replaces six pages). Top10 gets its full
// 10-point + 10-image form; everything else a single image. Categories for all.
//
// 2026-09-21: split into a thin wrapper + the form. All six upload links share this
// one route, so clicking from one section to another used to KEEP the old section's
// form for one render: Top 10 then found no `points` list and the whole admin went
// blank ("cannot read properties of undefined (reading 'map')"), and other switches
// logged React's "uncontrolled input" warning. The wrapper gives the form
// `key={segment}`, so a section change builds a brand-new form with the right
// fields from its very first render. Do not remove the key.
//
// DRAFTS (owner decision 2026-10-18): what this form creates is a DRAFT, not
// seen by readers until it is switched on in Manage. The picture is optional
// here — it can be added later in Edit — but an article cannot go live
// without it (Top 10: all ten).
import React, { useEffect, useMemo, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  Box, Button, Flex, Heading, Image, Input, Link, Select, Text, Textarea, useToast,
} from "@chakra-ui/react";
import { getSegmentMeta } from "@explora/shared";
import client from "../api/client";
import { PageHeader } from "../components/ui";
import { toLocalInput } from "./dateTimeField";

export default function ContentUpload() {
  const { segment } = useParams();
  return <ContentUploadForm key={segment} segment={segment} />;
}

function ContentUploadForm({ segment }) {
  const meta = getSegmentMeta(segment);
  const toast = useToast();

  const empty = useMemo(() => {
    const f = { category: "" };
    if (meta) for (const fld of meta.fields) f[fld.name] = "";
    if (meta?.image === "array10") f.points = Array(10).fill("");
    return f;
  }, [meta]);

  const [form, setForm] = useState(empty);
  const [imageFile, setImageFile] = useState(null);
  const [slotFiles, setSlotFiles] = useState({});
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    client.get("/api/v1/categories").then((r) => setCategories(r.data.data || [])).catch(() => {});
  }, []);

  if (!meta) return <Heading size="md">Unknown segment: {segment}</Heading>;

  const submit = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      for (const fld of meta.fields) fd.append(fld.name, form[fld.name] ?? "");
      fd.append("category", form.category ?? "");
      if (meta.image === "array10") {
        fd.append("points", JSON.stringify(form.points.map((p) => String(p ?? ""))));
        for (let i = 0; i < 10; i++) if (slotFiles[i]) fd.append(`image${i}`, slotFiles[i]);
      } else if (imageFile) {
        fd.append("image", imageFile);
      }
      const res = await client.post(`/api/v1/admin/content/${segment}`, fd);
      const pictures = meta.image === "array10"
        ? Object.values(slotFiles).filter(Boolean).length === 10
        : !!imageFile;
      toast({
        status: "success",
        title: `${meta.label} saved as a draft`,
        description: `${res.data.data[meta.primary] || ""}${pictures ? "" : " — add its picture in Manage before putting it live"}`,
      });
      setForm(empty); setImageFile(null); setSlotFiles({}); setPreview(null);
    } catch (e) {
      toast({
        status: "error", title: "Create failed", duration: 6000,
        description: e?.response?.data?.error?.message || e.message,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box maxW="720px">
      <PageHeader
        title={`Add ${meta.label}`}
        description="Fields marked * are required. The article is saved as a draft; put it live from Manage."
      />

      {meta.fields.map((fld) => (
        <Box key={fld.name} mb={3}>
          <Text fontWeight="semibold" mb={1}>{fld.label}{fld.required ? " *" : ""}</Text>
          {fld.type === "textarea" ? (
            <Textarea value={form[fld.name]} onChange={(e) => setForm({ ...form, [fld.name]: e.target.value })} />
          ) : fld.type === "datetime" ? (
            <Input
              type="datetime-local"
              maxW="260px"
              value={toLocalInput(form[fld.name])}
              onChange={(e) => setForm({ ...form, [fld.name]: e.target.value })}
            />
          ) : (
            <Input value={form[fld.name]} onChange={(e) => setForm({ ...form, [fld.name]: e.target.value })} />
          )}
        </Box>
      ))}

      <Box mb={3}>
        <Text fontWeight="semibold" mb={1}>Category{meta.categoryRequired ? " *" : " (optional)"}</Text>
        <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
          placeholder={meta.categoryRequired ? "Select category" : "No category"}>
          {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </Select>
      </Box>

      {meta.image === "array10" ? (
        <Box mb={4}>
          <Text fontWeight="semibold" mb={1}>10 points *, each with its image</Text>
          <Text fontSize="sm" color="gray.600" mb={2}>
            Pictures can be added now or later in Manage; all ten are needed before it can go live.
          </Text>
          {form.points.map((p, i) => (
            <Flex key={i} gap={2} mb={2} align="center">
              <Text w="24px" color="gray.500">{i + 1}.</Text>
              <Input placeholder={`Point ${i + 1}`} value={p} onChange={(e) => {
                const pts = [...form.points]; pts[i] = e.target.value; setForm({ ...form, points: pts });
              }} />
              <Input type="file" accept="image/*" w="220px" p={1}
                onChange={(e) => setSlotFiles({ ...slotFiles, [i]: e.target.files?.[0] || null })} />
            </Flex>
          ))}
        </Box>
      ) : (
        <Box mb={4}>
          <Text fontWeight="semibold" mb={1}>Image</Text>
          <Text fontSize="sm" color="gray.600" mb={2}>
            Optional now; needed before the article can go live.
          </Text>
          <Input type="file" accept="image/*" p={1} onChange={(e) => {
            const f = e.target.files?.[0] || null;
            setImageFile(f);
            setPreview(f ? URL.createObjectURL(f) : null);
          }} />
          {preview && <Image src={preview} alt="preview" mt={2} maxH="160px" borderRadius="md" />}
        </Box>
      )}

      <Flex align="center" gap={4}>
        <Button colorScheme="teal" onClick={submit} isLoading={busy}>Save as draft</Button>
        <Link as={RouterLink} to={`/manage/${segment}`} color="teal.600" fontWeight={700} fontSize="sm">
          Go to Manage {meta.label}
        </Link>
      </Flex>
    </Box>
  );
}
