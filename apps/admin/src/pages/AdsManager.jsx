// Admin/src/pages/AdsManager.jsx
// Ads (feature/ads, session 2): the global switch + frequency, and the list of
// ads with create/edit/delete. Backend: /api/v1/admin/ads (token required).
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertIcon,
  Badge,
  Box,
  Collapse,
  Button,
  Checkbox,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Heading,
  HStack,
  IconButton,
  Image,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  NumberDecrementStepper,
  NumberIncrementStepper,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  SimpleGrid,
  Spinner,
  Switch,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tooltip,
  Tr,
  useDisclosure,
  useToast,
  Wrap,
  WrapItem,
} from "@chakra-ui/react";
import { DeleteIcon, EditIcon } from "@chakra-ui/icons";
import { SEGMENTS } from "@explora/shared";
import client from "../api/client";
import { PageHeader } from "../components/ui";
import { adStatus, endOfDayIso, errMsg, istDay, pct, startOfDayIso } from "./adsShared";
import { checkVideo, uploadVideo } from "./adsUpload";

const EMPTY_FORM = {
  name: "",
  linkUrl: "",
  active: true,
  startDay: "",
  endDay: "",
  segments: [],
  utmCampaign: "",
};

export default function AdsManager() {
  const toast = useToast();
  const [ads, setAds] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const load = async () => {
    try {
      const r = await client.get("/api/v1/admin/ads");
      setAds(r.data.data || []);
      setLoadError(null);
    } catch (e) {
      setLoadError(errMsg(e, "Could not load ads"));
    }
  };
  useEffect(() => {
    load();
  }, []);

  const running = useMemo(() => (ads || []).filter((a) => adStatus(a).label === "Running").length, [ads]);

  // ---- create / edit modal -------------------------------------------------
  const modal = useDisclosure();
  const [editing, setEditing] = useState(null); // ad being edited, or null for new
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [previewKind, setPreviewKind] = useState("image"); // "image" | "video"
  const [uploadPct, setUploadPct] = useState(null); // video upload progress 0..100
  const [saving, setSaving] = useState(false);

  useEffect(() => () => preview.startsWith("blob:") && URL.revokeObjectURL(preview), [preview]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFile(null);
    setPreview("");
    setPreviewKind("image");
    modal.onOpen();
  };
  const openEdit = (ad) => {
    setEditing(ad);
    setForm({
      name: ad.name || "",
      linkUrl: ad.linkUrl || "",
      active: !!ad.active,
      startDay: istDay(ad.startAt),
      endDay: istDay(ad.endAt),
      segments: ad.segments || [],
      utmCampaign: ad.utmCampaign || "",
    });
    setFile(null);
    setPreview(ad.mediaUrl || "");
    setPreviewKind(ad.mediaType === "video" ? "video" : "image");
    modal.onOpen();
  };

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const onPick = async (e) => {
    const f = e.target.files?.[0] || null;
    if (f && f.type.startsWith("video/")) {
      const problem = await checkVideo(f).catch((err) => err.message);
      if (problem) {
        toast({ title: "This video cannot be used", description: problem, status: "warning", duration: 6000, isClosable: true });
        e.target.value = "";
        return;
      }
    }
    setFile(f);
    if (f) {
      setPreview(URL.createObjectURL(f));
      setPreviewKind(f.type.startsWith("video/") ? "video" : "image");
    }
  };

  const save = async () => {
    if (!form.name.trim() || !form.linkUrl.trim()) {
      toast({ title: "Name and link are required.", status: "warning", duration: 3000 });
      return;
    }
    if (!editing && !file) {
      toast({ title: "Choose an image or a video for the ad.", status: "warning", duration: 3000 });
      return;
    }
    if (form.startDay && form.endDay && form.endDay < form.startDay) {
      toast({ title: "End date is before the start date.", status: "warning", duration: 3000 });
      return;
    }
    const fields = {
      name: form.name.trim(),
      linkUrl: form.linkUrl.trim(),
      active: String(form.active),
      startAt: startOfDayIso(form.startDay),
      endAt: endOfDayIso(form.endDay),
      segments: form.segments.join(","),
      utmCampaign: form.utmCampaign.trim(),
    };
    const isVideo = !!file && file.type.startsWith("video/");
    setSaving(true);
    try {
      let body;
      if (isVideo) {
        // Video: straight to S3 first, then save the ad with the upload keys.
        setUploadPct(0);
        const keys = await uploadVideo(file, (p) => setUploadPct(Math.round(p * 100)));
        body = { ...fields, ...keys };
      } else {
        body = new FormData();
        for (const [k, v] of Object.entries(fields)) body.append(k, v);
        if (file) body.append("media", file);
      }
      if (editing) await client.put(`/api/v1/admin/ads/${editing.id}`, body);
      else await client.post("/api/v1/admin/ads", body);
      toast({ title: editing ? "Ad updated" : "Ad created", status: "success", duration: 2000 });
      modal.onClose();
      load();
    } catch (e) {
      toast({ title: "Could not save the ad", description: errMsg(e), status: "error", duration: 5000, isClosable: true });
    } finally {
      setSaving(false);
      setUploadPct(null);
    }
  };

  const toggleActive = async (ad) => {
    try {
      await client.put(`/api/v1/admin/ads/${ad.id}`, { active: !ad.active });
      load();
    } catch (e) {
      toast({ title: "Could not change the ad", description: errMsg(e), status: "error", duration: 4000 });
    }
  };

  const remove = async (ad) => {
    if (!window.confirm(`Delete the ad "${ad.name}"? Its statistics are kept.`)) return;
    try {
      await client.delete(`/api/v1/admin/ads/${ad.id}`);
      toast({ title: "Ad deleted", status: "info", duration: 2000 });
      load();
    } catch (e) {
      toast({ title: "Could not delete the ad", description: errMsg(e), status: "error", duration: 4000 });
    }
  };

  return (
    <Box>
      <PageHeader
        title="Ads"
        description="Sold ads shown as cards between articles. The switch turns every ad on or off for all readers."
        actions={
          <Button colorScheme="teal" onClick={openNew}>
            New ad
          </Button>
        }
      />

      <AdSettingsCard runningCount={running} />

      {loadError ? (
        <Alert status="error" mt={4}>
          <AlertIcon />
          {loadError}
        </Alert>
      ) : ads === null ? (
        <Spinner mt={6} />
      ) : ads.length === 0 ? (
        <Text mt={6} color="gray.500">
          No ads yet. Create one with “New ad”.
        </Text>
      ) : (
        <Box overflowX="auto" mt={6}>
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Ad</Th>
                <Th>Status</Th>
                <Th>Dates (India time)</Th>
                <Th>Sections</Th>
                <Th isNumeric>Impressions</Th>
                <Th isNumeric>Clicks</Th>
                <Th isNumeric>CTR</Th>
                <Th>On</Th>
                <Th />
              </Tr>
            </Thead>
            <Tbody>
              {ads.map((ad) => {
                const st = adStatus(ad);
                return (
                  <Tr key={ad.id}>
                    <Td>
                      <HStack spacing={3}>
                        <Image src={ad.thumbUrl || ad.mediaUrl} alt="" w="36px" h="64px" objectFit="cover" borderRadius="md" />
                        <Box>
                          <Text fontWeight="semibold">{ad.name}</Text>
                          <Text fontSize="xs" color="gray.500" noOfLines={1} maxW="260px">
                            {ad.linkUrl}
                          </Text>
                          {ad.mediaType === "video" ? (
                            <Badge mt={1} colorScheme="purple">
                              Video
                            </Badge>
                          ) : null}
                        </Box>
                      </HStack>
                    </Td>
                    <Td>
                      <Badge colorScheme={st.color}>{st.label}</Badge>
                    </Td>
                    <Td fontSize="xs">
                      {istDay(ad.startAt) || "—"} → {istDay(ad.endAt) || "—"}
                    </Td>
                    <Td fontSize="xs">
                      {ad.segments?.length
                        ? ad.segments.map((k) => SEGMENTS.find((s) => s.key === k)?.label || k).join(", ")
                        : "All"}
                    </Td>
                    <Td isNumeric>{ad.impressions}</Td>
                    <Td isNumeric>{ad.clicks}</Td>
                    <Td isNumeric>{pct(ad.ctr)}</Td>
                    <Td>
                      <Switch isChecked={ad.active} onChange={() => toggleActive(ad)} colorScheme="teal" />
                    </Td>
                    <Td>
                      <HStack spacing={1}>
                        <Tooltip label="Edit">
                          <IconButton size="sm" icon={<EditIcon />} aria-label="Edit" onClick={() => openEdit(ad)} />
                        </Tooltip>
                        <Tooltip label="Delete">
                          <IconButton size="sm" colorScheme="red" variant="ghost" icon={<DeleteIcon />} aria-label="Delete" onClick={() => remove(ad)} />
                        </Tooltip>
                      </HStack>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Box>
      )}

      {/* Always the last thing on the page, collapsed until opened (owner,
          2026-10-08) — anything added to this page goes above it. */}
      <AdSpecsCard />

      <Modal isOpen={modal.isOpen} onClose={modal.onClose} size="4xl" scrollBehavior="inside">
        <ModalOverlay />
        <ModalContent>
          <ModalHeader>{editing ? "Edit ad" : "New ad"}</ModalHeader>
          <ModalCloseButton />
          <ModalBody>
            <Flex gap={8} direction={{ base: "column", md: "row" }}>
              <Box flex="1">
                <SimpleGrid columns={1} spacing={4}>
                  <FormControl isRequired>
                    <FormLabel>Name (for you; readers never see it)</FormLabel>
                    <Input value={form.name} onChange={(e) => set("name")(e.target.value)} maxLength={120} />
                  </FormControl>
                  <FormControl isRequired>
                    <FormLabel>Link (opens when the ad is tapped)</FormLabel>
                    <Input value={form.linkUrl} onChange={(e) => set("linkUrl")(e.target.value)} placeholder="https://…" />
                    <FormHelperText>UTM tags are added automatically unless the link already has its own.</FormHelperText>
                  </FormControl>
                  <FormControl isRequired={!editing}>
                    <FormLabel>Image or video (portrait, 9:16 works best)</FormLabel>
                    <Input type="file" accept="image/*,video/mp4" p={1} onChange={onPick} />
                    <FormHelperText>
                      Image: cropped to 1080×1920, up to 10 MB. Video: MP4, up to 30 seconds and 20 MB; it plays muted
                      with a speaker button, and the poster is taken from its first second. Design to the Ad specifications at the bottom of the Ads page
                      for the best quality at the smallest size.{" "}
                      {editing ? "Leave empty to keep the current media." : ""}
                    </FormHelperText>
                  </FormControl>
                  <HStack spacing={4}>
                    <FormControl>
                      <FormLabel>Start date</FormLabel>
                      <Input type="date" value={form.startDay} onChange={(e) => set("startDay")(e.target.value)} />
                    </FormControl>
                    <FormControl>
                      <FormLabel>End date</FormLabel>
                      <Input type="date" value={form.endDay} onChange={(e) => set("endDay")(e.target.value)} />
                    </FormControl>
                  </HStack>
                  <Text fontSize="xs" color="gray.500" mt={-2}>
                    Optional. India time; the end date is included. Empty = no limit.
                  </Text>
                  <FormControl>
                    <FormLabel>Show in sections</FormLabel>
                    <Wrap spacing={4}>
                      {SEGMENTS.map((s) => (
                        <WrapItem key={s.key}>
                          <Checkbox
                            isChecked={form.segments.includes(s.key)}
                            onChange={(e) =>
                              set("segments")(
                                e.target.checked ? [...form.segments, s.key] : form.segments.filter((k) => k !== s.key)
                              )
                            }
                          >
                            {s.label}
                          </Checkbox>
                        </WrapItem>
                      ))}
                    </Wrap>
                    <FormHelperText>None ticked = every section.</FormHelperText>
                  </FormControl>
                  <FormControl>
                    <FormLabel>Campaign tag (optional)</FormLabel>
                    <Input value={form.utmCampaign} onChange={(e) => set("utmCampaign")(e.target.value)} maxLength={60} placeholder="made from the name if empty" />
                  </FormControl>
                  <FormControl display="flex" alignItems="center">
                    <FormLabel mb={0}>Active</FormLabel>
                    <Switch isChecked={form.active} onChange={(e) => set("active")(e.target.checked)} colorScheme="teal" />
                  </FormControl>
                </SimpleGrid>
              </Box>
              <Box w={{ base: "100%", md: "240px" }}>
                <Text fontSize="sm" fontWeight="semibold" mb={2}>
                  Preview
                </Text>
                <AdPreview src={preview} kind={previewKind} />
              </Box>
            </Flex>
          </ModalBody>
          <ModalFooter>
            <Button mr={3} onClick={modal.onClose} variant="ghost">
              Cancel
            </Button>
            <Button colorScheme="teal" onClick={save} isLoading={saving} loadingText={uploadPct !== null ? `Uploading video ${uploadPct}%` : "Saving"}>
              {editing ? "Save changes" : "Create ad"}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
}

// Phone-shaped preview: what a reader sees — the clean card (four rounded
// corners, tiny "Ad" mark); a video plays muted with the speaker button.
function AdPreview({ src, kind }) {
  return (
    <Box position="relative" w="216px" h="384px" bg="gray.200" borderRadius="12px" overflow="hidden" borderWidth="1px">
      {!src ? (
        <Flex h="100%" align="center" justify="center" color="gray.500" fontSize="sm">
          No image or video yet
        </Flex>
      ) : kind === "video" ? (
        <video src={src} muted autoPlay loop playsInline style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <Image src={src} alt="" w="100%" h="100%" objectFit="cover" />
      )}
      <Text position="absolute" top="6px" right="8px" color="whiteAlpha.800" fontSize="9px" fontWeight="semibold" textShadow="0 0 2px rgba(0,0,0,0.6)">
        Ad
      </Text>
      {kind === "video" && src ? (
        <Flex position="absolute" right="8px" bottom="8px" w="24px" h="24px" borderRadius="full" bg="blackAlpha.600" color="white" align="center" justify="center" fontSize="12px">
          🔇
        </Flex>
      ) : null}
    </Box>
  );
}

// The specification to design ads to (owner, 2026-10-07: fixed reference
// text, not measured from uploads). Chosen for the best picture on a phone at
// the smallest file — see CHANGELOG 2026-10-07 for the reasoning.
const SPEC_ROWS = [
  ["Shape", "Portrait 9:16, full card", "Portrait 9:16, full card"],
  ["Resolution", "1080 × 1920 px", "720 × 1280 px (do not upload 1080p — double the data, no visible gain on a phone card)"],
  ["File type", "JPG (quality 80) or WebP, sRGB colour", "MP4 — H.264 video (High profile, yuv420p 8-bit) + AAC audio"],
  ["Target file size", "Under 400 KB (limit 10 MB)", "About 2 MB for 6–8 s, 4 MB for 15 s (limit 20 MB)"],
  ["Length", "—", "6–15 s best; 30 s maximum. It loops, so make the end lead back into the start"],
  ["Video quality", "—", "30 fps (or the source's 24/25 — never raise it); about 2 Mbps (CRF 23); keyframe every 2 s; AAC 128 kbps, 48 kHz"],
  ["Fast start", "—", "On (\"Web optimized\" / \"Fast start\" / +faststart) so it plays before fully downloaded"],
  ["Sound", "—", "Starts muted; readers tap the speaker for sound — put captions or on-screen text on anything spoken"],
  ["Safe zone (1080 × 1920 grid)", "Text and logos at least 100 px from left/right and 160 px from top/bottom", "Same, and keep the bottom-right 220 × 220 px clear (speaker button)"],
  ["Keep clear", "Top-right 220 × 140 px (small \"Ad\" mark)", "Top-right 220 × 140 px and bottom-right 220 × 220 px"],
];

const FFMPEG_RECIPE =
  'ffmpeg -i input.mp4 -vf "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280" ' +
  "-c:v libx264 -profile:v high -pix_fmt yuv420p -crf 23 -maxrate 2.5M -bufsize 5M -g 60 " +
  "-c:a aac -b:a 128k -ar 48000 -movflags +faststart output.mp4";

function AdSpecsCard() {
  const specs = useDisclosure(); // collapsed by default
  return (
    <Box borderWidth="1px" borderRadius="lg" p={4} mt={8} fontSize="sm">
      <Button
        variant="ghost"
        size="sm"
        px={0}
        onClick={specs.onToggle}
        aria-expanded={specs.isOpen}
        rightIcon={<Text as="span">{specs.isOpen ? "▾" : "▸"}</Text>}
      >
        Ad specifications — design every ad to these
      </Button>
      <Collapse in={specs.isOpen} animateOpacity>
      <Text color="gray.500" fontSize="xs" mb={3}>
        Best picture on a phone at the smallest file. The card fills the reader's screen and is trimmed by up to about
        6% at the edges depending on the phone, which the safe zone allows for.
      </Text>
      <Box overflowX="auto">
        <Table size="sm">
          <Thead>
            <Tr>
              <Th />
              <Th>Image ad</Th>
              <Th>Video ad</Th>
            </Tr>
          </Thead>
          <Tbody>
            {SPEC_ROWS.map(([label, image, video]) => (
              <Tr key={label}>
                <Td fontWeight="semibold" whiteSpace="nowrap">
                  {label}
                </Td>
                <Td>{image}</Td>
                <Td>{video}</Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      </Box>
      <Text fontWeight="semibold" mt={4} mb={1}>
        Export recipe (free ffmpeg tool) — turns any portrait video into the ideal file
      </Text>
      <Box as="pre" bg="gray.50" borderWidth="1px" borderRadius="md" p={2} fontSize="xs" whiteSpace="pre-wrap" wordBreak="break-all">
        {FFMPEG_RECIPE}
      </Box>
      <Text color="gray.500" fontSize="xs" mt={2}>
        Tapping the ad opens its link in the reader's browser, with UTM tags (source "quickread") added automatically.
      </Text>
      </Collapse>
    </Box>
  );
}

// Global switch + frequency.
function AdSettingsCard({ runningCount }) {
  const toast = useToast();
  const [s, setS] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    client
      .get("/api/v1/admin/ads/settings")
      .then((r) => {
        setS(r.data.data);
        setSaved(r.data.data);
      })
      .catch((e) => toast({ title: "Could not load ad settings", description: errMsg(e), status: "error", duration: 4000 }));
  }, [toast]);

  if (!s) return <Spinner />;
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);

  const save = async () => {
    setBusy(true);
    try {
      const r = await client.put("/api/v1/admin/ads/settings", {
        enabled: !!s.enabled,
        firstAfter: Number(s.firstAfter),
        every: Number(s.every),
        minGapSec: Number(s.minGapSec),
        sameAdCooldownMin: Number(s.sameAdCooldownMin),
      });
      setS(r.data.data);
      setSaved(r.data.data);
      toast({ title: "Ad settings saved", status: "success", duration: 2000 });
    } catch (e) {
      toast({ title: "Could not save settings", description: errMsg(e), status: "error", duration: 4000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box borderWidth="1px" borderRadius="lg" p={4}>
      <Flex gap={8} wrap="wrap" align="flex-end">
        <FormControl w="auto">
          <FormLabel>Ads in the app</FormLabel>
          <HStack>
            <Switch size="lg" colorScheme="teal" isChecked={!!s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />
            <Text fontWeight="semibold" color={s.enabled ? "teal.600" : "gray.500"}>
              {s.enabled ? "ON" : "OFF"}
            </Text>
          </HStack>
        </FormControl>
        <FormControl w="180px">
          <FormLabel>First ad after</FormLabel>
          <NumberInput min={1} max={50} value={s.firstAfter} onChange={(_, n) => setS({ ...s, firstAfter: Number.isFinite(n) ? n : 1 })}>
            <NumberInputField />
            <NumberInputStepper>
              <NumberIncrementStepper />
              <NumberDecrementStepper />
            </NumberInputStepper>
          </NumberInput>
          <FormHelperText>cards</FormHelperText>
        </FormControl>
        <FormControl w="180px">
          <FormLabel>Then one ad every</FormLabel>
          <NumberInput min={2} max={100} value={s.every} onChange={(_, n) => setS({ ...s, every: Number.isFinite(n) ? n : 2 })}>
            <NumberInputField />
            <NumberInputStepper>
              <NumberIncrementStepper />
              <NumberDecrementStepper />
            </NumberInputStepper>
          </NumberInput>
          <FormHelperText>cards</FormHelperText>
        </FormControl>
        <FormControl w="200px">
          <FormLabel>Gap between any two ads</FormLabel>
          <NumberInput min={0} max={3600} step={30} value={s.minGapSec} onChange={(_, n) => setS({ ...s, minGapSec: Number.isFinite(n) ? n : 0 })}>
            <NumberInputField />
            <NumberInputStepper>
              <NumberIncrementStepper />
              <NumberDecrementStepper />
            </NumberInputStepper>
          </NumberInput>
          <FormHelperText>seconds, at least</FormHelperText>
        </FormControl>
        <FormControl w="200px">
          <FormLabel>Same ad again after</FormLabel>
          <NumberInput min={0} max={1440} step={30} value={s.sameAdCooldownMin} onChange={(_, n) => setS({ ...s, sameAdCooldownMin: Number.isFinite(n) ? n : 0 })}>
            <NumberInputField />
            <NumberInputStepper>
              <NumberIncrementStepper />
              <NumberDecrementStepper />
            </NumberInputStepper>
          </NumberInput>
          <FormHelperText>minutes per reader ({(s.sameAdCooldownMin / 60).toFixed(1)} h)</FormHelperText>
        </FormControl>
        <Button colorScheme="teal" onClick={save} isLoading={busy} isDisabled={!dirty}>
          Save settings
        </Button>
      </Flex>
      {s.enabled && runningCount === 0 ? (
        <Alert status="warning" mt={3} borderRadius="md">
          <AlertIcon />
          Ads are switched on, but no ad is running right now (all off, scheduled or ended).
        </Alert>
      ) : null}
      <Text fontSize="xs" color="gray.500" mt={3}>
        An ad shows only when all rules allow it: enough cards since the last ad, enough time since the last ad, and this
        reader has not seen that ad within its cooldown — otherwise the slot is skipped. Other ads may show during one
        ad's cooldown. Counted on each phone; no reader identity is stored. Changes reach the app the next time it loads
        ads (about a minute).
      </Text>
    </Box>
  );
}
