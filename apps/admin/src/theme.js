// src/theme.js
// The admin's look (feature/admin-ui, 2026-10-12). Colours come from the app:
// the icon's teal, a deep teal for the sidebar, and the banana yellow used in
// exactly one place — the marker on the page you are on.
//
// `teal` is remapped to the brand scale, so every existing
// colorScheme="teal" button, switch and badge follows the brand without a
// page edit. 500 is the solid-button colour: dark enough for white text.
import { extendTheme } from "@chakra-ui/react";

const brand = {
  50: "#E8F8F9",
  100: "#C5EEF1",
  200: "#93DFE5",
  300: "#5ACCD5",
  400: "#12B5C2", // the app icon
  500: "#0B7F8A", // solid buttons (white text 4.9:1)
  600: "#0A6D77", // hover, links and text on white
  700: "#095B63",
  800: "#0B4A50",
  900: "#0E3B40", // sidebar
};

export const UI = {
  ink: "#1C2B30",
  muted: "#5B6E74",
  paper: "#F3F7F7",
  line: "#DCE6E7",
  sidebar: "#0E3B40",
  sidebarText: "#B9D3D5", // pages in the sidebar
  groupText: "#7FDCE3", // group headings in the sidebar
  banana: "#F2B320",
};

const theme = extendTheme({
  fonts: {
    heading: "'Nunito', system-ui, sans-serif",
    body: "'Nunito Sans', system-ui, sans-serif",
  },
  colors: {
    brand,
    teal: brand,
  },
  styles: {
    global: {
      body: { bg: UI.paper, color: UI.ink },
      "*:focus-visible": { outline: `2px solid ${brand[400]}`, outlineOffset: "2px" },
    },
  },
  components: {
    Heading: {
      baseStyle: { fontWeight: 800, letterSpacing: "-0.01em", color: UI.ink },
    },
    Button: {
      baseStyle: { borderRadius: "10px", fontWeight: 700 },
    },
    Table: {
      variants: {
        simple: {
          th: {
            textTransform: "none",
            letterSpacing: "normal",
            fontSize: "sm",
            fontWeight: 700,
            color: UI.muted,
            borderColor: UI.line,
          },
          td: { borderColor: UI.line },
        },
      },
    },
    // Status badges in sentence case, like everything else (no all-caps).
    Badge: {
      baseStyle: { textTransform: "none", fontWeight: 700, borderRadius: "6px", px: 2 },
    },
    Input: { defaultProps: { focusBorderColor: brand[400] } },
    Textarea: { defaultProps: { focusBorderColor: brand[400] } },
    Select: { defaultProps: { focusBorderColor: brand[400] } },
    NumberInput: { defaultProps: { focusBorderColor: brand[400] } },
  },
});

export default theme;
