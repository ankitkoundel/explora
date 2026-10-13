// src/components/Sidebar.jsx
// Left navigation (feature/admin-ui, 2026-10-12). Groups fold; the group of
// the page you are on always stays open, and folding is remembered in this
// browser. Section links are generated from @explora/shared SEGMENTS, so a new
// section appears here automatically (RULES R7). Foot: which server this admin
// talks to, and Log out. Groups are light-teal headings with an icon; their
// pages are indented under a guide line in softer text.
import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Box, Collapse, Flex, Image, Text } from "@chakra-ui/react";
import { AddIcon, BellIcon, ChevronDownIcon, EditIcon, SettingsIcon, ViewIcon } from "@chakra-ui/icons";
import { SEGMENTS } from "@explora/shared";
import { API_BASE, logout } from "../api/client";
import { UI } from "../theme";
import monkey from "../assets/monkey.png";

const GROUPS = [
  {
    id: "overview",
    title: "Overview",
    icon: ViewIcon,
    items: [{ to: "/", label: "Dashboard" }],
  },
  {
    id: "manage",
    title: "Manage content",
    icon: EditIcon,
    items: SEGMENTS.map((s) => ({ to: `/manage/${s.key}`, label: s.label })),
  },
  {
    id: "add",
    title: "Add content",
    icon: AddIcon,
    items: [
      ...SEGMENTS.map((s) => ({ to: `/upload/${s.key}`, label: s.label })),
      { to: "/bulk", label: "Bulk Upload" },
    ],
  },
  {
    id: "engage",
    title: "Readers",
    icon: BellIcon,
    items: [
      { to: "/notifications", label: "Notifications" },
      { to: "/ads", label: "Ads" },
      { to: "/ads/stats", label: "Ad Stats" },
    ],
  },
  {
    id: "setup",
    title: "Setup",
    icon: SettingsIcon,
    items: [
      { to: "/segment-manager", label: "Manage Segments" },
      { to: "/manage-categories", label: "Manage Categories" },
      { to: "/settings", label: "Settings" },
    ],
  },
];

const FOLD_KEY = "qr_admin_folded";
// "Add content" starts folded: the Dashboard and each Manage page already link
// to it, and folding it keeps the sidebar on one laptop screen.
const DEFAULT_FOLDED = ["add"];
function readFolded() {
  try {
    const saved = localStorage.getItem(FOLD_KEY);
    return saved ? JSON.parse(saved) : DEFAULT_FOLDED;
  } catch {
    return DEFAULT_FOLDED;
  }
}
function writeFolded(list) {
  try {
    localStorage.setItem(FOLD_KEY, JSON.stringify(list));
  } catch {
    /* private window: folding just isn't remembered */
  }
}

