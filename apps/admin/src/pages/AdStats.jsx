// Admin/src/pages/AdStats.jsx
// Ad statistics (feature/ads, session 2): impressions, clicks and CTR for a
// date range — totals, per ad, per section, per day — plus a CSV download.
// Backend: GET /api/v1/admin/ads/stats (token required). Days are India time.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  AlertIcon,
  Box,
  Button,
  Flex,
  FormControl,
  FormLabel,
  Heading,
  Input,
  Progress,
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
  Th,
  Thead,
  Tr,
} from "@chakra-ui/react";
import { SEGMENTS } from "@explora/shared";
import client from "../api/client";
import { PageHeader } from "../components/ui";
import { daysAgoIst, errMsg, pct, todayIst } from "./adsShared";

export default function AdStats() {
  const [from, setFrom] = useState(daysAgoIst(29));
  const [to, setTo] = useState(todayIst());
  const [adFilter, setAdFilter] = useState("");
  const [ads, setAds] = useState([]);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    client
      .get("/api/v1/admin/ads")
      .then((r) => setAds(r.data.data || []))
      .catch(() => setAds([]));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ from, to });
      if (adFilter) params.set("ad", adFilter);
      const r = await client.get(`/api/v1/admin/ads/stats?${params.toString()}`);
      setStats(r.data.data);
      setError(null);
    } catch (e) {
      setError(errMsg(e, "Could not load ad stats"));
    } finally {
      setLoading(false);
    }
  }, [from, to, adFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const nameOf = useMemo(() => {
    const m = new Map(ads.map((a) => [a.id, a.name]));
    return (id) => m.get(id) || "(deleted ad)";
  }, [ads]);
  const segLabel = (k) => (k ? SEGMENTS.find((s) => s.key === k)?.label || k : "(unknown)");

  const totals = useMemo(() => {
    const t = (stats?.byAd || []).reduce(
      (acc, r) => ({ impressions: acc.impressions + r.impressions, clicks: acc.clicks + r.clicks }),
      { impressions: 0, clicks: 0 }
    );
    return { ...t, ctr: t.impressions ? t.clicks / t.impressions : 0 };
  }, [stats]);

  const maxDaily = useMemo(() => Math.max(1, ...(stats?.daily || []).map((r) => r.impressions)), [stats]);

  const downloadCsv = () => {
    const rows = [["day", "ad", "impressions", "clicks", "ctr"]];
    for (const r of stats?.daily || []) rows.push([r.day, nameOf(r.ad), r.impressions, r.clicks, r.ctr]);
    const csv = rows.map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `quickread-ad-stats_${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Box>
      <PageHeader title="Ad Stats" description="How often each ad was seen and tapped, by day and by section (India time)." />

      <Flex gap={4} wrap="wrap" align="flex-end" mb={6}>
        <FormControl w="180px">
          <FormLabel>From</FormLabel>
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </FormControl>
        <FormControl w="180px">
          <FormLabel>To</FormLabel>
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </FormControl>
        <FormControl w="260px">
          <FormLabel>Ad</FormLabel>
          <Select value={adFilter} onChange={(e) => setAdFilter(e.target.value)}>
            <option value="">All ads</option>
            {ads.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </FormControl>
        <Button onClick={load} isLoading={loading}>
          Refresh
        </Button>
        <Button variant="outline" onClick={downloadCsv} isDisabled={!stats?.daily?.length}>
          Download CSV
        </Button>
      </Flex>

      {error ? (
        <Alert status="error">
          <AlertIcon />
          {error}
        </Alert>
      ) : !stats ? (
        <Spinner />
      ) : (
        <>
          <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={6}>
            <StatCard label="Impressions" value={totals.impressions} hint="ad seen for at least a moment" />
            <StatCard label="Clicks" value={totals.clicks} hint="ad tapped, link opened" />
            <StatCard label="Click-through rate" value={pct(totals.ctr)} hint="clicks ÷ impressions" />
          </SimpleGrid>

          {stats.byAd.length === 0 ? (
            <Text color="gray.500">No ad activity in this period.</Text>
          ) : (
            <SimpleGrid columns={{ base: 1, lg: 2 }} spacing={8}>
              <Box>
                <Heading size="md" mb={2}>
                  Per ad
                </Heading>
                <StatsTable rows={[...stats.byAd].sort((a, b) => b.impressions - a.impressions).map((r) => ({ key: r.ad, label: nameOf(r.ad), ...r }))} />
              </Box>
              <Box>
                <Heading size="md" mb={2}>
                  Per section
                </Heading>
                <StatsTable rows={stats.bySegment.map((r) => ({ key: r.segment || "-", label: segLabel(r.segment), ...r }))} />
              </Box>
            </SimpleGrid>
          )}

          {stats.daily.length ? (
            <Box mt={8}>
              <Heading size="md" mb={2}>
                Per day
              </Heading>
              <Box overflowX="auto">
                <Table size="sm">
                  <Thead>
                    <Tr>
                      <Th>Day</Th>
                      <Th>Ad</Th>
                      <Th w="35%">Impressions</Th>
                      <Th isNumeric>Clicks</Th>
                      <Th isNumeric>CTR</Th>
                    </Tr>
                  </Thead>
                  <Tbody>
                    {[...stats.daily].reverse().map((r) => (
                      <Tr key={`${r.day}-${r.ad}`}>
                        <Td>{r.day}</Td>
                        <Td>{nameOf(r.ad)}</Td>
                        <Td>
                          <Flex align="center" gap={2}>
                            <Progress value={(r.impressions / maxDaily) * 100} size="sm" colorScheme="teal" flex="1" borderRadius="sm" />
                            <Text w="56px" textAlign="right" fontSize="sm">
                              {r.impressions}
                            </Text>
                          </Flex>
                        </Td>
                        <Td isNumeric>{r.clicks}</Td>
                        <Td isNumeric>{pct(r.ctr)}</Td>
                      </Tr>
                    ))}
                  </Tbody>
                </Table>
              </Box>
            </Box>
          ) : null}

          <Text fontSize="xs" color="gray.500" mt={6}>
            Days are India time. Counted on readers' phones and sent in small batches, so the last few minutes may not show
            yet. Purchases happen on the advertiser's site: they can see QuickRead visits in their own analytics through the
            UTM tags (source “quickread”).
          </Text>
        </>
      )}
    </Box>
  );
}

function StatsTable({ rows }) {
  return (
    <Table size="sm">
      <Thead>
        <Tr>
          <Th />
          <Th isNumeric>Impressions</Th>
          <Th isNumeric>Clicks</Th>
          <Th isNumeric>CTR</Th>
        </Tr>
      </Thead>
      <Tbody>
        {rows.map((r) => (
          <Tr key={r.key}>
            <Td>{r.label}</Td>
            <Td isNumeric>{r.impressions}</Td>
            <Td isNumeric>{r.clicks}</Td>
            <Td isNumeric>{pct(r.ctr)}</Td>
          </Tr>
        ))}
      </Tbody>
    </Table>
  );
}

function StatCard({ label, value, hint }) {
  return (
    <Box borderWidth="1px" borderRadius="lg" p={4}>
      <Stat>
        <StatLabel>{label}</StatLabel>
        <StatNumber>{value}</StatNumber>
        {hint ? <StatHelpText mb={0}>{hint}</StatHelpText> : null}
      </Stat>
    </Box>
  );
}
