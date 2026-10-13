// Admin/src/pages/Notifications.jsx
// Push notifications (feature/notifications, session 2). Write one, choose
// where it lands (a section, optionally one article), send now or schedule;
// history with delivery and open counts; the "sent in the last 24 hours"
// counter (owner keeps it minimal — no automatic cap). At the bottom,
// collapsed: the app's permission prompts (timing + wording).
// Backend: /api/v1/admin/push (token required).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AlertIcon,
  AlertDialog,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogOverlay,
  Badge,
  Box,
  Button,
  Collapse,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  Heading,
  HStack,
  Input,
  NumberDecrementStepper,
  NumberIncrementStepper,
  NumberInput,
  NumberInputField,
  NumberInputStepper,
  Radio,
  RadioGroup,
  Select,
  SimpleGrid,
  Spinner,
  Stat,
  StatHelpText,
  StatLabel,
  StatNumber,
  Table,
  Tbody,
  Td,
  Text,
  Textarea,
  Th,
  Thead,
  Tr,
  useDisclosure,
  useToast,
} from "@chakra-ui/react";
import { SEGMENTS } from "@explora/shared";
import client from "../api/client";
import { PageHeader } from "../components/ui";
import { errMsg } from "./adsShared";
import { toLocalInput } from "./dateTimeField";

const TITLE_MAX = 65;
const BODY_MAX = 240;
const IST_MIN = 330;

const segLabel = (k) => SEGMENTS.find((s) => s.key === k)?.label || k;

// India-time hour (0–23) of an instant.
const istHour = (d) => new Date(d.getTime() + IST_MIN * 60000).getUTCHours();
const isNight = (d) => {
  const h = istHour(d);
  return h >= 22 || h < 8;
};
// "8 Oct 2026, 2:30 pm" in India time.
function istText(iso) {
  if (!iso) return "—";
  const d = new Date(new Date(iso).getTime() + IST_MIN * 60000);
  const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let h = d.getUTCHours();
  const ap = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;
  return `${d.getUTCDate()} ${M[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${h}:${String(d.getUTCMinutes()).padStart(2, "0")} ${ap}`;
}
// Picker value ("YYYY-MM-DDTHH:mm", India time) -> ISO with zone for the API.
const pickerToIso = (v) => (v ? `${v}:00+05:30` : null);

const STATUS = {
  scheduled: { label: "Scheduled", color: "purple" },
  sending: { label: "Sending", color: "blue" },
  sent: { label: "Sent", color: "green" },
  failed: { label: "Failed", color: "red" },
  cancelled: { label: "Cancelled", color: "gray" },
};