// Which server: the hosted one, or the backend on this computer.
function serverLabel() {
  if (/onrender\.com/.test(API_BASE)) return { text: "Live server (Render)", dot: "#4ADE80" };
  if (/localhost|127\.0\.0\.1|192\.168\./.test(API_BASE)) return { text: "This computer", dot: UI.banana };
  return { text: API_BASE.replace(/^https?:\/\//, ""), dot: "#4ADE80" };
}

function NavItem({ to, label, active }) {
  return (
    <Box
      as={NavLink}
      to={to}
      display="block"
      position="relative"
      py="5px"
      pl="12px"
      pr="10px"
      borderRadius="8px"
      fontSize="14.5px"
      fontWeight={active ? 700 : 500}
      color={active ? "white" : UI.sidebarText}
      bg={active ? "whiteAlpha.200" : "transparent"}
      _hover={{ color: "white", bg: active ? "whiteAlpha.200" : "whiteAlpha.100" }}
      aria-current={active ? "page" : undefined}
    >
      {active ? (
        <Box position="absolute" left="-14px" top="5px" bottom="5px" w="3px" borderRadius="3px" bg={UI.banana} />
      ) : null}
      {label}
    </Box>
  );
}

export default function Sidebar() {
  const { pathname } = useLocation();
  const [folded, setFolded] = useState(readFolded);
  useEffect(() => writeFolded(folded), [folded]);

  const isActive = (to) => (to === "/" ? pathname === "/" : pathname === to);
  const server = serverLabel();

  return (
    <Flex
      as="nav"
      aria-label="Admin"
      position="fixed"
      left={0}
      top={0}
      w="248px"
      h="100vh"
      bg={UI.sidebar}
      color="white"
      direction="column"
      zIndex={10}
    >
      <Flex align="center" gap={2.5} px={5} pt={5} pb={4}>
        <Image src={monkey} alt="" boxSize="38px" />
        <Box lineHeight="1.1">
          <Text fontFamily="heading" fontWeight={800} fontSize="19px">
            QuickRead
          </Text>
          <Text fontSize="13px" color={UI.sidebarText}>
            Admin
          </Text>
        </Box>
      </Flex>

      {/* Scrolls only when the list is taller than the window (e.g. browser
          zoom). The bar is a thin, rounded, see-through strip that matches the
          sidebar, with no arrow buttons; it brightens when the pointer is over
          the menu (owner, 2026-10-12: the grey Windows bar looked out of place). */}
      <Box
        px={3}
        pb={4}
        flex="1"
        minH={0}
        overflowY="auto"
        sx={{
          // Chrome and Edge use the ::-webkit rules below (no arrow buttons).
          // Setting the standard scrollbar-color would make Chrome ignore them
          // and draw its own bar, so the standard rules are for Firefox only.
          "@supports not selector(::-webkit-scrollbar)": {
            scrollbarWidth: "thin",
            scrollbarColor: "rgba(255,255,255,0.25) transparent",
          },
          "&::-webkit-scrollbar": { width: "8px" },
          "&::-webkit-scrollbar-track": { background: "transparent" },
          "&::-webkit-scrollbar-button": { display: "none", height: 0 },
          "&::-webkit-scrollbar-thumb": {
            background: "rgba(255,255,255,0.18)",
            borderRadius: "8px",
            border: "2px solid transparent",
            backgroundClip: "padding-box",
          },
          "&:hover::-webkit-scrollbar-thumb": { background: "rgba(255,255,255,0.35)", backgroundClip: "padding-box" },
        }}
      >
        {GROUPS.map((g) => {
          const holdsActive = g.items.some((i) => isActive(i.to));
          const open = holdsActive || !folded.includes(g.id);
          const toggle = () =>
            setFolded((f) => (f.includes(g.id) ? f.filter((x) => x !== g.id) : [...f, g.id]));
          return (
            <Box key={g.id} mt={3}>
              <Flex
                as="button"
                type="button"
                onClick={holdsActive ? undefined : toggle}
                aria-expanded={open}
                w="100%"
                align="center"
                justify="space-between"
                px="10px"
                py="6px"
                borderRadius="8px"
                fontFamily="heading"
                fontSize="15px"
                fontWeight={800}
                color={UI.groupText}
                cursor={holdsActive ? "default" : "pointer"}
                _hover={holdsActive ? undefined : { bg: "whiteAlpha.100" }}
              >
                <Flex align="center" gap={2.5}>
                  <Flex
                    align="center"
                    justify="center"
                    w="24px"
                    h="24px"
                    borderRadius="7px"
                    bg="rgba(18,181,194,0.22)"
                    color={UI.groupText}
                    flexShrink={0}
                  >
                    <g.icon boxSize={g.id === "add" ? "10px" : "13px"} />
                  </Flex>
                  {g.title}
                </Flex>
                {holdsActive ? null : (
                  <ChevronDownIcon
                    boxSize={4}
                    transition="transform 0.15s"
                    transform={open ? "rotate(0deg)" : "rotate(-90deg)"}
                  />
                )}
              </Flex>
              <Collapse in={open} animateOpacity>
                {/* Pages of a group sit indented on a thin guide line that
                    starts under the group's icon, so groups and pages never
                    look alike (owner, 2026-10-13). */}
                <Box mt={1} ml="22px" pl="12px" borderLeft="1px solid" borderColor="whiteAlpha.200">
                  {g.items.map((i) => (
                    <NavItem key={i.to} to={i.to} label={i.label} active={isActive(i.to)} />
                  ))}
                </Box>
              </Collapse>
            </Box>
          );
        })}
      </Box>

      <Box px={5} py={4} borderTop="1px solid" borderColor="whiteAlpha.200">
        <Flex align="center" gap={2} fontSize="13px" color={UI.sidebarText} title={API_BASE}>
          <Box w="8px" h="8px" borderRadius="full" bg={server.dot} flexShrink={0} />
          <Text noOfLines={1}>{server.text}</Text>
        </Flex>
        <Box
          as="button"
          type="button"
          onClick={logout}
          mt={3}
          fontSize="14px"
          fontWeight={700}
          color="white"
          _hover={{ textDecoration: "underline" }}
        >
          Log out
        </Box>
      </Box>
    </Flex>
  );
}
