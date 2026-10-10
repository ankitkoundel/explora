// Admin/src/components/Sidebar.jsx
// Nav generated from @explora/shared SEGMENTS — adding a segment to the shared
// registry adds its manager/upload links automatically (RULES R7).
import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Box, Divider, Text, VStack } from "@chakra-ui/react";
import { SEGMENTS } from "@explora/shared";
import { logout } from "../api/client";

const linkStyle = (active) => ({
  display: "block",
  padding: "7px 12px",
  borderRadius: "8px",
  color: active ? "white" : "#9fb3c8",
  background: active ? "#2c7a7b" : "transparent",
  textDecoration: "none",
  fontSize: "14px",
});

function Item({ to, label }) {
  const { pathname } = useLocation();
  const active = pathname === to;
  return (
    <NavLink to={to} style={linkStyle(active)}>
      {label}
    </NavLink>
  );
}

function SectionTitle({ children }) {
  return (
    <Text px={3} pt={4} pb={1} fontSize="xs" fontWeight="bold" color="gray.400" textTransform="uppercase">
      {children}
    </Text>
  );
}

export default function Sidebar() {
  return (
    <Box
      as="nav"
      position="fixed"
      left={0}
      top={0}
      w="240px"
      h="100vh"
      bg="gray.800"
      color="white"
      display="flex"
      flexDirection="column"
    >
      <Box px={5} py={4} display="flex" alignItems="center" justifyContent="space-between">
        <Text fontWeight="bold">QuickRead Admin</Text>
        <Text fontSize="sm" color="gray.400" cursor="pointer" _hover={{ color: "white" }} onClick={logout}>
          Logout
        </Text>
      </Box>
      <Divider borderColor="gray.700" />

      <Box px={3} py={2} flex="1" minH={0} overflowY="auto">
        <VStack align="stretch" spacing={1}>
          <Item to="/" label="Dashboard" />
          <Item to="/manage-categories" label="Manage Categories" />
          <Item to="/bulk" label="Bulk Upload" />
          <Item to="/segment-manager" label="Manage Segments" />
          <Item to="/settings" label="Settings" />

          <SectionTitle>Ads</SectionTitle>
          <Item to="/ads" label="Ads" />
          <Item to="/ads/stats" label="Ad Stats" />

          <SectionTitle>Notifications</SectionTitle>
          <Item to="/notifications" label="Notifications" />

          <SectionTitle>Managers</SectionTitle>
          {SEGMENTS.map((s) => (
            <Item key={s.key} to={`/manage/${s.key}`} label={`${s.label}`} />
          ))}

          <SectionTitle>Uploads</SectionTitle>
          {SEGMENTS.map((s) => (
            <Item key={s.key} to={`/upload/${s.key}`} label={`${s.label}`} />
          ))}
        </VStack>
      </Box>
    </Box>
  );
}