export default function Notifications() {
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [history, setHistory] = useState(null);
  // History is long-lived: show the newest few, grow on request, and let the
  // whole block fold away (owner, 2026-10-10).
  const HISTORY_STEP = 10;
  const [historyShown, setHistoryShown] = useState(HISTORY_STEP);
  const historyOpen = useDisclosure({ defaultIsOpen: true });
  const [loadError, setLoadError] = useState(null);

  const load = useCallback(async () => {
    try {
      const [s, h] = await Promise.all([client.get("/api/v1/admin/push/summary"), client.get("/api/v1/admin/push")]);
      setSummary(s.data.data);
      setHistory(h.data.data || []);
      setLoadError(null);
    } catch (e) {
      setLoadError(errMsg(e, "Could not load notifications"));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  // Phones register while this page is open (owner test 2026-10-10: the
  // confirmation said "0 phones" for a phone that had just allowed). Counts
  // refresh every 30 s and right before every send.
  const refreshSummary = useCallback(async () => {
    try {
      const s = await client.get("/api/v1/admin/push/summary");
      setSummary(s.data.data);
      return s.data.data;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    const t = setInterval(refreshSummary, 30000);
    return () => clearInterval(t);
  }, [refreshSummary]);
  // While something is sending, refresh until it settles.
  useEffect(() => {
    if (!history?.some((n) => n.status === "sending")) return undefined;
    const t = setTimeout(load, 3000);
    return () => clearTimeout(t);
  }, [history, load]);

  const cancel = async (n) => {
    if (!window.confirm(`Cancel the scheduled notification "${n.title}"?`)) return;
    try {
      await client.post(`/api/v1/admin/push/${n.id}/cancel`);
      toast({ title: "Cancelled", status: "info", duration: 2000 });
      load();
    } catch (e) {
      toast({ title: "Could not cancel", description: errMsg(e), status: "error", duration: 4000 });
    }
  };

  return (
    <Box>
      <PageHeader
        title="Notifications"
        description="Send a notification to every reader who allowed them, now or at a set time, and see how many opened it."
      />

      {loadError ? (
        <Alert status="error" mb={4}>
          <AlertIcon />
          {loadError}
        </Alert>
      ) : null}

      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={6}>
        <StatBox label="Sent in the last 24 hours" value={summary?.sentLast24h} hint="notifications that reached at least one phone" highlight />
        <StatBox
          label="Phones that will receive"
          value={summary?.reachable}
          hint="readers who allowed notifications; one who switches them off in the phone's settings drops out the next time they open QuickRead"
        />
        <StatBox label="Scheduled" value={summary?.scheduled} hint="waiting to go out" />
      </SimpleGrid>

      <Composer reachable={summary?.reachable ?? 0} onSent={load} refreshSummary={refreshSummary} />

      <Button
        variant="ghost"
        size="md"
        px={0}
        mt={8}
        mb={2}
        onClick={historyOpen.onToggle}
        aria-expanded={historyOpen.isOpen}
        rightIcon={<Text as="span">{historyOpen.isOpen ? "▾" : "▸"}</Text>}
      >
        History{history ? ` (${history.length})` : ""}
      </Button>
      <Collapse in={historyOpen.isOpen} animateOpacity>
      {history === null ? (
        <Spinner />
      ) : history.length === 0 ? (
        <Text color="gray.500">Nothing sent yet.</Text>
      ) : (
        <Box overflowX="auto">
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Notification</Th>
                <Th>Lands on</Th>
                <Th>Status</Th>
                <Th>When (India time)</Th>
                <Th isNumeric>Sent to</Th>
                <Th isNumeric>Delivered</Th>
                <Th isNumeric>Opened</Th>
                <Th isNumeric>Open rate</Th>
                <Th />
              </Tr>
            </Thead>
            <Tbody>
              {history.slice(0, historyShown).map((n) => {
                const st = STATUS[n.status] || { label: n.status, color: "gray" };
                const rate = n.counts?.accepted ? `${((n.counts.opened / n.counts.accepted) * 100).toFixed(1)}%` : "—";
                return (
                  <Tr key={n.id}>
                    <Td maxW="320px">
                      <Text fontWeight="semibold" noOfLines={1}>
                        {n.title}
                      </Text>
                      <Text fontSize="xs" color="gray.500" noOfLines={2}>
                        {n.body}
                      </Text>
                      {n.error ? (
                        <Text fontSize="xs" color="red.500">
                          {n.error}
                        </Text>
                      ) : null}
                    </Td>
                    <Td fontSize="xs">
                      {segLabel(n.segment)}
                      {n.itemTitle ? (
                        <Text color="gray.500" noOfLines={1}>
                          → {n.itemTitle}
                        </Text>
                      ) : null}
                    </Td>
                    <Td>
                      <Badge colorScheme={st.color}>{st.label}</Badge>
                    </Td>
                    <Td fontSize="xs">{istText(n.status === "scheduled" || n.status === "cancelled" ? n.scheduledAt : n.sentAt)}</Td>
                    <Td isNumeric>{n.counts?.targeted ?? 0}</Td>
                    <Td isNumeric>{n.counts?.delivered ?? 0}</Td>
                    <Td isNumeric>{n.counts?.opened ?? 0}</Td>
                    <Td isNumeric>{rate}</Td>
                    <Td>
                      {n.status === "scheduled" ? (
                        <Button size="xs" variant="outline" colorScheme="red" onClick={() => cancel(n)}>
                          Cancel
                        </Button>
                      ) : null}
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
          {history.length > historyShown ? (
            <Flex justify="center" mt={3}>
              <Button size="sm" variant="outline" onClick={() => setHistoryShown((n) => n + HISTORY_STEP)}>
                Show {Math.min(HISTORY_STEP, history.length - historyShown)} more of {history.length - historyShown}
              </Button>
            </Flex>
          ) : null}
          <Text fontSize="xs" color="gray.500" mt={2}>
            "Delivered" is confirmed by Google about 15 minutes after sending. "Open rate" = opened ÷ accepted.
          </Text>
        </Box>
      )}
      </Collapse>

      {/* Always last on the page, collapsed until opened (as on the Ads page). */}
      <PromptSettings />
    </Box>
  );
}

function StatBox({ label, value, hint, highlight }) {
  return (
    <Box borderWidth={highlight ? "2px" : "1px"} borderColor={highlight ? "teal.400" : undefined} borderRadius="lg" p={4}>
      <Stat>
        <StatLabel>{label}</StatLabel>
        <StatNumber>{value ?? "…"}</StatNumber>
        {hint ? <StatHelpText mb={0}>{hint}</StatHelpText> : null}
      </Stat>
    </Box>
  );
}

/* ------------------------------ composer ------------------------------ */
function Composer({ reachable, onSent, refreshSummary }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [segment, setSegment] = useState(SEGMENTS[0]?.key || "news");
  const [item, setItem] = useState(null); // { id, title }
  const [when, setWhen] = useState("now"); // "now" | "later"
  const [at, setAt] = useState(""); // picker value, India time
  const [busy, setBusy] = useState(false);
  const confirm = useDisclosure();
  const cancelRef = useRef();

  useEffect(() => setItem(null), [segment]);

  const sendTime = when === "later" && at ? new Date(pickerToIso(at)) : new Date();
  const night = isNight(sendTime);
  const valid = title.trim() && body.trim() && segment && (when === "now" || at);

  const submit = async () => {
    setBusy(true);
    try {
      await client.post("/api/v1/admin/push", {
        title: title.trim(),
        body: body.trim(),
        segment,
        itemId: item?.id || "",
        scheduledAt: when === "later" ? pickerToIso(at) : null,
      });
      toast({
        title: when === "now" ? "Sending now" : "Scheduled",
        description: when === "now" ? `Going to ${reachable} phone(s).` : `Will go out ${istText(pickerToIso(at))}.`,
        status: "success",
        duration: 3000,
      });
      setTitle("");
      setBody("");
      setItem(null);
      setAt("");
      setWhen("now");
      confirm.onClose();
      onSent();
    } catch (e) {
      toast({ title: "Could not send", description: errMsg(e), status: "error", duration: 5000, isClosable: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box borderWidth="1px" borderRadius="lg" p={4}>
      <Heading size="md" mb={4}>
        New notification
      </Heading>
      <Flex gap={8} direction={{ base: "column", lg: "row" }}>
        <Box flex="1">
          <SimpleGrid columns={1} spacing={4}>
            <FormControl isRequired>
              <FormLabel>Title</FormLabel>
              <Input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} placeholder="Big story in one line" />
              <FormHelperText>
                {title.length}/{TITLE_MAX} — phones cut long titles, so keep the point at the start.
              </FormHelperText>
            </FormControl>
            <FormControl isRequired>
              <FormLabel>Text</FormLabel>
              <Textarea value={body} maxLength={BODY_MAX} rows={3} onChange={(e) => setBody(e.target.value)} />
              <FormHelperText>
                {body.length}/{BODY_MAX} — most phones show about two lines before "more".
              </FormHelperText>
            </FormControl>
            <HStack align="flex-start" spacing={4}>
              <FormControl isRequired maxW="220px">
                <FormLabel>Lands on (section)</FormLabel>
                <Select value={segment} onChange={(e) => setSegment(e.target.value)}>
                  {SEGMENTS.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </Select>
              </FormControl>
              <ArticlePicker segment={segment} value={item} onChange={setItem} />
            </HStack>
            <FormControl>
              <FormLabel>When</FormLabel>
              <RadioGroup value={when} onChange={setWhen}>
                <HStack spacing={6}>
                  <Radio value="now">Send now</Radio>
                  <Radio value="later">Schedule</Radio>
                </HStack>
              </RadioGroup>
              {when === "later" ? (
                <Input
                  mt={2}
                  type="datetime-local"
                  maxW="260px"
                  value={toLocalInput(at)}
                  onChange={(e) => setAt(e.target.value)}
                />
              ) : null}
              <FormHelperText>India time.</FormHelperText>
            </FormControl>
            {night ? (
              <Alert status="warning" borderRadius="md">
                <AlertIcon />
                {when === "now" ? "It is night in India (10 pm – 8 am)." : "That time is at night in India (10 pm – 8 am)."} Readers
                may be asleep — you can still send.
              </Alert>
            ) : null}
            {reachable === 0 ? (
              <Alert status="info" borderRadius="md">
                <AlertIcon />
                No phones have allowed notifications yet, so nothing would arrive anywhere.
              </Alert>
            ) : null}
            <Box>
              <Button
                colorScheme="teal"
                isDisabled={!valid}
                onClick={async () => {
                  await refreshSummary(); // the confirmation shows today's count, not the page-load count
                  confirm.onOpen();
                }}
              >
                {when === "now" ? "Send now…" : "Schedule…"}
              </Button>
            </Box>
          </SimpleGrid>
        </Box>
        <Box w={{ base: "100%", lg: "340px" }}>
          <Text fontSize="sm" fontWeight="semibold" mb={2}>
            Preview (Android notification)
          </Text>
          <PhonePreview title={title} body={body} />
          <Text fontSize="xs" color="gray.500" mt={2}>
            Tapping it opens {item ? `"${item.title}"` : `the ${segLabel(segment)} section`}.
          </Text>
        </Box>
      </Flex>

      <AlertDialog isOpen={confirm.isOpen} leastDestructiveRef={cancelRef} onClose={confirm.onClose}>
        <AlertDialogOverlay>
          <AlertDialogContent>
            <AlertDialogHeader>{when === "now" ? "Send this notification now?" : "Schedule this notification?"}</AlertDialogHeader>
            <AlertDialogBody>
              <Text fontWeight="semibold">{title}</Text>
              <Text fontSize="sm" color="gray.600" mb={3}>
                {body}
              </Text>
              <Text fontSize="sm">
                {when === "now"
                  ? `It goes to ${reachable} phone(s) immediately and cannot be recalled.`
                  : `It goes out ${istText(pickerToIso(at))} to every phone allowed at that moment. You can cancel it until then.`}
              </Text>
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button ref={cancelRef} onClick={confirm.onClose} variant="ghost">
                Back
              </Button>
              <Button colorScheme="teal" ml={3} onClick={submit} isLoading={busy}>
                {when === "now" ? "Send" : "Schedule"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialogOverlay>
      </AlertDialog>
    </Box>
  );
}

// Optional: one article in the chosen section (search by title).
function ArticlePicker({ segment, value, onChange }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (value) return undefined;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await client.get(`/api/v1/admin/content/${segment}`, { params: { page: 1, limit: 8, ...(q.trim() ? { q: q.trim() } : {}) } });
        setResults(r.data.data.items || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [segment, q, value]);

  if (value) {
    return (
      <FormControl>
        <FormLabel>Article (optional)</FormLabel>
        <HStack>
          <Text fontSize="sm" noOfLines={1} maxW="320px">
            {value.title}
          </Text>
          <Button size="xs" variant="ghost" onClick={() => onChange(null)}>
            Change
          </Button>
        </HStack>
        <FormHelperText>Tapping opens this article.</FormHelperText>
      </FormControl>
    );
  }
  return (
    <FormControl>
      <FormLabel>Article (optional)</FormLabel>
      <Input size="sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this section by title" />
      <Box borderWidth="1px" borderRadius="md" mt={1} maxH="160px" overflowY="auto">
        {loading ? (
          <Text fontSize="xs" p={2} color="gray.500">
            Searching…
          </Text>
        ) : results.length === 0 ? (
          <Text fontSize="xs" p={2} color="gray.500">
            Nothing found.
          </Text>
        ) : (
          results.map((it) => (
            <Box
              key={it.id || it._id}
              px={2}
              py={1}
              fontSize="sm"
              cursor="pointer"
              _hover={{ bg: "gray.50" }}
              onClick={() => onChange({ id: String(it.id || it._id), title: it.title })}
            >
              {it.title}
            </Box>
          ))
        )}
      </Box>
      <FormHelperText>Leave empty to land on the section itself.</FormHelperText>
    </FormControl>
  );
}

function PhonePreview({ title, body }) {
  return (
    <Box bg="gray.800" borderRadius="xl" p={3}>
      <Box bg="white" borderRadius="lg" p={3}>
        <HStack spacing={2} mb={1}>
          <Box w="14px" h="14px" borderRadius="full" bg="#12B5C2" />
          <Text fontSize="xs" color="gray.600">
            QuickRead · now
          </Text>
        </HStack>
        <Text fontWeight="semibold" fontSize="sm" noOfLines={1}>
          {title || "Title"}
        </Text>
        <Text fontSize="sm" color="gray.700" noOfLines={2}>
          {body || "Text of the notification"}
        </Text>
      </Box>
    </Box>
  );
}

/* --------------------------- prompt settings --------------------------- */
// When and how the app asks for permission (owner's five-step flow).
function PromptSettings() {
  const toast = useToast();
  const open = useDisclosure();
  const [s, setS] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open.isOpen || s) return;
    client
      .get("/api/v1/admin/push/settings")
      .then((r) => {
        setS(r.data.data);
        setSaved(r.data.data);
      })
      .catch((e) => toast({ title: "Could not load prompt settings", description: errMsg(e), status: "error", duration: 4000 }));
  }, [open.isOpen, s, toast]);

  const dirty = useMemo(() => JSON.stringify(s) !== JSON.stringify(saved), [s, saved]);
  const num = (k) => (_, n) => setS({ ...s, [k]: Number.isFinite(n) ? n : 0 });
  const txt = (group, k) => (e) => setS({ ...s, [group]: { ...s[group], [k]: e.target.value } });

  const save = async () => {
    setBusy(true);
    try {
      const r = await client.put("/api/v1/admin/push/settings", s);
      setS(r.data.data);
      setSaved(r.data.data);
      toast({ title: "Prompt settings saved", status: "success", duration: 2000 });
    } catch (e) {
      toast({ title: "Could not save", description: errMsg(e), status: "error", duration: 5000, isClosable: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box borderWidth="1px" borderRadius="lg" p={4} mt={10} fontSize="sm">
      <Button
        variant="ghost"
        size="sm"
        px={0}
        onClick={open.onToggle}
        aria-expanded={open.isOpen}
        rightIcon={<Text as="span">{open.isOpen ? "▾" : "▸"}</Text>}
      >
        Permission prompts in the app — when and how readers are asked
      </Button>
      <Collapse in={open.isOpen} animateOpacity>
        {!s ? (
          <Spinner mt={3} />
        ) : (
          <Box mt={3}>
            <Text color="gray.600" mb={3}>
              Readers are asked after <b>{s.askAfterHours} hours</b> with the app <b>or</b> <b>{s.askAfterSwipes} cards</b> swiped,
              whichever comes first. Our card comes first; only "{s.ask.yes}" brings up Android's own dialog. "Not now" asks again
              after {s.notNowDays} days. Readers who blocked notifications get the reminder card; "{s.reminder.later}" waits a
              random {s.laterMinDays}–{s.laterMaxDays} days. Changes reach phones within a few minutes.
            </Text>
            <SimpleGrid columns={{ base: 2, md: 5 }} spacing={4} mb={4}>
              <NumField label="Ask after (hours)" value={s.askAfterHours} min={0} max={720} onChange={num("askAfterHours")} />
              <NumField label="…or after (swipes)" value={s.askAfterSwipes} min={0} max={1000} onChange={num("askAfterSwipes")} />
              <NumField label='"Not now" waits (days)' value={s.notNowDays} min={1} max={90} onChange={num("notNowDays")} />
              <NumField label="Few months: from (days)" value={s.laterMinDays} min={7} max={365} onChange={num("laterMinDays")} />
              <NumField label="…to (days)" value={s.laterMaxDays} min={7} max={365} onChange={num("laterMaxDays")} />
            </SimpleGrid>
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
              <Box>
                <Text fontWeight="semibold" mb={2}>
                  First question (before Android's dialog)
                </Text>
                <TextField label="Title" value={s.ask.title} max={80} onChange={txt("ask", "title")} />
                <TextField label="Text" value={s.ask.body} max={240} area onChange={txt("ask", "body")} />
                <HStack>
                  <TextField label="Yes button" value={s.ask.yes} max={30} onChange={txt("ask", "yes")} />
                  <TextField label="Not now button" value={s.ask.no} max={30} onChange={txt("ask", "no")} />
                </HStack>
                <CardPreview title={s.ask.title} body={s.ask.body} buttons={[s.ask.yes, s.ask.no]} />
              </Box>
              <Box>
                <Text fontWeight="semibold" mb={2}>
                  Reminder (notifications are off)
                </Text>
                <TextField label="Title" value={s.reminder.title} max={80} onChange={txt("reminder", "title")} />
                <TextField label="Text" value={s.reminder.body} max={240} area onChange={txt("reminder", "body")} />
                <HStack>
                  <TextField label="Turn on" value={s.reminder.turnOn} max={30} onChange={txt("reminder", "turnOn")} />
                  <TextField label="Not now" value={s.reminder.notNow} max={30} onChange={txt("reminder", "notNow")} />
                  <TextField label="Later" value={s.reminder.later} max={40} onChange={txt("reminder", "later")} />
                </HStack>
                <CardPreview title={s.reminder.title} body={s.reminder.body} buttons={[s.reminder.turnOn, s.reminder.notNow, s.reminder.later]} />
              </Box>
            </SimpleGrid>
            <Button mt={4} colorScheme="teal" onClick={save} isLoading={busy} isDisabled={!dirty}>
              Save prompt settings
            </Button>
          </Box>
        )}
      </Collapse>
    </Box>
  );
}

function NumField({ label, value, min, max, onChange }) {
  return (
    <FormControl>
      <FormLabel fontSize="xs">{label}</FormLabel>
      <NumberInput size="sm" min={min} max={max} value={value} onChange={onChange}>
        <NumberInputField />
        <NumberInputStepper>
          <NumberIncrementStepper />
          <NumberDecrementStepper />
        </NumberInputStepper>
      </NumberInput>
    </FormControl>
  );
}

function TextField({ label, value, max, area, onChange }) {
  return (
    <FormControl mb={2}>
      <FormLabel fontSize="xs" mb={1}>
        {label} ({value.length}/{max})
      </FormLabel>
      {area ? (
        <Textarea size="sm" rows={3} value={value} maxLength={max} onChange={onChange} />
      ) : (
        <Input size="sm" value={value} maxLength={max} onChange={onChange} />
      )}
    </FormControl>
  );
}

// How the card looks in the app (session 3 draws the same).
function CardPreview({ title, body, buttons }) {
  return (
    <Box mt={2} borderWidth="1px" borderRadius="xl" p={4} bg="white" boxShadow="sm">
      <Text fontWeight="bold" mb={1}>
        {title}
      </Text>
      <Text fontSize="sm" color="gray.600" mb={3}>
        {body}
      </Text>
      <Flex direction="column" gap={2}>
        {buttons.map((b, i) => (
          <Box
            key={i}
            textAlign="center"
            py={2}
            borderRadius="full"
            fontSize="sm"
            fontWeight="semibold"
            bg={i === 0 ? "#12B5C2" : "transparent"}
            color={i === 0 ? "white" : "gray.700"}
            borderWidth={i === 0 ? 0 : "1px"}
          >
            {b}
          </Box>
        ))}
      </Flex>
    </Box>
  );
}
