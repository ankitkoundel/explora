import { logout } from "../api/client";
import React, { useMemo } from "react";
import { NavLink } from "react-router-dom";
import {
  Box,
  VStack,
  Button,
  Text,
  Divider,
  Accordion,
  AccordionItem,
  AccordionButton,
  AccordionIcon,
  AccordionPanel,
  Icon,
} from "@chakra-ui/react";
import { useSegments } from "../context/SegmentsContext";
import { ChevronRightIcon } from "@chakra-ui/icons";

const ActiveLink = ({ to, children, disabled }) => (
  <NavLink to={to} style={{ textDecoration: "none" }}>
    {({ isActive }) => (
      <Button
        variant={isActive ? "solid" : "ghost"}
        colorScheme="teal"
        justifyContent="flex-start"
        w="100%"
        size="sm"
        leftIcon={<Icon as={ChevronRightIcon} boxSize={3} />}
        isDisabled={disabled}
      >
        {children}
      </Button>
    )}
  </NavLink>
);

export default function Sidebar() {
  const { list, loading, labelFor } = useSegments();

  // ---------- Static groups ----------
  const generalLinks = useMemo(
    () => [
      { path: "/", label: "Dashboard" },
      { path: "/reorder", label: "Reorder Content" },
      { path: "/manage-categories", label: "Manage Categories" },
      { path: "/bulk", label: "Bulk Upload" },
      { path: "/settings", label: "Settings" },
      { path: "/segment-manager", label: "Manage Segments" },
    ],
    []
  );

  const managerLinks = useMemo(
    () => [
      { path: "/manage-news", label: "Manage News" },
      { path: "/read-bites/manage", label: "Read Bites Manager" },
      { path: "/movie-minute/manage", label: "Movie Minute Manager" },
      { path: "/believe/manage", label: "Believe Manager" },
      { path: "/tell-me-why/manage", label: "Tell Me Why Manager" },
      { path: "/top10/manage", label: "Top 10 Manager" },
    ],
    []
  );

  // ---------- Dynamic "Uploads" from enabled segments ----------
  const segmentPathMap = {
    news: { path: "/news-upload" },
    top10: { path: "/top10-upload" },
    "movie-minute": { path: "/movie-minute-upload" },
    "read-bites": { path: "/read-bites-upload" },
    believe: { path: "/believe-upload" },
    "tell-me-why": { path: "/tell-upload" },
  };

  const uploadLinks = useMemo(() => {
    const enabled = (list || []).filter((s) => s.enabled);
    return enabled
      .map((seg) => {
        const m = segmentPathMap[seg.segment];
        if (!m) return null;
        return {
          path: m.path,
          label: labelFor ? labelFor(seg.segment) : seg.segment,
        };
      })
      .filter(Boolean);
  }, [list, labelFor]);

  return (
    <Box
      position="fixed"
      left={0}
      top={0}
      w="260px"
      h="100vh"
      bg="gray.800"
      color="white"
      display="flex"
      flexDir="column"
    >
      {/* Header */}
      <Box px={5} py={4} display="flex" alignItems="center" justifyContent="space-between">
        <Text fontWeight="bold">Admin Panel</Text>
        <Text
          fontSize="sm"
          color="gray.400"
          cursor="pointer"
          _hover={{ color: "white" }}
          onClick={logout}
        >
          Logout
        </Text>
      </Box>

      <Divider borderColor="gray.700" />

      {/* Collapsible menu */}
      {/* 👇 Scrollable middle area with hidden scrollbar */}
      <Box
        px={3}
        py={3}
        flex="1"
        minH={0}
        overflowY="auto"
        overflowX="hidden"
        sx={{
          "&::-webkit-scrollbar": {
            display: "none",
          },
          "-ms-overflow-style": "none", // IE and Edge
          "scrollbar-width": "none", // Firefox
        }}
      >
        <Accordion
          allowMultiple
          defaultIndex={[0, 1]}
          reduceMotion
        >
          {/* General */}
          <AccordionItem border="none">
            <AccordionButton
              _expanded={{ bg: "gray.700" }}
              borderRadius="md"
              px={3}
              py={2}
            >
              <Box as="span" flex="1" textAlign="left" fontWeight="semibold">
                General
              </Box>
              <AccordionIcon />
            </AccordionButton>
            <AccordionPanel px={2} pt={2} pb={3}>
              <VStack spacing={1} align="stretch">
                {generalLinks.map((l) => (
                  <ActiveLink key={l.path} to={l.path} disabled={loading}>
                    {l.label}
                  </ActiveLink>
                ))}
              </VStack>
            </AccordionPanel>
          </AccordionItem>

          {/* Managers */}
          <AccordionItem border="none">
            <AccordionButton
              _expanded={{ bg: "gray.700" }}
              borderRadius="md"
              px={3}
              py={2}
            >
              <Box as="span" flex="1" textAlign="left" fontWeight="semibold">
                Managers
              </Box>
              <AccordionIcon />
            </AccordionButton>
            <AccordionPanel px={2} pt={2} pb={3}>
              <VStack spacing={1} align="stretch">
                {managerLinks.map((l) => (
                  <ActiveLink key={l.path} to={l.path} disabled={loading}>
                    {l.label}
                  </ActiveLink>
                ))}
              </VStack>
            </AccordionPanel>
          </AccordionItem>

          {/* Uploads (dynamic) */}
          <AccordionItem border="none">
            <AccordionButton
              _expanded={{ bg: "gray.700" }}
              borderRadius="md"
              px={3}
              py={2}
            >
              <Box as="span" flex="1" textAlign="left" fontWeight="semibold">
                Uploads
              </Box>
              <AccordionIcon />
            </AccordionButton>
            <AccordionPanel px={2} pt={2} pb={3}>
              {uploadLinks.length === 0 ? (
                <Text fontSize="sm" color="teal.200" px={2}>
                  {loading ? "Loading…" : "No segments enabled"}
                </Text>
              ) : (
                <VStack spacing={1} align="stretch">
                  {uploadLinks.map((l) => (
                    <ActiveLink key={l.path} to={l.path} disabled={loading}>
                      {l.label}
                    </ActiveLink>
                  ))}
                </VStack>
              )}
            </AccordionPanel>
          </AccordionItem>
        </Accordion>
      </Box>

      {/* Bottom padding so expanded last item isn't clipped */}
      <Box h="8" />
    </Box>
  );
}
