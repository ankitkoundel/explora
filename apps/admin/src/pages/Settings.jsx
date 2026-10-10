// src/pages/Settings.jsx
// App preferences. The two switches that used to be here ("Enable
// Notifications", "Enable Data Saver Mode") were placeholders from the original
// project: they only showed a message and changed nothing. Notifications are
// now real and live on their own page (feature/notifications, 2026-10-08);
// Data Saver is not built and is shown as such instead of a dead switch.
import React from "react";
import { Box, Button, Heading, Text, VStack } from "@chakra-ui/react";
import { Link as RouterLink } from "react-router-dom";

export default function Settings() {
  return (
    <Box p={6}>
      <Heading fontSize="xl" mb={6}>
        App Preferences
      </Heading>
      <VStack spacing={6} align="stretch">
        <Box borderWidth="1px" borderRadius="lg" p={4}>
          <Text fontWeight="semibold">Notifications</Text>
          <Text fontSize="sm" color="gray.600" mb={3}>
            Send notifications, see their counts, and set how readers are asked for permission.
          </Text>
          <Button as={RouterLink} to="/notifications" size="sm" colorScheme="teal">
            Open Notifications
          </Button>
        </Box>
        <Box borderWidth="1px" borderRadius="lg" p={4}>
          <Text fontWeight="semibold">Data Saver mode</Text>
          <Text fontSize="sm" color="gray.600">
            Not built yet — planned for a later update.
          </Text>
        </Box>
      </VStack>
    </Box>
  );
}
