// src/pages/Dashboard.jsx

import React from "react";
import {
  Box,
  Heading,
  Text,
  SimpleGrid,
  Stat,
  StatLabel,
  StatNumber,
  StatHelpText,
} from "@chakra-ui/react";

const Dashboard = () => {
  return (
    <Box p={6}>
      <Heading fontSize="2xl" mb={4}>
        Admin Dashboard
      </Heading>
      <Text mb={6}>Welcome to the Explora Admin Panel. Here's an overview:</Text>

      <SimpleGrid columns={{ base: 1, md: 2, lg: 3 }} spacing={6}>
        <Stat p={4} shadow="md" border="1px solid #e2e8f0" borderRadius="md">
          <StatLabel>Total Articles</StatLabel>
          <StatNumber>128</StatNumber>
          <StatHelpText>+15 this week</StatHelpText>
        </Stat>

        <Stat p={4} shadow="md" border="1px solid #e2e8f0" borderRadius="md">
          <StatLabel>Categories</StatLabel>
          <StatNumber>12</StatNumber>
          <StatHelpText>3 new added</StatHelpText>
        </Stat>

        <Stat p={4} shadow="md" border="1px solid #e2e8f0" borderRadius="md">
          <StatLabel>Drafts</StatLabel>
          <StatNumber>9</StatNumber>
          <StatHelpText>Pending review</StatHelpText>
        </Stat>
      </SimpleGrid>
    </Box>
  );
};

export default Dashboard;
