// src/pages/Settings.jsx

import React, { useState } from "react";
import {
  Box,
  Heading,
  Switch,
  FormControl,
  FormLabel,
  VStack,
  useToast,
} from "@chakra-ui/react";

const Settings = () => {
  const [notifications, setNotifications] = useState(true);
  const [dataSaver, setDataSaver] = useState(false);
  const toast = useToast();

  const handleToggle = (type) => {
    if (type === "notifications") {
      setNotifications(!notifications);
      toast({
        title: "Notification setting updated",
        description: !notifications
          ? "Notifications enabled"
          : "Notifications disabled",
        status: "info",
        duration: 2000,
        isClosable: true,
      });
    } else if (type === "dataSaver") {
      setDataSaver(!dataSaver);
      toast({
        title: "Data Saver setting updated",
        description: !dataSaver
          ? "Data Saver enabled"
          : "Data Saver disabled",
        status: "info",
        duration: 2000,
        isClosable: true,
      });
    }
  };

  return (
    <Box p={6}>
      <Heading fontSize="xl" mb={6}>
        App Preferences
      </Heading>

      <VStack spacing={6} align="stretch">
        <FormControl display="flex" alignItems="center" justifyContent="space-between">
          <FormLabel mb="0">Enable Notifications</FormLabel>
          <Switch
            isChecked={notifications}
            onChange={() => handleToggle("notifications")}
            colorScheme="blue"
          />
        </FormControl>

        <FormControl display="flex" alignItems="center" justifyContent="space-between">
          <FormLabel mb="0">Enable Data Saver Mode</FormLabel>
          <Switch
            isChecked={dataSaver}
            onChange={() => handleToggle("dataSaver")}
            colorScheme="blue"
          />
        </FormControl>
      </VStack>
    </Box>
  );
};

export default Settings;
