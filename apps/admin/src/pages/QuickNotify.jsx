// Admin/src/pages/QuickNotify.jsx
// "Notify" from a content list (feature/notifications, owner request
// 2026-10-10): one click on an article opens this small dialog, title and text
// pre-filled from the article (editable), landing on that article's card.
// One button sends it now — the dialog itself is the confirmation, and it
// states how many phones it goes to. Scheduling stays on the Notifications page.
import React, { useEffect, useState } from "react";
import {
  Alert,
  AlertIcon,
  Button,
  FormControl,
  FormHelperText,
  FormLabel,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  Textarea,
  useToast,
} from "@chakra-ui/react";
import client from "../api/client";
import { errMsg } from "./adsShared";

const TITLE_MAX = 65;
const BODY_MAX = 240;
const IST_MIN = 330;
const cut = (s, n) => {
  const t = String(s || "").trim().replace(/\s+/g, " ");
  return t.length <= n ? t : `${t.slice(0, n - 1).trimEnd()}…`;
};
const nightNow = () => {
  const h = new Date(Date.now() + IST_MIN * 60000).getUTCHours();
  return h >= 22 || h < 8;
};

/** item: { id, title, summary? }, segment: key, label: section label */
export default function QuickNotify({ isOpen, onClose, segment, label, item, primaryField, secondaryField }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [reachable, setReachable] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen || !item) return;
    setTitle(cut(item[primaryField] || item.title, TITLE_MAX));
    setBody(cut(item[secondaryField] || item.summary || "", BODY_MAX));
    setReachable(null);
    client
      .get("/api/v1/admin/push/summary")
      .then((r) => setReachable(r.data.data.reachable))
      .catch(() => setReachable(null));
  }, [isOpen, item, primaryField, secondaryField]);

  const send = async () => {
    setBusy(true);
    try {
      await client.post("/api/v1/admin/push", {
        title: title.trim(),
        body: body.trim(),
        segment,
        itemId: String(item.id || item._id),
        scheduledAt: null,
      });
      toast({ title: "Notification sent", description: `Going to ${reachable ?? "all"} phone(s).`, status: "success", duration: 3000 });
      onClose();
    } catch (e) {
      toast({ title: "Could not send", description: errMsg(e), status: "error", duration: 5000, isClosable: true });
    } finally {
      setBusy(false);
    }
  };

  const ok = title.trim() && body.trim() && reachable !== null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg">
      <ModalOverlay />
      <ModalContent>
        <ModalHeader>Send a notification for this article</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <FormControl mb={3}>
            <FormLabel>Title</FormLabel>
            <Input value={title} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
            <FormHelperText>
              {title.length}/{TITLE_MAX}
            </FormHelperText>
          </FormControl>
          <FormControl mb={3}>
            <FormLabel>Text</FormLabel>
            <Textarea rows={3} value={body} maxLength={BODY_MAX} onChange={(e) => setBody(e.target.value)} />
            <FormHelperText>
              {body.length}/{BODY_MAX}
            </FormHelperText>
          </FormControl>
          <Text fontSize="sm" color="gray.600">
            Lands on: {label} → this article's card. Sent immediately; it cannot be recalled.
          </Text>
          {nightNow() ? (
            <Alert status="warning" mt={3} borderRadius="md" fontSize="sm">
              <AlertIcon />
              It is night in India (10 pm – 8 am). Readers may be asleep — you can still send.
            </Alert>
          ) : null}
          {reachable === 0 ? (
            <Alert status="info" mt={3} borderRadius="md" fontSize="sm">
              <AlertIcon />
              No phones have allowed notifications yet.
            </Alert>
          ) : null}
        </ModalBody>
        <ModalFooter>
          <Button variant="ghost" mr={3} onClick={onClose}>
            Cancel
          </Button>
          <Button colorScheme="teal" onClick={send} isLoading={busy} isDisabled={!ok}>
            {reachable === null ? "Checking phones…" : `Send to ${reachable} phone${reachable === 1 ? "" : "s"}`}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
