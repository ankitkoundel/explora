// Admin/src/pages/AdsManager.jsx
// Ads (feature/ads, session 2): the global switch + frequency, and the list of
// ads with create/edit/delete. Backend: /api/v1/admin/ads (token required).
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertIcon,
  Badge,
  Box,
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
import { adStatus, endOfDayIso, errMsg, istDay, pct, RIBBON_BLUE, startOfDayIso } from "./adsShared";

const EMPTY_FORM = {
  name: "",
  linkUrl: "",
  ctaText: "",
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
  const [saving, setSaving] = useState(false);

  useEffect(() => () => preview.startsWith("blob:") && URL.revokeObjectURL(preview), [preview]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFile(null);
    setPreview("");
    modal.onOpen();
  };
  const openEdit = (ad) => {
    setEditing(ad);
    setForm({
      name: ad.name || "",
      linkUrl: ad.linkUrl || "",
      ctaText: ad.ctaText || "",
      active: !!ad.active,
      startDay: istDay(ad.startAt),
      endDay: istDay(ad.endAt),
      segments: ad.segments || [],
      utmCampaign: ad.utmCampaign || "",
    });
    setFile(null);
    setPreview(ad.mediaUrl || "");
    modal.onOpen();
  };

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const onPick = (e) => {
    const f = e.target.files?.[0] || null;
    setFile(f);
    if (f) setPreview(URL.createObjectURL(f));
  };

  const save = async () => {
    if (!form.name.trim() || !form.linkUrl.trim()) {
      toast({ title: "Name and link are required.", status: "warning", duration: 3000 });
      return;
    }
    if (!editing && !file) {
      toast({ title: "Choose an image for the ad.", status: "warning", duration: 3000 });
      return;
    }
    if (form.startDay && form.endDay && form.endDay < form.startDay) {
      toast({ title: "End date is before the start date.", status: "warning", duration: 3000 });
      return;
    }
    const fd = new FormData();
    fd.append("name", form.name.trim());
    fd.append("linkUrl", form.linkUrl.trim());
    fd.append("ctaText", form.ctaText.trim());
    fd.append("active", String(form.active));
    fd.append("startAt", startOfDayIso(form.startDay));
    fd.append("endAt", endOfDayIso(form.endDay));
    fd.append("segments", form.segments.join(","));
    fd.append("utmCampaign", form.utmCampaign.trim());
    if (file) fd.append("media", file);
    setSaving(true);
    try {
      if (editing) await client.put(`/api/v1/admin/ads/${editing.id}`, fd);
      else await client.post("/api/v1/admin/ads", fd);
      toast({ title: editing ? "Ad updated" : "Ad created", status: "success", duration: 2000 });
      modal.onClose();
      load();
    } catch (e) {
      toast({ title: "Could not save the ad", description: errMsg(e), status: "error", duration: 5000, isClosable: true });
    } finally {
      setSaving(false);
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
      <Flex align="center" justify="space-between" mb={4}>
        <Heading size="lg">Ads</Heading>
        <Button colorScheme="teal" onClick={openNew}>
          New ad
        </Button>
      </Flex>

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
                          {ad.ctaText ? (
                            <Badge mt={1} bg={RIBBON_BLUE} color="white">
                              {ad.ctaText}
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
                  <FormControl>
                    <FormLabel>Ribbon text</FormLabel>
                    <Input value={form.ctaText} onChange={(e) => set("ctaText")(e.target.value)} maxLength={30} placeholder="Shop now" />
                    <FormHelperText>Blue half-width ribbon at the bottom. Leave empty for no ribbon. Up to 30 characters.</FormHelperText>
                  </FormControl>
                  <FormControl isRequired={!editing}>
                    <FormLabel>Image (portrait, 9:16 works best)</FormLabel>
                    <Input type="file" accept="image/*" p={1} onChange={onPick} />
                    <FormHelperText>
                      Cropped to 1080×1920. Up to 10 MB. {editing ? "Leave empty to keep the current image." : ""}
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
                <AdPreview image={preview} ctaText={form.ctaText} />
              </Box>
            </Flex>
          </ModalBody>
          <ModalFooter>
            <Button mr={3} onClick={modal.onClose} variant="ghost">
              Cancel
            </Button>
            <Button colorScheme="teal" onClick={save} isLoading={saving}>
              {editing ? "Save changes" : "Create ad"}
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </Box>
  );
}

// Phone-shaped preview: what a reader sees.
function AdPreview({ image, ctaText }) {
  return (
    <Box position="relative" w="216px" h="384px" bg="gray.200" borderRadius="xl" overflow="hidden" borderWidth="1px">
      {image ? (
        <Image src={image} alt="" w="100%" h="100%" objectFit="cover" />
      ) : (
        <Flex h="100%" align="center" justify="center" color="gray.500" fontSize="sm">
          No image yet
        </Flex>
      )}
      <Box position="absolute" top="8px" left="8px" bg="blackAlpha.600" color="white" fontSize="10px" fontWeight="bold" px={2} py="2px" borderRadius="md">
        Ad
      </Box>
      {ctaText ? (
        <Box
          position="absolute"
          left={0}
          bottom="28px"
          w="50%"
          bg={RIBBON_BLUE}
          color="white"
          fontWeight="bold"
          fontSize="13px"
          px={3}
          py={2}
          borderRightRadius="8px"
          noOfLines={1}
        >
          {ctaText}
        </Box>
      ) : null}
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
