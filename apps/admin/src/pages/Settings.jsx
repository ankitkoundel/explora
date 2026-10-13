// src/pages/Settings.jsx
// App preferences. The two switches that used to be here ("Enable
// Notifications", "Enable Data Saver Mode") were placeholders from the original
// project: they only showed a message and changed nothing. Notifications are
// now real and live on their own page (feature/notifications, 2026-10-08);
// Data Saver is not built and is shown as such instead of a dead switch.
// Restyled 2026-10-12 (feature/admin-ui); this admin's server is shown here too.
import React from "react";
import { Box, Button, Code, Stack, Text } from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";
import { API_BASE } from "../api/client";
import { PageHeader, Panel } from "../components/ui";
import { UI } from "../theme";

export default function Settings() {
  return (
    <Box>
      <PageHeader title="Settings" description="Preferences for the app, and where this admin is connected." />
      <Stack spacing={5} maxW="760px">
        <Panel
          title="Notifications"
          description="Send notifications, see their counts, and set how readers are asked for permission."
        >
          <Button as={RouterLink} to="/notifications" colorScheme="teal" size="sm">
            Open Notifications
          </Button>
        </Panel>
        <Panel title="Data Saver mode" description="Not built yet — planned for a later update." />
        <Panel title="Server" description="Every change you make here is saved on this server.">
          <Code fontSize="sm" px={2} py={1} borderRadius="6px">
            {API_BASE}
          </Code>
          <Text fontSize="sm" color={UI.muted} mt={2}>
            Set by <Code fontSize="xs">VITE_API_BASE</Code> in <Code fontSize="xs">apps/admin/.env</Code>; restart the
            admin after changing it.
          </Text>
        </Panel>
      </Stack>
    </Box>
  );
}
