// src/pages/Dashboard.jsx
// The first page after login (feature/admin-ui, 2026-10-12): what readers get
// right now (notifications and ads), then content per section with a shortcut
// to manage or add. Real numbers only (audit A9). Each part loads on its own,
// so one failing server call never blanks the page.
//
// Drafts (2026-10-18): "Articles in the app" counts LIVE articles only — what
// readers actually get. Drafts are counted separately, per section too.
import React, { useEffect, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Box,
  Button,
  Flex,
  Grid,
  Link,
  Spinner,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";
import { SEGMENTS } from "@explora/shared";
import client from "../api/client";
import { errMsg, adStatus } from "./adsShared";
import { Figure, PageHeader, Panel } from "../components/ui";
import { UI } from "../theme";

function useLoad(url, pick = (d) => d) {
  const [state, setState] = useState({ data: null, error: null });
  useEffect(() => {
    let alive = true;
    // 3 minutes covers a full wake-up (client.js retries a sleeping server
    // for up to 2); after that the part says why instead of loading forever.
    client
      .get(url, { timeout: 180000 })
      .then((r) => alive && setState({ data: pick(r.data), error: null }))
      .catch((e) => alive && setState({ data: null, error: errMsg(e) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  return state;
}

export default function Dashboard() {
  const stats = useLoad("/api/v1/admin/stats", (d) => d.data);
  const push = useLoad("/api/v1/admin/push/summary", (d) => d.data);
  const adSettings = useLoad("/api/v1/admin/ads/settings", (d) => d.data);
  const ads = useLoad("/api/v1/admin/ads", (d) => d.data || []);

  // Still loading after 8 s almost always means the free server is asleep and
  // waking (client.js keeps retrying); say so instead of a bare "Loading…".
  const [slow, setSlow] = useState(false);
  const anyLoading = [stats, push, adSettings, ads].some((x) => !x.data && !x.error);
  useEffect(() => {
    if (!anyLoading) return setSlow(false);
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [anyLoading]);

  const s = stats.data;
  const uncategorized = s
    ? Object.values(s.uncategorizedPerSegment || {}).reduce((a, b) => a + b, 0)
    : null;
  const running = ads.data ? ads.data.filter((a) => adStatus(a).label === "Running").length : null;
  const adsOn = adSettings.data ? !!adSettings.data.enabled : null;

  return (
    <Box>
      <PageHeader
        title="Dashboard"
        description="What readers get right now, and how much is in each section."
        actions={
          <>
            <Button as={RouterLink} to="/notifications" colorScheme="teal">
              Send a notification
            </Button>
            <Button as={RouterLink} to="/upload/news" variant="outline">
              Add news
            </Button>
          </>
        }
      />

      {slow && anyLoading ? (
        <Box mb={4} px={4} py={3} borderRadius="12px" bg="#FFF6DB" borderWidth="1px" borderColor="#F2D27A" role="status">
          <Text fontWeight={700}>Waking up the server…</Text>
          <Text fontSize="sm" color={UI.muted}>
            The free server sleeps when nobody uses it and takes about a minute to wake. The numbers appear by themselves.
          </Text>
        </Box>
      ) : null}

      <Panel title="Right now" mb={6}>
        <Grid templateColumns={{ base: "1fr", md: "repeat(3, 1fr)" }} gap={{ base: 6, md: 0 }}>
          <Cell first>
            <Figure
              label="Phones that get notifications"
              value={push.error ? "—" : push.data?.reachable}
              hint={
                push.error
                  ? "Could not load"
                  : push.data
                  ? `${push.data.scheduled || 0} scheduled · ${push.data.sentLast24h || 0} sent in 24 h`
                  : "Loading…"
              }
            />
            <More to="/notifications">Notifications</More>
          </Cell>
          <Cell>
            <Flex align="center" gap={2}>
              <Text fontSize="sm" fontWeight={700} color={UI.muted}>
                Ads in the app
              </Text>
            </Flex>
            <Flex align="baseline" gap={3} mt={0.5}>
              <Text fontFamily="heading" fontWeight={800} fontSize="34px" lineHeight="1.1" color={adsOn ? "teal.600" : UI.ink}>
                {adSettings.error ? "—" : adsOn === null ? "…" : adsOn ? "On" : "Off"}
              </Text>
            </Flex>
            <Text fontSize="sm" color={UI.muted} mt={0.5}>
              {ads.error ? "Could not load ads" : running === null ? "Loading…" : `${running} ad${running === 1 ? "" : "s"} running`}
            </Text>
            <More to="/ads">Ads</More>
          </Cell>
          <Cell>
            <Figure
              label="Articles in the app (live)"
              value={stats.error ? "—" : s?.total}
              hint={
                stats.error
                  ? "Could not load"
                  : s
                  ? `${s.drafts ?? 0} draft${s.drafts === 1 ? "" : "s"} · ${s.categories} categories · ${uncategorized} without a category`
                  : "Loading…"
              }
            />
            <More to="/manage-categories">Categories</More>
          </Cell>
        </Grid>
      </Panel>

      <Panel
        title="Sections"
        description="Live articles are in the app; drafts wait until you switch them on in Manage. Uncategorised articles still show in the app; they just don't appear under any category filter."
      >
        {stats.error ? (
          <Text color="red.600">Could not load the numbers: {stats.error}</Text>
        ) : !s ? (
          <Spinner />
        ) : (
          <Table size="sm">
            <Thead>
              <Tr>
                <Th>Section</Th>
                <Th isNumeric>Live</Th>
                <Th isNumeric>Drafts</Th>
                <Th isNumeric>Without a category</Th>
                <Th />
              </Tr>
            </Thead>
            <Tbody>
              {SEGMENTS.map((seg) => {
                const unc = s.uncategorizedPerSegment?.[seg.key] ?? 0;
                const drafts = s.draftsPerSegment?.[seg.key] ?? 0;
                return (
                  <Tr key={seg.key}>
                    <Td fontWeight={600}>{seg.label}</Td>
                    <Td isNumeric>{s.perSegment?.[seg.key] ?? 0}</Td>
                    <Td isNumeric color={drafts ? UI.ink : UI.muted}>{drafts}</Td>
                    <Td isNumeric color={unc ? UI.ink : UI.muted}>{unc}</Td>
                    <Td textAlign="right" whiteSpace="nowrap">
                      <Link as={RouterLink} to={`/manage/${seg.key}`} color="teal.600" fontWeight={700} mr={4}>
                        Manage
                      </Link>
                      <Link as={RouterLink} to={`/upload/${seg.key}`} color="teal.600" fontWeight={700}>
                        Add
                      </Link>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        )}
      </Panel>
    </Box>
  );
}

function Cell({ first, children }) {
  return (
    <Box
      px={{ base: 0, md: first ? 0 : 6 }}
      borderLeft={{ base: "none", md: first ? "none" : `1px solid ${UI.line}` }}
    >
      {children}
    </Box>
  );
}

function More({ to, children }) {
  return (
    <Link as={RouterLink} to={to} display="inline-block" mt={3} fontSize="sm" fontWeight={700} color="teal.600">
      Open {children}
    </Link>
  );
}
