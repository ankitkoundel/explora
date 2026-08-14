// Real numbers from /api/v1/admin/stats (audit A9: previous dashboard showed
// fabricated placeholders).
import React, { useEffect, useState } from "react";
import { Box, Flex, Heading, SimpleGrid, Spinner, Stat, StatLabel, StatNumber, Table, Tbody, Td, Text, Th, Thead, Tr } from "@chakra-ui/react";
import { SEGMENTS } from "@explora/shared";
import client from "../api/client";

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    client.get("/api/v1/admin/stats")
      .then((r) => setStats(r.data.data))
      .catch((e) => setError(e?.response?.data?.error?.message || e.message));
  }, []);

  if (error) return <Text color="red.500">Stats failed: {error}</Text>;
  if (!stats) return <Spinner />;

  const uncategorizedTotal = Object.values(stats.uncategorizedPerSegment || {}).reduce((a, b) => a + b, 0);

  return (
    <Box>
      <Heading size="lg" mb={4}>Dashboard</Heading>
      <SimpleGrid columns={{ base: 1, md: 3 }} spacing={4} mb={6}>
        <StatCard label="Total content items" value={stats.total} />
        <StatCard label="Categories" value={stats.categories} />
        <StatCard label="Uncategorized items" value={uncategorizedTotal} hint="assign categories via each manager's Edit" />
      </SimpleGrid>
      <Heading size="md" mb={2}>Per segment</Heading>
      <Table size="sm" maxW="480px">
        <Thead><Tr><Th>Segment</Th><Th isNumeric>Items</Th><Th isNumeric>Uncategorized</Th></Tr></Thead>
        <Tbody>
          {SEGMENTS.map((s) => (
            <Tr key={s.key}>
              <Td>{s.label}</Td>
              <Td isNumeric>{stats.perSegment?.[s.key] ?? 0}</Td>
              <Td isNumeric>{stats.uncategorizedPerSegment?.[s.key] ?? 0}</Td>
            </Tr>
          ))}
        </Tbody>
      </Table>
    </Box>
  );
}

function StatCard({ label, value, hint }) {
  return (
    <Box borderWidth="1px" borderRadius="lg" p={4}>
      <Stat>
        <StatLabel>{label}</StatLabel>
        <StatNumber>{value}</StatNumber>
        {hint ? <Text fontSize="xs" color="gray.500">{hint}</Text> : null}
      </Stat>
    </Box>
  );
}
